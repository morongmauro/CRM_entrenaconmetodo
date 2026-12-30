// =====================================================
// SEGUIMIENTO · CUMPLIMIENTO DEL CICLO
// =====================================================
// En Seguimiento, debajo del calendario de la semana: el % de cumplimiento
// del CICLO de cada cliente. El 100 % es su ciclo, de la fecha de inicio a la
// de fin (fecha_inicio + semanas), para poder decírselo.
//   · Entrenamiento: rutinas de fuerza hechas / rutinas que le tocaban en el
//     ciclo hasta hoy (lo que hizo otro día sin moverlo cuenta, igual que en
//     la semana). Lo que le toca todavía no cuenta en contra.
//   · Alimentación: días en su meta (±10 % de calorías contra la meta de ESE
//     día) / días del ciclo hasta hoy. El día sin registro cuenta como no
//     cumplido (hoy solo cuenta si ya registró).
//   · Cardio, si le pusiste: hecho / lo que le tocaba.
//   · Debajo de cada %, la comparación con el ciclo anterior (en puntos).
// «Ciclo actual» va hasta hoy; «Ciclo anterior», completo. Abajo, el mensaje
// para el cliente con sus números, para copiar y pegar en WhatsApp.
//
// Usa lo mismo que la semana (seguimiento-semana.js: esLeer y esCalcular):
// el reparto de rutinas de su ciclo, lo que se movió, los eventos del
// calendario y la comida del Mealtracker (month_days, 120 días).
// Carga DESPUÉS de seguimiento-semana.js.
// =====================================================

const _sm = { elegido: {}, cache: {}, ultimo: null };
// Días de comida que manda la app (api/coach-data › month_days).
const SM_DIAS_COMIDA = 120;

const smFin = (f) => (f.fecha_inicio && Number(f.semanas) > 0 ? evtSumarDias(f.fecha_inicio, Number(f.semanas) * 7 - 1) : null);
const smNombre = (f) => String((f && f.nombre) || 'el ciclo').trim();

// Sus ciclos (los que ve en su app), del más viejo al más nuevo, hasta el
// que corre hoy.
async function smCiclos(c) {
  const hoy = fmt.hoy();
  let fases = [];
  try { const { data, error } = await sb.from('fases').select('*').eq('cliente_id', c.id); if (!error) fases = data || []; } catch (e) { /* sin ciclos */ }
  return fases.filter(f => f.fecha_inicio && f.estado !== 'archivada' && f.visible_cliente !== false && f.fecha_inicio <= hoy)
    .sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio));
}

// Sin un ciclo corriendo también hay calendario: el mes en curso y, si ya le
// armaste el siguiente, hasta que ese termine. `_mes` marca que no es un ciclo.
async function smMes(c) {
  const hoy = fmt.hoy();
  let fases = [];
  try { const { data, error } = await sb.from('fases').select('*').eq('cliente_id', c.id); if (!error) fases = data || []; } catch (e) { /* sin ciclos */ }
  const prox = fases.filter(f => f.fecha_inicio && f.estado !== 'archivada' && f.fecha_inicio > hoy).sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio))[0] || null;
  const ini = esLunes(`${hoy.slice(0, 7)}-01`), l = esLunes(hoy);
  const finMes = evtSumarDias(esLunes(evtSumarDias(evtSumarDias(`${hoy.slice(0, 7)}-01`, 32).slice(0, 7) + '-01', -1)), 6);
  const fin = [finMes, evtSumarDias(l, 13), (prox && evtSumarDias(esLunes(smFin(prox) || prox.fecha_inicio), 6)) || ''].sort().pop();
  return { id: `mes-${hoy}-${prox ? `${prox.id}-${prox.fecha_inicio}` : ''}`, _mes: true, prox, nombre: 'Este mes', fecha_inicio: ini, semanas: Math.round((evtDia(fin) - evtDia(ini)) / 604800000) || 1 };
}

async function smLeer(c, fase) {
  const k = `${c.id}|${fase.id}`;
  const x = _sm.cache[k];
  if (x && Date.now() - x.en < 120000) return x.p;
  const p = smLeerYa(c, fase);
  _sm.cache[k] = { p, en: Date.now() };
  p.catch(() => { delete _sm.cache[k]; });
  return p;
}

