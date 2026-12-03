// =====================================================
// AGENTE DE META NUTRICIONAL · «Revisar con el agente»
// =====================================================
// La calculadora (calcMetaNutricional) estima el gasto con una fórmula. Este
// agente lo contrasta con lo que pasó de verdad en las últimas 4 semanas:
// cuánto comió según lo que registró en su app y cómo cambió su peso.
//
//   gasto real ≈ lo que comió − (cambio de peso por día × 7700 kcal/kg)
//
// Con ese gasto real aplica el MISMO objetivo del cliente (el % de déficit o
// superávit de su ficha) y propone la meta nueva, con los macros armados
// como la calculadora (proteína por kg, grasa % de kcal con piso de
// 0.5 g/kg, carbo el resto, redondeo direccional).
//
// Nunca cambia nada solo: «Usar esta meta» la deja lista en el formulario
// (como «Fijar esta meta») y se guarda con «Guardar». Con pocos registros o
// sin pesajes no propone: dice qué falta.
//
// El cálculo es puro (metaAgenteCalcular) y tiene su prueba:
// pruebas/meta-agente.mjs.

const MA_DIAS = 28;              // la ventana que se mira
const MA_MIN_DIAS = 12;          // días completos mínimos para concluir
const MA_MIN_SPAN_PESO = 14;     // días entre el primer y el último pesaje
const MA_KCAL_KG = 7700;
const MA_TOPE_CAMBIO = 300;      // un ajuste por revisión, no un salto

