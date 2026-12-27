// =====================================================
// TOQUES · EL TOQUE MARCADO EN CADA CELDA
// =====================================================
// Arriba de Entrenamiento, Alimentación, Aprendizaje y Pendientes va una
// marca de lo que le tocaste de esa área ESTA semana:
//   · «Tocar · Falta» (naranja): en esa área hay algo para decirle y todavía
//     no lo tocaste. El porqué sale al pasar el mouse.
//   · «Tocar» (gris): nada urgente; igual lo puedes marcar.
//   · Verde «Auto»: se marcó solo porque lo hiciste desde el CRM (pedir video,
//     dejar una cápsula, pedir fotos, responder su nota, «Qué tocar»).
//   · Negro «Tú»: lo marcaste tú (le hablaste por tu WhatsApp o en persona).
// Tocar la marca abre «¿Qué le dijiste?» con las opciones de esa área; si
// recomendaste una cápsula, eliges cuál y si la dejas también en su app.
// En «Tus toques» va el resumen de HOY, área por área.
//
// Guarda en toques_marcas (migraciones/toques-marcas.sql). Cuenta como toque
// de ese día (toques.js la suma a «Tus toques»).
// Va DESPUÉS de toques.js, capsulas-toques.js, pendientes-pedir.js y
// toques-panel.js.
// =====================================================

const TM_SQL = 'migraciones/toques-marcas.sql';
const TM_AREAS = { entreno: 'Entrenamiento', comida: 'Alimentación', aprende: 'Aprendizaje', pendientes: 'Pendientes' };
const TM_MOTIVOS = {
  entreno: ['Felicitación', 'Técnica', 'Ajuste de rutina', 'Pedí video', 'Le pregunté cómo va', 'Solo conversar'],
  comida: ['Ajuste de comida', 'Felicitación', 'Le pedí registrar', 'Recomendé una cápsula', 'Solo conversar'],
  aprende: ['Recomendé una cápsula', 'Resolví su duda', 'Le pregunté qué entendió'],
  pendientes: ['Pedí fotos', 'Pedí medidas', 'Pedí peso', 'Pedí video', 'Revisé su video'],
};
const TM_CAPSULA = 'Recomendé una cápsula';
// «Qué tocar»: cada tema va a su área.
const TM_QT_AREA = { fuerza: 'entreno', adherencia: 'entreno', tecnica: 'entreno', registro: 'comida', macros: 'comida', medicion: 'pendientes' };
const TM_PEDIDO = { fotos: 'Pediste fotos', medidas: 'Pediste medidas', peso: 'Pediste peso' };
const _tm = { D: null, id: null, area: null, sel: new Set(), cap: null };
const tmDia = (v) => String(v || '').slice(0, 10);

