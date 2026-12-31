// =====================================================
// SEGUIMIENTO · PESTAÑAS, SELECTOR DE CLIENTE, LO CLAVE Y TIMELINE
// =====================================================
// · El cliente se elige DENTRO de la página: un botón con su nombre que abre
//   una pestaña con el buscador y la lista (Te toca / Al día / No activos).
// · Pestañas: Entrenamiento · Alimentación · Composición · Aprendizaje ·
//   Resumen. Cada bloque del seguimiento lleva `data-st-de` con las
//   pestañas donde sale; lo demás se oculta. Nada se borra.
// · Resumen: «Lo que has hablado» (Anotar) con el último toque, cuándo toca
//   el próximo y LO CLAVE de lo anotado (la IA lo resume: acciones, salud y
//   cosas por recordar; si no hay IA, se arma con reglas).
// · Timeline: un botón que abre, semana a semana, lo que hizo el cliente y lo
//   que tú le dijiste o le hiciste (toques, notas, mensajes, pedidos). Los
//   registros semanales viejos siguen guardados y se abren desde ahí.
// Carga DESPUÉS de seguimiento-semana.js, seguimiento-areas.js, anotar.js y
// centro-aprendizaje.js.
// =====================================================

// Seguimiento abre en Entrenamiento; Resumen va de último.
const ST_TABS = [['entreno', 'Entrenamiento'], ['comida', 'Alimentación'], ['composicion', 'Composición'], ['aprendizaje', 'Aprendizaje'], ['resumen', 'Resumen']];
let _stTab = 'entreno';
try { const t = localStorage.getItem('crm:segTab2'); if (ST_TABS.some(x => x[0] === t)) _stTab = t; } catch (e) { /* sin almacenamiento */ }
const _st = { clave: {}, aprend: {}, obs: null, t: null };

// Dónde sale cada bloque (lo que ya trae `data-st-de` desde app.js se respeta).
const ST_DE = [
  ['[data-an-seg]', 'resumen'], ['[data-aus-seg]', 'resumen'], ['[data-es-mes]', 'resumen'],
  ['[data-op-mejora]', 'entreno comida composicion'], ['[data-qt-seg]', 'resumen'], ['#sa-hoy', 'resumen'],
  ['[data-sa-cerrar]', 'resumen'], ['[data-seg-puntos]', 'resumen'],
  ['[data-sr-calendario]', 'entreno comida'], ['#sa-pedi', 'entreno'], ['#sa-fuerza', 'entreno'],
  ['[data-sr-macros]', 'comida'], ['#sa-comida', 'comida'], ['#sa-meta', 'comida'],
  ['#sa-composicion', 'composicion'],
  ['[data-st-aprendizaje]', 'aprendizaje'],
];