function maSumarDias(f, n) {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const maDiasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const maFloor50 = (n) => Math.floor(n / 50) * 50;
const maCeil50 = (n) => Math.ceil(n / 50) * 50;

// history: { 'YYYY-MM-DD': { kcal, p, c, g } } (lo registrado en su app)
// meds: [{ fecha, peso }] (sus pesajes)
// c: el cliente (meta_calorias, proteina_g_kg, grasa_pct_kcal…)
// objetivoPct: el % de su objetivo (-0.15 = déficit 15 %)
// formula: { tdee, bmr } de la calculadora, si se pudo calcular
function metaAgenteCalcular({ history = {}, meds = [], c = {}, hoy, objetivoPct = null, formula = null }) {
  const metaK = Number(c.meta_calorias) || null;
  const dias = Array.from({ length: MA_DIAS }, (_, i) => maSumarDias(hoy, -(i + 1)));
  const kcalDe = (f) => Number(history[f]?.kcal) || 0;
  const registrados = dias.filter(f => kcalDe(f) >= 500);
  // Un día con muy poco registrado casi siempre es un día a medias: no cuenta.
  const umbral = metaK ? metaK * 0.6 : 900;
  const completos = registrados.filter(f => kcalDe(f) >= umbral);
  const prom = completos.length ? Math.round(completos.reduce((s, f) => s + kcalDe(f), 0) / completos.length) : null;
  const promP = completos.length ? Math.round(completos.reduce((s, f) => s + (Number(history[f]?.p) || 0), 0) / completos.length) : null;

  // Los pesajes de la ventana (con una semana de margen hacia atrás).
  const pesos = (meds || []).filter(m => Number(m.peso) > 25 && m.fecha && String(m.fecha).slice(0, 10) >= maSumarDias(hoy, -(MA_DIAS + 7)) && String(m.fecha).slice(0, 10) <= hoy)
    .map(m => ({ fecha: String(m.fecha).slice(0, 10), peso: Number(m.peso) }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const todosPesos = (meds || []).filter(m => Number(m.peso) > 25).map(m => ({ fecha: String(m.fecha).slice(0, 10), peso: Number(m.peso) })).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const pesoActual = todosPesos.length ? todosPesos[todosPesos.length - 1].peso : null;

  // Tendencia del peso: recta de mínimos cuadrados (un pesaje suelto no manda).
  let kgSemana = null;
  if (pesos.length >= 2 && maDiasEntre(pesos[0].fecha, pesos[pesos.length - 1].fecha) >= MA_MIN_SPAN_PESO) {
    const xs = pesos.map(p => maDiasEntre(pesos[0].fecha, p.fecha)), ys = pesos.map(p => p.peso);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const num = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0), den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    if (den > 0) kgSemana = +((num / den) * 7).toFixed(2);
  }

  const out = {
    ventana: { desde: dias[dias.length - 1], hasta: dias[0], dias: MA_DIAS },
    metaActual: metaK, registrados: registrados.length, completos: completos.length,
    promedio: prom, promedioP: promP, pesajes: pesos.length, kgSemana, pesoActual,
    tdeeFormula: formula?.tdee || null, avisos: [],
  };
  // Qué tan cerca come de su meta (sin esto, cambiar la meta no arregla nada).
  out.desvio = metaK && prom ? +((prom / metaK - 1) * 100).toFixed(0) : null;

  if (completos.length < MA_MIN_DIAS) {
    out.estado = 'pocos_registros';
    out.mensaje = `Registró completos ${completos.length} de los últimos ${MA_DIAS} días. Con menos de ${MA_MIN_DIAS} no se puede saber cuánto come de verdad: primero que registre más.`;
    return out;
  }
  if (kgSemana === null) {
    out.estado = 'sin_pesos';
    out.mensaje = `Come en promedio ${prom.toLocaleString('es-CO')} kcal${metaK ? ` (${out.desvio > 0 ? '+' : ''}${out.desvio} % de su meta)` : ''}, pero no hay pesajes suficientes (al menos 2, separados ${MA_MIN_SPAN_PESO} días o más) para saber su gasto real. Pídele que se pese.`;
    return out;
  }

  const tdeeReal = Math.round(prom - (kgSemana / 7) * MA_KCAL_KG);
  out.tdeeReal = tdeeReal;
  const pct = objetivoPct == null ? 0 : objetivoPct;
  if (objetivoPct == null) out.avisos.push('Su ficha no tiene objetivo calórico: la propuesta es de mantenimiento.');
  let kcal = tdeeReal * (1 + pct);
  kcal = pct < 0 ? maFloor50(kcal) : pct > 0 ? maCeil50(kcal) : Math.round(kcal / 50) * 50;
  // Un ajuste por revisión: si da muy lejos de la meta actual, se va por pasos.
  if (metaK && Math.abs(kcal - metaK) > MA_TOPE_CAMBIO) {
    const tope = metaK + Math.sign(kcal - metaK) * MA_TOPE_CAMBIO;
    out.avisos.push(`El cálculo da ${kcal.toLocaleString('es-CO')} kcal. Se ajusta por pasos (máximo ${MA_TOPE_CAMBIO} kcal por revisión) para que el cambio se sostenga.`);
    kcal = Math.round(tope / 50) * 50;
  }
  // Nunca por debajo de su gasto en reposo.
  if (formula?.bmr && kcal < formula.bmr) {
    out.avisos.push(`No se baja de su gasto en reposo (${formula.bmr.toLocaleString('es-CO')} kcal).`);
    kcal = maCeil50(formula.bmr);
  }

  const peso = pesoActual || 70;
  const gkg = Number(c.proteina_g_kg) || 1.8;
  const fatPct = Math.min(45, Math.max(10, Number(c.grasa_pct_kcal) || 25));
  const proteina = Math.ceil((peso * gkg) / 5) * 5;
  let grasas = Math.floor((kcal * fatPct / 100 / 9) / 5) * 5;
  if (grasas / peso < 0.5) grasas = Math.ceil((peso * 0.5) / 5) * 5;
  const carbos = Math.max(0, Math.round(((kcal - proteina * 4 - grasas * 9) / 4) / 5) * 5);
  out.propuesta = { kcal, proteina, carbos, grasas, gkg, fatPct };
  out.ritmo = +(((kcal - tdeeReal) * 7) / MA_KCAL_KG).toFixed(2);
  out.objetivoPct = pct;

  const cerca = metaK && Math.abs(kcal - metaK) < 100;
  out.estado = cerca ? 'bien' : 'ajustar';
  const fmtK = (n) => n.toLocaleString('es-CO');
  const cambioTxt = kgSemana === 0 ? 'su peso no cambió' : `su peso ${kgSemana < 0 ? 'bajó' : 'subió'} ${Math.abs(kgSemana).toString().replace('.', ',')} kg por semana`;
  const vsFormula = out.tdeeFormula ? ` La fórmula decía ${fmtK(out.tdeeFormula)} kcal: su gasto real es ${tdeeReal < out.tdeeFormula ? 'más bajo' : 'más alto'} (${tdeeReal - out.tdeeFormula > 0 ? '+' : ''}${fmtK(tdeeReal - out.tdeeFormula)}).` : '';
  out.lectura = `Registró completos ${completos.length} de ${MA_DIAS} días y comió en promedio ${fmtK(prom)} kcal; en ese tiempo ${cambioTxt}. Su gasto real está cerca de ${fmtK(tdeeReal)} kcal.${vsFormula}`;
  if (out.desvio != null && Math.abs(out.desvio) > 12) {
    out.adherencia = `Come ${Math.abs(out.desvio)} % ${out.desvio > 0 ? 'más' : 'menos'} que su meta. Antes de cambiarla, vale la pena hablar de eso: con la meta actual cumplida, el resultado sería otro.`;
  }
  out.mensaje = cerca
    ? `La meta está bien para su objetivo: con su gasto real da ${fmtK(kcal)} kcal, casi lo mismo que tiene.`
    : `Con su gasto real y su objetivo, la meta sería ${fmtK(kcal)} kcal (hoy tiene ${metaK ? fmtK(metaK) : '—'}).`;
  out.aviso_registro = 'Si no registra todo lo que come, su gasto real es algo menor que este. Revísala otra vez en 3 semanas.';
  return out;
}

// ── En el CRM: Editar cliente → 5 · Meta nutricional ─────────────────────
// modo 'form': dentro de Editar cliente (la deja lista para «Guardar»).
// modo 'directo': en Seguimiento y Composición (la guarda al confirmar).
function metaAgenteHTML(clienteId, modo = 'form') {
  if (!clienteId) return '';
  const caja = modo === 'form' ? 'meta-agente-res' : 'meta-agente-res-d';
  return `
    <div class="${modo === 'form' ? 'col-span-2 ' : ''}bg-white rounded-xl p-3 ring-1 ring-emerald-100" data-meta-agente data-meta-agente-modo="${modo}" style="${modo === 'form' ? '' : 'margin-top:10px'}">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <div class="text-xs font-bold text-slate-600 uppercase">Agente de meta nutricional</div>
          <div class="text-xs text-slate-500 mt-0.5">Compara la fórmula con lo que pasó de verdad: lo que registró en su app y su peso en las últimas 4 semanas.</div>
        </div>
        <button type="button" class="btn btn-sm" data-meta-agente-revisar style="background:#46965A;color:#fff" onclick="metaAgenteRevisar('${clienteId}', '${modo}')">Revisar con el agente</button>
      </div>
      <div id="${caja}"></div>
    </div>`;
}

window.metaAgenteRevisar = async (clienteId, modo = 'form') => {
  const caja = document.getElementById(modo === 'form' ? 'meta-agente-res' : 'meta-agente-res-d');
  if (!caja) return;
  caja.innerHTML = '<div class="text-sm text-slate-500 mt-3">Leyendo lo que registró y sus pesajes…</div>';
  let c, d = null, meds = [];
  try {
    c = await db.clientes.get(clienteId);
    meds = await db.mediciones.listCliente(clienteId).catch(() => []);
    if (typeof mtConfigured === 'function' && mtConfigured()) d = await getMealtrackerDataMerged(c).catch(() => null);
  } catch (e) {
    caja.innerHTML = `<div class="text-sm text-amber-700 mt-3">No pude leer sus datos: ${escapeHtml(e.message || String(e))}</div>`;
    return;
  }
  if (!d || !d.history) {
    caja.innerHTML = '<div class="text-sm text-amber-700 mt-3">No encontré lo que registra en su app (¿está vinculado al Mealtracker?).</div>';
    return;
  }
  const hoy = fmt.hoy();
  const objetivo = (typeof OBJETIVOS_KCAL !== 'undefined' ? OBJETIVOS_KCAL : []).find(o => o.key === c.objetivo_calorico) || null;
  const conPeso = (meds || []).filter(m => m.peso != null);
  const ultima = conPeso.length ? conPeso[conPeso.length - 1] : null;
  let formula = null;
  try {
    const r = ultima && typeof metaSugeridaDesdeMedicion === 'function' ? metaSugeridaDesdeMedicion(c, Number(ultima.peso), ultima.grasa_pct ?? null) : null;
    if (r && r.meta) formula = { tdee: r.meta.tdee, bmr: r.meta.bmr };
  } catch (e) { formula = null; }
  const res = metaAgenteCalcular({ history: d.history, meds, c, hoy, objetivoPct: objetivo ? objetivo.pct : null, formula });
  window._metaAgente = { clienteId, res, objetivo, ultima, modo, cliente: c };
  caja.innerHTML = metaAgenteResultadoHTML(res, modo);
};

function metaAgenteResultadoHTML(r, modo = 'form') {
  const f = (n) => (n == null ? '—' : Number(n).toLocaleString('es-CO'));
  const fila = (k, v) => `<div class="flex justify-between gap-3 py-1.5 border-t border-slate-100 text-sm"><span class="text-slate-500">${k}</span><b class="text-slate-800 text-right">${v}</b></div>`;
  const datos = `
    <div class="mt-3" data-meta-agente-datos>
      ${fila('Meta actual', r.metaActual ? `${f(r.metaActual)} kcal` : 'sin meta')}
      ${fila(`Lo que registró · ${r.ventana.dias} días`, r.promedio ? `${f(r.promedio)} kcal/día · ${r.completos} de ${r.ventana.dias} días` : `${r.completos} de ${r.ventana.dias} días`)}
      ${fila('Su peso', r.kgSemana != null ? `${r.kgSemana > 0 ? '+' : ''}${String(r.kgSemana).replace('.', ',')} kg/semana (${r.pesajes} pesajes)` : `${r.pesajes} pesaje${r.pesajes === 1 ? '' : 's'} en la ventana`)}
      ${r.tdeeReal ? fila('Gasto real estimado', `≈ ${f(r.tdeeReal)} kcal${r.tdeeFormula ? ` <span class="text-slate-400 font-normal">(fórmula: ${f(r.tdeeFormula)})</span>` : ''}`) : ''}
    </div>`;
  if (!r.propuesta) {
    return datos + `<div class="mt-3 rounded-xl px-3 py-2.5 text-sm" style="background:#FFF4D6;color:#5A4A10" data-meta-agente-estado="${r.estado}">${escapeHtml(r.mensaje)}</div>`;
  }
  const p = r.propuesta;
  return datos + `
    <div class="mt-3 rounded-xl px-3 py-2.5 text-sm" style="background:#FFF4D6;color:#3A3320" data-meta-agente-lectura><b>Lo que veo:</b> ${escapeHtml(r.lectura)}</div>
    ${r.adherencia ? `<div class="mt-2 rounded-xl px-3 py-2.5 text-sm" style="background:#FDEBDD;color:#8A4A1C"><b>Ojo:</b> ${escapeHtml(r.adherencia)}</div>` : ''}
    <div class="mt-2 rounded-xl px-3 py-2.5 text-sm" style="background:#E7F1E9;color:#1F3A26" data-meta-agente-estado="${r.estado}">
      <b>${r.estado === 'bien' ? 'Se queda como está.' : 'Propuesta:'}</b> ${escapeHtml(r.mensaje)}
      <div class="mt-1.5 font-bold">${f(p.kcal)} kcal · P ${p.proteina} g · C ${p.carbos} g · G ${p.grasas} g</div>
      <div class="text-xs mt-1" style="color:#3F5E47">Proteína ${String(p.gkg).replace('.', ',')} g/kg · grasa ${p.fatPct} % · ritmo esperado ${r.ritmo > 0 ? '+' : ''}${String(r.ritmo).replace('.', ',')} kg/semana</div>
      ${r.avisos.map(a => `<div class="text-xs mt-1" style="color:#8A4A1C">${escapeHtml(a)}</div>`).join('')}
      <div class="text-xs mt-1 text-slate-500">${escapeHtml(r.aviso_registro)}</div>
    </div>
    ${r.estado === 'ajustar' ? `
    <div class="flex gap-2 mt-3 flex-wrap">
      <button type="button" class="btn btn-primary btn-sm" data-meta-agente-usar onclick="${modo === 'form' ? 'metaAgenteUsar()' : 'metaAgenteGuardar()'}">Usar esta meta</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="this.closest('[data-meta-agente]').querySelector('[id^=meta-agente-res]').innerHTML=''">Descartar</button>
    </div>` : ''}`;
}

// La deja lista en el formulario, como «Fijar esta meta»: se guarda con
// «Guardar» (y queda en su historial de metas) y se manda a su app con
// «Enviar a la app».
window.metaAgenteUsar = () => {
  const a = window._metaAgente;
  if (!a || !a.res || !a.res.propuesta) return;
  const r = a.res, p = r.propuesta;
  const argumento = `Agente de meta nutricional (${r.ventana.desde} → ${r.ventana.hasta})
${r.lectura}
Gasto real = promedio registrado (${r.promedio} kcal) − cambio de peso (${r.kgSemana} kg/semana × ${MA_KCAL_KG} / 7) = ${r.tdeeReal} kcal
Objetivo ${a.objetivo ? a.objetivo.label : 'mantenimiento'} → ${p.kcal} kcal · P${p.proteina} C${p.carbos} G${p.grasas}
${r.avisos.join('\n')}`.trim();
  window._pendingMeta = {
    meta_calorias: p.kcal, meta_proteina_g: p.proteina, meta_grasas_g: p.grasas, meta_carbos_g: p.carbos,
    meta_metodo: 'Gasto real (agente)', meta_argumento: argumento, meta_calculada_en: new Date().toISOString(),
  };
  window._pendingMetaCtx = {
    peso_kg: r.pesoActual || null, grasa_pct: a.ultima?.grasa_pct ?? null,
    objetivo: a.objetivo ? a.objetivo.label : 'Mantenimiento', objetivo_pct: r.objetivoPct,
    proteina_g_kg: p.gkg, grasa_pct_kcal: p.fatPct, tdee: r.tdeeReal, cambio_semanal_kg: r.ritmo,
  };
  const prev = document.getElementById('meta-preview');
  if (prev) prev.innerHTML = `
    <div class="font-bold text-emerald-700 text-base">${p.kcal.toLocaleString('es-CO')} kcal / día <span class="text-xs font-normal text-slate-400">(del agente: gasto real)</span></div>
    <div class="text-sm mt-1">P ${p.proteina} g · C ${p.carbos} g · G ${p.grasas} g</div>
    <p class="text-xs text-amber-700 mt-2" data-meta-agente-pendiente>Aún no guardada. Toca «Guardar» abajo y luego «Enviar a la app» para que la vea en su app.</p>`;
  const cm = document.getElementById('cl-meta');
  if (cm) {
    const linea = `${p.kcal} kcal: ${p.proteina}P / ${p.carbos}C / ${p.grasas}G`;
    const actual = cm.value.trim();
    cm.value = !actual || /^\d{3,4}\s*\.?\s*kcal/i.test(actual) ? linea
      : actual.split('\n').filter(l => !/^\d{3,4}\s*\.?\s*kcal/i.test(l.trim())).join('\n').trim() + '\n' + linea;
  }
  const res = document.getElementById('meta-agente-res');
  if (res) res.querySelectorAll('[data-meta-agente-usar]').forEach(b => { b.disabled = true; b.textContent = 'Lista para guardar'; });
  toast('Meta lista: toca «Guardar» para dejarla');
};

// Desde Seguimiento o Composición: se guarda al confirmar (como «Fijar esta
// meta» de Composición) y queda en su historial; después se ofrece enviarla
// a su app.
function metaAgenteArgumento(a) {
  const r = a.res, p = r.propuesta;
  return `Agente de meta nutricional (${r.ventana.desde} → ${r.ventana.hasta})
${r.lectura}
Gasto real = promedio registrado (${r.promedio} kcal) − cambio de peso (${r.kgSemana} kg/semana × ${MA_KCAL_KG} / 7) = ${r.tdeeReal} kcal
Objetivo ${a.objetivo ? a.objetivo.label : 'mantenimiento'} → ${p.kcal} kcal · P${p.proteina} C${p.carbos} G${p.grasas}
${r.avisos.join('\n')}`.trim();
}
window.metaAgenteGuardar = async () => {
  const a = window._metaAgente;
  if (!a || !a.res || !a.res.propuesta) return;
  const r = a.res, p = r.propuesta, c = a.cliente || {};
  const ok = confirm(`Cambiar la meta nutricional de ${c.nombre || 'este cliente'}\n\n`
    + `Vigente: ${c.meta_calorias ? `${c.meta_calorias} kcal · P${c.meta_proteina_g} C${c.meta_carbos_g} G${c.meta_grasas_g}` : 'sin meta'}\n`
    + `Nueva:   ${p.kcal} kcal · P${p.proteina} C${p.carbos} G${p.grasas}\n\n`
    + `Calculada con su gasto real de las últimas 4 semanas. Esto cambia la meta en el CRM y la deja en el historial. ¿Confirmas?`);
  if (!ok) return;
  const argumento = metaAgenteArgumento(a);
  const { error } = await sb.from('clientes').update({
    meta_calorias: p.kcal, meta_proteina_g: p.proteina, meta_grasas_g: p.grasas, meta_carbos_g: p.carbos,
    meta_metodo: 'Gasto real (agente)', meta_argumento: argumento, meta_calculada_en: new Date().toISOString(),
  }).eq('id', a.clienteId);
  if (error) { toast(error.message); return; }
  if (typeof invalidarCache === 'function') invalidarCache('clientes');
  if (typeof registrarMetaHistorial === 'function') {
    await registrarMetaHistorial(a.clienteId, {
      kcal: p.kcal, proteina_g: p.proteina, carbos_g: p.carbos, grasas_g: p.grasas,
      metodo: 'Gasto real (agente)', argumento, origen: 'calculo', nota: 'Agente de meta nutricional (gasto real de 4 semanas)',
      fecha: fmt.hoy(), peso_kg: r.pesoActual || null, grasa_pct: a.ultima?.grasa_pct ?? null,
      objetivo: a.objetivo ? a.objetivo.label : 'Mantenimiento', objetivo_pct: r.objetivoPct,
      proteina_g_kg: p.gkg, grasa_pct_kcal: p.fatPct, tdee: r.tdeeReal, cambio_semanal_kg: r.ritmo,
    }).catch(() => {});
  }
  const caja = document.getElementById('meta-agente-res-d');
  if (caja) caja.innerHTML = `<div class="mt-3 rounded-xl px-3 py-2.5 text-sm" style="background:#E7F1E9;color:#1F3A26" data-meta-agente-guardada>
    <b>Meta guardada:</b> ${p.kcal.toLocaleString('es-CO')} kcal · P ${p.proteina} g · C ${p.carbos} g · G ${p.grasas} g.
    <div class="mt-2"><button type="button" class="btn btn-primary btn-sm" data-meta-agente-enviar onclick="enviarMetaMealtracker('${a.clienteId}')">Enviar a su app</button></div></div>`;
  toast('Meta guardada');
};

if (typeof module !== 'undefined') module.exports = { metaAgenteCalcular };
