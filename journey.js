// =====================================================
// JOURNEY · EL CAMINO DE CADA CLIENTE
// =====================================================
// Las 6 fases que el cliente ya ve en el Centro de Recursos («Tu Journey en
// el programa»). Al pararte sobre una etapa (o tocarla) sale su ventana con
// los checks: lo automático se llena solo con lo que ya se guarda; lo demás lo
// marcas tú. Todo se puede marcar o desmarcar a mano.
//   · «Un cliente»: su camino, y lo que sigue.
//   · «Todos»: el mismo camino con el equipo encima, y una tabla.
//
// Dónde se guarda: clientes.journey (jsonb), el mismo de siempre:
//   { pasoId: fecha }   lo que marcaste (o lo que ya estaba marcado)
//   _no: { pasoId: 1 }  lo automático que desmarcaste
//   _etapa: 0..5        en cuál va · _fija: la pusiste tú y no avanza sola
// Sin _etapa: los que entraron desde JN_DESDE arrancan en Diagnóstico; los
// que ya estaban, en Sostenibilidad.
// Carga DESPUÉS de entrenamiento.js y eventos.js (usa evtSumarDias…). El menú se
// ordena solo (marca-app.js).
// =====================================================

const JN_DESDE = '2026-12-14';
const JN_ETAPAS = [
  { n: 'Diagnóstico', d: 'Lo conoces y acuerdan a dónde va.', p: [
    ['reunion', 'Reunión de inicio hecha'], ['objetivo', 'Objetivo en su ficha', 1],
    ['contexto', 'Lesiones, equipo y horarios anotados'], ['fechas', 'Fecha de inicio y de corte', 1]] },
  { n: 'Activación', d: 'Entra a la app, la instala y tiene su plan listo.', p: [
    ['registra', 'Entró a su app', 1], ['app_instalada', 'App en su pantalla de inicio', 1], ['push', 'Avisos activados', 1],
    ['recorrido', 'Vio el recorrido de la app', 1], ['meta', 'Meta nutricional puesta', 1], ['ciclo1', 'Primer ciclo publicado', 1],
    ['explicado', 'Le expliqué cómo registrar']] },
  { n: 'Aprendizaje', d: 'Su punto de partida y sus primeras veces.', p: [
    ['peso', 'Peso o medidas iniciales', 1], ['fotos', 'Fotos iniciales', 1], ['entreno1', 'Primer entreno registrado', 1],
    ['comida1', 'Primera comida registrada', 1], ['capsulas', 'Leyó su primera cápsula', 1], ['dudas', 'Dudas iniciales resueltas']] },
  { n: 'Ejecución', d: 'Agarra constancia y se notan las primeras mejoras.', p: [
    ['dos_semanas', '2 semanas seguidas cumpliendo sus entrenos', 1], ['comida5', 'Registró comida 5 días en una semana', 1],
    ['subio', 'Batió su primer récord', 1], ['seguimiento1', 'Primer seguimiento contigo', 1], ['ciclo_fin', 'Terminó su primer ciclo', 1]] },
  { n: 'Criterio', d: 'Entiende sus datos y ajusta con cabeza.', p: [
    ['video', 'Mandó un video de técnica', 1], ['medicion2', 'Segunda medición', 1],
    ['revision_ciclo', 'Revisamos el ciclo juntos'], ['ajusta', 'Movió o sumó un entreno por su cuenta', 1]] },
  { n: 'Sostenibilidad', d: 'El método ya es parte de su vida.', p: [
    ['ciclos3', '3 ciclos terminados', 1], ['constante', '3 meses constante', 1],
    ['revision_mes', 'Revisión de este mes'], ['viajes', 'Mantiene el plan en viajes o semanas difíciles']] },
];
const JN_ULT = JN_ETAPAS.length - 1;
const _jn = { tab: 'uno', id: null, datos: null, en: 0, ver: null, fijo: false, t: null };
try { _jn.id = localStorage.getItem('crm:journeyCliente') || null; } catch (e) { /* nada */ }

const jnDe = (c) => (c && c.journey && typeof c.journey === 'object' ? c.journey : {});
const jnNuevo = (c) => [c.fecha_inicio, c.created_at].some(f => String(f || '').slice(0, 10) >= JN_DESDE);
const jnBase = (c) => { const e = jnDe(c)._etapa; return Number.isInteger(e) && e >= 0 && e <= JN_ULT ? e : jnNuevo(c) ? 0 : JN_ULT; };
window.jnEtapaNombre = (c) => JN_ETAPAS[jnBase(c)].n;