async function smLeerYa(c, fase) {
  const hoy = fmt.hoy();
  const ini = fase.fecha_inicio, fin = smFin(fase) || hoy;
  const corte = fin < hoy ? fin : hoy;
  // La lectura de la última semana del ciclo (sus planes, los eventos y la
  // comida) y, aparte, las sesiones y el cardio del ciclo entero: la de la
  // semana trae solo 6 semanas de sesiones y 2 de cardio.
  // (Sin ciclo corriendo: desde la semana en que empieza el que viene.)
  const D = await esLeer(c, esLunes(fase._mes && fase.prox ? fase.prox.fecha_inicio : corte), { plan: true });
  const leer = async (q) => { try { const { data, error } = await q; return error ? null : (data || []); } catch (e) { return null; } };
  const sesiones = (cols) => leer(sb.from('sesiones').select(cols).eq('cliente_id', c.id).gte('fecha', ini).lte('fecha', corte));
  const [ses, regs, acts, cat, , meds, fotos, pagos] = await Promise.all([
    (async () => (await sesiones('id, fecha, estado, rpe, rutina_id, fase_id, origen, created_at, rutinas(nombre)')) || sesiones('id, fecha, estado, rpe, rutina_id, fase_id'))(),
    typeof evtDb !== 'undefined' ? evtDb.registros(c.id, ini).catch(() => null) : null,
    leer(sb.from('actividades').select('*').eq('cliente_id', c.id).gte('fecha', ini).lte('fecha', fin)),
    typeof evtCatalogo === 'function' ? evtCatalogo().catch(() => []) : [],
    typeof ausCargar === 'function' ? ausCargar().catch(() => null) : null,
    leer(sb.from('mediciones_corporales').select('id, fecha, peso, grasa_pct').eq('cliente_id', c.id).gte('fecha', ini).lte('fecha', corte)),
    leer(sb.from('fotos_progreso').select('id, fecha').eq('cliente_id', c.id).gte('fecha', ini).lte('fecha', corte)),
    leer(sb.from('pagos').select('mes, pagado, monto, fecha_pago').eq('cliente_id', c.id).gte('mes', ini.slice(0, 7)).lte('mes', fin.slice(0, 7))),
  ]);
  const DM = { ...D, sesiones: ses || D.sesiones, registros: regs || D.registros, actividades: acts || D.actividades };
  const dias = [];
  // Hasta el fin del ciclo: lo que viene sale «pendiente» (no cuenta en
  // contra; es lo que le queda).
  for (let l = esLunes(ini); l <= fin; l = evtSumarDias(l, 7)) {
    esCalcular(DM, l, hoy).dias.forEach(d => { if (d.f >= ini && d.f <= fin) dias.push(d); });
  }
  smContar(DM, dias, c, cat || []);
  smRegistros(DM, dias, c, { ini, fin, hoy, meds: meds || [], fotos: fotos || [], pagos: pagos || [] });
  return smCalcular(DM, dias, { fase, ini, fin, hoy });
}