// Todo lo que le tocaste entre dos fechas, con su área: [{ fecha, t, area,
// label, fuente: 'auto' | 'tu', id }]. area 'general' = no es de un área.
function tmEventos(clienteId, desde, hasta) {
  const R = (typeof _tq !== 'undefined' && _tq.crudo) || {};
  const k = String(clienteId), out = [];
  const de = (l) => (l || []).filter(x => String(x.cliente_id) === k);
  const en = (f) => !!f && f >= desde && f <= hasta;
  const add = (f, t, area, label, fuente = 'auto', id = null) => { const d = tmDia(f); if (en(d)) out.push({ fecha: d, t: t || `${d}T00:00:00`, area, label, fuente, id }); };
  de(R.vids).forEach(x => {
    add(x.pedido_en, x.created_at, 'entreno', `Pediste video${x.ejercicio_nombre ? ` · ${x.ejercicio_nombre}` : ''}`);
    if (x.revisado_en) add(x.revisado_en, x.revisado_en, 'entreno', 'Retro de video');
  });
  de(R.vEnt).forEach(x => add(x.entregado_en, x.entregado_en, 'entreno', 'Retro de video'));
  de(R.yaPedi).forEach(x => add(x.pedido_en, x.pedido_en, 'pendientes', TM_PEDIDO[x.tipo] || 'Pediste algo'));
  de(R.cps).forEach(x => {
    const titulo = x.capsula_titulo || (typeof capTitulo === 'function' ? capTitulo(x.capsula_id) : 'cápsula');
    if (!x.por_su_cuenta) add(x.enviada_en, x.enviada_en, 'aprende', `Cápsula · ${titulo}`);
    if (x.recordada_en) add(x.recordada_en, x.recordada_en, 'aprende', 'Le recordaste la cápsula');
  });
  de(R.resp).forEach(x => add(x.created_at, x.created_at, 'entreno', 'Respondiste su nota'));
  de(R.com).forEach(x => add(x.creado_en, x.creado_en, 'entreno', 'Comentario en su rutina'));
  de(R.msj).forEach(x => {
    if (x.origen === 'nota') add(x.fecha, x.created_at, 'entreno', 'Respondiste su nota');
    else if (x.origen !== 'videos') add(x.fecha, x.created_at, 'general', 'Seguimiento');
  });
  de(R.toq).filter(x => x.tipo === 'le_escribi_wa').forEach(x => add(x.fecha, x.created_at, 'general', 'Ya lo toqué'));
  if (typeof qtDe === 'function') {
    try {
      (qtDe(clienteId).marcas || []).forEach(x => {
        const area = TM_QT_AREA[x.tema];
        if (!area) return;
        const acc = typeof QT_ACC !== 'undefined' && QT_ACC[x.accion] ? QT_ACC[x.accion][0] : 'Le dijiste';
        const tema = typeof QT_NOM !== 'undefined' && QT_NOM[x.tema] ? QT_NOM[x.tema].corto.toLowerCase() : x.tema;
        add(x.fecha, x.created_at, area, `${acc} · ${tema}`);
      });
    } catch (e) { /* sin «Qué tocar» */ }
  }
  de(R.mk).forEach(x => {
    const cap = x.capsula_id && typeof capTitulo === 'function' ? ` · ${capTitulo(x.capsula_id)}` : '';
    add(x.fecha, x.created_at, x.area, `${(x.motivos || []).join(' · ') || 'Lo tocaste'}${cap}`, 'tu', x.id);
  });
  return out.sort((a, b) => String(a.t).localeCompare(String(b.t)));
}

// Hay algo para decirle en esa área (null si no). Lo de entreno y comida
// llega cuando se lee su semana (toques-panel.js).
function tmFalta(f, area, D) {
  const id = f.c.id;
  const S = typeof _tp !== 'undefined' && _tp.S ? _tp.S[`${id}|${D.lunes}`] : null;
  if (area === 'entreno') {
    const F = S && S.F;
    const L = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
    if (F && F.faltaron && F.faltaron.length) return `Faltó ${F.faltaron.map(x => L[(new Date(x.f + 'T12:00:00Z').getUTCDay() + 6) % 7]).join(', ')}`;
    const ig = S && Array.isArray(S.sobre) ? S.sobre.filter(x => x.tipo === 'igual').length : 0;
    if (ig >= 2) return `${ig} ejercicios igual que la vez anterior`;
    const anot = ((typeof _tq !== 'undefined' && _tq.crudo && _tq.crudo.anot) || []);
    if (anot.some(x => String(x.cliente_id) === String(id) && x.tipo === 'salud' && tqEntre(tmDia(x.fecha), D.hoy) <= 14)) return 'Anotaste una molestia';
    return null;
  }
  if (area === 'comida') {
    const K = S && S.K;
    if (!K) return null;
    const mp = K.macros && K.macros.p, mk = K.macros && K.macros.kcal;
    if (mp && mp.reg != null && mp.reg < 0.8) return `Proteína ${Math.round(mp.reg * 100)} % esta semana`;
    if (K.base >= 3 && K.dias / K.base < 0.6) return `Registró ${K.dias} de ${K.base} días`;
    if (mk && mk.reg != null && mk.reg > 1.15) return `Come ${Math.round(mk.reg * 100)} % de su meta`;
    return null;
  }
  if (area === 'aprende') {
    // Una duda en las preguntas de una cápsula, de las últimas 2 semanas.
    const hace = evtSumarDias(D.hoy, -14);
    const nombres = (typeof _capt !== 'undefined' && _capt.nombres && _capt.nombres.get(String(id))) || [];
    const norm = typeof capNorm === 'function' ? capNorm : (x) => String(x || '').toLowerCase();
    const q = ((typeof _capt !== 'undefined' && _capt.avance) || []).find(x => x.source === 'quiz' && /^fall/.test(String(x.section_label || '')) && nombres.includes(norm(x.client_name)) && (!x.created_at || tmDia(x.created_at) >= hace));
    return q ? `Le quedó una duda: ${String(q.section_label).replace(/^falló · /, '')}` : null;
  }
  if (area === 'pendientes') {
    if (f.videos && f.videos.porRevisar) return `${f.videos.porRevisar} video${f.videos.porRevisar === 1 ? '' : 's'} por revisar`;
    const items = typeof ppDe === 'function' ? ppDe(id) : [];
    const nom = typeof PP_NOMBRE !== 'undefined' ? PP_NOMBRE : {};
    const x = items.find(i => i.estado === 'toca' || i.estado === 'recordar');
    if (x) return `${x.estado === 'toca' ? 'Toca pedir' : 'Recordar'}: ${String(nom[x.tipo] || x.tipo).toLowerCase()}`;
    return null;
  }
  return null;
}

