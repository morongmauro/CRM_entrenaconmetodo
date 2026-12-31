// =====================================================
// TOQUES · ENTRENAMIENTO, ALIMENTACIÓN Y APRENDIZAJE (columnas + pestaña)
// =====================================================
// En la tabla de Toques, tres columnas de cómo va cada cliente esta semana y
// lo que le has tocado de cada tema:
//   · Entrenamiento: entrenos hechos de los planeados, cardio, esfuerzo, y
//     lo último que le dijiste de fuerza, adherencia y técnica.
//   · Alimentación: días que registró, calorías y proteína contra su meta, y
//     lo último que le dijiste de registro y de calorías y macros.
//   · Aprendizaje: la celda de cápsulas de siempre (capCelda) más lo que leyó
//     esta semana.
// Tocar una celda abre a la derecha una PESTAÑA con las tres partes, para ver
// el detalle y gestionar desde ahí:
//   · Alimentación: la semana día por día (calorías contra la meta); tocar un
//     día muestra lo que comió; calorías y macros contra su meta; el agente
//     de meta; y «Ver análisis completo» (Nutrición, con sus gráficas).
//   · Entrenamiento: la semana día por día (fuerza y cardio), esfuerzo de sus
//     últimas sesiones, pesos y repeticiones contra la vez anterior (con la
//     foto de cada ejercicio: tocarla abre su ficha con el video) y
//     «Ver todo en Entrenamiento».
//   · Aprendizaje: lo leído esta semana y en total, lo que le enviaste y si lo
//     leyó, y enviarle otra.
// Abajo de cada parte: lo que le has dicho de ese tema y «Qué tocar».
//
// Los datos son los mismos de Seguimiento (esSemanaDe / esLeer) y de
// Nutrición (getMealtrackerDataMerged / analizarNutricionSemana): nada nuevo
// en la base. Las celdas se llenan de a poco (3 clientes a la vez) para que
// la tabla salga de una.
//
// Va DESPUÉS de toques.js, que-tocar.js, capsulas-toques.js,
// seguimiento-semana.js, seguimiento-areas.js y meta-agente.js.
// =====================================================

const _tp = { clientes: new Map(), S: {}, cola: [], activos: 0, lunes: null, abierto: null, tab: 'comida', dia: null, comida: {}, D: {} };
const TP_TEMAS = { entreno: ['fuerza', 'adherencia', 'tecnica'], comida: ['registro', 'macros'] };
const TP_L = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const tpNum = (x) => String(Math.round(Number(x) * 10) / 10).replace('.', ',');
const tpPct = (x) => (x == null ? null : Math.round(x * 100));

// Lo que le has dicho de unos temas (de que-tocar.js), en filas cortas.
function tpTemasHTML(id, temas, { largo = false } = {}) {
  if (typeof qtDe !== 'function' || typeof _qt === 'undefined' || !_qt.datos) return '';
  const hoy = fmt.hoy();
  let R;
  try { R = qtResumen(qtEventos(qtDe(id)), hoy); } catch (e) { return ''; }
  if (!largo) {
    const corto = { registro: 'Registro', macros: 'Macros' };
    return temas.map(k => {
      const r = R[k], d = r && r.ult ? qtEntre(r.ult.fecha, hoy) : null;
      return `<div class="tq-d tp-tema"><span>${corto[k] || (QT_NOM[k] ? QT_NOM[k].corto : k)}</span><b>${d == null ? 'nunca' : `${QT_ACC[r.ult.accion][0].toLowerCase()} ${d <= 0 ? 'hoy' : `hace ${d} d`}`}</b></div>`;
    }).join('');
  }
  return temas.map(k => {
    const r = R[k], nom = QT_NOM[k] ? QT_NOM[k][largo ? 'largo' : 'corto'] : k;
    const x = r && r.ult ? qtChip(r.ult.accion, ` · ${qtEntre(r.ult.fecha, hoy) <= 0 ? 'hoy' : `${qtEntre(r.ult.fecha, hoy)} d`}`) : '<span class="qt-nunca">Nunca</span>';
    const frase = largo && r && r.ult && r.ult.frag ? `<div class="tp-frase">«${escapeHtml(String(r.ult.frag).slice(0, 110))}» · ${qtCorta(r.ult.fecha)}</div>` : '';
    return `<div class="tp-tema"><span>${nom}</span>${x}</div>${frase}`;
  }).join('');
}