// ── Lo automático ───────────────────────────────────────────────────────
// Puro (con prueba): de lo guardado de UN cliente, { pasoId: fecha } de lo que
// ya se cumplió. D trae solo sus filas.
function jnAuto(c, D, hoy) {
  const f10 = (x) => String(x || '').slice(0, 10);
  const primera = (xs) => xs.map(f10).filter(Boolean).sort()[0] || null;
  const out = {}, pon = (k, f) => { if (f) out[k] = f10(f) > hoy ? hoy : f10(f); };
  if (String(c.objetivo || c.meta_especifica || '').trim()) pon('objetivo', c.created_at || hoy);
  if (c.fecha_inicio && (c.dia_pago || c.sin_cobro)) pon('fechas', c.created_at || hoy);
  const app = D.app;
  if (app) {
    pon('registra', app.entro);
    pon('app_instalada', app.instalada); pon('push', app.push); pon('recorrido', app.recorrido);
    const dias = Object.keys(app.dias || {}).sort();
    pon('comida1', dias[0]);
    for (let i = 4; i < dias.length; i++) if ((Date.parse(dias[i]) - Date.parse(dias[i - 4])) / 864e5 <= 6) { pon('comida5', dias[i]); break; }
  }
  pon('meta', primera(D.metas.map(m => m.fecha)) || (c.meta_calorias ? c.created_at || hoy : null));
  const fases = D.fases.filter(f => f.fecha_inicio && f.semanas).map(f => ({ ...f, ini: f10(f.fecha_inicio), fin: evtSumarDias(f10(f.fecha_inicio), Number(f.semanas) * 7 - 1) }));
  pon('ciclo1', primera(D.fases.filter(f => f.visible_cliente).map(f => f.publicada_en || f.fecha_inicio || f.created_at)));
  pon('peso', primera(D.meds.map(m => m.fecha)));
  pon('fotos', primera(D.fotos.map(m => m.fecha)));
  const ses = D.ses.filter(s => s.estado === 'completada' && s.origen !== 'importada');
  pon('entreno1', primera(ses.map(s => s.fecha)));
  pon('subio', primera(ses.filter(s => Array.isArray(s.records) && s.records.length).map(s => s.fecha)));
  pon('capsulas', D.capsula);
  pon('seguimiento1', primera(D.segs.map(s => s.fecha)));
  const finales = fases.map(f => f.fin).filter(f => f < hoy).sort();
  pon('ciclo_fin', finales[0]); pon('ciclos3', finales[2]);
  pon('video', primera(D.videos.filter(v => v.estado && v.estado !== 'pedido').map(v => v.created_at || v.pedido_en)));
  const med = [...new Set(D.meds.map(m => f10(m.fecha)))].sort();
  pon('medicion2', med.find(f => (Date.parse(f) - Date.parse(med[0])) / 864e5 >= 14));
  pon('ajusta', primera(D.movs.filter(m => m.origen === 'cliente').map(m => m.created_at || m.desde || m.fecha)));
  // Semanas cumplidas: hizo al menos 3 de cada 4 entrenos que le tocaban.
  const dia = new Set(D.ses.filter(s => s.estado === 'completada').map(s => f10(s.fecha)));
  const lunes = evtSumarDias(hoy, -evtOffsetDia(hoy));
  const semana = (l) => {
    let plan = 0, hechas = 0;
    for (let i = 0; i < 7; i++) {
      const f = evtSumarDias(l, i), fa = fases.find(x => x.ini <= f && x.fin >= f);
      if (fa && (fa.dias || []).includes(evtCodigoDe(f))) plan++;
      if (dia.has(f)) hechas++;
    }
    return plan ? hechas >= plan * 0.75 : null;
  };
  const sems = []; for (let i = 16; i >= 1; i--) { const l = evtSumarDias(lunes, -7 * i); sems.push([l, semana(l)]); }
  for (let i = 1; i < sems.length; i++) if (sems[i][1] && sems[i - 1][1]) { pon('dos_semanas', evtSumarDias(sems[i][0], 6)); break; }
  // 3 meses constante: 9 de las últimas 12 semanas.
  if (sems.slice(-12).filter(s => s[1]).length >= 9) pon('constante', evtSumarDias(lunes, -1));
  return out;
}

// ── El estado de un cliente ─────────────────────────────────────────────
// Puro: qué está hecho y en qué etapa va (avanza sola al completar una).
function jnEstado(c, auto, hoy) {
  const j = jnDe(c), no = j._no || {};
  const paso = ([id, t, esAuto]) => {
    let man = typeof j[id] === 'string' ? j[id].slice(0, 10) : null;
    if (id === 'revision_mes' && man && man.slice(0, 7) !== hoy.slice(0, 7)) man = null;   // cada mes, de nuevo
    const a = no[id] ? null : auto[id] || null;
    return { id, t, auto: !!esAuto, ok: !no[id] && !!(a || man), fecha: a || man, por: a || esAuto ? 'auto' : 'tu', mano: !a && !!man };
  };
  const etapas = JN_ETAPAS.map(e => { const pasos = e.p.map(paso); return { ...e, pasos, hechos: pasos.filter(p => p.ok).length }; });
  let va = jnBase(c);
  if (j._fija !== true) while (va < JN_ULT && etapas[va].hechos === etapas[va].pasos.length) va++;
  const faltan = etapas[va].pasos.filter(p => !p.ok);
  return { etapas, va, sigue: [...faltan.filter(p => !p.auto), ...faltan.filter(p => p.auto)] };
}