// Lo que pasó cada día, para leerlo en el calendario: qué rutina hizo, si la
// cambió de día (y a cuál), si estaba de vacaciones o de viaje, y su cardio o
// deporte. Un día fuera sin entrenar queda «fuera»: no le cuenta como falta.
function smContar(D, dias, c, cat) {
  const dia10 = (x) => String(x || '').slice(0, 10);
  const nombreAct = (a) => a.titulo || (cat.find(x => x.slug === a.tipo) || {}).nombre || String(a.tipo || 'Actividad').replace(/_/g, ' ');
  const fuera = typeof ausDeCliente === 'function' ? ausDeCliente(c.id) : [];
  const por = Object.fromEntries(dias.map(d => [d.f, d]));
  const semana = (f) => { const l = esLunes(f); return [0, 1, 2, 3, 4, 5, 6].map(k => evtSumarDias(l, k)).filter(x => por[x]); };
  dias.forEach(d => {
    const p = D.planes.find(x => d.f >= x.fase.fecha_inicio && (!x.fin || d.f <= x.fin)), fn = p && p.rutinaDe;
    const id = (r) => (r && r.id) || null;
    if (fn && fn.base) {
      const base = fn.base(d.f);
      d.segunda = fn.segunda ? fn.segunda(d.f) : null;
      if (id(d.plan) !== id(base)) {
        d.quien = fn.quien ? fn.quien(d.f) : null;
        d.base = base;
        if (d.plan) d.vino = semana(d.f).find(g => g !== d.f && id(fn.base(g)) === d.plan.id && id(fn(g)) !== d.plan.id) || null;
        if (base) d.paso = semana(d.f).find(g => g !== d.f && id(fn(g)) === base.id && id(fn.base(g)) !== base.id) || null;
      }
    }
    // La hizo otro día sin moverla en el calendario.
    if (d.fuerza === 'cubierto') {
      const g = semana(d.f).find(x => x !== d.f && por[x].ses.some(s => s.rutina_id === d.plan.id) && id(por[x].plan) !== d.plan.id);
      if (g) { d.paso = g; por[g].vino = d.f; }
    }
    // La empezó y no pulsó «Terminar»: se ve «a medias» (no cuenta como hecha).
    d.medio = d.ses.length ? null : (D.sesiones || []).find(s => s.estado === 'en_curso' && dia10(s.fecha) === d.f) || null;
    d.aus = fuera.find(a => dia10(a.desde) <= d.f && dia10(a.hasta) >= d.f) || null;
    if (d.aus && d.plan && (d.fuerza === 'falto' || d.fuerza === 'pendiente')) d.fuerza = 'fuera';
    // Cardio y deporte: lo que registró y lo que tenía puesto en el calendario.
    const suyas = (D.actividades || []).filter(a => dia10(a.fecha) === d.f), evs = (D.eventosPorFecha[d.f] || []).filter(e => e.tipo === 'actividad');
    const marcado = (e) => (D.registros || []).some(r => r.estado === 'hecho' && r.evento_id === e.id && dia10(r.fecha) === d.f);
    d.acts = [...suyas.map(a => ({ n: nombreAct(a), min: a.duracion_min || null, km: a.distancia_km || null })),
      ...evs.filter(e => marcado(e) && !suyas.some(a => a.evento_id === e.id)).map(e => ({ n: e.titulo || 'Cardio', min: e.duracion_min || null }))];
    d.actPend = evs.filter(e => !marcado(e) && !suyas.some(a => a.evento_id === e.id)).map(e => e.titulo || 'Cardio');
  });
}