// ── Celdas (se llenan solas) ─────────────────────────────────────────────
function tpCelda(f, tipo, D) {
  if (f.estado === 'pausa') return '<span class="tq-cero">—</span>';
  _tp.clientes.set(String(f.c.id), f.c);
  _tp.lunes = D.lunes;
  return `<div class="tp-cel" data-tp-cel="${tipo}" data-tp-id="${f.c.id}"><span class="tq-sub">Leyendo…</span></div>`;
}
// Lo primero de cada celda: el aro (cuánto lleva) y una frase que concluye.
function tqAro(p, color, txt) {
  const L = 2 * Math.PI * 21, v = Math.max(0, Math.min(1, p || 0));
  return `<svg class="tq-aro" width="48" height="48" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="none" stroke="#E9E6DF" stroke-width="5.5"/>${v > 0 ? `<circle cx="24" cy="24" r="21" fill="none" stroke="${color}" stroke-width="5.5" stroke-linecap="round" stroke-dasharray="${(L * v).toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 24 24)"/>` : ''}<text x="24" y="28.8" text-anchor="middle" font-size="${String(txt).length > 3 ? 12 : 14}" font-weight="800" fill="#1F1F1F">${txt}</text></svg>`;
}
const tqTop = (aro, titulo, sub) => `<div class="tq-i">${aro}<div><b class="tq-h">${titulo}</b>${sub ? `<span class="tq-hs">${sub}</span>` : ''}</div></div>`;
const tqDato = (nom, val, attrs = '') => `<div class="tq-d" ${attrs}><span>${nom}</span><b>${val}</b></div>`;
const TP_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const tpDiaN = (f) => (new Date(f + 'T12:00:00Z').getUTCDay() + 6) % 7;
const TP_VER = '<button type="button" class="tp-ver tp-gest">Gestionar</button>';
function tpFraseEntreno(F, pct) {
  if (F.abierta) return `Empezó ${F.abierta === fmt.hoy() ? 'hoy' : `el ${TP_DIA[tpDiaN(F.abierta)]}`}, sin terminar`;
  const fal = [...new Set((F.faltaron || []).map(x => tpDiaN(x.f)))];
  if (fal.length === 1) return `Faltó el ${TP_DIA[fal[0]]}`;
  if (fal.length) return `Faltó ${fal.map(d => TP_DIA[d].slice(0, 3)).join(', ')}`;
  if (!F.plan) return F.hechas ? 'Entrenó' : 'Sin rutinas aún';
  return pct >= 1 ? 'Cumplió todo' : F.hechas ? 'Va al día' : 'Sin faltas aún';
}
const tpFraseComida = (dias, pct) => (!dias ? 'No ha registrado' : pct >= 1 ? 'Registra todo' : pct >= 0.8 ? 'Registra casi todo' : pct >= 0.5 ? 'Registra a medias' : 'Registra poco');
function tpBarra(pct, color) { return `<div class="tp-bar"><i style="width:${Math.max(3, Math.min(100, pct || 0))}%;background:${color}"></i></div>`; }
function tpCeldaEntrenoHTML(id, S) {
  if (!S) return '<span class="tq-sub">Sin datos</span>';
  const F = S.F || {}, C = S.C || {};
  const pct = F.plan ? F.hechas / F.plan : null;
  const color = pct == null ? '#B9B6AF' : pct >= 0.8 ? '#3C7BD6' : pct >= 0.5 ? '#F2C94C' : '#D9483B';
  return tqTop(tqAro(pct || 0, color, `${F.hechas || 0}${F.plan ? `/${F.plan}` : ''}`), tpFraseEntreno(F, pct), F.plan || F.hechas ? `${F.hechas || 0}${F.plan ? ` de ${F.plan}` : ''} entreno${(F.plan || F.hechas) === 1 ? '' : 's'}` : '')
    + (C.plan ? tqDato('Cardio', `${C.hechos} de ${C.plan}`) : '') + (S.rpe ? tqDato('Esfuerzo', tpNum(S.rpe.prom)) : '')
    + tpTemasHTML(id, TP_TEMAS.entreno) + TP_VER;
}
function tpCeldaComidaHTML(id, S) {
  const K = S && S.K;
  if (!K) return tqTop(tqAro(0, '#B9B6AF', '–'), 'Sin datos de su app') + tpTemasHTML(id, TP_TEMAS.comida) + TP_VER;
  const base = K.base || 0, pctReg = base ? K.dias / base : 0;
  const color = pctReg >= 0.8 ? '#46965A' : pctReg >= 0.5 ? '#F2C94C' : '#D9483B';
  const mk = K.macros && K.macros.kcal, mp = K.macros && K.macros.p;
  return tqTop(tqAro(pctReg, color, `${K.dias}${base ? `/${base}` : ''}`), tpFraseComida(K.dias, pctReg), `${K.dias}${base ? ` de ${base}` : ''} día${(base || K.dias) === 1 ? '' : 's'}`)
    + (mk || mp ? (mk ? tqDato('Su meta', `${tpPct(mk.reg)} %`, 'title="Calorías contra su meta, los días que registró"') : '') + (mp ? tqDato('Proteína', `${tpPct(mp.reg)} %`, 'title="Proteína contra su meta, los días que registró"') : '') : '<div class="tq-sub">Sin meta para comparar</div>')
    + tpTemasHTML(id, TP_TEMAS.comida) + TP_VER;
}
function tpLeidasSemana(id, lunes) {
  if (typeof capLeidas !== 'function') return [];
  try {
    const m = capLeidas(id), fin = evtSumarDias(lunes, 6);
    return [...m.entries()].filter(([, f]) => f && String(f).slice(0, 10) >= lunes && String(f).slice(0, 10) <= fin)
      .map(([cap, f]) => ({ cap, f: String(f).slice(0, 10), titulo: typeof capTitulo === 'function' ? capTitulo(cap) : cap }));
  } catch (e) { return []; }
}
// La celda de Aprendizaje: lo leído esta semana encima de la de cápsulas.
function tpCeldaAprendizaje(f, D) {
  if (f.estado === 'pausa') return '<span class="tq-cero">—</span>';
  const n = tpLeidasSemana(f.c.id, D.lunes).length, x = typeof capDe === 'function' && typeof _capt !== 'undefined' && !_capt.sinTabla ? capDe(f.c.id) : null;
  const sub = `${n} ${D.actual ? 'esta semana' : 'esa semana'}`;
  return (x && _capt.lecturas && x.total ? tqTop(tqAro(x.nLeidas / x.total, '#EE8434', x.nLeidas), `<span data-cp-total>${x.nLeidas} de ${x.total} leídas</span>`, sub) : tqTop('', `${n} leída${n === 1 ? '' : 's'}`, D.actual ? 'esta semana' : 'esa semana'))
    + (typeof capCelda === 'function' ? capCelda(f, x) : '') + TP_VER;
}