const stEsc = (s) => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s || ''));
const stCorte = (t, n) => { t = String(t || '').trim(); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t; };
const stNom = (c) => String((c && c.nombre) || '').split(/\s+/)[0];
const stDias = (a, b) => Math.round((Date.parse(String(b).slice(0, 10) + 'T12:00:00Z') - Date.parse(String(a).slice(0, 10) + 'T12:00:00Z')) / 864e5);
const ST_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const ST_DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const stCorta = (f) => { const d = new Date(String(f).slice(0, 10) + 'T12:00:00'); return `${ST_DIA[d.getDay()]} ${d.getDate()} ${ST_MES[d.getMonth()]}`; };
const stLunes = (f) => { const d = new Date(String(f).slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const stSumar = (f, n) => { const d = new Date(String(f).slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const stCaret = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

// ── Selector de cliente ─────────────────────────────────────────────────
window.stSelectorHTML = (cliente, listaHTML) => `
  <div class="st-sel" data-st-sel>
    <button type="button" class="st-sel-btn" data-st-sel-btn onclick="stSelToggle()" aria-expanded="${cliente ? 'false' : 'true'}">
      ${cliente && typeof helpers !== 'undefined' ? helpers.avatar(cliente.nombre, 8) : ''}
      <span class="st-sel-t"><small>Cliente</small><span class="st-sel-l"><b>${cliente ? stEsc(cliente.nombre) : 'Elige un cliente'}</b><span class="st-sel-toca" data-st-toca></span></span></span>
      <span class="st-sel-cambiar">Cambiar ${stCaret}</span>
    </button>
    <div class="st-sel-pan" data-st-sel-pan ${cliente ? 'hidden' : ''}>
      <input id="seg-buscar" class="st-sel-buscar" placeholder="Buscar cliente…" oninput="filtrarClientesSidebar(this.value)" autocomplete="off">
      <div id="seg-list" class="st-sel-lista scrollbar-thin">${listaHTML}</div>
    </div>
  </div>`;
window.stSelToggle = (abrir) => {
  const pan = document.querySelector('[data-st-sel-pan]'); if (!pan) return;
  const on = abrir == null ? pan.hidden : !!abrir;
  pan.hidden = !on;
  document.querySelector('[data-st-sel-btn]')?.setAttribute('aria-expanded', on ? 'true' : 'false');
  if (on) setTimeout(() => document.getElementById('seg-buscar')?.focus(), 30);
};
document.addEventListener('click', (e) => {
  const pan = document.querySelector('[data-st-sel-pan]');
  if (!pan || pan.hidden || !document.querySelector('[data-st-sel-btn]')) return;
  if (e.target.closest && e.target.closest('[data-st-sel]')) return;
  if (!_selectedClienteId) return;   // sin cliente elegido, la lista se queda abierta
  stSelToggle(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && _selectedClienteId) stSelToggle(false); });

// ── Pestañas ────────────────────────────────────────────────────────────
window.stTabsHTML = () => `
  <div class="st-tabs" data-st-tabs>
    <div class="st-tabs-l" role="tablist">
      ${ST_TABS.map(([k, t]) => `<button type="button" role="tab" class="st-tab${k === _stTab ? ' on' : ''}" data-st-tab-btn="${k}" onclick="stTab('${k}')">${t}</button>`).join('')}
    </div>
    <div class="st-tabs-r">
      <button type="button" class="st-tl" data-st-timeline onclick="stTimeline()">Timeline</button>
      <button type="button" class="st-sig" data-sa-siguiente onclick="saSiguiente(false)" title="Pasar al siguiente cliente que te toca">Siguiente</button>
      <span data-seg-controles><button type="button" class="st-tl" data-seg-mesa-btn onclick="segMesa(true)" title="Seguimiento a pantalla completa: clientes, su semana y los mensajes lado a lado (Esc para salir)">Mesa de trabajo</button></span>
    </div>
  </div>`;
window.stTab = (k) => {
  _stTab = k;
  try { localStorage.setItem('crm:segTab2', k); } catch (e) { /* sin almacenamiento */ }
  document.querySelectorAll('[data-st-tab-btn]').forEach(b => b.classList.toggle('on', b.dataset.stTabBtn === k));
  stEtiquetar();
};

function stEtiquetar() {
  const col = document.querySelector('[data-st-col]');
  if (!col) return;
  col.dataset.stTab = _stTab;
  const sem = col.querySelector('#seg-semana');
  if (sem && !sem.querySelector('[data-st-aprendizaje]')) sem.insertAdjacentHTML('beforeend', '<div class="es-card st-aprend" data-st-aprendizaje><div class="es-k">Aprendizaje</div><div class="es-vacio">Leyendo el Centro de Recursos…</div></div>');
  ST_DE.forEach(([sel, tabs]) => col.querySelectorAll(sel).forEach(el => { if (!el.dataset.stDe) el.dataset.stDe = tabs; }));
  // En Resumen, lo primero: lo que te ha dicho (con lo clave) y sus viajes.
  if (sem) {
    const ancla = sem.querySelector('[data-es-ultimo]') || sem.querySelector('.es-semh');
    // Uno detrás del otro. Solo se mueven si no están ya en orden: moverlos
    // siempre volvía a llamar a esta función, sin fin (20 veces por segundo).
    let tras = ancla;
    ['[data-an-seg]', '[data-aus-seg]'].forEach(q => { const el = sem.querySelector(':scope > ' + q); if (!el || !tras) return; if (tras.nextElementSibling !== el) tras.after(el); tras = el; });
  }
  // «Te toca · 17» en el botón del selector.
  const g = document.querySelector('[data-seg-grupo="Te toca"]'), toca = document.querySelector('[data-st-toca]');
  if (toca) { const n = g ? (g.textContent.match(/\d+/) || [])[0] : null; const t = n ? `Te toca · ${n}` : ''; if (toca.textContent !== t) toca.textContent = t; if (toca.hidden !== !n) toca.hidden = !n; }
  const c = typeof _sa !== 'undefined' ? _sa.cliente : null;
  if (c && String(c.id) === String(_selectedClienteId)) {
    const an = col.querySelector('[data-an-seg]');
    if (an && !an.querySelector('[data-st-clave]')) stClave(c, an);
    if (_stTab === 'aprendizaje') stAprendizaje(c);
  }
}
function stObservar() {
  const v = document.getElementById('view');
  if (!v || _st.obs) return;
  _st.obs = new MutationObserver(() => { clearTimeout(_st.t); _st.t = setTimeout(stEtiquetar, 40); });
  _st.obs.observe(v, { childList: true, subtree: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', stObservar); else stObservar();
setTimeout(stObservar, 1500);

// ── Lo clave de lo anotado + último toque ───────────────────────────────
async function stUltimoToque(c, notas) {
  let toq = [], msj = [];
  try { const r = await sb.from('toques_cliente').select('tipo, fecha, created_at').eq('cliente_id', c.id).order('created_at', { ascending: false }).limit(40); toq = r.error ? [] : (r.data || []); } catch (e) { /* sin tabla */ }
  try { msj = (typeof segHistorial === 'function' ? await segHistorial(c.id, 10) : []) || []; } catch (e) { /* nada */ }
  const tuyos = [
    ...toq.filter(x => x.tipo !== 'me_escribio').map(x => [x.fecha, 'le escribiste por WhatsApp']),
    ...(notas || []).map(x => [x.fecha, 'anotaste lo que hablaron']),
    ...msj.map(x => [x.fecha, x.origen === 'escrito' ? 'le escribiste' : 'seguimiento']),
  ].filter(x => x[0]).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  const suyo = toq.filter(x => x.tipo === 'me_escribio').map(x => x.fecha).sort().pop() || null;
  let ult = tuyos[0] || null;
  // El mismo «último toque» que dice Toques (cuenta todo: videos, respuestas…).
  try {
    const f = typeof tqUltimo === 'function' ? await tqUltimo(c.id) : undefined;
    if (f && (!ult || String(f).slice(0, 10) > String(ult[0]).slice(0, 10))) ult = [String(f).slice(0, 10), 'según Toques'];
  } catch (e) { /* nada */ }
  // Cada cuánto: las primeras 4 semanas, 2 veces por semana; después, 1.
  const hoy = fmt.hoy();
  const nuevo = c.fecha_inicio && stDias(c.fecha_inicio, hoy) < 28;
  const cada = nuevo ? 3 : 7;
  const prox = ult ? stSumar(ult[0], cada) : hoy;
  return { ult, suyo, prox, cada, nuevo, hoy };
}
function stClaveReglas(notas, tareas) {
  const hoy = fmt.hoy(), out = [];
  tareas.forEach(t => out.push({ tipo: 'accion', texto: String(t.descripcion || '').slice(0, 140) + (t.fecha_limite ? ` (para el ${stCorta(t.fecha_limite)})` : '') }));
  notas.filter(n => n.tipo === 'salud' && n.estado === 'abierto').forEach(n => out.push({ tipo: 'salud', texto: anCorto(n.texto, 120) }));
  notas.filter(n => n.tipo === 'viaje' && n.hasta && n.hasta >= hoy).forEach(n => out.push({ tipo: 'recordar', texto: `${anCorto(n.texto, 90)} (${stCorta(n.desde)} al ${stCorta(n.hasta)})` }));
  notas.filter(n => n.tipo === 'fijo' && n.estado === 'abierto').slice(0, 2).forEach(n => out.push({ tipo: 'recordar', texto: anCorto(n.texto, 110) }));
  return out.slice(0, 5);
}
async function stClave(c, an) {
  const caja = document.createElement('div');
  caja.className = 'st-clave'; caja.dataset.stClave = String(c.id);
  caja.innerHTML = '<div class="st-toque">Leyendo tus toques…</div>';
  const h = an.querySelector('.an-h');
  if (h) h.after(caja); else an.prepend(caja);
  const notas = (typeof anLeer === 'function' ? await anLeer(c.id) : []) || [];
  let tareas = [];
  try { const r = await sb.from('pendientes').select('id, descripcion, fecha_limite, estado, para').eq('cliente_id', c.id).eq('para', 'coach').eq('estado', 'abierto'); tareas = r.error ? [] : (r.data || []); } catch (e) { /* sin tabla */ }
  const T = await stUltimoToque(c, notas);
  if (!caja.isConnected) return;
  const nom = stEsc(stNom(c));
  const tocaHoy = T.prox <= T.hoy;
  caja.innerHTML = `
    <div class="st-toque" data-st-toque>
      <div><small>Último toque</small><b>${T.ult ? `${segHace(T.ult[0]).txt.replace(/^./, m => m.toUpperCase())}` : 'Sin toques'}</b><span>${T.ult ? `${stCorta(T.ult[0])} · ${T.ult[1]}` : 'Todavía no hay toques guardados'}</span></div>
      <div><small>Próximo toque</small><b class="${tocaHoy ? 'st-hoy' : ''}" data-st-proximo>${tocaHoy ? 'Te toca hoy' : stCorta(T.prox)}</b><span>${T.nuevo ? 'Primeras 4 semanas: 2 veces por semana' : 'Cliente estable: 1 vez por semana'}</span></div>
      ${T.suyo ? `<div><small>Te escribió</small><b>${segHace(T.suyo).txt.replace(/^./, m => m.toUpperCase())}</b><span>${stCorta(T.suyo)}</span></div>` : ''}
    </div>
    <div class="st-ck">Lo clave de ${nom}</div>
    <div data-st-clave-lista><div class="an-sub">Resumiendo lo que anotaste…</div></div>`;
  const recientes = notas.filter(n => stDias(n.fecha, T.hoy) <= 90).slice(0, 30);
  const firma = [...recientes.map(n => `${n.id}:${n.estado}`), ...tareas.map(t => t.id)].join('|');
  const lista = caja.querySelector('[data-st-clave-lista]');
  const pintar = (items, ia) => {
    if (!lista.isConnected) return;
    const ICO = { accion: ['Hacer', '#FDEBDD', '#B25E1E'], salud: ['Salud', '#FBE5E1', '#B2402B'], recordar: ['Recordar', '#E3EEFB', '#2F5FA6'] };
    lista.innerHTML = items.length
      ? `<ul class="st-cl">${items.map(x => { const t = ICO[x.tipo] || ICO.recordar; return `<li data-st-clave-item="${x.tipo}"><span class="st-cl-t" style="background:${t[1]};color:${t[2]}">${t[0]}</span>${stEsc(x.texto)}</li>`; }).join('')}</ul>
         <div class="st-cl-pie">${ia ? 'Resumido de lo que anotaste en los últimos 3 meses y de tus tareas abiertas.' : 'De tus tareas abiertas y lo que sigue abierto.'}</div>`
      : `<div class="an-sub">Nada pendiente. Cuando anotes lo que te dice ${nom}, aquí verás lo que tienes que hacer o recordar.</div>`;
  };
  if (!firma) return pintar([], false);
  const k = `crm:stClave:${c.id}`;
  try { const g = JSON.parse(localStorage.getItem(k) || 'null'); if (g && g.firma === firma) return pintar(g.clave, true); } catch (e) { /* nada */ }
  pintar(stClaveReglas(recientes, tareas), false);
  try {
    const r = await fetch('/api/coach-insight', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modo: 'clave', hoy: T.hoy, notas: recientes.map(n => ({ fecha: n.fecha, tipo: n.tipo, estado: n.estado, texto: n.texto })), tareas: tareas.map(t => ({ descripcion: t.descripcion, fecha_limite: t.fecha_limite })) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(j.clave)) return;
    try { localStorage.setItem(k, JSON.stringify({ firma, clave: j.clave })); } catch (e) { /* nada */ }
    pintar(j.clave, true);
  } catch (e) { /* se queda con las reglas */ }
}

// ── Aprendizaje ─────────────────────────────────────────────────────────
async function stAprendizaje(c) {
  const caja = document.querySelector('[data-st-aprendizaje]');
  if (!caja || caja.dataset.stCliente === String(c.id)) return;
  caja.dataset.stCliente = String(c.id);
  let lec = null;
  try { lec = typeof fetchLecturasCentro === 'function' ? await fetchLecturasCentro(c) : null; } catch (e) { lec = null; }
  if (!caja.isConnected) return;
  if (!lec || typeof apBloques !== 'function') { caja.innerHTML = '<div class="es-k">Aprendizaje</div><div class="es-vacio">No pude leer el Centro de Recursos.</div>'; return; }
  const bs = apBloques().map(b => ({ b, a: apAvanceBloque(lec, b) })).filter(x => x.a.total);
  const tot = apAvanceTotal(lec);
  _st.aprend[c.id] = bs.map(({ b, a }) => ({ k: b.k, label: b.label, falta: b.catalogo.filter(x => !a.ids.has(x.id)).map(x => x.title) }));
  caja.innerHTML = `
    <div class="es-k">Aprendizaje · lo que ha visto en el Centro</div>
    <div class="st-ap-tot"><b>${tot.pct} %</b><span>${tot.vistas} de ${tot.total} piezas${lec.ultima ? ` · última vez ${segHace(String(lec.ultima).slice(0, 10)).txt}` : ' · todavía no entra'}</span></div>
    ${bs.map(({ b, a }) => {
      const falta = b.catalogo.filter(x => !a.ids.has(x.id));
      return `<div class="st-ap" data-st-ap="${b.k}">
        <div class="st-ap-h"><b>${stEsc(b.label)}</b><span>${a.vistas} de ${a.total}</span></div>
        <div class="st-ap-bar"><i style="width:${a.pct}%"></i></div>
        ${falta.length ? `<div class="st-ap-f">Le falta: ${falta.slice(0, 4).map(x => stEsc(x.title)).join(' · ')}${falta.length > 4 ? ` y ${falta.length - 4} más` : ''}
          <button type="button" class="an-btn" onclick="stCopiarFalta('${c.id}', '${b.k}')">Copiar lo que le falta</button></div>` : '<div class="st-ap-f st-ap-ok">Lo vio todo</div>'}
      </div>`;
    }).join('')}`;
}
window.stCopiarFalta = async (id, k) => {
  const x = (_st.aprend[id] || []).find(y => y.k === k);
  if (!x) return;
  const c = typeof _sa !== 'undefined' && _sa.cliente ? _sa.cliente : {};
  const texto = `Hola ${stNom(c)}, te dejo lo que te falta ver de ${x.label} en el Centro de Recursos:\n${x.falta.map(t => `• ${t}`).join('\n')}`;
  try { await navigator.clipboard.writeText(texto); toast('Copiado. Pégalo en WhatsApp'); } catch (e) { toast('No pude copiar'); }
};

// ── Timeline semana a semana ────────────────────────────────────────────
window.stTimeline = async () => {
  const c = typeof _sa !== 'undefined' && _sa.cliente ? _sa.cliente : null;
  if (!c) return;
  openModal(modalShell(`Timeline · ${stEsc(c.nombre)}`, '<div data-st-tl><div class="es-vacio">Armando sus semanas…</div></div>', '<button class="btn btn-secondary" onclick="closeModal()">Cerrar</button>'));
  const segs = window._stSegs && String(window._stSegs.id) === String(c.id) ? window._stSegs.segs : [];
  const hoy = fmt.hoy(), desde = stSumar(stLunes(hoy), -7 * 15);
  const leer = async (q) => { try { const r = await q; return r.error ? [] : (r.data || []); } catch (e) { return []; } };
  const [toq, msj, ped, notas] = await Promise.all([
    leer(sb.from('toques_cliente').select('tipo, fecha').eq('cliente_id', c.id).gte('fecha', desde)),
    leer(sb.from('seguimiento_mensajes').select('fecha, origen, titulo, texto').eq('cliente_id', c.id).gte('fecha', desde)),
    leer(sb.from('seguimiento_pedidos').select('fecha, tipo, texto, estado').eq('cliente_id', c.id).gte('fecha', desde)),
    typeof anLeer === 'function' ? anLeer(c.id).then(x => x || []) : [],
  ]);
  const caja = document.querySelector('[data-st-tl]');
  if (!caja) return;
  const semanas = [];
  for (let l = stLunes(hoy); l >= desde; l = stSumar(l, -7)) semanas.push(l);
  const enSem = (l, f) => f && String(f).slice(0, 10) >= l && String(f).slice(0, 10) <= stSumar(l, 6);
  const seg = (l) => segs.find(s => String(s.semana || '').slice(0, 10) === l || (s.semana && enSem(l, s.semana))) || null;
  const pct = (v) => (v == null ? null : Math.round(Number(v)));
  const filas = semanas.map(l => {
    const s = seg(l);
    const ent = s ? pct(s.score_entreno ?? (s.adherencia_entreno != null ? s.adherencia_entreno * 10 : null)) : null;
    const com = s ? pct(s.score_alim_metas ?? (s.adherencia_alimentacion != null ? s.adherencia_alimentacion * 10 : null)) : null;
    const wa = toq.filter(x => x.tipo !== 'me_escribio' && enSem(l, x.fecha)).length;
    const me = toq.filter(x => x.tipo === 'me_escribio' && enSem(l, x.fecha)).length;
    const ns = notas.filter(n => enSem(l, n.fecha));
    const ms = msj.filter(m => enSem(l, m.fecha) && m.origen !== 'nota');
    const ps = ped.filter(p => enSem(l, p.fecha));
    const chips = [
      wa ? `WhatsApp ×${wa}` : null, me ? `Te escribió ×${me}` : null, ns.length ? `Anotaste ×${ns.length}` : null,
      ms.length ? `Mensajes ×${ms.length}` : null, ps.length ? `Le pediste ×${ps.length}` : null,
    ].filter(Boolean);
    const nada = ent == null && com == null && !chips.length;
    const barra = (lab, v, col) => `<div class="st-tl-b"><span>${lab}</span><div><i style="width:${v || 0}%;background:${col}"></i></div><em>${v == null ? '—' : v + ' %'}</em></div>`;
    const detalle = [
      ...ns.slice(0, 2).map(n => `<li><span>Anotaste</span>${stEsc(anCorto(n.texto, 110))}</li>`),
      ...ps.slice(0, 2).map(p => `<li><span>Le pediste</span>${stEsc(stCorte(p.texto, 110))}${p.estado === 'cumplido' ? ' · cumplió' : ''}</li>`),
      ...ms.slice(0, 1).map(m => `<li><span>${stEsc(m.titulo || 'Mensaje')}</span>${stEsc(stCorte(m.texto, 110))}</li>`),
    ];
    return `<div class="st-tl-sem${nada ? ' vacia' : ''}" data-st-tl-sem="${l}">
      <div class="st-tl-h"><b>${stCorta(l).replace(/^\S+ /, '')} – ${stCorta(stSumar(l, 6)).replace(/^\S+ /, '')}</b>${s ? `<button type="button" class="st-tl-ver" onclick="closeModal(); editarSeguimiento('${s.id}')">Ver registro</button>` : ''}</div>
      ${nada ? '<div class="st-tl-nada">Sin datos ni toques</div>' : `
      <div class="st-tl-g">
        <div class="st-tl-hizo"><small>Hizo</small>${barra('Entreno', ent, '#3C7BD6')}${barra('Comida', com, '#EE8434')}</div>
        <div class="st-tl-tu"><small>Tú</small>${chips.length ? `<div class="st-tl-chips">${chips.map(x => `<span>${x}</span>`).join('')}</div>` : '<div class="st-tl-nada">Sin toques esa semana</div>'}
          ${detalle.length ? `<ul class="st-tl-d">${detalle.join('')}</ul>` : ''}</div>
      </div>`}
    </div>`;
  });
  caja.innerHTML = `<div class="st-tl-pie">Las últimas 16 semanas. «Hizo»: su entreno y su comida de esa semana. «Tú»: tus toques, lo que anotaste, tus mensajes y lo que le pediste.</div>${filas.join('')}`;
};

// ── Estilos ─────────────────────────────────────────────────────────────
(function () {
  if (document.getElementById('st-css')) return;
  const s = document.createElement('style');
  s.id = 'st-css';
  const ocultar = ST_TABS.map(([k]) => `[data-st-col][data-st-tab="${k}"] [data-st-de]:not([data-st-de~="${k}"])`).join(',\n');
  s.textContent = `
  ${ocultar}{display:none!important}
  [data-st-col] [data-es-mensajes],[data-st-col] [data-sa-caja]{display:none!important}
  [data-st-col][data-st-tab="entreno"] .sr-top{grid-template-columns:1fr!important}
  [data-st-col][data-st-tab="entreno"] [data-op-cat="comida"],[data-st-col][data-st-tab="entreno"] [data-op-cat="cuerpo"],
  [data-st-col][data-st-tab="comida"] [data-op-cat="entreno"],[data-st-col][data-st-tab="comida"] [data-op-cat="actividad"],[data-st-col][data-st-tab="comida"] [data-op-cat="cuerpo"],
  [data-st-col][data-st-tab="composicion"] [data-op-cat="entreno"],[data-st-col][data-st-tab="composicion"] [data-op-cat="actividad"],[data-st-col][data-st-tab="composicion"] [data-op-cat="comida"]{display:none!important}
  [data-st-col][data-st-tab="entreno"] [data-es-comida],[data-st-col][data-st-tab="entreno"] [data-sr-adh^="Comida"],[data-st-col][data-st-tab="entreno"] .es-fila:has(> .es-d[class*="es-k-"]){display:none!important}
  [data-st-col][data-st-tab="comida"] [data-es-fuerza],[data-st-col][data-st-tab="comida"] [data-es-cardio],[data-st-col][data-st-tab="comida"] [data-sr-adh="Entrenamiento"],[data-st-col][data-st-tab="comida"] [data-sr-adh="Cardio"],[data-st-col][data-st-tab="comida"] [data-sr-intensidad],[data-st-col][data-st-tab="comida"] .es-fila:has(> .es-d[class*="es-f-"]),[data-st-col][data-st-tab="comida"] .es-fila:has(> .es-d[class*="es-c-"]){display:none!important}
  .st-sel{position:relative}
  .st-sel-btn{display:flex;align-items:center;gap:12px;width:100%;background:#fff;border:1px solid #E6E3DC;border-radius:16px;padding:10px 14px;font:inherit;cursor:pointer;text-align:left}
  .st-sel-btn:hover{border-color:#CFCBC2}
  .st-sel-t{display:flex;flex-direction:column;min-width:0;flex:1}
  .st-sel-t small{font-size:11px;color:#65676D;font-weight:600}
  .st-sel-t b{font-size:15px;color:#1F1F1F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .st-sel-toca{font-size:12px;font-weight:700;color:#B25E1E;background:#FDEBDD;border-radius:999px;padding:3px 10px;white-space:nowrap}
  .st-sel-cambiar{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:#1F1F1F;background:#F3F1EB;border-radius:999px;padding:6px 12px;white-space:nowrap}
  .st-sel-pan{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:40;background:#fff;border:1px solid #E6E3DC;border-radius:16px;box-shadow:0 18px 40px rgba(30,30,20,.16);padding:10px;max-width:520px}
  .st-sel-pan[hidden]{display:none}
  .st-sel-buscar{width:100%;margin-bottom:8px}
  .st-sel-lista{max-height:min(60vh,520px);overflow:auto}
  .st-sel-lista .seg-li-grp{font-size:11px;font-weight:800;color:#65676D;text-transform:uppercase;letter-spacing:.04em;padding:10px 6px 4px}
  .st-tabs{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;position:sticky;top:0;z-index:20;background:var(--o-fondo,#F7F6F2);padding:6px 0}
  .st-tabs-l{display:flex;gap:4px;background:#ECE9E2;border-radius:999px;padding:4px;flex-wrap:wrap}
  .st-tab{border:0;background:transparent;border-radius:999px;padding:7px 14px;font:inherit;font-size:13.5px;font-weight:700;color:#55565B;cursor:pointer}
  .st-tab.on{background:#1F1F1F;color:#fff}
  .st-tabs-r{display:flex;gap:6px}
  .st-tl,.st-sig{border:1px solid #DAD6CD;background:#fff;border-radius:999px;padding:7px 14px;font:inherit;font-size:13px;font-weight:700;color:#1F1F1F;cursor:pointer;white-space:nowrap}
  .st-sig{background:#1F1F1F;color:#fff;border-color:#1F1F1F}
  .st-clave{margin:6px 0 10px}
  .st-toque{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;font-size:13px;color:#7A7A7A}
  .st-toque>div{background:#F7F6F2;border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
  .st-toque small{font-size:11px;font-weight:700;color:#65676D}
  .st-toque b{font-size:15px;color:#1F1F1F}
  .st-toque b.st-hoy{color:#C9672B}
  .st-toque span{font-size:12px}
  .st-ck{font-size:12px;font-weight:800;color:#65676D;margin:12px 0 4px}
  .st-cl{list-style:none;margin:0;padding:0}
  .st-cl li{display:flex;align-items:flex-start;gap:8px;padding:6px 0;border-bottom:1px solid #F1EEE8;font-size:14px;color:#1F1F1F}
  .st-cl-t{flex:none;font-size:11px;font-weight:800;border-radius:999px;padding:2px 8px;margin-top:1px}
  .st-cl-pie{font-size:11.5px;color:#65676D;margin-top:6px}
  .st-aprend .st-ap-tot{display:flex;align-items:baseline;gap:8px;margin:4px 0 10px}
  .st-ap-tot b{font-size:22px}
  .st-ap-tot span{font-size:13px;color:#7A7A7A}
  .st-ap{padding:8px 0;border-top:1px solid #F1EEE8}
  .st-ap-h{display:flex;justify-content:space-between;font-size:14px}
  .st-ap-h span{color:#7A7A7A;font-size:13px}
  .st-ap-bar{height:6px;background:#EEEBE4;border-radius:99px;margin:6px 0;overflow:hidden}
  .st-ap-bar i{display:block;height:100%;background:#46965A;border-radius:99px}
  .st-ap-f{font-size:12.5px;color:#55565B;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
  .st-ap-ok{color:#2F7F45;font-weight:700}
  .st-tl-pie{font-size:12.5px;color:#7A7A7A;margin-bottom:10px}
  .st-tl-sem{border:1px solid #EEEBE4;border-radius:14px;padding:10px 12px;margin-bottom:8px}
  .st-tl-sem.vacia{padding:7px 12px;background:#FBFAF7}
  .st-tl-h{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px}
  .st-tl-ver{border:0;background:#F1EFE9;border-radius:999px;padding:3px 10px;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
  .st-tl-g{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:14px;margin-top:6px}
  .st-tl-g small{display:block;font-size:11px;font-weight:800;color:#65676D;margin-bottom:4px}
  .st-tl-b{display:grid;grid-template-columns:62px 1fr 42px;align-items:center;gap:6px;font-size:12.5px;color:#55565B;margin:3px 0}
  .st-tl-b>div{height:6px;background:#EEEBE4;border-radius:99px;overflow:hidden}
  .st-tl-b i{display:block;height:100%;border-radius:99px}
  .st-tl-b em{font-style:normal;text-align:right;font-weight:700;color:#1F1F1F}
  .st-tl-chips{display:flex;flex-wrap:wrap;gap:4px}
  .st-tl-chips span{font-size:12px;font-weight:700;background:#F3F1EB;border-radius:999px;padding:2px 9px;color:#1F1F1F}
  .st-tl-d{list-style:none;margin:6px 0 0;padding:0;font-size:12.5px;color:#1F1F1F}
  .st-tl-d li{padding:2px 0}
  .st-tl-d span{font-weight:700;color:#65676D;margin-right:6px}
  .st-tl-nada{font-size:12.5px;color:#65676D}
  @media (max-width:640px){.st-tl-g{grid-template-columns:1fr}.st-sel-cambiar{display:none}}
  @media (max-width:760px){[data-st-col]{padding-bottom:110px}}`;
  document.head.appendChild(s);
})();

// ── Rutinas: en Seguimiento solo se miran; se construyen en Rutinas ─────
async function stLeerRutinas(c) {
  const hoy = fmt.hoy();
  let fases = [], ruts = [];
  try { const r = await sb.from('fases').select('*').eq('cliente_id', c.id); fases = (r.data || []).filter(f => f.estado !== 'archivada' && f.fecha_inicio); } catch (e) { /* nada */ }
  const fin = (f) => (f.semanas ? stSumar(f.fecha_inicio, faseDias(f) - 1) : null);
  const fase = fases.find(f => f.fecha_inicio <= hoy && (!fin(f) || fin(f) >= hoy) && f.estado !== 'borrador')
    || fases.slice().sort((a, b) => String(b.fecha_inicio).localeCompare(String(a.fecha_inicio)))[0] || null;
  if (fase) { try { const r = await sb.from('rutinas').select('*').eq('fase_id', fase.id); ruts = (r.data || []).filter(x => !x.archivada); } catch (e) { /* nada */ } }
  const semana = fase ? Math.floor(stDias(fase.fecha_inicio, hoy) / 7) + 1 : null;
  return { fase, fin: fase ? fin(fase) : null, ruts, semana };
}
function stRutinasHTML(c, R) {
  const nom = stEsc(stNom(c));
  return `<div class="st-rut-h"><div><b>Rutinas de ${nom}</b><span>${R.fase ? `${stEsc(R.fase.nombre || 'Ciclo')}${R.fase.semanas ? ` · semana ${Math.max(1, Math.min(R.semana, R.fase.semanas))} de ${R.fase.semanas}` : ''}${R.fin ? ` · hasta el ${stCorta(R.fin)}` : ''}` : 'Sin ciclo armado'}</span></div>
      <button type="button" class="btn btn-primary btn-sm" data-st-ver-rutinas onclick="verEntrenamientoCliente('${c.id}')">Ver / editar rutinas</button></div>
    ${R.ruts.length ? `<div class="st-rut-l">${R.ruts.map(r => `<span>${stEsc(r.nombre || 'Rutina')}</span>`).join('')}</div>` : '<div class="an-sub">Todavía no tiene rutinas en este ciclo.</div>'}`;
}
async function stPintarRutinas(c, caja) {
  caja.dataset.stCliente = String(c.id);
  const R = await stLeerRutinas(c);
  if (caja.isConnected) caja.innerHTML = stRutinasHTML(c, R);
}
// En la pestaña Entrenamiento, arriba.
(function () {
  const base = stEtiquetar;
  stEtiquetar = function () {
    base();
    const col = document.querySelector('[data-st-col]');
    const sem = col && col.querySelector('#seg-semana');
    const c = typeof _sa !== 'undefined' ? _sa.cliente : null;
    if (!sem || !c || String(c.id) !== String(_selectedClienteId)) return;
    let caja = sem.querySelector('[data-st-rutinas]');
    if (!caja) {
      sem.querySelector('.sr-top')?.insertAdjacentHTML('beforebegin', '<div class="es-card st-rut" data-st-rutinas data-st-de="entreno"><div class="es-vacio">Leyendo sus rutinas…</div></div>');
      caja = sem.querySelector('[data-st-rutinas]');
    }
    if (caja && caja.dataset.stCliente !== String(c.id)) stPintarRutinas(c, caja);
  };
})();
// En la doble pantalla, «Entrenamiento» ya no trae el constructor: el resumen
// de sus rutinas y el botón para ir a Rutinas.
(function () {
  if (typeof segPintarPanel !== 'function') return;
  const base = segPintarPanel;
  window.segPintarPanel = async function () {
    if (typeof _split === 'undefined' || _split.panel !== 'entrenamiento') return base.apply(this, arguments);
    const col = VIEW_ROOT.querySelector('#split-b');
    if (!col) return;
    const c = (_segDataCache?.clientes || []).find(x => x.id === _selectedClienteId);
    col.innerHTML = `
      <div class="split-bar">
        <div class="split-tabs">${SPLIT_PANELES.map(([id, lab]) => `<button class="chip ${_split.panel === id ? 'active' : ''}" onclick="splitPanel('${id}')">${lab}</button>`).join('')}</div>
        <button class="split-x" onclick="splitCerrar()" title="Cerrar la doble pantalla">✕</button>
      </div>
      <div id="split-body">${c ? '<div class="es-card st-rut" data-st-rutinas-panel><div class="es-vacio">Leyendo sus rutinas…</div></div>' : '<div class="card text-sm text-slate-500">Elige un cliente.</div>'}</div>`;
    const caja = col.querySelector('[data-st-rutinas-panel]');
    if (c && caja) stPintarRutinas(c, caja);
  };
})();
(function () {
  const s = document.createElement('style');
  s.textContent = `
  .st-rut{margin-bottom:12px}
  .st-rut-h{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
  .st-rut-h>div{display:flex;flex-direction:column;gap:2px}
  .st-rut-h b{font-size:16px}
  .st-rut-h span{font-size:13px;color:#7A7A7A}
  .st-rut-l{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
  .st-rut-l span{font-size:13px;font-weight:700;background:#F3F1EB;border-radius:999px;padding:4px 12px}`;
  document.head.appendChild(s);
})();

// ── Calendarios: el de entrenamiento (el mismo de Rutinas) y el de comida ─
// Entrenamiento: el calendario del ciclo, completo y con lo mismo que en
// Rutinas (mover, poner, quitar). Alimentación: el mes con cada día contra
// su meta, en colores (el de Alimentación → Calendario).
async function stPintarCalEntreno(c) {
  const caja = document.querySelector('[data-st-entcal]');
  if (!caja || typeof entDb === 'undefined' || typeof entPintarCalendario !== 'function') return;
  caja.dataset.stCliente = String(c.id);
  try {
    const fases = await entDb.fases(c.id);
    const rpf = {};
    await Promise.all(fases.map(async f => { rpf[f.id] = await entDb.rutinasDeFase(f.id); }));
    if (_ent.clienteId !== c.id || !fases.some(f => f.id === _ent.faseId)) {
      _ent.faseId = ((typeof entCicloVigente === 'function' ? entCicloVigente(fases) : null) || fases.find(f => f.estado === 'activa') || fases[fases.length - 1])?.id || null;
      _ent.mes = null;
    }
    _ent.clienteId = c.id; _ent.tab = 'clientes'; _ent.rutinaId = null;
    const fase = fases.find(f => f.id === _ent.faseId) || null;
    const rutinas = fase ? (rpf[fase.id] || []) : [];
    Object.assign(_ent, { fasesCliente: fases, fases, faseCache: fase, rutinasCache: rutinas, rutinasPorFase: rpf });
    if (!caja.isConnected) return;
    if (!fase) { caja.innerHTML = '<div class="es-card"><div class="es-vacio">Todavía no tiene un ciclo. Ármalo en Rutinas.</div></div>'; return; }
    const ejs = await entDb.ejerciciosDeRutinas(rutinas.map(r => r.id));
    if (!caja.isConnected) return;
    caja.innerHTML = '<div id="ent-cal"></div>';
    await entPintarCalendario(c, fase, rutinas, ejs);
  } catch (e) {
    if (caja.isConnected) caja.innerHTML = '<div class="es-card"><div class="es-vacio">No pude leer su calendario.</div></div>';
  }
}
function stCalComidaHTML() {
  const x = _st.comida;
  if (!x || typeof npVistaCalendario !== 'function') return '';
  const antes = _np.mesAncla;
  _np.mesAncla = x.mes;
  try { return npVistaCalendario(null, x.d); } finally { _np.mesAncla = antes; }
}
async function stPintarCalComida(c) {
  const caja = document.querySelector('[data-st-comcal]');
  if (!caja) return;
  caja.dataset.stCliente = String(c.id);
  caja.innerHTML = '<div class="es-card"><div class="es-vacio">Leyendo su comida del mes…</div></div>';
  let d = null;
  try { d = typeof getMealtrackerDataMerged === 'function' ? await getMealtrackerDataMerged(c) : null; } catch (e) { d = null; }
  if (!caja.isConnected) return;
  if (!d) { caja.innerHTML = '<div class="es-card"><div class="es-vacio">No pude leer su comida del Mealtracker.</div></div>'; return; }
  _st.comida = { id: c.id, d, mes: (_st.comida && _st.comida.id === c.id && _st.comida.mes) || fmt.hoy().slice(0, 7) };
  caja.innerHTML = stCalComidaHTML();
}
(function () {
  // Los repintados del calendario de Rutinas (mover, cambiar de mes…) llaman
  // a entVistaClientes: en Seguimiento se repinta solo el calendario.
  if (typeof entVistaClientes === 'function') {
    const base = entVistaClientes;
    window.entVistaClientes = async function () {
      const caja = !document.getElementById('ent-body') && document.querySelector('[data-st-entcal]');
      const c = typeof _sa !== 'undefined' ? _sa.cliente : null;
      if (caja && c) return stPintarCalEntreno(c);
      return base.apply(this, arguments);
    };
  }
  // Las flechas del mes y abrir un día, en el calendario de comida de aquí.
  if (typeof window.npMesNav === 'function') {
    const base = window.npMesNav;
    window.npMesNav = (delta) => {
      const caja = document.querySelector('[data-st-comcal]');
      if (caja && _st.comida && typeof npMesShift === 'function') { _st.comida.mes = npMesShift(_st.comida.mes, delta); caja.innerHTML = stCalComidaHTML(); return; }
      return base(delta);
    };
  }
  if (typeof window.npAbrirDia === 'function') {
    const base = window.npAbrirDia;
    window.npAbrirDia = (fecha) => {
      if (!document.querySelector('[data-st-comcal]') || !_st.comida) return base(fecha);
      const antes = _nut.data;
      _nut.data = _st.comida.d;
      try { return base(fecha); } finally { _nut.data = antes; }
    };
  }
  // Ponerlos en su pestaña y pintarlos al abrirla.
  const etiq = stEtiquetar;
  stEtiquetar = function () {
    etiq();
    const sem = document.querySelector('[data-st-col] #seg-semana');
    const c = typeof _sa !== 'undefined' ? _sa.cliente : null;
    if (!sem || !c || String(c.id) !== String(_selectedClienteId)) return;
    if (!sem.querySelector('[data-st-entcal]')) sem.querySelector('[data-st-rutinas]')?.insertAdjacentHTML('afterend', '<div class="st-cal" data-st-entcal data-st-de="entreno"></div>');
    if (!sem.querySelector('[data-st-comcal]')) sem.querySelector('.sr-top')?.insertAdjacentHTML('afterend', '<div class="st-cal" data-st-comcal data-st-de="comida"></div>');
    const ent = sem.querySelector('[data-st-entcal]'), com = sem.querySelector('[data-st-comcal]');
    if (_stTab === 'entreno' && ent && ent.dataset.stCliente !== String(c.id)) stPintarCalEntreno(c);
    if (_stTab === 'comida' && com && com.dataset.stCliente !== String(c.id)) stPintarCalComida(c);
  };
})();