// El dato corto que va al lado de la casilla en la tabla de Toques.
function tmDatoCorto(f, area, D) {
  const id = f.c.id, S = typeof _tp !== 'undefined' && _tp.S ? _tp.S[`${id}|${D.lunes}`] : undefined;
  if (f.estado === 'pausa') return '—';
  if (area === 'entreno' || area === 'comida') {
    if (S === undefined) return '…';
    if (area === 'entreno') { const F = S && S.F; return F && (F.plan || F.hechas) ? F.plan ? `${F.hechas || 0} de ${F.plan}` : `${F.hechas} hecho${F.hechas === 1 ? '' : 's'}` : 'Sin plan'; }
    const K = S && S.K;
    if (!K) return 'Sin datos';
    const mp = K.macros && K.macros.p, dias = `${K.dias} de ${K.base || 7} días`;
    if (!mp || mp.reg == null || (mp.reg >= 0.8 && K.base >= 3 && K.dias / K.base < 0.6)) return dias;
    return `${Math.round(mp.reg * 100)} % prot.`;
  }
  if (!D.actual) return '—';
  if (area === 'aprende') {
    if (tmFalta(f, area, D)) return 'Una duda';
    const x = typeof capDe === 'function' ? capDe(id) : null;
    return !x ? '—' : { sugerida: 'Sugerida 1', enviada: 'Sin leer', recordar: 'Recordar', leida: 'La leyó', respondio: 'Respondió', todas: 'Leyó todas' }[x.estado] || '—';
  }
  if (f.videos && f.videos.porRevisar) return `Revisar ${f.videos.porRevisar === 1 ? 'video' : `${f.videos.porRevisar} videos`}`;
  const its = typeof ppDe === 'function' ? ppDe(id) : [], nom = (x) => String((typeof PP_NOMBRE !== 'undefined' && PP_NOMBRE[x.tipo]) || x.tipo).toLowerCase();
  const de = (e) => its.find(i => i.estado === e);
  return de('recordar') ? `Recordar ${nom(de('recordar'))}` : de('toca') ? `Pedir ${nom(de('toca'))}` : de('pedido') ? `Espera ${nom(de('pedido'))}` : 'Nada';
}

// La marca de una celda (esta semana). `corta`: solo la casilla y el dato,
// para la tabla; la completa (qué le dijiste y por qué toca) va en el detalle.
function tmBarraHTML(f, area, D, corta = false) {
  const id = f.c.id;
  if (corta && (!D.actual || f.estado === 'pausa')) return `<div class="hj-c" data-tm-barra="${area}" data-tm-id="${id}" data-tm-corta><span class="tm-dato">${escapeHtml(tmDatoCorto(f, area, D))}</span></div>`;
  const evs = tmEventos(id, D.lunes, D.hoy).filter(e => e.area === area);
  const falta = evs.length ? null : tmFalta(f, area, D);
  const click = `event.stopPropagation();tmAbrir('${id}','${area}')`;
  let cls, cuad, txt, tag;
  if (evs.length) {
    const u = evs[evs.length - 1], tu = u.fuente === 'tu';
    cls = tu ? 'tm-tu' : 'tm-auto'; cuad = '✓';
    txt = `${escapeHtml(u.label)}${evs.length > 1 ? ` <b>+${evs.length - 1}</b>` : ''}`;
    tag = tu ? 'Tú' : 'Auto';
  } else if (falta) { cls = 'tm-falta'; cuad = ''; txt = 'Tocar'; tag = 'Falta'; }
  else { cls = 'tm-no'; cuad = ''; txt = 'Tocar'; tag = ''; }
  const titulo = evs.length ? evs.map(e => `${tqDiaCorto(e.fecha)}: ${e.label} (${e.fuente === 'tu' ? 'tú' : 'auto'})`).join('\n') : (falta || 'Nada urgente. Márcalo si le hablaste de esto.');
  if (corta) return `<div class="hj-c" data-tm-barra="${area}" data-tm-id="${id}" data-tm-corta><button type="button" class="tm-k1 k-${cls.slice(3)}" data-tm-estado="${cls.slice(3)}" onclick="${click}" title="${escapeHtml(titulo)}" aria-label="${TM_AREAS[area]} de ${escapeHtml(f.c.nombre)}: ${evs.length ? 'ya lo tocaste' : falta ? `falta, ${escapeHtml(falta)}` : 'marcar que lo tocaste'}">${cuad}</button><span class="tm-dato">${escapeHtml(tmDatoCorto(f, area, D))}</span></div>`;
  return `<div class="tm-wrap" data-tm-barra="${area}" data-tm-id="${id}"><button type="button" class="tm-barra ${cls}" data-tm-estado="${cls.slice(3)}" onclick="${click}" title="${escapeHtml(titulo)}"><span class="tm-cuad">${cuad}</span><span class="tm-txt">${txt}</span>${tag ? `<span class="tm-tag">${tag}</span>` : ''}</button>${falta && !(area === 'entreno' && /^Faltó/.test(falta)) ? `<div class="tm-por" data-tm-por>${escapeHtml(falta)}</div>` : ''}</div>`;
}