// Llena las celdas con una sola lectura para todos (esLeerLote). Antes leía
// cliente por cliente (unas 800 consultas con 40) y seguía aunque ya
// estuvieras en otra sección: todo lo que tocabas esperaba detrás.
const tpEnToques = () => _currentView === 'toques' && !!document.querySelector('tr[data-tq-cliente]');
async function tpLlenar() {
  const lunes = _tp.lunes, tanda = (_tp.tanda = (_tp.tanda || 0) + 1), vale = () => _tp.tanda === tanda && _tp.lunes === lunes && tpEnToques();
  const ids = [...document.querySelectorAll('tr[data-tq-cliente]:not([data-tq-estado="pausa"])')].map(x => x.dataset.tqCliente), K = (id) => `${id}|${lunes}`;
  ids.filter(id => _tp.S[K(id)]).forEach(id => tpPintarFila(id));
  const cs = ids.filter(id => !_tp.S[K(id)]).map(id => _tp.clientes.get(id)).filter(Boolean);
  if (!cs.length || typeof esLeerLote !== 'function') return;
  const hoy = fmt.hoy();
  let L = null;
  try { L = await esLeerLote(cs, lunes); } catch (e) { console.warn('toques: semana', e); }
  cs.forEach(c => { const D = L && L.get(c.id); try { if (!_tp.S[K(c.id)]) _tp.S[K(c.id)] = D ? { ...esCalcular(D, lunes, hoy), ligera: true } : null; } catch (e) { _tp.S[K(c.id)] = null; } });
  if (!vale()) return;
  cs.forEach(c => tpPintarFila(String(c.id)));
  // Después, sin prisa y solo si sigues aquí: qué ejercicios van igual.
  if (!L) return;
  for (let i = 0; i < cs.length; i += 8) {
    const parte = cs.slice(i, i + 8), ses = parte.flatMap(c => L.get(c.id).sesiones.filter(s => s.estado === 'completada'));
    if (!ses.length) continue;
    const series = await entDb.seriesDeSesiones(ses.map(s => s.id)).catch(() => []);
    if (!vale()) { cs.slice(i).forEach(c => { if (_tp.S[K(c.id)] && _tp.S[K(c.id)].ligera) delete _tp.S[K(c.id)]; }); return; }
    parte.forEach(c => {
      const D = L.get(c.id), de = new Set(D.sesiones.map(s => s.id));
      D.series = series.filter(x => de.has(x.sesion_id));
      if (D.series.length && (!_tp.S[K(c.id)] || _tp.S[K(c.id)].ligera)) { _tp.S[K(c.id)] = { ...esCalcular(D, lunes, hoy), ligera: true }; tpPintarFila(String(c.id)); }
    });
  }
}
function tpPintarFila(id) {
  const S = _tp.S[`${id}|${_tp.lunes}`];
  document.querySelectorAll(`[data-tp-cel][data-tp-id="${id}"]`).forEach(el => {
    el.innerHTML = el.dataset.tpCel === 'entreno' ? tpCeldaEntrenoHTML(id, S) : tpCeldaComidaHTML(id, S);
  });
}
// Toques llama esto después de pintar la tabla.
window.tpDespuesDePintar = () => { try { tpLlenar().catch(e => console.warn('toques-panel', e)); } catch (e) { console.warn('toques-panel', e); } };

