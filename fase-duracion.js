// CUÁNTO DURA UN CICLO (dic 2026)
// `semanas` sigue siendo un entero (las semanas que toca, hacia arriba) y
// `duracion_dias` dice los días exactos: 45 días = 7 semanas en el calendario,
// la última con 3 días. Se guardan días y no la fecha de fin para que, si algo
// corre el inicio (una pausa, duplicar), el fin se corra solo.
// Si alguien cambia `semanas` sin tocar los días, los días ya no cuadran y
// mandan las semanas completas. Sin la columna, igual.
function faseDias(f, sinSemanas = 0) {
  const s = Number(f && f.semanas) || sinSemanas, d = Number(f && f.duracion_dias) || 0;
  return d > 0 && Math.ceil(d / 7) === s ? d : Math.round(s * 7);
}
function faseFin(f, sinSemanas = 0) {
  const d = faseDias(f, sinSemanas);
  return f && f.fecha_inicio && d ? evtSumarDias(String(f.fecha_inicio).slice(0, 10), d - 1) : null;
}
// Alargarlo n semanas completas conserva los días sueltos.
const faseMasSemanas = (f, n) => ({ semanas: Number(f.semanas) + n, ...(f.duracion_dias ? { duracion_dias: faseDias(f) + n * 7 } : {}) });
const faseSemNum = (dias) => Math.round((dias / 7) * 10) / 10;
function faseDurTexto(dias) {
  const s = Math.floor(dias / 7), r = dias % 7, p = [];
  if (s) p.push(`${s} semana${s === 1 ? '' : 's'}`);
  if (r) p.push(`${r} día${r === 1 ? '' : 's'}`);
  return p.join(' y ');
}

// ── Las tres casillas: inicio, semanas y fin ──
// Mover las semanas mueve el fin; mover el fin calcula las semanas; mover el
// inicio conserva la duración.
const FD_DIA = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const fdDif = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const fdEl = (pre, x) => document.getElementById(`${pre}-${x}`);

function faseDurHTML(pre, { inicio = '', dias = 28, faseId = '' } = {}) {
  const fin = inicio ? evtSumarDias(inicio, dias - 1) : '';
  return `<div class="fd" id="${pre}-dur" data-dias="${dias}" data-fase="${faseId}">
    <div class="fd-tres">
      <div><label for="${pre}-inicio">Empieza</label><input id="${pre}-inicio" type="date" value="${inicio}" onchange="fdCambio('${pre}','inicio')"></div>
      <div><label for="${pre}-semanas">Semanas</label><input id="${pre}-semanas" type="number" min="0.1" max="52" step="any" value="${faseSemNum(dias)}" oninput="fdCambio('${pre}','semanas')"></div>
      <div><label for="${pre}-fin">Termina</label><input id="${pre}-fin" type="date" value="${fin}" ${inicio ? `min="${inicio}"` : 'disabled'} onchange="fdCambio('${pre}','fin')"></div>
    </div>
    <p class="fd-nota" id="${pre}-nota" aria-live="polite">${fdNota(pre, inicio, dias, faseId)}</p>
  </div>`;
}
function fdNota(pre, inicio, dias, faseId) {
  if (!(dias > 0)) return 'Escribe cuántas semanas dura.';
  if (!inicio) return `Dura ${faseDurTexto(dias)}. Pon la fecha en que empieza para ver cuándo termina.`;
  const fin = evtSumarDias(inicio, dias - 1);
  let out = `Dura <b>${faseDurTexto(dias)}</b> y termina el <b>${FD_DIA(fin)}</b>.`;
  // El que sigue: si se cruzan o si quedan días sin ciclo.
  const lista = typeof _ent !== 'undefined' && Array.isArray(_ent.fasesCliente) ? _ent.fasesCliente : [];
  const prox = lista.filter(f => String(f.id) !== String(faseId) && f.estado !== 'archivada' && f.fecha_inicio && String(f.fecha_inicio).slice(0, 10) > inicio)
    .sort((a, b) => String(a.fecha_inicio).localeCompare(String(b.fecha_inicio)))[0];
  if (prox) {
    const hueco = fdDif(fin, String(prox.fecha_inicio).slice(0, 10)) - 1, n = escapeHtml(prox.nombre || 'El siguiente');
    const ds = (x) => `${x} día${x === 1 ? '' : 's'}`;
    if (hueco < 0) out += ` <span class="fd-ojo">${n} empieza antes, el ${FD_DIA(String(prox.fecha_inicio).slice(0, 10))}: ese día reemplaza a este.</span>`;
    else if (hueco > 0 && hueco < 15) out += ` <span class="fd-ojo">Quedan ${ds(hueco)} sin ciclo hasta ${n}.</span>`;
  }
  return out;
}
window.fdCambio = (pre, que) => {
  const caja = fdEl(pre, 'dur'); if (!caja) return;
  const ini = fdEl(pre, 'inicio').value, sem = fdEl(pre, 'semanas'), fin = fdEl(pre, 'fin');
  let dias = Number(caja.dataset.dias) || 0;
  if (que === 'semanas') dias = Math.round((Number(sem.value) || 0) * 7);
  if (que === 'fin' && ini && fin.value) {
    dias = fdDif(ini, fin.value) + 1;
    if (dias < 1) { caja.dataset.dias = '0'; fdEl(pre, 'nota').innerHTML = '<span class="fd-ojo">La fecha de fin tiene que ser después de la de inicio.</span>'; return; }
    sem.value = faseSemNum(dias);
  }
  if (que === 'inicio' && dias < 1) dias = Math.round((Number(sem.value) || 0) * 7);
  caja.dataset.dias = String(dias);
  fin.disabled = !ini; fin.min = ini;
  if (que !== 'fin') fin.value = ini && dias > 0 ? evtSumarDias(ini, dias - 1) : '';
  fdEl(pre, 'nota').innerHTML = fdNota(pre, ini, dias, caja.dataset.fase);
};
// Lo que se guarda: { fecha_inicio, semanas, duracion_dias } o { error }.
function fdLeer(pre) {
  const caja = fdEl(pre, 'dur'), s = Number(fdEl(pre, 'semanas')?.value) || 0;
  let dias = Number(caja?.dataset.dias) || 0;
  const ini = fdEl(pre, 'inicio')?.value || null, fin = fdEl(pre, 'fin')?.value;
  if (ini && fin && fin < ini) return { error: 'La fecha de fin tiene que ser después de la de inicio' };
  if (Math.abs(dias / 7 - s) > 0.06) dias = Math.round(s * 7);
  if (dias < 1) return { error: 'Escribe cuánto dura el ciclo' };
  if (dias > 364) return { error: 'Un ciclo dura máximo 52 semanas' };
  return { fecha_inicio: ini, semanas: Math.ceil(dias / 7), duracion_dias: dias };
}
// Guarda aunque falte la columna, si son semanas completas. Con días sueltos
// avisa: guardarlo a medias cambiaría la fecha sin decirlo.
async function faseGuardarDur(id, row) {
  const r = await sb.from('fases').update(row).eq('id', id);
  if (!r.error || !/duracion_dias/.test(r.error.message || '')) return r;
  if (row.duracion_dias % 7) return { error: { message: 'para guardar días sueltos falta correr el SQL «fases-duracion-dias». Con semanas completas sí se puede.' } };
  const { duracion_dias, ...resto } = row;
  return sb.from('fases').update(resto).eq('id', id);
}
