/* App del negocio: inicio, caja, clientes, anotar, cuotas, cobrar, comprobantes, reportes, ajustes, apariencia, plan y soporte. */
(function () {
  'use strict';
  const { el, $, vaciar, rpc, sb, V, error, toast, conCarga, dialogo, confirmar, pedirTexto, pesos, fechaCorta, fechaLarga, fechaHora,
    hora, hoyISO, fechaISO, sumarDias, diasEntre, relativo, iniciales, colorDe, norm, local, RAIZ, copiar, wa, abrir, uuid } = LC;

  const S = { st: null, neg: null, uid: null, email: '', clientes: [], productos: [], cargado: false, vista: '' };
  const esDueno = () => S.st && S.st.rol === 'dueno';
  const prem = () => !!(S.st && S.st.plan.premium);
  const planTxt = () => ({ pro: 'Pro', prueba: 'Prueba Pro', free: 'Free' }[S.st && S.st.plan.estado] || '');
  // Una función Pro en Free se ve en plomo con candado y, al tocarla, explica cómo activar Pro.
  function conPro(nodo, msg) {
    if (prem()) return nodo;
    nodo.classList.add('bloq-pro'); nodo.append(el('span', { class: 'tag pro' }, '🔒 PRO'));
    nodo.addEventListener('click', (e) => { e.preventDefault(); e.stopImmediatePropagation(); alPlan(msg); }, true);
    return nodo;
  }
  // Solo se ve en plomo con candado, pero sí se puede entrar (la pantalla explica o muestra lo que quedó en pausa).
  const marcaPro = (nodo) => { if (!prem()) { nodo.classList.add('bloq-pro'); nodo.append(el('span', { class: 'tag pro' }, '🔒 PRO')); } return nodo; };
  const vista = $('#vista');
  $('#ver').textContent = LC.VERSION;
  LC.aplicarColor(local.get('lc-color', null), false);

  // ================= Arranque =================
  async function arrancar() {
    const { data } = await sb.auth.getSession();
    if (!data.session) { location.replace('../#ingresar'); return; }
    S.uid = data.session.user.id; S.email = data.session.user.email;
    await bloqueoLocal();
    LC.registrarSW();
    LC.alPlan = alPlan;
    LC.alBloqueo = alBloqueo;
    LC.alSesion = () => { toast('Tu sesión terminó. Ingresa de nuevo.', { error: true }); setTimeout(() => location.replace('../#ingresar'), 1200); };
    S.clientes = local.get('lc-clientes-' + S.uid, []);
    S.st = local.get('lc-estado-' + S.uid, null);
    if (S.st) aplicarEstado();
    try { await refrescarEstado(); } catch (e) { if (!S.st) { error(e); return; } }
    if (!S.st.negocio) { location.replace('../#app'); return; }
    // Términos: los pide el núcleo (CFX_LEGAL, ayuda.js) con versión; ya no hay ventana propia.
    // Núcleo (pagos.js): billetera nueva que debe su primer pago → pantalla de activación.
    S.cx = await rpc('cfx_pago_estado').catch(() => null);
    // Núcleo (premium.js): con Pro la billetera se ve dorada y la primera vez saluda.
    // Núcleo (ayuda.js): cabecera común [campana][FREE/PRO][foto], menú de la cuenta, ayuda y sensación Premium.
    window.CFX_AYUDA_PEND = { rpc: (f, x) => LC.rpc(f, x), app: 'billetera', admin: !!S.st.es_admin, premium: S.st.plan.estado === 'pro', pro: S.st.plan.estado !== 'free', id: S.uid, hasta: S.st.plan.hasta,
      beneficios: LC.plan(S.st.config, 'pro').beneficios, nombre: S.neg.nombre, email: (S.st.email || ''), cuenta: '#cuenta', panel: S.st.es_admin ? '../admin/' : null, salir };
    if (window.CFX_AYUDA) window.CFX_AYUDA.iniciar(window.CFX_AYUDA_PEND);
    if (esDueno() && S.cx && S.cx.bloqueado) CFX_PAGOS.abrir({ rpc, salir });
    window.addEventListener('online', () => { red(); sincronizar(); });
    window.addEventListener('offline', red);
    red();
    await Promise.all([cargarClientes().catch(() => {}), cargarProductos().catch(() => {}), cargarModulos()]);
    tiempoReal();
    sincronizar();
    window.addEventListener('hashchange', router);
    router();
    const msg = local.get('lc-msg', null); if (msg) { local.del('lc-msg'); toast(msg, { ms: 5000 }); }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { refrescarEstado().catch(() => {}); cargarClientes().then(refrescarVista).catch(() => {}); } });
  }

  // G94 · 🧩 Módulos de la billetera ({ acuerdo, contador, escalonado, gastos_fijos } → true/false). Base vieja: ninguno.
  S.mod = {};
  const mod = (k) => !!(S.mod && S.mod[k]);
  async function cargarModulos() {
    S.mod = await rpc('mis_modulos').catch(() => ({})) || {};
    if (mod('gastos_fijos') && esDueno()) { const n = await rpc('gastos_fijos_aplicar').catch(() => 0); if (n > 0) toast('🔁 ' + n + (n === 1 ? ' gasto fijo anotado' : ' gastos fijos anotados') + ' en tu caja'); }
  }
  // Pantalla de un módulo que no está activo: qué hace + botón a la tienda (demo y comprar).
  function sinModulo(k, tit) {
    pintar(el('h2', null, tit), el('div', { class: 'tarjeta' }, el('p', null, 'Este módulo aún no está activo en tu billetera.'),
      el('button', { class: 'btn primario', type: 'button', onclick: () => window.CFX_MODULOS_TIENDA && CFX_MODULOS_TIENDA.probar(k, { rpc, alCambiar: () => setTimeout(() => location.reload(), 1500) }) }, '🧩 Ver el módulo')));
  }
  async function refrescarEstado() {
    S.st = await rpc('mi_estado');
    local.set('lc-estado-' + S.uid, S.st);
    aplicarEstado();
  }

  function aplicarEstado() {
    const st = S.st; if (!st || !st.negocio) return;
    S.neg = st.negocio;
    $('#titulo').textContent = S.neg.nombre;
    const logo = vaciar($('#logoNeg'));
    logo.classList.remove('emoji'); logo.classList.add('app-logo');  // ícono real de la app (antes: iniciales del negocio; G148: sin emoji)
    LC.aplicarColor(S.neg.color);
    const p = st.pendientes || {};
    const nAv = p.avisos || 0; $('#badgeAvisos').textContent = nAv > 9 ? '9+' : nAv; $('#badgeAvisos').classList.toggle('oculto', !nAv);
    const nMas = (p.comprobantes || 0) + (p.soporte || 0) + (esDueno() ? p.reclamos || 0 : 0); $('#badgeMas').textContent = nMas; $('#badgeMas').classList.toggle('oculto', !nMas);
    // Bandas de estado
    const pl = st.plan;
    banda('suspendido', 'error', S.neg.estado === 'suspendido' ? '⛔ Cuenta suspendida' + (S.neg.motivo_suspension ? ': ' + S.neg.motivo_suspension : '') + '. Puedes exportar tus datos en Más → Ajustes.' : null);
    const diasP = pl.prueba_hasta ? Math.max(0, Math.ceil((new Date(pl.prueba_hasta) - Date.now()) / 86400000)) : 0;
    banda('prueba', 'info', pl.estado === 'prueba' ? '🎁 Estás probando Pro gratis: ' + (diasP <= 1 ? 'termina hoy' : 'te quedan ' + diasP + ' días') + '.' : null, 'Ver planes', () => { location.hash = 'plan'; });
    banda('gracia', 'error', pl.en_gracia ? '⚠️ Tu mensualidad venció. Paga dentro de ' + pl.dias_gracia + ' días para no perder las funciones Pro.' : null, 'Pagar', () => { location.hash = 'plan'; });
    banda('fuera', 'aviso', st.uso && st.uso.fuera_de_plan ? '🔒 ' + st.uso.fuera_de_plan + ' clientes quedaron en "solo cobro" por el límite del plan Free.' : null, 'Ver', () => { location.hash = 'clientes/fuera'; });
    LC.revisarVersion(st.config, (txt, fn, forzada) => {
      // G36 · núcleo: la versión liberada llega con el botón "🔄 Actualizar" (al admin/socio se le instala sola).
      if (txt && !forzada && window.CodeFixAuto) { window.CodeFixAuto(st.config.version_liberada, fn, { admin: !!S.st.es_admin }); return; }
      banda('actualizar', forzada ? 'error' : 'info', txt, txt ? 'Actualizar' : null, fn);
      // Aviso emergente una vez por versión y sesión
      const k = 'lc-aviso-' + st.config.version_liberada;
      try { if (txt && !sessionStorage.getItem(k)) { sessionStorage.setItem(k, '1'); dialogo('🔄 Hay una versión nueva', el('p', null, txt), [{ texto: 'Después', valor: null }, { texto: 'Actualizar ahora', clase: 'primario', valor: 1 }]).then((v) => { if (v) fn(); }); } } catch (e) { /* nada */ }
    });
  }

  function banda(id, tipo, texto, boton, fn) {
    let b = $('#banda-' + id);
    if (!texto) { if (b) b.remove(); return; }
    const nueva = el('div', { class: 'banda ' + tipo, id: 'banda-' + id }, el('span', null, texto), boton ? el('button', { class: 'btn chico', type: 'button', onclick: fn }, boton) : null);
    if (b) b.replaceWith(nueva); else $('#bandas').append(nueva);
  }

  function red() {
    const off = !navigator.onLine;
    $('#estadoRed').classList.toggle('oculto', !off);
    const n = cola().length;
    banda('cola', 'aviso', n ? '⏳ ' + n + ' movimiento' + (n > 1 ? 's' : '') + ' por subir' + (off ? ' (sin internet)' : '') : null, off ? null : 'Subir ahora', sincronizar);
  }

  async function bloqueoLocal() {
    const h = local.get('lc-bloqueo-' + S.uid, null);
    if (!h) return;
    let pin = '';
    const puntos = el('div', { class: 'pin' }, [0, 1, 2, 3].map(() => el('span')));
    const msg = el('p', { class: 'centro sutil' }, 'Ingresa tu PIN para abrir la libreta');
    return new Promise((ok) => {
      const pintar = () => [...puntos.children].forEach((s, i) => s.classList.toggle('lleno', i < pin.length));
      const tecla = async (k) => {
        if (k === '⌫') pin = pin.slice(0, -1); else if (pin.length < 4) pin += k;
        pintar();
        if (pin.length === 4) {
          if (await sha(pin) === h) { velo.remove(); ok(); } else { msg.textContent = 'PIN incorrecto'; pin = ''; setTimeout(pintar, 150); }
        }
      };
      const velo = el('div', { class: 'velo', style: 'align-items:center' }, el('div', { class: 'dialogo', style: 'max-width:340px' },
        el('h2', { class: 'centro' }, '🔒 Libreta bloqueada'), msg, puntos,
        el('div', { class: 'teclado' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) => k ? el('button', { type: 'button', onclick: () => tecla(k) }, k) : el('span'))),
        el('button', { class: 'btn texto ancho mt', type: 'button', onclick: async () => { local.del('lc-bloqueo-' + S.uid); await sb.auth.signOut(); location.replace('../#ingresar'); } }, 'Olvidé mi PIN (cerrar sesión)')));
      document.body.append(velo);
    });
  }
  async function sha(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('lc:' + S.uid + ':' + t)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

  // ================= Datos =================
  const COLS_CLI = 'id,nombre,apodo,telefono,rut,nota,limite,estado,bloqueado,fuera_de_plan,saldo,prox_venc,atrasado,puntaje,ultimo_mov,link_codigo,link_bloqueado,creado,link_pago';
  async function cargarClientes() {
    const { data, error: e } = await sb.from('clientes').select(COLS_CLI).neq('estado', 'borrado').order('nombre').limit(5000);
    if (e) throw LC.traducir(e);
    S.clientes = data; S.cargado = true;
    local.set('lc-clientes-' + S.uid, data);
  }
  async function cargarProductos() {
    const { data } = await sb.from('productos').select('id,nombre,precio,orden,costo,stock').order('orden');
    S.productos = data || [];
    if (window.CFX_CALC) CFX_CALC.productos = () => (S.productos || []).map((p) => ({ nombre: p.nombre, precio: Number(p.precio) || 0 }));  // G196 #13: 🏷️ en la calculadora
  }
  const cliente = (id) => S.clientes.find((c) => c.id === id);
  let refrescoPendiente = null;
  function refrescarVista() { clearTimeout(refrescoPendiente); refrescoPendiente = setTimeout(() => { if (!document.querySelector('.velo')) router(true); }, 400); }

  function tiempoReal() {
    const id = S.neg.id;
    sb.channel('lc-' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'movimientos', filter: 'negocio=eq.' + id }, () => { cargarClientes().then(refrescarVista).catch(() => {}); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notificaciones', filter: 'negocio=eq.' + id }, (p) => {
        if (window.CFX_ANIM) window.CFX_ANIM.emergente({ titulo: p.new.titulo, cuerpo: p.new.cuerpo }); else toast('🔔 ' + p.new.titulo); refrescarEstado().catch(() => {}); refrescarVista();
      })
      .subscribe();
  }

  // ================= Cola sin internet =================
  const cola = () => local.get('lc-cola-' + S.uid, []);
  const guardarCola = (c) => { local.set('lc-cola-' + S.uid, c); red(); };
  let sincronizando = false;
  async function sincronizar() {
    if (sincronizando || !navigator.onLine) return;
    const c = cola(); if (!c.length) return;
    sincronizando = true;
    let subidos = 0;
    try {
      for (const m of c) {
        if (m.error) continue;
        try {
          if (m.k === 'caja') {
            await rpc('registrar_caja', { p_id: m.id, p_tipo: m.tipo, p_monto: m.monto, p_categoria: m.categoria, p_descripcion: m.descripcion, p_medio: m.medio, p_fecha: m.fecha, p_confirmar_dup: true, ...(m.producto ? { p_producto: m.producto, p_cantidad: m.cantidad } : {}) });
            guardarCola(cola().filter((x) => x.id !== m.id)); subidos++; continue;
          }
          const r = await rpc('registrar_movimiento', { p_id: m.id, p_cliente: m.cliente, p_tipo: m.tipo, p_monto: m.monto, p_descripcion: m.descripcion,
            p_medio: m.medio, p_fecha: m.fecha, p_vence: m.vence, p_signo: null, p_forzar_limite: !!m.forzar, p_confirmar_dup: true });
          if (r.ok) { guardarCola(cola().filter((x) => x.id !== m.id)); subidos++; }
          else if (r.limite) guardarCola(cola().map((x) => x.id === m.id ? { ...x, error: 'Supera el límite de fiado (' + pesos(r.limite) + ')', limite: true } : x));
        } catch (e) {
          if (e.pista === 'RED') break;
          guardarCola(cola().map((x) => x.id === m.id ? { ...x, error: e.message } : x));
        }
      }
    } finally { sincronizando = false; }
    if (subidos) { toast('✓ Se subieron ' + subidos + ' movimientos'); await cargarClientes().catch(() => {}); refrescarVista(); }
    red();
    if (cola().some((x) => x.error)) banda('colaerr', 'error', 'Hay movimientos que no se pudieron subir.', 'Revisar', () => { location.hash = 'pendientes'; });
    else banda('colaerr');
  }

  // ================= Router =================
  function router(silencioso) {
    const h = location.hash.slice(1) || 'inicio';
    const [v, a, b] = h.split('/');
    S.vista = v;
    document.querySelectorAll('#nav a').forEach((x) => x.classList.toggle('activo', x.dataset.v === v || (v === 'cliente' && x.dataset.v === 'clientes') ||
      (['comprobantes', 'reportes', 'productos', 'ajustes', 'plan', 'cuenta', 'ayuda', 'pendientes', 'soporte', 'apariencia', 'cobranza', 'conexiones', 'conexion', 'invita', 'avisos', 'modulos', 'estudio', 'recurrentes', 'misredes', 'contador', 'fijos', 'pagar', 'cierre', 'avisovence'].includes(v) && x.dataset.v === 'mas')));
    const vistas = { inicio: vInicio, caja: vCaja, clientes: vClientes, cliente: vCliente, anotar: vAnotar, mas: vMas, comprobantes: vComprobantes, reportes: vReportes,
      productos: vProductos, ayudantes: vMas, ajustes: vAjustes, plan: vPlan, avisos: vAvisos, cuenta: vCuenta, ayuda: vAyuda, pendientes: vPendientes, soporte: vSoporte,
      apariencia: vApariencia, cobranza: vCobranza, conexiones: vConexiones, conexion: vConexion, invita: vInvita, modulos: vModulos, contador: vContador, fijos: vFijos, estudio: vEstudio, recurrentes: vRecurrentes, misredes: vMisRedes, pagar: vPagar, cierre: vCierre, avisovence: vAvisoVence };
    const fn = vistas[v] || vInicio;
    if (!silencioso) window.scrollTo(0, 0);
    Promise.resolve(fn(a, b)).catch(error);
  }
  // pintar dibuja en la pantalla o, si una opción del menú Más está abierta en su hoja (núcleo CFX_MENU), dentro de esa hoja (sin el título: la hoja ya lo tiene).
  let destino = vista;
  function pintar(...nodos) {
    let l = nodos.flat().filter((x) => x != null && x !== false);
    if (destino !== vista && l[0] && l[0].tagName === 'H2') l = l.slice(1);
    vaciar(destino).append(...l); LC.centrarActivos(destino);
  }
  const enHoja = (fn) => (z) => { destino = z; Promise.resolve(fn()).catch(error); };
  const fueraHoja = () => { destino = vista; };
  const soloDueno = () => { if (!esDueno()) { pintar(el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '🔒'), 'Solo el dueño de la libreta puede ver esto.')); return true; } return false; };

  // ================= Plan: aviso de límite =================
  // Precios del Pro: los mismos de las 6 apps (núcleo: cfx_pago_estado, se editan en el Centro de Mando → Pagos).
  const precios = () => ((S.cx && S.cx.config && S.cx.config.negocio) || {});
  function precioPro() { const n = precios(); return pesos(n.mensual) + ' al mes' + (n.anual > 0 ? ' (o ' + pesos(n.anual) + ' al año)' : ''); }
  function alPlan(msg) {
    dialogo(LC.texto(S.st.config, 'pro_titulo'), el('div', null, el('p', null, msg),
      el('div', { class: 'tarjeta plana' }, el('strong', null, 'Con ' + LC.plan(S.st.config, 'pro').nombre + ' desbloqueas'), el('ul', { class: 'lista-pro' }, LC.plan(S.st.config, 'pro').beneficios.map((t) => el('li', null, t))),
        el('p', { class: 'mt' }, el('strong', null, precioPro()), ' · sin contrato'))),
    [{ texto: 'Ahora no', valor: null }, { texto: 'Activar Pro', clase: 'primario', valor: 1 }]).then((v) => { if (v) location.hash = 'plan'; });
  }
  function alBloqueo(msg) {
    dialogo('Billetera bloqueada', el('div', null, el('p', null, msg), el('p', { class: 'sutil' }, 'No se borra nada. Apenas actives Pro vuelves a anotar normalmente.')),
      [{ texto: 'Hablar con soporte', valor: 's' }, { texto: 'Activar Pro', clase: 'primario', valor: 'p' }]).then((v) => { if (v === 'p') location.hash = 'plan'; else if (v === 's') location.hash = 'soporte'; });
  }

  // ================= INICIO =================
  async function vInicio() {
    if (!S.cargado) pintar(el('div', { class: 'vacio' }, el('div', { class: 'spinner', style: 'margin:30px auto' })));
    let t;
    try { t = await rpc('tablero'); local.set('lc-tablero-' + S.uid, t); } catch (e) { t = local.get('lc-tablero-' + S.uid, null); if (!t) throw e; }
    const dif = t.recuperado_mes - t.recuperado_mes_pasado;
    const nodos = [];
    const bus = buscador(); if (bus) nodos.push(bus);  // G189 🔎 buscador universal arriba del inicio
    if (local.get('lc-bienvenida', false) || (!S.clientes.length && esDueno())) nodos.push(bienvenida());
    nodos.push(
      el('div', { class: 'kpi hero mb' }, el('div', { class: 't' }, 'Te deben en total'), el('div', { class: 'grande' }, pesos(t.por_cobrar)),
        el('div', { class: 't' }, t.deudores + ' cliente' + (t.deudores === 1 ? '' : 's') + ' con deuda')),
      el('div', { class: 'grid3 mb' },
        el('a', { class: 'kpi', href: '#clientes/vence', style: 'text-decoration:none;color:inherit' }, el('div', { class: 't' }, 'Vence hoy'), el('div', { class: 'v naranjo' }, pesos(t.vence_hoy.monto)), el('div', { class: 't' }, t.vence_hoy.n + ' clientes')),
        el('a', { class: 'kpi', href: '#clientes/atrasados', style: 'text-decoration:none;color:inherit' }, el('div', { class: 't' }, 'Atrasados'), el('div', { class: 'v rojo' }, pesos(t.atrasados.monto)), el('div', { class: 't' }, t.atrasados.n + ' clientes')),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Recuperado este mes'), el('div', { class: 'v verde' }, pesos(t.recuperado_mes)),
          el('div', { class: 't' }, t.recuperado_mes_pasado || dif ? (dif >= 0 ? '▲ ' : '▼ ') + pesos(Math.abs(dif)) + ' vs mes pasado' : 'Este mes'))));
    const rc = await rpc('resumen_caja', { p_mes: null }).catch(() => null);
    if (rc) {
      const entra = rc.ingresos + rc.cobros, bal = entra - rc.gastos;
      nodos.push(el('a', { class: 'tarjeta', href: '#caja', style: 'display:block;color:inherit;text-decoration:none' },
        el('div', { class: 'fila entre' }, el('h2', { style: 'margin:0' }, '💰 Caja de este mes'), el('span', { class: 'sutil' }, 'Ver ›')),
        el('div', { class: 'grid3 mt' },
          el('div', null, el('div', { class: 'sutil' }, 'Entró'), el('strong', { class: 'verde' }, pesos(entra))),
          el('div', null, el('div', { class: 'sutil' }, 'Salió'), el('strong', { class: 'rojo' }, pesos(rc.gastos))),
          el('div', null, el('div', { class: 'sutil' }, 'Balance'), el('strong', { class: bal >= 0 ? 'verde' : 'rojo' }, pesos(bal))))));
    }
    const p = S.st.pendientes || {};
    // G104 📤 cuentas por pagar que vencen en 3 días (o ya vencidas)
    if (mod('cuentas_pagar') && esDueno()) { const cp = await rpc('cpp_pronto').catch(() => null);
      if (cp && cp.n) nodos.push(el('a', { class: 'banda ' + (cp.vencidas ? 'error' : 'info'), href: '#pagar', style: 'text-decoration:none' }, '📤 ' + cp.n + (cp.n === 1 ? ' cuenta por pagar' : ' cuentas por pagar') + (cp.vencidas ? ' (' + cp.vencidas + ' vencida' + (cp.vencidas > 1 ? 's' : '') + ')' : ' vence pronto') + ' · ' + pesos(cp.total), el('span', { class: 'btn chico' }, 'Ver'))); }
    if (p.soporte) nodos.push(el('a', { class: 'banda info', href: '#soporte', style: 'text-decoration:none' }, '💬 Soporte te respondió', el('span', { class: 'btn chico' }, 'Ver')));
    if (p.comprobantes) nodos.push(el('a', { class: 'banda info', href: '#comprobantes', style: 'text-decoration:none' }, '🧾 ' + p.comprobantes + ' comprobante' + (p.comprobantes > 1 ? 's' : '') + ' por revisar', el('span', { class: 'btn chico' }, 'Revisar')));
    if (p.reclamos && esDueno()) nodos.push(el('a', { class: 'banda error', href: '#clientes/reclamos', style: 'text-decoration:none' }, '⚠️ ' + p.reclamos + ' cargo' + (p.reclamos > 1 ? 's' : '') + ' reclamado' + (p.reclamos > 1 ? 's' : ''), el('span', { class: 'btn chico' }, 'Ver')));
    if (S.st.plan.estado === 'free' && esDueno()) nodos.push(el('a', { class: 'tarjeta pro-invita', href: '#plan' },
      el('div', { class: 'fila' }, el('span', { style: 'font-size:1.8em' }, '⭐'), el('div', { class: 'crece' }, el('strong', null, 'Desbloquea Pro'),
        el('div', { class: 'sutil' }, 'Cobra a todos de una, recibos con imagen, reportes avanzados y sin límites.')), el('span', { class: 'btn chico primario' }, 'Ver'))));
    nodos.push(el('h2', { class: 'mt' }, 'Para cobrar hoy'));
    if (!t.cobrar_hoy.length) nodos.push(el('div', { class: 'lista' }, el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '🎉'), 'Nadie vence hoy ni está atrasado.')));
    else nodos.push(el('div', { class: 'lista' }, t.cobrar_hoy.map((c) => el('div', { class: 'item' },
      avatar(c.nombre), el('a', { class: 'crece', href: '#cliente/' + c.id, style: 'color:inherit;text-decoration:none' }, el('div', { class: 'nom' }, c.nombre),
        el('div', { class: 'sub ' + (c.atrasado ? 'rojo' : 'naranjo') }, c.atrasado ? 'Atrasado desde ' + fechaCorta(c.prox_venc) : 'Vence hoy')),
      el('div', { class: 'monto rojo' }, pesos(c.saldo)),
      el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Cobrar', onclick: () => cobrar(c.id) }, '💬')))));
    pintar(...nodos);
  }

  // G189 🔎 Buscador universal (núcleo buscar.js): pantallas, opciones del Más, clientes y productos. Un solo nodo (no pierde lo escrito al refrescar).
  let BUS = null;
  function buscador() {
    if (!window.CFX_BUSCAR) return null;
    if (BUS) return BUS;
    BUS = el('div');
    const d = esDueno(), a = (ir, t, d2, ico, extra) => ({ ir, t, d: d2, ico, extra });
    CFX_BUSCAR.montar(BUS, {
      texto: 'Buscar clientes, productos, ajustes…',
      abrirMenu: () => { location.hash = 'mas'; },
      atajos: () => [
        a('#anotar', 'Anotar', 'Venta, fiado, cobro o gasto', 'mas', 'nuevo venta fiado gasto cobro'),
        a('#clientes', 'Me deben', 'Clientes y lo que deben', 'usuarios', 'clientes deudas'),
        a('#caja', 'Caja', 'Entró, salió y balance', 'caja', 'ventas gastos movimientos'),
        a('#comprobantes', 'Comprobantes', 'Transferencias por revisar', 'recibo'),
        d && a('#reportes', 'Reportes', '', 'grafico', 'estadisticas'),
        d && a('#productos', 'Productos frecuentes', 'Precios, costo y stock', 'etiqueta', 'stock inventario'),
        a('#cierre', 'Cierre de caja', 'Cuadra el efectivo del día', 'caja'),
        window.CFX_CALC && { t: 'Calculadora', d: 'Promedio, %, margen, IVA, cuotas', ico: 'calculadora', extra: 'calcular promedio porcentaje iva margen descuento cuotas', accion: () => CFX_CALC.abrir({ titulo: 'Calculadora' }) },
        d && a('#pagar', 'Cuentas por pagar', 'Lo que debes a proveedores', 'pesos', 'proveedores'),
        d && a('#fijos', 'Gastos fijos', 'Se anotan solos cada mes', 'repetir'),
        d && a('#ajustes', 'Ajustes del negocio', 'Nombre, WhatsApp, mensajes y cobros', 'ajustes', 'banco transferencia whatsapp'),
        a('#cuenta', 'Mi cuenta', 'Verificar, PIN, instalar y reparar', 'usuario', 'clave pin'),
        d && a('#plan', 'Mi plan', 'Free o Pro', 'estrella', 'premium pro pagar'),
        d && a('#modulos', 'Módulos', '', 'apps'),
        a('#ayuda', 'Ayuda', 'Preguntas frecuentes', 'ayuda'),
        a('#soporte', 'Soporte CodeFix', 'Escríbenos', 'chat')
      ].filter(Boolean),
      fuentes: [
        { k: 'clientes', t: 'Clientes', ico: 'usuario', buscar: CFX_BUSCAR.lista(() => (S.clientes || []).filter((c) => c.estado !== 'borrado').map((c) => ({
          t: c.nombre + (c.apodo ? ' (' + c.apodo + ')' : ''), d: (Number(c.saldo) > 0 ? 'Debe ' + pesos(c.saldo) : 'Al día') + (c.telefono ? ' · ' + c.telefono : ''),
          extra: [c.rut, c.nota].filter(Boolean).join(' '), ico: 'usuario', ir: '#cliente/' + c.id })), { ttl: 5000 }) },
        { k: 'productos', t: 'Productos', ico: 'etiqueta', buscar: CFX_BUSCAR.lista(() => (S.productos || []).map((p) => ({
          t: p.nombre, d: [p.categoria, p.precio != null ? pesos(p.precio) : '', p.stock != null ? 'Quedan ' + p.stock : ''].filter(Boolean).join(' · '), ico: 'etiqueta', ir: '#productos' })), { ttl: 5000 }) }
      ]
    });
    return BUS;
  }

  function bienvenida() {
    const b = S.neg.banco || {};
    const pasos = [
      ['Tu WhatsApp', !!S.neg.whatsapp, '#ajustes'], ['Datos para que te transfieran', !!(b.numero && b.rut), '#ajustes'],
      ['Tu primer cliente', S.clientes.length > 0, '#clientes/nuevo'],
    ];
    const listos = pasos.filter((x) => x[1]).length;
    if (listos === pasos.length) local.del('lc-bienvenida');
    return el('div', { class: 'tarjeta' }, el('div', { class: 'fila entre' }, el('h2', null, '👋 Empecemos'), el('span', { class: 'tag marca' }, listos + '/' + pasos.length)),
      el('div', { class: 'col' }, pasos.map(([t, ok, h]) => el('a', { class: 'fila', href: h, style: 'color:inherit;text-decoration:none' }, el('span', null, ok ? '✅' : '⬜'), el('span', { class: 'crece' }, t), ok ? null : el('span', { class: 'sutil' }, '→')))),
      esDueno() ? el('button', { class: 'btn ancho mt', type: 'button', onclick: pasarCuaderno }, '📒 Pasar mi cuaderno (varios clientes de una vez)') : null,
      el('button', { class: 'btn texto ancho', type: 'button', onclick: () => { local.del('lc-bienvenida'); router(); } }, 'Ocultar'));
  }

  const avatar = (n) => el('div', { class: 'avatar', style: 'background:' + colorDe(n) }, iniciales(n));

  // QA 1.8.31: barra universal (pantalla) para listas cortas: aparece desde 6 elementos.
  const fxMin = (en, items, cfg) => { const n = el('div'); if (window.CFX_FILTRO) setTimeout(() => { if (n.isConnected) CFX_FILTRO.montar(n, Object.assign({ en, items, min: 6, vacio: 'Nada coincide' }, cfg)); }, 0); return n; };
  // ================= CLIENTES =================
  const FILTROS = [['todos', 'Todos'], ['deben', 'Deben'], ['atrasados', 'Atrasados'], ['vence', 'Vencen pronto'], ['aldia', 'Al día'], ['solocobro', 'Solo cobro'], ['fuera', 'Fuera del plan'], ['reclamos', 'Con reclamo'], ['archivados', 'Archivados']];
  // QA 1.8.28: barra universal del núcleo (modo datos) en vez de buscador + chips + selector de orden. "Con reclamo" trae los reclamados al elegirlo.
  let reclamados = null;
  const cargarReclamados = async () => {
    const { data } = await sb.from('movimientos').select('cliente').eq('confirmacion', 'reclamado').is('respuesta', null).is('anulado_at', null);
    reclamados = new Set((data || []).map((x) => x.cliente));
  };
  async function vClientes(arg) {
    if (arg === 'nuevo') { history.replaceState(null, '', '#clientes'); setTimeout(() => formCliente(), 50); }
    reclamados = null;  // se vuelven a traer si se elige "Con reclamo"
    const lim = S.st.limites.clientes;
    const activos = S.clientes.filter((c) => c.estado === 'activo' && !c.fuera_de_plan).length;
    const lista = el('div', { class: 'lista' }), barra = el('div');
    const hoy = hoyISO(), en3 = sumarDias(hoy, 3);
    const estados = (c) => [c.saldo > 0 && c.estado !== 'archivado' && 'deben', c.saldo > 0 && c.atrasado && 'atrasados', c.saldo > 0 && c.prox_venc && c.prox_venc >= hoy && c.prox_venc <= en3 && 'vence',
      c.saldo <= 0 && c.estado === 'activo' && 'aldia', (c.bloqueado || c.fuera_de_plan) && 'solocobro', c.fuera_de_plan && 'fuera', reclamados && reclamados.has(c.id) && 'reclamos',
      c.estado === 'archivado' && 'archivados'].filter(Boolean);
    const acc = { texto: (c) => [c.nombre, c.apodo, c.telefono, (c.telefono || '').replace(/\D/g, '')].filter(Boolean).join(' '), nombre: (c) => c.nombre, est: estados,
      atraso: (c) => (c.saldo > 0 && c.prox_venc ? Date.parse(c.prox_venc) : 9e15), reciente: (c) => Date.parse(c.ultimo_mov || 0) || 0 };
    let fx = null, listo = false;
    const pintarLista = () => {
      const e = fx ? fx.estado : { g: {} };
      const base = S.clientes.filter((c) => e.g.est || c.estado !== 'archivado').slice().sort((a, b) => b.saldo - a.saldo);  // "Todos" = sin archivados; por defecto, mayor deuda
      const l = fx ? fx.filtrar(base, acc) : base;
      vaciar(lista);
      if (!l.length) lista.append(el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '👥'), S.clientes.length ? 'Ningún cliente coincide.' : 'Aún no tienes clientes. Toca ＋ para agregar el primero.'));
      for (const c of l.slice(0, 300)) lista.append(filaCliente(c));
      if (l.length > 300) lista.append(el('div', { class: 'vacio' }, 'Mostrando 300 de ' + l.length + '. Usa el buscador.'));
    };
    if (window.CFX_FILTRO) {
      fx = CFX_FILTRO.montar(barra, { buscar: 'Buscar cliente…', clave: 'bil-clientes',
        grupos: [{ k: 'est', t: 'Estado', op: FILTROS.filter((f) => f[0] !== 'todos' && (f[0] !== 'fuera' || S.st.uso.fuera_de_plan)) }],
        orden: [['', 'Mayor deuda'], ['atraso', 'Más atrasado', 'asc'], ['az', 'Nombre'], ['reciente', 'Último movimiento']],
        alElegir: (k, v) => (k === 'est' && v === 'reclamos' && !reclamados ? cargarReclamados() : null),
        alCambiar: () => { if (listo) pintarLista(); } });
      if (arg && arg !== 'todos' && FILTROS.some((f) => f[0] === arg)) { fx.estado.g.est = arg; fx.refrescar(); }
      if (fx.estado.g.est === 'reclamos' && !reclamados) await cargarReclamados();
    }
    listo = true;
    pintar(
      el('div', { class: 'fila entre mb' }, el('h2', { style: 'margin:0' }, 'Clientes'),
        el('div', { class: 'fila', style: 'gap:8px;align-items:center' },
          lim ? el('span', { class: 'tag ' + (activos >= lim ? 'rojo' : activos >= lim * 0.8 ? 'naranjo' : '') }, activos + ' de ' + lim + ' (Normal)') : el('span', { class: 'tag premium' }, 'Ilimitados'),
          // Arriba junto al título (flotando tapaba la lista).
          el('button', { class: 'btn primario chico', type: 'button', 'aria-label': 'Nuevo cliente', onclick: () => formCliente() }, '＋ Cliente'))),
      barra,
      lista, esDueno() ? planillaClientes() : el('span'));
    pintarLista();
  }

  // G118 📊 Planilla única (núcleo CFX_RESPALDO.planilla): crea clientes nuevos con lo que te deben hoy. Los que ya existen NO se tocan
  // (su saldo es contabilidad: se cambia con movimientos). El servidor valida cada uno (crear_cliente: plan, teléfono, montos).
  function planillaClientes() {
    const caja = el('div', { style: 'margin-top:8px' }), aut = el('input', { type: 'checkbox', id: 'autPl' });
    const d = el('details', { class: 'tarjeta mt' }, el('summary', { style: 'cursor:pointer;font-weight:700' }, '📊 Cargar muchos clientes (planilla)'),
      el('label', { class: 'check mt', for: 'autPl' }, aut, 'Mis clientes me autorizaron a registrar sus datos.'), caja);
    const mismo = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    d.addEventListener('toggle', () => {
      if (!d.open || caja.dataset.listo || !window.CFX_RESPALDO || !CFX_RESPALDO.planilla) return; caja.dataset.listo = 1;
      CFX_RESPALDO.planilla(caja, { que: 'clientes', archivo: 'planilla-clientes', max: 300, rubro: (S.neg && S.neg.rubro) || '', clave: 'nombre', soloCrear: true,
        cols: [{ k: 'nombre', t: 'Nombre', req: true, max: 60, al: /^(cliente|nombre y apellido)/ }, { k: 'telefono', t: 'Teléfono', tipo: 'telefono', al: /^(celular|whatsapp|fono)/, ayuda: '+56 9 y 8 números' },
          { k: 'saldo', t: 'Debe hoy', tipo: 'plata', tope: 50000000, al: /^(deuda|saldo|debe)/, ayuda: 'lo que te debe hoy, sin $ ni puntos (vacío = 0)' }, { k: 'apodo', t: 'Apodo', max: 40 }, { k: 'nota', t: 'Nota', max: 200 }],
        ejemplos: [{ nombre: 'María González', telefono: '+56 9 1234 5678', saldo: 15000, apodo: 'Vecina del 3', nota: '' }, { nombre: 'Pedro Soto', telefono: '912345679', saldo: 0, apodo: '', nota: 'Paga los viernes' }],
        existe: (f) => S.clientes.some((c) => mismo(c.nombre, f.nombre)),
        guardar: async (filas) => {
          if (!aut.checked) throw new Error('Marca arriba "Mis clientes me autorizaron"');
          let creados = 0; const errores = [];
          for (const f of filas) {
            try {
              const r = await rpc('crear_cliente', { p_nombre: f.nombre, p_apodo: f.apodo || null, p_telefono: f.telefono || null, p_rut: null, p_nota: f.nota || null, p_limite: null, p_pin: null,
                p_saldo_inicial: f.saldo || 0, p_forzar: false, p_autorizado: true });
              if (r && r.duplicado) errores.push({ fila: f._fila, msg: 'ya existe (mismo teléfono)' }); else creados++;
            } catch (e) { errores.push({ fila: f._fila, msg: LC.traducir(e).message }); if (e.pista === 'PLAN') break; }
          }
          local.set('lc-autoriza', true);
          await cargarClientes();
          return { creados, actualizados: 0, errores };
        },
        listo: (r) => { if (!(r.errores || []).length) { router(); toast('✅ ' + r.creados + ' creados'); } } });
    });
    return d;
  }

  function filaCliente(c) {
    const hoy = hoyISO();
    let sub = c.apodo ? c.apodo + ' · ' : '';
    if (c.estado === 'archivado') sub += 'Archivado';
    else if (c.fuera_de_plan) sub += '🔒 Fuera del plan (solo cobro)';
    else if (c.bloqueado) sub += '🚫 Solo cobro';
    else if (c.saldo > 0 && c.atrasado) sub += 'Atrasado desde ' + fechaCorta(c.prox_venc);
    else if (c.saldo > 0 && c.prox_venc) sub += 'Vence ' + (c.prox_venc === hoy ? 'hoy' : fechaCorta(c.prox_venc));
    else if (c.saldo < 0) sub += 'Saldo a favor';
    else sub += 'Al día';
    return el('a', { class: 'item', href: '#cliente/' + c.id },
      avatar(c.nombre),
      el('div', { class: 'crece' }, el('div', { class: 'nom' }, c.nombre, prem() && c.puntaje !== 'nuevo' ? ' ' : '', prem() ? puntajeTag(c.puntaje, true) : null),
        el('div', { class: 'sub ' + (c.saldo > 0 && c.atrasado ? 'rojo' : '') }, sub)),
      el('div', { class: 'monto ' + (c.saldo > 0 ? 'rojo' : 'verde') }, c.saldo > 0 ? pesos(c.saldo) : c.saldo < 0 ? '+' + pesos(-c.saldo) : '✓'));
  }
  function puntajeTag(p, mini) {
    const m = { bueno: ['verde', '👍 Buen pagador'], regular: ['naranjo', '⚠️ Regular'], riesgoso: ['rojo', '🚩 Riesgoso'], nuevo: ['', '🆕 Nuevo'] }[p] || ['', p];
    if (mini && p === 'nuevo') return null;
    return el('span', { class: 'tag ' + m[0] }, mini ? m[1].split(' ')[0] : m[1]);
  }

  // ---------- Formulario de cliente ----------
  async function formCliente(c) {
    const nuevo = !c;
    const f = {
      nombre: el('input', { maxlength: 60, autocomplete: 'off' }), apodo: el('input', { maxlength: 30, placeholder: 'Ej: la vecina del 5' }),
      telefono: el('input', { type: 'tel', inputmode: 'tel', placeholder: '+56 9 1234 5678' }), rut: el('input', { placeholder: '12.345.678-5' }),
      nota: el('textarea', { maxlength: 200, placeholder: 'Solo la ves tú (el cliente no la ve)' }), limite: el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 5000000 }),
      pin: el('input', { inputmode: 'numeric', maxlength: 4, placeholder: 'Últimos 4 del teléfono' }), saldo: el('input', { type: 'number', inputmode: 'numeric', min: 0, placeholder: '0' }),
      autoriza: el('input', { type: 'checkbox', id: 'autoriza', checked: local.get('lc-autoriza', false) }),
    };
    if (c) { f.nombre.value = c.nombre; f.apodo.value = c.apodo || ''; f.telefono.value = V.telBonito(c.telefono); f.rut.value = c.rut ? V.rutBonito(c.rut) : ''; f.nota.value = c.nota || ''; f.limite.value = c.limite || ''; }
    const err = el('div', { class: 'error' });
    const campo = (t, i, a) => el('div', { class: 'campo' }, el('label', null, t), i, a ? el('div', { class: 'ayuda' }, a) : null);
    const cont = el('div', null,
      campo('Nombre *', f.nombre), campo('Apodo o referencia', f.apodo), campo('Teléfono (WhatsApp)', f.telefono, 'Necesario para cobrarle y enviarle su link.'),
      el('details', null, el('summary', { class: 'sutil', style: 'margin-bottom:10px;cursor:pointer' }, 'Más datos (RUT, nota, límite' + (nuevo ? ', PIN, saldo anterior' : '') + ')'),
        campo('RUT', f.rut), campo('Nota interna', f.nota),
        prem() && esDueno() ? campo('Límite de fiado para este cliente', f.limite, 'Vacío = usa el límite general.') : null,
        nuevo ? campo('PIN del link (4 números)', f.pin, 'Si lo dejas vacío, son los últimos 4 dígitos de su teléfono.') : null,
        nuevo ? campo('Saldo que ya te debe (del cuaderno)', f.saldo) : null),
      nuevo ? el('label', { class: 'check', for: 'autoriza' }, f.autoriza, el('span', null, 'El cliente me autorizó a registrar sus datos para llevar su cuenta.')) : null,
      err);
    // Los errores se muestran pegados al campo que hay que corregir (y la pantalla sube hasta él).
    const enCampo = (input, msg) => { const e = new Error(msg); e.campo = input; return e; };
    const revisar = (input, fn) => { try { return fn(); } catch (e) { throw enCampo(input, e.message); } };
    const mostrarError = (e) => {
      cont.querySelectorAll('.malo').forEach((x) => x.classList.remove('malo'));
      cont.querySelectorAll('.error.de-campo').forEach((x) => x.remove());
      const msg = LC.traducir(e).message;
      const campo = e.campo || (/tel[eé]fono/i.test(msg) ? f.telefono : /\bRUT\b/.test(msg) ? f.rut : /\bPIN\b/.test(msg) ? f.pin : /saldo inicial/i.test(msg) ? f.saldo : /límite debe/i.test(msg) ? f.limite : null);
      err.textContent = msg;
      if (campo && campo.isConnected) {
        const d = campo.closest('details'); if (d) d.open = true;
        campo.classList.add('malo');
        const caja = campo.closest('.campo');
        if (caja) caja.append(el('div', { class: 'error de-campo' }, '⚠️ ' + msg));
        campo.scrollIntoView({ block: 'center', behavior: 'smooth' });
        try { campo.focus({ preventScroll: true }); } catch (x) { /* nada */ }
      } else err.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    const ok = await dialogo(nuevo ? 'Nuevo cliente' : 'Editar cliente', cont, [{ texto: 'Cancelar', valor: null }, { texto: 'Guardar', clase: 'primario', valor: true, antes: async () => {
      err.textContent = '';
      try {
        const nombre = f.nombre.value.trim().replace(/\s+/g, ' ');
        if (nombre.length < 2) throw enCampo(f.nombre, 'El nombre debe tener entre 2 y 60 letras');
        const tel = revisar(f.telefono, () => V.telefono(f.telefono.value)); const rut = revisar(f.rut, () => V.rut(f.rut.value));
        const lim = f.limite.value ? Math.round(Number(f.limite.value)) : null;
        if (lim != null && (lim < 0 || lim > 5000000)) throw enCampo(f.limite, 'El límite debe ser entre $0 y $5.000.000');
        if (nuevo) {
          if (f.pin.value && !/^\d{4}$/.test(f.pin.value)) throw enCampo(f.pin, 'El PIN debe tener 4 números');
          const saldo = f.saldo.value ? Math.round(Number(f.saldo.value)) : 0;
          if (saldo < 0 || saldo > 9999999) throw enCampo(f.saldo, 'El saldo inicial debe ser entre $0 y $9.999.999');
          if (!f.autoriza.checked) throw enCampo(f.autoriza, 'Marca que el cliente te autorizó');
          local.set('lc-autoriza', true);
          const params = { p_nombre: nombre, p_apodo: f.apodo.value, p_telefono: tel, p_rut: rut, p_nota: f.nota.value, p_limite: lim, p_pin: f.pin.value || null, p_saldo_inicial: saldo, p_forzar: false, p_autorizado: true };
          let r = await conCarga(() => rpc('crear_cliente', params));
          if (r.duplicado) {
            const otra = await confirmar('¿Es otra persona?', 'Ya tienes a ' + r.duplicado.nombre + (r.duplicado.telefono ? ' (' + r.duplicado.telefono + ')' : '') + '. ¿Quieres crear otro cliente igual? Te sugerimos agregarle un apodo.', 'Sí, es otra persona');
            if (!otra) return false;
            r = await conCarga(() => rpc('crear_cliente', { ...params, p_forzar: true }));
          }
          await cargarClientes();
          toast('Cliente creado ✓' + (r.sin_pin ? ' · Define su PIN antes de enviarle el link' : ''));
          location.hash = 'cliente/' + r.id;
        } else {
          await conCarga(() => rpc('editar_cliente', { p_id: c.id, p_nombre: nombre, p_apodo: f.apodo.value, p_telefono: tel, p_rut: rut, p_nota: f.nota.value, p_limite: lim }));
          await cargarClientes(); toast('Guardado ✓'); router(true);
        }
        return true;
      } catch (e) { if (e.pista === 'PLAN') { error(e); return true; } mostrarError(e); return false; }
    } }]);
    return ok;
  }

  async function pasarCuaderno() {
    const filas = el('div', { class: 'col' });
    const agregar = () => filas.append(el('div', { class: 'grid3', style: 'grid-template-columns:2fr 1.5fr 1fr' },
      el('input', { placeholder: 'Nombre', maxlength: 60 }), el('input', { placeholder: 'Teléfono', type: 'tel', inputmode: 'tel' }), el('input', { placeholder: 'Debe $', type: 'number', inputmode: 'numeric', min: 0 })));
    for (let i = 0; i < 5; i++) agregar();
    const aut = el('input', { type: 'checkbox', id: 'autc' });
    const res = el('div', { class: 'sutil' });
    await dialogo('Pasar mi cuaderno', el('div', null, el('p', { class: 'sutil' }, 'Escribe tus clientes y lo que te deben hoy. El PIN de cada uno serán los últimos 4 dígitos de su teléfono.'),
      filas, el('button', { class: 'btn texto', type: 'button', onclick: agregar }, '+ Agregar fila'),
      el('label', { class: 'check mt', for: 'autc' }, aut, 'Mis clientes me autorizaron a registrar sus datos.'), res),
    [{ texto: 'Cancelar', valor: null }, { texto: 'Guardar todos', clase: 'primario', valor: true, antes: async () => {
      if (!aut.checked) { res.textContent = 'Marca la casilla de autorización'; return false; }
      const datos = [...filas.children].map((r) => [...r.children].map((i) => i.value.trim())).filter((r) => r[0]);
      if (!datos.length) { res.textContent = 'Escribe al menos un nombre'; return false; }
      let ok = 0; const malos = [];
      await conCarga(async () => {
        for (const [n, t, s] of datos) {
          try {
            const r = await rpc('crear_cliente', { p_nombre: n, p_apodo: null, p_telefono: V.telefono(t), p_rut: null, p_nota: null, p_limite: null, p_pin: null, p_saldo_inicial: s ? Math.round(Number(s)) : 0, p_forzar: false, p_autorizado: true });
            if (r.duplicado) malos.push(n + ': ya existe'); else ok++;
          } catch (e) { malos.push(n + ': ' + LC.traducir(e).message); if (e.pista === 'PLAN') break; }
        }
      });
      local.set('lc-autoriza', true);
      await cargarClientes();
      toast(ok + ' clientes guardados ✓');
      if (malos.length) { res.textContent = 'No se guardaron: ' + malos.join(' · '); return false; }
      router(); return true;
    } }]);
  }

  // ================= FICHA DEL CLIENTE =================
  async function vCliente(id, pestana) {
    let c = cliente(id);
    if (!c) { await cargarClientes().catch(() => {}); c = cliente(id); }
    if (!c) { pintar(el('div', { class: 'vacio' }, 'Cliente no encontrado.', el('br'), el('a', { href: '#clientes' }, 'Volver'))); return; }
    pestana = pestana || 'movimientos';
    const lim = (prem() && c.limite) || S.neg.limite_general || null;
    const usado = lim ? Math.min(100, Math.round(Math.max(c.saldo, 0) * 100 / lim)) : 0;
    const estadoTxt = c.estado === 'archivado' ? el('span', { class: 'tag' }, 'Archivado') : c.fuera_de_plan ? el('span', { class: 'tag naranjo' }, '🔒 Fuera del plan') : c.bloqueado ? el('span', { class: 'tag rojo' }, '🚫 Solo cobro') : null;
    const cuerpo = el('div');
    pintar(
      el('div', { class: 'fila mb' }, el('a', { class: 'btn-icono', href: '#clientes', 'aria-label': 'Volver', style: 'text-decoration:none' }, '←'),
        avatar(c.nombre), el('div', { class: 'crece' }, el('h2', { style: 'margin:0' }, c.nombre), el('div', { class: 'sutil' }, [c.apodo, V.telBonito(c.telefono)].filter(Boolean).join(' · ') || 'Sin teléfono')),
        estadoTxt),
      el('div', { class: 'tarjeta centro' },
        el('div', { class: 'sutil' }, c.saldo > 0 ? 'Debe' : c.saldo < 0 ? 'Saldo a favor del cliente' : 'Estado'),
        el('div', { class: 'saldo-gigante ' + (c.saldo > 0 ? 'rojo' : 'verde') }, c.saldo > 0 ? pesos(c.saldo) : c.saldo < 0 ? pesos(-c.saldo) : 'Al día ✓'),
        c.saldo > 0 && c.prox_venc ? el('div', { class: c.atrasado ? 'rojo' : 'sutil' }, (c.atrasado ? 'Atrasado desde ' : 'Próximo vencimiento: ') + fechaCorta(c.prox_venc) + ' (' + relativo(c.prox_venc) + ')') : null,
        lim ? el('div', { class: 'mt' }, el('div', { class: 'barra ' + (usado >= 100 ? 'lleno' : usado >= 80 ? 'alerta' : '') }, el('i', { style: 'width:' + usado + '%' })), el('div', { class: 'sutil mt' }, 'Límite de fiado: ' + pesos(lim) + ' (' + usado + '% usado)')) : null,
        prem() ? el('div', { class: 'mt' }, puntajeTag(c.puntaje)) : null),
      el('div', { class: 'acciones mb' },
        el('a', { class: 'btn rojo', href: '#anotar/' + c.id + '/fiado' }, el('span', { class: 'ico' }, '＋'), 'Fiado'),
        el('a', { class: 'btn verde', href: '#anotar/' + c.id + '/abono' }, el('span', { class: 'ico' }, '－'), 'Abono'),
        el('button', { class: 'btn wsp', type: 'button', onclick: () => cobrar(c.id) }, el('span', { class: 'ico' }, '💬'), 'Cobrar'),
        el('button', { class: 'btn', type: 'button', onclick: () => compartirLink(c.id) }, el('span', { class: 'ico' }, '🔗'), 'Link'),
        esDueno() && c.saldo > 0 ? el('button', { class: 'btn', type: 'button', onclick: () => acuerdo(c) }, el('span', { class: 'ico' }, '📝'), 'Acuerdo') : null),
      el('div', { class: 'chips' }, [['movimientos', 'Movimientos'], ['cuotas', 'Cuotas'], ['datos', 'Datos']].map(([v, t]) =>
        el('a', { class: 'chip' + (pestana === v ? ' activo' : ''), href: '#cliente/' + c.id + '/' + v, style: 'text-decoration:none' }, t))),
      cuerpo);
    if (pestana === 'cuotas') return pCuotas(c, cuerpo);
    if (pestana === 'datos') return pDatos(c, cuerpo);
    return pMovimientos(c, cuerpo);
  }

  async function pMovimientos(c, cuerpo) {
    cuerpo.append(el('div', { class: 'vacio' }, el('div', { class: 'spinner', style: 'margin:auto' })));
    const [{ data, error: e }, estFiados] = await Promise.all([sb.from('movimientos').select('*').eq('cliente', c.id).order('fecha', { ascending: false }).limit(300),
      rpc('estado_fiados', { p_cliente: c.id }).catch(() => [])]);
    if (e) throw LC.traducir(e);
    const pagos = Object.fromEntries((estFiados || []).map((x) => [x.id, x]));
    const pend = cola().filter((m) => m.cliente === c.id);
    vaciar(cuerpo);
    if (!data.length && !pend.length) { cuerpo.append(el('div', { class: 'lista' }, el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '📒'), 'Sin movimientos todavía.'))); return; }
    const chat = el('div', { class: 'chat' }), barra = el('div');
    // QA 1.8.29: barra universal (modo datos, desde 6 movimientos): tipo, medio, estado y fecha. Lo "por subir" siempre se ve arriba.
    const tipoM = (m) => (m.tipo === 'cargo' ? (m.venta ? 'venta' : 'fiado') : m.tipo);
    const accM = { texto: (m) => [m.descripcion, m.medio, m.reclamo_motivo].filter(Boolean).join(' '), nombre: (m) => m.descripcion || '', fecha: (m) => m.fecha, tipo: tipoM, medio: (m) => (m.tipo === 'abono' ? m.medio || '' : ''),
      est: (m) => [m.anulado_at ? 'anulado' : 'vigente', !m.anulado_at && m.confirmacion === 'reclamado' && 'reclamado'].filter(Boolean), monto: (m) => m.monto };
    let fxM = null;
    const pintarMovs = () => {
      vaciar(chat);
      for (const m of pend) chat.append(el('div', { class: 'burbuja ' + (m.tipo === 'cargo' ? 'cargo' : 'abono') }, el('div', { class: 'm' }, pesos(m.monto)), el('div', { class: 'd' }, m.descripcion || (m.tipo === 'cargo' ? 'Fiado' : 'Abono')), el('div', { class: 'meta' }, '⏳ Por subir' + (m.error ? ' · ❌ ' + m.error : ''))));
      let dia = '';
      const L = fxM ? fxM.filtrar(data, accM) : data;
      if (!L.length) chat.append(el('div', { class: 'vacio' }, 'Ningún movimiento coincide.'));
      for (const m of L) {
      const d = fechaLarga(m.fecha);
      if (d !== dia) { chat.append(el('div', { class: 'dia' }, d)); dia = d; }
      const tipo = m.tipo === 'cargo' || (m.tipo === 'ajuste' && m.signo === 1) ? 'cargo' : m.tipo === 'abono' ? 'abono' : 'ajuste';
      const etiqueta = m.tipo === 'cargo' ? (m.venta ? 'Venta en cuotas' : 'Fiado') : m.tipo === 'abono' ? 'Abono' + (m.medio ? ' · ' + m.medio : '') : 'Ajuste ' + (m.signo === 1 ? '(suma)' : '(resta)');
      const conf = m.tipo === 'cargo' ? (m.confirmacion === 'reconocido' ? ' · ✓ confirmado' : m.confirmacion === 'reclamado' ? ' · ⚠️ reclamado' : '') : '';
      const ep = !m.anulado_at && !m.venta && m.signo === 1 ? pagos[m.id] : null;
      const pagado = ep && ep.pagado >= ep.monto;
      const b = el('div', { class: 'burbuja ' + tipo + (m.anulado_at ? ' anulado' : ''), role: 'button', tabindex: 0, onclick: () => menuMovimiento(m, c, ep) },
        el('div', { class: 'm' }, (m.signo === 1 ? '+' : '−') + pesos(m.monto)),
        el('div', { class: 'd' }, m.descripcion || etiqueta),
        el('div', { class: 'meta' }, (m.descripcion ? etiqueta + ' · ' : '') + hora(m.fecha) + (m.vence && m.tipo === 'cargo' && !m.venta ? ' · vence ' + fechaCorta(m.vence) : '') + conf),
        m.anulado_at ? el('div', { class: 'meta rojo' }, 'Anulado: ' + (m.motivo_anulacion || '')) : null,
        m.confirmacion === 'reclamado' && !m.anulado_at ? el('div', { class: 'meta rojo' }, 'Reclamo: ' + (m.reclamo_motivo || '') + (m.respuesta ? ' · Respuesta: ' + m.respuesta : '')) : null,
        m.foto_path && !m.anulado_at ? el('div', { class: 'meta' }, '📎 Con comprobante') : null,
        ep ? (pagado ? el('div', { class: 'meta verde', style: 'font-weight:700' }, '✓ Pagado')
          : el('div', { class: 'fila', style: 'gap:6px;margin-top:6px;flex-wrap:wrap' }, ep.pagado > 0 ? el('span', { class: 'meta' }, 'Abonado ' + pesos(ep.pagado) + ' · falta ' + pesos(ep.monto - ep.pagado)) : null,
            el('button', { class: 'btn chico verde', type: 'button', onclick: (ev) => { ev.stopPropagation(); pagarFiado(m, c); } }, '✅ Ya me pagó'))) : null);
      chat.append(b);
      }
      if (!prem()) chat.append(el('p', { class: 'sutil centro' }, 'En el plan Free ves los últimos 6 meses. El saldo siempre es exacto.'));
    };
    let listo = false;
    if (window.CFX_FILTRO) fxM = CFX_FILTRO.montar(barra, { buscar: 'Buscar movimiento…', clave: 'bil-movs', min: 6,
      grupos: [{ k: 'tipo', t: 'Tipo', op: [['fiado', 'Fiado'], ['venta', 'Venta en cuotas'], ['abono', 'Abono'], ['ajuste', 'Ajuste']] }, { k: 'medio', t: 'Medio', auto: true },
        { k: 'est', t: 'Estado', op: [['vigente', 'Vigente'], ['anulado', 'Anulado'], ['reclamado', '⚠️ Con reclamo']] }],
      fecha: true, orden: [['', 'Recientes'], ['antiguo', 'Antiguos'], ['monto', 'Mayor monto']], alCambiar: () => { if (listo) pintarMovs(); } });
    listo = true;
    pintarMovs();
    cuerpo.append(barra, chat);
  }

  async function menuMovimiento(m, c, ep) {
    if (m.anulado_at) return;
    const yo = m.creado_por === S.uid && (Date.now() - new Date(m.creado_at)) < 10 * 60 * 1000;
    const puedeAnular = (esDueno() || yo);
    const botones = [{ texto: 'Cerrar', valor: null }];
    if (m.confirmacion === 'reclamado' && !m.respuesta && esDueno()) botones.push({ texto: 'Responder reclamo', clase: 'primario', valor: 'reclamo' });
    if (ep && ep.pagado < ep.monto) botones.push({ texto: '✅ Ya me pagó', clase: 'verde', valor: 'pagar' });
    if (m.signo === -1) botones.push(m.foto_path ? { texto: '📎 Ver comprobante', valor: 'foto' } : { texto: '📎 Adjuntar comprobante', valor: 'adjuntar' });
    if (m.tipo !== 'ajuste') botones.push({ texto: '🧾 Recibo' + (prem() ? '' : ' 🔒'), valor: 'recibo' });
    if (puedeAnular) botones.push({ texto: m.venta ? 'Anular venta' : 'Anular', clase: 'peligro', valor: 'anular' });
    const info = el('div', null,
      el('p', null, el('strong', null, (m.signo === 1 ? '+' : '−') + pesos(m.monto)), ' · ', m.descripcion || (m.tipo === 'cargo' ? (m.venta ? 'Venta en cuotas' : 'Fiado') : m.tipo === 'abono' ? 'Abono' : 'Ajuste')),
      el('p', { class: 'sutil' }, 'Fecha: ' + fechaHora(m.fecha) + (m.vence && m.tipo === 'cargo' ? ' · Vence: ' + fechaCorta(m.vence) : '')),
      m.tipo === 'cargo' ? el('p', { class: 'sutil' }, m.confirmacion === 'reconocido' ? '✓ El cliente confirmó este cargo.' : m.confirmacion === 'reclamado' ? '⚠️ Reclamo del cliente: ' + (m.reclamo_motivo || '') : 'El cliente aún no lo confirma.') : null,
      !puedeAnular && !esDueno() ? el('p', { class: 'sutil' }, 'Como ayudante solo puedes anular lo tuyo en los primeros 10 minutos.') : null);
    const r = await dialogo('Movimiento', info, botones);
    if (r === 'recibo') return enviarRecibo(m, c);
    if (r === 'pagar') return pagarFiado(m, c);
    if (r === 'foto') return verFoto(m.foto_path);
    if (r === 'adjuntar') return adjuntarFoto(m);
    if (r === 'anular') {
      const mot = await pedirTexto(m.venta ? 'Anular venta en cuotas' : 'Anular movimiento', 'Motivo', { min: 5, max: 100, placeholder: 'Ej: me equivoqué de cliente', boton: 'Anular', clase: 'rojo' });
      if (!mot) return;
      try {
        await conCarga(() => m.venta ? rpc('anular_venta_cuotas', { p_venta: m.venta, p_motivo: mot }) : rpc('anular_movimiento', { p_id: m.id, p_motivo: mot }));
        await cargarClientes(); toast('Anulado ✓'); router(true);
      } catch (e) { error(e); }
    } else if (r === 'reclamo') {
      const mantener = el('select', null, el('option', { value: '1' }, 'Mantener el cargo (es correcto)'), el('option', { value: '0' }, 'Anular el cargo (el cliente tiene razón)'));
      const txt = el('textarea', { maxlength: 150, placeholder: 'Respuesta que verá el cliente' });
      const ok = await dialogo('Responder reclamo', el('div', null, el('p', { class: 'sutil' }, 'Reclamo: ' + (m.reclamo_motivo || '')), el('div', { class: 'campo' }, mantener), el('div', { class: 'campo' }, txt)),
        [{ texto: 'Cancelar', valor: null }, { texto: 'Responder', clase: 'primario', valor: true }]);
      if (!ok) return;
      try { await conCarga(() => rpc('responder_reclamo', { p_mov: m.id, p_mantener: mantener.value === '1', p_comentario: txt.value })); await cargarClientes(); await refrescarEstado(); toast('Respuesta enviada ✓'); router(true); } catch (e) { error(e); }
    }
  }

  // ---------- Cuotas ----------
  async function pCuotas(c, cuerpo) {
    const { data: ventas, error: e } = await sb.from('ventas_cuotas').select('*, cuotas(*)').eq('cliente', c.id).order('creado', { ascending: false });
    if (e) throw LC.traducir(e);
    const hoy = hoyISO();
    cuerpo.append(el('button', { class: 'btn primario ancho mb', type: 'button', onclick: () => formCuotas(c) }, '＋ Nueva venta en cuotas'));
    if (!ventas.length) { cuerpo.append(el('div', { class: 'lista' }, el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '📆'), 'Sin ventas en cuotas.'))); return; }
    for (const v of ventas) {
      const cs = (v.cuotas || []).sort((a, b) => a.numero - b.numero);
      const sig = v.estado === 'activa' ? cs.find((q) => q.pagado < q.monto) : null;
      cuerpo.append(el('div', { class: 'tarjeta' + (v.estado === 'anulada' ? ' anulado' : ''), style: v.estado === 'anulada' ? 'opacity:.55' : '' },
        el('div', { class: 'fila entre' }, el('strong', null, v.descripcion), el('span', { class: 'tag ' + (v.estado === 'pagada' ? 'verde' : v.estado === 'anulada' ? '' : 'marca') }, v.estado)),
        el('div', { class: 'sutil' }, pesos(v.total) + (v.pie ? ' · pie ' + pesos(v.pie) : '') + ' · ' + v.n + ' cuotas ' + v.frecuencia + 's'),
        el('div', { class: 'lista mt' }, cs.map((q) => {
          const pagada = q.pagado >= q.monto, atr = !pagada && q.vence < hoy, pronto = !pagada && !atr && q.vence <= sumarDias(hoy, 3);
          const esSig = sig && q.numero === sig.numero, espera = !pagada && !esSig && v.estado === 'activa';
          return el('div', { class: 'item', style: 'cursor:default' + (espera ? ';opacity:.6' : '') }, el('div', { class: 'crece' }, el('div', { class: 'nom' }, 'Cuota ' + q.numero + ' · ' + pesos(q.monto)),
            el('div', { class: 'sub' }, 'Vence ' + fechaCorta(q.vence) + (q.pagado && !pagada ? ' · pagado ' + pesos(q.pagado) : ''))),
          el('span', { class: 'tag ' + (pagada ? 'verde' : atr ? 'rojo' : pronto ? 'naranjo' : '') }, pagada ? 'Pagada ✓' : espera ? '🔒 ' + (atr ? 'Atrasada' : 'Aún no') : atr ? 'Atrasada' : pronto ? 'Por vencer' : 'Pendiente'),
          esSig ? el('button', { class: 'btn chico verde', type: 'button', onclick: () => marcarPagada(c, v, q) }, '✅ Marcar pagada') : null);
        })),
        v.estado !== 'anulada' && (esDueno() || v.creado_por === S.uid) ? el('button', { class: 'btn peligro chico mt', type: 'button', onclick: async () => {
          const mot = await pedirTexto('Anular venta en cuotas', 'Motivo', { min: 5, max: 100, boton: 'Anular', clase: 'rojo', ayuda: 'Si ya hubo abonos, quedan a favor del cliente o pagan otras deudas.' });
          if (!mot) return;
          try { await conCarga(() => rpc('anular_venta_cuotas', { p_venta: v.id, p_motivo: mot })); await cargarClientes(); toast('Venta anulada'); router(true); } catch (er) { error(er); }
        } }, 'Anular venta') : null));
    }
  }

  // ---------- Pago de un fiado: todo o una parte, con foto del comprobante opcional ----------
  async function subirFotoPago(archivo) {
    const blob = await LC.achicarImagen(archivo, LC.FOTO('comprobante').lado, LC.FOTO('comprobante').kb * 1024);
    const ruta = S.neg.id + '/pagos/' + uuid() + (blob.type === 'image/webp' ? '.webp' : '.jpg');
    const { error: e } = await sb.storage.from('comprobantes').upload(ruta, blob, { contentType: blob.type });
    if (e) throw LC.traducir(e);
    return ruta;
  }
  async function pagarFiado(m, c) {
    let pre;
    try { pre = await conCarga(() => rpc('pagar_fiado', { p_id: uuid(), p_mov: m.id, p_monto: null, p_medio: 'efectivo', p_foto: null, p_confirmar: false })); } catch (e) { return error(e); }
    let todo = true, medio = 'transferencia';
    const monto = el('input', { type: 'number', inputmode: 'numeric', min: 1, max: pre.total, placeholder: 'Ej: 2000' });
    const foto = el('input', { type: 'file', accept: 'image/*' });
    const segm = el('div', { class: 'segmento' }), chips = el('div', { class: 'chips' }), parte = el('div', { class: 'campo mt' }, el('label', null, '¿Cuánto abonó?'), monto);
    const err = el('div', { class: 'error' });
    const pintarP = () => {
      vaciar(segm).append(el('button', { type: 'button', class: todo ? 'activo' : '', onclick: () => { todo = true; pintarP(); } }, 'Pagó todo'),
        el('button', { type: 'button', class: !todo ? 'activo' : '', onclick: () => { todo = false; pintarP(); setTimeout(() => monto.focus(), 50); } }, 'Abonó una parte'));
      parte.classList.toggle('oculto', todo);
      vaciar(chips).append(...[['transferencia', '🏦 Transferencia'], ['efectivo', '💵 Efectivo'], ['otro', '💳 Link de pago']].map(([k, t]) =>
        el('button', { type: 'button', class: 'chip' + (medio === k ? ' activo' : ''), onclick: () => { medio = k; pintarP(); } }, t)));
    };
    pintarP();
    let res = null;
    await dialogo('Ya me pagó', el('div', null,
      el('p', { class: 'sutil' }, c.nombre + ' · ' + (m.descripcion || 'Fiado') + ' de ' + pesos(m.monto)),
      el('div', { class: 'saldo-gigante verde', style: 'font-size:1.8em' }, pesos(pre.total)),
      el('p', { class: 'sutil', style: 'margin-top:-6px' }, 'Falta para dejar este fiado pagado'),
      pre.previo > 0 ? el('p', { class: 'naranjo' }, 'Incluye ' + pesos(pre.previo) + ' de deuda más antigua: los pagos siempre cubren primero lo más antiguo.') : null,
      segm, parte,
      el('h3', { class: 'mt' }, '¿Cómo te pagó?'), chips,
      el('div', { class: 'campo mt' }, el('label', null, '📎 Foto del comprobante (opcional)'), foto, el('div', { class: 'ayuda' }, 'Queda guardada en este pago.')), err),
    [{ texto: 'Cancelar', valor: null }, { texto: 'Confirmar pago', clase: 'primario', valor: true, antes: async () => {
      err.textContent = '';
      const v = todo ? null : Math.round(Number(monto.value));
      if (!todo && (!v || v < 1 || v > pre.total)) { err.textContent = 'Escribe un monto entre $1 y ' + pesos(pre.total); monto.classList.add('malo'); return false; }
      try {
        const ruta = foto.files[0] ? await conCarga(() => subirFotoPago(foto.files[0])) : null;
        res = await conCarga(() => rpc('pagar_fiado', { p_id: uuid(), p_mov: m.id, p_monto: v, p_medio: medio, p_foto: ruta, p_confirmar: true }));
        return true;
      } catch (e) { err.textContent = LC.traducir(e).message; return false; }
    } }]);
    if (!res) return;
    await cargarClientes();
    const c2 = cliente(c.id) || c;
    const mov = { tipo: 'abono', signo: -1, monto: res.monto, fecha: new Date().toISOString(), medio: medio === 'otro' ? 'link de pago' : medio, descripcion: 'Pago de ' + (m.descripcion || 'fiado') };
    toast((res.al_dia ? 'Fiado pagado ✓' : 'Abono de ' + pesos(res.monto) + ' ✓') + ' · Saldo ' + pesos(res.saldo), { accion: { texto: '🧾 Recibo' + (prem() ? '' : ' 🔒'), fn: () => enviarRecibo(mov, c2) } });
    refrescarEstado().catch(() => {}); router(true);
  }
  async function verFoto(ruta) {
    const { data, error: e } = await sb.storage.from('comprobantes').createSignedUrl(ruta, 600);
    if (e || !data) return toast('No se pudo abrir la foto', { error: true });
    await dialogo('Comprobante', el('img', { src: data.signedUrl, alt: 'Comprobante', style: 'width:100%;border-radius:12px' }));
  }
  async function adjuntarFoto(m) {
    const foto = el('input', { type: 'file', accept: 'image/*' }), err = el('div', { class: 'error' });
    await dialogo('Adjuntar comprobante', el('div', null, el('p', { class: 'sutil' }, 'Abono de ' + pesos(m.monto) + ' del ' + fechaCorta(m.fecha)), foto, err),
      [{ texto: 'Cancelar', valor: null }, { texto: 'Guardar', clase: 'primario', valor: true, antes: async () => {
        if (!foto.files[0]) { err.textContent = 'Elige la foto'; return false; }
        try { const ruta = await conCarga(() => subirFotoPago(foto.files[0])); await rpc('adjuntar_foto', { p_mov: m.id, p_foto: ruta }); return true; }
        catch (e) { err.textContent = LC.traducir(e).message; return false; }
      } }]).then((ok) => { if (ok) { toast('Comprobante guardado ✓'); router(true); } });
  }

  // El cliente pagó la cuota que toca: el servidor calcula cuánto falta para dejarla pagada y anota el abono.
  async function marcarPagada(c, v, q) {
    let pre;
    try { pre = await conCarga(() => rpc('pagar_cuota', { p_id: uuid(), p_venta: v.id, p_numero: q.numero, p_medio: 'efectivo', p_confirmar: false })); } catch (e) { return error(e); }
    let medio = 'transferencia';
    const chips = el('div', { class: 'chips' });
    const pintarM = () => { vaciar(chips).append(...[['transferencia', '🏦 Transferencia'], ['efectivo', '💵 Efectivo'], ['otro', '💳 Link de pago']].map(([k, t]) =>
      el('button', { type: 'button', class: 'chip' + (medio === k ? ' activo' : ''), onclick: () => { medio = k; pintarM(); } }, t))); };
    pintarM();
    const ok = await dialogo('Cuota ' + q.numero + ' de ' + v.n + ' pagada', el('div', null,
      el('p', { class: 'sutil' }, c.nombre + ' · ' + v.descripcion),
      el('div', { class: 'saldo-gigante verde', style: 'font-size:1.9em' }, pesos(pre.monto)),
      pre.previo > 0 ? el('p', { class: 'naranjo' }, 'Incluye ' + pesos(pre.previo) + ' de una deuda más antigua: los pagos siempre cubren primero lo más antiguo.') : null,
      el('h3', null, '¿Cómo te pagó?'), chips,
      el('p', { class: 'sutil mt' }, 'Se anota como abono y se habilita la cuota siguiente.')),
    [{ texto: 'Cancelar', valor: null }, { texto: 'Confirmar pago', clase: 'primario', valor: true }]);
    if (!ok) return;
    try {
      const r = await conCarga(() => rpc('pagar_cuota', { p_id: uuid(), p_venta: v.id, p_numero: q.numero, p_medio: medio, p_confirmar: true }));
      await cargarClientes();
      const c2 = cliente(c.id) || c;
      const mov = { tipo: 'abono', signo: -1, monto: r.monto, fecha: new Date().toISOString(), medio: medio === 'otro' ? 'link de pago' : medio, descripcion: 'Cuota ' + q.numero + ' de ' + v.n + ' · ' + v.descripcion };
      toast('Cuota ' + q.numero + ' pagada ✓ · Saldo ' + pesos(r.saldo), { accion: { texto: '🧾 Recibo' + (prem() ? '' : ' 🔒'), fn: () => enviarRecibo(mov, c2) } });
      refrescarEstado().catch(() => {}); router(true);
    } catch (e) { error(e); }
  }

  function calendario(total, pie, n, frec, primera) {
    const fin = total - pie, base = Math.floor(fin / n), out = [];
    for (let i = 1; i <= n; i++) {
      let f;
      if (frec === 'semanal') f = sumarDias(primera, 7 * (i - 1));
      else if (frec === 'quincenal') f = sumarDias(primera, 14 * (i - 1));
      else {
        const [y, m, d] = primera.split('-').map(Number); const mm = m - 1 + (i - 1); const yy = y + Math.floor(mm / 12); const mes = ((mm % 12) + 12) % 12;
        const ult = new Date(Date.UTC(yy, mes + 1, 0)).getUTCDate();
        f = yy + '-' + String(mes + 1).padStart(2, '0') + '-' + String(Math.min(d, ult)).padStart(2, '0');
      }
      out.push({ n: i, monto: i === n ? fin - base * (n - 1) : base, vence: f });
    }
    return out;
  }

  async function formCuotas(c) {
    if (c.bloqueado || c.fuera_de_plan || c.estado !== 'activo') { toast('Este cliente no admite más deuda (solo cobro o archivado).', { error: true }); return; }
    const desc = el('input', { maxlength: 80, placeholder: 'Ej: Zapatillas Nike' });
    const total = el('input', { type: 'number', inputmode: 'numeric', min: 1000, placeholder: '60000' });
    const pie = el('input', { type: 'number', inputmode: 'numeric', min: 0, placeholder: '0' });
    const n = el('select', null, Array.from({ length: 23 }, (_, i) => el('option', { value: i + 2, selected: i + 2 === 3 }, (i + 2) + ' cuotas')));
    const frec = el('select', null, el('option', { value: 'mensual' }, 'Mensual'), el('option', { value: 'quincenal' }, 'Quincenal'), el('option', { value: 'semanal' }, 'Semanal'));
    const primera = el('input', { type: 'date', min: hoyISO(), max: sumarDias(hoyISO(), 60), value: sumarDias(hoyISO(), 30) });
    const prev = el('div', { class: 'lista' }); const err = el('div', { class: 'error' });
    const ver = () => {
      vaciar(prev); err.textContent = '';
      const t = Math.round(Number(total.value)), p = Math.round(Number(pie.value || 0));
      if (!t || t < 1000) return; if (p >= t) { err.textContent = 'El pie debe ser menor que el total'; return; }
      calendario(t, p, Number(n.value), frec.value, primera.value || hoyISO()).forEach((q) => prev.append(el('div', { class: 'item', style: 'cursor:default' }, el('span', { class: 'crece' }, 'Cuota ' + q.n + ' · ' + fechaCorta(q.vence)), el('strong', null, pesos(q.monto)))));
    };
    [total, pie, n, frec, primera].forEach((x) => x.addEventListener('input', ver));
    const campo = (t, i) => el('div', { class: 'campo' }, el('label', null, t), i);
    const id = uuid();
    const r = await dialogo('Venta en cuotas · ' + c.nombre, el('div', null, campo('¿Qué vendiste?', desc), el('div', { class: 'grid2' }, campo('Total', total), campo('Pie (opcional)', pie)),
      el('div', { class: 'grid2' }, campo('Cuotas', n), campo('Frecuencia', frec)), campo('Primera cuota', primera), el('label', null, 'Calendario'), prev, err),
    [{ texto: 'Cancelar', valor: null }, { texto: 'Crear', clase: 'primario', valor: true, antes: async () => {
      const params = { p_id: id, p_cliente: c.id, p_descripcion: desc.value, p_total: Math.round(Number(total.value)), p_pie: Math.round(Number(pie.value || 0)), p_n: Number(n.value), p_frecuencia: frec.value, p_primera: primera.value, p_forzar_limite: false };
      try {
        let res = await conCarga(() => rpc('crear_venta_cuotas', params));
        if (res.limite) {
          if (!esDueno()) { err.textContent = 'Supera el límite de fiado de este cliente.'; return false; }
          if (!await confirmar('Supera el límite', 'Con esta venta el cliente pasa su límite de ' + pesos(res.limite) + '. ¿Crear igual?', 'Crear igual')) return false;
          res = await conCarga(() => rpc('crear_venta_cuotas', { ...params, p_forzar_limite: true }));
        }
        return true;
      } catch (e) { if (e.pista === 'PLAN') { error(e); return true; } err.textContent = e.message; return false; }
    } }]);
    if (!r) return;
    await cargarClientes(); toast('Venta en cuotas creada ✓');
    if (c.telefono && await confirmar('¿Enviar el detalle?', '¿Quieres mandarle el calendario de cuotas por WhatsApp?', 'Enviar')) {
      const cal = calendario(Math.round(Number(total.value)), Math.round(Number(pie.value || 0)), Number(n.value), frec.value, primera.value).map((q) => '• Cuota ' + q.n + ': ' + pesos(q.monto) + ' el ' + fechaCorta(q.vence)).join('\n');
      abrir(wa(c.telefono, 'Hola ' + primerNombre(c.nombre) + ', te dejo el detalle de tu compra en ' + S.neg.nombre + ' (' + desc.value + '):\n' + cal + '\n\nPuedes ver tu cuenta aquí: ' + linkDe(c)));
    }
    router(true);
  }

  // ---------- Datos del cliente ----------
  async function pDatos(c, cuerpo) {
    const { data: recs } = await sb.from('recordatorios').select('canal,tono,at').eq('cliente', c.id).order('at', { ascending: false }).limit(10);
    const acc = (t, fn, clase) => el('button', { class: 'item', type: 'button', onclick: fn }, el('span', { class: 'crece ' + (clase || '') }, t), el('span', { class: 'sutil' }, '›'));
    const est = async (accion, msg) => { try { await conCarga(() => rpc('estado_cliente', { p_id: c.id, p_accion: accion })); await cargarClientes(); await refrescarEstado(); toast(msg); router(true); } catch (e) { error(e); } };
    cuerpo.append(
      el('div', { class: 'tarjeta' },
        dato('Teléfono', V.telBonito(c.telefono) || '—'), dato('RUT', c.rut ? V.rutBonito(c.rut) : '—'), dato('Nota interna', c.nota || '—'),
        dato('Límite de fiado', c.limite ? pesos(c.limite) : S.neg.limite_general ? pesos(S.neg.limite_general) + ' (general)' : 'Sin límite'),
        dato('Link de pago', prem() && c.link_pago ? c.link_pago : S.neg.link_pago ? 'El general de tus Ajustes' : 'Sin link (agrégalo en Ajustes)'),
        dato('Cliente desde', fechaCorta(c.creado))),
      el('div', { class: 'lista' },
        acc('✏️ Editar datos', () => formCliente(c)),
        acc('🔗 Link y PIN', () => compartirLink(c.id)),
        conPro(acc('💳 Link de pago propio de este cliente', async () => {
          const v = await pedirTexto('Link de pago de ' + c.nombre, 'Link (Mercado Pago u otro)', { valor: c.link_pago || '', max: 300, placeholder: 'https://mpago.la/…', ayuda: 'Vacío = usa el link general de tus Ajustes. Útil si cada cliente paga un monto distinto.' });
          if (v == null) return;
          try { await conCarga(() => rpc('guardar_link_pago_cliente', { p_id: c.id, p_link: v })); await cargarClientes(); toast(v ? 'Link de pago guardado ✓' : 'Usará el link general ✓'); router(true); } catch (e) { error(e); }
        }), 'El link de pago propio por cliente es Pro. El link general de tus Ajustes es gratis.'),
        c.fuera_de_plan ? acc('🔓 Incluir en el plan (si hay cupo)', () => est('incluir', 'Cliente incluido ✓')) : null,
        c.estado === 'activo' && !c.fuera_de_plan ? (c.bloqueado ? acc('✅ Permitir fiar de nuevo', () => est('desbloquear', 'Listo ✓')) : acc('🚫 Solo cobro (no fiarle más)', () => est('bloquear', 'Ahora es solo cobro'))) : null,
        c.estado === 'archivado' ? acc('♻️ Reactivar', () => est('reactivar', 'Cliente reactivado ✓')) : acc('🗄️ Archivar (con saldo $0)', () => est('archivar', 'Cliente archivado ✓')),
        conPro(acc('📄 Estado de cuenta (PDF)', () => estadoCuentaPDF(c)), 'El estado de cuenta en PDF es Pro.'),
        esDueno() ? acc('🗑️ Borrar cliente', async () => {
          const conf = await pedirTexto('Borrar cliente', 'Escribe "' + c.nombre + '" para confirmar', { boton: 'Borrar', clase: 'rojo', ayuda: 'Solo con saldo $0. Se borran sus datos personales; los movimientos quedan anónimos para que tus totales cuadren.' });
          if (!conf) return;
          try { await conCarga(() => rpc('borrar_cliente', { p_id: c.id, p_confirmacion: conf })); await cargarClientes(); toast('Cliente borrado'); location.hash = 'clientes'; } catch (e) { error(e); }
        }, 'rojo') : null),
      el('h3', null, 'Recordatorios enviados'),
      el('div', { class: 'lista' }, (recs || []).length ? recs.map((r) => el('div', { class: 'item', style: 'cursor:default' }, el('span', { class: 'crece' }, (r.canal === 'push' ? '🔔 Aviso' : '💬 WhatsApp') + ' · ' + r.tono), el('span', { class: 'sutil' }, fechaHora(r.at))))
        : el('div', { class: 'vacio' }, 'Ninguno todavía.')),
      el('p', { class: 'sutil' }, 'La ley permite máximo 2 recordatorios por semana, separados por 2 días, de lunes a sábado entre 08:00 y 20:00.'));
  }
  const dato = (k, v) => el('div', { class: 'copiar-fila' }, el('div', { class: 'crece' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v)));

  // ---------- Link del cliente ----------
  const linkDe = (c) => RAIZ + 'c/#' + c.link_codigo;
  const primerNombre = (n) => String(n || '').split(' ')[0];
  async function compartirLink(id) {
    const c = cliente(id); if (!c) return;
    let info;
    try { info = await conCarga(() => rpc('link_cliente', { p_id: id, p_regenerar: false, p_pin: null })); } catch (e) { return error(e); }
    const url = RAIZ + 'c/#' + info.codigo;
    const pinTxt = S.neg.pin_activo ? (info.tiene_pin ? 'Su PIN: últimos 4 dígitos de su teléfono (o el que definiste).' : '⚠️ Este cliente aún no tiene PIN. Defínelo abajo.') : 'El PIN está desactivado en Ajustes.';
    const r = await dialogo('Link de ' + c.nombre, el('div', null,
      el('p', { class: 'sutil' }, 'Con este link tu cliente ve su saldo, sus cuotas y tus datos para transferir, y sube el comprobante.'),
      el('div', { class: 'tarjeta plana', style: 'word-break:break-all' }, url),
      el('p', { class: 'sutil' }, pinTxt),
      info.bloqueado ? el('p', { class: 'rojo' }, 'El link está bloqueado por intentos fallidos. Genera uno nuevo.') : null,
      el('div', { class: 'col' },
        el('button', { class: 'btn wsp', type: 'button', disabled: !c.telefono || info.bloqueado, onclick: () => abrir(wa(c.telefono, 'Hola ' + primerNombre(c.nombre) + ', aquí puedes ver tu cuenta en ' + S.neg.nombre + ' cuando quieras: ' + url + (S.neg.pin_activo ? '\nTu PIN son los últimos 4 dígitos de tu teléfono.' : ''))) }, '💬 Enviar por WhatsApp'),
        el('button', { class: 'btn', type: 'button', onclick: () => copiar(url, 'Link copiado ✓') }, '📋 Copiar link'))),
    [{ texto: 'Cerrar', valor: null }, { texto: 'Cambiar PIN', valor: 'pin' }, { texto: 'Nuevo link', valor: 'nuevo' }]);
    if (r === 'pin') {
      const pin = await pedirTexto('PIN de ' + c.nombre, 'Nuevo PIN (4 números)', { inputmode: 'numeric', max: 4, validar: (v) => /^\d{4}$/.test(v) ? null : 'Deben ser 4 números' });
      if (!pin) return;
      try { await conCarga(() => rpc('link_cliente', { p_id: id, p_regenerar: false, p_pin: pin })); toast('PIN cambiado ✓. Avísale a tu cliente.'); } catch (e) { error(e); }
    } else if (r === 'nuevo') {
      if (!await confirmar('¿Generar un link nuevo?', 'El link anterior dejará de funcionar al instante. Úsalo si el link se compartió con otra persona o se bloqueó.', 'Generar')) return;
      try { await conCarga(() => rpc('link_cliente', { p_id: id, p_regenerar: true, p_pin: null })); await cargarClientes(); toast('Link nuevo listo ✓'); compartirLink(id); } catch (e) { error(e); }
    }
  }

  // ---------- Cobrar ----------
  const PLANTILLAS = {
    amable: '¡Hola {nombre}! 😊 Te escribo de {negocio}. {cobro}',
    neutral: 'Hola {nombre}, te recordamos de parte de {negocio}: {cobro}',
    firme: 'Hola {nombre}. Te escribimos de {negocio}. {cobro} Te pedimos ponerte al día o escribirnos para acordar una fecha.',
  };
  const linkPagoDe = (c) => (prem() && c.link_pago) || S.neg.link_pago || '';
  const incluirCuenta = () => local.get('lc-incluir-cuenta', true);
  // La próxima cuota por pagar de cada cliente (la más antigua sin pagar de sus ventas activas).
  async function proximasCuotas(clienteId) {
    let q = sb.from('ventas_cuotas').select('id,cliente,descripcion,n,cuotas(numero,monto,pagado,vence)').eq('estado', 'activa');
    if (clienteId) q = q.eq('cliente', clienteId);
    const { data, error: e } = await q;
    if (e) throw LC.traducir(e);
    const m = {};
    for (const v of data || []) for (const k of v.cuotas || []) {
      if (k.pagado >= k.monto) continue;
      const x = { venta: v.id, numero: k.numero, n: v.n, descripcion: v.descripcion, pendiente: k.monto - k.pagado, vence: k.vence };
      const y = m[v.cliente];
      if (!y || x.vence < y.vence || (x.vence === y.vence && x.numero < y.numero)) m[v.cliente] = x;
    }
    return m;
  }
  function textoCobro(c, q) {
    if (q) {
      return 'Tu cuota ' + q.numero + ' de ' + q.n + ' (' + q.descripcion + ') es de ' + pesos(q.pendiente) + (q.vence < hoyISO() ? ', vencida desde el ' : ', con vencimiento el ') + fechaCorta(q.vence) + '.'
        + (c.saldo > q.pendiente ? ' Tu saldo total es de ' + pesos(c.saldo) + '.' : '');
    }
    return 'Tu saldo pendiente es de ' + pesos(c.saldo) + (c.prox_venc && c.atrasado ? ', vencido desde el ' + fechaCorta(c.prox_venc) : c.prox_venc ? ', con vencimiento el ' + fechaCorta(c.prox_venc) : '') + '.';
  }
  // Mensaje de cobro: monto (cuota que toca o saldo), link de pago, datos de transferencia y, si se quiere, el link para ver su cuenta.
  function armarMensaje(tono, c, info) {
    info = info || {};
    const q = info.cuota, pago = linkPagoDe(c), b = S.neg.banco || {};
    const cuenta = info.cuenta !== false && c.link_codigo ? linkDe(c) : '';
    const pinTxt = cuenta && S.neg.pin_activo ? ' (tu PIN son los últimos 4 dígitos de tu teléfono)' : '';
    const propia = tono === 'propio' && S.neg.plantilla_propia ? S.neg.plantilla_propia : null;
    let t;
    if (propia) {
      t = propia.replace(/\{saldo\}/g, pesos(c.saldo)).replace(/\{cuota\}/g, pesos(q ? q.pendiente : c.saldo))
        .replace(/\{fecha\}/g, c.prox_venc && c.atrasado ? ', vencido desde el ' + fechaCorta(c.prox_venc) : c.prox_venc ? ', con vencimiento el ' + fechaCorta(c.prox_venc) : '')
        .replace(/\{link\}/g, cuenta ? cuenta + pinTxt : '').replace(/\{pago\}/g, pago);
    } else {
      const cobro = textoCobro(c, q);
      t = (PLANTILLAS[tono] || PLANTILLAS.amable).replace('{cobro}', tono === 'neutral' ? cobro.charAt(0).toLowerCase() + cobro.slice(1) : cobro);
    }
    t = t.replace(/\{nombre\}/g, primerNombre(c.nombre)).replace(/\{negocio\}/g, S.neg.nombre);
    const extra = [];
    if (pago && !(propia && propia.includes('{pago}'))) extra.push('💳 Paga aquí: ' + pago);
    if (b.numero) extra.push('🏦 ' + (pago ? 'O transfiere a: ' : 'Transfiere a: ') + [b.banco, b.tipo, 'N° ' + b.numero, b.rut ? 'RUT ' + V.rutBonito(b.rut) : '', b.titular].filter(Boolean).join(' · '));
    if (cuenta && !(propia && propia.includes('{link}'))) extra.push('📋 Ve tu cuenta aquí: ' + cuenta + pinTxt);
    return t + (extra.length ? '\n\n' + extra.join('\n') : '') + (tono === 'amable' && !propia ? '\n\n¡Gracias!' : '');
  }
  function casillaCuenta(alCambiar) {
    const chk = el('input', { type: 'checkbox', id: 'inclCuenta', checked: incluirCuenta(), onchange: () => { local.set('lc-incluir-cuenta', chk.checked); alCambiar(); } });
    return el('label', { class: 'check mt', for: 'inclCuenta' }, chk, el('span', null, 'Incluir el link para ver su cuenta ', el('span', { class: 'sutil' }, '(con PIN)')));
  }
  async function cobrar(id) {
    const c = cliente(id); if (!c) return;
    if (c.saldo <= 0) { toast('Este cliente no tiene deuda ✓'); return; }
    let p;
    try { p = await conCarga(() => rpc('puede_cobrar', { p_cliente: id })); } catch (e) { return error(e); }
    if (!p.ok) {
      const prox = new Date(p.proxima);
      await dialogo('Todavía no se puede cobrar', el('div', null, el('p', null, p.motivo),
        el('p', null, el('strong', null, 'Podrás enviarlo el ' + fechaLarga(p.proxima) + ' desde las ' + prox.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' }) + ' hrs.')),
        el('p', { class: 'sutil' }, 'Esto lo pide la ley de cobranza (Ley 19.496): de lunes a sábado de 08:00 a 20:00, sin feriados, máximo 2 por semana.')));
      return;
    }
    let tono = 'amable';
    // G94 📈 Cobranza escalonada: el tono sube solo según los días de atraso (≤ 7 amable · ≤ 20 neutral · más firme).
    const atraso = c.saldo > 0 && c.prox_venc ? Math.max(0, Math.round((new Date(hoyISO() + 'T12:00:00') - new Date(String(c.prox_venc).slice(0, 10) + 'T12:00:00')) / 86400000)) : 0;
    const escal = mod('escalonado');
    if (escal) tono = atraso > 20 ? 'firme' : atraso > 7 ? 'neutral' : 'amable';
    const info = { cuota: (await proximasCuotas(id).catch(() => ({})))[id], cuenta: incluirCuenta() };
    const prev = el('div', { class: 'tarjeta plana', style: 'white-space:pre-wrap;word-break:break-word' });
    const tonos = el('div', { class: 'segmento' });
    const pintarT = () => { vaciar(tonos); [['amable', 'Amable'], ['neutral', 'Neutral'], ['firme', 'Firme'], ['propio', 'Propio']].forEach(([v, t]) => {
      const bloqueado = v !== 'amable' && !prem() && !(escal && v !== 'propio'); if (v === 'propio' && prem() && !S.neg.plantilla_propia) return;
      tonos.append(el('button', { type: 'button', class: (tono === v ? 'activo' : '') + (bloqueado ? ' bloq-pro' : ''), onclick: () => { if (bloqueado) return alPlan('Los tonos neutral, firme y tu mensaje propio son Pro.'); tono = v; pintarT(); } }, t + (bloqueado ? ' 🔒' : '')));
    }); prev.textContent = armarMensaje(tono, c, info); };
    pintarT();
    const casilla = casillaCuenta(() => { info.cuenta = incluirCuenta(); pintarT(); });
    const botones = [{ texto: 'Cancelar', valor: null }];
    if (p.push) botones.push({ texto: '🔔 Aviso', valor: 'push' });
    botones.push({ texto: '💬 WhatsApp', clase: 'wsp', valor: 'wsp' });
    const r = await dialogo('Cobrar a ' + c.nombre, el('div', null, escal ? el('p', { class: 'sutil', id: 'tonoAuto' }, '📈 Tono elegido solo: ' + (atraso > 0 ? atraso + ' días de atraso' : 'sin atraso')) : null, tonos, el('div', { class: 'mt' }, prev), casilla,
      !linkPagoDe(c) && esDueno() ? el('p', { class: 'sutil' }, '💡 Agrega tu link de pago en Ajustes y saldrá aquí.') : null,
      !c.telefono ? el('p', { class: 'rojo' }, 'Este cliente no tiene teléfono. Agrégalo en sus datos.') : null,
      el('p', { class: 'sutil' }, 'Se registra como recordatorio de cobro (máximo 2 por semana).')), botones);
    if (!r) return;
    const texto = armarMensaje(tono, c, info);
    try {
      const res = await conCarga(() => rpc('registrar_recordatorio', { p_cliente: id, p_canal: r === 'push' ? 'push' : 'whatsapp', p_tono: tono, p_texto: texto }));
      if (!res.ok) { toast(res.motivo + ' Próximo: ' + fechaLarga(res.proxima), { error: true, ms: 6000 }); return; }
      if (r === 'push') toast('Aviso enviado ✓'); else abrir(wa(c.telefono, texto));
    } catch (e) { error(e); }
  }

  // ================= ANOTAR =================
  // G186 🗄️ Productos en un cajón (núcleo CFX_CAJON, modo sumar) y 🧮 calculadora (CFX_CALC) junto a los montos rápidos.
  const cajonProductos = (o) => ({ titulo: 'Productos', ico: 'bolsa', sumar: true, buscar: 'Buscar producto…', cuenta: o.cuenta, alTocar: o.alTocar,
    items: () => S.productos.map((p) => ({ id: p.id, t: p.nombre, cat: p.categoria || '', precio: pesos(o.precio(p)), sub: p.stock != null ? 'Quedan ' + p.stock : '' })),
    resumen: (els, L) => els.length ? els.map((x) => x.t).join(', ') : 'Toca para elegir (' + L.length + ')' });
  const botonCalc = (leer, usar) => window.CFX_CALC ? el('button', { class: 'chip', type: 'button', 'aria-label': 'Calculadora', onclick: () => CFX_CALC.abrir({ valor: Number(leer()) || 0, titulo: 'Calculadora', alUsar: usar }) }, '🧮 Calcular') : null;

  async function vAnotar(id, tipoIni) {
    if (!id) return menuAnotar();
    if (id === 'fiado' || id === 'abono') return elegirCliente(id);
    if (id === 'ingreso' || id === 'gasto') return formCaja(id, esDia(tipoIni) && tipoIni < hoyISO() ? tipoIni : '');
    const c = cliente(id);
    if (!c) { location.hash = 'anotar'; return; }
    let tipo = tipoIni === 'abono' ? 'abono' : 'fiado';
    if (tipoIni !== 'fiado' && (c.bloqueado || c.fuera_de_plan || c.estado !== 'activo') && c.saldo > 0) tipo = 'abono';
    let monto = '', desc = '', medio = 'efectivo', fecha = '', vence = '';
    let cjFiado = null; const nFiado = {};
    const pantalla = el('div', { class: 'pantalla-monto' });
    const seg = el('div', { class: 'segmento' });
    const descIn = el('input', { maxlength: 80, placeholder: 'Detalle (opcional): pan, leche…' });
    descIn.oninput = () => { desc = descIn.value; };
    const extra = el('div'), completar = el('div');
    const pintarTodo = () => {
      vaciar(seg).append(
        el('button', { type: 'button', class: 'fiado' + (tipo === 'fiado' ? ' activo' : ''), onclick: () => { tipo = 'fiado'; pintarTodo(); } }, '＋ Fiado'),
        el('button', { type: 'button', class: 'abono' + (tipo === 'abono' ? ' activo' : ''), onclick: () => { tipo = 'abono'; pintarTodo(); } }, '－ Abono'));
      pantalla.className = 'pantalla-monto ' + tipo;
      pantalla.textContent = monto ? pesos(Number(monto)) : '$0';
      vaciar(extra); vaciar(completar);
      if (tipo === 'abono') {
        extra.append(el('div', { class: 'chips' }, [['efectivo', '💵 Efectivo'], ['transferencia', '🏦 Transferencia'], ['otro', 'Otro']].map(([v, t]) =>
          el('button', { type: 'button', class: 'chip' + (medio === v ? ' activo' : ''), onclick: () => { medio = v; pintarTodo(); } }, t))));
        // Lejos del teclado para no tocarlo por error: solo escribe el monto, igual hay que tocar Guardar.
        if (c.saldo > 0) completar.append(el('button', { class: 'btn texto chico', type: 'button', onclick: () => { monto = String(c.saldo); pintarTodo(); } }, 'Escribir todo lo que debe (' + pesos(c.saldo) + ')'));
      } else if (S.productos.length) {
        // G186: productos en el cajón del núcleo (el mismo nodo en cada repintado, así no se cierra solo).
        if (!cjFiado && window.CFX_CAJON) { const caja = el('div'); cjFiado = CFX_CAJON.montar(caja, cajonProductos({ precio: (p) => p.precio, cuenta: (id) => nFiado[id] || 0,
          alTocar: (id) => { const p = S.productos.find((x) => String(x.id) === id); if (!p) return; nFiado[id] = (nFiado[id] || 0) + 1;
            monto = String((Number(monto) || 0) + p.precio); desc = desc ? desc + ', ' + p.nombre : p.nombre; descIn.value = desc; pintarTodo(); } })); }
        if (cjFiado) { extra.append(cjFiado.raiz.parentNode); cjFiado.pintar(); }
        else extra.append(el('div', { class: 'rapidos' }, S.productos.map((p) => el('button', { class: 'chip', type: 'button', onclick: () => {
          monto = String((Number(monto) || 0) + p.precio); desc = desc ? desc + ', ' + p.nombre : p.nombre; descIn.value = desc; pintarTodo();
        } }, p.nombre + ' ' + pesos(p.precio)))));
      }
    };
    const tecla = (k) => {
      if (k === '⌫') monto = monto.slice(0, -1);
      else if (k === 'C') monto = '';
      else if (k.startsWith('+')) monto = String((Number(monto) || 0) + Number(k.slice(1)));
      else if ((monto + k).length <= 7) monto = (monto === '0' ? '' : monto) + k;
      if (Number(monto) > 9999999) monto = '9999999';
      pintarTodo();
      if (navigator.vibrate) navigator.vibrate(8);
    };
    const opciones = el('details', { class: 'mt' }, el('summary', { class: 'sutil', style: 'cursor:pointer' }, 'Fecha y vencimiento'),
      el('div', { class: 'grid2 mt' },
        el('div', { class: 'campo' }, el('label', null, 'Fecha'), el('input', { type: 'date', max: hoyISO(), min: sumarDias(hoyISO(), esDueno() ? -365 : -3), oninput: (e) => { fecha = e.target.value; } })),
        el('div', { class: 'campo' }, el('label', null, 'Vence (fiado)'), el('input', { type: 'date', min: hoyISO(), oninput: (e) => { vence = e.target.value; } }))),
      el('div', { class: 'ayuda' }, 'Por defecto: hoy, y vence según tus Ajustes (' + ({ 0: 'el mismo día', 7: '7 días', 15: '15 días', 30: '30 días', fin: 'fin de mes' }[S.neg.venc_defecto]) + ').'));
    const guardar = el('button', { class: 'btn primario ancho mt', type: 'button', onclick: async () => {
      const m = V.monto(monto);
      if (!m) { toast('Escribe un monto', { error: true }); return; }
      guardar.disabled = true;
      try { await guardarMovimiento(c, tipo, m, desc, medio, fecha, vence); } finally { guardar.disabled = false; }
    } }, 'Guardar');
    pintar(
      el('div', { class: 'fila mb' }, el('a', { class: 'btn-icono', href: '#cliente/' + c.id, style: 'text-decoration:none', 'aria-label': 'Volver' }, '←'), avatar(c.nombre),
        el('div', { class: 'crece' }, el('strong', null, c.nombre), el('div', { class: 'sutil' }, 'Debe ' + pesos(Math.max(c.saldo, 0)))),
        el('button', { class: 'btn chico', type: 'button', onclick: () => { location.hash = 'anotar/' + tipo; } }, 'Cambiar')),
      seg, pantalla, extra,
      el('div', { class: 'teclado mt' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => el('button', { type: 'button', onclick: () => tecla(k), 'aria-label': k === '⌫' ? 'Borrar' : k === 'C' ? 'Limpiar' : k }, k))),
      el('div', { class: 'rapidos' }, botonCalc(() => monto, (n) => { monto = String(Math.min(Math.round(n), 9999999)); pintarTodo(); }),
        ['+500', '+1000', '+5000', '+10000'].map((k) => el('button', { class: 'chip', type: 'button', onclick: () => tecla(k) }, '+' + pesos(Number(k.slice(1)))))),
      completar,
      el('div', { class: 'mt' }, descIn),
      opciones,
      el('button', { class: 'btn ancho mt', type: 'button', onclick: () => formCuotas(c) }, '📆 Es una venta en cuotas'),
      guardar);
    pintarTodo();
    // G192 🧮 Calculadora FLOTANTE (núcleo): solo en esta pantalla, se mueve con el dedo; "Usar" escribe el monto.
    if (window.CFX_CALC && CFX_CALC.flotante) CFX_CALC.flotante({ en: pantalla, id: 'venta', valor: () => monto, alUsar: (n) => { monto = String(Math.min(Math.max(Math.round(n), 0), 9999999)); pintarTodo(); } });
  }

  async function guardarMovimiento(c, tipo, monto, desc, medio, fecha, vence) {
    const mov = { id: uuid(), cliente: c.id, tipo: tipo === 'fiado' ? 'cargo' : 'abono', monto, descripcion: desc || null, medio: tipo === 'abono' ? medio : null,
      fecha: fecha ? new Date(fecha + 'T' + new Date().toTimeString().slice(0, 8)).toISOString() : new Date().toISOString(), vence: tipo === 'fiado' && vence ? vence : null };
    if (mov.tipo === 'cargo' && (c.bloqueado || c.fuera_de_plan || c.estado !== 'activo')) {
      if (c.fuera_de_plan) return alPlan('Este cliente quedó en "solo cobro" por el límite del plan Free. Activa Pro o archiva clientes saldados.');
      toast('Este cliente es "solo cobro": no se le puede anotar más deuda.', { error: true }); return;
    }
    if (!navigator.onLine) return encolar(mov, c);
    const params = { p_id: mov.id, p_cliente: c.id, p_tipo: mov.tipo, p_monto: monto, p_descripcion: mov.descripcion, p_medio: mov.medio, p_fecha: mov.fecha, p_vence: mov.vence, p_signo: null, p_forzar_limite: false, p_confirmar_dup: false };
    try {
      let r = await conCarga(() => rpc('registrar_movimiento', params));
      if (r.duplicado) {
        if (!await confirmar('¿Anotar de nuevo?', 'Hace menos de un minuto anotaste ' + pesos(monto) + ' a ' + c.nombre + '. ¿Es otro movimiento?', 'Sí, anotar')) return;
        r = await conCarga(() => rpc('registrar_movimiento', { ...params, p_confirmar_dup: true }));
      }
      if (r.limite) {
        if (!await confirmar('Supera el límite de fiado', c.nombre + ' debe ' + pesos(r.saldo) + ' y su límite es ' + pesos(r.limite) + '. ¿Anotar igual?', 'Anotar igual', 'rojo')) return;
        r = await conCarga(() => rpc('registrar_movimiento', { ...params, p_forzar_limite: true, p_confirmar_dup: true }));
      }
      if (!r.ok) return;
      if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
      await cargarClientes().catch(() => {});
      location.hash = 'cliente/' + c.id;
      toast((mov.tipo === 'cargo' ? 'Fiado ' : 'Abono ') + pesos(monto) + ' ✓ · Saldo ' + pesos(r.saldo), { accion: { texto: 'Deshacer', fn: async () => {
        try { await rpc('anular_movimiento', { p_id: mov.id, p_motivo: 'Deshecho al instante' }); await cargarClientes(); toast('Deshecho'); router(true); } catch (e) { error(e); }
      } } });
      refrescarEstado().catch(() => {});
    } catch (e) {
      if (e.pista === 'RED') return encolar(mov, c);
      error(e);
    }
  }
  function encolar(mov, c) {
    guardarCola([...cola(), mov]);
    const i = S.clientes.findIndex((x) => x.id === c.id);
    if (i >= 0) { S.clientes[i] = { ...c, saldo: c.saldo + (mov.tipo === 'cargo' ? mov.monto : -mov.monto) }; local.set('lc-clientes-' + S.uid, S.clientes); }
    toast('Guardado sin internet ⏳ Se subirá solo.');
    location.hash = 'cliente/' + c.id;
  }

  function menuAnotar() {
    const t = (h, cls, ico, tit, sub) => el('a', { class: 'tile ' + cls, href: h }, el('span', { class: 'ico' }, ico), tit, el('small', { class: 'sutil' }, sub));
    pintar(el('h2', null, '¿Qué quieres anotar?'),
      el('div', { class: 'tiles' },
        t('#anotar/ingreso', 'verde', '🟢', 'Venta o ingreso', 'Plata que entró'),
        t('#anotar/gasto', 'rojo', '🔴', 'Gasto', 'Plata que salió'),
        t('#anotar/fiado', '', '📒', 'Fiado', 'Te quedaron debiendo'),
        t('#anotar/abono', '', '💵', 'Abono', 'Te pagaron una deuda')),
      el('p', { class: 'sutil mt' }, 'Los abonos de tus clientes también aparecen en tu caja como ingreso.'));
  }

  function elegirCliente(tipo) {
    const busc = el('input', { type: 'search', placeholder: '🔎 Buscar cliente', 'aria-label': 'Buscar cliente' });
    const lista = el('div', { class: 'lista' });
    let fx = null;
    const pintarL = () => {
      const q = norm(busc.value);
      let l = S.clientes.filter((c) => c.estado === 'activo' || c.saldo > 0);
      // G196 CM #4 🔎: con el núcleo, el buscador con filtros (CFX_FILTRO): Deben / Al día y orden Recientes · A–Z · Mayor deuda.
      if (fx) l = fx.filtrar(l.slice().sort((a, b) => (b.ultimo_mov || '') > (a.ultimo_mov || '') ? 1 : -1), { texto: (c) => (c.nombre || '') + ' ' + (c.apodo || ''), nombre: (c) => c.nombre, deuda: (c) => c.saldo > 0 ? 'debe' : 'aldia', saldo: (c) => +c.saldo || 0 });
      else if (q) l = l.filter((c) => norm(c.nombre).includes(q) || norm(c.apodo).includes(q));
      else l = l.sort((a, b) => (b.ultimo_mov || '') > (a.ultimo_mov || '') ? 1 : -1);
      vaciar(lista);
      lista.append(el('button', { class: 'item', type: 'button', onclick: () => formCliente() }, el('div', { class: 'avatar', style: 'background:var(--marca)' }, '＋'), el('div', { class: 'crece nom' }, 'Nuevo cliente')));
      l.slice(0, 50).forEach((c) => lista.append(el('a', { class: 'item', href: '#anotar/' + c.id + '/' + (tipo || 'fiado') }, avatar(c.nombre), el('div', { class: 'crece' }, el('div', { class: 'nom' }, c.nombre), el('div', { class: 'sub' }, c.apodo || (c.saldo > 0 ? 'Debe ' + pesos(c.saldo) : 'Al día'))),
        el('div', { class: 'monto ' + (c.saldo > 0 ? 'rojo' : 'verde') }, c.saldo > 0 ? pesos(c.saldo) : '✓'))));
    };
    busc.oninput = pintarL;
    const barra = window.CFX_FILTRO ? el('div') : busc;
    pintar(el('div', { class: 'fila mb' }, el('a', { class: 'btn-icono', href: '#anotar', style: 'text-decoration:none', 'aria-label': 'Volver' }, '←'),
      el('h2', { style: 'margin:0' }, tipo === 'abono' ? '¿Quién te pagó?' : '¿A quién le fías?')), barra, el('div', { class: 'mt' }, lista));
    if (barra !== busc) fx = CFX_FILTRO.montar(barra, { buscar: 'Buscar cliente', grupos: [{ k: 'deuda', t: 'Estado', op: [['debe', 'Deben'], ['aldia', 'Al día']] }],
      orden: [['', 'Recientes'], ['az', 'A–Z'], ['saldo', 'Mayor deuda']], alCambiar: () => { if (fx) pintarL(); } });
    pintarL();
    if (S.clientes.length > 8) setTimeout(() => (fx ? barra.querySelector('input') || busc : busc).focus(), 50);
  }

  // ================= MÁS =================
  function vMas() {
    const p = S.st.pendientes || {}, pl = S.st.plan, cfg = S.st.config, u = S.st.uso || {}, ln = cfg.lim_normal || {};
    const diasP = pl.prueba_hasta ? Math.max(0, Math.ceil((new Date(pl.prueba_hasta) - Date.now()) / 86400000)) : 0;
    const sub = pl.estado === 'pro' ? (pl.en_gracia ? '⚠️ Tu Pro venció: paga para no perderlo' : 'Pro pagado hasta el ' + fechaLarga(pl.hasta))
      : pl.estado === 'prueba' ? '🎁 Prueba Pro: ' + (diasP <= 1 ? 'termina hoy' : 'te quedan ' + diasP + ' días') : 'Plan Free · gratis para siempre';
    // Menú común del núcleo (CFX_MENU): perfil arriba, opciones por grupo; las de Configuración se abren en una hoja desde abajo.
    const caja = el('div');
    pintar(caja);
    const icoH = (n, t) => LC.ico(n, t).outerHTML;
    // Mi plan: estado, uso (Free) y, si falta pagar, toca y abre el pago (antes era la tarjeta de arriba con "Pasar a Pro").
    const uso = pl.estado === 'free' && esDueno() ? [ln.clientes && 'Clientes ' + (u.clientes || 0) + '/' + ln.clientes, ln.movimientos && 'Movimientos del mes ' + (u.movimientos || 0) + '/' + ln.movimientos].filter(Boolean).join(' · ') : '';
    const pagar = esDueno() && !pl.pago_pendiente && (pl.estado !== 'pro' || pl.en_gracia);
    const g = 'Tu negocio', d = esDueno();
    const proPide = (msg) => (prem() ? null : () => alPlan(msg));
    const items = [
      { k: 'comprobantes', ico: icoH('recibo', 20), t: 'Comprobantes', dato: p.comprobantes || '', grupo: g, ir: '#comprobantes' },
      d && { k: 'cobranza', ico: icoH('megafono', 20), t: 'Cobrar a todos de una', dato: prem() ? '' : '🔒 PRO', grupo: g, accion: proPide('Cobrar a todos de una es Pro: ves quién te debe y le mandas el mensaje con un toque.') || (() => { location.hash = 'cobranza'; }) },
      d && { k: 'reportes', ico: icoH('grafico', 20), t: 'Reportes', grupo: g, ir: '#reportes' },
      d && { k: 'conexiones', ico: icoH('enlace', 20), t: 'Billeteras conectadas', dato: prem() ? '' : '🔒 PRO', grupo: g, ir: '#conexiones' },
      d && { k: 'productos', ico: icoH('etiqueta', 20), t: 'Productos frecuentes', grupo: g, ir: '#productos' },
      window.CFX_CALC && { k: 'calculadora', ico: '🧮', t: 'Calculadora', d: 'Promedio, %, margen, IVA, cuotas… y tus productos', grupo: g, accion: () => CFX_CALC.abrir({ titulo: 'Calculadora' }) },  // G196 #13 (núcleo)
      d && { k: 'fijos', ico: '🔁', t: 'Gastos fijos', d: 'Se anotan solos cada mes', dato: mod('gastos_fijos') ? '' : '🧩', grupo: g, ir: '#fijos' },
      d && { k: 'contador', ico: '🧮', t: 'Link para el contador', dato: mod('contador') ? '' : '🧩', grupo: g, ir: '#contador' },
      d && { k: 'pagar', ico: '📤', t: 'Cuentas por pagar', d: 'Lo que debes a proveedores', dato: mod('cuentas_pagar') ? '' : '🧩', grupo: g, ir: '#pagar' },
      { k: 'cierre', ico: '💵', t: 'Cierre de caja', d: 'Cuadra el efectivo del día', dato: mod('cierre_caja') ? '' : '🧩', grupo: g, ir: '#cierre' },
      d && { k: 'avisovence', ico: '🔔', t: 'Aviso de vencimiento', d: 'Le avisamos solo al cliente', dato: mod('aviso_vence') ? '' : '🧩', grupo: g, ir: '#avisovence' },
      d && window.CodeFixVitrina && CodeFixVitrina.redes && { k: 'misredes', ico: '📱', t: 'Mis redes', d: 'Instagram, TikTok… con ícono para tus clientes', grupo: g, ir: '#misredes' },  // G141 a (núcleo)
      d && { k: 'estudio', ico: '🎬', t: 'Estudio de contenido', d: 'Ideas para tus redes listas para copiar', dato: mod('estudio') ? '' : '🧩', grupo: g, ir: '#estudio' },  // G112 d (núcleo)
      d && { k: 'recurrentes', ico: '🔁', t: 'Cobros recurrentes', d: 'Lo que tu cliente paga fijo: se avisa y se cobra solo', dato: mod('suscripciones') ? '' : '🧩', grupo: g, ir: '#recurrentes' },  // G162 (núcleo)
      d && { k: 'modulos', ico: '🧩', t: 'Módulos', d: 'Acuerdos, cuentas por pagar, cierre de caja…', grupo: 'Tu plan', ir: '#modulos' },
      cola().length && { k: 'pendientes', ico: icoH('reloj', 20), t: 'Por subir', dato: cola().length, grupo: g, ir: '#pendientes' },
      d && { k: 'premium', ico: icoH('estrella', 20), t: pagar ? (pl.estado === 'pro' ? 'Pagar mi Pro' : 'Pasar a Pro') : 'Mi plan', d: (pl.pago_pendiente ? '⏳ Pago en revisión · ' : '') + sub.replace(/^[^\wÁÉÍÓÚáéíóú¡¿]+/, '') + (uso ? ' · ' + uso : ''),
        dato: planTxt(), grupo: 'Tu plan', accion: pagar ? () => pasarPro() : () => { location.hash = 'plan'; } },
      d && cfg.dias_referido > 0 && { k: 'invitar', ico: icoH('regalo', 20), t: 'Invita y gana', d: cfg.dias_referido + ' días de Pro por cada negocio', grupo: 'Tu plan', ir: '#invita' },
      d && { k: 'ajustes', ico: icoH('ajustes', 20), t: 'Ajustes del negocio', d: 'Nombre, WhatsApp, mensajes y cobros', grupo: 'Configuración', abrir: enHoja(vAjustes), alCerrar: fueraHoja },
      { k: 'cuenta', ico: icoH('usuario', 20), t: 'Mi cuenta', d: 'Verificar, PIN, instalar y reparar', grupo: 'Configuración', abrir: enHoja(vCuenta), alCerrar: fueraHoja },
      { k: 'letra', ico: '🔠', t: 'Letra más grande', dato: document.documentElement.classList.contains('grande') ? 'Sí' : 'No', grupo: 'Configuración', accion: () => {
        const on = !document.documentElement.classList.contains('grande'); document.documentElement.classList.toggle('grande', on); local.set('lc-letra-grande', on); vMas(); } },
      { k: 'ayuda', ico: icoH('ayuda', 20), t: 'Ayuda', d: 'Preguntas frecuentes', grupo: 'Configuración', abrir: enHoja(vAyuda), alCerrar: fueraHoja },
      S.st.es_admin && { k: 'panel', ico: icoH('escudo', 20), t: 'Administración', grupo: 'Tu plan', ir: '../admin/' }
    ];
    window.CFX_MENU.montar(caja, items);
  }

  // ================= COMPROBANTES =================
  async function vComprobantes(arg) {
    const todos = arg === 'todos';
    let q = sb.from('comprobantes').select('id,cliente,monto,fecha,comentario,foto_path,estado,motivo,creado,revisado_at').order('creado', { ascending: false }).limit(100);
    if (!todos) q = q.eq('estado', 'pendiente');
    const { data, error: e } = await q;
    if (e) throw LC.traducir(e);
    const lista = el('div', { class: 'col' });
    if (!data.length) lista.append(el('div', { class: 'lista' }, el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '🧾'), todos ? 'Sin comprobantes.' : 'No hay comprobantes por revisar.')));
    for (const k of data) {
      const c = cliente(k.cliente) || { nombre: 'Cliente' };
      const foto = el('div');
      if (k.foto_path) {
        sb.storage.from('comprobantes').createSignedUrl(k.foto_path, 600).then(({ data: u }) => {
          if (u && u.signedUrl) foto.append(el('img', { class: 'foto-comp mt', src: u.signedUrl, alt: 'Comprobante', loading: 'lazy', onclick: () => abrir(u.signedUrl) }),
            el('button', { class: 'btn chico mt', type: 'button', onclick: () => bajarFoto(u.signedUrl, 'comprobante-' + c.nombre + '-' + k.fecha) }, '⬇️ Descargar'));
        });
      }
      lista.append(el('div', { class: 'tarjeta', 'data-cp': k.id, 'data-cfx-est': k.estado, 'data-cfx-nombre': c.nombre, 'data-cfx-fecha': k.creado, 'data-cfx-monto': k.monto, 'data-cfx-buscar': k.comentario || '' },
        el('div', { class: 'fila entre' }, el('strong', null, c.nombre), el('span', { class: 'tag ' + (k.estado === 'aprobado' ? 'verde' : k.estado === 'rechazado' ? 'rojo' : 'naranjo') }, k.estado)),
        el('div', { class: 'saldo-gigante', style: 'font-size:1.6em' }, pesos(k.monto)),
        el('div', { class: 'sutil' }, 'Transferencia del ' + fechaCorta(k.fecha) + ' · enviado ' + fechaHora(k.creado)),
        k.comentario ? el('p', { class: 'mt' }, '“' + k.comentario + '”') : null,
        k.motivo ? el('p', { class: 'rojo' }, 'Rechazado: ' + k.motivo) : null,
        k.foto_path ? foto : el('p', { class: 'sutil' }, 'Sin foto. Revisa tu cuenta bancaria antes de aprobar.'),
        k.estado === 'pendiente' ? el('div', { class: 'grid2 mt' },
          el('button', { class: 'btn peligro', type: 'button', onclick: () => revisar(k, false) }, 'Rechazar'),
          el('button', { class: 'btn verde', type: 'button', onclick: () => revisar(k, true) }, 'Aprobar')) : null));
    }
    pintar(el('div', { class: 'fila entre mb' }, el('h2', { style: 'margin:0' }, 'Comprobantes'),
      el('a', { class: 'btn chico', href: todos ? '#comprobantes' : '#comprobantes/todos' }, todos ? 'Solo pendientes' : 'Ver todos')),
    el('p', { class: 'sutil' }, 'Antes de aprobar, revisa que la plata haya llegado a tu cuenta. Las fotos se borran solas a los ' + (S.st.config.dias_comprobantes || 30) + ' días.'),
    fxMin(lista, '[data-cp]', { buscar: 'Buscar calificación…', clave: 'bil-comprobantes', fecha: true, orden: [['', 'Recientes'], ['antiguo', 'Antiguos'], ['monto', 'Mayor monto']],
      grupos: [{ k: 'est', t: 'Estado', op: [['pendiente', 'Por revisar'], ['aprobado', 'Aprobado'], ['rechazado', 'Rechazado']] }],
      alElegir: (k, v) => { if (k === 'est' && v && v !== 'pendiente' && !todos) location.hash = '#comprobantes/todos'; } }), lista,
    esDueno() ? el('button', { class: 'btn texto ancho mt', type: 'button', onclick: async () => {
      if (!await confirmar('Limpiar comprobantes', 'Se borran las fotos de los comprobantes ya revisados. Los pagos quedan registrados.', 'Limpiar', 'rojo')) return;
      try { const n = await conCarga(() => rpc('limpiar_comprobantes')); toast(n + ' foto(s) borradas ✓'); vComprobantes(arg); } catch (e) { error(e); }
    } }, '🧹 Limpiar fotos de comprobantes revisados') : null);
  }
  async function bajarFoto(url, nombre) {
    try { const b = await (await fetch(url)).blob(); LC.descargar(norm(nombre).replace(/[^a-z0-9-]+/g, '-') + (b.type === 'image/png' ? '.png' : b.type === 'image/webp' ? '.webp' : '.jpg'), b); } catch (e) { abrir(url); }
  }
  async function revisar(k, aprobar) {
    try {
      if (aprobar) {
        const m = await pedirTexto('Aprobar comprobante', 'Monto recibido', { valor: String(k.monto), inputmode: 'numeric', tipo: 'number', boton: 'Aprobar', clase: 'verde',
          ayuda: 'Corrígelo si llegó un monto distinto.', validar: (v) => V.monto(v) ? null : 'Monto inválido' });
        if (!m) return;
        await conCarga(() => rpc('revisar_comprobante', { p_id: k.id, p_aprobar: true, p_monto: V.monto(m), p_motivo: null }));
        toast('Aprobado ✓ Se registró el abono.');
      } else {
        const mot = el('select', null, ['No llegó la transferencia', 'El monto no coincide', 'La foto no se lee', 'Comprobante repetido', 'Otro'].map((t) => el('option', null, t)));
        const det = el('input', { maxlength: 60, placeholder: 'Detalle (opcional)' });
        const ok = await dialogo('Rechazar comprobante', el('div', null, el('div', { class: 'campo' }, el('label', null, 'Motivo (lo verá el cliente)'), mot), det),
          [{ texto: 'Cancelar', valor: null }, { texto: 'Rechazar', clase: 'rojo', valor: true }]);
        if (!ok) return;
        await conCarga(() => rpc('revisar_comprobante', { p_id: k.id, p_aprobar: false, p_monto: null, p_motivo: mot.value + (det.value ? ': ' + det.value : '') }));
        toast('Comprobante rechazado');
      }
      await Promise.all([cargarClientes(), refrescarEstado()]); router(true);
    } catch (e) { error(e); }
  }

  // ================= REPORTES =================
  let rango = 'mes';
  async function vReportes() {
    if (soloDueno()) return;
    const hoy = hoyISO(), [y, m] = hoy.split('-').map(Number);
    const ini = (yy, mm) => yy + '-' + String(mm).padStart(2, '0') + '-01';
    const finMes = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
    const R = { mes: [ini(y, m), hoy, 'Este mes'], pasado: [ini(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1), finMes(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1), 'Mes pasado'],
      tres: [sumarDias(hoy, -90), hoy, '3 meses'], anio: [ini(y, 1), hoy, 'Este año'] };
    const [d, h] = R[rango];
    const r = await conCarga(() => rpc('reporte', { p_desde: d, p_hasta: h }));
    const max = Math.max(1, ...(r.por_dia || []).map((x) => Math.max(x.fiado || 0, x.cobrado || 0)));
    const pro = await tarjetaReportePro();
    pintar(
      el('h2', null, 'Reportes'),
      pro,
      el('h3', null, 'Fiado y cobros'),
      el('div', { class: 'chips' }, Object.entries(R).map(([k, v]) => el('button', { class: 'chip' + (rango === k ? ' activo' : '') + (k !== 'mes' && !prem() ? ' bloq-pro' : ''), type: 'button', onclick: () => {
        if (k !== 'mes' && !prem()) return alPlan('Los reportes de meses anteriores son Pro.');
        rango = k; vReportes();
      } }, v[2] + (k !== 'mes' && !prem() ? ' 🔒' : '')))),
      r.limitado ? el('div', { class: 'banda aviso' }, 'En el plan Free ves solo el mes actual.') : null,
      el('div', { class: 'grid2 mb' },
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Fiado'), el('div', { class: 'v rojo' }, pesos(r.fiado))),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Cobrado'), el('div', { class: 'v verde' }, pesos(r.cobrado))),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Atrasados hoy'), el('div', { class: 'v rojo' }, pesos(r.atrasados.monto)), el('div', { class: 't' }, r.atrasados.n + ' clientes')),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Cobrado por medio'), el('div', { class: 'sutil' }, Object.entries(r.por_medio || {}).map(([k, v]) => k + ': ' + pesos(v)).join(' · ') || '—'))),
      prem() && r.por_dia && r.por_dia.length ? el('div', { class: 'tarjeta' }, el('h3', null, 'Fiado vs cobrado por día'),
        el('div', { class: 'grafico', role: 'img', 'aria-label': 'Gráfico de fiado y cobrado por día' }, r.por_dia.map((x) => el('div', { title: fechaCorta(x.dia) + ': fiado ' + pesos(x.fiado || 0) + ', cobrado ' + pesos(x.cobrado || 0) },
          el('i', { class: 'f', style: 'height:' + Math.round((x.fiado || 0) * 100 / max) + 'px' }), el('i', { class: 'c', style: 'height:' + Math.round((x.cobrado || 0) * 100 / max) + 'px' })))),
        el('div', { class: 'sutil' }, '🟥 Fiado · 🟩 Cobrado')) : null,
      el('div', { class: 'dos-col' },
        el('div', null, el('h3', null, 'Mayores deudores'), el('div', { class: 'lista' }, r.mayores_deudores.length ? r.mayores_deudores.map((x) => el('div', { class: 'item', style: 'cursor:default' }, avatar(x.nombre), el('span', { class: 'crece nom' }, x.nombre), el('span', { class: 'monto rojo' }, pesos(x.saldo)))) : el('div', { class: 'vacio' }, 'Nadie te debe 🎉'))),
        el('div', null, el('h3', null, 'Mejores pagadores'), prem() ? el('div', { class: 'lista' }, (r.mejores_pagadores || []).length ? r.mejores_pagadores.map((x) => el('div', { class: 'item', style: 'cursor:default' }, avatar(x.nombre), el('span', { class: 'crece nom' }, x.nombre), el('span', { class: 'monto verde' }, pesos(x.pagado)))) : el('div', { class: 'vacio' }, 'Sin pagos en este período.'))
          : conPro(el('button', { class: 'btn ancho', type: 'button' }, 'Ver mejores pagadores'), 'Los mejores pagadores y el gráfico diario son Pro.'))),
      el('h3', { class: 'mt' }, 'Limpiar'),
      (() => { const n = el('div', { class: 'sutil' }, 'Borra fiados, abonos y caja para empezar de cero. Clientes y productos quedan. '); window.CFX_LIMPIAR && CFX_LIMPIAR.boton(n, { nombre: 'Movimientos y caja', borrar: () => rpc('limpiar_reporte'), listo: async () => { await cargarClientes().catch(() => {}); vReportes(); } }); return n; })(),
      el('h3', { class: 'mt' }, 'Exportar'),
      el('div', { class: 'grid2' }, el('button', { class: 'btn', type: 'button', onclick: () => exportar('csv') }, '📄 CSV (todo)'),
        conPro(el('button', { class: 'btn', type: 'button', onclick: () => exportar('excel') }, '📗 Excel'), 'Exportar a Excel ordenado es Pro. El CSV es gratis.')));
  }

  const DIAS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  async function tarjetaReportePro() {
    if (!prem()) {
      return conPro(el('div', { class: 'tarjeta' }, el('h2', null, '📈 Reporte Pro del mes'),
        el('p', { class: 'sutil' }, 'Compara con el mes anterior, mira tu ganancia, tus mejores clientes, el día que más vendes y cuánto llegarías a vender a fin de mes.'),
        el('div', { class: 'grafico', 'aria-hidden': 'true' }, [40, 65, 30, 80, 55, 95, 20].map((h) => el('div', null, el('i', { class: 'c', style: 'height:' + h + 'px' }))))),
      'Los reportes avanzados son Pro.');
    }
    const r = await rpc('reporte_pro', { p_mes: null }).catch(() => null);
    if (!r) return null;
    const a = r.actual, b = r.anterior, entra = (x) => x.ventas + x.cobros, gan = (x) => entra(x) - x.gastos;
    const flecha = (x, y, inv) => {
      if (!y) return el('span', { class: 'sutil' }, '—');
      const p = Math.round((x - y) * 100 / Math.abs(y)), bueno = inv ? p <= 0 : p >= 0;
      return el('span', { class: bueno ? 'verde' : 'rojo' }, (p >= 0 ? '▲ ' : '▼ ') + Math.abs(p) + '%');
    };
    const fila = (t, x, y, inv) => el('div', { class: 'item', style: 'cursor:default' }, el('span', { class: 'crece' }, t), el('strong', null, pesos(x)), flecha(x, y, inv));
    const proy = Math.round(entra(a) / r.dias_pasados * r.dias_mes);
    const sem = r.por_dia_semana || [], maxS = Math.max(1, ...sem.map((x) => x.monto)), mejor = sem.slice().sort((x, y) => y.monto - x.monto)[0];
    return el('div', { class: 'tarjeta' }, el('h2', null, '📈 Reporte Pro del mes'),
      el('div', { class: 'grid2 mb' },
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Ganancia del mes'), el('div', { class: 'v ' + (gan(a) >= 0 ? 'verde' : 'rojo') }, pesos(gan(a))), el('div', { class: 't' }, flecha(gan(a), gan(b)), ' vs mes anterior')),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Si sigues así, a fin de mes'), el('div', { class: 'v' }, pesos(proy)), el('div', { class: 't' }, 'de ventas y cobros'))),
      el('div', { class: 'lista' }, fila('Ventas e ingresos', a.ventas, b.ventas), fila('Cobros de deudas', a.cobros, b.cobros), fila('Gastos', a.gastos, b.gastos, true), fila('Fiado', a.fiado, b.fiado, true)),
      sem.length ? el('div', { class: 'mt' }, el('h3', null, 'Tus mejores días (últimos 90 días)'), mejor ? el('p', { class: 'sutil' }, '🏆 Vendes más los ' + DIAS[mejor.dia].toLowerCase() + '.') : null,
        el('div', { class: 'dias-semana' }, [1, 2, 3, 4, 5, 6, 7].map((d) => { const x = sem.find((y) => y.dia === d) || { monto: 0 }; return el('div', { title: DIAS[d] + ': ' + pesos(x.monto) }, el('i', { style: 'height:' + Math.round(x.monto * 80 / maxS) + 'px' }), el('span', null, DIAS[d].slice(0, 2))); }))) : null,
      r.mejores_clientes.length ? el('div', { class: 'mt' }, el('h3', null, 'Clientes que más te compraron este mes'), el('div', { class: 'lista' }, r.mejores_clientes.map((x, i) => el('a', { class: 'item', href: '#cliente/' + x.id },
        el('span', { style: 'width:22px' }, ['🥇', '🥈', '🥉'][i] || (i + 1) + '.'), el('div', { class: 'crece' }, el('div', { class: 'nom' }, x.nombre), el('div', { class: 'sub' }, 'Pagó ' + pesos(x.pagado) + (x.saldo > 0 ? ' · debe ' + pesos(x.saldo) : ''))),
        el('strong', null, pesos(x.compras)))))) : null,
      r.gasto_top.length ? el('p', { class: 'sutil mt' }, 'En lo que más gastaste: ' + r.gasto_top.map((x) => x.categoria + ' (' + pesos(x.monto) + ')').join(', ') + '.') : null);
  }

  async function exportar(tipo) {
    try {
      const d = await conCarga(() => rpc('exportar_datos'));
      const tipoTxt = (m) => m.tipo === 'cargo' ? 'Fiado' : m.tipo === 'abono' ? 'Abono' : 'Ajuste';
      const colsM = [{ t: 'Fecha', v: (m) => fechaHora(m.fecha) }, { t: 'Cliente', v: (m) => m.cliente }, { t: 'Tipo', v: tipoTxt }, { t: 'Monto', v: (m) => m.monto * m.signo },
        { t: 'Detalle', v: (m) => m.descripcion || '' }, { t: 'Medio', v: (m) => m.medio || '' }, { t: 'Vence', v: (m) => m.vence || '' }, { t: 'Confirmación', v: (m) => m.confirmacion || '' },
        { t: 'Anulado', v: (m) => m.anulado ? 'Sí: ' + (m.motivo_anulacion || '') : '' }];
      const colsC = [{ t: 'Nombre', v: (c) => c.nombre }, { t: 'Apodo', v: (c) => c.apodo || '' }, { t: 'Teléfono', v: (c) => c.telefono || '' }, { t: 'RUT', v: (c) => c.rut || '' },
        { t: 'Saldo', v: (c) => c.saldo }, { t: 'Próximo vencimiento', v: (c) => c.prox_venc || '' }, { t: 'Estado', v: (c) => c.estado }, { t: 'Nota', v: (c) => c.nota || '' }];
      const colsQ = [{ t: 'Cliente', v: (q) => q.cliente }, { t: 'Venta', v: (q) => q.venta }, { t: 'Cuota', v: (q) => q.numero }, { t: 'Monto', v: (q) => q.monto }, { t: 'Vence', v: (q) => q.vence }, { t: 'Pagado', v: (q) => q.pagado }, { t: 'Estado venta', v: (q) => q.estado_venta }];
      const colsK = [{ t: 'Fecha', v: (k) => fechaHora(k.fecha) }, { t: 'Tipo', v: (k) => k.tipo === 'ingreso' ? 'Ingreso' : 'Gasto' }, { t: 'Monto', v: (k) => k.tipo === 'ingreso' ? k.monto : -k.monto },
        { t: 'Categoría', v: (k) => k.categoria }, { t: 'Detalle', v: (k) => k.descripcion || '' }, { t: 'Medio', v: (k) => k.medio }, { t: 'Anulado', v: (k) => k.anulado ? 'Sí: ' + (k.motivo_anulacion || '') : '' }];
      const base = 'libreta-' + norm(S.neg.nombre).replace(/[^a-z0-9]+/g, '-') + '-' + hoyISO();
      const hoja = (filas, cols) => (filas || []).map((f) => Object.fromEntries(cols.map((k) => [k.t, k.v(f)])));
      if (tipo === 'excel') CFX_RESPALDO.excel('libreta-' + S.neg.nombre, { Clientes: hoja(d.clientes, colsC), Movimientos: hoja(d.movimientos, colsM), Cuotas: hoja(d.cuotas, colsQ), Caja: hoja(d.caja, colsK) });
      else { LC.descargar(base + '-movimientos.csv', LC.csv(d.movimientos, colsM)); setTimeout(() => LC.descargar(base + '-clientes.csv', LC.csv(d.clientes, colsC)), 600); setTimeout(() => LC.descargar(base + '-caja.csv', LC.csv(d.caja || [], colsK)), 1200); }
      toast('Descarga lista ✓');
    } catch (e) { error(e); }
  }

  async function estadoCuentaPDF(c) {
    const { data: movs } = await sb.from('movimientos').select('*').eq('cliente', c.id).is('anulado_at', null).order('fecha');
    const w = window.open('', '_blank');
    if (!w) { toast('Permite las ventanas emergentes para generar el PDF', { error: true }); return; }
    const d = w.document;
    d.title = 'Estado de cuenta · ' + c.nombre;
    const st = d.createElement('style');
    st.textContent = 'body{font-family:system-ui,sans-serif;color:#111;margin:32px;font-size:13px}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{text-align:left;padding:6px;border-bottom:1px solid #ddd}td.n,th.n{text-align:right}.tot{font-size:22px;font-weight:800;margin-top:12px}.s{color:#555}';
    d.head.append(st);
    const E = (tag, txt, cls) => { const x = d.createElement(tag); if (txt != null) x.textContent = txt; if (cls) x.className = cls; return x; };
    let acum = 0;
    const tabla = E('table'); const thead = E('tr'); ['Fecha', 'Detalle', 'Cargo', 'Abono', 'Saldo'].forEach((t, i) => thead.append(E('th', t, i > 1 ? 'n' : null))); tabla.append(thead);
    for (const m of movs || []) {
      acum += m.monto * m.signo;
      const tr = E('tr');
      tr.append(E('td', fechaCorta(m.fecha)), E('td', m.descripcion || (m.tipo === 'cargo' ? 'Fiado' : m.tipo === 'abono' ? 'Abono' : 'Ajuste')),
        E('td', m.signo === 1 ? pesos(m.monto) : '', 'n'), E('td', m.signo === -1 ? pesos(m.monto) : '', 'n'), E('td', pesos(acum), 'n'));
      tabla.append(tr);
    }
    const b = S.neg.banco || {};
    d.body.append(E('h1', S.neg.nombre), E('div', 'Estado de cuenta al ' + fechaLarga(hoyISO()), 's'), E('h2', c.nombre),
      E('div', 'Saldo: ' + pesos(c.saldo), 'tot'), tabla,
      b.numero ? E('p', 'Para pagar: ' + [b.banco, b.tipo, 'N° ' + b.numero, b.rut ? 'RUT ' + V.rutBonito(b.rut) : '', b.titular, b.email].filter(Boolean).join(' · '), 's') : E('p', ''),
      E('p', 'Generado con Libreta de Cobros', 's'));
    setTimeout(() => w.print(), 300);
  }

  // ================= PRODUCTOS =================
  async function vProductos() {
    if (soloDueno()) return;
    await cargarProductos();
    const lim = S.st.limites.productos;
    const editar = async (p) => {
      const nom = el('input', { maxlength: 30, value: p ? p.nombre : '' }), pre = el('input', { type: 'number', inputmode: 'numeric', min: 1, value: p ? p.precio : '' });
      const cos = el('input', { type: 'number', inputmode: 'numeric', min: 0, placeholder: 'Opcional', value: p && p.costo != null ? p.costo : '' });
      const sto = el('input', { type: 'number', inputmode: 'numeric', min: 0, placeholder: 'Opcional', value: p && p.stock != null ? p.stock : '' });
      const ok = await dialogo(p ? 'Editar producto' : 'Nuevo producto', el('div', null, el('div', { class: 'campo' }, el('label', null, 'Nombre'), nom), el('div', { class: 'campo' }, el('label', null, 'Precio de venta'), pre),
        el('div', { class: 'grid2' }, el('div', { class: 'campo' }, el('label', null, '¿Cuánto te costó?'), cos), el('div', { class: 'campo' }, el('label', null, '¿Cuántos tienes?'), sto)),
        el('p', { class: 'sutil' }, 'Con costo ves tu ganancia; con stock se descuenta solo al vender desde Caja.')),
        [{ texto: 'Cancelar', valor: null }, { texto: 'Guardar', clase: 'primario', valor: true }]);
      if (!ok) return;
      try { await conCarga(() => rpc('guardar_producto', { p_id: p ? p.id : null, p_nombre: nom.value, p_precio: V.monto(pre.value),
        p_costo: cos.value === '' ? null : Math.round(Number(cos.value)), p_stock: sto.value === '' ? null : Math.round(Number(sto.value)) })); vProductos(); } catch (e) { error(e); }
    };
    const mover = async (i, d) => { const ids = S.productos.map((p) => p.id); const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; try { await rpc('ordenar_productos', { p_ids: ids }); vProductos(); } catch (e) { error(e); } };
    pintar(el('div', { class: 'fila entre mb' }, el('h2', { style: 'margin:0' }, 'Productos frecuentes'), el('span', { class: 'tag' }, S.productos.length + ' de ' + lim)),
      el('p', { class: 'sutil' }, 'Aparecen como botones al anotar un fiado, una venta o un gasto: tocas "Pan $1.500" y listo.'),
      el('div', { class: 'lista', id: 'prodL' }, S.productos.length ? S.productos.map((p, i) => el('div', { class: 'item', style: 'cursor:default', 'data-pr': p.id, 'data-cfx-nombre': p.nombre, 'data-cfx-precio': p.precio,
        'data-cfx-barato': p.precio, 'data-cfx-stock': p.stock == null ? 'sinctrl' : p.stock <= 0 ? 'agotado' : 'con' },
        el('div', { class: 'crece' }, el('div', { class: 'nom' }, p.nombre), el('div', { class: 'sub' }, pesos(p.precio) + (p.costo != null ? ' · costo ' + pesos(p.costo) + ' · ganas ' + pesos(p.precio - p.costo) + (p.precio ? ' (' + Math.round((p.precio - p.costo) * 100 / p.precio) + '%)' : '') : '')),
          p.stock != null ? el('div', { class: 'sub' + (p.stock <= 0 ? ' rojo' : '') }, 'Stock: ' + p.stock) : null),
        el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Subir', onclick: () => mover(i, -1) }, '↑'),
        el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Editar', onclick: () => editar(p) }, '✏️'),
        el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Borrar', onclick: async () => { if (await confirmar('Borrar producto', '¿Borrar ' + p.nombre + '?', 'Borrar', 'rojo')) { await rpc('borrar_producto', { p_id: p.id }).catch(error); vProductos(); } } }, '🗑️')))
        : el('div', { class: 'vacio' }, 'Sin productos todavía.')),
      el('button', { class: 'btn primario ancho', type: 'button', onclick: () => editar(null) }, '＋ Agregar producto'));
    const lp = document.getElementById('prodL');
    if (lp) lp.before(fxMin(lp, '[data-pr]', { buscar: 'Buscar producto…', clave: 'bil-productos', grupos: [{ k: 'stock', t: 'Stock', op: [['con', 'Con stock'], ['agotado', 'Agotado'], ['sinctrl', 'Sin control de stock']] }],
      orden: [['', 'Como los ordenaste'], ['az', 'A–Z'], ['precio', 'Mayor precio'], ['barato', 'Menor precio', 'asc']] }));
  }

  // ================= AYUDANTES =================
  async function vAyudantes() {
    if (soloDueno()) return;
    if (!prem()) { pintar(el('h2', null, 'Ayudantes'), el('div', { class: 'tarjeta centro' }, el('p', null, 'Con Premium puedes sumar hasta 3 ayudantes que anotan y cobran desde su propio celular, sin ver tus reportes ni ajustes.'), el('button', { class: 'btn primario', type: 'button', onclick: () => alPlan('Los ayudantes son Premium.') }, '⭐ Hazte Premium'))); return; }
    const lista = await conCarga(() => rpc('ayudantes'));
    pintar(el('h2', null, 'Ayudantes'),
      el('p', { class: 'sutil' }, 'Pueden anotar fiados y abonos, ver clientes y cobrar. No ven reportes ni ajustes, no pasan límites de fiado y solo anulan lo suyo en 10 minutos.'),
      el('div', { class: 'lista' }, lista.length ? lista.map((a) => el('div', { class: 'item', style: 'cursor:default' }, avatar(a.nombre), el('div', { class: 'crece' }, el('div', { class: 'nom' }, a.nombre), el('div', { class: 'sub' }, a.email)),
        el('button', { class: 'btn peligro chico', type: 'button', onclick: async () => { if (await confirmar('Quitar ayudante', '¿Quitar a ' + a.nombre + '? Perderá el acceso al instante.', 'Quitar', 'rojo')) { try { await rpc('quitar_ayudante', { p_usuario: a.usuario }); vAyudantes(); } catch (e) { error(e); } } } }, 'Quitar')))
        : el('div', { class: 'vacio' }, 'Aún no tienes ayudantes.')),
      el('button', { class: 'btn primario ancho', type: 'button', disabled: lista.length >= S.st.limites.ayudantes, onclick: async () => {
        try {
          const cod = await conCarga(() => rpc('invitar_ayudante'));
          const url = RAIZ + '#invitacion=' + cod;
          await dialogo('Invitación lista', el('div', null, el('p', null, 'Envíale este link a tu ayudante. Sirve una sola vez y vence en 48 horas.'), el('div', { class: 'tarjeta plana', style: 'word-break:break-all' }, url),
            el('div', { class: 'col' }, el('button', { class: 'btn wsp', type: 'button', onclick: () => abrir('https://wa.me/?text=' + encodeURIComponent('Te invito a ayudarme en mi libreta de ' + S.neg.nombre + ': ' + url)) }, '💬 Enviar por WhatsApp'),
              el('button', { class: 'btn', type: 'button', onclick: () => copiar(url) }, '📋 Copiar link'))));
        } catch (e) { error(e); }
      } }, '＋ Invitar ayudante (' + lista.length + ' de ' + S.st.limites.ayudantes + ')'));
  }

  // ================= AJUSTES =================
  const BANCOS = ['BancoEstado', 'Banco de Chile', 'Santander', 'BCI', 'Scotiabank', 'Itaú', 'Banco Falabella', 'Banco Ripley', 'Security', 'BICE', 'Consorcio', 'Internacional', 'Coopeuch', 'Mercado Pago', 'Tenpo', 'MACH', 'Prepago Los Héroes', 'Otro'];
  async function vAjustes() {
    if (soloDueno()) return;
    const n = S.neg, b = n.banco || {};
    const f = {
      nombre: el('input', { maxlength: 50, value: n.nombre }), rubro: el('select', null, [['almacen', 'Almacén'], ['feria', 'Feria'], ['catalogo', 'Catálogo'], ['emprendimiento', 'Emprendimiento'], ['servicios', 'Servicios'], ['educacion', 'Educación'], ['club', 'Club'], ['personal', 'Personal'], ['otro', 'Otro']].map(([v, t]) => el('option', { value: v, selected: v === n.rubro }, t))),
      whatsapp: el('input', { type: 'tel', inputmode: 'tel', value: V.telBonito(n.whatsapp), placeholder: '+56 9 1234 5678' }),
      banco: el('select', null, el('option', { value: '' }, 'Elige tu banco'), BANCOS.map((x) => el('option', { selected: x === b.banco }, x))),
      tipo: el('select', null, el('option', { value: '' }, 'Tipo de cuenta'), ['Cuenta Corriente', 'Cuenta Vista / RUT', 'Cuenta de Ahorro'].map((x) => el('option', { selected: x === b.tipo }, x))),
      numero: el('input', { inputmode: 'numeric', value: b.numero || '', maxlength: 20 }), rut: el('input', { value: b.rut ? V.rutBonito(b.rut) : '', placeholder: '12.345.678-5' }),
      titular: el('input', { maxlength: 60, value: b.titular || '' }), email: el('input', { type: 'email', value: b.email || '', inputmode: 'email' }),

      venc: el('select', null, [['0', 'El mismo día'], ['7', '7 días'], ['15', '15 días'], ['30', '30 días'], ['fin', 'Fin de mes']].map(([v, t]) => el('option', { value: v, selected: v === n.venc_defecto }, t))),
      limite: el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 5000000, value: n.limite_general || '' }),
      pin: el('input', { type: 'checkbox', id: 'pinAct', checked: n.pin_activo }), favor: el('input', { type: 'checkbox', id: 'favor', checked: n.saldo_a_favor }),
      plantilla: el('textarea', { maxlength: 500, placeholder: 'Hola {nombre}, tu saldo en {negocio} es {saldo}. Detalle: {link}' }),
    };
    f.plantilla.value = n.plantilla_propia || '';
    const slots = espaciosLink(n.links_pago && n.links_pago.length ? n.links_pago : (n.link_pago ? [{ texto: 'Mercado Pago', url: n.link_pago, activo: true }] : []));
    const err = el('div', { class: 'error' });
    const campo = (t, i, a) => el('div', { class: 'campo' }, el('label', null, t), i, a ? el('div', { class: 'ayuda' }, a) : null);
    const premiumBloque = prem() ? el('div', { class: 'tarjeta' }, el('h2', null, '⭐ Tu mensaje de cobro'),
      campo('Mensaje propio', f.plantilla, 'Usa {nombre}, {negocio}, {saldo}, {cuota}, {fecha}, {pago} (link de pago) y {link} (su cuenta). No se aceptan amenazas (lo prohíbe la ley).'),
      el('a', { class: 'btn chico', href: '#apariencia' }, '🎨 Color'))
      : conPro(el('div', { class: 'tarjeta' }, el('h2', null, 'Tu mensaje de cobro'), el('p', { class: 'sutil' }, 'Escribe tu propio mensaje para cobrar por WhatsApp, con tu estilo.')), 'El mensaje de cobro propio es Pro.');
    pintar(el('h2', null, 'Ajustes del negocio'),
      el('div', { class: 'dos-col' },
        el('div', null,
          el('div', { class: 'tarjeta' }, el('h2', null, 'Tu negocio'), campo('Nombre', f.nombre), campo('Rubro', f.rubro), campo('WhatsApp del negocio', f.whatsapp, 'Tus clientes te escriben aquí desde su link.')),
          el('div', { class: 'tarjeta' }, el('h2', null, 'Datos para que te transfieran'), el('p', { class: 'sutil' }, 'Tus clientes los ven en su link con un botón para copiar.'),
            el('label', null, 'Links de pago (Mercado Pago u otro)'), slots.caja, el('div', { class: 'ayuda mb' }, 'Tienes 2 espacios: el activo va en tus mensajes de cobro y en el botón "Pagar ahora" del link de tus clientes.'),
            campo('Banco', f.banco), campo('Tipo de cuenta', f.tipo), campo('Número de cuenta', f.numero), campo('RUT del titular', f.rut), campo('Nombre del titular', f.titular), campo('Correo para avisar la transferencia', f.email))),
        el('div', null,
          el('div', { class: 'tarjeta' }, el('h2', null, 'Reglas de fiado'), campo('Vencimiento por defecto', f.venc), campo('Límite de fiado general', f.limite, '0 o vacío = sin límite. Te avisa cuando un cliente lo pasa.'),
            el('label', { class: 'check', for: 'pinAct' }, f.pin, el('span', null, 'Pedir PIN en el link del cliente ', el('span', { class: 'sutil' }, '(recomendado por privacidad)'))),
            el('label', { class: 'check', for: 'favor' }, f.favor, el('span', null, 'Permitir saldo a favor (abonos mayores a la deuda)'))),
          premiumBloque)),
      err,
      el('button', { class: 'btn primario ancho', type: 'button', onclick: async () => {
        err.textContent = '';
        try {
          if (!f.pin.checked && n.pin_activo && !await confirmar('¿Quitar el PIN?', 'Cualquiera que tenga el link podrá ver la cuenta de tu cliente. ¿Seguro?', 'Quitar PIN', 'rojo')) return;
          const datos = { nombre: f.nombre.value, rubro: f.rubro.value, whatsapp: V.telefono(f.whatsapp.value),
            banco: { banco: f.banco.value || null, tipo: f.tipo.value || null, numero: f.numero.value.replace(/\D/g, '') || null, rut: V.rut(f.rut.value), titular: f.titular.value || null, email: f.email.value.trim() || null },
            venc_defecto: f.venc.value, limite_general: f.limite.value ? Math.round(Number(f.limite.value)) : 0, pin_activo: f.pin.checked, saldo_a_favor: f.favor.checked,
            plantilla_propia: f.plantilla.value || null, links_pago: slots.valor() };
          if (datos.banco.email && !V.email(datos.banco.email)) throw new Error('Correo de transferencia inválido');
          if (prem() && datos.plantilla_propia && V.prohibida(datos.plantilla_propia)) throw new Error('El mensaje no puede contener "' + V.prohibida(datos.plantilla_propia) + '"');
          await conCarga(() => rpc('guardar_negocio', { p: datos }));
          await refrescarEstado(); toast('Guardado ✓');
        } catch (e) { err.textContent = LC.traducir(e).message; }
      } }, 'Guardar'),
      el('div', { class: 'tarjeta mt' }, el('h2', null, 'Tus datos'), el('p', { class: 'sutil' }, 'Descarga todo lo que tienes en la libreta (es tu derecho, en cualquier plan).'),
        el('button', { class: 'btn ancho', type: 'button', onclick: () => exportar('csv') }, '📄 Exportar todo (CSV)')));
  }

  // 2 espacios de link de pago (texto + link) con un interruptor: solo uno queda activo.
  function espaciosLink(lista) {
    const ls = [0, 1].map((i) => ({ texto: (lista[i] && lista[i].texto) || '', url: (lista[i] && lista[i].url) || '', activo: !!(lista[i] && lista[i].activo) }));
    if (!ls.some((x) => x.activo)) ls[0].activo = true;
    const caja = el('div');
    const pintarS = () => vaciar(caja).append(...ls.map((x, i) => el('div', { class: 'slotpago' + (x.activo ? ' on' : '') },
      el('label', { class: 'check' }, el('input', { type: 'radio', name: 'slotLink', checked: x.activo, onchange: () => { ls.forEach((y, j) => { y.activo = j === i; }); pintarS(); } }), el('strong', null, 'Espacio ' + (i + 1) + (x.activo ? ' · activo' : ''))),
      el('input', { maxlength: 60, placeholder: 'Nombre (ej: Mercado Pago)', value: x.texto, oninput: (e) => { x.texto = e.target.value; } }),
      el('input', { type: 'url', inputmode: 'url', maxlength: 300, placeholder: 'https://mpago.la/…', value: x.url, style: 'margin-top:6px', oninput: (e) => { x.url = e.target.value; } }))));
    pintarS();
    return { caja, valor: () => ls.map((x) => ({ texto: x.texto.trim(), url: x.url.trim(), activo: x.activo })) };
  }
  LC.espaciosLink = espaciosLink;

  // ================= PLAN =================
  async function vPlan() {
    if (soloDueno()) return;
    await refrescarEstado().catch(() => {});
    const st = S.st, pl = st.plan, cfg = st.config, u = st.uso, ln = cfg.lim_normal || {};
    const barra = (t, usado, max) => { const pct = max ? Math.min(100, Math.round(usado * 100 / max)) : 0; return el('div', { class: 'mb' }, el('div', { class: 'fila entre' }, el('span', null, t), el('strong', null, max ? usado + ' / ' + max : usado + ' · sin límite')), max ? el('div', { class: 'barra ' + (pct >= 100 ? 'lleno' : pct >= 80 ? 'alerta' : '') }, el('i', { style: 'width:' + pct + '%' })) : null); };
    const tr = cfg.transferencia || {};
    const diasP = pl.prueba_hasta ? Math.max(0, Math.ceil((new Date(pl.prueba_hasta) - Date.now()) / 86400000)) : 0;
    const titulo = { pro: 'Pro ⭐', prueba: 'Prueba Pro 🎁', free: 'Free' }[pl.estado];
    const sub = pl.estado === 'pro' ? (pl.en_gracia ? 'Tu mensualidad venció el ' : 'Pagado hasta el ') + fechaLarga(pl.hasta)
      : pl.estado === 'prueba' ? 'Tienes todo Pro gratis: ' + (diasP <= 1 ? 'termina hoy' : 'te quedan ' + diasP + ' días') + '. Después sigues gratis en Free.'
      : 'Tu billetera funciona gratis con límites. Las funciones Pro están en pausa: no se borra nada.';
    S.cx = await rpc('cfx_pago_estado').catch(() => S.cx);
    const pn = precios(), pend = !!(S.cx && S.cx.ultimo && S.cx.ultimo.estado === 'pendiente');
    const comp = [['Ventas, gastos y fiado', '✓', '✓'], ['Link del cliente con PIN y comprobantes', '✓', '✓'], ['Cobro por WhatsApp (tono amable)', '✓', '✓'],
      ['Clientes activos', ln.clientes, '♾️'], ['Fiados y abonos al mes', ln.movimientos, '♾️'], ['Ingresos y gastos al mes', ln.caja, '♾️'], ['Ventas en cuotas activas', ln.cuotas, '♾️'],
      ['Cobrar a todos de una', '🔒', '✓'], ['Recibos con imagen', '🔒', '✓'], ['Reportes avanzados y Excel', '🔒', '✓'], ['Metas y presupuesto', '🔒', '✓'],
      ['Tonos y mensaje propio', '🔒', '✓'], ['Historial completo y PDF', '6 meses', '✓'],
      ['Billeteras conectadas', '🔒', (cfg.conexiones_incluidas || 10) + ' (+ más)']];
    pintar(el('h2', null, 'Mi plan'),
      el('div', { class: 'tarjeta ' + (pl.estado === 'free' ? '' : 'hero') },
        el('div', { class: 't' }, 'Tu billetera'), el('div', { class: 'grande', style: 'font-size:1.8em' }, titulo), el('div', { class: 't' }, sub),
        pend ? el('div', { class: 'tag naranjo mt' }, '⏳ Pago en revisión') : null),
      pl.estado === 'free' ? el('div', { class: 'tarjeta' }, el('h2', null, 'Tu uso este mes (Free)'),
        barra('Clientes activos', u.clientes, ln.clientes), barra('Fiados y abonos', u.movimientos, ln.movimientos), barra('Ingresos y gastos', u.caja, ln.caja),
        barra('Ventas en cuotas activas', u.cuotas, ln.cuotas), barra('Comprobantes recibidos', u.comprobantes, ln.comprobantes)) : null,
      el('div', { class: 'tarjeta' }, el('h2', null, 'Free y Pro'),
        el('table', { class: 'comparar' }, el('tr', null, el('th', null, ''), el('th', null, 'Free'), el('th', null, 'Pro ⭐')),
          comp.map(([t, f, p2]) => el('tr', null, el('td', null, t), el('td', null, String(f)), el('td', null, String(p2)))))),
      el('div', { class: 'tarjeta', id: 'activar' }, el('h2', null, pl.estado === 'pro' ? 'Renovar Pro' : 'Activar Pro'),
        el('div', { class: 'plan-elegir' },
          el('button', { class: 'plan-op', type: 'button', onclick: () => pasarPro() }, el('span', { class: 'sutil' }, 'Mensual'), el('span', { class: 'p' }, pesos(pn.mensual)), el('span', { class: 'sutil' }, 'al mes, sin contrato')),
          pn.anual ? el('button', { class: 'plan-op activo', type: 'button', onclick: () => pasarPro() }, el('span', { class: 'sutil' }, 'Anual'), el('span', { class: 'p' }, pesos(pn.anual)),
            ahorroAnual() > 0 ? el('span', { class: 'tag verde' }, 'Ahorras ' + ahorroAnual() + '%') : el('span', { class: 'sutil' }, 'un solo pago al año')) : null),
        pl.conexiones_extra ? el('p', { class: 'sutil' }, 'Incluye ' + pl.conexiones_extra + ' paquete' + (pl.conexiones_extra > 1 ? 's' : '') + ' de conexiones extra.') : null,
        pend ? el('div', { class: 'banda aviso' }, '⏳ Tu pago está en revisión. Te avisamos apenas se apruebe.') : null,
        el('div', { class: 'col' },
          el('button', { class: 'btn primario', type: 'button', disabled: pend, onclick: () => pasarPro() }, LC.ico('estrella', 18), pl.estado === 'pro' ? 'Pagar Pro' : 'Pasar a Pro'),
          el('button', { class: 'btn', type: 'button', onclick: quieroPro }, '💬 Ayúdame por soporte'),
          cfg.dias_referido > 0 ? el('a', { class: 'btn texto', href: '#invita' }, '🎁 O gana Pro gratis invitando a otros negocios') : null)),
      el('p', { class: 'sutil' }, 'Te avisamos antes de que venza cada mensualidad. Si no pagas, vuelves a Free: tu billetera sigue funcionando y no se borra nada.'));
  }
  const quieroPro = () => { if (window.CFX_AYUDA) window.CFX_AYUDA.chat(); };
  const ahorroAnual = () => { const n = precios(); return n.anual && n.mensual ? Math.round(100 - n.anual * 100 / (n.mensual * 12)) : 0; };
  // Pasar a Pro: módulo común del núcleo (link sin monto + comisión, o transferencia, y comprobante). Lo aprueba el administrador en el Centro de Mando.
  function pasarPro() {
    if (!esDueno()) return alPlan('Pídele al dueño de la billetera que active Pro.');
    CFX_PAGOS.abrir({ rpc, alPagar: () => { if (S.vista === 'plan') vPlan(); } });
  }

  // ================= INVITA Y GANA =================
  async function vInvita() {
    if (soloDueno()) return;
    const cfg = S.st.config;
    if (!(cfg.dias_referido > 0)) { pintar(el('h2', null, 'Invita y gana'), el('div', { class: 'lista' }, el('div', { class: 'vacio' }, 'Por ahora no hay premios por invitar.'))); return; }
    const r = await conCarga(() => rpc('mi_referidos'));
    const link = RAIZ + '?ref=' + r.codigo + '#crear';
    const msg = '¡Hola! Uso ' + LC.C.MARCA + ' para anotar ventas, gastos y fiado en el celular, y mis clientes me pagan con un link. Es gratis, pruébalo: ' + link;
    const kpi = (t, v) => el('div', { class: 'kpi' }, el('div', { class: 't' }, t), el('div', { class: 'v' }, v));
    // G187 🔳 QR del link (núcleo ayuda.js): para mostrarlo en el celular o imprimirlo en el local.
    const qrCaja = el('div'), qrBtn = el('button', { class: 'btn', type: 'button', hidden: true }, '🔳 Guardar QR');
    if (window.CFX_AYUDA && CFX_AYUDA.qr) CFX_AYUDA.qr(link).then((c) => { qrCaja.appendChild(c); qrBtn.hidden = false; qrBtn.onclick = () => CFX_AYUDA.qrGuardar(c, 'invita-' + r.codigo + '.png'); }).catch(() => {});
    pintar(el('h2', null, 'Invita y gana'),
      el('div', { class: 'tarjeta hero' }, el('div', { class: 't' }, 'Por cada negocio que se una con tu link'), el('div', { class: 'grande' }, cfg.dias_referido + ' días de Pro'),
        el('div', { class: 't' }, 'gratis para ti, apenas empiece a usar su billetera.')),
      el('div', { class: 'tarjeta centro' }, el('div', { class: 'sutil' }, 'Tu código'), el('div', { class: 'codigo-ref' }, r.codigo), qrCaja, el('div', { class: 'sutil cortar' }, link),
        el('div', { class: 'col mt' },
          el('button', { class: 'btn wsp', type: 'button', onclick: () => abrir(wa('', msg)) }, '💬 Invitar por WhatsApp'),
          el('button', { class: 'btn', type: 'button', onclick: () => copiar(link, 'Link copiado ✓') }, '📋 Copiar mi link'),
          qrBtn,
          navigator.share ? el('button', { class: 'btn', type: 'button', onclick: () => navigator.share({ title: LC.C.MARCA, text: msg }).catch(() => {}) }, '📤 Compartir') : null)),
      el('div', { class: 'grid3 mb' }, kpi('Invitados', r.invitados), kpi('Con premio', r.premiados), kpi('Días ganados', r.dias_ganados)),
      r.lista.length ? el('div', { class: 'lista' }, r.lista.map((x) => el('div', { class: 'item', style: 'cursor:default' },
        el('div', { class: 'avatar', style: 'background:' + colorDe(x.nombre) }, iniciales(x.nombre)),
        el('div', { class: 'crece' }, el('div', { class: 'nom' }, x.nombre), el('div', { class: 'sub' }, 'Se unió ' + relativo(LC.fechaISO(x.creado)))),
        el('span', { class: 'tag ' + (x.premiado ? 'verde' : x.revisado ? '' : 'naranjo') }, x.premiado ? '✓ Ganaste' : x.revisado ? 'Sin premio (tope)' : 'Falta que la use')))) : null,
      el('p', { class: 'sutil' }, 'Cuenta cuando tu invitado anota ' + cfg.ref_min_registros + ' ventas, gastos o fiados y lleva 3 días con su billetera. Máximo ' + cfg.ref_max_premios +
        ' premios. Si tienes Pro pagado, los días se suman a tu plan; si no, son días de Pro de regalo.'));
  }
  // ================= AVISOS =================
  async function vAvisos() {
    const { data } = await sb.from('notificaciones').select('*').order('creado', { ascending: false }).limit(60);
    rpc('marcar_leidas').then(() => refrescarEstado()).catch(() => {});
    const quitar = async (ev, id) => {
      ev.preventDefault(); ev.stopPropagation();
      if (id == null && !await confirmar('Borrar avisos', '¿Borrar todos tus avisos?', 'Borrar', 'rojo')) return;
      if (id == null && window.CFX_ANIM) await window.CFX_ANIM.salirTodos();
      try { await rpc('borrar_avisos', { p_id: id }); vAvisos(); } catch (e) { error(e); }
    };
    pintar(el('div', { class: 'fila mb' }, el('h2', { style: 'margin:0', class: 'crece' }, 'Avisos'), (data || []).length ? el('button', { class: 'btn chico', type: 'button', onclick: (e) => quitar(e, null) }, 'Borrar todos') : null),
      el('div', { class: 'lista' }, (data || []).length ? data.map((n) => el('a', { class: 'item', href: (n.url || '').replace(/^app\//, '') || '#inicio',
      // G154: 🔄 versión / 💬 soporte / sin destino → lo abre el núcleo (ventana con la versión, chat, texto); lo demás va a su pantalla.
      onclick: (e) => { const C = window.CFX_AYUDA; if (!e.defaultPrevented && C && C.tocarAviso && C.tocarAviso({ titulo: n.titulo, cuerpo: n.cuerpo, fecha: n.creado, url: n.url })) e.preventDefault(); } },
      el('span', null, n.leido ? '•' : '🔵'), el('div', { class: 'crece' }, el('div', { class: 'nom', style: 'white-space:normal' }, n.titulo), n.cuerpo ? el('div', { class: 'sub', style: 'white-space:normal' }, n.cuerpo) : null),
      el('span', { class: 'sutil' }, fechaCorta(n.creado)), el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Borrar aviso', onclick: (e) => quitar(e, n.id) }, '✕'))) : el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '🔔'), 'Sin avisos.')),
      (data || []).length ? el('p', { class: 'sutil' }, 'Los avisos se borran solos a los 30 días.') : null);
  }

  // ================= PENDIENTES (cola) =================
  function vPendientes() {
    const c = cola();
    pintar(el('h2', null, 'Por subir'), el('p', { class: 'sutil' }, 'Movimientos anotados sin internet. Se suben solos al volver la conexión.'),
      el('div', { class: 'lista' }, c.length ? c.map((m) => el('div', { class: 'item', style: 'cursor:default' }, el('div', { class: 'crece' },
        el('div', { class: 'nom' }, m.k === 'caja' ? (m.tipo === 'ingreso' ? 'Ingreso · ' : 'Gasto · ') + m.categoria : (cliente(m.cliente) || {}).nombre || 'Cliente', ' · ', (m.tipo === 'cargo' || m.tipo === 'ingreso' ? '+' : '−') + pesos(m.monto)),
        el('div', { class: 'sub ' + (m.error ? 'rojo' : '') }, m.error || fechaHora(m.fecha))),
        m.limite && esDueno() ? el('button', { class: 'btn chico', type: 'button', onclick: () => { guardarCola(cola().map((x) => x.id === m.id ? { ...x, error: null, limite: false, forzar: true } : x)); sincronizar(); vPendientes(); } }, 'Anotar igual') : null,
        m.error && !m.limite ? el('button', { class: 'btn chico', type: 'button', onclick: () => { guardarCola(cola().map((x) => x.id === m.id ? { ...x, error: null } : x)); sincronizar(); vPendientes(); } }, 'Reintentar') : null,
        el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Descartar', onclick: async () => { if (await confirmar('Descartar', '¿Descartar este movimiento? No se anotará.', 'Descartar', 'rojo')) { guardarCola(cola().filter((x) => x.id !== m.id)); vPendientes(); } } }, '🗑️')))
        : el('div', { class: 'vacio' }, '✓ Todo está subido.')),
      c.length ? el('button', { class: 'btn primario ancho', type: 'button', onclick: sincronizar }, 'Subir ahora') : null);
  }

  // ================= MI CUENTA =================
  // Nombre, ícono, color, modo, notificaciones, contraseña y borrar cuenta: perfil común del núcleo (ayuda.js → CFX_PERFIL).
  window.CFX_PERFIL_APP = {
    __proto__: LC.perfil,
    nombre: () => (S.neg ? S.neg.nombre : ''), correo: () => S.email, sub: () => (esDueno() ? 'Dueño' : 'Ayudante'),
    tituloNombre: 'Nombre de tu libreta', nombreFijo: 'Se cambia en Ajustes del negocio.',
    get iconos() { return S.neg && esDueno() ? [''].concat(LC.ICONOS) : []; }, icono: () => (S.neg && S.neg.icono) || '',
    guardar: async (d) => { if (esDueno() && (d.icono || '') !== (S.neg.icono || '')) { await conCarga(() => rpc('guardar_perfil', { p_icono: d.icono || null, p_color: S.neg.color || LC.TEMAS[0][0] })); await refrescarEstado(); } },
    colores: LC.TEMAS.map(([hex, nom]) => [nom, hex]), libre: true, color: () => (S.neg && S.neg.color) || LC.TEMAS[0][0], probarColor: (c) => LC.aplicarColor(c, false),
    get guardarColor() { return S.neg && esDueno() ? async (c) => { LC.aplicarColor(c, false); await conCarga(() => rpc('guardar_perfil', { p_icono: S.neg.icono || null, p_color: c })); await refrescarEstado(); } : null; },
    pushActiva: async () => !!(await LC.pushActual().catch(() => null)),
    activarPush: async () => { const s = await LC.suscribirPush(S.st.config.vapid_public); await rpc('guardar_push', { p_endpoint: s.endpoint, p_p256dh: s.keys.p256dh, p_auth: s.keys.auth }); },
    desactivarPush: async () => { const s = await LC.pushActual(); if (s) { await rpc('borrar_push', { p_endpoint: s.endpoint }); await s.unsubscribe(); } },
    eliminarTexto: () => (esDueno() ? 'Tu libreta se borrará para siempre en 30 días. Antes de eso puedes recuperarla ingresando de nuevo.' : 'Dejarás de ser ayudante y tu cuenta se borrará ahora.'),
    eliminar: () => borrarCuenta()
  };
  async function vCuenta() {
    const tieneBloqueo = !!local.get('lc-bloqueo-' + S.uid, null);
    pintar(el('h2', null, 'Mi cuenta'),
      el('div', { class: 'tarjeta' }, dato('Correo', S.email), dato('Rol', esDueno() ? 'Dueño' : 'Ayudante'), dato('Libreta', S.neg.nombre)),
      el('div', { class: 'lista' },
        esDueno() ? el('button', { class: 'item', type: 'button', onclick: () => CFX_VERIFICAR.abrir({ rpc }) }, el('span', null, '🪪'), el('span', { class: 'crece' }, 'Verificar mi identidad')) : null,
        el('button', { class: 'item', type: 'button', onclick: async () => {
          if (tieneBloqueo) { local.del('lc-bloqueo-' + S.uid); toast('Bloqueo con PIN quitado'); return vCuenta(); }
          const p = await pedirTexto('PIN para abrir la app', 'PIN de 4 números (solo en este celular)', { inputmode: 'numeric', max: 4, validar: (v) => /^\d{4}$/.test(v) ? null : 'Deben ser 4 números' });
          if (!p) return; local.set('lc-bloqueo-' + S.uid, await sha(p)); toast('Bloqueo activado ✓'); vCuenta();
        } }, el('span', { class: 'crece' }, '🔒 Bloquear la app con PIN'), el('span', { class: 'tag ' + (tieneBloqueo ? 'verde' : '') }, tieneBloqueo ? 'Activo' : 'No')),
        el('a', { class: 'item', href: '#apariencia' }, el('span', { class: 'crece' }, '🔠 Letra más grande'), el('span', { class: 'sutil' }, '›')),
        !LC.instalada() ? el('button', { class: 'item', type: 'button', onclick: () => LC.instalar() }, el('span', { class: 'crece' }, '📲 Instalar la app'), el('span', { class: 'sutil' }, '›')) : null,
        el('button', { class: 'item', type: 'button', onclick: async () => { if (await confirmar('Reparar la app', 'Se vuelve a descargar la app en este celular. No se borra ningún dato. Úsalo si algo se ve raro o no se actualiza.', 'Reparar')) LC.repararApp(); } },
          el('span', { class: 'crece' }, '🛠️ Reparar la app'), el('span', { class: 'tag' }, 'v' + LC.VERSION))),
      el('div', { class: 'lista' },
        el('button', { class: 'item', type: 'button', onclick: salir }, el('span', { class: 'crece' }, '🚪 Cerrar sesión'))));
  }
  async function salir() {
    if (cola().length && !await confirmar('Hay movimientos sin subir', 'Si cierras sesión ahora se perderán ' + cola().length + ' movimientos. Conéctate a internet para subirlos primero.', 'Cerrar igual', 'rojo')) return;
    const s = await LC.pushActual().catch(() => null);
    if (s) await rpc('borrar_push', { p_endpoint: s.endpoint }).catch(() => {});
    ['lc-cola-', 'lc-clientes-', 'lc-estado-', 'lc-tablero-', 'lc-bloqueo-'].forEach((k) => local.del(k + S.uid));
    await sb.auth.signOut().catch(() => {});
    location.replace('../');
  }
  async function borrarCuenta() {
    if (esDueno()) {
      const conf = await pedirTexto('Borrar mi cuenta', 'Escribe "' + S.neg.nombre + '" para confirmar', { boton: 'Borrar', clase: 'rojo', ayuda: 'Tu libreta se borrará para siempre en 30 días. Antes de eso puedes recuperarla ingresando de nuevo. Te recomendamos exportar tus datos primero.' });
      if (!conf) return;
      try { await conCarga(() => rpc('borrar_mi_cuenta', { p_confirmacion: conf })); await sb.auth.signOut(); location.replace('../'); } catch (e) { error(e); }
    } else {
      if (!await confirmar('Borrar mi cuenta', 'Dejarás de ser ayudante y tu cuenta se borrará ahora.', 'Borrar', 'rojo')) return;
      try { await conCarga(() => rpc('borrar_mi_cuenta', { p_confirmacion: '' })); await sb.auth.signOut(); location.replace('../'); } catch (e) { error(e); }
    }
  }
  function aplicarTema() { const t = local.get('lc-tema', 'auto'); if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); }
  aplicarTema();

  // ================= AYUDA =================
  function vAyuda() {
    const cfg = (S.st && S.st.config) || {};
    const p = (q, r) => el('details', { class: 'tarjeta' }, el('summary', { style: 'font-weight:700;cursor:pointer' }, q), el('p', { class: 'mt sutil' }, r));
    pintar(el('h2', null, 'Ayuda'),
      p('¿Cómo anoto un fiado?', 'Toca ＋ Anotar, elige el cliente, escribe el monto con el teclado (o toca un producto frecuente) y Guardar. Si te equivocas, toca "Deshacer" en los próximos segundos.'),
      p('¿Cómo ve su cuenta mi cliente?', 'En su ficha toca 🔗 Link y envíaselo por WhatsApp. Entra con un PIN de 4 números (los últimos de su teléfono). Ahí ve su saldo, sus cuotas y tus datos para transferir, y te sube el comprobante.'),
      p('¿Por qué no me deja cobrar ahora?', 'La ley chilena de cobranza (Ley 19.496) permite cobrar de lunes a sábado entre 08:00 y 20:00, sin feriados, máximo 2 veces por semana y con 2 días entre cada mensaje. La app lo controla por ti.'),
      p('¿Qué pasa si no tengo internet?', 'Puedes anotar fiados y abonos igual. Quedan "por subir" y se envían solos cuando vuelve la conexión, sin duplicarse.'),
      p('¿Puedo corregir un error?', 'Nada se borra: toca el movimiento y elige "Anular" con un motivo. Queda tachado y se recalcula el saldo. Así nadie puede cambiar una deuda sin dejar rastro.'),
      p('¿Qué es "solo cobro"?', 'Un cliente al que ya no le fías: puedes registrar sus abonos y cobrarle, pero no anotarle más deuda.'),
      p('¿Cómo instalo la app?', 'Android/computador: menú del navegador → Instalar app. iPhone: botón Compartir → Agregar a inicio.'),
      el('div', { class: 'col' },
        el('a', { class: 'btn primario', href: '#soporte' }, '💬 Chat con soporte'),
        el('a', { class: 'btn', href: '../legal/#terminos' }, 'Términos y privacidad')),
      el('p', { class: 'sutil centro mt' }, 'Versión ' + LC.VERSION));
  }

  // ================= CAJA: ingresos y gastos =================
  const CAT_GASTO = ['Mercadería', 'Insumos', 'Arriendo', 'Luz, agua y gas', 'Internet y teléfono', 'Transporte', 'Sueldos', 'Impuestos', 'Comisiones', 'Mantención', 'Publicidad', 'Consumo personal', 'Otros gastos'];
  const CAT_INGRESO = ['Ventas', 'Servicios', 'Propinas', 'Otros ingresos'];
  const MEDIOS = [['efectivo', '💵 Efectivo'], ['transferencia', '🏦 Transferencia'], ['tarjeta', '💳 Tarjeta'], ['otro', 'Otro']];
  async function categoriasDe(tipo) {
    const { data } = await sb.from('categorias').select('id,nombre').eq('tipo', tipo).order('nombre');
    return [...(tipo === 'gasto' ? CAT_GASTO : CAT_INGRESO).map((n) => ({ nombre: n })), ...(data || []).map((c) => ({ ...c, propia: true }))];
  }
  const mesISO = (d) => d.slice(0, 7) + '-01';
  function mesTexto(iso) { const d = new Date(iso + 'T12:00:00'); const t = d.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); }
  function mesMas(iso, n) { const [y, m] = iso.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 10); }

  // Una fila de la lista de Caja (ingreso/gasto o cobro de deuda). sinFecha: en la vista por día basta la hora.
  function filaCaja(k, sinFecha) {
    const cuando = (sinFecha ? '' : fechaCorta(k.fecha) + ' ') + hora(k.fecha);
    return k.cobro ? el('a', { class: 'item', href: '#cliente/' + k.cliente, style: 'color:inherit;text-decoration:none' },
      el('div', { class: 'avatar', style: 'background:var(--ok)' }, '＋'),
      el('div', { class: 'crece' }, el('div', { class: 'nom' }, 'Cobro · ' + ((cliente(k.cliente) || {}).nombre || 'Cliente') + (k.descripcion ? ' · ' + k.descripcion : '')),
        el('div', { class: 'sub' }, cuando + ' · ' + (k.medio || 'efectivo') + ' · Me deben')),
      el('div', { class: 'monto verde' }, '+' + pesos(k.monto))) : el('button', { class: 'item', type: 'button', style: k.anulado_at ? 'opacity:.5' : '', onclick: () => menuCaja(k) },
      el('div', { class: 'avatar', style: 'background:' + (k.tipo === 'ingreso' ? 'var(--ok)' : 'var(--deuda)') }, k.tipo === 'ingreso' ? '＋' : '－'),
      el('div', { class: 'crece' }, el('div', { class: 'nom', style: k.anulado_at ? 'text-decoration:line-through' : '' }, k.categoria + (k.descripcion ? ' · ' + k.descripcion : '')),
        el('div', { class: 'sub' }, cuando + ' · ' + k.medio + (k.anulado_at ? ' · anulado' : ''))),
      el('div', { class: 'monto ' + (k.tipo === 'ingreso' ? 'verde' : 'rojo') }, (k.tipo === 'ingreso' ? '+' : '−') + pesos(k.monto)));
  }
  // G191: 📅 Mes / 📆 Día. Quien trabaja por jornadas (ferias) ve y cierra cada día por separado; la app recuerda cómo la dejaste.
  const esDia = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '');
  function chipsModoCaja(modo, dia) {
    const ir = (m) => { local.set('lc-caja-modo', m); location.hash = m === 'dia' ? 'caja/' + (dia || hoyISO()) : 'caja/' + (dia || hoyISO()).slice(0, 7); };
    return el('div', { class: 'chips', id: 'cjModo', role: 'tablist' },
      el('button', { class: 'chip' + (modo === 'mes' ? ' activo' : ''), type: 'button', role: 'tab', 'aria-selected': String(modo === 'mes'), onclick: () => ir('mes') }, '📅 Por mes'),
      el('button', { class: 'chip' + (modo === 'dia' ? ' activo' : ''), type: 'button', role: 'tab', 'aria-selected': String(modo === 'dia'), onclick: () => ir('dia') }, '📆 Por día'));
  }
  // "Sáb 5 dic": cabe en una línea en celulares chicos.
  const diaCorto = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'America/Santiago' }).replace(/[.,]/g, '').replace(/^./, (c) => c.toUpperCase());
  // Días cerrados (cierre de caja) para marcarlos ✓. Solo si el módulo está activo; si falla, sin marcas.
  async function diasCerrados() {
    if (!mod('cierre_caja')) return null;
    const x = await rpc('cierre_ver', { p_dia: hoyISO() }).catch(() => null);
    return x ? Object.fromEntries((x.historial || []).map((h) => [h.dia, h])) : null;
  }

  async function vCaja(mes) {
    if (esDia(mes)) return vCajaDia(mes);
    if (!mes && local.get('lc-caja-modo', 'mes') === 'dia') return vCajaDia(hoyISO());
    const m0 = mes && /^\d{4}-\d{2}$/.test(mes) ? mes + '-01' : mesISO(hoyISO());
    const t0 = new Date(m0 + 'T00:00:00').toISOString(), t1 = new Date(mesMas(m0, 1) + 'T00:00:00').toISOString();
    const [rc, lista, cobrosMes] = await Promise.all([rpc('resumen_caja', { p_mes: m0 }),
      sb.from('caja').select('*').gte('fecha', t0).lt('fecha', t1).order('fecha', { ascending: false }).limit(500),
      sb.from('movimientos').select('id,cliente,monto,medio,fecha,descripcion').eq('tipo', 'abono').is('anulado_at', null).gte('fecha', t0).lt('fecha', t1).order('fecha', { ascending: false }).limit(500)]);
    if (lista.error) throw LC.traducir(lista.error);
    // G175: los cobros de deudas (Me deben) suman arriba → también se ven en la lista, para que cuadre.
    const filas = [...lista.data, ...(cobrosMes.data || []).map((m) => ({ ...m, cobro: true }))].sort((x, y) => (x.fecha < y.fecha ? 1 : -1));
    const entra = rc.ingresos + rc.cobros, bal = entra - rc.gastos;
    const varG = rc.gastos_ant ? Math.round((rc.gastos - rc.gastos_ant) * 100 / rc.gastos_ant) : null;
    const gastos = rc.por_categoria.filter((x) => x.tipo === 'gasto'), ingresos = rc.por_categoria.filter((x) => x.tipo === 'ingreso');
    const maxG = Math.max(1, ...gastos.map((x) => x.monto)), maxI = Math.max(1, ...ingresos.map((x) => x.monto), rc.cobros);
    const esMesActual = m0 === mesISO(hoyISO());
    const movs = el('div', { class: 'lista' }), barraCj = el('div');
    const pend = cola().filter((x) => x.k === 'caja');
    // QA 1.8.30: barra universal (modo datos) sobre los movimientos del mes: tipo, categoría (todas), medio y orden.
    const [catG, catI] = await Promise.all([categoriasDe('gasto'), categoriasDe('ingreso')]).catch(() => [[], []]);
    const opCat = [...new Set([...catI, ...catG].map((x) => x.nombre))].map((n) => [n, n]);
    const accCj = { texto: (k) => [k.categoria, k.descripcion, k.medio, k.cobro && (cliente(k.cliente) || {}).nombre].filter(Boolean).join(' '), nombre: (k) => k.categoria || k.descripcion || '',
      fecha: (k) => k.fecha, tipo: (k) => (k.cobro ? 'cobro' : k.tipo), cat: (k) => (k.cobro ? '' : k.categoria), medio: (k) => k.medio || 'efectivo', monto: (k) => k.monto };
    let fxCj = null, listoCj = false;
    const pintarCj = () => {
    vaciar(movs);
    const filasV = fxCj ? fxCj.filtrar(filas, accCj) : filas;
    if (!filas.length && !pend.length) movs.append(el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '💰'), 'Sin ingresos ni gastos este mes.'));
    else if (!filasV.length) movs.append(el('div', { class: 'vacio' }, 'Ningún movimiento coincide.'));
    pend.forEach((k) => movs.append(el('div', { class: 'item', style: 'cursor:default' }, el('div', { class: 'crece' }, el('div', { class: 'nom' }, k.categoria), el('div', { class: 'sub' }, '⏳ Por subir')),
      el('div', { class: 'monto ' + (k.tipo === 'ingreso' ? 'verde' : 'rojo') }, (k.tipo === 'ingreso' ? '+' : '−') + pesos(k.monto)))));
    filasV.forEach((k) => movs.append(filaCaja(k)));
    };
    if (window.CFX_FILTRO) fxCj = CFX_FILTRO.montar(barraCj, { buscar: 'Buscar movimiento…', clave: 'bil-caja',
      grupos: [{ k: 'tipo', t: 'Tipo', op: [['ingreso', 'Ingreso'], ['gasto', 'Gasto'], ['cobro', 'Cobro de deuda']] }, { k: 'cat', t: 'Categoría', todos: 'Todas', op: opCat, auto: true },
        { k: 'medio', t: 'Medio', op: [['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['tarjeta', 'Tarjeta'], ['otro', 'Otro']], auto: true }],
      orden: [['', 'Recientes'], ['antiguo', 'Antiguos'], ['monto', 'Mayor monto']], alCambiar: () => { if (listoCj) pintarCj(); } });
    listoCj = true;
    pintarCj();
    // G191: resumen por día del mes (lo que entró y salió cada día), tocar = ver y cerrar ese día.
    const porDia = {};
    filas.filter((k) => !k.anulado_at).forEach((k) => { const d = fechaISO(k.fecha), x = porDia[d] || (porDia[d] = { dia: d, entra: 0, sale: 0, n: 0 });
      if (k.cobro || k.tipo === 'ingreso') x.entra += k.monto; else x.sale += k.monto; x.n++; });
    const dias = Object.values(porDia).sort((x, y) => (x.dia < y.dia ? 1 : -1));
    const cerr = dias.length ? await diasCerrados() : null;
    const listaDias = dias.length ? el('details', { class: 'tarjeta mb', id: 'cjDias', open: local.get('lc-caja-dias', true) || null, ontoggle: (e) => local.set('lc-caja-dias', e.target.open) },
      el('summary', { style: 'cursor:pointer' }, el('strong', null, '📆 Día por día (' + dias.length + (dias.length === 1 ? ' día' : ' días') + ')')),
      el('div', { class: 'lista mt' }, dias.map((x) => el('a', { class: 'item', href: '#caja/' + x.dia, style: 'color:inherit;text-decoration:none', 'data-dia': x.dia },
        el('div', { class: 'crece' }, el('div', { class: 'nom' }, diaCorto(x.dia)),
          el('div', { class: 'sub' }, 'Entró ' + pesos(x.entra) + ' · Salió ' + pesos(x.sale) + ' · ' + x.n + (x.n === 1 ? ' movimiento' : ' movimientos'))),
        cerr && cerr[x.dia] ? el('span', { class: 'tag verde', title: 'Día cerrado' }, '🔒') : null,
        el('div', { class: 'monto ' + (x.entra - x.sale >= 0 ? 'verde' : 'rojo') }, pesos(x.entra - x.sale)))))) : null;
    const barraCat = (x, max, ing) => el('div', { class: 'cat-barra' + (ing ? ' ing' : '') }, el('span', { class: 'cortar' }, x.categoria), el('strong', null, pesos(x.monto)),
      el('div', { class: 'barra' }, el('i', { style: 'width:' + Math.round(x.monto * 100 / max) + '%' })));
    pintar(
      chipsModoCaja('mes', esMesActual ? hoyISO() : m0),
      el('div', { class: 'fila entre mb' },
        el('a', { class: 'btn-icono', href: '#caja/' + mesMas(m0, -1).slice(0, 7), style: 'text-decoration:none', 'aria-label': 'Mes anterior' }, '‹'),
        el('h2', { style: 'margin:0' }, mesTexto(m0)),
        esMesActual ? el('span', { style: 'width:42px' }) : el('a', { class: 'btn-icono', href: '#caja/' + mesMas(m0, 1).slice(0, 7), style: 'text-decoration:none', 'aria-label': 'Mes siguiente' }, '›')),
      el('div', { class: 'kpi hero mb' }, el('div', { class: 't' }, 'Balance del mes'), el('div', { class: 'grande' }, pesos(bal)),
        el('div', { class: 't' }, 'Entró ' + pesos(entra) + ' · Salió ' + pesos(rc.gastos)),
        // G196 #19: el saldo del mes anterior pasa solo como saldo inicial (lo calcula resumen_caja; base vieja sin el dato → no se muestra).
        rc.saldo_inicial != null ? el('div', { class: 't', id: 'cjSaldo', style: 'margin-top:6px' }, 'Partiste con ' + pesos(rc.saldo_inicial) + ' (saldo de ' + mesTexto(mesMas(m0, -1)).toLowerCase() + ') · ' +
          (esMesActual ? 'Llevas ' : 'Terminaste con ') + pesos(rc.saldo_inicial + bal)) : null),
      el('div', { class: 'grid3 mb' },
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Ventas e ingresos'), el('div', { class: 'v verde' }, pesos(rc.ingresos))),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Cobros de deudas'), el('div', { class: 'v verde' }, pesos(rc.cobros))),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Gastos'), el('div', { class: 'v rojo' }, pesos(rc.gastos)),
          varG != null ? el('div', { class: 't' }, (varG > 0 ? '▲ ' : '▼ ') + Math.abs(varG) + '% vs mes anterior') : null)),
      rc.prod_ventas ? el('div', { class: 'kpi mb', id: 'cjMargen' }, el('div', { class: 't' }, '📦 Ganancia en productos con costo'), el('div', { class: 'v verde' }, pesos(rc.prod_ventas - rc.prod_costo)),
        el('div', { class: 't' }, 'Vendiste ' + pesos(rc.prod_ventas) + ' · te costó ' + pesos(rc.prod_costo) + ' · margen ' + Math.round((rc.prod_ventas - rc.prod_costo) * 100 / rc.prod_ventas) + '%')) : null,
      el('div', { class: 'grid2 mb' },
        el('a', { class: 'btn verde', href: '#anotar/ingreso' }, '＋ Ingreso'), el('a', { class: 'btn rojo', href: '#anotar/gasto' }, '－ Gasto')),
      // G156: el cierre de caja también directo aquí (antes solo desde Más).
      esMesActual ? el('a', { class: 'btn ancho mb', href: '#cierre', style: 'text-decoration:none' }, '💵 Cierre de caja' + (mod('cierre_caja') ? '' : ' 🧩')) : null,
      tarjetaMetas(rc),
      listaDias,
      el('div', { class: 'dos-col' },
        el('div', { class: 'tarjeta' }, el('h2', null, '¿En qué se fue la plata?'),
          gastos.length ? gastos.map((x) => barraCat(x, maxG)) : el('p', { class: 'sutil' }, 'Sin gastos este mes.')),
        el('div', { class: 'tarjeta' }, el('h2', null, '¿De dónde entró?'),
          ingresos.map((x) => barraCat(x, maxI, true)), rc.cobros ? barraCat({ categoria: 'Cobros de deudas', monto: rc.cobros }, maxI, true) : null,
          !ingresos.length && !rc.cobros ? el('p', { class: 'sutil' }, 'Sin ingresos este mes.') : null,
          rc.fiado ? el('p', { class: 'sutil mt' }, 'Además fiaste ' + pesos(rc.fiado) + ' este mes (plata por cobrar).') : null)),
      el('div', { class: 'fila entre mt' }, el('h3', { style: 'margin:0' }, 'Movimientos'), el('button', { class: 'btn chico', type: 'button', onclick: gestionarCategorias }, '🏷️ Categorías')),
      el('div', { class: 'mt' }, barraCj, movs));
  }

  // ================= G191 · 📆 CAJA DEL DÍA =================
  // Todo lo de un día (ingresos, gastos y cobros de deudas) con su balance, y el botón para cerrarlo. Pensado para jornadas sueltas (ferias).
  async function vCajaDia(dia) {
    const hoy = hoyISO(), d = esDia(dia) && dia <= hoy ? dia : hoy, esHoy = d === hoy;
    const t0 = new Date(d + 'T00:00:00').toISOString(), t1 = new Date(sumarDias(d, 1) + 'T00:00:00').toISOString();
    const verCierre = mod('cierre_caja') && diasEntre(d, hoy) <= 62;
    const [lista, movsCli, cie] = await conCarga(() => Promise.all([
      sb.from('caja').select('*').gte('fecha', t0).lt('fecha', t1).order('fecha', { ascending: false }).limit(500),
      sb.from('movimientos').select('id,cliente,tipo,monto,medio,fecha,descripcion').in('tipo', ['abono', 'cargo']).is('anulado_at', null).gte('fecha', t0).lt('fecha', t1).limit(500),
      verCierre ? rpc('cierre_ver', { p_dia: d }).catch(() => null) : null]));
    if (lista.error) throw LC.traducir(lista.error);
    const cobros = (movsCli.data || []).filter((m) => m.tipo === 'abono').map((m) => ({ ...m, cobro: true }));
    const fiado = (movsCli.data || []).filter((m) => m.tipo === 'cargo').reduce((a, m) => a + m.monto, 0);
    const filas = [...lista.data, ...cobros].sort((x, y) => (x.fecha < y.fecha ? 1 : -1)), vivas = filas.filter((k) => !k.anulado_at);
    const pend = cola().filter((x) => x.k === 'caja' && fechaISO(x.fecha) === d);
    const suma = (f) => vivas.filter(f).reduce((a, k) => a + k.monto, 0);
    const ventas = suma((k) => !k.cobro && k.tipo === 'ingreso'), cobrado = suma((k) => k.cobro), gastos = suma((k) => !k.cobro && k.tipo === 'gasto');
    const entra = ventas + cobrado, bal = entra - gastos;
    const porMedio = {}; vivas.filter((k) => k.cobro || k.tipo === 'ingreso').forEach((k) => { const m = k.medio || 'efectivo'; porMedio[m] = (porMedio[m] || 0) + k.monto; });
    const nomMedio = Object.fromEntries(MEDIOS);
    const c = cie && cie.cierre;
    const fecha = el('input', { id: 'cjDia', type: 'date', value: d, max: hoy, 'aria-label': 'Elegir día', onchange: (e) => { if (esDia(e.target.value)) location.hash = 'caja/' + e.target.value; } });
    const titulo = esHoy ? 'Hoy' : d === sumarDias(hoy, -1) ? 'Ayer' : fechaLarga(d).replace(/^./, (x) => x.toUpperCase());
    const anotar = (t) => '#anotar/' + t + (esHoy ? '' : '/' + d);
    const movs = el('div', { class: 'lista', id: 'cjDiaMovs' });
    pend.forEach((k) => movs.append(el('div', { class: 'item', style: 'cursor:default' }, el('div', { class: 'crece' }, el('div', { class: 'nom' }, k.categoria), el('div', { class: 'sub' }, '⏳ Por subir')),
      el('div', { class: 'monto ' + (k.tipo === 'ingreso' ? 'verde' : 'rojo') }, (k.tipo === 'ingreso' ? '+' : '−') + pesos(k.monto)))));
    filas.forEach((k) => movs.append(filaCaja(k, true)));
    if (!filas.length && !pend.length) movs.append(el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '📆'), esHoy ? 'Aún no anotas nada hoy. Toca ＋ Ingreso o － Gasto.' : 'Sin movimientos este día.'));
    // Cerrar el día: usa el cierre de caja (cuadra el efectivo). Queda marcado 🔒 en la lista de días.
    const tarjetaCierre = c
      ? el('div', { class: 'tarjeta mb', id: 'cjCerrado' }, el('div', { class: 'fila entre', style: 'gap:8px' },
          el('div', null, el('div', { class: 'nom' }, '🔒 Día cerrado'), el('div', { class: 'sub sutil' }, 'Contaste ' + pesos(c.contado) + ' en efectivo' + (c.retiro ? ' · sacaste ' + pesos(c.retiro) : ''))),
          el('span', { class: 'tag ' + (c.diferencia === 0 ? 'verde' : 'rojo') }, c.diferencia === 0 ? '✓ Cuadra' : (c.diferencia > 0 ? 'Sobran ' : 'Faltan ') + pesos(Math.abs(c.diferencia)))),
        el('a', { class: 'btn ancho mt', href: '#cierre/' + d, style: 'text-decoration:none' }, '✏️ Ver o corregir el cierre'))
      : diasEntre(d, hoy) <= 62 ? el('a', { class: 'btn primario ancho mb', id: 'cjCerrar', href: '#cierre/' + d, style: 'text-decoration:none' }, '🔒 Cerrar ' + (esHoy ? 'el día de hoy' : 'este día') + (mod('cierre_caja') ? '' : ' 🧩')) : null;
    pintar(
      chipsModoCaja('dia', d),
      el('div', { class: 'fila entre mb' },
        el('a', { class: 'btn-icono', href: '#caja/' + sumarDias(d, -1), style: 'text-decoration:none', 'aria-label': 'Día anterior' }, '‹'),
        el('h2', { style: 'margin:0;text-align:center' }, titulo),
        esHoy ? el('span', { style: 'width:42px' }) : el('a', { class: 'btn-icono', href: '#caja/' + sumarDias(d, 1), style: 'text-decoration:none', 'aria-label': 'Día siguiente' }, '›')),
      el('div', { class: 'fila mb', style: 'gap:8px' }, fecha, esHoy ? null : el('a', { class: 'btn chico', href: '#caja/' + hoy, style: 'text-decoration:none;white-space:nowrap' }, 'Ir a hoy')),
      el('div', { class: 'kpi hero mb', id: 'cjDiaBal' }, el('div', { class: 't' }, 'Balance del día'), el('div', { class: 'grande' }, pesos(bal)),
        el('div', { class: 't' }, 'Entró ' + pesos(entra) + ' · Salió ' + pesos(gastos))),
      el('div', { class: 'grid3 mb' },
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Ventas e ingresos'), el('div', { class: 'v verde' }, pesos(ventas))),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Cobros de deudas'), el('div', { class: 'v verde' }, pesos(cobrado))),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Gastos'), el('div', { class: 'v rojo' }, pesos(gastos)))),
      Object.keys(porMedio).length ? el('p', { class: 'sutil', id: 'cjDiaMedios' }, 'Entró por: ' + Object.entries(porMedio).map(([m, v]) => (nomMedio[m] || m) + ' ' + pesos(v)).join(' · ')) : null,
      fiado ? el('p', { class: 'sutil' }, 'Además fiaste ' + pesos(fiado) + ' este día (plata por cobrar).') : null,
      el('div', { class: 'grid2 mb' },
        el('a', { class: 'btn verde', href: anotar('ingreso') }, '＋ Ingreso'), el('a', { class: 'btn rojo', href: anotar('gasto') }, '－ Gasto')),
      tarjetaCierre,
      el('h3', { class: 'mt' }, 'Movimientos del día'), movs,
      el('a', { class: 'btn texto ancho mt', href: '#caja/' + d.slice(0, 7), style: 'text-decoration:none', onclick: () => local.set('lc-caja-modo', 'mes') }, '📅 Ver el mes completo'));
  }

  function tarjetaMetas(rc) {
    const editar = async () => {
      if (!prem()) return alPlan('La meta de ventas y el presupuesto de gastos son Pro.');
      const meta = el('input', { type: 'number', inputmode: 'numeric', min: 0, value: rc.meta_ventas || '' });
      const pres = el('input', { type: 'number', inputmode: 'numeric', min: 0, value: rc.presupuesto_gastos || '' });
      const ok = await dialogo('Metas del mes', el('div', null,
        el('div', { class: 'campo' }, el('label', null, 'Meta de ventas e ingresos'), meta, el('div', { class: 'ayuda' }, 'Cuánto quieres vender al mes.')),
        el('div', { class: 'campo' }, el('label', null, 'Presupuesto de gastos'), pres, el('div', { class: 'ayuda' }, 'Hasta cuánto quieres gastar. Te avisamos al llegar al 80%.'))),
        [{ texto: 'Cancelar', valor: null }, { texto: 'Guardar', clase: 'primario', valor: true }]);
      if (!ok) return;
      try { await conCarga(() => rpc('guardar_metas', { p_meta: Math.round(Number(meta.value || 0)), p_presupuesto: Math.round(Number(pres.value || 0)) })); toast('Metas guardadas ✓'); router(true); } catch (e) { error(e); }
    };
    const vendido = rc.ingresos + rc.cobros;
    const fila = (t, actual, total, invertir) => {
      const pct = total ? Math.round(actual * 100 / total) : 0;
      const cls = invertir ? (pct >= 100 ? 'lleno' : pct >= 80 ? 'alerta' : '') : (pct >= 100 ? '' : pct >= 50 ? '' : 'alerta');
      return el('div', { class: 'mb' }, el('div', { class: 'fila entre' }, el('span', null, t), el('strong', null, pesos(actual) + ' de ' + pesos(total) + ' (' + pct + '%)')),
        el('div', { class: 'barra ' + cls }, el('i', { style: 'width:' + Math.min(pct, 100) + '%' })));
    };
    if (!rc.meta_ventas && !rc.presupuesto_gastos) {
      return conPro(el('button', { class: 'btn ancho mb', type: 'button', onclick: editar }, '🎯 Ponte una meta de ventas y un presupuesto de gastos'), 'La meta de ventas y el presupuesto de gastos son Pro.');
    }
    if (!prem()) return conPro(el('div', { class: 'tarjeta' }, el('h2', { style: 'margin:0' }, '🎯 Metas del mes (en pausa)'),
      el('p', { class: 'sutil mt' }, 'Tus metas siguen guardadas. Activa Pro para volver a ver tu avance y las alertas.')), 'La meta de ventas y el presupuesto de gastos son Pro.');
    return el('div', { class: 'tarjeta' }, el('div', { class: 'fila entre' }, el('h2', { style: 'margin:0' }, '🎯 Metas del mes'), el('button', { class: 'btn chico', type: 'button', onclick: editar }, 'Cambiar')),
      el('div', { class: 'mt' }, rc.meta_ventas ? fila('Ventas', vendido, rc.meta_ventas) : null, rc.presupuesto_gastos ? fila('Gastos', rc.gastos, rc.presupuesto_gastos, true) : null),
      rc.presupuesto_gastos && rc.gastos >= rc.presupuesto_gastos * 0.8 ? el('p', { class: rc.gastos >= rc.presupuesto_gastos ? 'rojo' : 'naranjo' }, rc.gastos >= rc.presupuesto_gastos ? '⚠️ Pasaste tu presupuesto de gastos.' : '⚠️ Llevas más del 80% de tu presupuesto de gastos.') : null);
  }

  async function menuCaja(k) {
    if (k.anulado_at) { await dialogo('Movimiento anulado', el('p', null, 'Motivo: ' + (k.motivo_anulacion || ''))); return; }
    const r = await dialogo(k.tipo === 'ingreso' ? 'Ingreso' : 'Gasto', el('div', null,
      el('p', null, el('strong', null, pesos(k.monto)), ' · ', k.categoria), k.descripcion ? el('p', null, k.descripcion) : null,
      el('p', { class: 'sutil' }, fechaHora(k.fecha) + ' · ' + k.medio)),
    [{ texto: 'Cerrar', valor: null }, { texto: 'Anular', clase: 'peligro', valor: 'anular' }]);
    if (r !== 'anular') return;
    const mot = await pedirTexto('Anular', 'Motivo', { min: 5, max: 100, placeholder: 'Ej: me equivoqué de monto', boton: 'Anular', clase: 'rojo' });
    if (!mot) return;
    try { await conCarga(() => rpc('anular_caja', { p_id: k.id, p_motivo: mot })); toast('Anulado ✓'); router(true); } catch (e) { error(e); }
  }

  // G156: desde Anotar (o = { tipo, alCambiar }) la categoría nueva aparece y queda elegida al instante, sin recargar.
  async function gestionarCategorias(o) {
    o = o && o.alCambiar ? o : {};
    const { data } = await sb.from('categorias').select('*').order('tipo').order('nombre');
    const tipo = el('select', null, el('option', { value: 'gasto' }, 'Gasto'), el('option', { value: 'ingreso' }, 'Ingreso'));
    if (o.tipo) tipo.value = o.tipo;
    const nom = el('input', { maxlength: 24, placeholder: 'Ej: Bencina camioneta' });
    const r = await dialogo('Tus categorías', el('div', null,
      el('p', { class: 'sutil' }, 'Además de las categorías de siempre, puedes crear las tuyas (' + (S.st.limites.categorias ? 'hasta ' + S.st.limites.categorias : 'sin límite') + ').'),
      el('div', { class: 'lista' }, (data || []).length ? data.map((c) => el('div', { class: 'item', style: 'cursor:default' }, el('span', { class: 'crece' }, (c.tipo === 'gasto' ? '🔴 ' : '🟢 ') + c.nombre),
        el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Borrar', onclick: async () => { await rpc('borrar_categoria', { p_id: c.id }).catch(error); document.querySelector('.velo').remove(); if (o.alCambiar) await o.alCambiar(); gestionarCategorias(o); } }, '🗑️')))
        : el('div', { class: 'vacio' }, 'Aún no creas categorías propias.')),
      el('h3', null, 'Nueva'), el('div', { class: 'grid2' }, tipo, nom)),
    [{ texto: 'Cerrar', valor: null }, { texto: 'Agregar', clase: 'primario', valor: true }]);
    if (!r) return;
    try { await conCarga(() => rpc('guardar_categoria', { p_tipo: tipo.value, p_nombre: nom.value })); toast('Categoría creada ✓'); if (o.alCambiar) await o.alCambiar(tipo.value === o.tipo ? btrimNom(nom.value) : null); else gestionarCategorias(); } catch (e) { error(e); }
  }

  const btrimNom = (v) => String(v || '').trim().replace(/\s+/g, ' ');
  // G193 🛒 "Venta o ingreso" = la MISMA pantalla de venta de todas las apps (núcleo CFX_VENTA, modelo Caja de Despega):
  // productos por categoría en un cajón · Otro (monto libre, sin producto) · − cantidad + · precio con 🧮 · cómo te pagaron · vuelto · categoría y fecha.
  // Cada línea queda como un ingreso en la Caja (los productos bajan su stock como siempre). El Gasto sigue con su teclado.
  async function ventaIngreso(diaIni) {
    let fecha = diaIni || '';
    let cats = await categoriasDe('ingreso');
    if (!S.productos.length) await cargarProductos().catch(() => {});
    const catIni = (cats.find((c) => c.nombre === 'Ventas') || cats[0] || {}).nombre || 'Ventas';
    const cont = el('div');
    pintar(el('div', { class: 'fila mb' }, el('a', { class: 'btn-icono', href: '#anotar', style: 'text-decoration:none', 'aria-label': 'Volver' }, '←'),
      el('h2', { style: 'margin:0' }, '🟢 Venta o ingreso')), cont);
    const opcCat = () => cats.map((c) => '<option' + (c.nombre === catIni ? ' selected' : '') + '>' + window.CFX_ESC(c.nombre) + '</option>').join('') || '<option>Ventas</option>';
    const V = CFX_VENTA.montar(cont, { titulo: 'Productos', ico: 'bolsa', buscar: 'Buscar producto…', vacio: 'Aún no tienes productos', otroTxt: 'Otro monto (sin producto)',
      items: () => S.productos.map((p) => ({ id: p.id, t: p.nombre, cat: p.categoria || '', precio: +p.precio || 0, stock: p.stock == null ? null : +p.stock, prod: true })),
      medios: MEDIOS.map(([v, t]) => [v, t.replace(/^\S+\s/, ''), { efectivo: 'billete', transferencia: 'banco', tarjeta: 'tarjeta' }[v] || 'mas']),
      extraTxt: 'categoría, detalle y fecha', extraAbierto: !!diaIni,
      extra: '<div class="cfx-vt-campo"><label>Categoría</label><select data-vt-cat>' + opcCat() + '</select></div>' +
        '<div class="cfx-vt-campo"><label>Detalle</label><input data-vt-det maxlength="120" placeholder="Opcional"></div>' +
        '<div class="cfx-vt-campo"><label>Fecha</label><input type="date" data-vt-f value="' + (diaIni || hoyISO()) + '" max="' + hoyISO() + '" min="' + sumarDias(hoyISO(), -365) + '"></div>',
      boton: 'Guardar venta',
      cobrar: async (v) => {
        const cat = V.q('[data-vt-cat]').value || 'Ventas', det = V.q('[data-vt-det]').value.trim();
        fecha = V.q('[data-vt-f]').value; if (fecha === hoyISO()) fecha = '';
        const f = fecha ? new Date(fecha + 'T' + new Date().toTimeString().slice(0, 8)).toISOString() : new Date().toISOString();
        const movs = v.items.filter((it) => it.precio * it.cant >= 1).map((it) => {
          const prod = it.item && it.item.prod ? it.id : null;
          return { k: 'caja', id: uuid(), tipo: 'ingreso', monto: Math.round(it.precio * it.cant), categoria: cat, medio: v.medio, producto: prod, cantidad: prod ? it.cant : null, fecha: f,
            descripcion: (det ? det + ' · ' : '') + (it.cant > 1 ? it.cant + ' × ' : '') + it.nombre };
        });
        if (!movs.length) throw new Error('Escribe un monto');
        if (!navigator.onLine) { guardarCola([...cola(), ...movs]); return { movs, cola: true }; }
        const hechos = [];
        for (const m of movs) {
          const p = { p_id: m.id, p_tipo: 'ingreso', p_monto: m.monto, p_categoria: m.categoria, p_descripcion: m.descripcion, p_medio: m.medio, p_fecha: m.fecha, p_confirmar_dup: hechos.length > 0 };
          if (m.producto) { p.p_producto = m.producto; p.p_cantidad = m.cantidad; }
          try {
            let r = await conCarga(() => rpc('registrar_caja', p));
            if (r.duplicado) {
              if (!await confirmar('¿Anotar de nuevo?', 'Hace menos de un minuto anotaste lo mismo. ¿Es otra venta?', 'Sí, anotar')) return false;
              r = await conCarga(() => rpc('registrar_caja', { ...p, p_confirmar_dup: true }));
            }
            hechos.push(m.id);
          } catch (e) {
            if (e.pista === 'RED') { guardarCola([...cola(), ...movs.slice(hechos.length)]); return { movs, cola: true }; }
            if (hechos.length) throw new Error((e.message || e) + ' · Se guardaron ' + hechos.length + ' de ' + movs.length + ': revisa la Caja.');
            throw e;
          }
        }
        return { movs, ids: hechos };
      },
      alCobrar: (v, r) => {
        if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
        if (r.movs.some((m) => m.producto)) cargarProductos().catch(() => {});
        const vuelta = fecha && fecha !== hoyISO() ? 'caja/' + fecha : local.get('lc-caja-modo', 'mes') === 'dia' ? 'caja/' + hoyISO() : 'caja';
        location.hash = vuelta;
        if (r.cola) { toast('Guardado sin internet ⏳ Se subirá solo.'); return; }
        toast('Venta ' + pesos(v.total) + ' ✓' + (v.vuelto ? ' · vuelto ' + pesos(v.vuelto) : ''), { accion: { texto: 'Deshacer', fn: async () => {
          try { for (const id of r.ids) await rpc('anular_caja', { p_id: id, p_motivo: 'Deshecho al instante' }); toast('Deshecho'); router(true); } catch (e) { error(e); }
        } } });
      } });
    return V;
  }

  async function formCaja(tipo, diaIni) {
    if (tipo === 'ingreso' && window.CFX_VENTA) return ventaIngreso(diaIni);
    let monto = '', cat = '', medio = 'efectivo', fecha = diaIni || '', prod = null; // G175: prod = { p, cant }
    let cats = await categoriasDe(tipo);
    if (!S.productos.length) await cargarProductos().catch(() => {});
    const prods = el('div', { class: 'rapidos' }), prodSel = el('div', { id: 'cjProd' });
    let cjP = null;  // G186: productos en el cajón del núcleo (tocar = uno más)
    const unidad = (p) => (tipo === 'ingreso' ? p.precio : (p.costo != null ? p.costo : p.precio));
    const ponerProd = (p, cant) => {
      prod = p && cant > 0 ? { p, cant } : null;
      if (prod) { monto = String(unidad(p) * cant); cat = tipo === 'ingreso' ? 'Ventas' : 'Mercadería'; }
      pintarTodo();
    };
    const pantalla = el('div', { class: 'pantalla-monto ' + (tipo === 'ingreso' ? 'abono' : 'fiado') });
    const chips = el('div', { class: 'chips', style: 'flex-wrap:wrap' });
    const medios = el('div', { class: 'medios-ico' }); // G156: ícono arriba y texto abajo, los 4 caben sin cortarse
    const descIn = el('input', { maxlength: 120, placeholder: 'Detalle (opcional)' });
    const pintarTodo = () => {
      pantalla.textContent = monto ? pesos(Number(monto)) : '$0';
      if (!cjP && window.CFX_CAJON && S.productos.length) cjP = CFX_CAJON.montar(prods, cajonProductos({ precio: unidad, cuenta: (id) => (prod && String(prod.p.id) === id ? prod.cant : 0),
        alTocar: (id) => { const p = S.productos.find((x) => String(x.id) === id); if (p) ponerProd(p, prod && prod.p.id === p.id ? prod.cant + 1 : 1); } }));
      if (cjP) prods.className = '';
      if (cjP) cjP.pintar(); else { vaciar(prods); S.productos.forEach((p) => prods.append(el('button', { class: 'chip' + (prod && prod.p.id === p.id ? ' activo' : ''), type: 'button',
        onclick: () => ponerProd(p, prod && prod.p.id === p.id ? prod.cant + 1 : 1) }, p.nombre + ' ' + pesos(unidad(p)) + (p.stock != null ? ' · quedan ' + p.stock : '')))); }
      vaciar(prodSel); if (prod) prodSel.append(el('div', { class: 'fila entre tarjeta mt' }, el('strong', null, prod.cant + ' × ' + prod.p.nombre),
        el('span', { class: 'fila' }, el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Uno menos', onclick: () => ponerProd(prod.p, prod.cant - 1) }, '−'),
          el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Uno más', onclick: () => ponerProd(prod.p, prod.cant + 1) }, '+'),
          el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Quitar producto', onclick: () => ponerProd(null, 0) }, '✕'))));
      vaciar(chips); cats.forEach((c) => chips.append(el('button', { type: 'button', class: 'chip' + (cat === c.nombre ? ' activo' : ''), onclick: () => { cat = c.nombre; pintarTodo(); } }, c.nombre)));
      chips.append(el('button', { type: 'button', class: 'chip', onclick: () => gestionarCategorias({ tipo, alCambiar: async (n) => { cats = await categoriasDe(tipo); if (n && cats.some((c) => c.nombre === n)) cat = n; else if (!cats.some((c) => c.nombre === cat)) cat = ''; pintarTodo(); } }) }, '＋ Nueva'));
      vaciar(medios); MEDIOS.forEach(([v, t]) => { const i = t.indexOf(' '), ico = i > 0 ? t.slice(0, i) : '➕', txt = i > 0 ? t.slice(i + 1) : t;
        medios.append(el('button', { type: 'button', class: 'chip medio' + (medio === v ? ' activo' : ''), 'aria-pressed': String(medio === v), onclick: () => { medio = v; pintarTodo(); } }, el('span', { class: 'medio-i' }, ico), el('span', null, txt))); });
    };
    const tecla = (k) => {
      if (k === '⌫') monto = monto.slice(0, -1); else if (k === 'C') monto = '';
      else if (k.startsWith('+')) monto = String((Number(monto) || 0) + Number(k.slice(1)));
      else if ((monto + k).length <= 8) monto = (monto === '0' ? '' : monto) + k;
      if (Number(monto) > 99999999) monto = '99999999';
      pintarTodo(); if (navigator.vibrate) navigator.vibrate(8);
    };
    const guardar = el('button', { class: 'btn primario ancho mt', type: 'button', onclick: async () => {
      const m = Math.round(Number(monto));
      if (!m || m < 1) return toast('Escribe un monto', { error: true });
      if (!cat) return toast('Elige una categoría', { error: true });
      guardar.disabled = true;
      // G191: vuelve al día donde anotaste si la Caja está por día (o si anotaste en otra fecha).
      const vuelta = fecha && fecha !== hoyISO() ? 'caja/' + fecha : local.get('lc-caja-modo', 'mes') === 'dia' ? 'caja/' + hoyISO() : 'caja';
      const mov = { k: 'caja', id: uuid(), tipo, monto: m, categoria: cat, descripcion: descIn.value.trim() || (prod ? prod.cant + ' × ' + prod.p.nombre : null), medio,
        producto: prod ? prod.p.id : null, cantidad: prod ? prod.cant : null,
        fecha: fecha ? new Date(fecha + 'T' + new Date().toTimeString().slice(0, 8)).toISOString() : new Date().toISOString() };
      const p = { p_id: mov.id, p_tipo: tipo, p_monto: m, p_categoria: cat, p_descripcion: mov.descripcion, p_medio: medio, p_fecha: mov.fecha, p_confirmar_dup: false };
      if (mov.producto) { p.p_producto = mov.producto; p.p_cantidad = mov.cantidad; }
      try {
        if (!navigator.onLine) throw new LC.ErrorApp('sin red', 'RED');
        let r = await conCarga(() => rpc('registrar_caja', p));
        if (r.duplicado) {
          if (!await confirmar('¿Anotar de nuevo?', 'Hace menos de un minuto anotaste lo mismo. ¿Es otro movimiento?', 'Sí, anotar')) return;
          r = await conCarga(() => rpc('registrar_caja', { ...p, p_confirmar_dup: true }));
        }
        if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
        if (mov.producto) cargarProductos().catch(() => {});
        location.hash = vuelta;
        toast((tipo === 'ingreso' ? 'Ingreso ' : 'Gasto ') + pesos(m) + ' ✓', { accion: { texto: 'Deshacer', fn: async () => {
          try { await rpc('anular_caja', { p_id: mov.id, p_motivo: 'Deshecho al instante' }); toast('Deshecho'); router(true); } catch (e) { error(e); }
        } } });
      } catch (e) {
        if (e.pista === 'RED') { guardarCola([...cola(), mov]); toast('Guardado sin internet ⏳ Se subirá solo.'); location.hash = vuelta; }
        else error(e);
      } finally { guardar.disabled = false; }
    } }, 'Guardar');
    pintar(
      el('div', { class: 'fila mb' }, el('a', { class: 'btn-icono', href: '#anotar', style: 'text-decoration:none', 'aria-label': 'Volver' }, '←'),
        el('h2', { style: 'margin:0' }, tipo === 'ingreso' ? '🟢 Venta o ingreso' : '🔴 Gasto')),
      S.productos.length ? el('div', null, el('h3', { class: 'mt' }, tipo === 'ingreso' ? 'Producto que vendiste' : 'Producto que compraste'), prods, prodSel) : null,
      pantalla,
      el('div', { class: 'teclado mt' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => el('button', { type: 'button', onclick: () => tecla(k), 'aria-label': k === '⌫' ? 'Borrar' : k === 'C' ? 'Limpiar' : k }, k))),
      el('div', { class: 'rapidos' }, botonCalc(() => monto, (n) => { monto = String(Math.min(Math.round(n), 99999999)); pintarTodo(); }),
        ['+1000', '+5000', '+10000', '+20000'].map((k) => el('button', { class: 'chip', type: 'button', onclick: () => tecla(k) }, '+' + pesos(Number(k.slice(1)))))),
      el('h3', { class: 'mt' }, 'Categoría'), chips,
      el('h3', null, tipo === 'ingreso' ? '¿Cómo te pagaron?' : '¿Cómo pagaste?'), medios,
      el('div', { class: 'mt' }, descIn),
      el('details', { class: 'mt', open: !!diaIni }, el('summary', { class: 'sutil', style: 'cursor:pointer' }, diaIni ? 'Fecha: ' + fechaLarga(diaIni) : 'Otra fecha'),
        el('input', { type: 'date', class: 'mt', id: 'cjFecha', value: diaIni || null, max: hoyISO(), min: sumarDias(hoyISO(), -365), oninput: (e) => { fecha = e.target.value; } })),
      guardar);
    pintarTodo();
    // G192 🧮 Calculadora FLOTANTE solo en "Venta o ingreso" (el gasto no es venta).
    if (tipo === 'ingreso' && window.CFX_CALC && CFX_CALC.flotante) CFX_CALC.flotante({ en: pantalla, id: 'venta', valor: () => monto, alUsar: (n) => { monto = String(Math.min(Math.max(Math.round(n), 0), 99999999)); pintarTodo(); } });
  }

  // ================= APARIENCIA: color, ícono, modo y letra =================
  function vApariencia() {
    const grande = el('input', { type: 'checkbox', id: 'letraG', checked: document.documentElement.classList.contains('grande'), onchange: () => { document.documentElement.classList.toggle('grande', grande.checked); local.set('lc-letra-grande', grande.checked); } });
    const caja = el('div', { class: 'tarjeta' });
    pintar(el('h2', null, '🎨 Apariencia'), caja, el('div', { class: 'tarjeta' }, el('label', { class: 'check', for: 'letraG' }, grande, el('span', null, '🔠 Letra más grande'))));
    window.CFX_PERFIL.montar(caja).abrir('estilo');
  }

  // ================= COBRAR A TODOS (Pro) =================
  let tonoLote = 'amable';
  async function vCobranza() {
    if (soloDueno()) return;
    if (!prem()) {
      pintar(el('h2', null, '📣 Cobrar a todos de una'),
        conPro(el('div', { class: 'tarjeta' }, el('p', null, 'Ve en una sola lista a todos los que te deben, quién se puede cobrar hoy según la ley y mándales el mensaje con un toque, uno tras otro.'),
          el('div', { class: 'lista', 'aria-hidden': 'true' }, ['Juan Pérez', 'María Soto', 'Luis Rojas'].map((n) => el('div', { class: 'item' }, avatar(n), el('span', { class: 'crece nom' }, n), el('span', { class: 'btn chico wsp' }, '💬 Enviar'))))),
        'Cobrar a todos de una es Pro.'));
      return;
    }
    const [lista, cuotas] = await conCarga(() => Promise.all([rpc('cobranza_lote'), proximasCuotas().catch(() => ({}))]));
    const clave = 'lc-lote-' + S.uid + '-' + hoyISO();
    const enviados = new Set(local.get(clave, []));
    const total = lista.reduce((a, x) => a + x.saldo, 0);
    // QA 1.8.31: barra universal (desde 6): Atrasado · Vence pronto + buscar; una sección sin resultados se esconde con su título.
    const en7 = sumarDias(hoyISO(), 7);
    const fxC = (x) => ({ 'data-cb': x.id, 'data-cfx-atr': x.atrasado ? 'atrasado' : x.prox_venc && x.prox_venc <= en7 ? 'pronto' : 'otro', 'data-cfx-nombre': x.nombre, 'data-cfx-monto': x.saldo, 'data-cfx-buscar': x.telefono || '' });
    let fxCb = null;
    const tonos = el('div', { class: 'segmento' }), cuerpo = el('div');
    const fila = (x) => {
      const c = cliente(x.id) || { ...x, link_codigo: '' };
      const hecho = enviados.has(x.id);
      return el('div', Object.assign({ class: 'item', style: 'cursor:default' + (hecho ? ';opacity:.55' : '') }, fxC(x)), avatar(x.nombre),
        el('a', { class: 'crece', href: '#cliente/' + x.id, style: 'color:inherit;text-decoration:none' }, el('div', { class: 'nom' }, x.nombre),
          el('div', { class: 'sub ' + (x.atrasado ? 'rojo' : '') }, (cuotas[x.id] ? 'Cuota ' + cuotas[x.id].numero + ' de ' + cuotas[x.id].n + ': ' + pesos(cuotas[x.id].pendiente) + ' · debe ' : '') + pesos(x.saldo) + (x.atrasado ? ' · atrasado' : x.prox_venc ? ' · vence ' + fechaCorta(x.prox_venc) : ''))),
        hecho ? el('span', { class: 'tag verde' }, 'Enviado ✓') : el('button', { class: 'btn chico wsp', type: 'button', onclick: async (e) => {
          const texto = armarMensaje(tonoLote, c, { cuota: cuotas[x.id], cuenta: incluirCuenta() });
          try {
            const r = await rpc('registrar_recordatorio', { p_cliente: x.id, p_canal: 'whatsapp', p_tono: tonoLote, p_texto: texto });
            if (!r.ok) { toast(r.motivo, { error: true }); return; }
            enviados.add(x.id); local.set(clave, [...enviados]); abrir(wa(x.telefono, texto));
            e.target.replaceWith(el('span', { class: 'tag verde' }, 'Enviado ✓'));
          } catch (er) { error(er); }
        } }, '💬 Enviar'));
    };
    const pintarL = () => {
      vaciar(tonos); [['amable', 'Amable'], ['neutral', 'Neutral'], ['firme', 'Firme'], ['propio', 'Propio']].forEach(([v, t]) => {
        if (v === 'propio' && !S.neg.plantilla_propia) return;
        tonos.append(el('button', { type: 'button', class: tonoLote === v ? 'activo' : '', onclick: () => { tonoLote = v; pintarL(); } }, t));
      });
      const hoy = lista.filter((x) => x.ok && x.telefono), sinTel = lista.filter((x) => !x.telefono), despues = lista.filter((x) => x.telefono && !x.ok);
      vaciar(cuerpo).append(...[
        el('h3', null, 'Puedes cobrar hoy (' + hoy.length + ')'),
        el('div', { class: 'lista' }, hoy.length ? hoy.map(fila) : el('div', { class: 'vacio' }, 'Nadie para hoy. ' + (lista.length ? 'Mira abajo cuándo puedes volver a cobrar.' : '🎉 Nadie te debe.'))),
        despues.length ? [el('h3', null, 'Todavía no, por la ley de cobranza (' + despues.length + ')'), el('div', { class: 'lista' }, despues.map((x) => el('a', Object.assign({ class: 'item', href: '#cliente/' + x.id }, fxC(x)), avatar(x.nombre),
          el('div', { class: 'crece' }, el('div', { class: 'nom' }, x.nombre), el('div', { class: 'sub' }, 'Desde el ' + fechaLarga(x.proxima) + ' · ' + (x.motivo || ''))), el('span', { class: 'monto rojo' }, pesos(x.saldo)))))] : null,
        sinTel.length ? [el('h3', null, 'Sin teléfono (' + sinTel.length + ')'), el('div', { class: 'lista' }, sinTel.map((x) => el('a', Object.assign({ class: 'item', href: '#cliente/' + x.id + '/datos' }, fxC(x)), avatar(x.nombre),
          el('div', { class: 'crece' }, el('div', { class: 'nom' }, x.nombre), el('div', { class: 'sub' }, 'Agrégale un teléfono para cobrarle')), el('span', { class: 'monto rojo' }, pesos(x.saldo)))))] : null,
      ].flat().filter(Boolean));
      if (fxCb) fxCb.aplicar();
    };
    const barraCb = el('div');
    const secciones = () => cuerpo.querySelectorAll('.lista').forEach((l) => { const it = l.querySelectorAll('[data-cb]'); if (!it.length) return;
      const nada = ![...it].some((x) => !x.classList.contains('cfx-fx-no')); l.hidden = nada; const h = l.previousElementSibling; if (h && h.tagName === 'H3') h.hidden = nada; });
    pintar(el('h2', null, '📣 Cobrar a todos de una'),
      el('div', { class: 'kpi hero mb' }, el('div', { class: 't' }, 'Te deben en total'), el('div', { class: 'grande' }, pesos(total)), el('div', { class: 't' }, lista.length + ' clientes con deuda')),
      el('p', { class: 'sutil' }, 'Elige el tono y toca "Enviar" en cada uno: se abre WhatsApp con el mensaje listo. La app respeta la ley (lunes a sábado de 08:00 a 20:00, máximo 2 por semana).'),
      tonos, casillaCuenta(() => {}), barraCb, cuerpo);
    pintarL();
    if (window.CFX_FILTRO && lista.length) fxCb = CFX_FILTRO.montar(barraCb, { en: cuerpo, items: '[data-cb]', min: 6, buscar: 'Buscar cliente…', clave: 'bil-cobranza', vacio: 'Nadie coincide',
      grupos: [{ k: 'atr', t: 'Deuda', op: [['atrasado', 'Atrasado'], ['pronto', 'Vence pronto (7 días)'], ['otro', 'Otros']] }], orden: [['', 'Como vienen'], ['monto', 'Mayor deuda'], ['az', 'A–Z']], alCambiar: secciones });
  }

  // ================= RECIBO CON IMAGEN (Pro) =================
  async function enviarRecibo(m, c) {
    if (!prem()) return alPlan('Los recibos con imagen para WhatsApp son Pro.');
    const W = 720, H = 980, cv = el('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), marca = getComputedStyle(document.documentElement).getPropertyValue('--marca').trim() || '#059669';
    const abono = m.signo === -1, F = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const corta = (t, max) => { t = String(t || ''); while (g.measureText(t).width > max && t.length > 3) t = t.slice(0, -2) + '…'; return t; };
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    g.fillStyle = marca; g.fillRect(0, 0, W, 230);
    g.textAlign = 'center'; g.fillStyle = '#ffffff';
    g.font = '76px ' + F; g.fillText(S.neg.icono || '🧾', W / 2, 105);
    g.font = 'bold 42px ' + F; g.fillText(corta(S.neg.nombre, W - 80), W / 2, 180);
    g.fillStyle = '#334155'; g.font = '600 32px ' + F; g.fillText(abono ? 'Comprobante de pago' : 'Detalle de compra', W / 2, 300);
    g.fillStyle = abono ? '#16a34a' : '#dc2626'; g.font = 'bold 104px ' + F; g.fillText(pesos(m.monto), W / 2, 420);
    const filas = [['Cliente', c.nombre], ['Fecha', fechaCorta(m.fecha) + ' · ' + hora(m.fecha)], ['Detalle', m.descripcion || (abono ? 'Abono' : 'Fiado')],
      abono ? ['Medio', m.medio || 'efectivo'] : (m.vence ? ['Vence', fechaLarga(m.vence)] : null), ['Saldo actual', c.saldo > 0 ? pesos(c.saldo) : 'Al día ✓']].filter(Boolean);
    let y = 520; g.textAlign = 'left';
    for (const [k, v] of filas) {
      g.fillStyle = '#64748b'; g.font = '28px ' + F; g.fillText(k, 60, y);
      g.fillStyle = '#0f172a'; g.font = '600 30px ' + F; g.textAlign = 'right'; g.fillText(corta(v, 420), W - 60, y); g.textAlign = 'left';
      g.fillStyle = '#e2e8f0'; g.fillRect(60, y + 22, W - 120, 2); y += 76;
    }
    g.textAlign = 'center'; g.fillStyle = '#334155'; g.font = '600 30px ' + F; g.fillText(abono ? '¡Gracias por tu pago! 🙌' : '¡Gracias por tu compra! 🙌', W / 2, H - 110);
    g.fillStyle = '#94a3b8'; g.font = '22px ' + F; g.fillText('Hecho con Libreta de Cobros', W / 2, H - 60);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
    const nombre = 'recibo-' + norm(c.nombre).replace(/[^a-z0-9]+/g, '-') + '-' + hoyISO() + '.png';
    const texto = (abono ? 'Hola ' + primerNombre(c.nombre) + ', te dejo el comprobante de tu pago de ' + pesos(m.monto) + ' en ' + S.neg.nombre + '. '
      : 'Hola ' + primerNombre(c.nombre) + ', te dejo el detalle de tu compra de ' + pesos(m.monto) + ' en ' + S.neg.nombre + '. ') + (c.saldo > 0 ? 'Tu saldo actual es ' + pesos(c.saldo) + '.' : '¡Estás al día!');
    const file = new File([blob], nombre, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: texto }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob);
    await dialogo('Recibo listo', el('div', null, el('img', { src: url, alt: 'Recibo', style: 'width:100%;border-radius:12px;border:1px solid var(--borde)' }),
      el('p', { class: 'sutil' }, 'Descárgalo y adjúntalo en WhatsApp, o envía solo el texto.'),
      el('div', { class: 'col' }, el('button', { class: 'btn primario', type: 'button', onclick: () => LC.descargar(nombre, blob) }, '⬇️ Descargar imagen'),
        c.telefono ? el('button', { class: 'btn wsp', type: 'button', onclick: () => abrir(wa(c.telefono, texto)) }, '💬 Enviar texto por WhatsApp') : null)));
    URL.revokeObjectURL(url);
  }

  // ================= BILLETERAS CONECTADAS (Pro) =================
  const codigoBonito = (c) => c ? c.slice(0, 4) + '-' + c.slice(4) : '';
  async function vConexiones() {
    if (soloDueno()) return;
    const d = await conCarga(() => rpc('mis_conexiones'));
    const explica = el('p', { class: 'sutil' }, 'Conecta tu billetera con familia o amigos de confianza y lleven juntos quién le debe a quién. Solo ven la cuenta entre ustedes: nada de tus clientes, tu caja ni tus gastos.');
    if (!d.pro && !d.lista.length) {
      pintar(el('h2', null, '🤝 Billeteras conectadas'), explica,
        conPro(el('div', { class: 'tarjeta' }, el('ol', { class: 'sutil' }, el('li', null, 'Compartes tu código con la otra persona.'), el('li', null, 'Ella lo ingresa y tú aceptas: así se valida que se conocen.'),
          el('li', null, 'Cualquiera anota "te presté" o "te pagué" y el otro lo confirma.'), el('li', null, 'Siempre saben quién debe cuánto.'))), 'Las billeteras conectadas son Pro.'));
      return;
    }
    const recibidas = d.lista.filter((x) => x.estado === 'pendiente' && !x.yo_solicite), enviadas = d.lista.filter((x) => x.estado === 'pendiente' && x.yo_solicite);
    const activas = d.lista.filter((x) => x.estado === 'activa');
    const codigo = el('div', { class: 'codigo-conexion' }, d.codigo ? codigoBonito(d.codigo) : '—');
    const generar = async (nuevo) => {
      if (nuevo && !await confirmar('Cambiar código', 'El código anterior deja de servir. Las conexiones que ya tienes no cambian.', 'Cambiar')) return;
      try { await conCarga(() => rpc('mi_codigo_conexion', { p_nuevo: !!nuevo })); vConexiones(); } catch (e) { error(e); }
    };
    const inp = el('input', { maxlength: 9, placeholder: 'XXXX-XXXX', autocapitalize: 'characters', style: 'text-transform:uppercase;letter-spacing:2px' });
    const conectar = async () => {
      if (inp.value.replace(/[^A-Za-z0-9]/g, '').length !== 8) return toast('El código tiene 8 letras y números', { error: true });
      try { const r = await conCarga(() => rpc('conectar', { p_codigo: inp.value })); toast(r.estado === 'activa' ? '¡Conectado con ' + r.nombre + '! 🤝' : 'Solicitud enviada a ' + r.nombre + ' ✓'); vConexiones(); } catch (e) { error(e); }
    };
    const responder = async (x, ok) => { try { await conCarga(() => rpc('conexion_responder', { p_id: x.id, p_aceptar: ok })); toast(ok ? 'Conectados ✓' : 'Solicitud rechazada'); vConexiones(); } catch (e) { error(e); } };
    const cerrar = async (x) => { if (await confirmar('Cancelar solicitud', '¿Cancelar la solicitud a ' + x.nombre + '?', 'Cancelar solicitud', 'rojo')) { try { await rpc('conexion_cerrar', { p_id: x.id }); vConexiones(); } catch (e) { error(e); } } };
    const avatarCon = (x) => avatar(x.nombre);  // G148: letra del nombre (sin ícono)
    const pct = d.limite ? Math.min(100, Math.round(d.usadas * 100 / d.limite)) : 0;
    pintar(el('h2', null, '🤝 Billeteras conectadas'), explica,
      !d.pro ? el('div', { class: 'banda aviso' }, el('span', null, '⏸️ Tus conexiones están en pausa: puedes verlas y confirmar, pero no anotar. Activa Pro para seguir.'), el('a', { class: 'btn chico', href: '#plan' }, 'Ver')) : null,
      recibidas.length ? el('div', { class: 'tarjeta', style: 'border-color:var(--marca)' }, el('h2', null, 'Te quieren conectar (' + recibidas.length + ')'),
        el('div', { class: 'lista' }, recibidas.map((x) => el('div', { class: 'item', style: 'cursor:default' }, avatarCon(x), el('div', { class: 'crece nom' }, x.nombre),
          el('button', { class: 'btn chico', type: 'button', onclick: () => responder(x, false) }, 'Rechazar'), el('button', { class: 'btn chico primario', type: 'button', onclick: () => responder(x, true) }, 'Aceptar'))))) : null,
      el('div', { class: 'lista' }, activas.length ? activas.map((x) => el('a', { class: 'item', href: '#conexion/' + x.id }, avatarCon(x),
        el('div', { class: 'crece' }, el('div', { class: 'nom' }, x.nombre), el('div', { class: 'sub' }, x.por_confirmar ? '🔔 ' + x.por_confirmar + ' por confirmar' : x.esperando ? '⏳ Esperando que confirme' : 'Toca para ver la cuenta')),
        el('div', { class: 'monto ' + (x.saldo > 0 ? 'verde' : x.saldo < 0 ? 'rojo' : '') }, x.saldo > 0 ? 'Te debe ' + pesos(x.saldo) : x.saldo < 0 ? 'Le debes ' + pesos(-x.saldo) : 'Al día ✓')))
        : el('div', { class: 'vacio' }, el('span', { class: 'ico' }, '🤝'), 'Aún no tienes conexiones.')),
      enviadas.length ? el('div', { class: 'lista' }, enviadas.map((x) => el('div', { class: 'item', style: 'cursor:default' }, avatarCon(x),
        el('div', { class: 'crece' }, el('div', { class: 'nom' }, x.nombre), el('div', { class: 'sub' }, '⏳ Esperando que acepte')), el('button', { class: 'btn chico', type: 'button', onclick: () => cerrar(x) }, 'Cancelar')))) : null,
      d.pro ? el('div', { class: 'dos-col mt' },
        el('div', { class: 'tarjeta' }, el('h2', null, 'Tu código'), codigo,
          d.codigo ? el('div', { class: 'grid2 mt' }, el('button', { class: 'btn', type: 'button', onclick: () => copiar(codigoBonito(d.codigo), 'Código copiado ✓') }, '📋 Copiar'),
            el('button', { class: 'btn wsp', type: 'button', onclick: () => abrir('https://wa.me/?text=' + encodeURIComponent('Conectemos nuestras billeteras en Libreta de Cobros para llevar las cuentas entre nosotros. Mi código es ' + codigoBonito(d.codigo) + ' (Más → Billeteras conectadas).')) }, '💬 Enviar'))
            : el('button', { class: 'btn primario ancho mt', type: 'button', onclick: () => generar(false) }, 'Generar mi código'),
          d.codigo ? el('button', { class: 'btn texto ancho', type: 'button', onclick: () => generar(true) }, '🔄 Cambiar código') : null,
          el('p', { class: 'sutil' }, 'Compártelo solo con personas de confianza.')),
        el('div', { class: 'tarjeta' }, el('h2', null, 'Conectar con alguien'), el('p', { class: 'sutil' }, 'Escribe el código de la otra persona. Le llega tu solicitud y, cuando acepte, quedan conectados.'),
          inp, el('button', { class: 'btn primario ancho mt', type: 'button', onclick: conectar }, '🤝 Conectar'),
          el('div', { class: 'mt' }, el('div', { class: 'fila entre' }, el('span', null, 'Conexiones'), el('strong', null, d.usadas + ' de ' + d.limite)),
            el('div', { class: 'barra ' + (pct >= 100 ? 'lleno' : pct >= 80 ? 'alerta' : '') }, el('i', { style: 'width:' + pct + '%' }))),
          el('button', { class: 'btn ancho mt', type: 'button', disabled: d.pago_pendiente, onclick: () => pedirMasConexiones(d) }, d.pago_pendiente ? '⏳ Pago en revisión' : '➕ Más conexiones'))) : null);
  }

  async function pedirMasConexiones(d) {
    const cfg = S.st.config, tr = cfg.transferencia || {};
    const sel = el('select', null, [1, 2, 3, 4, 5, 10].map((n) => el('option', { value: n }, '+' + n * d.paquete + ' conexiones · ' + pesos(n * d.precio_paquete) + ' al mes')));
    const nota = el('input', { maxlength: 200, placeholder: 'Ej: transferí desde la cuenta de mi esposa' });
    const ok = await dialogo('Más conexiones', el('div', null,
      el('p', null, 'Cada ', el('strong', null, d.paquete + ' conexiones extra'), ' cuestan ', el('strong', null, pesos(d.precio_paquete) + ' al mes'), ' y se suman a tu mensualidad Pro.'),
      el('div', { class: 'campo' }, el('label', null, '¿Cuántas quieres?'), sel),
      cfg.link_pago ? el('button', { class: 'btn ancho', type: 'button', onclick: () => abrir(cfg.link_pago) }, '💳 Pagar en línea') : null,
      tr.numero ? el('div', { class: 'tarjeta plana mt' }, [['Banco', tr.banco], ['Tipo', tr.tipo], ['Número', tr.numero], ['RUT', tr.rut], ['Nombre', tr.titular]].filter((x) => x[1]).map(([k, v]) =>
        el('div', { class: 'copiar-fila' }, el('div', { class: 'crece' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v)), el('button', { class: 'btn chico', type: 'button', onclick: () => copiar(String(v)) }, 'Copiar')))) : null,
      el('div', { class: 'campo mt' }, el('label', null, 'Nota (opcional)'), nota),
      el('p', { class: 'sutil' }, 'Paga y toca "Ya pagué". Apenas se apruebe, se suman a tu billetera.')),
    [{ texto: 'Cancelar', valor: null }, { texto: '✅ Ya pagué', clase: 'primario', valor: true }]);
    if (!ok) return;
    try { await conCarga(() => rpc('pedir_conexiones', { p_paquetes: Number(sel.value), p_nota: nota.value })); toast('¡Gracias! Te avisaremos apenas se apruebe.'); vConexiones(); } catch (e) { error(e); }
  }

  async function vConexion(id) {
    if (soloDueno()) return;
    let d;
    try { d = await conCarga(() => rpc('conexion_ver', { p_id: id })); } catch (e) { location.hash = 'conexiones'; return error(e); }
    const anotar = async (tipo) => {
      const monto = el('input', { type: 'number', inputmode: 'numeric', min: 1, placeholder: '0' }), desc = el('input', { maxlength: 120, placeholder: tipo === 'presto' ? 'Ej: para el gas' : 'Ej: abono de la semana' });
      const err = el('div', { class: 'error' });
      await dialogo(tipo === 'presto' ? 'Le presté a ' + d.nombre : 'Le pagué a ' + d.nombre, el('div', null,
        el('div', { class: 'campo' }, el('label', null, 'Monto'), monto), el('div', { class: 'campo' }, el('label', null, 'Detalle (opcional)'), desc),
        el('p', { class: 'sutil' }, d.nombre + ' tiene que confirmarlo para que cuente en el saldo.'), err),
      [{ texto: 'Cancelar', valor: null }, { texto: 'Anotar', clase: 'primario', valor: true, antes: async () => {
        const v = Math.round(Number(monto.value));
        if (!v || v < 1) { err.textContent = 'Escribe el monto'; return false; }
        try { await conCarga(() => rpc('conexion_anotar', { p_conexion: d.id, p_id: uuid(), p_tipo: tipo, p_monto: v, p_descripcion: desc.value })); return true; }
        catch (e) { if (e.pista === 'PLAN') { error(e); return true; } err.textContent = LC.traducir(e).message; return false; }
      } }]).then((ok) => { if (ok) { toast('Anotado ✓ Falta que ' + d.nombre + ' lo confirme.'); vConexion(id); } });
    };
    const resolver = async (mv, ok) => {
      let motivo = null;
      if (!ok) { motivo = await pedirTexto('Rechazar', 'Motivo (lo verá ' + d.nombre + ')', { min: 3, max: 150, boton: 'Rechazar', clase: 'rojo' }); if (!motivo) return; }
      try { await conCarga(() => rpc('conexion_resolver', { p_mov: mv.id, p_confirmar: ok, p_motivo: motivo })); toast(ok ? 'Confirmado ✓' : 'Rechazado'); vConexion(id); } catch (e) { error(e); }
    };
    const anular = async (mv) => { if (await confirmar('Anular', '¿Anular lo que anotaste por ' + pesos(mv.monto) + '?', 'Anular', 'rojo')) { try { await rpc('conexion_anular', { p_mov: mv.id }); vConexion(id); } catch (e) { error(e); } } };
    const texto = (mv) => mv.mio ? (mv.tipo === 'presto' ? 'Le prestaste' : 'Le pagaste') : (mv.tipo === 'presto' ? 'Te prestó' : 'Te pagó');
    const tagEstado = { pendiente: ['naranjo', 'Por confirmar'], confirmado: ['verde', 'Confirmado'], rechazado: ['rojo', 'Rechazado'], anulado: ['', 'Anulado'] };
    const porConfirmar = d.movs.filter((x) => x.estado === 'pendiente' && !x.mio);
    pintar(
      el('div', { class: 'fila mb' }, el('a', { class: 'btn-icono', href: '#conexiones', style: 'text-decoration:none', 'aria-label': 'Volver' }, '←'),
        avatar(d.nombre), el('h2', { class: 'crece', style: 'margin:0' }, d.nombre)),
      el('div', { class: 'tarjeta centro' }, el('div', { class: 'sutil' }, d.saldo > 0 ? d.nombre + ' te debe' : d.saldo < 0 ? 'Le debes a ' + d.nombre : 'Cuenta entre ustedes'),
        el('div', { class: 'saldo-gigante ' + (d.saldo > 0 ? 'verde' : d.saldo < 0 ? 'rojo' : 'verde') }, d.saldo ? pesos(Math.abs(d.saldo)) : 'Al día ✓'),
        el('div', { class: 'sutil' }, 'Solo cuenta lo confirmado por los dos.')),
      d.estado !== 'activa' ? el('div', { class: 'banda aviso' }, 'Esperando que acepte la conexión.') : null,
      d.estado === 'activa' ? (d.pro ? el('div', { class: 'grid2 mb' }, el('button', { class: 'btn primario', type: 'button', onclick: () => anotar('presto') }, '➕ Le presté'), el('button', { class: 'btn verde', type: 'button', onclick: () => anotar('pago') }, '💵 Le pagué'))
        : conPro(el('div', { class: 'grid2 mb' }, el('button', { class: 'btn', type: 'button' }, '➕ Le presté'), el('button', { class: 'btn', type: 'button' }, '💵 Le pagué')), 'Para anotar en tus conexiones necesitas Pro.')) : null,
      porConfirmar.length ? el('div', { class: 'tarjeta', style: 'border-color:var(--aviso)' }, el('h2', null, '🔔 Por confirmar'),
        el('div', { class: 'lista' }, porConfirmar.map((mv) => el('div', { class: 'item', style: 'cursor:default' }, el('div', { class: 'crece' }, el('div', { class: 'nom' }, texto(mv) + ' ' + pesos(mv.monto)), el('div', { class: 'sub' }, (mv.descripcion ? mv.descripcion + ' · ' : '') + fechaHora(mv.creado))),
          el('button', { class: 'btn chico', type: 'button', onclick: () => resolver(mv, false) }, 'Rechazar'), el('button', { class: 'btn chico verde', type: 'button', onclick: () => resolver(mv, true) }, 'Confirmar'))))) : null,
      el('h3', null, 'Historial'),
      el('div', { class: 'lista' }, d.movs.length ? d.movs.map((mv) => el('div', { class: 'item', style: 'cursor:default' + (mv.estado === 'anulado' || mv.estado === 'rechazado' ? ';opacity:.55' : '') },
        el('div', { class: 'crece' }, el('div', { class: 'nom' }, texto(mv) + ' ' + pesos(mv.monto)), el('div', { class: 'sub' }, (mv.descripcion ? mv.descripcion + ' · ' : '') + fechaHora(mv.creado) + (mv.motivo ? ' · ' + mv.motivo : ''))),
        el('span', { class: 'tag ' + tagEstado[mv.estado][0] }, tagEstado[mv.estado][1]),
        mv.mio && mv.estado === 'pendiente' ? el('button', { class: 'btn-icono', type: 'button', 'aria-label': 'Anular', onclick: () => anular(mv) }, '🗑️') : null))
        : el('div', { class: 'vacio' }, 'Aún no anotan nada.')),
      el('button', { class: 'btn texto ancho mt', type: 'button', style: 'color:var(--deuda)', onclick: async () => {
        if (!await confirmar('Desconectar', '¿Desconectarte de ' + d.nombre + '? El historial se guarda por si vuelven a conectarse.', 'Desconectar', 'rojo')) return;
        try { await rpc('conexion_cerrar', { p_id: d.id }); toast('Desconectado'); location.hash = 'conexiones'; } catch (e) { error(e); }
      } }, d.estado === 'activa' ? 'Desconectar' : 'Cancelar solicitud'));
  }

  // Soporte: el chat común de las 6 apps (núcleo, llega al Centro de Mando → Mensajes).
  // ================= G94 · 🧩 MÓDULOS =================
  function vModulos() {
    if (soloDueno()) return;
    const z = el('div'); pintar(el('h2', null, '🧩 Módulos'), el('p', { class: 'sutil' }, 'Suma solo lo que te sirve. Con Pro pagas menos.'), z);
    if (window.CFX_MODULOS_TIENDA) CFX_MODULOS_TIENDA.montar(z, { rpc, alCambiar: () => setTimeout(() => location.reload(), 1500) }).cargar();
  }
  // 📝 Acuerdo de pago firmado por link
  async function acuerdo(c) {
    if (!mod('acuerdo')) return CFX_MODULOS_TIENDA && CFX_MODULOS_TIENDA.probar('acuerdo', { rpc, alCambiar: () => setTimeout(() => location.reload(), 1500) });
    const L = await conCarga(() => rpc('acuerdos_de', { p_cliente: c.id })).catch((e) => { error(e); return null; }); if (!L) return;
    const ult = L.find((a) => a.estado === 'pendiente' || a.estado === 'firmado');
    const cal = (a) => { const r = []; const d = new Date(a.primera + 'T12:00:00'); const cuota = Math.ceil(a.monto / a.cuotas);
      for (let k = 0; k < a.cuotas; k++) { const f = new Date(d); if (a.cada === 'mes') f.setMonth(d.getMonth() + k); else f.setDate(d.getDate() + k * (a.cada === 'semana' ? 7 : 15));
        r.push(el('li', null, fechaCorta(f.toISOString().slice(0, 10)) + ' · ' + pesos(k === a.cuotas - 1 ? a.monto - cuota * (a.cuotas - 1) : cuota))); } return el('ol', { class: 'sutil' }, r); };
    if (ult) {
      const r = await dialogo('📝 Acuerdo de ' + c.nombre, el('div', { id: 'acuVer' }, el('p', null, el('strong', null, ult.estado === 'firmado' ? '✅ Firmado por ' + ult.firma_nombre + ' el ' + fechaLarga(ult.firmado_at) : '⏳ Esperando que lo acepte en su link')),
        el('p', null, pesos(ult.monto) + ' en ' + ult.cuotas + (ult.cuotas === 1 ? ' pago' : ' cuotas')), cal(ult), ult.nota ? el('p', { class: 'sutil' }, ult.nota) : null),
        [{ texto: 'Cerrar', valor: null }, { texto: '🗑️ Anular', valor: 'anular' }, ult.estado === 'pendiente' ? { texto: '📲 Enviar link', clase: 'wsp', valor: 'link' } : { texto: '＋ Nuevo', clase: 'primario', valor: 'nuevo' }]);
      if (r === 'link') return compartirLink(c.id);
      if (r === 'anular') { if (await window.CFX_DIALOGO.confirmar('¿Anular este acuerdo?', { si: 'Anular' })) { await conCarga(() => rpc('acuerdo_anular', { p_id: ult.id })).then(() => toast('Acuerdo anulado')).catch(error); } return; }
      if (r !== 'nuevo') return;
    }
    const m = el('input', { id: 'acMonto', type: 'number', inputmode: 'numeric', value: Math.max(c.saldo, 0), min: 1 });
    const n = el('input', { id: 'acCuotas', type: 'number', inputmode: 'numeric', value: 3, min: 1, max: 24 });
    const f = el('input', { id: 'acPrimera', type: 'date', value: hoyISO() });
    const cada = el('select', { id: 'acCada' }, [['mes', 'Cada mes'], ['quincena', 'Cada 15 días'], ['semana', 'Cada semana']].map(([v, t]) => el('option', { value: v }, t)));
    const nota = el('input', { id: 'acNota', maxlength: 300, placeholder: 'Opcional: ej. sin intereses' });
    const cmp = (t, i) => el('div', { class: 'campo' }, el('label', { for: i.id }, t), i);
    const ok = await dialogo('📝 Acuerdo de pago', el('div', null, el('p', { class: 'sutil' }, c.nombre + ' lo acepta desde su link escribiendo su nombre. Queda firmado con fecha.'),
      cmp('Monto total', m), cmp('Cuotas', n), cmp('Primera cuota', f), cmp('Frecuencia', cada), cmp('Nota', nota)), [{ texto: 'Cancelar', valor: null }, { texto: 'Crear acuerdo', clase: 'primario', valor: 1 }]);
    if (!ok) return;
    try {
      await conCarga(() => rpc('acuerdo_crear', { p_cliente: c.id, p_monto: Math.round(+m.value), p_cuotas: Math.round(+n.value), p_primera: f.value, p_cada: cada.value, p_nota: nota.value.trim() }));
      const v = await dialogo('✅ Acuerdo creado', el('p', null, 'Mándale su link para que lo acepte.'), [{ texto: 'Después', valor: null }, { texto: '📲 Enviar link', clase: 'wsp', valor: 1 }]);
      if (v) compartirLink(c.id);
    } catch (e) { error(e); }
  }
  // 🧮 Link para el contador
  async function vContador() {
    if (soloDueno()) return;
    if (!mod('contador')) return sinModulo('contador', '🧮 Link para el contador');
    const base = location.href.replace(/app\/.*$/, 'contador/');
    const pint = (t) => pintar(el('h2', null, '🧮 Link para el contador'), el('p', { class: 'sutil' }, 'Tu contador ve ventas, gastos, fiado y abonos de cada mes, y baja la planilla. No ve nombres de clientes.'),
      t ? el('div', { class: 'tarjeta' }, el('p', { id: 'ctLink', style: 'word-break:break-all' }, base + '?t=' + t),
        el('div', { class: 'acciones' }, el('button', { class: 'btn wsp', type: 'button', onclick: () => abrir(wa('', '🧮 Link de ' + S.neg.nombre + ' para ver la caja del mes: ' + base + '?t=' + t)) }, '💬 Enviar'),
          el('button', { class: 'btn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(base + '?t=' + t); toast('📋 Copiado'); } catch (e) { /* sin permiso */ } } }, '📋 Copiar'),
          el('button', { class: 'btn', type: 'button', id: 'ctOff', onclick: async () => { await conCarga(() => rpc('contador_link', { p_on: false })).catch(error); pint(null); } }, '⛔ Desactivar')))
        : el('button', { class: 'btn primario', type: 'button', id: 'ctOn', onclick: async () => { const x = await conCarga(() => rpc('contador_link', { p_on: true })).catch(error); if (x) pint(x); } }, '🔗 Crear link'));
    pint(S.neg.contador_token || null);
  }
  // 🔁 Gastos fijos automáticos
  // G112 d 🎬 Estudio de contenido (núcleo estudio.js): sin el módulo, el núcleo muestra qué hace + ▶️ Probar; sus ideas siguen a la vista.
  // G141 a 📱 Mis redes (núcleo vitrina.js): tus clientes las ven con ícono en su link de Mi cuenta.
  function vMisRedes() {
    if (soloDueno()) return;
    const z = el('div');
    pintar(el('h2', null, '📱 Mis redes'), z);
    if (!window.CodeFixVitrina || !CodeFixVitrina.redes) return z.append(el('p', { class: 'sutil' }, 'Actualiza la app'));
    CodeFixVitrina.redes.editor(z, { rpc });
  }
  function vEstudio() {
    if (soloDueno()) return;
    const z = el('div');
    pintar(el('h2', null, '🎬 Estudio de contenido'), z);
    if (!window.CFX_ESTUDIO) return z.append(el('p', { class: 'sutil' }, 'Actualiza la app'));
    CFX_ESTUDIO.montar(z, { rpc, nombre: (S.neg || {}).nombre || '', probar: (k) => window.CFX_MODULOS_TIENDA && CFX_MODULOS_TIENDA.probar(k, { rpc, alCambiar: () => setTimeout(() => location.reload(), 1500) }) });
  }
  // G162 🔁 Compras / cobros recurrentes (núcleo recurrente.js): sus clientes (nombre + WhatsApp) y sus productos.
  function vRecurrentes() {
    if (soloDueno()) return;
    const z = el('div');
    pintar(el('h2', null, '🔁 Cobros recurrentes'), z);
    if (!window.CFX_RECURRENTE) return z.append(el('p', { class: 'sutil' }, 'Actualiza la app'));
    CFX_RECURRENTE.montar(z, { rpc, probar: (k) => window.CFX_MODULOS_TIENDA && CFX_MODULOS_TIENDA.probar(k, { rpc, alCambiar: () => setTimeout(() => location.reload(), 1500) }),
      clientes: async () => (S.clientes || []).filter((c) => c.nombre).map((c) => ({ nombre: c.nombre, whatsapp: c.telefono || '' })),
      productos: async () => (S.productos || []).map((x) => ({ clave: 'p:' + x.id, nombre: x.nombre, precio: x.precio })) });
  }
  async function vFijos() {
    if (soloDueno()) return;
    if (!mod('gastos_fijos')) return sinModulo('gastos_fijos', '🔁 Gastos fijos');
    const L = await conCarga(() => rpc('gastos_fijos_lista')).catch((e) => { error(e); return []; });
    pintar(el('h2', null, '🔁 Gastos fijos'), el('p', { class: 'sutil' }, 'Se anotan solos en tu caja desde su día de cada mes.'),
      el('button', { class: 'btn primario', type: 'button', id: 'gfNuevo', onclick: () => editarFijo() }, '＋ Nuevo gasto fijo'),
      L.length ? el('div', { class: 'lista mt' }, L.map((g) => el('button', { type: 'button', class: 'item', onclick: () => editarFijo(g) }, el('span', { class: 'crece' }, g.categoria + (g.descripcion ? ' · ' + g.descripcion : ''),
        el('div', { class: 'sutil' }, 'Día ' + g.dia + (g.activo ? '' : ' · ⏸️ pausado') + (g.ultimo_mes ? ' · anotado ' + g.ultimo_mes : ''))), el('strong', null, pesos(g.monto)))))
        : el('div', { class: 'vacio' }, 'Ej.: arriendo día 5, luz día 20, sueldo día 30 → día 28.'));
  }
  async function editarFijo(g) {
    g = g || { categoria: 'Arriendo', descripcion: '', monto: '', dia: 5, activo: true };
    const cat = el('input', { id: 'gfCat', maxlength: 24, value: g.categoria }), des = el('input', { id: 'gfDes', maxlength: 120, value: g.descripcion || '' });
    const mon = el('input', { id: 'gfMonto', type: 'number', inputmode: 'numeric', value: g.monto }), dia = el('input', { id: 'gfDia', type: 'number', inputmode: 'numeric', min: 1, max: 28, value: g.dia });
    const act = el('input', { id: 'gfAct', type: 'checkbox' }); act.checked = g.activo !== false;
    const cmp = (t, i) => el('div', { class: 'campo' }, el('label', { for: i.id }, t), i);
    const r = await dialogo(g.id ? 'Editar gasto fijo' : 'Nuevo gasto fijo', el('div', null, cmp('Categoría', cat), cmp('Detalle', des), cmp('Monto', mon), cmp('Día del mes (1 a 28)', dia), el('label', null, act, ' Activo')),
      [{ texto: 'Cancelar', valor: null }].concat(g.id ? [{ texto: '🗑️ Borrar', valor: 'b' }] : [], [{ texto: 'Guardar', clase: 'primario', valor: 1 }]));
    if (!r) return;
    try {
      if (r === 'b') await conCarga(() => rpc('gasto_fijo_borrar', { p_id: g.id }));
      else { await conCarga(() => rpc('gasto_fijo_guardar', { p_id: g.id || null, p_categoria: cat.value.trim(), p_descripcion: des.value.trim(), p_monto: Math.round(+mon.value), p_dia: Math.round(+dia.value), p_activo: act.checked }));
        const n = await rpc('gastos_fijos_aplicar').catch(() => 0); toast(n > 0 ? '💾 Guardado · ' + n + ' anotado en la caja de este mes' : '💾 Guardado'); }
      vFijos();
    } catch (e) { error(e); }
  }
  // ================= G104 · 📤 CUENTAS POR PAGAR =================
  async function vPagar() {
    if (soloDueno()) return;
    if (!mod('cuentas_pagar')) return sinModulo('cuentas_pagar', '📤 Cuentas por pagar');
    const L = await conCarga(() => rpc('cpp_lista')).catch((e) => { error(e); return []; });
    const hoy = hoyISO(), pend = L.filter((c) => c.estado === 'pendiente'), pag = L.filter((c) => c.estado === 'pagada');
    const tot = pend.reduce((a, c) => a + c.monto, 0);
    const en7 = sumarDias(hoy, 7);
    const fila = (c) => el('div', { class: 'item', 'data-pp': c.id, 'data-cfx-vence': c.vence < hoy ? 'vencida' : c.vence === hoy ? 'hoy' : c.vence <= en7 ? 'pronto' : 'despues', 'data-cfx-mensual': c.mensual ? 'si' : 'no',
      'data-cfx-nombre': c.proveedor, 'data-cfx-fecha': c.vence, 'data-cfx-monto': c.monto, 'data-cfx-buscar': c.detalle || '' }, el('button', { type: 'button', class: 'crece', style: 'all:unset;cursor:pointer;flex:1;min-width:0', onclick: () => editarPagar(c) },
        el('div', { class: 'nom' }, c.proveedor), el('div', { class: 'sub', style: 'white-space:normal' }, el('strong', null, pesos(c.monto)), ' · ', el('span', { class: c.vence < hoy ? 'rojo' : c.vence === hoy ? 'naranjo' : '' }, (c.vence < hoy ? '⚠️ Venció ' : c.vence === hoy ? 'Vence hoy' : 'Vence ') + (c.vence === hoy ? '' : fechaCorta(c.vence))),
          c.detalle ? ' · ' + c.detalle : '', c.mensual ? ' · 🔁 mensual' : '')),
      el('button', { class: 'btn chico primario', type: 'button', style: 'flex:none', onclick: () => pagarCuenta(c) }, '✅ Pagar'));
    pintar(el('h2', null, '📤 Cuentas por pagar'), el('p', { class: 'sutil' }, 'Lo que le debes a tus proveedores. Te avisamos antes de que venza y al pagar queda como gasto en tu caja.'),
      el('div', { class: 'kpi mb' }, el('div', { class: 't' }, 'Debes en total'), el('div', { class: 'v rojo', id: 'cpTotal' }, pesos(tot)), el('div', { class: 't' }, pend.length + ' pendiente' + (pend.length === 1 ? '' : 's'))),
      el('button', { class: 'btn primario', type: 'button', id: 'cpNuevo', onclick: () => editarPagar() }, '＋ Nueva cuenta por pagar'),
      pend.length ? (() => { const lp = el('div', { class: 'lista mt' }, pend.map(fila));
        return [fxMin(lp, '[data-pp]', { buscar: 'Buscar cuenta…', clave: 'bil-pagar', grupos: [{ k: 'vence', t: 'Vence', op: [['vencida', '⚠️ Vencida'], ['hoy', 'Hoy'], ['pronto', 'Próximos 7 días'], ['despues', 'Más adelante']] },
          { k: 'mensual', t: 'Tipo', op: [['si', '🔁 Mensual'], ['no', 'Una vez']] }], orden: [['', 'Como vienen'], ['antiguo', 'Vence primero'], ['monto', 'Mayor monto'], ['az', 'Proveedor A–Z']] }), lp]; })()
        : el('div', { class: 'vacio' }, 'Ej.: factura de la distribuidora, $120.000, vence el 30.'),
      pag.length ? el('details', { class: 'mt' }, el('summary', null, '✅ Pagadas (últimos 60 días): ' + pag.length), el('div', { class: 'lista' }, pag.map((c) => el('div', { class: 'item' },
        el('div', { class: 'crece' }, el('div', { class: 'nom' }, c.proveedor), el('div', { class: 'sub' }, 'Pagada ' + fechaCorta(c.pagada_at))), el('div', { class: 'monto' }, pesos(c.monto)))))) : null);
  }
  async function editarPagar(c) {
    c = c || { proveedor: '', detalle: '', monto: '', vence: hoyISO() };
    const pv = el('input', { id: 'cpProv', maxlength: 60, value: c.proveedor, placeholder: 'Ej: Distribuidora Sur' }), de = el('input', { id: 'cpDet', maxlength: 120, value: c.detalle || '', placeholder: 'Ej: Factura 1234' });
    const mo = el('input', { id: 'cpMonto', type: 'number', inputmode: 'numeric', value: c.monto }), ve = el('input', { id: 'cpVence', type: 'date', value: c.vence });
    const me = el('input', { id: 'cpMensual', type: 'checkbox' }); me.checked = !!c.mensual;
    const cmp = (t, i) => el('div', { class: 'campo' }, el('label', { for: i.id }, t), i);
    const r = await dialogo(c.id ? 'Editar cuenta' : 'Nueva cuenta por pagar', el('div', null, cmp('Proveedor', pv), cmp('Detalle (opcional)', de), cmp('Monto', mo), cmp('Vence el', ve),
      el('label', { class: 'fila', style: 'gap:8px' }, me, '🔁 Recordar cada mes (al pagarla se crea la del mes siguiente)')),
      [{ texto: 'Cancelar', valor: null }].concat(c.id ? [{ texto: '🗑️ Borrar', valor: 'b' }] : [], [{ texto: 'Guardar', clase: 'primario', valor: 1 }]));
    if (!r) return;
    try {
      if (r === 'b') { if (!(await confirmar('¿Borrar esta cuenta por pagar?'))) return; await conCarga(() => rpc('cpp_borrar', { p_id: c.id })); toast('🗑️ Borrada'); }
      else { await conCarga(() => rpc('cpp_guardar', { p_id: c.id || null, p_proveedor: pv.value.trim(), p_detalle: de.value.trim(), p_monto: Math.round(+mo.value), p_vence: ve.value || null, p_mensual: me.checked })); toast('💾 Guardada'); }
      vPagar();
    } catch (e) { error(e); }
  }
  async function pagarCuenta(c) {
    const r = await dialogo('✅ Pagar a ' + c.proveedor, el('p', null, pesos(c.monto) + ' quedará como gasto en tu caja (categoría Proveedores). ¿Cómo pagaste?'),
      [{ texto: 'Cancelar', valor: null }, { texto: '💵 Efectivo', valor: 'efectivo' }, { texto: '🏦 Transferencia', clase: 'primario', valor: 'transferencia' }]);
    if (!r) return;
    try { await conCarga(() => rpc('cpp_pagar', { p_id: c.id, p_medio: r })); toast('✅ Pagada y anotada en tu caja'); vPagar(); } catch (e) { error(e); }
  }
  // ================= G104 · 💵 CIERRE DE CAJA =================
  async function vCierre(dia) {
    if (!mod('cierre_caja')) return sinModulo('cierre_caja', '💵 Cierre de caja');
    const d = /^\d{4}-\d{2}-\d{2}$/.test(dia || '') ? dia : hoyISO();
    const x = await conCarga(() => rpc('cierre_ver', { p_dia: d })).catch((e) => { error(e); return null; }); if (!x) return;
    const c = x.cierre;
    const ini = el('input', { id: 'ccIni', type: 'number', inputmode: 'numeric', min: 0, value: c ? c.inicial : x.inicial_sugerido });
    const con = el('input', { id: 'ccCont', type: 'number', inputmode: 'numeric', min: 0, value: c ? c.contado : '', placeholder: 'Lo que hay en la caja' });
    const nota = el('input', { id: 'ccNota', maxlength: 200, value: c ? c.nota : '', placeholder: 'Ej: faltó cambio' });
    // G171: 💸 lo que sacaste al cerrar (transferencia/depósito al banco). No toca el balance: mañana partes con contado − retiro.
    const ret = el('input', { id: 'ccRet', type: 'number', inputmode: 'numeric', min: 0, value: c && c.retiro ? c.retiro : '', placeholder: '0' });
    const queda = el('strong', { id: 'ccQueda', style: 'white-space:nowrap' });
    const esp = el('strong', { id: 'ccEsp', style: 'white-space:nowrap' }), dif = el('div', { id: 'ccDif', class: 'mt' });
    const calc = () => { const e = (Math.round(+ini.value) || 0) + x.ventas + x.abonos - x.gastos; esp.textContent = pesos(e);
      queda.textContent = pesos(Math.max(0, (Math.round(+con.value) || 0) - (Math.round(+ret.value) || 0)));
      if (con.value === '') { vaciar(dif); return; } const df = Math.round(+con.value) - e;
      vaciar(dif).append(el('div', { class: 'banda ' + (df === 0 ? 'info' : 'error') }, df === 0 ? '✅ Cuadra perfecto' : (df > 0 ? '⬆️ Sobran ' : '⬇️ Faltan ') + pesos(Math.abs(df)))); };
    ini.oninput = calc; con.oninput = calc; ret.oninput = calc;
    const dEnt = (x.otros || 0) + (x.otros_abonos || 0), dSal = x.otros_gastos || 0, sinEf = !x.ventas && !x.abonos && !x.gastos;
    const fecha = el('input', { id: 'ccDia', type: 'date', value: d, max: hoyISO(), onchange: (e) => { if (e.target.value) location.hash = 'cierre/' + e.target.value; } });
    const lin = (t, v, cl) => el('div', { class: 'fila entre', style: 'gap:8px' }, el('span', null, t), el('strong', { class: cl || '', style: 'white-space:nowrap' }, v));
    const cmp = (t, i) => el('div', { class: 'campo' }, el('label', { for: i.id }, t), i);
    pintar(el('h2', null, '💵 Cierre de caja'), el('p', { class: 'sutil' }, 'Cuenta el efectivo al cerrar y ve al tiro si cuadra.'),
      el('details', { class: 'mb', id: 'ccComo' }, el('summary', null, '❓ ¿Cómo se usa?'), el('div', { class: 'sutil' },
        el('p', null, '✅ Cerrar caja NO cambia tu balance: solo anota cuánto efectivo contaste.'),
        el('p', null, '📲 Lo que entra por transferencia o tarjeta va directo a tu cuenta: se muestra aparte y no se cuenta.'),
        el('p', null, '💸 Si al cerrar depositas o transfieres el efectivo al banco, anótalo en "Lo que sacaste". Mañana partes con lo que quedó.'))),
      cmp('Día', fecha),
      el('a', { class: 'btn texto ancho mb', id: 'ccVerDia', href: '#caja/' + d, style: 'text-decoration:none' }, '📆 Ver todo lo de este día'),
      sinEf ? el('div', { class: 'banda info mb', id: 'ccSinEf' }, 'Hoy no hubo efectivo. Si todo fue por transferencia, pon 0 en lo que contaste y cierra.') : null,
      el('div', { class: 'tarjeta' }, cmp('💵 Efectivo con que partiste', ini), lin('➕ Ventas en efectivo', pesos(x.ventas), 'verde'), lin('➕ Abonos en efectivo', pesos(x.abonos), 'verde'),
        lin('➖ Gastos en efectivo', pesos(x.gastos), 'rojo'), el('hr'), el('div', { class: 'fila entre', style: 'gap:8px' }, el('span', null, 'Debería haber'), esp),
      ),
      dEnt || dSal ? el('div', { class: 'tarjeta', id: 'ccDigital' }, el('div', { class: 'nom mb' }, '📲 Transferencia y tarjeta (no se cuenta)'),
        lin('➕ Entró', pesos(dEnt), 'verde'), lin('➖ Salió', pesos(dSal), 'rojo'), el('hr'), lin('Neto del día en tu cuenta', pesos(dEnt - dSal))) : null,
      el('div', { class: 'tarjeta' }, cmp('🧮 Efectivo que contaste', con), dif,
        cmp('💸 Lo que sacaste al cerrar (banco/transferencia)', ret),
        el('button', { class: 'btn ancho', type: 'button', id: 'ccTodo', onclick: () => { ret.value = con.value || 0; calc(); } }, '💸 Lo saqué todo'),
        el('div', { class: 'fila entre mt mb', style: 'gap:8px' }, el('span', null, 'Queda en caja para mañana'), queda),
        cmp('Nota (opcional)', nota),
        el('button', { class: 'btn primario mt', type: 'button', id: 'ccGuardar', style: 'width:100%', onclick: async () => {
          if (con.value === '') { toast('Escribe cuánto efectivo contaste', { error: true }); return; }
          const rt = Math.round(+ret.value) || 0; if (rt > Math.round(+con.value)) { toast('Lo que sacaste no puede ser más que lo que contaste', { error: true }); return; }
          try { const r = await conCarga(() => rpc('cierre_guardar', { p_dia: d, p_inicial: Math.round(+ini.value) || 0, p_contado: Math.round(+con.value), p_nota: nota.value.trim(), p_retiro: rt }));
            toast(r.diferencia === 0 ? '✅ Caja cerrada: cuadra' : '💾 Cierre guardado con diferencia de ' + pesos(Math.abs(r.diferencia))); vCierre(d); } catch (e) { error(e); } } }, c ? '💾 Volver a cerrar' : '🔒 Cerrar caja')),
      x.historial.length ? el('details', { class: 'mt' }, el('summary', null, '📅 Cierres anteriores (' + x.historial.length + ')'), el('div', { class: 'lista' }, x.historial.map((h) => el('a', { class: 'item', href: '#cierre/' + h.dia },
        el('div', { class: 'crece' }, el('div', { class: 'nom' }, fechaLarga(h.dia)), el('div', { class: 'sub' }, 'Contado ' + pesos(h.contado) + (h.retiro ? ' · 💸 sacaste ' + pesos(h.retiro) : '') + (h.nota ? ' · ' + h.nota : ''))),
        el('span', { class: 'tag ' + (h.diferencia === 0 ? 'verde' : 'rojo') }, h.diferencia === 0 ? '✓' : (h.diferencia > 0 ? '+' : '−') + pesos(Math.abs(h.diferencia))))))) : null);
    calc();
  }
  // ================= G104 · 🔔 AVISO DE VENCIMIENTO AUTOMÁTICO =================
  async function vAvisoVence() {
    if (soloDueno()) return;
    if (!mod('aviso_vence')) return sinModulo('aviso_vence', '🔔 Aviso de vencimiento');
    const x = await conCarga(() => rpc('aviso_vence_estado')).catch((e) => { error(e); return null; }); if (!x) return;
    pintar(el('h2', null, '🔔 Aviso de vencimiento'), el('div', { class: 'banda info' }, '✅ Activo: funciona solo, no tienes que hacer nada.'),
      el('div', { class: 'tarjeta' }, el('p', null, '📅 El día antes y el día que vence, al cliente le llega un aviso en su celular con su saldo y su link para pagar.'),
        el('p', null, '⚖️ Respeta la ley de cobranza: cuenta como recordatorio (máx. 2 por semana, lunes a sábado de 08:00 a 20:00).'),
        el('p', null, '🔔 A ti te llega un resumen el día que vencen, para cobrar con un toque.')),
      el('div', { class: 'grid3 mb' }, el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Con avisos'), el('div', { class: 'v', id: 'avCon' }, x.con_avisos + '/' + x.clientes)),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Vencen en 7 días'), el('div', { class: 'v naranjo' }, String(x.proximos))),
        el('div', { class: 'kpi' }, el('div', { class: 't' }, 'Avisos en 30 días'), el('div', { class: 'v verde' }, String(x.enviados)))),
      el('p', { class: 'sutil' }, '💡 Solo reciben el aviso los clientes que activaron las notificaciones en su link. Mándales su link y pídeles tocar “🔔 Avisarme de mis pagos y cuotas”.'));
  }
  async function vSoporte() { location.hash = 'mas'; if (window.CFX_AYUDA) window.CFX_AYUDA.chat(); }

  arrancar().catch(error);
})();