// ── La pestaña ───────────────────────────────────────────────────────────
window.tpAbrir = async (id, tab) => {
  _tp.abierto = String(id); _tp.tab = tab || _tp.tab || 'comida'; _tp.dia = null;
  let caja = document.getElementById('tp-panel');
  if (!caja) {
    caja = document.createElement('div');
    caja.id = 'tp-panel';
    document.body.appendChild(caja);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('tp-panel')?.classList.contains('abierto')) tpCerrar(); });
  }
  caja.className = 'abierto';
  document.querySelectorAll('[data-tp-sel]').forEach(x => x.removeAttribute('data-tp-sel'));
  document.querySelectorAll(`[data-tq-det="${id}"] [data-tq="${_tp.tab === 'aprende' ? 'capsulas' : _tp.tab}"]`).forEach(x => x.setAttribute('data-tp-sel', ''));
  tpPintarPanel();
};
window.tpCerrar = () => {
  const caja = document.getElementById('tp-panel');
  if (caja) caja.className = '';
  document.querySelectorAll('[data-tp-sel]').forEach(x => x.removeAttribute('data-tp-sel'));
  _tp.abierto = null;
};
window.tpTab = (t) => { _tp.tab = t; _tp.dia = null; tpAbrir(_tp.abierto, t); };
window.tpDia = (f) => { _tp.dia = _tp.dia === f ? null : f; tpPintarComida(); };

async function tpPintarPanel() {
  const caja = document.getElementById('tp-panel');
  const id = _tp.abierto;
  if (!caja || !id) return;
  const c = _tp.clientes.get(id) || await db.clientes.get(id);
  const tabs = [['entreno', 'Entrenamiento'], ['comida', 'Alimentación'], ['aprende', 'Aprendizaje']];
  caja.innerHTML = `<div class="tp-velo" onclick="tpCerrar()"></div>
    <aside class="tp-hoja" role="dialog" aria-label="${escapeHtml(c ? c.nombre : '')}">
      <div class="tp-tabs" role="tablist">${tabs.map(([k, t]) => `<button type="button" role="tab" data-tp-tab="${k}" class="${_tp.tab === k ? 'on' : ''}" onclick="tpTab('${k}')">${t}</button>`).join('')}</div>
      <div class="tp-cab"><b>${escapeHtml(c ? c.nombre : '')}</b><span>${typeof tqRango === 'function' && _tp.lunes ? escapeHtml(tqRango(_tp.lunes)) : 'esta semana'}</span><button type="button" class="tp-x" onclick="tpCerrar()" aria-label="Cerrar">✕</button></div>
      <div class="tp-cuerpo" data-tp-cuerpo><div class="tq-sub">Leyendo…</div></div>
    </aside>`;
  if (_tp.tab === 'entreno') tpPintarEntreno(c);
  else if (_tp.tab === 'aprende') tpPintarAprende(c);
  else tpPintarComida(c);
}
const tpCuerpo = () => document.querySelector('#tp-panel [data-tp-cuerpo]');
const tpTarjeta = (titulo, html) => `<div class="tp-card"><div class="tp-ct">${titulo}</div>${html}</div>`;
const tpPieTemas = (id, temas, foco) => tpTarjeta('Lo que le has dicho', `${tpTemasHTML(id, temas, { largo: true }) || '<div class="tq-sub">Todavía nada guardado de este tema.</div>'}
  <div class="tp-btns">${typeof qtAbrir === 'function' ? `<button type="button" class="tp-btn o" data-tp-que-tocar onclick="qtAbrir('${id}')">Qué tocarle${foco ? ` de ${foco}` : ''}</button>` : ''}
  <button type="button" class="tp-btn" onclick="${typeof tqAbrirWa === 'function' ? `tqAbrirWa('${id}')` : `tqMensajes('${id}')`}">Escribirle</button></div>`);