// ── Leer ────────────────────────────────────────────────────────────────
async function jnCargar(forzar = false) {
  if (_jn.datos && !forzar && Date.now() - _jn.en < 120000) return _jn.datos;
  const todo = async (q) => {
    const out = [];
    try {
      for (let d = 0; d < 20000; d += 1000) {
        const { data, error } = await q().range(d, d + 999);
        if (error) return out;
        out.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
    } catch (e) { /* sin esa tabla: ese check queda para marcar a mano */ }
    return out;
  };
  const hoy = fmt.hoy(), d180 = evtSumarDias(hoy, -180);
  const T = (t, sel, f) => todo(() => { const q = sb.from(t).select(sel); return f ? f(q) : q; });
  const appLista = async () => {
    try { const r = typeof mtApiBase === 'function' && mtApiBase() ? await mtApiGet('/api/coach-data?action=list') : null; return r && Array.isArray(r.clients) ? r.clients : []; } catch (e) { return []; }
  };
  const [clientes, fases, rutinas, ses, meds, fotos, metas, videos, movs, extras, s1, s2, lista] = await Promise.all([
    db.clientes.list(), T('fases', '*'), T('rutinas', '*'), T('sesiones', '*', q => q.gte('fecha', d180).order('fecha')),
    T('mediciones_corporales', 'cliente_id, fecha'), T('fotos_progreso', 'cliente_id, fecha'), T('metas_historial', 'cliente_id, fecha'),
    T('videos_tecnica', 'cliente_id, estado, pedido_en, created_at'), T('rutina_movimientos', '*'), T('rutina_extras', '*'),
    T('seguimientos', 'cliente_id, fecha'), T('seguimiento_mensajes', 'cliente_id, fecha, origen'), appLista(),
  ]);
  fases.forEach(f => { f.dias = [...new Set(rutinas.filter(r => r.fase_id === f.id && !r.respaldo).flatMap(r => r.dias_semana || []))]; });
  const segs = [...s1, ...s2.filter(m => !m.origen || ['seguimiento', 'manual', 'esta-semana'].includes(m.origen))];
  const app = {};
  const fecha = (x) => (/^\d{4}-/.test(String(x || '')) ? String(x) : x ? hoy : null);
  lista.forEach(u => {
    const k = normalizeName(u.name), a = app[k] || (app[k] = { dias: {} });
    Object.assign(a.dias, u.recent_days || {}, u.month_days || {});
    a.entro = a.entro || fecha(u.app_nueva_at || u.recorrido_at) || Object.keys(a.dias).sort()[0] || fecha(u.last_active);
    a.instalada = a.instalada || fecha(u.pwa_nueva_at || u.pwa_installed_at); a.push = a.push || fecha(u.push_enabled_at); a.recorrido = a.recorrido || fecha(u.recorrido_at);
  });
  const por = (xs) => { const m = {}; xs.forEach(x => { (m[x.cliente_id] = m[x.cliente_id] || []).push(x); }); return (id) => m[id] || []; };
  const [F, S, M, P, G, V, X, E] = [fases, ses, meds, fotos, metas, videos, [...movs, ...extras], segs].map(por);
  const autos = {};
  for (const c of clientes.filter(x => x.estado !== 'finalizado')) {
    let capsula = null;
    try { const l = typeof fetchLecturasCentro === 'function' ? await fetchLecturasCentro(c) : null; if (l && l.capsVistas) capsula = l.capsulas.filter(x => x.vista).map(x => String(x.fecha || '')).filter(Boolean).sort()[0] || hoy; } catch (e) { /* sin el centro */ }
    const nombres = [c.nombre, ...(c.nombres_alternos || [])].map(normalizeName);
    autos[c.id] = jnAuto(c, { fases: F(c.id), ses: S(c.id), meds: M(c.id), fotos: P(c.id), metas: G(c.id), videos: V(c.id), movs: X(c.id), segs: E(c.id), app: nombres.map(n => app[n]).find(Boolean) || null, capsula }, hoy);
  }
  _jn.datos = autos; _jn.en = Date.now();
  return autos;
}

// ── Guardar ─────────────────────────────────────────────────────────────
async function jnGuardar(c, cambiar) {
  // Sobre lo último guardado, para no pisar un cambio hecho en otra pestaña.
  let j = jnDe(c);
  try { const { data } = await sb.from('clientes').select('journey').eq('id', c.id).single(); if (data && data.journey && typeof data.journey === 'object') j = data.journey; } catch (e) { /* con lo que hay */ }
  j = { ...j, _no: { ...(j._no || {}) } };
  cambiar(j);
  if (!Object.keys(j._no).length) delete j._no;
  const { error } = await sb.from('clientes').update({ journey: j }).eq('id', c.id);
  if (error) { toast(/journey|schema cache|column/i.test(error.message || '') ? 'Falta la columna del Journey en Supabase (migraciones/journey.sql)' : 'No se pudo guardar. Inténtalo de nuevo.'); return false; }
  c.journey = j;
  return true;
}
const jnCliente = async () => (await db.clientes.list()).find(x => String(x.id) === String(_jn.id));
const jnMarcaDe = (j, p, on) => { if (on) { delete j._no[p.id]; if (!p.ok) j[p.id] = new Date().toISOString(); } else { delete j[p.id]; if (p.auto) j._no[p.id] = 1; } };

window.jnCheck = async (id) => {
  const c = await jnCliente(); if (!c) return;
  const E = jnEstado(c, _jn.datos[c.id] || {}, fmt.hoy());
  const p = E.etapas.flatMap(e => e.pasos).find(x => x.id === id); if (!p) return;
  if (await jnGuardar(c, j => jnMarcaDe(j, p, !p.ok))) jnTrasGuardar(c, E.va);
};
window.jnTodaEtapa = async (i) => {
  const c = await jnCliente(); if (!c) return;
  const E = jnEstado(c, _jn.datos[c.id] || {}, fmt.hoy());
  if (await jnGuardar(c, j => E.etapas[i].pasos.filter(p => !p.ok).forEach(p => jnMarcaDe(j, p, true)))) jnTrasGuardar(c, E.va);
};
window.jnMover = async (i) => {
  const c = await jnCliente(); if (!c) return;
  const E = jnEstado(c, _jn.datos[c.id] || {}, fmt.hoy());
  const llena = E.etapas[i].hechos === E.etapas[i].pasos.length;
  if (!await jnGuardar(c, j => { j._etapa = i; if (llena && i < JN_ULT) j._fija = true; else delete j._fija; })) return;
  toast(`${String(c.nombre).split(' ')[0]}: ahora va en ${JN_ETAPAS[i].n}`);
  _jn.ver = null; _jn.fijo = false; jnPintar();
};
function jnTrasGuardar(c, antes) {
  const va = jnEstado(c, _jn.datos[c.id] || {}, fmt.hoy()).va;
  if (va > antes) toast(`${String(c.nombre).split(' ')[0]} pasó a ${JN_ETAPAS[va].n}`);
  jnPintar();
}

// ── Pintar ──────────────────────────────────────────────────────────────
const JN_OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.500 4.500L19 7.500"/></svg>';
const JN_X = [8, 24.8, 41.6, 58.4, 75.2, 92], JN_Y = [150, 100];
const jnY = (i) => JN_Y[i % 2];
const jnFecha = (f) => (typeof ausCorta === 'function' ? ausCorta(f) : f);
const jnAv = (n) => (typeof entAvatar === 'function' ? entAvatar(n) : helpers.avatar(n, 8));   // el mismo color que en las demás secciones
const jnAncho = () => window.innerWidth >= 900;

function jnLinea(hasta) {
  const seg = (i) => { const a = JN_X[i] * 12, b = JN_X[i + 1] * 12, m = (a + b) / 2; return `<path class="${i < hasta ? 'he' : 'pe'}" vector-effect="non-scaling-stroke" d="M${a} ${jnY(i)}C${m} ${jnY(i)} ${m} ${jnY(i + 1)} ${b} ${jnY(i + 1)}"/>`; };
  return `<svg class="jn-linea" viewBox="0 0 1200 210" preserveAspectRatio="none" aria-hidden="true">${[0, 1, 2, 3, 4].map(seg).join('')}</svg>`;
}
const jnPasoHTML = (p) => `
  <button type="button" class="jn-it${p.ok ? ' ok' : ''}" role="checkbox" aria-checked="${p.ok}" data-jn-paso="${p.id}" onclick="jnCheck('${p.id}')">
    <i>${p.ok ? JN_OK : ''}</i><span>${p.t}</span><small class="${p.mano ? 'tu' : p.por}">${p.mano || p.por === 'tu' ? 'Tú' : 'Automático'}${p.ok && p.fecha ? ` · ${jnFecha(p.fecha)}` : ''}</small>
  </button>`;
function jnVentanaHTML(E, i) {
  const e = E.etapas[i], llena = e.hechos === e.pasos.length;
  return `
    <div class="jn-ph"><h3>${e.n}</h3><b>${e.hechos} de ${e.pasos.length}</b></div>
    <p>${e.d}</p>
    ${e.pasos.map(jnPasoHTML).join('')}
    <div class="jn-pf">
      ${llena ? '' : `<button type="button" class="hj-b c" data-jn-toda onclick="jnTodaEtapa(${i})">Marcar toda la etapa</button>`}
      ${i === E.va ? (i < JN_ULT ? `<button type="button" class="hj-b c n" data-jn-pasar onclick="jnMover(${i + 1})">Pasar a ${JN_ETAPAS[i + 1].n}</button>` : '')
        : `<button type="button" class="hj-b c n" data-jn-mover onclick="jnMover(${i})">Poner en esta etapa</button>`}
    </div>`;
}
function jnCaminoHTML(E) {
  return `<div class="jn-camino" data-jn-camino>${jnLinea(E.va)}${E.etapas.map((e, i) => `
    <button type="button" class="jn-n ${i < E.va ? 'he' : i === E.va ? 'ac' : 'pe'}" style="left:${JN_X[i]}%;--y:${jnY(i)}px" data-jn-etapa="${i}" aria-expanded="false" aria-label="Etapa ${i + 1}, ${e.n}: ${e.hechos} de ${e.pasos.length}">
      <span class="jn-r"><b>${e.n}</b><em>${e.hechos} de ${e.pasos.length}</em></span><span class="jn-c">${i < E.va ? JN_OK : i + 1}</span></button>`).join('')}
    <div class="jn-pop" data-jn-pop hidden></div></div>`;
}
// En el teléfono: una etapa debajo de otra; al tocarla se abre ahí mismo.
function jnListaHTML(E) {
  return `<div class="jn-lista" data-jn-camino>${E.etapas.map((e, i) => `
    <div class="jn-l ${i < E.va ? 'he' : i === E.va ? 'ac' : 'pe'}">
      <button type="button" class="jn-lb" data-jn-etapa="${i}" aria-expanded="${_jn.ver === i}"><span class="jn-c">${i < E.va ? JN_OK : i + 1}</span><span class="jn-r"><b>${e.n}</b><em>${e.hechos} de ${e.pasos.length}</em></span></button>
      ${_jn.ver === i ? `<div class="jn-pop en" data-jn-pop>${jnVentanaHTML(E, i)}</div>` : ''}
    </div>`).join('')}</div>`;
}
function jnVentana(E) {
  const pop = document.querySelector('.jn-camino [data-jn-pop]'); if (!pop) return;
  document.querySelectorAll('.jn-camino [data-jn-etapa]').forEach(b => b.setAttribute('aria-expanded', String(Number(b.dataset.jnEtapa) === _jn.ver)));
  if (_jn.ver == null) { pop.hidden = true; return; }
  pop.innerHTML = jnVentanaHTML(E, _jn.ver);
  pop.hidden = false;
  const W = pop.parentElement.clientWidth, w = pop.offsetWidth;
  pop.style.left = `${Math.max(0, Math.min(W - w, W * JN_X[_jn.ver] / 100 - w / 2))}px`;
}
function jnEscuchar(E) {
  const caja = document.querySelector('[data-jn-camino]'); if (!caja) return;
  const abrir = (i, fijo) => { clearTimeout(_jn.t); _jn.ver = i; _jn.fijo = fijo; jnAncho() ? jnVentana(E) : jnPintar(); };
  const cerrar = () => { clearTimeout(_jn.t); if (_jn.fijo) return; _jn.t = setTimeout(() => { _jn.ver = null; jnVentana(E); }, 320); };
  caja.querySelectorAll('[data-jn-etapa]').forEach(b => {
    const i = Number(b.dataset.jnEtapa);
    b.addEventListener('click', () => { if (_jn.ver === i && (_jn.fijo || !jnAncho())) { _jn.fijo = false; _jn.ver = null; jnAncho() ? jnVentana(E) : jnPintar(); } else abrir(i, true); });
    if (!jnAncho()) return;
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !_jn.fijo) abrir(i, false); });
    b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') cerrar(); });
  });
  const pop = caja.querySelector('[data-jn-pop]');
  if (pop && jnAncho()) { pop.addEventListener('pointerenter', () => clearTimeout(_jn.t)); pop.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') cerrar(); }); }
}
document.addEventListener('click', (e) => {
  if (_jn.ver == null || !_jn.fijo || !jnAncho() || !document.querySelector('.jn-camino')) return;
  if (!e.target.isConnected || e.target.closest('[data-jn-etapa], [data-jn-pop], [data-jn-paso]')) return;
  _jn.ver = null; _jn.fijo = false; const p = document.querySelector('.jn-camino [data-jn-pop]'); if (p) p.hidden = true;
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && _jn.ver != null && document.querySelector('.jn-camino')) { _jn.ver = null; _jn.fijo = false; document.querySelector('.jn-camino [data-jn-pop]').hidden = true; } });
let _jnAncho = jnAncho();
window.addEventListener('resize', () => { if (_jnAncho === jnAncho()) return; _jnAncho = jnAncho(); if (_currentView === 'journey') jnPintar(); });