// Lo demás que se ve en su calendario: su fecha de pago (y si ya pagó), los
// bloques complementarios, y el peso, las medidas, las fotos, las citas y las
// notas, tanto lo que le pusiste como lo que registró por su cuenta.
function smRegistros(D, dias, c, { ini, fin, hoy, meds, fotos, pagos }) {
  const dia10 = (x) => String(x || '').slice(0, 10), n1 = (x) => String(Math.round(Number(x) * 10) / 10).replace('.', ',');
  const fuera = typeof ausDeCliente === 'function' ? ausDeCliente(c.id) : [];
  const cortes = typeof entCortes === 'function' ? entCortes(c, entCambiosCorte(c, fuera), ini, fin) : new Map();
  const CORTO = { medidas: 'Medidas', medicion: 'Medidas', peso: 'Peso', fotos: 'Fotos', cita: 'Cita', nota: 'Nota', descanso: 'Descanso' };
  dias.forEach(d => {
    const ms = meds.filter(m => dia10(m.fecha) === d.f), fs = fotos.filter(x => dia10(x.fecha) === d.f), k = cortes.get(d.f);
    const hecho = (e) => (D.registros || []).some(r => r.estado === 'hecho' && r.evento_id === e.id && dia10(r.fecha) === d.f) || (e.tipo === 'fotos' ? fs.length > 0 : ['peso', 'medidas', 'medicion'].includes(e.tipo) ? ms.length > 0 : false);
    d.regs = (D.eventosPorFecha[d.f] || []).filter(e => CORTO[e.tipo]).map(e => ({ t: e.tipo, n: CORTO[e.tipo], hecho: hecho(e), marca: ['peso', 'medidas', 'medicion', 'fotos'].includes(e.tipo), txt: e.titulo || CORTO[e.tipo] }));
    const m = ms[ms.length - 1];
    if (m) {
      const v = [m.peso != null && `${n1(m.peso)} kg`, m.grasa_pct != null && `${n1(m.grasa_pct)} % de grasa`].filter(Boolean).join(' y '), r = d.regs.find(x => ['peso', 'medidas', 'medicion'].includes(x.t));
      if (r) Object.assign(r, { n: m.peso != null ? `${n1(m.peso)} kg` : r.n, txt: `${r.txt}: ${v}` }); else d.regs.push({ t: 'peso', n: m.peso != null ? `${n1(m.peso)} kg` : 'Medidas', hecho: true, marca: true, txt: `registró ${v}` });
    }
    if (fs.length && !d.regs.some(x => x.t === 'fotos')) d.regs.push({ t: 'fotos', n: 'Fotos', hecho: true, marca: true, txt: `subió ${fs.length} foto${fs.length === 1 ? '' : 's'}` });
    if (k) {
      const p = pagos.find(x => x.mes === d.f.slice(0, 7)), libre = p && Number(p.monto) === 0;
      d.pago = k.tipo === 'movido' ? { e: 'movido', a: k.a } : { e: p && p.pagado ? 'si' : libre ? 'libre' : d.f >= hoy ? 'viene' : p ? 'no' : 'nada', el: p && p.pagado ? dia10(p.fecha_pago) || null : null, de: k.tipo === 'nuevo' ? k.de : null };
    }
    const q = D.planes.find(x => d.f >= x.fase.fecha_inicio && (!x.fin || d.f <= x.fin));
    d.bloques = q && typeof bqDelDia === 'function' ? bqDelDia(q.fase, q.rutinas || [], d.f).map(b => ({ n: b.nombre, hecho: (D.sesiones || []).some(s => s.rutina_id === b.id && s.estado === 'completada' && dia10(s.fecha) === d.f) })) : [];
  });
}

function smCalcular(D, dias, { fase, ini, fin, hoy }) {
  const dia10 = (x) => String(x || '').slice(0, 10);
  // Fuerza
  const tocaban = dias.filter(d => d.plan && d.fuerza !== 'pendiente' && d.fuerza !== 'fuera');
  const hechas = tocaban.filter(d => d.fuerza === 'hecho' || d.fuerza === 'cubierto');
  const F = {
    plan: tocaban.length, hechas: hechas.length,
    faltaron: tocaban.filter(d => d.fuerza === 'falto').length,
    pct: tocaban.length ? hechas.length / tocaban.length : null,
  };
  // Lo que le queda del ciclo (de hoy al fin): las rutinas que le tocan.
  F.quedan = dias.filter(d => d.fuerza === 'pendiente').length;
  // Cardio que le pusiste en el calendario
  const hechos = new Set([
    ...(D.registros || []).filter(r => r.estado === 'hecho').map(r => `${r.evento_id}:${dia10(r.fecha)}`),
    ...(D.actividades || []).filter(a => a.evento_id).map(a => `${a.evento_id}:${dia10(a.fecha)}`),
  ]);
  const C = { plan: 0, hechos: 0 };
  dias.forEach(d => (D.eventosPorFecha[d.f] || []).filter(e => e.tipo === 'actividad').forEach(e => {
    const si = hechos.has(`${e.id}:${d.f}`);
    if (si || d.f < hoy) { C.plan++; if (si) C.hechos++; }
  }));
  C.pct = C.plan ? C.hechos / C.plan : null;
  // Comida
  // De vacaciones o de viaje y sin registrar: no le cuenta en contra (igual que en fuerza).
  const fuera = new Set(dias.filter(d => d.aus).map(d => d.f));
  const corte = fin < hoy ? fin : hoy;
  let K = null;
  if (D.comida) {
    const md = D.comida.month_days || D.comida.recent_days || {};
    const fechas = [];
    for (let f = ini; f <= corte; f = evtSumarDias(f, 1)) fechas.push(f);
    const reg = (f) => md[f] && Number(md[f].kcal) > 0;
    const base = fechas.filter(f => reg(f) || (f < hoy && !fuera.has(f)));
    const enMeta = base.filter(f => {
      const v = md[f];
      return reg(f) && Number(v.goal_kcal) > 0 && Math.abs(Number(v.kcal) - Number(v.goal_kcal)) <= Number(v.goal_kcal) * 0.1;
    });
    const conMeta = base.some(f => reg(f) && Number(md[f].goal_kcal) > 0);
    // Lo que alcanza a mandar la app: sin month_days (versión vieja), 14 días.
    const dias = D.comida.month_days ? SM_DIAS_COMIDA : 14;
    K = {
      base: base.length, dias: base.filter(reg).length, enMeta: enMeta.length, conMeta,
      pct: base.length && conMeta ? enMeta.length / base.length : null,
      parcial: ini < evtSumarDias(hoy, -dias), diasDatos: dias,
    };
  }
  const semanas = Number(fase.semanas) > 0 ? Number(fase.semanas) : null;
  const semana = Math.max(1, Math.floor((evtDia(corte) - evtDia(ini)) / 604800000) + 1);
  return { dias, fase, ini, fin, hoy, cerrado: fin < hoy, semana: semanas ? Math.min(semana, semanas) : semana, semanas, F, C, K };
}