// ── Alimentación ─────────────────────────────────────────────────────────
// Una comida del día: momento y hora, lo que escribió y cada alimento con sus kcal.
function tpComidaHTML(e) {
  const momento = String(e.meal || e.slot || 'Comida');
  const items = Array.isArray(e.items) ? e.items : [];
  const escrito = String(e.rawInput || e.name || e.nombre || e.food || '').trim();
  const n = (v) => Math.round(Number(v) || 0);
  return `<div class="tp-comida">
    <div class="tp-fila"><span><b>${escapeHtml(momento.charAt(0).toUpperCase() + momento.slice(1))}</b>${e.time ? ` <em>${escapeHtml(e.time)}</em>` : ''}${escrito ? `<br><span class="tq-sub">«${escapeHtml(escrito)}»</span>` : ''}</span><b>${n(e.kcal)} kcal</b><span class="tq-sub">P ${n(e.p)} · C ${n(e.c)} · G ${n(e.g)}</span></div>
    ${items.length ? `<div class="tp-items">${items.map(it => `<div><span>${escapeHtml(it.name || it.nombre || '')}</span><em>${n(it.kcal)} kcal · P ${n(it.p)}</em></div>`).join('')}</div>` : ''}
  </div>`;
}
async function tpPintarComida(cIn) {
  const id = _tp.abierto, cuerpo = tpCuerpo();
  if (!id || !cuerpo || _tp.tab !== 'comida') return;
  const c = cIn || _tp.clientes.get(id) || await db.clientes.get(id);
  let d = _tp.comida[id];
  if (d === undefined) {
    try { d = typeof getMealtrackerDataMerged === 'function' ? await getMealtrackerDataMerged(c) : null; } catch (e) { d = null; }
    _tp.comida[id] = d;
    if (_tp.abierto !== id || _tp.tab !== 'comida') return;
  }
  const lunes = _tp.lunes || (typeof tqLunes === 'function' ? tqLunes(fmt.hoy()) : fmt.hoy());
  const hoy = fmt.hoy();
  if (!d) {
    cuerpo.innerHTML = tpTarjeta('Alimentación', '<div class="tq-sub">No pude leer su app (o no está vinculado). Revisa el vínculo en su ficha.</div>') + tpPieTemas(id, TP_TEMAS.comida, 'comida');
    return;
  }
  const hist = d.history || {}, det = d.historyDetail || {};
  const fechas = Array.from({ length: 7 }, (_, i) => evtSumarDias(lunes, i));
  const goals = d.goals || {};
  const metaDe = (f, k) => Number((hist[f] || {})['goal_' + k]) || Number(goals[k]) || null;
  const dias = fechas.map((f, i) => {
    const v = hist[f]; const kcal = v && Number(v.kcal) > 0 ? Number(v.kcal) : null; const meta = metaDe(f, 'kcal');
    return { f, l: TP_L[i], kcal, meta, p: v ? Number(v.p) || 0 : null, c: v ? Number(v.c) || 0 : null, g: v ? Number(v.g) || 0 : null, futuro: f > hoy };
  });
  const reg = dias.filter(x => x.kcal != null);
  const prom = (k) => (reg.length ? Math.round(reg.reduce((a, x) => a + (x[k] || 0), 0) / reg.length) : null);
  const metaK = Number(goals.kcal) || (reg[0] && reg[0].meta) || null;
  const tonoDia = (x) => (x.futuro ? '#F3F1EB' : x.kcal == null ? '#FBE3DE' : !x.meta ? '#E4F1E7' : Math.abs(x.kcal - x.meta) <= x.meta * 0.1 ? '#E4F1E7' : '#FDF3D6');
  const tira = `<div class="tp-dias">${dias.map(x => `<button type="button" class="tp-dia${_tp.dia === x.f ? ' on' : ''}" data-tp-dia="${x.f}" ${x.kcal == null ? 'disabled' : `onclick="tpDia('${x.f}')"`} style="background:${tonoDia(x)}">
      <b>${x.l}</b><span>${x.kcal != null ? Math.round(x.kcal).toLocaleString('es-CO') : x.futuro ? '' : 'sin registro'}</span></button>`).join('')}</div>
    <div class="tq-sub" style="margin-top:6px">Verde: en su meta (±10 %) · amarillo: lejos · rojo: no registró. Toca un día para ver lo que comió.</div>`;
  const barrasK = typeof saBarras === 'function' ? saBarras(dias.map(x => ({ l: x.l, v: x.kcal, futuro: x.futuro })), { meta: metaK, color: '#EE8434', alto: 110 }) : '';
  const macro = (k, nom, col) => {
    const m = prom(k), meta = Number(goals[k === 'kcal' ? 'kcal' : k]) || null;
    const pct = m != null && meta ? Math.round((m / meta) * 100) : null;
    return `<div class="tp-macro"><div><span>${nom}</span><b>${m != null ? `${m.toLocaleString('es-CO')}${k === 'kcal' ? '' : ' g'}` : '—'}${meta ? `<em> / ${Math.round(meta).toLocaleString('es-CO')}${k === 'kcal' ? ' kcal' : ' g'}</em>` : ''}</b></div>
      ${tpBarra(pct == null ? 0 : pct, col)}<div class="tq-sub">${pct != null ? `${pct} % de su meta (promedio de los días que registró)` : 'sin meta para comparar'}</div></div>`;
  };
  let detalle = '';
  if (_tp.dia) {
    const ents = Array.isArray(det[_tp.dia]) ? det[_tp.dia] : [];
    const x = dias.find(y => y.f === _tp.dia) || {};
    detalle = tpTarjeta(`Lo que comió · ${typeof fmt.fechaCorta === 'function' ? fmt.fechaCorta(_tp.dia) : _tp.dia}`, ents.length
      ? `<div data-tp-detalle-dia>${ents.map(tpComidaHTML).join('')}</div>
        <div class="tq-sub" style="margin-top:6px">Total: ${Math.round(x.kcal || 0)} kcal · P ${Math.round(x.p || 0)} · C ${Math.round(x.c || 0)} · G ${Math.round(x.g || 0)}${x.meta ? ` · meta ${Math.round(x.meta)} kcal` : ''}</div>`
      : '<div class="tq-sub">Ese día no trae el detalle de las comidas (solo el total).</div>');
  }
  cuerpo.innerHTML = tpTarjeta('Su semana', tira)
    + detalle
    + tpTarjeta('Calorías día por día', barrasK)
    + tpTarjeta('Calorías y macros contra su meta', `${macro('kcal', 'Calorías', '#EE8434')}${macro('p', 'Proteína', '#3C7BD6')}${macro('c', 'Carbohidratos', '#F2C94C')}${macro('g', 'Grasas', '#C9672B')}`)
    + tpTarjeta('Ir más a fondo', `<div class="tp-btns">
        <button type="button" class="tp-btn o" onclick="tpCerrar();verNutricionCliente('${id}')">Ver análisis completo y gráficas ›</button>
      </div>${typeof metaAgenteHTML === 'function' ? metaAgenteHTML(id, 'directo') : ''}`)
    + tpPieTemas(id, TP_TEMAS.comida, 'comida');
}

