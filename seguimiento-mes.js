// =====================================================
// SEGUIMIENTO · CUMPLIMIENTO DEL MES
// =====================================================
// En Seguimiento, debajo del calendario de la semana: el % del mes de cada
// cliente, sobre el 100 % de lo que le tocaba, para poder decírselo.
//   · Entrenamiento: rutinas de fuerza hechas / rutinas que le tocaban en el
//     mes hasta hoy (lo que hizo otro día sin moverlo cuenta, igual que en la
//     semana). Lo que le toca todavía no cuenta en contra.
//   · Alimentación: días en su meta (±10 % de calorías contra la meta de ESE
//     día) / días del mes hasta hoy. El día sin registro cuenta como no
//     cumplido (hoy solo cuenta si ya registró).
//   · Cardio, si le pusiste: hecho / lo que le tocaba.
//   · Debajo de cada %, la comparación con el mes anterior (en puntos).
// «Este mes» va hasta hoy; «Mes pasado», el mes completo. Abajo, el mensaje
// para el cliente con sus números, para copiar y pegar en WhatsApp.
//
// Usa lo mismo que la semana (seguimiento-semana.js: esLeer y esCalcular):
// el reparto de rutinas de su ciclo, lo que se movió, los eventos del
// calendario y la comida del Mealtracker (month_days, 93 días).
// Carga DESPUÉS de seguimiento-semana.js.
// =====================================================

const SM_MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const _sm = { elegido: {}, cache: {}, ultimo: null };

const smMesDe = (f) => String(f).slice(0, 7);
const smMesAnterior = (ym) => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const smFinDe = (ym) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; };
const smNombre = (ym) => SM_MESES[Number(ym.slice(5, 7)) - 1];

async function smLeer(c, ym) {
  const k = `${c.id}|${ym}`;
  const x = _sm.cache[k];
  if (x && Date.now() - x.en < 120000) return x.p;
  const p = smLeerYa(c, ym);
  _sm.cache[k] = { p, en: Date.now() };
  p.catch(() => { delete _sm.cache[k]; });
  return p;
}

async function smLeerYa(c, ym) {
  const hoy = fmt.hoy();
  const ini = `${ym}-01`, fin = smFinDe(ym);
  const corte = fin < hoy ? fin : hoy;
  // Una lectura, la de la última semana del mes: trae 6 semanas de sesiones
  // y los ciclos de 5 semanas atrás, que cubren el mes entero.
  const D = await esLeer(c, esLunes(corte));
  // El cardio del mes entero (la lectura de la semana trae solo 2 semanas).
  const leer = async (q) => { try { const { data, error } = await q; return error ? null : (data || []); } catch (e) { return null; } };
  const [regs, acts] = await Promise.all([
    typeof evtDb !== 'undefined' ? evtDb.registros(c.id, ini).catch(() => null) : null,
    leer(sb.from('actividades').select('*').eq('cliente_id', c.id).gte('fecha', ini).lte('fecha', fin)),
  ]);
  const DM = { ...D, registros: regs || D.registros, actividades: acts || D.actividades };
  const dias = [];
  for (let l = esLunes(ini); l <= corte; l = evtSumarDias(l, 7)) {
    esCalcular(DM, l, hoy).dias.forEach(d => { if (d.f >= ini && d.f <= fin) dias.push(d); });
  }
  return smCalcular(DM, dias, { ym, ini, fin, hoy });
}

function smCalcular(D, dias, { ym, ini, fin, hoy }) {
  const dia10 = (x) => String(x || '').slice(0, 10);
  // Fuerza
  const tocaban = dias.filter(d => d.plan && d.fuerza !== 'pendiente');
  const hechas = tocaban.filter(d => d.fuerza === 'hecho' || d.fuerza === 'cubierto');
  const F = {
    plan: tocaban.length, hechas: hechas.length,
    faltaron: tocaban.filter(d => d.fuerza === 'falto').length,
    quedan: dias.filter(d => d.fuerza === 'pendiente').length,
    pct: tocaban.length ? hechas.length / tocaban.length : null,
  };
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
  let K = null;
  if (D.comida) {
    const md = D.comida.month_days || D.comida.recent_days || {};
    const corte = fin < hoy ? fin : hoy;
    const fechas = [];
    for (let f = ini; f <= corte; f = evtSumarDias(f, 1)) fechas.push(f);
    const reg = (f) => md[f] && Number(md[f].kcal) > 0;
    const base = fechas.filter(f => f < hoy || reg(f));
    const enMeta = base.filter(f => {
      const v = md[f];
      return reg(f) && Number(v.goal_kcal) > 0 && Math.abs(Number(v.kcal) - Number(v.goal_kcal)) <= Number(v.goal_kcal) * 0.1;
    });
    const conMeta = base.some(f => reg(f) && Number(md[f].goal_kcal) > 0);
    // Sin month_days (la app todavía no lo manda) solo hay 14 días: se avisa.
    const desdeDatos = evtSumarDias(hoy, D.comida.month_days ? -93 : -14);
    K = {
      base: base.length, dias: base.filter(reg).length, enMeta: enMeta.length, conMeta,
      pct: base.length && conMeta ? enMeta.length / base.length : null,
      parcial: !!(desdeDatos && ini < desdeDatos),
    };
  }
  return { ym, ini, fin, hoy, cerrado: fin < hoy, alDia: Number((fin < hoy ? fin : hoy).slice(8)), F, C, K };
}

