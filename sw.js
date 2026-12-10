/* Service worker · Libreta de Cobros
   La app NO se actualiza sola: sigue usando la versión guardada en el celular hasta que la persona toca
   "Actualizar" (el botón aparece cuando el administrador libera una versión). Cada versión vive en su propio
   caché "lc-app-<versión>" y "lc-meta" guarda cuál se está usando. También recibe las notificaciones push. */
const ARCHIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'vendor/supabase.js', 'vendor/qrcode.js', 'js/config.js', 'js/cola.js', 'js/empresa.js', 'js/buscar.js', 'js/limpiar.js', 'js/equipos.js', 'js/filtro.js', 'css/vendor/letras/inter.woff2', 'css/vendor/letras/roboto.woff2', 'css/vendor/letras/open-sans.woff2', 'css/vendor/letras/montserrat.woff2', 'css/vendor/letras/nunito.woff2', 'js/ui.js', 'css/vendor/bootstrap-utilities.min.css', 'js/seguro.js', 'js/vitrina.js', 'js/datos.js', 'js/carga.js', 'js/ayuda.js', 'js/est-motor.js', 'js/est-importador.js', 'js/est-links.js', 'js/estudio.js', 'js/recurrente.js', 'js/cierre.js', 'js/qr.js', 'js/comprobante.js', 'js/modulos.js', 'js/premium.js', 'js/humano.js', 'js/verificar.js', 'js/pagos.js', 'js/respaldo.js', 'js/voz.js', 'js/fotos.js', 'js/auto.js', 'js/barra.js', 'css/tema.css', 'js/core.js', 'js/inicio.js', 'js/app.js', 'js/portal.js', 'js/admin.js', 'js/iconos.js', 'js/instalar.js',
  'app/', 'app/index.html', 'c/', 'c/index.html', 'c/manifest.webmanifest', 'contador/', 'contador/index.html', 'js/contador.js', 'admin/', 'admin/index.html', 'legal/', 'legal/index.html',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/favicon.svg',
];
const META = 'lc-meta';
let reinstalando = null;
// "?t=" evita copias viejas guardadas por GitHub (su CDN guarda archivos hasta 10 minutos).
const pedirVersion = () => fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json()).then((j) => String(j.version));

// Algunos hostings (Cloudflare) redirigen ".../index.html" a ".../". Chrome no acepta una página redirigida
// guardada en caché (ERR_FAILED), así que se guarda y se entrega siempre una copia "limpia", sin la marca de redirección.
async function limpia(res) {
  if (!res || !res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

async function versionActual() {
  const r = await (await caches.open(META)).match('actual');
  return r ? r.text() : null;
}

// Descarga todos los archivos de una versión y la deja como la actual.
async function instalarVersion(v) {
  const c = await caches.open('lc-app-' + v);
  const marca = '?v=' + v + '&t=' + Date.now();
  // Revisa que lo publicado sea de verdad la versión v (si GitHub aún no termina de publicar, no instala nada a medias).
  const core = await (await fetch('js/core.js' + marca, { cache: 'no-store' })).text();
  if (!core.includes("VERSION = '" + v + "'")) throw new Error('La versión ' + v + ' aún se está publicando. Prueba de nuevo en unos minutos.');
  await Promise.all(ARCHIVOS.map(async (f) => {
    const res = await fetch(f + marca, { cache: 'no-store' });
    if (!res.ok) throw new Error('No se pudo descargar ' + f);
    await c.put(new Request(f), await limpia(res));
  }));
  await (await caches.open(META)).put('actual', new Response(v));
  for (const k of await caches.keys()) if (k.startsWith('lc-') && k !== META && k !== 'lc-app-' + v) await caches.delete(k);
  return v;
}

self.addEventListener('install', (e) => {
  // Primera vez en este celular: guarda la versión publicada hoy. Si ya había una, la conserva.
  e.waitUntil(versionActual().then((v) => v || pedirVersion().then(instalarVersion)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Botón "Actualizar": baja la versión nueva y avisa cuando está lista.
self.addEventListener('message', (e) => {
  if (!e.data || e.data.tipo !== 'actualizar') return;
  const port = e.ports && e.ports[0];
  e.waitUntil(pedirVersion().then(instalarVersion)
    .then((v) => port && port.postMessage({ ok: true, version: v }))
    .catch((err) => port && port.postMessage({ ok: false, error: (err && err.message) || String(err) })));
});

// Primero la versión guardada; si falta un archivo, se pide a internet.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // Supabase y otros: siempre a internet
  if (/\/(version\.json|sw\.js)$/.test(url.pathname)) return;          // siempre desde internet
  if (/^\/(rest|auth|storage|functions|realtime)\/v1\//.test(url.pathname)) return; // datos: nunca desde la copia guardada
  e.respondWith((async () => {
    const v = await versionActual();
    if (!v && !reinstalando) { // la copia guardada se borró (por ejemplo, al limpiar el navegador): se vuelve a armar
      reinstalando = pedirVersion().then(instalarVersion).catch(() => {}).then(() => { reinstalando = null; });
    }
    const c = v ? await caches.open('lc-app-' + v) : null;
    const hit = c && await c.match(req, { ignoreSearch: true });
    if (hit) return limpia(hit);
    try {
      const res = await limpia(await fetch(req));
      if (res.ok && c && url.pathname.startsWith(new URL(self.registration.scope).pathname)) c.put(req, res.clone());
      return res;
    } catch (err) {
      if (req.mode === 'navigate' && c) return (await limpia(await c.match('index.html'))) || Response.error();
      return Response.error();
    }
  })());
});

// G61 a 📲 Confirma al servidor que el aviso llegó (así deja de reenviarlo). Sin red: el servidor reintenta.
function cfxAck(e, d) {
  if (!d || !d.ack || !/^https:\/\//.test(d.ackUrl || '')) return;
  e.waitUntil(fetch(d.ackUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: d.ackKey || '', Authorization: 'Bearer ' + (d.ackKey || '') }, body: JSON.stringify({ p_grupo: d.ack }) }).catch(() => {}));
}
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: e.data && e.data.text() }; }
  cfxAck(e, d);
  e.waitUntil(self.registration.showNotification(d.title || 'Libreta de Cobros', {
    body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/badge.png', tag: d.tag, renotify: !!d.tag, vibrate: [200, 100, 200],
    data: { url: new URL(d.url || 'app/', self.registration.scope).href },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  // G151 🔔 Un enlace relativo ('app/#plan') se resuelve desde la raíz; antes new URL(relativo) fallaba y no abría nada.
  const url = new URL(((e.notification.data && e.notification.data.url) || './').replace(/^\//, ''), self.registration.scope).href;
  e.waitUntil((async () => {
    const lista = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const destino = new URL(url);
    for (const c of lista) {
      const u = new URL(c.url);
      if (u.pathname === destino.pathname && 'focus' in c) { if (destino.hash) c.navigate(destino.href).catch(() => {}); return c.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