// ── Entrenamiento ────────────────────────────────────────────────────────
async function tpPintarEntreno(cIn) {
  const id = _tp.abierto, cuerpo = tpCuerpo();
  if (!id || !cuerpo) return;
  const c = cIn || _tp.clientes.get(id) || await db.clientes.get(id);
  const lunes = _tp.lunes;
  const k = `${id}|${lunes}`;
  let S = _tp.S[k], D = _tp.D[k];
  try {
    if (D === undefined) { D = typeof esLeer === 'function' ? await esLeer(c, lunes) : null; _tp.D[k] = D; }
    // La de la tabla es ligera (sin notas ni cambios): el panel usa la completa.
    if ((!S || S.ligera) && D && typeof esCalcular === 'function') { S = esCalcular(D, lunes, fmt.hoy()); _tp.S[k] = S; }
  } catch (e) { S = S || null; D = D || null; }
  if (_tp.abierto !== id || _tp.tab !== 'entreno') return;
  if (!S) { cuerpo.innerHTML = tpTarjeta('Entrenamiento', '<div class="tq-sub">No pude leer su semana.</div>') + tpPieTemas(id, TP_TEMAS.entreno, 'entreno'); return; }
  const tono = { hecho: '#E3EDFB', cubierto: '#E3EDFB', falto: '#FBE3DE', pendiente: '#F3F1EB', nada: '#FAF9F6' };
  const txt = { hecho: 'Hecho', cubierto: 'Otro día', falto: 'Faltó', pendiente: 'Toca', nada: 'Descanso' };
  const tira = `<div class="tp-dias">${S.dias.map((x, i) => `<div class="tp-dia" style="background:${tono[x.fuerza] || '#FAF9F6'}">
      <b>${TP_L[i]}</b><span>${x.plan ? escapeHtml(x.plan.nombre).slice(0, 14) : ''}</span><em>${txt[x.fuerza] || ''}${x.cardio && x.cardio !== 'nada' ? ' · cardio' : ''}</em></div>`).join('')}</div>`;
  const F = S.F || {}, C = S.C || {};
  const kpis = `<div class="tp-kpis">
      <div><b>${F.hechas || 0}${F.plan ? `/${F.plan}` : ''}</b><span>entrenos</span></div>
      <div><b>${C.plan ? `${C.hechos}/${C.plan}` : C.hechos || 0}</b><span>cardio</span></div>
      <div><b>${S.rpe ? tpNum(S.rpe.prom) : '—'}</b><span>esfuerzo (1-10)</span></div>
      <div><b>${(S.sobre || []).filter(x => x.tipo === 'peso' || x.tipo === 'reps').length}</b><span>subieron</span></div></div>`;
  // Esfuerzo de sus últimas sesiones.
  const ses = (D && D.sesiones || []).filter(s => s.estado === 'completada' && Number(s.rpe) > 0).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).slice(-10);
  const rpeG = ses.length >= 2 && typeof saLinea === 'function'
    ? saLinea(ses.map(s => ({ l: String(s.fecha).slice(8, 10) + '/' + String(s.fecha).slice(5, 7), v: Number(s.rpe) })), { color: '#3C7BD6', alto: 110 })
    : '<div class="tq-sub">Aún sin esfuerzo marcado en sus sesiones.</div>';
  // Pesos y repeticiones contra la vez anterior, con la foto del ejercicio.
  const sobre = (S.sobre || []).slice(0, 14);
  const est = D && typeof saEstancados === 'function' ? saEstancados(D) : [];
  const serie = (x) => (x ? `${x.peso ? `${tpNum(x.peso)} ${x.unidad || 'kg'} × ` : ''}${x.reps}` : '—');
  const etq = { peso: ['Subió peso', '#E4F1E7', '#2F7F45'], reps: ['Más reps', '#E4F1E7', '#2F7F45'], igual: ['Igual', '#F3F1EB', '#5A5A5F'], baja: ['Bajó', '#FDEFD9', '#9A5B12'] };
  const ejs = sobre.length ? sobre.map(x => {
    const e = etq[x.tipo] || etq.igual, foto = x.foto;
    return `<div class="tp-ej" data-tp-ej="${x.ejercicio_id}">
      <button type="button" class="tp-ej-foto" title="Ver su ficha y video" onclick="${typeof entVerFicha === 'function' ? `entVerFicha('${x.ejercicio_id}')` : ''}" style="${foto ? `background-image:url('${foto}')` : ''}">${foto ? '' : '▶'}</button>
      <div class="tp-ej-t"><b>${escapeHtml(x.nombre || 'Ejercicio')}</b><span>${serie(x.antes)} → <b>${serie(x.ahora)}</b></span></div>
      <span class="tp-pill" style="background:${e[1]};color:${e[2]}">${e[0]}</span></div>`;
  }).join('') : '<div class="tq-sub">Sin pesos registrados esta semana.</div>';
  cuerpo.innerHTML = tpTarjeta('Su semana', tira + kpis)
    + tpTarjeta('Pesos y repeticiones · contra la vez anterior', `${ejs}${est.length ? `<div class="tq-sub" style="margin-top:8px;color:#B2402B"><b>Estancados:</b> ${est.map(x => escapeHtml(x.nombre)).join(', ')} (3 sesiones iguales)</div>` : ''}<div class="tq-sub" style="margin-top:6px">Toca la foto de un ejercicio para ver su ficha y su video.</div>`)
    + tpTarjeta('Esfuerzo de sus últimas sesiones', rpeG)
    + tpTarjeta('Ir más a fondo', `<div class="tp-btns">
        <button type="button" class="tp-btn o" onclick="tpCerrar();seVerEntrenos('${id}')">Ver todo lo que entrenó ›</button>
        <button type="button" class="tp-btn" onclick="tpCerrar();_ent.subtab='calendario';verEntrenamientoCliente('${id}')">Su calendario</button>
        <button type="button" class="tp-btn" onclick="tpCerrar();_ent.subtab='rutinas';verEntrenamientoCliente('${id}')">Sus rutinas</button>
        ${typeof vtAbrir === 'function' ? `<button type="button" class="tp-btn" onclick="vtAbrir('${id}')">Sus videos</button>` : ''}</div>`)
    + tpPieTemas(id, TP_TEMAS.entreno, 'entreno');
}