// El resumen de hoy en «Tus toques».
function tmHoyHTML(f, D) {
  if (f.estado === 'pausa') return '';
  const id = f.c.id, hoy = D.hoy;
  const evs = tmEventos(id, hoy, hoy);
  const filas = Object.keys(TM_AREAS).map(a => {
    const l = evs.filter(e => e.area === a);
    if (l.length) { const tu = l.some(e => e.fuente === 'tu'); return `<div class="tm-hoy-f"><span>${TM_AREAS[a]}</span><b class="ok">✓ ${tu ? 'tú' : 'auto'}</b></div>`; }
    if (tmFalta(f, a, D)) return `<div class="tm-hoy-f"><span>${TM_AREAS[a]}</span><b class="falta">Falta</b></div>`;
    return '';
  }).filter(Boolean);
  const gen = evs.filter(e => e.area === 'general');
  if (gen.length) filas.unshift(`<div class="tm-hoy-f"><span>${escapeHtml(gen[gen.length - 1].label)}</span><b class="ok">✓</b></div>`);
  const cuerpo = filas.length ? filas.join('') : '<div class="tm-hoy-nada">Nada que tocar hoy</div>';
  const nadaTocado = !evs.length && filas.length ? '<div class="tm-hoy-nada falta">Nada tocado todavía</div>' : '';
  return `<div class="tm-hoy" data-tm-hoy="${id}"><div class="tm-hoy-t">Hoy</div>${nadaTocado}${cuerpo}</div>`;
}

// Repintar las marcas de un cliente (cuando llega su semana).
function tmRepintar(id) {
  const D = _tm.D || (typeof _tq !== 'undefined' ? _tq.datos : null);
  if (!D) return;
  const f = D.filas.find(x => String(x.c.id) === String(id));
  if (!f) return;
  document.querySelectorAll(`[data-tm-barra][data-tm-id="${id}"]`).forEach(el => { el.outerHTML = tmBarraHTML(f, el.dataset.tmBarra, D, 'tmCorta' in el.dataset); });
  if (!D.actual) return;
  const h = document.querySelector(`[data-tm-hoy="${id}"]`);
  if (h) h.outerHTML = tmHoyHTML(f, D);
  // La sugerida de cápsulas también depende de su semana.
  const ap = document.querySelector(`[data-tq-det="${id}"] [data-tq="capsulas"]`);
  if (ap && typeof tpCeldaAprendizaje === 'function') ap.innerHTML = tmBarraHTML(f, 'aprende', D) + tpCeldaAprendizaje(f, D);
}
if (typeof tpPintarFila === 'function') {
  const _tmPintarAntes = tpPintarFila;
  // eslint-disable-next-line no-global-assign
  tpPintarFila = function (id) { _tmPintarAntes(id); try { tmRepintar(id); } catch (e) { console.warn('marcas', e); } };
}