// Arriba: el título, el cliente (o nada, en «Todos») y las pestañas.
const jnCabeza = (medio = '', n = null) => `<div class="hj-h"><h2>Journey</h2>${medio}</div>
  ${hjTabs([['uno', 'Un cliente'], ['todos', 'Todos', n]].map(([k, t, c]) => ({ t, n: c, on: _jn.tab === k, fn: `jnTab('${k}')`, attrs: `data-jn-tab="${k}"` })))}`;
const jnVista = (cab, cuerpo) => `<div class="hj jn" data-jn-vista>${cab}<div class="se">${cuerpo}</div></div>`;
const jnJunta = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);
// La frase que orienta: en qué va y qué le falta para pasar.
function jnFrase(c, E) {
  const nom = escapeHtml(String(c.nombre).split(' ')[0]), e = E.etapas[E.va], f = E.sigue, sig = E.va < JN_ULT ? JN_ETAPAS[E.va + 1].n : null;
  if (!f.length) return `${nom} va en <b>${e.n}</b> y tiene todo al día.`;
  const cosas = f.slice(0, 3).map(p => `«${p.t}»`); if (f.length > 3) cosas.push(`${f.length - 3} más`);
  return `${nom} va en <b>${e.n}</b>. ${f.length === 1 ? 'Le falta una cosa' : `Le faltan ${f.length} cosas`}${sig ? ` para pasar a ${sig}` : ''}: ${jnJunta(cosas)}.`;
}
window.jnTab = (k) => { _jn.tab = k; _jn.ver = null; _jn.fijo = false; jnPintar(); };
window.jnElegir = (id) => {
  _jn.id = id; _jn.tab = 'uno'; _jn.ver = null; _jn.fijo = false;
  try { localStorage.setItem('crm:journeyCliente', id); } catch (e) { /* nada */ }
  if (_currentView === 'journey') { jnPintar(); window.scrollTo({ top: 0 }); } else navigate('journey');
};
window.jnBuscar = (q) => { const n = normalizeName(q); document.querySelectorAll('[data-jn-op]').forEach(b => { b.hidden = !!n && !normalizeName(b.dataset.jnOp).includes(n); }); };