// ── Aprendizaje ──────────────────────────────────────────────────────────
function tpPintarAprende(c) {
  const id = _tp.abierto, cuerpo = tpCuerpo();
  if (!id || !cuerpo) return;
  const lunes = _tp.lunes;
  const sem = tpLeidasSemana(id, lunes);
  const x = typeof capDe === 'function' ? capDe(id) : null;
  const enviadas = (typeof _capt !== 'undefined' ? _capt.pedidos : []).filter(p => String(p.cliente_id) === String(id)).sort((a, b) => String(b.enviada_en).localeCompare(String(a.enviada_en))).slice(0, 8);
  const leidas = x ? x.leidas : new Map();
  cuerpo.innerHTML = tpTarjeta('Lo que leyó', `<div class="tp-kpis"><div><b>${sem.length}</b><span>esta semana</span></div><div><b>${x ? x.nLeidas : '—'}${x ? `/${x.total}` : ''}</b><span>cápsulas en total</span></div></div>
      ${sem.length ? sem.map(y => `<div class="tp-fila"><span>${escapeHtml(y.titulo)}</span><span class="tq-sub">${typeof fmt.fechaCorta === 'function' ? fmt.fechaCorta(y.f) : y.f}</span></div>`).join('') : '<div class="tq-sub">Esta semana no leyó cápsulas.</div>'}`)
    + tpTarjeta('Lo que le enviaste', `${enviadas.length ? enviadas.map(p => {
        const l = leidas.has(p.capsula_id);
        return `<div class="tp-fila"><span>${escapeHtml(p.capsula_titulo || (typeof capTitulo === 'function' ? capTitulo(p.capsula_id) : p.capsula_id))}</span><span class="tp-pill" style="background:${l ? '#E3EDFB' : '#FCF1CC'};color:${l ? '#2F5FA6' : '#8A6400'}">${l ? 'Leída' : 'Sin leer'}</span><span class="tq-sub">${typeof capCuando === 'function' ? capCuando(p.enviada_en) : ''}</span></div>`;
      }).join('') : '<div class="tq-sub">Todavía no le has enviado lecturas.</div>'}
      <div class="tp-btns">${typeof capEnviar === 'function' ? `<button type="button" class="tp-btn o" data-tp-enviar onclick="capEnviar('${id}')">Enviarle una lectura</button>` : ''}</div>`)
    + (x && x.sugerida ? tpTarjeta('Para la próxima', `<div>${escapeHtml(x.sugerida.title)}</div><div class="tq-sub">La siguiente que no ha leído ni le has enviado.</div>`) : '');
}