// ── El mensaje para el cliente ──────────────────────────────────────────
function smMensaje(c, M, A = null) {
  const n = typeof dlgTrato === 'function' ? dlgTrato(c) : String(c.nombre || '').split(/\s+/)[0];
  const p = (x) => `${Math.round(x * 100)} %`;
  const lineas = [];
  const antes = (x) => (x != null ? ` · ciclo anterior ${p(x)}` : '');
  const cmp = smComparar(M, A);
  if (M.F.pct != null) lineas.push(`· Entrenamiento: ${p(M.F.pct)} (${M.F.hechas} de ${M.F.plan} rutinas)${antes(cmp.F)}`);
  if (M.C.pct != null) lineas.push(`· Cardio: ${p(M.C.pct)} (${M.C.hechos} de ${M.C.plan})${antes(cmp.C)}`);
  if (M.K && M.K.pct != null) lineas.push(`· Alimentación: ${p(M.K.pct)} (${M.K.enMeta} de ${M.K.base} días en tu meta)${antes(cmp.K)}`);
  if (!lineas.length) return '';
  const fz = M.F.pct, cm = M.K ? M.K.pct : null;
  const alto = (x) => x != null && x >= 0.85, bajo = (x) => x != null && x < 0.6;
  let cierre;
  if (alto(fz) && (cm == null || alto(cm))) cierre = M.cerrado ? 'Un ciclo muy sólido. Así es como se construyen los resultados.' : 'Vas muy bien. Sigamos así hasta cerrar el ciclo.';
  else if (alto(fz) && cm != null) cierre = 'Los entrenos van muy bien. El siguiente paso está en la comida: sumemos más días en tu meta.';
  else if (alto(cm) && fz != null) cierre = 'La comida va muy bien. Ahora busquemos no saltarnos rutinas.';
  else if (bajo(fz) || bajo(cm)) cierre = M.cerrado ? 'Este ciclo costó, y está bien decirlo. Ajustemos lo que haga falta para que el próximo sea más fácil de cumplir. ¿Qué fue lo que más te costó?' : 'Este ciclo viene costando. ¿Qué te lo está haciendo difícil? Lo ajustamos para que sea más fácil de cumplir.';
  else cierre = M.cerrado ? 'Buen trabajo. Para el próximo ciclo, apuntemos a subir estos números un poco más.' : 'Vas bien. Todavía queda ciclo para subir estos números.';
  const titulo = M.cerrado ? `tu resumen del ${smNombre(M.fase)}` : `así vas en tu ${smNombre(M.fase)}${M.semanas ? ` (semana ${M.semana} de ${M.semanas})` : ''}`;
  return `${n ? `${n}, ` : ''}${titulo}:\n${lineas.join('\n')}\n\n${cierre}`;
}