async function jnPintar() {
  if (_currentView !== 'journey') return;
  const autos = _jn.datos || {}, hoy = fmt.hoy();
  const lista = (await db.clientes.list()).filter(c => c.estado !== 'finalizado').map(c => ({ c, E: jnEstado(c, autos[c.id] || {}, hoy) }))
    .sort((a, b) => a.E.va - b.E.va || a.c.nombre.localeCompare(b.c.nombre));
  if (!lista.length) { view.innerHTML = jnVista(jnCabeza(), '<section class="se-s"><p class="hj-nada">Todavía no tienes clientes.</p></section>'); return; }
  if (_jn.tab === 'todos') { jnPintarTodos(lista); return; }
  const x = lista.find(l => String(l.c.id) === String(_jn.id)) || lista[0];
  _jn.id = x.c.id;
  const { c, E } = x, nom = String(c.nombre).split(' ')[0];
  const ini = String(c.fecha_inicio || '').slice(0, 10), van = ini ? Math.round((Date.parse(hoy) - Date.parse(ini)) / 864e5) : null;
  const cuando = !ini ? '' : van < 0 ? `Empieza el ${jnFecha(ini)}` : van < 60 ? `Empezó el ${jnFecha(ini)} · día ${van + 1}` : `Empezó en ${new Date(ini + 'T12:00:00').toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })}`;
  const e = E.etapas[E.va];
  // Lo último que logró en el camino, con su fecha.
  const logros = E.etapas.flatMap(x => x.pasos).filter(p => p.ok && p.fecha).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 3);
  view.innerHTML = jnVista(jnCabeza(`<div class="jn-cli">
      ${jnAv(c.nombre)}<b>${escapeHtml(c.nombre)}</b>${hjTag(`Etapa ${E.va + 1} de ${JN_ETAPAS.length}`, 'n')}
      <details class="jn-sel" data-jn-sel><summary class="hj-b c">Cambiar cliente</summary>
        <div class="jn-pan"><input type="search" placeholder="Buscar cliente…" aria-label="Buscar cliente" oninput="jnBuscar(this.value)">
          <div>${lista.map(l => `<button type="button" data-jn-op="${escapeHtml(l.c.nombre)}" onclick="jnElegir('${l.c.id}')"><b>${escapeHtml(l.c.nombre)}</b><small>${l.E.etapas[l.E.va].n}</small></button>`).join('')}</div></div></details>
      ${cuando ? `<span class="se-g">${cuando}</span>` : ''}
    </div>${typeof segIr === 'function' ? `<button type="button" class="hj-b" data-jn-ver-seg onclick="segIr('${c.id}')">Ver su seguimiento</button>` : ''}`, lista.length), `
    <section class="se-s jn-cam">${hjCab('Dónde va', `<span data-jn-va>${e.n}</span>`, jnFrase(c, E))}${jnAncho() ? jnCaminoHTML(E) : jnListaHTML(E)}</section>
    <section class="se-s" data-jn-sigue>${hjCab(e.n, e.d)}
      <div class="jn-dos"><div>${e.pasos.map(jnPasoHTML).join('')}
        <div class="hj-ac">${e.hechos === e.pasos.length ? '' : `<button type="button" class="hj-b" onclick="jnTodaEtapa(${E.va})">Marcar toda la etapa</button>`}
          ${E.va < JN_ULT ? `<button type="button" class="hj-b n" onclick="jnMover(${E.va + 1})">Pasar a ${JN_ETAPAS[E.va + 1].n}</button>` : ''}</div></div>
      <div>${hjDato('<span class="hj-n">Sigue</span>', E.sigue.length ? `${E.sigue[0].t}. ${E.sigue[0].auto ? 'Se marca solo cuando pase en su app o en el CRM.' : 'Lo marcas tú.'}` : 'Todo al día en su etapa.')}
        ${hjDato('Lleva', van == null || van < 0 ? '' : `${van + 1} día${van === 0 ? '' : 's'} en el programa`)}
        ${hjDato('Ya logró', logros.map(p => `${p.t} <small>${jnFecha(p.fecha)}</small>`).join('<br>'))}</div></div>
    </section>`);
  if (jnAncho()) jnVentana(E);
  jnEscuchar(E);
}
function jnPintarTodos(lista) {
  const en = (i) => lista.filter(l => l.E.va === i);
  const primeros = lista.filter(l => l.E.va < JN_ULT);
  const frase = primeros.length ? `${primeros.length === 1 ? `<b>${escapeHtml(primeros[0].c.nombre.split(' ')[0])}</b> todavía va` : `<b>${primeros.length} clientes</b> todavía van`} en las primeras etapas. ${primeros.length > 1 ? `Quien más atrás va es <b>${escapeHtml(primeros[0].c.nombre.split(' ')[0])}</b>, en ${JN_ETAPAS[primeros[0].E.va].n}.` : `Va en ${JN_ETAPAS[primeros[0].E.va].n}.`}` : 'Todos llegaron a Sostenibilidad. Lo que toca es la revisión de cada mes.';
  view.innerHTML = jnVista(jnCabeza('', lista.length), `
    <section class="se-s jn-cam">${hjCab('Dónde va cada uno', '', frase)}
    ${jnAncho() ? `<div class="jn-camino todos">${jnLinea(JN_ULT)}${JN_ETAPAS.map((e, i) => { const g = en(i); return `
      <div class="jn-n ${g.length ? 'ac' : 'pe'}" style="left:${JN_X[i]}%;--y:${jnY(i)}px" data-jn-grupo="${i}">
        <span class="jn-r">${g.length ? `<span class="jn-av">${g.slice(0, 4).map(l => jnAv(l.c.nombre)).join('')}${g.length > 4 ? `<i>+${g.length - 4}</i>` : ''}</span>` : ''}<b>${e.n}</b><em>${g.length ? `${g.length} cliente${g.length === 1 ? '' : 's'}` : 'nadie'}</em></span><span class="jn-c">${i + 1}</span></div>`; }).join('')}</div>` : ''}</section>
    <section class="se-s jn-tb" data-jn-todos>
      <div class="jn-f h"><span>Cliente</span><span>Camino</span><span>Etapa</span><span>Hecho</span><span>Lo que sigue</span></div>
      ${lista.map(({ c, E }) => `<button type="button" class="jn-f" data-jn-fila="${c.id}" onclick="jnElegir('${c.id}')">
        <span class="jn-q">${jnAv(c.nombre)}<b>${escapeHtml(c.nombre)}</b></span>
        <span class="jn-m" aria-hidden="true">${JN_ETAPAS.map((_, i) => `<i class="${i < E.va ? 'he' : i === E.va ? 'ac' : ''}"></i>`).join('')}</span>
        <span>${E.etapas[E.va].n}</span><span class="g">${E.etapas[E.va].hechos} de ${E.etapas[E.va].pasos.length}</span><span class="g">${E.sigue.length ? E.sigue[0].t : 'Todo al día'}</span></button>`).join('')}
    </section>`);
}