// ── «¿Qué le dijiste?» ───────────────────────────────────────────────────
window.tmAbrir = async (id, area) => {
  const D = _tq.datos;
  const f = D && D.filas.find(x => String(x.c.id) === String(id));
  if (!f) return;
  _tm.id = id; _tm.area = area; _tm.sel = new Set(); _tm.cap = null;
  const evs = tmEventos(id, D.lunes, D.hoy).filter(e => e.area === area);
  const falta = tmFalta(f, area, D);
  const lista = evs.length ? `<div class="tm-sem">${evs.slice().reverse().map(e => `<div class="tm-sem-f"><span>${tqDiaCorto(e.fecha)} · ${escapeHtml(e.label)}</span><span class="tm-k ${e.fuente === 'tu' ? 'tu' : ''}">${e.fuente === 'tu' ? 'Tú' : 'Auto'}${e.fuente === 'tu' && e.id ? ` · <a href="#" data-tm-quitar onclick="event.preventDefault();tmQuitar('${e.id}')">quitar</a>` : ''}</span></div>`).join('')}</div>` : '';
  const sugs = typeof capDe === 'function' ? (capDe(id).sugs || []) : [];
  const capOps = sugs.slice(0, 12).map((s, k) => `<option value="${escapeHtml(s.cap.id)}"${k === 0 ? ' selected' : ''}>${escapeHtml(s.cap.title)}${s.porque ? ` · ${escapeHtml(s.porque)}` : ''}</option>`).join('');
  openModal(modalShell(`${TM_AREAS[area]} · ${escapeHtml(f.c.nombre)}`, `<div data-tm-modal="${area}">
    ${falta ? `<p class="text-sm mb-3" style="color:#A84A08"><b>Para tocar:</b> ${escapeHtml(falta)}</p>` : ''}
    ${lista ? `<p class="text-sm font-semibold text-slate-700 mb-1">Esta semana</p>${lista}` : ''}
    <p class="text-sm font-semibold text-slate-700 mb-2 mt-3">¿Qué le dijiste? (puedes marcar varios)</p>
    <div class="tm-ops">${TM_MOTIVOS[area].map(m => `<button type="button" class="tm-op" data-tm-op="${escapeHtml(m)}" onclick="tmElegir(this)">${escapeHtml(m)}</button>`).join('')}</div>
    ${TM_MOTIVOS[area].includes(TM_CAPSULA) ? `<div class="tm-cap" id="tm-cap" hidden>
      <p class="text-sm font-semibold text-slate-700 mb-1">¿Cuál cápsula?</p>
      ${capOps ? `<select id="tm-cap-sel" class="input w-full">${capOps}</select>` : '<p class="text-sm text-slate-500">Ya leyó todas las cápsulas.</p>'}
      <label class="flex items-center gap-2 mt-2 text-sm text-slate-700"><input type="checkbox" id="tm-cap-app" checked> Dejarla también en su app (le llega el aviso)</label>
    </div>` : ''}
  </div>`, `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button><button class="btn btn-primary" data-tm-guardar onclick="tmGuardar()">Marcar tocado</button>`));
};
window.tmElegir = (el) => {
  const m = el.dataset.tmOp;
  if (_tm.sel.has(m)) _tm.sel.delete(m); else _tm.sel.add(m);
  el.classList.toggle('on', _tm.sel.has(m));
  const cap = document.getElementById('tm-cap');
  if (cap) cap.hidden = !_tm.sel.has(TM_CAPSULA);
};
window.tmGuardar = async () => {
  const id = _tm.id, area = _tm.area;
  if (!_tm.sel.size) return toast('Marca qué le dijiste');
  const capSel = _tm.sel.has(TM_CAPSULA) ? ((document.getElementById('tm-cap-sel') || {}).value || null) : null;
  const enApp = !!(document.getElementById('tm-cap-app') || {}).checked;
  const fila = { cliente_id: id, fecha: fmt.hoy(), area, motivos: [..._tm.sel], capsula_id: capSel };
  try {
    const { error } = await sb.from('toques_marcas').insert(fila);
    if (error) { toast(/toques_marcas|relation|schema cache/i.test(error.message || '') ? `Falta correr ${TM_SQL} en Supabase` : 'No pude guardarlo'); return; }
  } catch (e) { toast('No pude guardarlo'); return; }
  let extra = '';
  if (capSel && typeof capDejar === 'function') {
    const sug = (typeof capDe === 'function' ? (capDe(id).sugs || []) : []).find(s => s.cap.id === capSel);
    const r = await capDejar(id, capSel, { motivo: sug ? sug.motivo : null, enApp });
    if (r.ok) extra = enApp ? (r.aviso ? ' · la cápsula quedó en su app y le llegó el aviso' : ' · la cápsula quedó en su app') : ' · cápsula registrada';
  }
  closeModal();
  toast(`Listo: ${TM_AREAS[area].toLowerCase()} tocado hoy${extra}`);
  _tq.datos = null; _tq.leido = 0;
  if (_currentView === 'toques') rerenderView();
};
window.tmQuitar = async (filaId) => {
  try {
    const { error } = await sb.from('toques_marcas').delete().eq('id', filaId);
    if (error) { toast('No pude quitarlo'); return; }
  } catch (e) { toast('No pude quitarlo'); return; }
  closeModal();
  toast('Marca quitada');
  _tq.datos = null; _tq.leido = 0;
  if (_currentView === 'toques') rerenderView();
};