(function () {
  const s = document.createElement('style');
  s.textContent = `
  .tp-big{font-size:16px;font-weight:800;color:#1F1F1F;line-height:1.15}.tp-big span{font-size:12px;font-weight:600;color:#6E6E73}
  .tp-bar{height:6px;border-radius:9px;background:#EFEBE3;margin:5px 0 4px;overflow:hidden}.tp-bar i{display:block;height:100%;border-radius:9px}
  .tp-tema{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;margin-top:3px}
  .tp-frase{font-size:11.5px;color:#6E6E73;margin:1px 0 4px}
  .tp-ver{color:#2F6CC4;font-weight:700;font-size:12px;margin-top:6px}
  #tp-panel{position:fixed;inset:0;z-index:80;pointer-events:none}
  #tp-panel.abierto{pointer-events:auto}
  #tp-panel .tp-velo{position:absolute;inset:0;background:rgba(31,31,31,.18);opacity:0;transition:opacity .18s}
  #tp-panel.abierto .tp-velo{opacity:1}
  #tp-panel .tp-hoja{position:absolute;top:0;right:0;bottom:0;width:min(560px,100vw);background:#F7F6F2;box-shadow:-12px 0 34px rgba(0,0,0,.16);
    transform:translateX(102%);transition:transform .22s cubic-bezier(.2,.8,.2,1);display:flex;flex-direction:column}
  #tp-panel.abierto .tp-hoja{transform:none}
  .tp-tabs{display:flex;gap:4px;padding:10px 12px 0;background:#F7F6F2}
  .tp-tabs button{flex:1;border:0;background:#ECE9E2;border-radius:12px 12px 0 0;padding:10px 0;font-weight:700;color:#6E6E73;cursor:pointer;font-family:inherit;font-size:13.5px}
  .tp-tabs button.on{background:#fff;color:#1F1F1F}
  .tp-cab{display:flex;align-items:center;gap:10px;background:#fff;padding:12px 16px}.tp-cab b{font-size:17px;flex:1}.tp-cab span{color:#6E6E73;font-size:12.5px}
  .tp-x{border:0;background:#EFEDE8;border-radius:99px;width:30px;height:30px;cursor:pointer}
  .tp-cuerpo{flex:1;overflow:auto;padding:12px 14px 40px;background:#fff}
  .tp-card{background:#F7F6F2;border-radius:16px;padding:12px 14px;margin-top:10px}
  .tp-ct{font-weight:800;font-size:14px;margin-bottom:8px}
  .tp-dias{display:grid;grid-template-columns:repeat(7,1fr);gap:5px}
  .tp-dia{border:0;border-radius:10px;padding:7px 2px;text-align:center;font-family:inherit;display:flex;flex-direction:column;gap:2px;cursor:pointer;min-width:0}
  .tp-dia:disabled{cursor:default}.tp-dia.on{box-shadow:inset 0 0 0 2px #1F1F1F}
  .tp-dia b{font-size:12px}.tp-dia span{font-size:11px;color:#1F1F1F;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tp-dia em{font-style:normal;font-size:10.5px;color:#6E6E73}
  .tp-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:8px;margin-top:10px}
  .tp-kpis div{background:#fff;border-radius:12px;padding:8px 10px}.tp-kpis b{display:block;font-size:18px}.tp-kpis span{font-size:11.5px;color:#6E6E73}
  .tp-macro{margin-top:8px}.tp-macro>div:first-child{display:flex;justify-content:space-between;font-size:13px}.tp-macro em{font-style:normal;color:#6E6E73;font-weight:600}
  .tp-fila{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px;padding:7px 0;border-top:1px solid #ECE8E0;font-size:13px}
  .tp-fila:first-child{border-top:0}.tp-fila>span:first-child{flex:1;min-width:160px}.tp-fila em{font-style:normal;color:#8A8A90;font-size:11.5px}
  .tp-comida+.tp-comida{border-top:1px solid #ECE8E0}.tp-comida .tp-fila{border-top:0}
  .tp-items{padding:0 0 8px 12px;display:grid;gap:3px}.tp-items div{display:flex;justify-content:space-between;gap:8px;font-size:12.5px}.tp-items em{font-style:normal;color:#8A8A90;white-space:nowrap}
  .tp-ej{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid #ECE8E0}
  .tp-ej:first-child{border-top:0}
  .tp-ej-foto{width:52px;height:40px;border-radius:9px;border:0;background:#5F6670 center/cover no-repeat;color:#fff;cursor:pointer;flex:none}
  .tp-ej-t{flex:1;min-width:0;display:flex;flex-direction:column;font-size:13px}.tp-ej-t span{color:#6E6E73;font-size:12px}
  .tp-pill{border-radius:99px;padding:2px 8px;font-weight:700;font-size:11.5px;white-space:nowrap}
  .tp-btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
  .tp-btn{border:0;border-radius:10px;padding:8px 12px;font-weight:700;font-size:12.5px;background:#EFEDE8;color:#1F1F1F;cursor:pointer;font-family:inherit}
  .tp-btn.o{background:#1F1F1F;color:#fff}
  `;
  document.head.appendChild(s);
})();