// ── La tarjeta ───────────────────────────────────────────────────────────
// El % del ciclo anterior para comparar (null si no hay con qué: sin plan,
// sin comida o con datos de comida que no alcanzan a cubrir ese ciclo).
function smComparar(M, A) {
  if (!M || !A) return { F: null, C: null, K: null };
  return {
    F: M.F.pct != null ? A.F.pct : null,
    C: M.C.pct != null ? A.C.pct : null,
    K: M.K && M.K.pct != null && A.K && !A.K.parcial ? A.K.pct : null,
  };
}
function smDeltaHTML(x, antes, A) {
  if (x == null || antes == null) return '';
  const d = Math.round(x * 100) - Math.round(antes * 100);
  const [txt, col] = d > 0 ? [`▲ +${d}`, '#2F7A45'] : d < 0 ? [`▼ −${-d}`, '#C9672B'] : ['= igual', '#6E6E73'];
  return `<div data-sm-cambio style="font-size:12.5px;font-weight:700;color:${col};margin-top:2px">${txt}${d ? ' puntos' : ''} <span style="font-weight:500;color:#9A9AA0">vs ${escapeHtml(smNombre(A.fase))} (${Math.round(antes * 100)} %)</span></div>`;
}
function smTarjetaHTML(c, M, ciclos, i, A = null) {
  const actual = ciclos.length - 1;
  const tog = ciclos.length > 1 ? `<div class="es-tog">
      <button type="button" class="${i === actual - 1 ? 'active' : ''}" data-sm-ciclo="anterior" onclick="smVerCiclo(${actual - 1})">Ciclo anterior</button>
      <button type="button" class="${i === actual ? 'active' : ''}" data-sm-ciclo="actual" onclick="smVerCiclo(${actual})">Ciclo actual</button>
    </div>` : '';
  const f = ciclos[i];
  const finF = f ? smFin(f) : null;
  const rango = f ? `${esFechaCorta(f.fecha_inicio)}${finF ? ` al ${esFechaCorta(finF)}` : ''}` : '';
  const cab = `<div class="flex items-center justify-between gap-3 flex-wrap" style="margin-bottom:12px">
      <div class="es-k" style="margin:0">Cumplimiento del ciclo${f ? ` · ${escapeHtml(smNombre(f))} · ${rango}${M && !M.cerrado && M.semanas ? ` · semana ${M.semana} de ${M.semanas}` : ''}` : ''}</div>${tog}</div>`;
  if (!f) return `${cab}<div class="es-vacio">No tiene un ciclo activo: el cumplimiento se mide sobre su ciclo.</div>`;
  if (!M) return `${cab}<div class="es-vacio">Calculando…</div>`;
  const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)} %`);
  const color = (x) => (x == null ? '#9A9AA0' : x >= 0.85 ? '#2F7A45' : x >= 0.6 ? '#B07A12' : '#C9672B');
  const cmp = smComparar(M, A);
  const bloque = (lab, x, sub, col, attr, antes) => `
    <div data-sm="${attr}" style="flex:1;min-width:150px;border-radius:14px;padding:12px 14px;background:#F4F3EF">
      <div class="es-t">${lab}</div>
      <div style="font-size:30px;font-weight:800;letter-spacing:-.02em;line-height:1.15;color:${color(x)}">${pct(x)}</div>
      ${typeof srBarra === 'function' ? srBarra(x == null ? null : Math.min(x, 1), col, 'sr-b-ad') : ''}
      <div style="font-size:12px;color:#6B6B70;margin-top:4px">${sub}</div>
      ${A ? smDeltaHTML(x, antes, A) : ''}
    </div>`;
  const F = M.F, C = M.C, K = M.K;
  const fSub = F.plan ? `${F.hechas} de ${F.plan} rutinas${F.quedan ? ` · le ${F.quedan === 1 ? 'queda 1' : `quedan ${F.quedan}`} en el ciclo` : ''}` : 'Todavía no le tocaba ninguna rutina';
  const kSub = !K ? 'Sin datos de comida (no está conectada su app)'
    : !K.conMeta ? `Registró ${K.dias} de ${K.base} días · sin meta en su app`
    : `${K.enMeta} de ${K.base} días en su meta · registró ${K.dias}${K.parcial ? ` · la app solo guarda ${K.diasDatos} días` : ''}`;
  const msj = smMensaje(c, M, A);
  _sm.ultimo = { c, texto: msj, fase: M.fase };
  return `${cab}
    <div class="flex gap-2 flex-wrap">
      ${bloque('Entrenamiento', F.pct, fSub, '#3C7BD6', 'entreno', cmp.F)}
      ${C.plan ? bloque('Cardio', C.pct, `${C.hechos} de ${C.plan}`, '#46965A', 'cardio', cmp.C) : ''}
      ${bloque('Alimentación', K ? K.pct : null, kSub, '#EE8434', 'comida', cmp.K)}
    </div>
    <div style="font-size:11.5px;color:#9A9AA0;margin-top:8px">El 100 % es su ciclo, del inicio al fin${M.cerrado ? '' : ' (va hasta hoy: lo que le queda no cuenta en contra)'}. Comida: días a ±10 % de sus calorías; el día sin registro cuenta como no cumplido.</div>
    ${msj ? `<div data-sm-mensaje style="margin-top:12px;border-radius:14px;background:#FBFAF7;border:1px solid #EEECE6;padding:12px 14px">
      <div class="flex items-center justify-between gap-2" style="margin-bottom:6px">
        <b style="font-size:12.5px;color:#1F1F1F">Para decírselo</b>
        <button type="button" class="btn btn-primary btn-sm" data-sm-copiar onclick="smCopiar()">Copiar</button>
      </div>
      <div style="font-size:13.5px;line-height:1.5;color:#1F1F1F;white-space:pre-line">${escapeHtml(msj)}</div>
    </div>` : ''}`;
}

window.smPintar = async (c) => {
  const caja = document.querySelector('[data-es-mes]');
  if (!caja || !c) return;
  caja.dataset.cliente = c.id;
  if (!caja.innerHTML.trim()) caja.innerHTML = '<div class="es-k">Cumplimiento del ciclo</div><div class="es-vacio">Calculando…</div>';
  try {
    const ciclos = await smCiclos(c);
    if (!caja.isConnected || caja.dataset.cliente !== String(c.id)) return;
    const el = _sm.elegido[c.id];
    const i = el != null && el >= 0 && el < ciclos.length ? el : ciclos.length - 1;
    caja.dataset.ciclo = i;
    if (i < 0) { caja.innerHTML = smTarjetaHTML(c, null, ciclos, i); return; }
    caja.innerHTML = smTarjetaHTML(c, null, ciclos, i);
    // El ciclo elegido y el anterior, para comparar (si el anterior falla, sin comparación).
    const [M, A] = await Promise.all([smLeer(c, ciclos[i]), i > 0 ? smLeer(c, ciclos[i - 1]).catch(() => null) : null]);
    if (!caja.isConnected || caja.dataset.cliente !== String(c.id) || caja.dataset.ciclo !== String(i)) return;
    caja.innerHTML = smTarjetaHTML(c, M, ciclos, i, A);
  } catch (e) {
    if (caja.isConnected) caja.innerHTML = `<div class="es-k">Cumplimiento del ciclo</div><div class="es-vacio">No pude calcular el ciclo (${escapeHtml(e.message || 'error')}).</div>`;
  }
};

window.smVerCiclo = (i) => {
  const c = _es.cliente;
  if (!c) return;
  _sm.elegido[c.id] = i;
  smPintar(c);
};

window.smCopiar = async () => {
  const u = _sm.ultimo;
  if (!u || !u.texto) return;
  try { await navigator.clipboard.writeText(u.texto); }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = u.texto; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e2) { /* nada */ }
    ta.remove();
  }
  toast('Copiado. Pégalo en WhatsApp');
  const b = document.querySelector('[data-sm-copiar]');
  if (b) { b.textContent = 'Copiado'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copiar'; }, 1800); }
  if (typeof segRegistrar === 'function' && await segRegistrar(u.c.id, { origen: 'ciclo', titulo: `Cumplimiento del ${smNombre(u.fase)}`, texto: u.texto })) {
    if (typeof segPintarUltimo === 'function') segPintarUltimo(u.c);
  }
};