(function () {
  const s = document.createElement('style');
  s.textContent = `
  html body.estilo-p #view .hj .tm-k1{width:24px;height:24px;border-radius:7px;border:2px solid #A9A59B!important;background:#fff;flex:none;display:grid;place-items:center;color:#fff!important;font:inherit;font-size:14px!important;font-weight:800;line-height:1;min-height:0;padding:0;box-shadow:none!important;cursor:pointer;position:relative}
  .tm-k1::after{content:'';position:absolute;inset:-10px -6px}
  html body.estilo-p #view .hj .tm-k1.k-tu{background:#1F1F1F;border-color:#1F1F1F!important}html body.estilo-p #view .hj .tm-k1.k-auto{background:#2F7A45;border-color:#2F7A45!important}html body.estilo-p #view .hj .tm-k1.k-falta{border-color:#C2571A!important}html body.estilo-p #view .hj .tm-k1:hover{box-shadow:0 0 0 3px rgba(31,31,31,.12)!important}
  .tm-dato{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .tm-wrap{margin-bottom:10px;min-width:180px}
  .tm-barra{display:flex;align-items:center;gap:7px;width:100%;box-sizing:border-box;padding:6px 8px;border-radius:9px;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer;text-align:left;line-height:1.25}
  .tm-barra .tm-txt{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .tm-barra .tm-txt b{font-weight:800}
  .tm-cuad{width:16px;height:16px;border-radius:5px;display:inline-grid;place-items:center;font-size:11px;font-weight:900;flex:none;box-sizing:border-box}
  .tm-tag{font-size:10.5px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;opacity:.8;flex:none}
  .tm-no{border:1.5px dashed #CFCAC0;color:#8E897F;background:#FCFBF8}
  .tm-no .tm-cuad,.tm-falta .tm-cuad{border:1.5px solid currentColor}
  .tm-falta{border:1.5px dashed #C9672B;color:#A84A08;background:#FDF3EA}
  .tm-auto{border:1.5px solid #E4F1E7;background:#E4F1E7;color:#2F7A45}
  .tm-auto .tm-cuad{background:#2F7A45;color:#fff}
  .tm-tu{border:1.5px solid #1F1F1F;background:#1F1F1F;color:#FCFBF8}
  .tm-tu .tm-cuad{background:#F2C94C;color:#1F1F1F}
  .tm-por{font-size:12px;color:#A84A08;margin-top:4px;line-height:1.3}
  .tm-hoy{margin-top:8px;max-width:300px}
  .tm-hoy-t{font-size:14.5px;font-weight:800;color:#1F1F1F;margin-bottom:2px}
  .tm-hoy-f{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;line-height:1.5}
  .tm-hoy-f b.ok{color:#2F7A45}
  .tm-hoy-f b.falta,.tm-hoy-nada.falta{color:#A84A08;font-weight:800}
  .tm-hoy-nada{font-size:12.5px;color:#6E6A63}
  .tm-ops{display:flex;flex-wrap:wrap;gap:8px}
  .tm-op{font:inherit;font-size:13.5px;font-weight:700;padding:7px 12px;border-radius:10px;border:1px solid #CFCAC0;background:#fff;cursor:pointer}
  .tm-op.on{background:#1F1F1F;color:#fff;border-color:#1F1F1F}
  .tm-cap{margin-top:12px;border:1px solid #E2DFD8;border-radius:12px;padding:12px;background:#F7F6F2}
  .tm-sem{border:1px solid #E2DFD8;border-radius:10px;overflow:hidden}
  .tm-sem-f{display:flex;justify-content:space-between;gap:10px;padding:7px 10px;border-bottom:1px solid #EFECE4;font-size:13px}
  .tm-sem-f:last-child{border-bottom:none}
  .tm-k{font-size:11.5px;font-weight:800;color:#2F7A45;white-space:nowrap}
  .tm-k.tu{color:#1F1F1F}`;
  document.head.appendChild(s);
})();
