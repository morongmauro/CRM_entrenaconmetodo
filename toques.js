// =====================================================
// CRM EntrenaConMétodo · TOQUES DE LA SEMANA
// =====================================================
// Una fila por cliente activo: en qué días de la semana lo tocaste (un día
// con contacto = 1 toque, sin contar doble) y cómo, si ya tiene el
// seguimiento semanal, sus videos, si te escribió y si le respondiste, y
// cómo va (entrenos, app). Arriba, lo que falta en la semana. Para no
// enfriar a nadie ni saturar a nadie:
//   · «Le debes respuesta» → te escribió después de tu último toque.
//   · «Frío»               → 15 días o más sin ningún toque tuyo.
//   · «Enfriándose» (8 a 14 días), «Mucho» (4 días o más con toque en los
//     últimos 7), «Bien».
//   Semáforo: rojo, amarillo, verde y gris (en pausa).
//
// Lo que se lee solo: seguimiento_mensajes (lo que copias o envías desde el
// CRM), videos_tecnica (pedidos y llegados), notas_entreno y las notas al
// terminar una rutina (te escribió en la app), respuestas_coach y
// comentarios_coach (le respondiste). Lo que el CRM no puede ver solo va en
// `toques_cliente` (migraciones/toques-cliente.sql):
//   · abrir su WhatsApp desde cualquier parte del CRM → «Le escribí»;
//   · el botón «Me escribió» cuando te escribe por WhatsApp.
// Más adelante (B): la API de WhatsApp Business lo registraría sola.
//
// Va DESPUÉS de crm-prueba.js (usa cpSeguimiento) y de videos-tecnica.js.
// =====================================================

const _tq = { tel: null, hoyYa: new Set(), sinTabla: false, filtro: 'todos', datos: null, atras: 0, orden: 'alfa', inicio: null, semCargadas: 0, buscar: '' };
// Buscar por nombre: filtra las filas de la tabla al escribir (sin recargar, sin perder el foco).
const tqNorm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
window.tqBuscar = (texto) => {
  _tq.buscar = String(texto || '');
  if (texto && _tq.completar) { const f = _tq.completar; _tq.completar = null; f(); }
  const q = tqNorm(_tq.buscar), filas = document.querySelectorAll('[data-tq-tabla] tr[data-tq-nombre]');
  let n = 0; filas.forEach(tr => { const si = !q || tr.dataset.tqNombre.includes(q); tr.style.display = si ? '' : 'none'; if (si) n++; });
  const aviso = document.querySelector('[data-tq-sin-coincidencia]'); if (aviso) aviso.hidden = !(q && filas.length && !n);
  const x = document.querySelector('[data-tq-buscar-borrar]'); if (x) x.hidden = !q;
};
_tq.orden = 'urgencia';
try { const o = localStorage.getItem('crm:tqOrden2'); if (o) _tq.orden = o; } catch (e) { /* sin almacenamiento */ }
// Semáforo: rojo (le debes respuesta, o frío: 15 días o más sin un toque
// tuyo), amarillo (8 a 14 días sin toque, o 4 días o más con toque en los
// últimos 7: mejor esperar), verde (bien), gris (en pausa).
const TQ_TONO = {
  debe: ['rojo', 'Le debes respuesta'],
  frio: ['rojo', 'Frío'],
  enfria: ['amarillo', 'Enfriándose'],
  mucho: ['amarillo', 'Mucho'],
  bien: ['verde', 'Bien'],
  pausa: ['gris', 'En pausa'],
};
const TQ_COLOR = { rojo: ['#D9483B', '#FBE3DE', '#B2402B'], amarillo: ['#F2C94C', '#FDF3D6', '#8A6410'], verde: ['#46965A', '#E4F1E7', '#2F7F45'], gris: ['#B9B6AF', '#EEF0F3', '#5A5A5F'] };
const TQ_ORDEN = { debe: 0, frio: 1, enfria: 2, mucho: 3, bien: 4, pausa: 5 };
const TQ_FRIO = 15, TQ_ENFRIA = 8;
// Lo que cuenta como «Seguimiento» (lo demás escrito desde el CRM es «Mensaje»).
const TQ_SEG_ORIGEN = new Set(['seguimiento', 'manual', 'esta-semana', null, undefined]);
const tqLunes = (f) => { const t = new Date(f + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); };
const tqEntre = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
const tqDia = (v) => String(v || '').slice(0, 10);

// ── Registrar (sin tabla: no falla, solo avisa en la vista) ───────────────
async function tqRegistrar(clienteId, tipo) {
  if (!clienteId || _tq.sinTabla) return false;
  const hoy = fmt.hoy();
  const clave = `${clienteId}:${tipo}:${hoy}`;
  if (tipo === 'le_escribi_wa' && _tq.hoyYa.has(clave)) return true;   // abrirlo dos veces el mismo día cuenta una
  try {
    const { error } = await sb.from('toques_cliente').insert({ cliente_id: clienteId, tipo, fecha: hoy, created_at: new Date().toISOString() });
    if (error) { if (/toques_cliente|relation|schema cache/i.test(error.message || '')) _tq.sinTabla = true; return false; }
    _tq.hoyYa.add(clave); _tq.datos = null;
    return true;
  } catch (e) { return false; }
}