// ── El mensaje para el cliente ──────────────────────────────────────────
function smMensaje(c, M, A = null) {
  const n = typeof dlgTrato === 'function' ? dlgTrato(c) : String(c.nombre || '').split(/\s+/)[0];
  const p = (x) => `${Math.round(x * 100)} %`;
  const lineas = [];
  const antes = (x) => (x != null ? ` · en ${smNombre(A.ym)} ${p(x)}` : '');
  const cmp = smComparar(M, A);
  if (M.F.pct != null) lineas.push(`· Entrenamiento: ${p(M.F.pct)} (${M.F.hechas} de ${M.F.plan} rutinas)${antes(cmp.F)}`);
  if (M.C.pct != null) lineas.push(`· Cardio: ${p(M.C.pct)} (${M.C.hechos} de ${M.C.plan})${antes(cmp.C)}`);
  if (M.K && M.K.pct != null) lineas.push(`· Alimentación: ${p(M.K.pct)} (${M.K.enMeta} de ${M.K.base} días en tu meta)${antes(cmp.K)}`);
  if (!lineas.length) return '';
  const fz = M.F.pct, cm = M.K ? M.K.pct : null;
  const alto = (x) => x != null && x >= 0.85, bajo = (x) => x != null && x < 0.6;
  let cierre;
  if (alto(fz) && (cm == null || alto(cm))) cierre = M.cerrado ? 'Un mes muy sólido. Así es como se construyen los resultados.' : 'Vas muy bien. Sigamos así hasta cerrar el mes.';
  else if (alto(fz) && cm != null) cierre = 'Los entrenos van muy bien. El siguiente paso está en la comida: sumemos más días en tu meta.';
  else if (alto(cm) && fz != null) cierre = 'La comida va muy bien. Ahora busquemos no saltarnos rutinas.';
  else if (bajo(fz) || bajo(cm)) cierre = M.cerrado ? 'Este mes costó, y está bien decirlo. Ajustemos lo que haga falta para que el próximo sea más fácil de cumplir. ¿Qué fue lo que más te costó?' : 'Este mes viene costando. ¿Qué te lo está haciendo difícil? Lo ajustamos para que sea más fácil de cumplir.';
  else cierre = M.cerrado ? 'Buen trabajo. Para el próximo mes, apuntemos a subir estos números un poco más.' : 'Vas bien. Todavía queda mes para subir estos números.';
  const titulo = M.cerrado ? `tu resumen de ${smNombre(M.ym)}` : `así vas en ${smNombre(M.ym)}`;
  return `${n ? `${n}, ` : ''}${titulo}:\n${lineas.join('\n')}\n\n${cierre}`;
}