routes.journey = async () => {
  if (!_jn.datos) view.innerHTML = jnVista(jnCabeza(), '<section class="se-s"><p class="hj-nada">Leyendo el camino de tus clientes…</p></section>');
  await jnCargar();
  // El que avanzó solo queda guardado en su etapa nueva.
  const hoy = fmt.hoy();
  for (const c of (await db.clientes.list()).filter(x => x.estado !== 'finalizado')) {
    const va = jnEstado(c, _jn.datos[c.id] || {}, hoy).va;
    if (va > jnBase(c)) await jnGuardar(c, j => { j._etapa = va; });
  }
  await jnPintar();
};

// ── En el menú, después de Seguimiento ──────────────────────────────────
(function () {
  const base = document.querySelector('.nav-item[data-view="seguimiento"]');
  if (!base || document.querySelector('.nav-item[data-view="journey"]')) return;
  const btn = base.cloneNode(false);
  btn.dataset.view = 'journey'; btn.classList.remove('active'); btn.textContent = 'Journey';
  base.after(btn);
  btn.addEventListener('click', () => navigate('journey'));
})();

(function () {
  const s = document.createElement('style');
  s.textContent = `
  .jn-cli{display:flex;align-items:center;gap:10px 12px;flex-wrap:wrap;position:relative;z-index:6}.jn-cli>b{font-size:18px;font-weight:800;letter-spacing:-.01em}.jn-cli>.se-g{margin-left:6px}
  .jn-dos{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px 48px;align-items:start;margin-top:10px}.jn-dos .jn-it span{font-size:15.5px}.jn-dos small{font-size:14.5px}
  .jn-sel{position:relative;}.jn-sel summary{list-style:none;cursor:pointer}.jn-sel summary::-webkit-details-marker{display:none}
  .jn-pan{position:absolute;top:calc(100% + 8px);left:0;width:310px;background:rgba(255,255,255,.92);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);border:1px solid rgba(255,255,255,.8);border-radius:16px;padding:10px;box-shadow:0 2px 6px rgba(31,31,31,.08),0 24px 60px rgba(31,31,31,.24)}
  .jn-pan input{width:100%;height:40px;border:1px solid #D9D6CE;border-radius:10px;padding:0 12px !important;font-size:14.5px;background:#fff}.jn-pan>div{max-height:320px;overflow:auto;margin-top:6px}
  .jn-pan button{display:flex;justify-content:space-between;gap:10px;align-items:center;width:100%;border:0;background:none;text-align:left;padding:9px 10px;border-radius:10px;cursor:pointer;font:inherit}.jn-pan button[hidden]{display:none}.jn-pan button:hover{background:#F0EEE8}.jn-pan b{font-size:14.5px;color:#1F1F1F;font-weight:600}.jn-pan small{font-size:14px;color:#6E6A63}
  .jn-cam{position:relative;z-index:5}.jn-camino{position:relative;height:210px;max-width:1280px;margin:0 auto}
  .jn-linea{position:absolute;inset:0;width:100%;height:210px}.jn-linea path{fill:none;stroke-width:8;stroke-linecap:round}.jn-linea .he{stroke:#F2C94C}.jn-linea .pe{stroke:#DEDAD0;stroke-dasharray:.5 16}
  .jn-n{position:absolute;top:0;height:210px;width:150px;transform:translateX(-50%);border:0;background:none;padding:0;font:inherit;cursor:pointer}.todos .jn-n{cursor:default}
  .jn-c{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:19px;background:#fff;border:3px solid #DAD6CC;color:#6E6A63;transition:transform .16s,box-shadow .16s;flex:none}.jn-c svg{width:25px;height:25px}
  .jn-n .jn-c{position:absolute;left:50%;top:var(--y);transform:translate(-50%,-50%)}.jn-n:not(div):hover .jn-c,.jn-n[aria-expanded=true] .jn-c{transform:translate(-50%,-50%) scale(1.08)}
  .he .jn-c{background:#F2C94C;border-color:#F2C94C;color:#1F1F1F}.ac .jn-c{background:#1F1F1F;border-color:#1F1F1F;color:#fff;box-shadow:0 0 0 7px rgba(242,201,76,.45)}
  .jn-n:focus-visible{outline:none}.jn-n:focus-visible .jn-c{outline:3px solid #3C7BD6;outline-offset:3px}
  .jn-n .jn-r{position:absolute;left:0;right:0;bottom:calc(210px - var(--y) + 38px);text-align:center}.jn-r b{display:block;font-size:15.5px;font-weight:800;letter-spacing:-.01em;color:#1F1F1F;line-height:1.25}.pe .jn-r b{color:#6E6A63;font-weight:700}.jn-r em{display:block;font-style:normal;font-size:14px;font-weight:600;color:#6E6A63}
  .jn-av{display:flex;justify-content:center;margin-bottom:4px}.jn-av>*{margin-left:-6px;border:2px solid #fff}.jn-av i{flex:none;width:40px;height:40px;box-sizing:border-box;border-radius:50%;background:#1F1F1F;color:#fff;display:grid;place-items:center;font-style:normal;font-size:13px;font-weight:700}
  .jn-camino.todos,.todos .jn-linea,.todos .jn-n{height:210px}.todos{margin-top:18px}
  .jn-pop{position:absolute;top:196px;width:440px;max-width:100%;z-index:20;background:rgba(255,255,255,.82);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);border:1px solid rgba(255,255,255,.85);border-radius:20px;padding:18px;box-shadow:0 2px 6px rgba(31,31,31,.08),0 24px 60px rgba(31,31,31,.24),inset 0 1px 0 #fff}
  .jn-pop[hidden]{display:none}.jn-ph{display:flex;justify-content:space-between;align-items:baseline;gap:12px}.jn-ph h3{font-size:19px;font-weight:800;letter-spacing:-.02em;margin:0;color:#1F1F1F}.jn-ph b{font-size:14px;color:#6E6A63}.jn-pop p{color:#55534E;font-size:14px;margin:2px 0 6px}
  .jn-it{display:flex;align-items:center;gap:11px;width:calc(100% + 16px);margin:0 -8px;padding:8px;border:0;border-radius:10px;background:none;font:inherit;text-align:left;cursor:pointer}.jn-it:hover{background:rgba(31,31,31,.05)}.jn-it:focus-visible{outline:2px solid #3C7BD6}
  .jn-it i{width:22px;height:22px;border-radius:7px;border:2px solid #A9A59B;background:#fff;flex:none;display:grid;place-items:center;color:#fff}.jn-it i svg{width:15px;height:15px}.jn-it.ok i{background:#2F7A45;border-color:#2F7A45}
  .jn-it span{font-size:14.5px;font-weight:600;color:#1F1F1F;line-height:1.3}.jn-it.ok span{color:#6E6A63;font-weight:500}.jn-it small{margin-left:auto;padding-left:10px;font-size:14px;font-weight:600;color:#6E6A63;white-space:nowrap}.jn-it small.tu{color:#1F1F1F}
  .jn-pf{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
  .jn-f{display:grid;grid-template-columns:minmax(190px,1.2fr) minmax(130px,1fr) 130px 80px minmax(180px,1.4fr);gap:18px;align-items:center;width:100%;border:0;border-top:1px solid #E9E5DC !important;border-radius:0 !important;background:none;padding:11px 8px;font:inherit;font-size:15px;text-align:left;color:#1F1F1F;cursor:pointer}.jn-f:hover{background:rgba(31,31,31,.04)}.jn-f.h{border:0 !important;font-weight:700;font-size:14.5px;color:#6E6A63;cursor:default;background:none}.jn-f .g{color:#6E6A63}
  .jn-q{display:flex;align-items:center;gap:10px}.jn-m{display:flex;gap:4px}.jn-m i{height:8px;flex:1;border-radius:8px;background:#E6E3DA}.jn-m i.he{background:#F2C94C}.jn-m i.ac{background:#1F1F1F}
  .jn-lista{display:flex;flex-direction:column}.jn-l{position:relative;padding-bottom:18px}.jn-l:last-child{padding-bottom:0}.jn-l:not(:last-child)::before{content:'';position:absolute;left:21px;top:44px;bottom:0;width:4px;border-radius:4px;background:#E4E1D9}.jn-l.he::before{background:#F2C94C}
  .jn-lb{display:flex;align-items:center;gap:14px;width:100%;border:0;background:none;padding:0;font:inherit;text-align:left;cursor:pointer}.jn-l .jn-c{width:46px;height:46px;font-size:17px}.jn-pop.en{position:relative;top:0;width:auto;margin:12px 0 0 0;z-index:2;background:#fff;border-color:#EFECE5}
  @media (max-width:899px){.jn-dos{grid-template-columns:minmax(0,1fr)}.jn-pan{width:min(310px,calc(100vw - 60px))}.jn-f{grid-template-columns:1fr auto;gap:6px 12px}.jn-f.h,.jn-f .jn-m{display:none}.jn-f span:last-child{grid-column:1/-1}.jn-it{align-items:flex-start}.jn-it small{white-space:normal;text-align:right}}
  @media (prefers-reduced-motion:reduce){.jn-c{transition:none}}
  `;
  document.head.appendChild(s);
})();