// Abrir WhatsApp desde CUALQUIER parte del CRM (enlaces wa.me y window.open)
// queda como «Le escribí», buscando al cliente por su teléfono.
async function tqTelefonos() {
  if (_tq.tel) return _tq.tel;
  const m = new Map();
  try { (await db.clientes.list()).forEach(c => { const d = String(c.telefono || '').replace(/\D/g, ''); if (d.length >= 7) { m.set(d, c.id); m.set(d.slice(-10), c.id); } }); } catch (e) { /* sin clientes */ }
  _tq.tel = m;
  return m;
}
async function tqDesdeEnlace(url) {
  const r = String(url || '').match(/wa\.me\/(\d{7,})/);
  if (!r) return;
  const tel = await tqTelefonos();
  const id = tel.get(r[1]) || tel.get(r[1].slice(-10));
  if (id) tqRegistrar(id, 'le_escribi_wa');
}
(function () {
  const abrir = window.open;
  window.open = function (u, ...resto) { try { if (/wa\.me\//.test(String(u))) tqDesdeEnlace(u); } catch (e) { /* nada */ } return abrir.call(window, u, ...resto); };
  document.addEventListener('click', (ev) => { const a = ev.target && ev.target.closest && ev.target.closest('a[href*="wa.me/"]'); if (a) tqDesdeEnlace(a.href); }, true);
})();

// ── Datos de la semana ───────────────────────────────────────────────────
// Un TOQUE es un DÍA en que le escribiste o le enviaste algo (seguimiento,
// pedirle video, responder su nota, abrir su WhatsApp desde el CRM). Si el
// mismo día copias el seguimiento y abres su WhatsApp, cuenta 1, no 2.
const TQ_DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
// Lo leído de Supabase, una vez (2 min). Alcanza para 6 semanas de historial
// (y para saber si alguien estaba frío al cierre de una semana pasada).
async function tqCrudo(forzar = false) {
  // Las semanas que hacen falta: 6 (el historial de cada cliente) o, si estás
  // mirando una semana vieja, hasta esa y las 2 de antes (sus «Últimas 3»).
  const semanas = Math.max(6, (_tq.atras || 0) + 3);
  if (!forzar && _tq.crudo && _tq.datos && _tq.semCargadas >= semanas && Date.now() - (_tq.leido || 0) < 120000) return _tq.crudo;
  const hoy = fmt.hoy(), lunes = tqLunes(hoy), desde = evtSumarDias(lunes, -7 * semanas);
  _tq.semCargadas = semanas;
  const leer = async (q) => { try { const { data, error } = await q; return error ? null : (data || []); } catch (e) { return null; } };
  // Todo a la vez: antes cada lectura esperaba a la anterior.
  const bien = (n, f) => Promise.resolve().then(f).catch(e => { console.warn(n, e); return null; });
  const pClientes = db.clientes.list().then(l => l.filter(c => String(c.estado || 'activo').toLowerCase() === 'activo'));
  const pResto = Promise.all([
    bien('uso', () => (typeof engDatos === 'function' ? engDatos() : null)),
    bien('ausencias', () => (typeof ausCargar === 'function' ? ausCargar() : null)),
    bien('bandeja', () => (typeof bdjCargar === 'function' ? bdjCargar() : null)),
    pClientes.then(cs => bien('cápsulas', () => (typeof capCargar === 'function' ? capCargar(cs) : null))),
    bien('qué tocar', () => (typeof qtCargar === 'function' ? qtCargar(null, forzar) : null)),
  ]);
  pResto.catch(() => {});
  const [msj, vids, notas, ses, resp, com, toq, nhf, anot, mk] = await Promise.all([
    // Con «retirado_en» (lo que deshiciste en Mensajes enviados); sin esa columna todavía, como antes.
    (async () => (await leer(sb.from('seguimiento_mensajes').select('cliente_id, fecha, origen, created_at, retirado_en').gte('fecha', desde))) || leer(sb.from('seguimiento_mensajes').select('cliente_id, fecha, origen, created_at').gte('fecha', desde)))(),
    leer(sb.from('videos_tecnica').select('cliente_id, ejercicio_id, ejercicio_nombre, pedido_en, estado, revisado_en, created_at').gte('pedido_en', evtSumarDias(hoy, -160))),
    leer(sb.from('notas_entreno').select('id, cliente_id, fecha, created_at, leida_en').gte('fecha', desde)),
    leer(sb.from('sesiones').select('id, cliente_id, fecha, estado, notas_cliente').gte('fecha', desde)),
    (async () => (await leer(sb.from('respuestas_coach').select('cliente_id, created_at, retirado_en, contexto').gte('created_at', desde))) || leer(sb.from('respuestas_coach').select('cliente_id, created_at').gte('created_at', desde)))(),
    leer(sb.from('comentarios_coach').select('cliente_id, creado_en').gte('creado_en', desde)),
    leer(sb.from('toques_cliente').select('cliente_id, fecha, tipo, created_at').gte('fecha', desde)),
    leer(sb.from('toques_semana').select('cliente_id, lunes, motivo').gte('lunes', desde)),
    leer(sb.from('notas_cliente').select('cliente_id, fecha, texto, tipo').gte('fecha', desde)),
    // El toque que marcas en una celda (toques-marcas.js).
    leer(sb.from('toques_marcas').select('id, cliente_id, fecha, area, motivos, capsula_id, created_at').gte('fecha', desde)),
  ]);
  // Desde cuándo hay historial (una vez): el primer seguimiento o toque guardado.
  if (!_tq.inicio) {
    const primero = async (tabla) => { try { const { data } = await sb.from(tabla).select('fecha').order('fecha', { ascending: true }).limit(1); return data && data[0] ? tqDia(data[0].fecha) : null; } catch (e) { return null; } };
    const [a, b] = await Promise.all([primero('seguimiento_mensajes'), primero('toques_cliente')]);
    _tq.inicio = [a, b].filter(Boolean).sort()[0] || evtSumarDias(lunes, -42);
  }
  _tq.sinTabla = toq === null;
  _tq.sinTablaSemana = nhf === null;
  _tq.sinTablaMarcas = mk === null;
  // Lo que te escribió y subió (la Bandeja), las cápsulas y lo que le has dicho por tema.
  const [clientes, resto] = await Promise.all([pClientes, pResto]);
  const eng = resto[0]; _tq.bdj = resto[2];
  // Pendientes por pedir (pendientes-pedir.js): fotos, medidas, peso y videos.
  await bien('pendientes', () => (typeof ppCargar === 'function' ? ppCargar(clientes, vids) : null));
  // Videos que marcaste «Entregado y bien» (pendientes-pedir.js): cuenta como
  // toque, porque al recibirlo le diste la retro.
  const peds = (typeof _pp !== 'undefined' && _pp.crudo && _pp.crudo.pedidos) || [];
  const vEnt = peds.filter(p => p.tipo === 'video' && p.entregado_en && p.entregado_por === 'coach');
  // Fotos, peso o medidas pedidos («Pedir», «Ya lo pedí», «Recordar»): hubo
  // contacto ese día. No cuenta lo que marcaste entregado sin haberlo pedido.
  const yaPedi = peds.filter(p => p.tipo !== 'video' && p.pedido_en && !(p.entregado_en && p.entregado_en === p.pedido_en));
  const cps = (typeof _capt !== 'undefined' && _capt.pedidos) || [];
  const vivo = (l) => (l ? l.filter(x => !x.retirado_en) : l);
  _tq.crudo = { msj: vivo(msj), vids, notas, ses, resp: vivo(resp), com, toq, nhf, anot: (anot || []).filter(x => !cmEs(x)), eng, clientes, vEnt, yaPedi, cps, mk: mk || [] };
  _tq.leido = Date.now();
  return _tq.crudo;
}
// Cliente nuevo (primeras 4 semanas) que lleva 4 días o más sin entrar a su
// app: { dias, nunca }. Solo avisa si de verdad hay dato de su app: sin dato no
// se inventa nada.
const TQ_NUEVO_SIN = 4;
function tqNuevoSin(c, e, hoy) {
  const ini = String(c.fecha_inicio || '').slice(0, 10);
  if (!ini || !e) return null;
  const lleva = tqEntre(ini, hoy);
  if (lleva < TQ_NUEVO_SIN || lleva >= 28) return null;
  if (e.sinActividad == null) return e.conApp ? { dias: lleva, nunca: true } : null;
  const dias = Math.min(e.sinActividad, lleva);
  return dias >= TQ_NUEVO_SIN ? { dias, nunca: false } : null;
}
// La tabla tal como quedó al cierre del día `ref`: hoy, o el domingo de una
// semana pasada (solo cuenta lo que pasó hasta ese día).
function tqCalcular(R, ref) {
  const hoyReal = fmt.hoy(), hoy = ref, lunes = tqLunes(ref), hace7 = evtSumarDias(hoy, -6);
  const actual = lunes === tqLunes(hoyReal);
  const { eng, clientes } = R;
  const noHaceFalta = new Set((R.nhf || []).filter(x => x.lunes === lunes).map(x => String(x.cliente_id)));
  const hasta = (l, fn) => (l || []).filter(x => { const f = fn(x); return !!f && f <= hoy; });
  const msj = hasta(R.msj, x => x.fecha), notas = hasta(R.notas, x => x.fecha || tqDia(x.created_at)), ses = hasta(R.ses, x => x.fecha);
  const resp = hasta(R.resp, x => tqDia(x.created_at)), com = hasta(R.com, x => tqDia(x.creado_en)), toq = hasta(R.toq, x => x.fecha);
  const vEnt = hasta(R.vEnt, x => tqDia(x.entregado_en)), yaPedi = hasta(R.yaPedi, x => tqDia(x.pedido_en));
  const mk = hasta(R.mk, x => x.fecha);
  // Cápsulas: enviarla, recordarla y su respuesta (cada momento, hasta ese día).
  // La que leyó por su cuenta (no se la enviaste) no es toque tuyo, y su
  // respuesta desde la app es un mensaje suyo, no algo que hiciste tú.
  const cps = (R.cps || []).flatMap(x => [x.por_su_cuenta ? null : x.enviada_en, x.recordada_en, x.respondio_app ? null : x.respondio_en].filter(t => t && tqDia(t) <= hoy).map(t => ({ cliente_id: x.cliente_id, t })));
  const cpsApp = (R.cps || []).filter(x => x.respondio_app && x.respondio_en && tqDia(x.respondio_en) <= hoy);
  // «Tengo una duda» desde la cápsula: es un mensaje suyo (le debes respuesta).
  const cpsDuda = (R.cps || []).filter(x => x.duda && x.duda_en && tqDia(x.duda_en) <= hoy);
  // Los videos como estaban ese día: lo revisado después seguía pendiente.
  const vids = hasta(R.vids, x => x.pedido_en).map(x => (x.revisado_en && tqDia(x.revisado_en) > hoy ? { ...x, estado: 'pedido', revisado_en: null } : x));
  const de = (l, id) => (l || []).filter(x => String(x.cliente_id) === String(id));
  const semana = (f) => !!f && f >= lunes && f <= hoy;
  const diasSemana = TQ_DIAS.map((_, k) => evtSumarDias(lunes, k));
  let vistosBdj = new Set();
  try { vistosBdj = new Set(JSON.parse(localStorage.getItem('bdj:vistos:v1') || '[]')); } catch (e) { /* sin almacenamiento */ }
  const filas = clientes.map(c => {
    const m = de(msj, c.id), v = de(vids, c.id), n = de(notas, c.id), s = de(ses, c.id), r = de(resp, c.id), cm = de(com, c.id), t = de(toq, c.id);
    const seg = m.filter(x => x.origen !== 'videos' && x.origen !== 'nota');
    const notaM = m.filter(x => x.origen === 'nota');
    const wa = t.filter(x => x.tipo === 'le_escribi_wa');
    const meWa = t.filter(x => x.tipo === 'me_escribio');
    const notasSes = s.filter(x => String(x.notas_cliente || '').trim());
    // Lo tuyo (los toques) y lo suyo (te escribió), con su tipo, el día y el
    // momento exacto cuando lo hay (para saber quién escribió último).
    const mom = (f, ts) => (ts ? new Date(ts).toISOString() : `${f}T00:00:00.000Z`);
    const tuyos = [
      ...seg.map(x => [TQ_SEG_ORIGEN.has(x.origen) ? 'seguimiento' : 'mensaje', x.fecha, mom(x.fecha, x.created_at)]),
      ...v.map(x => ['video', x.pedido_en, mom(x.pedido_en, x.created_at)]),
      // Retro de video: lo revisaste (bien / a mejorar) o lo marcaste «Entregado y bien».
      ...v.filter(x => x.revisado_en).map(x => ['retro', tqDia(x.revisado_en), mom(tqDia(x.revisado_en))]),
      ...de(vEnt, c.id).map(x => ['retro', tqDia(x.entregado_en), mom(0, x.entregado_en)]),
      ...de(yaPedi, c.id).map(x => ['pedido', tqDia(x.pedido_en), mom(0, x.pedido_en)]),
      ...de(cps, c.id).map(x => ['capsula', tqDia(x.t), mom(0, x.t)]),
      ...r.map(x => ['respuesta', tqDia(x.created_at), mom(0, x.created_at)]),
      ...cm.map(x => ['respuesta', tqDia(x.creado_en), mom(0, x.creado_en)]),
      ...notaM.map(x => ['respuesta', x.fecha, mom(x.fecha, x.created_at)]),
      ...wa.map(x => ['whatsapp', x.fecha, mom(x.fecha, x.created_at)]),
      // Lo que marcaste en una celda (Entrenamiento, Alimentación…).
      ...de(mk, c.id).map(x => ['marca', x.fecha, mom(x.fecha, x.created_at)]),
      // Lo que marcaste en «Qué tocar» («Ya lo dije yo», «Usar texto»).
      ...(typeof qtDe === 'function' ? hasta(qtDe(c.id).marcas, x => x.fecha) : []).map(x => ['dicho', x.fecha, mom(x.fecha, x.created_at)]),
    ].filter(x => x[1]);
    // Lo que ya marcaste «Listo» en la Bandeja (la nota leída en la base, o
    // marcada en este navegador) ya no se te debe: no cuenta para «Le debes
    // respuesta» (sí sigue contando como que te escribió).
    const listo = (x, id) => !!(x.leida_en || vistosBdj.has(id));
    const suyos = [
      ...n.map(x => ['app', x.fecha || tqDia(x.created_at), mom(x.fecha, x.created_at), listo(x, `nota:${x.id}`)]),
      ...notasSes.map(x => ['app', x.fecha, mom(x.fecha), listo(x, `cierre:${x.id}`)]),
      ...meWa.map(x => ['whatsapp', x.fecha, mom(x.fecha, x.created_at), false]),
      ...de(cpsApp, c.id).map(x => ['app', tqDia(x.respondio_en), mom(0, x.respondio_en), listo(x, `cap:${x.id}`)]),
      ...de(cpsDuda, c.id).map(x => ['app', tqDia(x.duda_en), mom(0, x.duda_en), false]),
    ].filter(x => x[1]);
    const suyosPend = suyos.filter(x => !x[3]);
    const ultDe = (l, i) => l.map(x => x[i]).sort().pop() || null;
    const ultTuyo = ultDe(tuyos, 1), ultSuyo = ultDe(suyos, 1), ultTuyoT = ultDe(tuyos, 2), ultSuyoT = ultDe(suyos, 2);
    const suyoUlt = suyos.slice().sort((a, b) => String(a[2]).localeCompare(String(b[2]))).pop() || null;
    // Por canal: lo de la app (la Bandeja) y lo de WhatsApp (lo que registras tú).
    const canal = (k) => { const l = suyos.filter(x => x[0] === k); const f = ultDe(l, 1); const tp = ultDe(suyosPend.filter(x => x[0] === k), 2); return f ? { f, sinResponder: !!tp && (!ultTuyoT || tp > ultTuyoT) } : null; };
    const escApp = canal('app'), escWa = canal('whatsapp');
    // La semana, día por día: en qué días lo tocaste y en cuáles te escribió.
    const diasTuyos = new Set(tuyos.filter(x => semana(x[1])).map(x => x[1]));
    const diasSuyos = new Set(suyos.filter(x => semana(x[1])).map(x => x[1]));
    // Los tipos de toque de la semana y cuántas veces cada uno (lo repetido
    // en el mismo momento cuenta una vez).
    const tipos = Object.keys(TQ_TIPO).map(k => [k, new Set(tuyos.filter(x => x[0] === k && semana(x[1])).map(x => x[2])).size]).filter(x => x[1]);
    const segSemana = seg.filter(x => semana(x.fecha)).map(x => x.fecha).sort();
    // Videos: el último de cada ejercicio manda (pedido = por llegar,
    // recibido = por revisar, que es tarea tuya).
    const ultV = {};
    v.forEach(x => { const k = x.ejercicio_id || `n:${String(x.ejercicio_nombre || '').toLowerCase()}`; const u = ultV[k]; if (!u || String(x.pedido_en) > String(u.pedido_en) || (x.pedido_en === u.pedido_en && String(x.created_at) > String(u.created_at))) ultV[k] = x; });
    const vig = Object.values(ultV);
    const videos = { pedidosSemana: v.filter(x => semana(x.pedido_en)).length, revisadosSemana: v.filter(x => x.revisado_en && semana(tqDia(x.revisado_en))).length, porLlegar: vig.filter(x => x.estado === 'pedido').length, porRevisar: vig.filter(x => x.estado === 'recibido').length };
    const dias7 = new Set(tuyos.filter(x => x[1] >= hace7 && x[1] <= hoy).map(x => x[1])).size;
    const sinToque = ultTuyo ? tqEntre(ultTuyo, hoy) : null;
    const pausa = typeof ausHoy === 'function' ? ausHoy(c.id, hoy) : null;
    const e = eng ? eng.filas.find(f => f.c.id === c.id) : null;
    const ultPendT = ultDe(suyosPend, 2);
    const debe = !!(ultPendT && (!ultTuyoT || ultPendT > ultTuyoT));
    let estado;
    if (pausa) estado = 'pausa';
    else if (debe) estado = 'debe';
    else if (sinToque === null || sinToque >= TQ_FRIO) estado = 'frio';
    else if (sinToque >= TQ_ENFRIA) estado = 'enfria';
    else if (dias7 >= 4) estado = 'mucho';
    else estado = 'bien';
    // Cuatro grupos, uno por cliente: Responder (te escribió y no le has
    // contestado), Te toca (pasó su tiempo sin un toque tuyo: las primeras 4
    // semanas cada 3 días, después cada 7), Al día y Pausa.
    const cada = c.fecha_inicio && tqEntre(String(c.fecha_inicio).slice(0, 10), hoy) < 28 ? 3 : 7;
    const grupo = pausa ? 'pausa' : debe ? 'responder' : (sinToque === null || sinToque >= cada) ? 'toca' : 'aldia';
    const prox = ultTuyo ? evtSumarDias(ultTuyo, cada) : hoy;
    return {
      c, estado, grupo, cada, prox, dias7, debe, ultTuyo, ultSuyo, sinToque, tipos, videos,
      semana: diasSemana.map(d => ({ d, tuyo: diasTuyos.has(d), suyo: diasSuyos.has(d), futuro: d > hoyReal, hoy: d === hoyReal })),
      diasToque: diasTuyos.size, contacto: diasTuyos.size + diasSuyos.size > 0,
      seguimiento: segSemana[0] || null, suyoPor: suyoUlt ? suyoUlt[0] : null,
      escApp, escWa,
      noHaceFalta: noHaceFalta.has(String(c.id)),
      entrenos: s.filter(x => x.estado === 'completada' && semana(x.fecha)).length,
      app: e && actual ? e.sinActividad : undefined,
      nuevoSin: actual && !pausa ? tqNuevoSin(c, e, hoy) : null,
    };
  });
  // Siempre en orden alfabético (para ver por estado están los filtros de arriba).
  filas.sort((a, b) => String(a.c.nombre).localeCompare(String(b.c.nombre), 'es', { sensitivity: 'base' }));
  return { hoy, lunes, filas, actual };
}
async function tqDatos(forzar = false) {
  if (!forzar && _tq.datos && Date.now() - (_tq.leido || 0) < 120000) return _tq.datos;
  _tq.datos = tqCalcular(await tqCrudo(true), fmt.hoy());
  return _tq.datos;
}
window.tqFiltro = (k) => { _tq.filtro = k; rerenderView(); };
// El contacto se gestiona aquí. En las demás pantallas (Equipo, Seguimiento)
// queda solo «Último toque: hace N días», que trae esto mismo y lleva a Toques.
window.tqUltimo = async (id) => {
  try { const D = await tqDatos(); const f = D.filas.find(x => String(x.c.id) === String(id)); return f ? f.ultTuyo : undefined; } catch (e) { return undefined; }
};
window.tqUltimoHTML = (fecha, { prefijo = 'Último toque: ' } = {}) => `<a class="tq-ult-link" data-tq-ultimo-link href="#" onclick="event.preventDefault();event.stopPropagation();navigate('toques')" title="Ver en Toques">${prefijo}${tqCuando(fecha, fmt.hoy())}</a>`;

// ── Acciones de cada fila ────────────────────────────────────────────────
window.tqWhatsApp = async (id) => {
  const c = (_tq.datos && _tq.datos.filas.find(f => f.c.id === id) || {}).c || await db.clientes.get(id);
  const tel = String((c && c.telefono) || '').replace(/\D/g, '');
  if (!tel) return toast('No tiene teléfono guardado');
  window.open(`https://wa.me/${tel}`, '_blank', 'noopener');   // queda como «Le escribí» (arriba)
  setTimeout(() => { _tq.datos = null; if (_currentView === 'toques') rerenderView(); }, 700);
};
// «Responder»: si te escribió en la app, a la Bandeja (le llega en su app);
// si te escribió por WhatsApp, a su WhatsApp.
window.tqResponder = (id) => {
  const f = _tq.datos && _tq.datos.filas.find(x => x.c.id === id);
  if (f && f.suyoPor === 'app' && routes.bandeja) return navigate('bandeja');
  return tqWhatsApp(id);
};
// «Marcar hecho»: el seguimiento de esta semana, hecho a mano (le escribiste
// directo o lo viste en persona). Es la misma marca de su Seguimiento.
// «No hace falta»: ya lo tocaste y no está frío, esta semana no le hace falta
// el seguimiento. No cuenta en «sin seguimiento»; la semana siguiente vuelve.
window.tqNoHaceFalta = async (id, si = true) => {
  const lunes = tqLunes(fmt.hoy());
  try {
    const { error } = si
      ? await sb.from('toques_semana').insert({ cliente_id: id, lunes, motivo: 'no_hace_falta' })
      : await sb.from('toques_semana').delete().eq('cliente_id', id).eq('lunes', lunes);
    if (error && !/duplicate|unique/i.test(error.message || '')) throw error;
  } catch (e) {
    toast(/toques_semana|relation|schema cache/i.test((e && e.message) || '') ? 'Falta correr migraciones/toques-semana.sql en Supabase' : 'No pude guardarlo');
    return;
  }
  toast(si ? 'Listo: esta semana no; la próxima sí' : 'Vuelve a «Falta»');
  _tq.datos = null;
  if (_currentView === 'toques') rerenderView();
};
window.tqSegHecho = async (id) => {
  if (typeof segMarcar !== 'function') return;
  await segMarcar(id, true);
  _tq.datos = null;
  if (_currentView === 'toques') rerenderView();
};
// La casilla «Te escribió por WhatsApp»: registrarlo con un toque.
window.tqWaCelda = (id) => {
  const f = _tq.datos && _tq.datos.filas.find(x => x.c.id === id);
  const nom = f ? escapeHtml(String(f.c.nombre).split(' ')[0]) : 'tu cliente';
  openModal(modalShell(`Te escribió por WhatsApp · ${nom}`, `
    <p class="text-sm text-slate-600">Queda como que hoy te escribió por WhatsApp: cuenta en Toques y, si no le has respondido, sale en rojo hasta que le escribas.</p>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
     <button class="btn btn-primary" data-tq-wa-ok onclick="closeModal();tqMeEscribio('${id}')">Registrar</button>`));
};
window.tqMeEscribio = async (id) => {
  if (await tqRegistrar(id, 'me_escribio')) { toast('Listo: te escribió hoy'); rerenderView(); }
  else toast(_tq.sinTabla ? 'Falta correr migraciones/toques-cliente.sql en Supabase' : 'No pude guardarlo');
};
window.tqPedirVideo = async (id) => {
  if (typeof vtPedir !== 'function' || typeof vtDb === 'undefined') return cpSeguimiento(id);
  _vt.clienteId = id; _vt.caja = null;
  _vt.filas = (await vtDb.lista(id)) || [];
  vtPedir();
};

// ── La vista: una fila por cliente ───────────────────────────────────────
function tqCuando(f, hoy) { if (!f) return 'nunca'; const d = tqEntre(f, hoy); return d === 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; }
const TQ_FILTROS = [['todos', 'Todos'], ['rojo', 'Rojo'], ['amarillo', 'Amarillo'], ['verde', 'Verde'], ['gris', 'En pausa']];
// Lo que falta en la semana (también son filtros).
const TQ_FALTA = {
  // Clientes nuevos que llevan 4 días o más sin entrar a su app.
  nuevos: (f) => !!f.nuevoSin,
  sinSeg: (f) => f.estado !== 'pausa' && !f.seguimiento && !f.noHaceFalta,
  sinContacto: (f) => f.estado !== 'pausa' && !f.contacto,
  revisar: (f) => f.videos.porRevisar > 0,
  pendientes: (f) => f.estado !== 'pausa' && typeof ppDe === 'function' && ppDe(f.c.id).some(x => x.estado === 'toca' || x.estado === 'recordar' || x.estado === 'pedido'),
  // Filtros rápidos: a quién le toca pedir (o recordar) video, y a quién le falta el seguimiento.
  pedirVideo: (f) => f.estado !== 'pausa' && typeof ppDe === 'function' && ppDe(f.c.id).some(x => x.tipo === 'video' && (x.estado === 'toca' || x.estado === 'recordar')),
};
const TQ_TIPO = { seguimiento: 'Seguimiento', mensaje: 'Mensaje', respuesta: 'Respuesta', whatsapp: 'WhatsApp', video: 'Pedir video', retro: 'Retro de video', pedido: 'Pedir fotos o medidas', capsula: 'Cápsula', dicho: 'Qué tocar', marca: 'Marcado en la celda' };

// Semana corta: «3–9 nov» o «27 oct–2 nov».
const TQ_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function tqRango(lunes) {
  const a = new Date(lunes + 'T12:00:00Z'), b = new Date(evtSumarDias(lunes, 6) + 'T12:00:00Z');
  return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}–${b.getUTCDate()} ${TQ_MES[b.getUTCMonth()]}` : `${a.getUTCDate()} ${TQ_MES[a.getUTCMonth()]}–${b.getUTCDate()} ${TQ_MES[b.getUTCMonth()]}`;
}
const tqEt = (cl, t) => `<span class="tq-et ${cl}">${t}</span>`;
// «Ya lo toqué»: le escribiste por fuera del CRM (tu WhatsApp, en persona).
window.tqYaToque = async (id) => {
  if (await tqRegistrar(id, 'le_escribi_wa')) { toast('Listo: toque de hoy'); rerenderView(); }
  else toast(_tq.sinTabla ? 'Falta correr migraciones/toques-cliente.sql en Supabase' : 'Ya estaba marcado hoy');
};
window.tqSemana = (k) => { _tq.atras = Math.max(0, Math.min(tqMaxAtras(), Number(k) || 0)); rerenderView(); };
window.tqOrden = (o) => { _tq.orden = o; try { localStorage.setItem('crm:tqOrden2', o); } catch (e) { /* nada */ } rerenderView(); };
// Hasta cuántas semanas atrás hay historial (como mucho 2 años).
function tqMaxAtras() {
  const ini = _tq.inicio || evtSumarDias(tqLunes(fmt.hoy()), -42);
  return Math.max(1, Math.min(104, Math.round(tqEntre(tqLunes(ini), tqLunes(fmt.hoy())) / 7)));
}
// Los estados del toque (filtros) y las formas de ordenar.
const TQ_ESTADOS = [['debe', 'Le debes respuesta'], ['frio', 'Frío'], ['enfria', 'Enfriándose'], ['mucho', 'Mucho esta semana'], ['bien', 'Bien'], ['pausa', 'En pausa']];
const TQ_GRUPOS = [['responder', 'Responder', '#D9483B', '#FBE3DE', '#B2402B'], ['toca', 'Te toca', '#EE8434', '#FDEBDD', '#B25E1E'], ['aldia', 'Al día', '#46965A', '#E4F1E7', '#2F7F45'], ['pausa', 'Pausa', '#B9B6AF', '#EEF0F3', '#5A5A5F']];
const TQ_GRUPO_ORDEN = { responder: 0, toca: 1, aldia: 2, pausa: 3 };
const TQ_ORDENES = [['urgencia', 'Urgencia'], ['alfa', 'Alfabético'], ['ciclo', 'Ciclo por vencer'], ['app', 'Más días sin abrir la app'], ['frio', 'Más días sin toque'], ['mas', 'Más toques en la semana'], ['menos', 'Menos toques en la semana']];
function tqOrdenar(lista, orden = _tq.orden) {
  const alfa = (a, b) => String(a.c.nombre).localeCompare(String(b.c.nombre), 'es', { sensitivity: 'base' });
  const NUNCA = 99999;
  const val = {
    ciclo: (f) => { const d = typeof ppFaltanCiclo === 'function' ? ppFaltanCiclo(f.c) : null; return d == null ? NUNCA : d; },
    app: (f) => (f.app === undefined ? -1 : f.app === null ? NUNCA : f.app),
    frio: (f) => (f.sinToque == null ? NUNCA : f.sinToque),
    mas: (f) => f.diasToque || 0,
    menos: (f) => f.diasToque || 0,
  }[orden];
  // Urgencia: primero a quién responder, luego a quién le toca (el que lleva
  // más días sin toque primero), luego los al día y al final los de pausa.
  const og = (f) => (f.nuevoSin && f.grupo === 'aldia' ? TQ_GRUPO_ORDEN.toca + 0.5 : TQ_GRUPO_ORDEN[f.grupo]);
  if (orden === 'urgencia' || !orden) return lista.slice().sort((a, b) => (og(a) - og(b))
    || ((b.sinToque == null ? NUNCA : b.sinToque) - (a.sinToque == null ? NUNCA : a.sinToque)) || alfa(a, b));
  if (!val) return lista.slice().sort(alfa);
  const sube = orden === 'ciclo' || orden === 'menos';
  return lista.slice().sort((a, b) => (sube ? val(a) - val(b) : val(b) - val(a)) || alfa(a, b));
}

// El historial de un cliente: 6 semanas, día por día.
const TQ_DSEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
window.tqHistorial = async (id) => {
  const R = _tq.crudo || await tqCrudo(true);
  const c = (R.clientes || []).find(x => String(x.id) === String(id));
  if (!c) return;
  const de = (l) => (l || []).filter(x => String(x.cliente_id) === String(id));
  const ev = [];   // [fecha, texto, tuyo]
  const corto = (t, n = 90) => { t = String(t || '').trim().replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  de(R.msj).forEach(x => {
    if (x.origen === 'videos') return;
    ev.push([x.fecha, x.origen === 'nota' ? 'Atendiste su mensaje en la Bandeja' : x.origen === 'manual' ? 'Seguimiento semanal marcado hecho' : 'Seguimiento semanal enviado', true]);
  });
  const vs = de(R.vids), pedidos = {};
  vs.forEach(x => { (pedidos[x.pedido_en] = pedidos[x.pedido_en] || []).push(x.ejercicio_nombre || 'ejercicio'); });
  Object.entries(pedidos).forEach(([f, l]) => ev.push([f, `Pediste video${l.length === 1 ? '' : 's'}: ${l.join(', ')}`, true]));
  const EST = { bien: 'bien', mejorar: 'a mejorar', mal: 'nada bien' };
  vs.filter(x => x.revisado_en && EST[x.estado]).forEach(x => ev.push([tqDia(x.revisado_en), `Revisaste su video de ${x.ejercicio_nombre || 'ejercicio'} y le diste retro: ${EST[x.estado]}`, true]));
  de(R.vEnt).forEach(x => { const k = String(x.detalle || '').replace(/^ej:/, ''); const n = (vs.find(v => (v.ejercicio_id && String(v.ejercicio_id) === k) || String(v.ejercicio_nombre || '').toLowerCase() === k.replace(/^n:/, '')) || {}).ejercicio_nombre; ev.push([tqDia(x.entregado_en), `Entregó video${n ? ` de ${escapeHtml(n)}` : ''} y le diste retro`, true]); });
  de(R.resp).forEach(x => ev.push([tqDia(x.created_at), x.contexto === 'Mensaje' ? 'Le escribiste en la app' : x.contexto === 'Nota de la semana' ? 'Le dejaste su nota de la semana' : 'Le respondiste en la app', true]));
  de(R.com).forEach(x => ev.push([tqDia(x.creado_en), 'Le comentaste en la app', true]));
  de(R.toq).forEach(x => ev.push([x.fecha, x.tipo === 'me_escribio' ? 'Te escribió por WhatsApp' : 'Abriste su WhatsApp', x.tipo !== 'me_escribio']));
  de(R.notas).forEach(x => ev.push([x.fecha || tqDia(x.created_at), 'Te escribió en la app', false]));
  const AN_NOM = { viaje: 'viaje', salud: 'salud', pendiente: 'pendiente', fijo: 'dato fijo', conversacion: 'conversación' };
  // Lo anotado sale, pero no suma «día con toque» (igual que en la tabla).
  de(R.anot).forEach(x => ev.push([x.fecha, `Anotaste (${AN_NOM[x.tipo] || 'nota'}): «${escapeHtml(corto(x.texto))}»`, null]));
  const PED_NOM = { fotos: 'fotos', peso: 'su peso', medidas: 'medidas' };
  de(R.yaPedi).forEach(x => ev.push([tqDia(x.pedido_en), `${x.detalle === 'recordatorio' ? 'Le recordaste' : 'Le pediste'} ${PED_NOM[x.tipo] || x.tipo}`, true]));
  de(R.cps).forEach(x => {
    const t = escapeHtml(x.capsula_titulo || x.capsula_id);
    if (!x.por_su_cuenta) ev.push([tqDia(x.enviada_en), `Le enviaste la cápsula «${t}»`, true]);
    if (x.recordada_en) ev.push([tqDia(x.recordada_en), `Le recordaste la cápsula «${t}»`, true]);
    if (x.respondio_en) ev.push([tqDia(x.respondio_en), `${x.respondio_app ? `Leyó «${t}»${x.por_su_cuenta ? ' por su cuenta' : ''} y te respondió en su app` : `Te respondió sobre «${t}»`}${x.respuesta ? `: «${escapeHtml(corto(x.respuesta))}»` : ''}`, !x.respondio_app]);
  });
  de(R.ses).filter(x => String(x.notas_cliente || '').trim()).forEach(x => ev.push([x.fecha, `Te dejó una nota al terminar: «${escapeHtml(corto(x.notas_cliente))}»`, false]));
  const QT_V = { felicita: 'Lo felicitaste', pide: 'Le pediste', corrige: 'Le corregiste' };
  if (typeof qtDe === 'function') qtDe(id).marcas.forEach(x => ev.push([String(x.fecha).slice(0, 10), `${QT_V[x.accion] || 'Le dijiste'} (${x.modo === 'texto' ? 'con el texto sugerido' : 'con tus palabras'}): «${escapeHtml(corto(x.texto))}»`, true]));
  const hoy = fmt.hoy(), lunes = tqLunes(hoy);
  const visto = new Set();
  const semanas = [0, 1, 2, 3, 4, 5].map(k => {
    const l = evtSumarDias(lunes, -7 * k), d = evtSumarDias(l, 6);
    const lista = ev.filter(x => x[0] && x[0] >= l && x[0] <= d && x[0] <= hoy).sort((a, b) => a[0].localeCompare(b[0]))
      .filter(x => { const kk = x[0] + x[1]; if (visto.has(kk)) return false; visto.add(kk); return true; });
    const dias = new Set(lista.filter(x => x[2]).map(x => x[0])).size;
    const entrenos = de(R.ses).filter(x => x.estado === 'completada' && x.fecha >= l && x.fecha <= d).length;
    const nhf = (R.nhf || []).some(x => String(x.cliente_id) === String(id) && x.lunes === l);
    const pausa = typeof ausHoy === 'function' ? ausHoy(id, k ? d : hoy) : null;
    const etq = pausa ? tqEt('gr', 'En pausa') : nhf ? tqEt('am', 'Esta semana no') : (!dias && k ? tqEt('ro', 'Sin toque') : '');
    return `<div class="tq-hi-sem${k ? '' : ' act'}" data-tq-hist-sem="${l}">
      <div class="tq-hi-h">${k ? '' : 'Esta semana · '}${tqRango(l)} · ${dias} día${dias === 1 ? '' : 's'} con toque${entrenos ? ` · ${entrenos} entreno${entrenos === 1 ? '' : 's'}` : ''} ${etq}</div>
      ${lista.length ? lista.map(x => { const t = new Date(x[0] + 'T12:00:00Z'); return `<div class="tq-hi-ev${x[2] === null ? ' neutro' : x[2] ? '' : ' suyo'}"><span>${TQ_DSEM[t.getUTCDay()]} ${t.getUTCDate()}</span>${x[1]}</div>`; }).join('') : '<div class="tq-hi-ev"><span></span><i>Nada registrado</i></div>'}
    </div>`;
  }).join('');
  const temas = typeof qtTablaHTML === 'function' && typeof qtDe === 'function' ? `<div data-tq-hist-temas style="border:1px solid #EFEDE7;border-radius:12px;padding:10px 12px;margin-bottom:14px"><div style="font-size:13px;font-weight:800;color:#1F1F1F">Lo que le has dicho, por tema</div>${qtTablaHTML(qtResumen(qtEventos(qtDe(id)), hoy), { titulo: false })}</div>` : '';
  openModal(modalShell(`Historial · ${escapeHtml(c.nombre)}`, `<div data-tq-historial><p class="text-sm text-slate-500" style="margin:0 0 12px">Seis semanas, de la más reciente a la más antigua. En negro lo que hiciste tú; en azul lo que hizo o te escribió; en gris lo que anotaste (no suma toque).</p>${temas}${semanas}</div>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cerrar</button>`));
};

// ── Lo que te escribió y lo que subió (de la Bandeja), por cliente y semana ──
function tqBandeja(cid, desde, hasta) {
  const B = _tq.bdj;
  if (!B) return { msj: [], sub: [] };
  const todo = [...(B.atencion || []), ...(B.notasListas || [])]
    .filter(x => String(x.cliente_id) === String(cid) && x.fecha && x.fecha >= desde && x.fecha <= hasta);
  const visto = new Set();
  const uno = (l) => l.filter(x => (visto.has(x.id) ? false : visto.add(x.id))).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  return {
    msj: uno(todo.filter(x => /^(nota|cierre|cap):/.test(x.id))),
    sub: uno(todo.filter(x => /^(medida|registro|fotos):/.test(x.id))),
  };
}
const tqCorto = (t, n = 70) => { t = String(t || '').trim().replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const tqDiaCorto = (f) => { const t = new Date(f + 'T12:00:00Z'); return `${TQ_DSEM[t.getUTCDay()]} ${t.getUTCDate()}`; };
// Lo que subió, en corto: «Peso y grasa · 82,4 kg · 19,1 % grasa», «3 fotos de progreso».
const tqSubido = (x) => {
  const det = String(x.detalle || '').split(' — ')[0].replace(/\s*\([^)]*\)/g, '');
  const tit = /^fotos:/.test(x.id) ? String(x.titulo).replace(/^Subió /, '').replace(/^una /, '1 ').replace(/^(\w)/, (m) => m.toUpperCase()) : String(x.titulo).replace(/^Registró su medida$/, 'Peso y composición');
  return `${escapeHtml(tit)}${det && !/^fotos:/.test(x.id) ? ` · ${escapeHtml(tqCorto(det, 40))}` : ''}`;
};
// Toda la semana de mensajes de un cliente, completos, con ir a la Bandeja.
window.tqMensajes = (cid) => {
  const D = _tq.vista || {};
  const c = ((_tq.crudo && _tq.crudo.clientes) || []).find(x => String(x.id) === String(cid));
  const { msj } = tqBandeja(cid, evtSumarDias(D.lunes || fmt.hoy(), -21), D.hasta || fmt.hoy());
  openModal(modalShell(`Te escribió · ${escapeHtml((c && c.nombre) || '')}`, `<div data-tq-mensajes="${cid}">
      ${msj.length ? msj.map(x => `<div style="border-bottom:1px solid #EFEDE7;padding:10px 0">
        <div class="tq-sub" style="margin:0 0 3px">${tqDiaCorto(x.fecha)} · ${escapeHtml(x.titulo || 'Te escribió')}${x.listo_en ? ' · ya atendido' : ''}</div>
        <div style="font-size:14px;color:#1F1F1F;line-height:1.45">«${escapeHtml(x.detalle || '')}»</div></div>`).join('')
        : '<p class="text-sm text-slate-500">No te escribió en la app en las últimas semanas.</p>'}
    </div>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cerrar</button><button class="btn btn-primary" onclick="closeModal();navigate('bandeja')">Responder en la Bandeja</button>`));
};

routes.toques = async () => {
  cargando('Juntando los toques de la semana…');
  let D;
  try {
    // Lo leído hace menos de 2 minutos sirve: un filtro o el orden no vuelven a
    // leer nada (antes, cada clic leía todo otra vez). Si es más viejo, se
    // muestra ya y se actualiza por detrás. Lo que guardas sí se relee
    // enseguida (deja _tq.datos en null).
    const viejo = _tq.crudo && _tq.datos && _tq.semCargadas >= Math.max(6, (_tq.atras || 0) + 3) && Date.now() - (_tq.leido || 0) >= 120000;
    if (viejo && !_tq.refrescando) {
      _tq.refrescando = true;
      setTimeout(() => tqCrudo(true).then(() => { if (_currentView === 'toques' && !document.querySelector('#view input:focus, #view textarea:focus')) rerenderView(); }).catch(() => {}).finally(() => { _tq.refrescando = false; }), 50);
    }
    const R = viejo ? _tq.crudo : await tqCrudo(), hoyR = fmt.hoy(), lunesR = tqLunes(hoyR);
    _tq.datos = tqCalcular(R, hoyR);
    // La semana elegida (una pasada, como quedó al cerrar).
    const at = Math.min(_tq.atras, tqMaxAtras());
    D = at ? tqCalcular(R, evtSumarDias(lunesR, -7 * at + 6)) : _tq.datos;
  } catch (e) { D = { filas: [], hoy: fmt.hoy(), lunes: tqLunes(fmt.hoy()), actual: true }; console.warn('toques', e); }
  finCargando();
  _tq.vista = { lunes: D.lunes, hasta: evtSumarDias(D.lunes, 6) };
  // La semana de cada cliente (entrenos y comida) llega después, de una vez.
  if (typeof _tp !== 'undefined') { _tp.lunes = D.lunes; D.filas.forEach(f => _tp.clientes.set(String(f.c.id), f.c)); }
  if (typeof _tm !== 'undefined') _tm.D = D;
  const deSemana = (D.actual ? 'esta semana' : 'esa semana');
  const color = (f) => TQ_TONO[f.estado][0];
  const filtro = _tq.filtro || 'todos';
  const lista = tqOrdenar(TQ_FALTA[filtro] ? D.filas.filter(TQ_FALTA[filtro]) : filtro.startsWith('g:') ? D.filas.filter(f => f.grupo === filtro.slice(2)) : filtro.startsWith('est:') ? D.filas.filter(f => f.estado === filtro.slice(4)) : filtro === 'todos' ? D.filas : D.filas.filter(f => color(f) === filtro));
  const activos = D.filas.filter(f => f.estado !== 'pausa');
  const conSeg = activos.filter(f => f.seguimiento).length;
  const estadoCel = (f) => {
    const t = f.grupo === 'toca' ? `Te toca, ${f.sinToque === null ? 'nunca lo has tocado' : f.sinToque === 1 ? 'hace 1 día' : `hace ${f.sinToque} días`}` : f.grupo === 'pausa' ? 'En pausa' : (TQ_GRUPOS.find(x => x[0] === f.grupo) || TQ_GRUPOS[2])[1];
    return hjTag(t, { responder: 'r', toca: 'n', aldia: 'v', pausa: 'g' }[f.grupo] || 'g', 'data-tq-semaforo');
  };
  // La semana en 7 días: lleno = lo tocaste ese día; anillo = te escribió.
  const tira = (f) => `<div class="tq-tira" data-tq-tira>${f.semana.map((x, k) => `<span class="tq-dia${x.tuyo ? ' t' : ''}${x.suyo ? ' s' : ''}${x.futuro ? ' f' : ''}${x.hoy ? ' h' : ''}" title="${fmt.fechaCorta(x.d)}${x.tuyo ? ' · lo tocaste' : ''}${x.suyo ? ' · te escribió' : ''}">${TQ_DIAS[k]}</span>`).join('')}</div>`;
  const dia = (f) => TQ_DIAS[(new Date(f + 'T12:00:00Z').getUTCDay() + 6) % 7];
  const celdaSeg = (f) => f.estado === 'pausa' ? '<span class="tq-cero">—</span>'
    : f.seguimiento ? `<span class="tq-ok">Hecho</span><div class="tq-sub">${['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'][TQ_DIAS.indexOf(dia(f.seguimiento))]}</div>`
    : f.noHaceFalta ? `<span class="tq-nhf">Esta semana no</span>${D.actual ? `<div class="tq-sub">la próxima sí · <a href="#" class="tq-ult-link" data-tq-nhf-deshacer onclick="event.preventDefault();tqNoHaceFalta('${f.c.id}', false)">deshacer</a></div>` : ''}`
    : !D.actual ? `<span class="tq-rojo">No se hizo</span>`
    : `<span class="tq-falta">Falta</span><div class="tq-seg-btns"><button type="button" class="tq-hecho" data-tq-seg-hecho onclick="tqSegHecho('${f.c.id}')">Marcar hecho</button><button type="button" class="tq-hecho tq-hecho-s" data-tq-nhf onclick="tqNoHaceFalta('${f.c.id}', true)" title="Ya lo tocaste y no está frío: esta semana no le hace falta seguimiento. La próxima vuelve.">Esta semana no</button></div>`;
  const celdaVid = (f) => {
    const l = [f.videos.porRevisar ? `<b>${f.videos.porRevisar} por revisar</b>` : '', f.videos.porLlegar ? `${f.videos.porLlegar} por llegar` : '', f.videos.pedidosSemana ? `<span class="tq-sub">${f.videos.pedidosSemana} pedido${f.videos.pedidosSemana === 1 ? '' : 's'} ${deSemana}</span>` : ''].filter(Boolean);
    return l.length ? l.join('<br>') : 'Sin videos pendientes.';
  };
  const celdaCanal = (x, wa) => !x ? '<span class="tq-cero">—</span>'
    : x.sinResponder ? `<b class="tq-h tq-rojo">${tqCuando(x.f, D.hoy).replace(/^./, m => m.toUpperCase())}</b><span class="tq-hs">sin responder</span>`
    : `<b class="tq-h">${tqCuando(x.f, D.hoy).replace(/^./, m => m.toUpperCase())}</b><span class="tq-hs">respondido</span>`;
  const appTxt = (f) => f.app === undefined ? '' : `<div class="tq-d"><span>Abrió su app</span><b>${f.app === null ? 'nunca' : f.app === 0 ? 'hoy' : f.app === 1 ? 'ayer' : `hace ${f.app} d`}</b></div>`;
  const tmBarra = (f, area) => (typeof tmBarraHTML === 'function' ? tmBarraHTML(f, area, D) : '');
  const uno = (f) => escapeHtml(String(f.c.nombre).split(' ')[0]);
  // Los primeros salen ya; el resto se dibuja enseguida, de a pocos, para que
  // el clic responda al instante aunque sean 40 clientes.
  const TANDA = 8;
  // La tabla completa: un cliente por fila y TODO a la vista, columna por
  // columna. En cada celda, primero el dato que manda (en negro) y debajo lo
  // que lo explica; las acciones, al final.
  const fila = (f) => {
    const id = f.c.id, { msj, sub } = tqBandeja(id, D.lunes, evtSumarDias(D.lunes, 6)), pausa = f.grupo === 'pausa';
    const marca = (a) => (D.actual && f.estado !== 'pausa' ? tmBarra(f, a) : '');
    return `<tr${_tqAb.has(String(id)) ? ' class="ab"' : ''} data-tq-cliente="${id}" data-tq-det="${id}" data-tq-det-grupo="${f.grupo}" data-tq-estado="${f.estado}" data-tq-grupo="${f.grupo}" data-tq-color="${color(f)}" data-tq-nombre="${escapeHtml(tqNorm(f.c.nombre))}">
      <td class="tq-c1" ${tqfVi(id, 'cliente')}><button type="button" class="tq-nom tq-i" data-tq-ver-hist onclick="tqHistorial('${id}')" title="Ver su historial de 6 semanas">${typeof entAvatar === 'function' ? entAvatar(f.c.nombre) : ''}<b>${escapeHtml(f.c.nombre)}</b></button><button type="button" class="tq-ab" data-tq-ab aria-expanded="${_tqAb.has(String(id))}" aria-label="Ver todo de ${escapeHtml(f.c.nombre)}" onclick="tqAbrirFila('${id}')"></button>
        <div data-tq="estado">${estadoCel(f)}${f.grupo === 'aldia' && f.dias7 >= 4 ? `<p class="tq-2">${f.dias7} toques en 7 días: puedes esperar</p>` : ''}</div>
        ${f.nuevoSin ? `<p class="hj-n" data-tq-nuevo>Cliente nuevo: ${f.nuevoSin.nunca ? `no ha abierto su app en ${f.nuevoSin.dias} días` : `${f.nuevoSin.dias} días sin entrar a su app`}</p>` : ''}
        <div class="tq-d" data-tq-ultimo><span>Último toque</span><b>${tqCuando(f.ultTuyo, D.hoy)}</b></div>${!pausa && D.actual ? `<div class="tq-d" data-tq-proximo><span>Próximo</span><b${f.prox <= D.hoy ? ' class="hj-n"' : ''}>${f.prox <= D.hoy ? 'hoy' : tqDiaCorto(f.prox)}</b></div>` : ''}
        <div class="tq-acc">
          ${f.debe ? `<button type="button" class="hj-b n" data-tq-responder onclick="tqResponder('${id}')">Responder</button>` : ''}
          <a class="hj-b${f.debe ? '' : ' n'}" data-tq-seg-pestana href="?seg=${encodeURIComponent(id)}" target="_blank" rel="noopener" title="Abre su seguimiento en otra pestaña">Seguimiento</a>
          ${D.actual && !pausa ? `<button type="button" class="hj-b" data-tq-ya onclick="tqYaToque('${id}')" title="Le escribiste por fuera del CRM (tu WhatsApp, en persona): cuenta como toque de hoy">Ya lo toqué</button>` : ''}
          <button type="button" class="hj-b" onclick="tqPedirVideo('${id}')" title="Pedirle un video"><span class="tq-lg">Pedir video</span><span class="tq-co">Video</span></button>
        </div></td>
      <td data-tq-col="escribio" class="g" ${tqfVi(id, 'escribio')}>
        <div data-tq="escribio-app" class="tq-wa-cel" onclick="tqMensajes('${id}')" title="Leer sus mensajes completos">${f.escApp ? `<div class="tq-i"><div>${celdaCanal(f.escApp)}</div></div>` : '<div class="tq-i"><span class="tq-hs">No te ha escrito</span></div>'}${msj.slice(0, 2).map(x => `<p data-tq-msj>«${escapeHtml(tqCorto(x.detalle, 80))}» <span class="tq-2">${tqDiaCorto(x.fecha)}</span></p>`).join('')}${sub.length ? `<span class="tq-hs tq-solo">Subió ${sub.length === 1 ? '1 registro' : `${sub.length} registros`} en su app</span>` : ''}${f.escApp || msj.length ? `<button type="button" class="tp-ver">Leer${msj.length > 2 ? ` los ${msj.length}` : ''}</button>` : ''}</div>
        ${D.actual || f.escWa ? `<div data-tq="escribio-wa" class="tq-wa-cel${f.escWa && !f.escApp ? ' va' : ''}"${D.actual ? ` onclick="tqWaCelda('${id}')" title="Registrar que te escribió por WhatsApp"` : ''}>${f.escWa ? `<span class="tq-2">Por WhatsApp</span><div>${celdaCanal(f.escWa)}</div>` : ''}${D.actual ? '<button type="button" class="tp-ver">Me escribió por WhatsApp</button>' : ''}</div>` : ''}
        ${sub.length ? `<div data-tq="subio"><div data-tq-ir-comp="${id}" role="button" tabindex="0" title="Ver en Composición" onclick="bdjVerComp('${id}')"><span class="tq-2">Subió en su app</span>${sub.slice(0, 3).map(x => `<p data-tq-subido>${tqSubido(x)} <span class="tq-2">${tqDiaCorto(x.fecha)}</span></p>`).join('')}<button type="button" class="tp-ver">Ver en Composición</button></div></div>` : ''}</td>
      <td data-tq-col="toques" ${tqfVi(id, 'toques')}><div data-tq="semana"><div class="tq-i"><div><b class="tq-h" data-tq-dias>${f.diasToque ? `${f.diasToque} de 7 días · <span data-tq-ntipos>${f.tipos.length}</span> tipo${f.tipos.length === 1 ? '' : 's'}` : 'Sin tocarlo'}</b>${tira(f)}</div></div>${f.tipos.length ? `<div data-tq-tipos>${f.tipos.map(([k, n]) => `<span class="tq-ch" data-tq-tipo="${k}">${TQ_TIPO[k]}${n > 1 ? ` <b>×${n}</b>` : ''}</span>`).join('')}</div>` : ''}</div>
        ${D.actual && typeof tmHoyHTML === 'function' ? tmHoyHTML(f, D) : ''}
        <div class="tq-seg" title="Seguimiento de la semana"><span class="tq-sg">Seguimiento</span><div data-tq="seguimiento">${celdaSeg(f)}</div></div></td>
      <td class="g" ${tqfVi(id, 'entreno')}><div data-tq="entreno" class="tq-zona" onclick="if(!event.target.closest('[data-tq-ir-rutinas],button:not(.tp-gest),a'))tpAbrir('${id}','entreno')" title="Ver y gestionar su entrenamiento">${typeof tpCelda === 'function' ? tpCelda(f, 'entreno', D) : `${f.entrenos} entreno${f.entrenos === 1 ? '' : 's'}`}
        <div data-tq="su-semana">${appTxt(f)}</div>${marca('entreno')}
        ${D.actual && typeof ppCiclo === 'function' ? `<div data-tq="ciclo"><div data-tq-ir-rutinas="${id}" role="button" tabindex="0" title="Ver sus rutinas" onclick="_ent.subtab='rutinas';verEntrenamientoCliente('${id}')" onkeydown="if(event.key==='Enter'){_ent.subtab='rutinas';verEntrenamientoCliente('${id}')}">${ppCiclo(f.c)}</div></div><button type="button" class="tp-ver tq-vr" onclick="event.stopPropagation();_ent.subtab='rutinas';verEntrenamientoCliente('${id}')">Ver rutinas</button>` : ''}</div></td>
      <td ${tqfVi(id, 'comida')}>${typeof tpCelda === 'function' ? `<div data-tq="comida" class="tq-zona" onclick="if(!event.target.closest('button:not(.tp-gest),a'))tpAbrir('${id}','comida')" title="Ver y gestionar su alimentación">${tpCelda(f, 'comida', D)}${marca('comida')}</div>` : ''}</td>
      <td ${tqfVi(id, 'aprende')}><div data-tq="capsulas" class="tq-zona" onclick="if(!event.target.closest('button:not(.tp-gest),a,input,select')&&typeof tpAbrir==='function')tpAbrir('${id}','aprende')" title="Ver y gestionar su aprendizaje">${D.actual && typeof tpCeldaAprendizaje === 'function' ? tpCeldaAprendizaje(f, D) : '<span class="tq-cero">—</span>'}${marca('aprende')}</div></td>
      <td data-tq-col="pendientes" class="g" ${tqfVi(id, 'pendientes')}>${D.actual ? tqfPendientes(f, typeof ppDe === 'function') : ''}<div data-tq="pendientes">${D.actual && typeof ppCelda === 'function' ? ppCelda(f) : '<span class="tq-cero">—</span>'}</div>${marca('pendientes')}
        <div data-tq="videos" class="tq-vid-cel" onclick="vtAbrir('${id}')" title="Revisar sus videos">${celdaVid(f)} <button type="button" class="tp-ver">Sus videos</button></div></td>
      <td ${tqfVi(id, 'dicho')}><div data-tq="dicho">${D.actual && typeof qtCeldaToques === 'function' ? qtCeldaToques(f) : '<span class="tq-cero">—</span>'}</div></td>
      <td data-tq="comentario">${cmCelda(id, 'toques')}</td>
    </tr>`;
  };
  // Por dónde empezar, con lo que hay: a quién respondes, quién es nuevo y no
  // entra, y a quién le toca.
  const b = (f) => `<b>${uno(f)}</b>`;
  const frase = () => {
    if (!D.filas.length) return 'Todavía no hay clientes activos.';
    const falta = D.filas.filter(f => f.grupo === 'toca').length;
    if (!D.actual) return `Así quedó esa semana: ${conSeg} de ${activos.length} con seguimiento${falta ? ` y ${falta} sin un toque tuyo a tiempo` : ''}.`;
    const o = tqOrdenar(D.filas, 'urgencia'), l = [];
    const resp = o.filter(f => f.grupo === 'responder'), toca = o.filter(f => f.grupo === 'toca' && !f.nuevoSin), nuevos = o.filter(f => f.nuevoSin && f.grupo !== 'responder');
    if (resp[0]) {
      const m = tqBandeja(resp[0].c.id, evtSumarDias(D.lunes, -21), D.hoy).msj[0];
      l.push(`Empieza por ${b(resp[0])}: te escribió ${tqCuando(resp[0].ultSuyo, D.hoy)}${m && m.detalle ? `, «${escapeHtml(tqCorto(m.detalle, 60))}»` : ''}.`);
    }
    if (nuevos[0]) l.push(`${b(nuevos[0])} acaba de empezar y ${nuevos[0].nuevoSin.nunca ? 'no ha abierto su app' : `lleva ${nuevos[0].nuevoSin.dias} días sin entrar`}${nuevos.length > 1 ? `, y hay ${nuevos.length - 1} más así` : ''}: escríbele.`);
    if (toca[0]) l.push(`${l.length ? 'Después ' : 'Empieza por '}${b(toca[0])}, ${toca[0].sinToque === null ? 'que todavía no tiene un toque tuyo' : `que lleva ${toca[0].sinToque} días sin un toque tuyo`}${toca.length > 1 ? `, y ${toca.length - 1} más` : ''}.`);
    return l.length ? l.join(' ') : 'Estás al día con todos. Nadie espera respuesta ni un toque tuyo.';
  };
  const n = (k) => D.filas.filter(k.startsWith('g:') ? (f) => f.grupo === k.slice(2) : TQ_FALTA[k]).length;
  const tab = (k, t, nn, tit) => ({ t, n: nn, on: filtro === k, fn: `tqFiltro('${k}')`, attrs: `data-tq-filtro="${k}"${k === 'pedirVideo' ? ' data-tq-rapido="pedirVideo"' : ''} title="${tit}"` });
  const conPp = typeof ppDe === 'function';
  const its = D.actual && conPp ? activos.flatMap(f => ppDe(f.c.id)) : [];
  const espera = its.filter(x => x.estado === 'pedido' || x.estado === 'recordar').length, recordar = its.filter(x => x.estado === 'recordar').length;
  view.innerHTML = `<div class="hj" data-tq-vista>
    <div class="hj-h"><h2>Toques de la semana</h2>
      <span class="hj-nav" data-tq-semanas><button type="button" data-tq-sem-ant onclick="tqSemana(${_tq.atras + 1})" ${_tq.atras >= tqMaxAtras() ? 'disabled' : ''} title="Semana anterior" aria-label="Semana anterior">‹</button>
        <select data-tq-sem-sel onchange="tqSemana(this.value)" title="Ir a una semana. Hay historial desde el ${fmt.fechaCorta(tqLunes(_tq.inicio || fmt.hoy()))} (${tqMaxAtras() + 1} semanas)" aria-label="Semana">${Array.from({ length: tqMaxAtras() + 1 }, (_, k) => { const l = evtSumarDias(tqLunes(fmt.hoy()), -7 * k); return `<option value="${k}" ${k === _tq.atras ? 'selected' : ''}>${tqRango(l)}${k === 0 ? ' · esta semana' : k === 1 ? ' · la pasada' : ''}</option>`; }).join('')}</select>
        <button type="button" data-tq-sem-sig onclick="tqSemana(${_tq.atras - 1})" ${_tq.atras <= 0 ? 'disabled' : ''} title="Semana siguiente" aria-label="Semana siguiente">›</button></span>
      ${_tq.atras > 0 ? '<button type="button" class="hj-b" data-tq-semana="0" onclick="tqSemana(0)">Volver a esta semana</button>' : ''}
      <span class="hj-in" data-tq-buscar-caja><input type="search" data-tq-buscar placeholder="Buscar cliente" aria-label="Buscar cliente por nombre" value="${escapeHtml(_tq.buscar)}" oninput="tqBuscar(this.value)" autocomplete="off"><button type="button" data-tq-buscar-borrar aria-label="Borrar búsqueda" ${_tq.buscar ? '' : 'hidden'} onclick="const i=this.previousElementSibling; i.value=''; tqBuscar(''); i.focus()">×</button></span>
      <label class="hj-sel">Ordenar: <select data-tq-orden onchange="tqOrden(this.value)">${TQ_ORDENES.map(([k, t]) => `<option value="${k}" ${_tq.orden === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <button type="button" class="hj-b tq-comp" data-tq-completas aria-pressed="${tqfCompletas()}" onclick="tqfAlternar()" title="Mostrar en cada fila todo lo que sale en la ventana">${tqfCompletas() ? 'Filas cortas' : 'Filas completas'}</button>
    </div>
    ${_tq.sinTabla ? `<div class="card mb-3 text-xs text-amber-900 bg-amber-50 border border-amber-200" data-tq-sin-tabla>Para registrar «Me escribió» y los WhatsApp que abres desde el CRM, corre <code>migraciones/toques-cliente.sql</code> en Supabase. Lo demás ya se ve.</div>` : ''}
    ${hjTabs([
      tab('todos', 'Todos', D.filas.length, 'Todos los clientes'),
      tab('g:responder', 'Responder', n('g:responder'), 'Te escribió y no le has contestado'),
      tab('g:toca', `Te toca${D.actual ? '' : 'ba'}`, n('g:toca'), 'Pasó su tiempo sin un toque tuyo'),
      tab('g:aldia', 'Al día', n('g:aldia'), 'Lo tocaste a tiempo'),
      tab('g:pausa', 'Pausa', n('g:pausa'), 'De viaje o vacaciones'),
      n('nuevos') || filtro === 'nuevos' ? tab('nuevos', 'Nuevos sin entrar', n('nuevos'), 'Clientes nuevos con 4 días o más sin entrar a su app') : null,
      conPp ? tab('pedirVideo', 'Por pedir video', n('pedirVideo'), 'Le toca que le pidas (o le recuerdes) un video') : null,
      tab('revisar', 'Videos por revisar', D.filas.filter(TQ_FALTA.revisar).length, 'Te llegaron y falta revisarlos'),
      D.actual && conPp ? tab('pendientes', 'Por pedir', its.filter(x => x.estado === 'toca' || x.estado === 'recordar').length, `Fotos, peso, medidas o video por pedir. ${espera} pedidos sin llegar${recordar ? `, ${recordar} por recordar` : ''}`) : null,
    ], 'data-tq-chips')}
    <div class="se"><section class="se-s">
      ${hjCab('A quién le toca', `<span data-tq-resumen>${conSeg} de ${activos.length} con seguimiento ${deSemana}${espera ? ` · ${espera} pedido${espera === 1 ? '' : 's'} sin llegar` : ''}${recordar ? `, ${recordar} por recordar` : ''}</span>`, frase())}
      <div class="tq-caja" data-tq-tabla data-lg-no><table class="hj-tab tq-t${tqfCompletas() ? '' : ' corta'}"><colgroup>${[270, 138, 184, 190, 186, 196, 160, 126, 116].map(w => `<col style="width:${w}px">`).join('')}</colgroup><thead><tr class="tq-gr"><th></th><th class="g" colspan="2" scope="colgroup">Contacto</th><th class="g" colspan="3" scope="colgroup">Su semana</th><th class="g" colspan="3" scope="colgroup">Lo que sigue</th></tr><tr><th>Cliente y estado</th><th class="g">Te escribió</th><th>Tus toques ${deSemana}</th><th class="g">Entrenamiento</th><th>Alimentación</th><th>Aprendizaje</th><th class="g">Pendientes</th><th>Qué tocar</th><th>Comentario</th></tr></thead><tbody>${lista.slice(0, TANDA).map(fila).join('')}</tbody></table></div>
      ${lista.length ? '' : '<p class="hj-nada">Nadie en este filtro.</p>'}<p class="hj-nada" data-tq-sin-coincidencia hidden>Nadie con ese nombre en este filtro.</p>
    </section></div>
    <details class="hj-ver tq-que" data-tq-leyenda><summary>Qué cuenta en cada columna</summary>
      <div class="tq-que-g">
        <div><b>Entrenamiento · Alimentación · Aprendizaje</b>Cómo va esa semana (entrenos y cardio; días que registró y calorías y proteína contra su meta; lo que leyó) y lo último que le dijiste de cada tema. La casilla de la tabla marca que ya le hablaste de eso; en el detalle, tócalo y se abre su pestaña para gestionarlo. En la tabla: casilla naranja, hay algo para decirle; negra, lo marcaste tú; verde, se marcó sola.</div>
        <div><b>Tus toques</b>Un toque es un día en que le escribiste algo (si le escribes desde tu teléfono, toca «Ya lo toqué»): seguimiento, pedirle video, responder su nota (o marcarla «Listo» en la Bandeja) o abrir su WhatsApp desde el CRM. Si el mismo día haces dos cosas, cuenta 1. En la semana: <span class="tq-dia t">L</span> lo tocaste ese día, <span class="tq-dia s">L</span> te escribió.</div>
        <div><b>Seguimiento semanal</b>Hecho si esta semana le mandaste el seguimiento (lo copiaste desde el CRM) o tocaste «Marcar hecho». «Esta semana no»: ya lo tocaste y no está frío; esta semana no cuenta como pendiente y la próxima sí. El botón «Seguimiento» lo abre en otra pestaña.</div>
        <div><b>Te escribió</b>En la app: sus notas (las de la Bandeja). Por WhatsApp: lo que registras tú con «+ Me escribió por WhatsApp». En rojo si todavía no le respondes; abrir su WhatsApp o responderle en la app cuenta como respuesta.</div>
        <div><b>Te escribió · subió en la app</b>El peso, la composición y las fotos que registró en su app esa semana (lo mismo que llega a la Bandeja). Toca para verlo en Composición. En «Te escribió en la app» ves sus mensajes; toca para leerlos completos.</div>
        <div><b>Historial</b>En «Tus toques» del detalle: sus últimas 6 semanas, día por día, con lo que le dijiste y lo que pasó.</div>
        <div><b>Entrenamiento · ciclo</b>La semana del ciclo en que va y los días que le faltan. En la última semana, si ya le salió en la app el aviso de que pronto cambia de ciclo (la ventana que ve una sola vez, el primer día que abre la app esa semana); antes, el día en que le va a salir.</div>
        <div><b>Pendientes · por pedir</b>Fotos, peso y medidas: solo cuando su app ya le mostró el recordatorio y lleva 1 semana o más sin hacerlo. Video: si empezó ciclo nuevo o lleva 6 semanas sin mandar; y si se lo pediste hace una semana y no llega, <span class="tq-et ro">Recordar</span> abre su WhatsApp con el recordatorio. <span class="tq-et na">Toca pedir</span>: «Pedir» abre su WhatsApp con el mensaje (el video, con el ejercicio que elijas) y «Ya lo pedí» lo marca si se lo pediste por otro lado. <span class="tq-et gr">Pedido</span>: esperando; si te lo mandó por WhatsApp, «Ya lo entregó». <span class="tq-et ve">Entregado</span>: se marca solo cuando llega por la app.</div>
        <div><b>Pendientes · videos</b>Toca «Sus videos» para revisarlos: «Bien», «A mejorar», «Llegó», «Quitar» o pedir más. La pestaña «Videos por revisar» deja solo a los que tienen algo por revisar.</div>
        <div><b>Estado</b><b class="tq-r">Responder</b>: te escribió y no le has contestado. <b class="tq-a">Te toca</b>: pasó su tiempo sin un toque tuyo (las primeras 4 semanas, cada 3 días; después, cada 7). <b class="tq-v">Al día</b>: lo tocaste a tiempo (si lo tocaste 4 días o más esta semana, dice que puedes esperar). <b>Pausa</b>: está de viaje o vacaciones. «Próximo» es cuándo le toca. <b>Nuevo</b>: empezó hace menos de 4 semanas y lleva 4 días o más sin entrar a su app (solo si hay dato de su app).</div>
      </div>
    </details></div>`;
  // En el teléfono cada celda lleva el nombre de su columna.
  const cuerpo = view.querySelector('.tq-t tbody'), cols = [...view.querySelectorAll('.tq-t thead tr:last-child th')].map(x => x.textContent);
  const titular = (desde) => [...cuerpo.rows].slice(desde).forEach(tr => [...tr.cells].forEach((td, i) => { td.dataset.t = cols[i]; }));
  titular(0);
  const llenar = () => { if (_tq.buscar) tqBuscar(_tq.buscar); if (typeof tpDespuesDePintar === 'function') tpDespuesDePintar(); };
  let i = TANDA;
  const seguir = (n) => {
    if (!cuerpo.isConnected || i >= lista.length) return;
    const desde = i; i += n;
    cuerpo.insertAdjacentHTML('beforeend', lista.slice(desde, i).map(fila).join('')); titular(desde);
    if (i < lista.length) setTimeout(() => seguir(4), 0); else llenar();
  };
  _tq.completar = () => { if (i < lista.length) seguir(lista.length); };
  if (i < lista.length) setTimeout(() => seguir(4), 30); else llenar();
};

(function () {
  const s = document.createElement('style');
  s.textContent = `
  .tq-cero{color:#C2BFB8}
  .tq-sub{font-size:11.5px;color:#7A7A7A;margin-top:2px}
  .tq-nw{white-space:nowrap}
  .tq-ult-link{color:inherit;text-decoration:underline;text-decoration-color:#C9C5BB;text-underline-offset:3px;cursor:pointer}
  .tq-ult-link:hover{text-decoration-color:currentColor}
  .es-ult-t .tq-ult-link{color:#1F1F1F;font-weight:750}
  .es-ult-tarde .tq-ult-link{color:#B5611A}
  .tq-ok{font-weight:700;color:#2F7F45}
  .tq-seg-btns{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px}
  .tq-nhf{font-weight:700;color:#737373}
  .tq-hecho-s{background:transparent!important;box-shadow:inset 0 0 0 1.5px #E4E0D8}
  .tq-hecho{margin-top:0;border:0;border-radius:999px;padding:4px 10px;font:inherit;font-size:11.5px;font-weight:700;cursor:pointer;background:#F1EFE9;color:#1F1F1F;white-space:nowrap}
  .tq-falta{font-weight:700;color:#8A6410}
  .tq-rojo{font-weight:700;color:#B2402B}
  .tq-ch b{font-weight:800;color:#1F1F1F}
  .tq-ch{display:inline-block;font-size:10.5px;font-weight:700;background:#F1EFE9;color:#555;border-radius:999px;padding:1px 7px;margin:3px 3px 0 0}
  .tq-tira{display:flex;gap:3px}
  .tq-dia{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;font-size:10px;font-weight:700;color:#65676D;background:#F1EFE9;box-sizing:border-box}
  .tq-dia.t{background:#1F1F1F;color:#fff}
  .tq-dia.s{box-shadow:inset 0 0 0 2px #3C7BD6;color:#3C7BD6}
  .tq-dia.t.s{box-shadow:inset 0 0 0 2px #3C7BD6;color:#fff}
  .tq-dia.f{background:transparent;color:#CFCCC4}
  .tq-dia.h:not(.t){color:#1F1F1F}
  .tq-wa-cel,.tq-vid-cel{cursor:pointer}
  .tq-wa-cel:hover,.tq-vid-cel:hover{background:#F7F5F0}
  .tq-que{background:#fff;border-radius:14px;padding:10px 14px;font-size:12.5px;color:#555}
  .tq-que summary{cursor:pointer;font-weight:700;color:#1F1F1F}
  .tq-que-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:8px;line-height:1.45}
  .tq-que-g b{display:block;color:#1F1F1F;margin-bottom:2px}
  .tq-que-g .tq-dia,.tq-que-g b.tq-r,.tq-que-g b.tq-a,.tq-que-g b.tq-v{display:inline-grid;margin:0}
  .tq-que-g b.tq-r{display:inline;color:#B2402B}.tq-que-g b.tq-a{display:inline;color:#8A6410}.tq-que-g b.tq-v{display:inline;color:#2F7F45}
  .tq-et{display:inline-block;font-size:10.5px;font-weight:700;border-radius:999px;padding:1px 6px;margin:0 2px 3px 0;line-height:1.35}
  .tq-et.az{background:#E3EEFB;color:#2F5FA6}.tq-et.na{background:#FDEBDD;color:#B25E1E}.tq-et.ve{background:#E2F1E5;color:#2F6B3C}
  .tq-et.gr{background:#EFEDE7;color:#55565B}.tq-et.ro{background:#FBE5E1;color:#B2402B}.tq-et.am{background:#F6EFD2;color:#7A6216}
  .tq-hi-sem{border-left:3px solid #E7E3DA;padding:2px 0 12px 12px;margin-left:2px}
  .tq-hi-sem.act{border-color:#3C7BD6}
  .tq-hi-h{font-size:13px;font-weight:800;color:#1F1F1F;margin-bottom:4px}
  .tq-hi-ev{font-size:13px;color:#1F1F1F;line-height:1.55}
  .tq-hi-ev.suyo{color:#2F5FA6}
  .tq-hi-ev.neutro{color:#65676D}
  .tq-hi-ev span{display:inline-block;width:56px;color:#65676D}
  .tq-hi-ev i{color:#65676D}
  .tq-wa-cel:hover,.tq-vid-cel:hover,.tq-zona:hover,[data-tq-ir-comp]:hover,[data-tq-ir-rutinas]:hover{background:#F7F5F0;border-radius:8px}
  .tq-zona,[data-tq-ir-comp],[data-tq-ir-rutinas]{cursor:pointer}
  .tq-caja{overflow-x:auto;margin:0 -12px;scrollbar-width:thin}
  .tq-t{table-layout:fixed;min-width:1566px}
  html body.estilo-p #view .hj .tq-t td{vertical-align:top;padding:16px 9px 18px;overflow-wrap:break-word;line-height:1.4}html body.estilo-p #view .hj .tq-t th{padding:6px 9px 10px;white-space:normal;vertical-align:bottom}
  html body.estilo-p #view .hj .tq-t :is(th,td):first-child{position:sticky;left:0;z-index:2;background:#fff!important;box-shadow:1px 0 0 rgba(31,31,31,.1)}
  .tq-t p{margin:0}.tq-t [style*="min-width"]{min-width:0!important}.tq-t .tm-wrap{min-width:0}
  html body.estilo-p #view .hj .tq-t .tq-1,html body.estilo-p #view .hj .tq-t .tq-1 *{font-size:15px!important;color:#1F1F1F;font-weight:650}html body.estilo-p #view .hj .tq-t .tq-1 .tq-rojo{color:#B2402B!important}
  html body.estilo-p #view .hj .tq-t :is(.tq-2,.tq-sub){font-size:14px!important;color:#55534E;font-weight:500;margin-top:3px}
  .tq-t td>div+div,.tq-t td>[data-tq]+[data-tq]{margin-top:14px}
  .tq-nom{border:0;background:none;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer;display:flex;align-items:center;gap:10px}
  .tq-nom b{font-size:16.5px;font-weight:750;line-height:1.2}.tq-nom:hover b{text-decoration:underline;text-underline-offset:3px}
  .tq-c1>p{margin-top:8px!important}.tq-acc{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}html body.estilo-p #view .hj .tq-acc .hj-b{padding:6px 11px!important;font-size:14px!important;min-height:0;white-space:nowrap}html body.estilo-p #view .hj .tq-t .se-lk{text-align:left;justify-content:flex-start}
  .tq-t .tq-dia{width:22px;height:22px}.tq-t .tq-tira{gap:3px;margin-bottom:6px}
  html body.estilo-p #view .hj .tq-t :is(.tm-barra,.tm-hoy-f,.tm-hoy-nada,.tm-por,.pp-l,.pp-d,.pp-e,.tp-tema,.qt-nunca,.tq-ch,.tq-hecho,.cp-btn,.pp-b,.tp-ver,small,p){font-size:14px!important}
  html body.estilo-p #view .hj .tq-t td :is(span,b,small,div,p,i,a):not(.tq-dia,.hj-b,.tq-ent,.tq-dia *){white-space:normal!important;max-width:100%}
  html body.estilo-p #view .hj .tq-t :is(.tm-tag,.qt-ch,.cp-porque,.cp-tag,.qt-sug,.tp-cel span:not([class]),.tp-cel b:not([class]),.pp-e,[class*="tq-et"]){font-size:13.5px!important}
  /* Cada celda: arriba la respuesta, debajo el porqué, al final las acciones */
  .tq-i{display:flex;align-items:center;gap:10px;min-height:48px}.tq-aro{flex:none;display:block}.tq-aro text{font-family:inherit;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
  html body.estilo-p #view .hj .tq-t .tq-h{display:block;font-size:16px!important;font-weight:750;line-height:1.22;color:#1F1F1F;letter-spacing:-.01em}html body.estilo-p #view .hj .tq-t .tq-h *{font-size:inherit!important;font-weight:inherit!important;color:inherit}html body.estilo-p #view .hj .tq-t .tq-h.tq-rojo{color:#B2402B!important}
  html body.estilo-p #view .hj .tq-t .tq-hs{display:block;font-size:14px!important;font-weight:500;line-height:1.28;color:#6E6A63;margin-top:2px}
  html body.estilo-p #view .hj .tq-t :is(.tq-d,.tm-hoy-f){display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:14px!important;line-height:1.35;padding:2px 0;margin:0}
  html body.estilo-p #view .hj .tq-t :is(.tq-d,.tm-hoy-f) > span{color:#6E6A63;font-size:14px!important;font-weight:500}html body.estilo-p #view .hj .tq-t :is(.tq-d,.tm-hoy-f) > b{color:#1F1F1F;font-size:14px!important;font-weight:600;text-align:right;font-variant-numeric:tabular-nums}html body.estilo-p #view .hj .tq-t :is(.tq-d,.tm-hoy-f) > :is(.hj-n,.falta){color:#A24F0E!important}html body.estilo-p #view .hj .tq-t .tm-hoy-f > .ok{color:#2F7A43!important}
  html body.estilo-p #view .hj .tq-t .tq-i + .tq-d,html body.estilo-p #view .hj .tq-t .tq-i + p{margin-top:10px}
  .tq-t .tq-zona,.tq-t [data-tq="pendientes"]{display:flex;flex-wrap:wrap;align-items:baseline;align-content:flex-start;gap:0 14px}.tq-t .tq-zona :is(.tp-cel,.cp-cel,.pp-bs),.tq-t [data-tq="pendientes"] :is(.pp-it,.pp-bs){display:contents}
  .tq-t .tq-zona>*,.tq-t .tp-cel>*,.tq-t .cp-cel>*,.tq-t [data-tq="pendientes"]>*,.tq-t .pp-it>*{width:100%;margin:0}
  .tq-t .tq-zona .tm-wrap{order:5;margin-top:10px!important}
  html body.estilo-p #view .hj .tq-t :is(.pp-b,.pp-b.o,.cp-btn,.tp-ver,.se-lk,.cm-cel .cm-mas){display:inline-block;width:auto!important;border:0!important;background:none!important;box-shadow:none!important;border-radius:4px!important;padding:3px 0!important;margin:0;min-height:0;font:inherit;font-size:14px!important;font-weight:650!important;line-height:1.35;color:#2F6CC4!important;cursor:pointer;text-align:left}
  html body.estilo-p #view .hj .tq-t :is(.pp-b,.cp-btn,.tp-ver,.cm-mas):hover{text-decoration:underline;text-underline-offset:3px;background:none!important}
  .tq-t .tq-zona :is(.pp-b,.tp-ver),.tq-t [data-tq="pendientes"] .pp-b{order:7;margin-top:2px!important}.tq-t .tq-zona .tm-wrap{margin-bottom:4px!important}
  html body.estilo-p #view .hj .tq-t :is(.pp-e,.cp-tag,.cp-porque,.tm-tag,.hj-sin,[data-tq-semaforo]){display:inline;background:none!important;padding:0!important;border-radius:0!important;box-shadow:none!important;text-align:left}
  html body.estilo-p #view .hj .tq-t [data-tq-semaforo]{font-size:16px!important;font-weight:750;line-height:1.22}
  html body.estilo-p #view .hj .tq-t .pp-h{display:block;margin-top:8px}html body.estilo-p #view .hj .tq-t .pp-h > b{font-size:14.5px!important;font-weight:700;color:#1F1F1F;margin-right:6px}html body.estilo-p #view .hj .tq-t .pp-d{font-size:14px!important;line-height:1.35;color:#55534E;padding:1px 0}html body.estilo-p #view .hj .tq-t .cp-acc{margin-top:10px}html body.estilo-p #view .hj .tq-t .cp-acc .cp-tag{font-weight:700;color:#1F1F1F}html body.estilo-p #view .hj .tq-t .cp-acc .cp-warn{color:#A24F0E}html body.estilo-p #view .hj .tq-t .cp-acc .tq-sub{display:inline;margin:0}html body.estilo-p #view .hj .tq-t .cp-acc > div{color:#1F1F1F}html body.estilo-p #view .hj .tq-t .cp-otra{border:0;padding-top:0;margin-top:10px}
  html body.estilo-p #view .hj .tq-t [data-tq="pendientes"] .pp-h{margin:0;padding-top:4px}html body.estilo-p #view .hj .tq-t [data-tq="pendientes"] .pp-it ~ .pp-it .pp-h{margin-top:12px}html body.estilo-p #view .hj .tq-t [data-tq="pendientes"] .pp-h > b{font-size:16px!important;font-weight:750;display:block;line-height:1.22}
  html body.estilo-p #view .hj .tq-t .tm-hoy{border:0!important;padding:0!important;margin-top:12px}html body.estilo-p #view .hj .tq-t .tm-hoy-t{font-size:14px!important;font-weight:700;color:#1F1F1F;padding:0 0 2px}html body.estilo-p #view .hj .tq-t .tm-hoy-nada{color:#6E6A63}html body.estilo-p #view .hj .tq-t .tm-hoy-nada.falta{color:#A24F0E;font-weight:600}
  .tq-t .tq-seg{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:0 8px;margin-top:12px}.tq-t .tq-seg>[data-tq="seguimiento"]{display:contents}html body.estilo-p #view .hj .tq-t .tq-sg{font-size:14px!important;font-weight:500;color:#6E6A63}html body.estilo-p #view .hj .tq-t .tq-seg :is(.tq-falta,.tq-ok,.tq-nhf,.tq-rojo){font-size:14px!important;font-weight:650}html body.estilo-p #view .hj .tq-t .tq-seg .tq-falta{color:#A24F0E}.tq-t .tq-seg-btns,.tq-t .tq-seg .tq-sub{width:100%}html body.estilo-p #view .hj .tq-t .tq-seg-btns{gap:6px;margin-top:8px}html body.estilo-p #view .hj .tq-t .tq-hecho{background:#fff!important;box-shadow:inset 0 0 0 1px rgba(31,31,31,.26)!important;padding:6px 12px!important;font-weight:650!important}html body.estilo-p #view .hj .tq-t .tq-hecho:hover{background:#F7F5F0!important}
  html body.estilo-p #view .hj .tq-t .tq-ch{background:none!important;padding:0!important;margin:2px 10px 0 0;color:#55534E!important}
  .tq-t .tq-i .tq-tira{margin:5px 0 0}.tq-t .tq-zona [data-tq="ciclo"]{margin-top:10px}html body.estilo-p #view .hj .tq-t [data-tq="ciclo"] .pp-l{font-size:14.5px!important}html body.estilo-p #view .hj .tq-t [data-tq="ciclo"] .tq-sub{margin-top:1px}html body.estilo-p #view .hj .tq-t [data-tq="ciclo"] .pp-e{display:block!important;margin-top:1px!important}
  html body.estilo-p #view .hj .tq-t .cp-acc > .tq-sub{white-space:nowrap!important}html body.estilo-p #view .hj .tq-t [data-tq="videos"]{font-size:14px;color:#55534E;margin-top:12px}html body.estilo-p #view .hj .tq-t [data-tq="videos"] .tp-ver{display:block}html body.estilo-p #view .hj .tq-t .cp-cel > .pp-h:first-child{margin-top:12px}
  .tq-t .cm-cel{min-height:48px;display:flex;align-items:center}.tq-t [data-tq="dicho"] :is(.qt-sug,.qt-celda){padding:0;margin:0;border:0;background:none;min-width:0}.tq-t .qt-sug{min-height:48px;display:flex;flex-direction:column;justify-content:center}
  .tq-t [onclick]:not(tr){cursor:pointer}.tq-t .se-lk{padding:3px 0!important}
  @media (max-width:640px){ /* solo el teléfono: en el computador, por angosta que esté la ventana, siempre es tabla */
    .tq-caja{margin:0;overflow:visible}.tq-t thead{display:none}.tq-t,.tq-t tbody{display:block;min-width:0}
    .tq-t tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 14px;padding:18px 0;border-bottom:1px solid rgba(31,31,31,.14)}
    html body.estilo-p #view .hj .tq-t td{display:block;padding:0;border:0!important;background:none!important;position:static;box-shadow:none}
    .tq-t td:nth-child(1){grid-column:1/-1}
    .tq-t td:nth-child(n+2)::before{content:attr(data-t);display:block;font-weight:750;font-size:14.5px;margin-bottom:5px;color:#1F1F1F}
  }
  @media (max-width:760px){.tq-que-g{grid-template-columns:1fr}}`;
  document.head.appendChild(s);
})();

// Al volver a esta pestaña (por ejemplo, después de hacer el seguimiento en
// otra), Toques se pone al día por detrás, sin taparte la pantalla.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !_tq.crudo) return;
  _tq.leido = 0;
  if (_currentView === 'toques' && !_tq.refrescando && !document.querySelector('#view input:focus, #view textarea:focus')) rerenderView();
});

// ── En el teléfono: un cliente por renglón, y todo lo suyo al tocarlo ──────
// Con 40 clientes la lista completa eran 70 pantallas. Cerrada se ve quién es
// y qué pide; abierta, lo mismo de siempre. En el computador no cambia nada.
var _tqAb = new Set();
window.tqAbrirFila = (id, on = !_tqAb.has(String(id))) => {
  _tqAb[on ? 'add' : 'delete'](String(id));
  const tr = document.querySelector(`tr[data-tq-cliente="${id}"]`); if (!tr) return;
  tr.classList.toggle('ab', on);
  tr.querySelector('[data-tq-ab]')?.setAttribute('aria-expanded', String(on));
};
document.addEventListener('click', (e) => {
  if (!document.body.classList.contains('modo-movil') || !matchMedia('(max-width:640px)').matches) return;
  const tr = e.target.closest && e.target.closest('tr[data-tq-cliente]');
  if (!tr || tr.classList.contains('ab') || e.target.closest('[data-tq-ab]')) return;
  e.preventDefault(); e.stopPropagation();
  tqAbrirFila(tr.dataset.tqCliente, true);
}, true);