// ── La tarjeta ───────────────────────────────────────────────────────────
// El % del mes anterior para comparar (null si no hay con qué: sin plan, sin
// comida o con datos de comida que no alcanzan a cubrir ese mes).
function smComparar(M, A) {
  if (!M || !A) return { F: null, C: null, K: null };
  return {
    F: M.F.pct != null ? A.F.pct : null,
    C: M.C.pct != null ? A.C.pct : null,
    K: M.K && M.K.pct != null && A.K && !A.K.parcial ? A.K.pct : null,
  };
}
function smDeltaHTML(x, antes, ymAntes) {
  if (x == null || antes == null) return '';
  const d = Math.round(x * 100) - Math.round(antes * 100);
  const [txt, col] = d > 0 ? [`▲ +${d}`, '#2F7A45'] : d < 0 ? [`▼ −${-d}`, '#C9672B'] : ['= igual', '#6E6E73'];
  return `<div data-sm-cambio style="font-size:12.5px;font-weight:700;color:${col};margin-top:2px">${txt}${d ? ' puntos' : ''} <span style="font-weight:500;color:#9A9AA0">vs ${smNombre(ymAntes)} (${Math.round(antes * 100)} %)</span></div>`;
}
function smTarjetaHTML(c, M, ym, actual, A = null) {
  const pasado = smMesAnterior(actual);
  const tog = `<div class="es-tog">
      <button type="button" class="${ym === pasado ? 'active' : ''}" data-sm-mes="${pasado}" onclick="smVerMes('${pasado}')">${smNombre(pasado)[0].toUpperCase() + smNombre(pasado).slice(1)}</button>
      <button type="button" class="${ym === actual ? 'active' : ''}" data-sm-mes="${actual}" onclick="smVerMes('${actual}')">Este mes</button>
    </div>`;
  const cab = `<div class="flex items-center justify-between gap-3 flex-wrap" style="margin-bottom:12px">
      <div class="es-k" style="margin:0">Cumplimiento del mes · ${smNombre(ym)}${M && !M.cerrado ? ` (al día ${M.alDia})` : ''}</div>${tog}</div>`;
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
      ${A ? smDeltaHTML(x, antes, A.ym) : ''}
    </div>`;
  const F = M.F, C = M.C, K = M.K;
  const fSub = F.plan ? `${F.hechas} de ${F.plan} rutinas${F.quedan ? ` · le ${F.quedan === 1 ? 'queda 1' : `quedan ${F.quedan}`} este mes` : ''}` : 'No tenía rutinas en este mes';
  const kSub = !K ? 'Sin datos de comida (no está conectada su app)'
    : !K.conMeta ? `Registró ${K.dias} de ${K.base} días · sin meta en su app`
    : `${K.enMeta} de ${K.base} días en su meta · registró ${K.dias}${K.parcial ? ' · solo hay datos de 14 días' : ''}`;
  const msj = smMensaje(c, M, A);
  _sm.ultimo = { c, texto: msj, ym };
  return `${cab}
    <div class="flex gap-2 flex-wrap">
      ${bloque('Entrenamiento', F.pct, fSub, '#3C7BD6', 'entreno', cmp.F)}
      ${C.plan ? bloque('Cardio', C.pct, `${C.hechos} de ${C.plan}`, '#46965A', 'cardio', cmp.C) : ''}
      ${bloque('Alimentación', K ? K.pct : null, kSub, '#EE8434', 'comida', cmp.K)}
    </div>
    <div style="font-size:11.5px;color:#9A9AA0;margin-top:8px">Sobre el 100 % de lo que le tocaba${M.cerrado ? ' en el mes' : ' hasta hoy'}. Comida: días a ±10 % de sus calorías; el día sin registro cuenta como no cumplido.</div>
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
  const actual = smMesDe(fmt.hoy());
  const ym = _sm.elegido[c.id] || actual;
  caja.dataset.cliente = c.id; caja.dataset.mes = ym;
  if (!caja.innerHTML.trim()) caja.innerHTML = smTarjetaHTML(c, null, ym, actual);
  try {
    // El mes elegido y el anterior, para comparar (si el anterior falla, sin comparación).
    const [M, A] = await Promise.all([smLeer(c, ym), smLeer(c, smMesAnterior(ym)).catch(() => null)]);
    if (!caja.isConnected || caja.dataset.cliente !== String(c.id) || caja.dataset.mes !== ym) return;
    caja.innerHTML = smTarjetaHTML(c, M, ym, actual, A);
  } catch (e) {
    if (caja.isConnected) caja.innerHTML = smTarjetaHTML(c, null, ym, actual).replace('Calculando…', `No pude calcular el mes (${escapeHtml(e.message || 'error')}).`);
  }
};

window.smVerMes = (ym) => {
  const c = _es.cliente;
  if (!c) return;
  _sm.elegido[c.id] = ym;
  const caja = document.querySelector('[data-es-mes]');
  if (caja) caja.innerHTML = smTarjetaHTML(c, null, ym, smMesDe(fmt.hoy()));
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
  if (typeof segRegistrar === 'function' && await segRegistrar(u.c.id, { origen: 'mes', titulo: `Cumplimiento de ${smNombre(u.ym)}`, texto: u.texto })) {
    if (typeof segPintarUltimo === 'function') segPintarUltimo(u.c);
  }
};
