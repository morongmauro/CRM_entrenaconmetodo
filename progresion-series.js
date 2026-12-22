// ── Progresión serie por serie ──────────────────────────────────────────
// Lo que el cliente registró en CADA serie (peso × reps), día por día, y cómo
// cambió frente a la misma serie de la vez anterior. Antes solo se veía la
// mejor serie del día. Sale en dos sitios, con los mismos datos (asiDatos):
//
//  1. Seguimiento → Entrenamiento → «Pesos y repeticiones»: tocas un ejercicio
//     (o Anterior / Siguiente) y al lado sale su tabla.
//  2. Constructor de rutinas → la nota de cada ejercicio (Asistencia y mesa de
//     4 columnas): sus últimas 3 veces, y «Ver todas sus veces».
//
// Solo lee. Carga DESPUÉS de entreno-asistencia.js y seguimiento-semana.js.
(function () {
  const LB = typeof ENT_LB_KG !== 'undefined' ? ENT_LB_KG : 0.45359237;
  const esc = (s) => escapeHtml(String(s ?? ''));
  const num = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const corta = (f) => { const [, m, d] = String(f).slice(0, 10).split('-').map(Number); return `${d} ${MES[m - 1]}`; };
  const kgDe = (l) => { const p = Number(l.peso); return !(p > 0) ? 0 : l.unidad === 'lb' ? p * LB : p; };
  const uniDe = (l) => (l.unidad === 'lb' ? 'lb' : 'kg');
  const e1rm = (kg, r) => kg * (1 + Math.min(r || 1, 20) / 30);

  // Una serie contra la misma serie de la vez anterior. Manda el peso; con el
  // mismo peso, las reps. Si bajó el peso pero compensó con reps, es un ajuste.
  function comparar(antes, ahora) {
    if (!antes) return { t: 'nueva', txt: '' };
    const ka = kgDe(antes), kb = kgDe(ahora), dr = Number(ahora.reps) - Number(antes.reps);
    const s = ahora.notas === 'segundos';
    const tr = (n) => (s ? `${Math.abs(n)} s` : `${Math.abs(n)} rep${Math.abs(n) === 1 ? '' : 's'}`);
    const u = uniDe(ahora), dif = kb - ka;
    // Si cambió de kg a lb, el redondeo no es una subida.
    const margen = uniDe(antes) === u ? 0.01 : 0.6;
    if (Math.abs(dif) > margen) {
      const d = `${num(Math.abs(u === 'lb' ? dif / LB : dif))} ${u}`;
      if (dif > 0) return { t: 'sube', txt: `+${d}` };
      if (e1rm(kb, Number(ahora.reps)) >= e1rm(ka, Number(antes.reps)) * 0.95 && dr > 0) return { t: 'ajuste', txt: `−${d}, +${tr(dr)}` };
      return { t: 'baja', txt: `−${d}` };
    }
    if (dr > 0) return { t: 'sube', txt: `+${tr(dr)}` };
    if (dr < 0) return { t: 'baja', txt: `−${tr(dr)}` };
    return { t: 'igual', txt: 'igual' };
  }

  // Todas las veces de un ejercicio: [{ fecha, origen, series: Map(clave → { l, cmp }) , prom }]
  window.prgVeces = (datos, ejercicioId) => {
    const ses = new Map((datos.sesiones || []).filter(s => s.estado === 'completada').map(s => [String(s.id), s]));
    const dias = new Map();
    for (const l of datos.series || []) {
      if (String(l.ejercicio_id) !== String(ejercicioId) || l.completada === false || !(Number(l.reps) > 0)) continue;
      const s = ses.get(String(l.sesion_id));
      if (!s) continue;
      if (!dias.has(s.fecha)) dias.set(s.fecha, { fecha: s.fecha, origen: s.origen, lineas: [] });
      dias.get(s.fecha).lineas.push(l);
    }
    const veces = [...dias.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
    let previa = null;
    for (const v of veces) {
      v.series = new Map();
      v.lineas.sort((a, b) => (a.serie_num || 0) - (b.serie_num || 0));
      for (const l of v.lineas) {
        const lado = l.lado && l.lado !== 'ambos' ? String(l.lado) : '';
        // La misma serie dos veces en un día (dos rutinas): va como la siguiente.
        let n = Number(l.serie_num) || 1;
        while (v.series.has(`${n}|${lado}`)) n++;
        const k = `${n}|${lado}`;
        v.series.set(k, { l, cmp: comparar(previa && previa.series.get(k) ? previa.series.get(k).l : null, l) });
      }
      const ls = [...v.series.values()].map(x => x.l), con = ls.filter(l => kgDe(l) > 0);
      const u = con.length && con.every(l => uniDe(l) === 'lb') ? 'lb' : 'kg';
      v.prom = {
        u, peso: con.length ? con.reduce((a, l) => a + kgDe(l), 0) / con.length / (u === 'lb' ? LB : 1) : 0,
        kg: con.length ? con.reduce((a, l) => a + kgDe(l), 0) / con.length : 0,
        reps: ls.reduce((a, l) => a + Number(l.reps), 0) / ls.length, seg: ls.every(l => l.notas === 'segundos'),
      };
      const cmp = [...v.series.values()].map(x => x.cmp).filter(c => c.t !== 'nueva');
      v.sube = cmp.filter(c => c.t === 'sube').length; v.baja = cmp.filter(c => c.t === 'baja').length; v.de = cmp.length;
      previa = v;
    }
    return veces;
  };

  const ICO = { sube: '▲ ', baja: '▼ ', igual: '= ', ajuste: '', nueva: '' };
  const serieTxt = (l, unidadEnCelda) => {
    const r = l.notas === 'segundos' ? `${l.reps} s` : l.reps;
    return kgDe(l) > 0 ? `${num(Number(l.peso))}${unidadEnCelda ? ` ${uniDe(l)}` : ''} <i>×</i> ${r}` : `${r}${l.notas === 'segundos' ? '' : ' reps'}`;
  };
  const claves = (veces) => [...new Set(veces.flatMap(v => [...v.series.keys()]))].sort((a, b) => {
    const [na, la] = a.split('|'), [nb, lb] = b.split('|'); return na - nb || la.localeCompare(lb);
  });

  window.prgTablaHTML = (veces, { compacta = false } = {}) => {
    const todas = veces.flatMap(v => [...v.series.values()].map(x => x.l)).filter(l => kgDe(l) > 0);
    const unidades = [...new Set(todas.map(uniDe))];
    const mezcla = unidades.length > 1;
    const ult = veces.length - 1, cl = (i) => (i === ult ? ' class="ult"' : '');
    const fila = (k) => {
      const [n, lado] = k.split('|');
      return `<tr><th scope="row">${compacta ? 'S' : 'Serie '}${n}${lado ? ` ${esc(lado.slice(0, 3))}` : ''}</th>${veces.map((v, i) => {
        const x = v.series.get(k);
        if (!x) return `<td${cl(i)}><span class="prg-no">—</span></td>`;
        // En la nota del constructor, una línea por serie: el cambio es la flecha.
        if (compacta) return `<td${cl(i)} data-prg-c="${x.cmp.t}"${x.cmp.txt ? ` title="${x.cmp.txt} que la vez anterior"` : ''}><b>${serieTxt(x.l, mezcla)}</b>${ICO[x.cmp.t] ? `<span class="prg-${x.cmp.t}">${ICO[x.cmp.t].trim()}</span>` : ''}</td>`;
        return `<td${cl(i)} data-prg-c="${x.cmp.t}"><b>${serieTxt(x.l, mezcla)}</b>${x.cmp.txt ? `<span class="prg-${x.cmp.t}">${ICO[x.cmp.t]}${x.cmp.txt}</span>` : ''}</td>`;
      }).join('')}</tr>`;
    };
    return `<div class="prg-w"><table class="prg-t${compacta ? ' prg-c' : ''}" data-prg-tabla>
      <thead><tr><th>${mezcla || !unidades.length ? '' : `${unidades[0]}${compacta ? '' : ' × reps'}`}</th>${veces.map((v, i) => `<th${cl(i)}>${corta(v.fecha)}${v.origen === 'importada' ? '<small>app anterior</small>' : ''}</th>`).join('')}</tr></thead>
      <tbody>${claves(veces).map(fila).join('')}</tbody>
      <tfoot><tr data-prg-prom><th scope="row">${compacta ? 'Prom.' : 'Promedio'}</th>${veces.map((v, i) => compacta ? `<td${cl(i)}><b>${v.prom.peso ? `${num(v.prom.peso)}${mezcla ? ` ${v.prom.u}` : ''} <i>×</i> ` : ''}${num(v.prom.reps)}${v.prom.seg ? ' s' : v.prom.peso ? '' : ' reps'}</b></td>` : `<td${cl(i)}><b>${v.prom.peso ? `${num(v.prom.peso)} ${v.prom.u}` : `${num(v.prom.reps)} ${v.prom.seg ? 's' : 'reps'}`}</b>${v.prom.peso ? `<span>${num(v.prom.reps)} ${v.prom.seg ? 's' : 'reps'}</span>` : ''}</td>`).join('')}</tr>
      ${compacta ? '' : `<tr><th scope="row">Subió en</th>${veces.map((v, i) => `<td${cl(i)}>${v.de ? `${v.sube} de ${v.de} serie${v.de === 1 ? '' : 's'}` : '—'}</td>`).join('')}</tr>`}</tfoot>
    </table></div>`;
  };

  // En una frase: del primer día que se ve al último, y qué series movió la última vez.
  function resumen(veces) {
    if (!veces.length) return '';
    const a = veces[0], z = veces[veces.length - 1], p = [];
    if (veces.length > 1) {
      if (a.prom.peso && z.prom.peso) {
        const u = z.prom.u, f = u === 'lb' ? LB : 1, d = (z.prom.kg - a.prom.kg) / f;
        p.push(`peso promedio de ${num(a.prom.kg / f)} a ${num(z.prom.kg / f)} ${u}${Math.abs(d) >= 0.05 ? ` <b class="prg-${d > 0 ? 'sube' : 'baja'}">(${d > 0 ? '+' : '−'}${num(Math.abs(d))} ${u})</b>` : ''}`);
      }
      p.push(`${z.prom.seg ? 'segundos' : 'reps'} de ${num(a.prom.reps)} a ${num(z.prom.reps)}`);
    }
    const de = (t) => [...z.series.entries()].filter(([, x]) => x.cmp.t === t).map(([k]) => k.split('|')[0]).filter((x, i, l) => l.indexOf(x) === i);
    const lista = (xs) => (xs.length > 1 ? `las series ${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : `la serie ${xs[0]}`);
    const s = de('sube'), b = de('baja'), ig = de('igual');
    const ult = [s.length && `subió en ${lista(s)}`, b.length && `bajó en ${lista(b)}`, ig.length && !s.length && !b.length && 'igual que la vez anterior'].filter(Boolean).join('; ');
    return `<p class="prg-r" data-prg-resumen>${p.length ? `<b>Del ${corta(a.fecha)} al ${corta(z.fecha)}:</b> ${p.join('; ')}.` : ''}${ult ? ` <b>La última vez</b> ${ult}.` : ''}</p>`;
  }

  // ── Constructor: la nota de cada ejercicio ──────────────────────────────
  window.prgNotaHTML = (datos, clienteId, ejercicioId) => {
    const v = prgVeces(datos, ejercicioId);
    if (!v.length) return '';
    return `<div class="prg-nota" data-prg-nota>${prgTablaHTML(v.slice(-3), { compacta: true })}</div>`;
  };
  // Va debajo de la sugerencia: con más de 3 veces, la tabla completa.
  window.prgTodasHTML = (datos, clienteId, ejercicioId) => {
    const n = prgVeces(datos, ejercicioId).length;
    return n > 3 ? `<button type="button" class="prg-lk" data-prg-todas onclick="prgVerTodas('${esc(clienteId)}','${esc(ejercicioId)}')">Ver sus ${n} veces ›</button>` : '';
  };
  window.prgVerTodas = async (clienteId, ejercicioId) => {
    const d = await asiDatos(clienteId);
    const v = prgVeces(d, ejercicioId);
    openModal(modalShell(esc(nombreDe(d, ejercicioId)), `<div data-prg-modal>${prgTablaHTML(v)}${resumen(v)}</div>`), { wide: true });
    alFinal(document.querySelector('[data-prg-modal]'));
  };

  // ── Seguimiento: un ejercicio a la vez ──────────────────────────────────
  const _p = { cid: null, id: null, vista: 'ultimas', datos: null, semana: [] };
  function nombreDe(d, id) {
    const l = (d.series || []).find(x => String(x.ejercicio_id) === String(id));
    return (l && l.ejercicios && entNombres(l.ejercicios).grande) || 'Ejercicio';
  }
  const alFinal = (raiz) => { if (raiz) raiz.querySelectorAll('.prg-w, .prg-t').forEach(w => { w.scrollLeft = w.scrollWidth; }); };
  // El ciclo de un día: el último que ya había empezado.
  const cicloDe = (d, fecha) => (d.fases || []).filter(f => f.fecha_inicio && f.fecha_inicio <= fecha).sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio)).pop() || null;

  window.prgMontar = async (c, S) => {
    const card = document.querySelector('#seg-semana [data-es-sobrecarga]');
    if (!card || !c || typeof asiDatos !== 'function') return;
    const ids = (S.sobre || []).map(x => String(x.ejercicio_id));
    if (!ids.length) return;
    const g = document.createElement('div'); g.className = 'prg-g';
    card.replaceWith(g); g.appendChild(card);
    g.insertAdjacentHTML('beforeend', '<div class="es-card prg-det" data-prg-det><div class="es-vacio">Leyendo sus series…</div></div>');
    if (_p.cid !== c.id) { _p.id = null; _p.vista = 'ultimas'; }
    _p.cid = c.id; _p.semana = ids;
    if (!_p.id || !ids.includes(_p.id)) _p.id = ids[0];
    try { _p.datos = await asiDatos(c.id); } catch (e) { _p.datos = null; }
    if (_p.cid === c.id) pintar();
  };
  function pintar() {
    const det = document.querySelector('[data-prg-det]');
    if (!det) return;
    if (!_p.datos) { det.innerHTML = '<div class="es-vacio">No pude leer sus series. Recarga la página.</div>'; return; }
    document.querySelectorAll('[data-prg-fila]').forEach(f => f.classList.toggle('prg-on', f.dataset.prgFila === _p.id));
    const d = _p.datos, todas = prgVeces(d, _p.id), hoy = fmt.hoy();
    const act = cicloDe(d, hoy), orden = (d.fases || []).filter(f => f.fecha_inicio).sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio));
    const ant = act ? orden[orden.indexOf(act) - 1] || null : null;
    const de = (f) => (f ? todas.filter(v => (cicloDe(d, v.fecha) || {}).id === f.id) : []);
    const vistas = [['ultimas', 'Últimas 5 veces', todas.slice(-5)], ['ciclo', 'Este ciclo', de(act)], ['anterior', 'Ciclo anterior', de(ant)], ['todo', `Todas (${todas.length})`, todas]]
      .filter(([k, , v]) => k === 'ultimas' || (v.length && (k !== 'todo' || todas.length > 5)));
    const sel = vistas.find(v => v[0] === _p.vista) || vistas[0];
    // Lo que le mandaste: su renglón en el ciclo más reciente que lo tiene.
    const iF = new Map((d.fases || []).map((f, i) => [f.id, i])), rF = new Map((d.rutinas || []).map(r => [r.id, r.fase_id]));
    // No el de un ciclo que todavía no empieza.
    const pr = (d.lineas || []).filter(l => { const f = d.fases[iF.get(rF.get(l.rutina_id))]; return String(l.ejercicio_id) === _p.id && f && (!f.fecha_inicio || f.fecha_inicio <= hoy); })
      .sort((a, b) => iF.get(rF.get(a.rutina_id)) - iF.get(rF.get(b.rutina_id))).pop();
    const fPr = pr ? d.fases[iF.get(rF.get(pr.rutina_id))] : null;
    // Los de la semana primero; después, el resto de los que ha hecho.
    const otros = new Map();
    (d.series || []).forEach(l => { const k = String(l.ejercicio_id); if (!_p.semana.includes(k) && l.ejercicios && Number(l.reps) > 0) otros.set(k, entNombres(l.ejercicios).grande); });
    const opt = (k, n) => `<option value="${esc(k)}" ${k === _p.id ? 'selected' : ''}>${esc(n)}</option>`;
    const i = _p.semana.indexOf(_p.id);
    det.innerHTML = `
      <div class="prg-h"><b class="prg-n" data-prg-nombre>${esc(nombreDe(d, _p.id))}</b>
        ${_p.semana.length > 1 ? `<span class="prg-nav"><button type="button" class="prg-b" data-prg-ant onclick="prgMover(-1)">‹ Anterior</button><button type="button" class="prg-b" data-prg-sig onclick="prgMover(1)">Siguiente ›</button>${i >= 0 ? `<span class="prg-m">${i + 1} de ${_p.semana.length}</span>` : ''}</span>` : ''}</div>
      ${pr ? `<div class="prg-m">Le mandaste ${esc(pr.series || '?')} series de ${esc(pr.reps || '?')}${/^\s*\d+(\s*-\s*\d+)?\s*$/.test(String(pr.reps || '')) ? ' reps' : ''}${fPr ? ` · ${esc(fPr.nombre)}` : ''}</div>` : ''}
      <div class="em-tabs prg-tabs">${vistas.map(([k, t]) => `<button type="button" class="${k === sel[0] ? 'on' : ''}" data-prg-vista="${k}" onclick="prgVista('${k}')">${t}</button>`).join('')}</div>
      ${sel[2].length ? prgTablaHTML(sel[2]) + resumen(sel[2]) : '<div class="es-vacio">Todavía no registra series con reps de este ejercicio.</div>'}
      ${otros.size ? `<label class="prg-otros prg-m">Ver otro ejercicio <select data-prg-otro onchange="prgElegir(this.value)"><optgroup label="Esta semana">${_p.semana.map(k => opt(k, nombreDe(d, k))).join('')}</optgroup><optgroup label="Los demás que ha hecho">${[...otros].sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => opt(k, n)).join('')}</optgroup></select></label>` : ''}`;
    alFinal(det);
  }
  window.prgVista = (v) => { _p.vista = v; pintar(); };
  window.prgElegir = (id, ev) => {
    if (ev && ev.target.closest('button')) return;   // la foto abre su ventana
    _p.id = String(id); pintar();
    const det = document.querySelector('[data-prg-det]');
    if (ev && det && innerWidth < 1100) det.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  window.prgMover = (n) => { const l = _p.semana, i = l.indexOf(_p.id); prgElegir(l[(Math.max(i, 0) + n + l.length) % l.length]); };

  const st = document.createElement('style');
  st.textContent = `
    .prg-g{display:grid;grid-template-columns:minmax(300px,400px) minmax(0,1fr);gap:14px;align-items:start}
    .prg-g>.es-card{margin:0}
    @media (max-width:1100px){.prg-g{grid-template-columns:minmax(0,1fr)}}
    .prg-g [data-prg-fila]{cursor:pointer;border-radius:12px;padding-left:8px;padding-right:8px;border-top-color:transparent!important}
    .prg-g [data-prg-fila]:hover{background:rgba(31,31,31,.035)}
    .prg-g .prg-on{background:#F3F1EB!important;box-shadow:inset 3px 0 0 #F2C94C}
    .prg-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px 20px}.prg-n{font-size:20px;font-weight:800;color:#1F1F1F}
    .prg-nav{display:inline-flex;align-items:center;gap:8px}.prg-m{font-size:14px;color:#55534E}
    .prg-b{border:0;box-shadow:inset 0 0 0 1px rgba(31,31,31,.22);border-radius:999px;background:#fff;padding:6px 13px;font:inherit;font-size:13.5px;font-weight:600;color:#1F1F1F;cursor:pointer}
    .prg-b:hover{background:#F7F6F3}.prg-tabs{margin:10px 0 4px;overflow-x:auto;scrollbar-width:none}.prg-tabs button{white-space:nowrap;flex:none}
    .prg-g .es-sb-n{white-space:normal}
    .prg-w{overflow-x:auto;scrollbar-width:thin}
    .prg-t{border-collapse:separate;border-spacing:0;width:100%;font-variant-numeric:tabular-nums;color:#1F1F1F}
    #view .prg-t th,#modal-box .prg-t th,.prg-t th{text-align:left;font-size:13.5px!important;font-weight:600!important;color:#55534E!important;padding:8px 12px;white-space:nowrap;background:none!important;text-transform:none;letter-spacing:0}
    .prg-t thead th small{display:block;font-size:13px;font-weight:500;color:#6E6A63}
    .prg-t td{padding:8px 12px!important;white-space:nowrap;vertical-align:top;border:0}
    .prg-t tbody tr>*,.prg-t tfoot tr>*{border-top:1px solid rgba(31,31,31,.08)!important}
    .prg-t tfoot tr:first-child>*{border-top:2px solid rgba(31,31,31,.18)!important}
    #view .prg-t tr>th:first-child,#modal-box .prg-t tr>th:first-child{position:sticky;left:0;background:#fff!important;z-index:1}
    .prg-t .ult{background:#FAF8F2!important}.prg-t thead .ult{color:#1F1F1F!important}
    .prg-t td b{display:block;font-size:16px;font-weight:700}.prg-t td b i{font-style:normal;font-weight:500;color:#8B877F}
    .prg-t td span{display:block;font-size:13.5px;font-weight:600;color:#55534E}
    .prg-t td .prg-sube,.prg-r .prg-sube{color:#2F7A45}.prg-t td .prg-baja,.prg-r .prg-baja{color:#C2392C}.prg-t td .prg-no{color:#8B877F}
    .prg-r{margin-top:12px;font-size:15px;line-height:1.5;color:#1F1F1F}
    .prg-otros{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:14px}.prg-otros select{max-width:320px;width:auto}
    .prg-nota{margin-top:4px}.prg-c th,#view .prg-c th,html body.estilo-p.crm-orden #view table.prg-c thead tr th,#view table.prg-c tr>th{padding:2px 3px!important;font-size:13px!important;line-height:18px!important;height:auto!important;letter-spacing:0!important}.prg-c td,#view table.prg-c tbody td,#view table.prg-c tfoot td{padding:2px 3px!important;font-size:14px!important;line-height:18px!important}
    .prg-c th:first-child{padding-left:0!important}
    #view .prg-c td b,#view .prg-c td span{display:inline;font-size:14px!important;line-height:18px!important;letter-spacing:-.01em}#view .prg-c td span{margin-left:3px;font-size:13px!important}#view .prg-c td b i{margin:0 -2px}#view .prg-c svg{width:9px!important;height:9px!important}#view .prg-lk{padding:2px 0;font-size:13.5px!important}
    .prg-lk{border:0;background:none;padding:4px 0;font:inherit;font-size:13.5px;font-weight:600;color:#2752A8;cursor:pointer}.prg-lk:hover{text-decoration:underline;text-underline-offset:3px}`;
  document.head.appendChild(st);
})();
