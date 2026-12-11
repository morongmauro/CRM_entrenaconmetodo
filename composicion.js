// =====================================================
// CRM EntrenaConMétodo · SECCIÓN COMPOSICIÓN DEL CLIENTE
// =====================================================
// Una sola pantalla con la película física del cliente:
//
//   · Registros de peso, % de grasa y medidas, con su evolución.
//   · Historial de metas nutricionales: qué meta rigió, desde cuándo y con
//     qué peso y objetivo se calculó.
//   · Historial de actividad física: nivel/PAL con el que se calculó cada
//     meta, y la asistencia semanal real que registra el seguimiento.
//   · AVISO de meta desactualizada: cuando el peso o el % de grasa cambian
//     lo suficiente como para que la meta ya no cuadre. AVISA, no toca nada.
//   · La calculadora completa de meta nutricional (la misma de la sección 5
//     de la ficha), para no tener que salir de acá.
//
// ─── LO QUE ESTA SECCIÓN NO HACE ────────────────────────────────────────
// No cambia la meta sola. Nunca. El aviso es un aviso: te dice cuánto se
// movió el peso, qué meta saldría hoy y cuánto se aparta de la vigente. El
// botón que la cambia es el mismo de siempre y pide confirmación mostrando
// el antes y el después. Quien decide eres tú.
//
// ─── CÓMO SE INSTALA ────────────────────────────────────────────────────
// No modifica app.js. Se auto-registra en el router y clona su botón en la
// barra de navegación, igual que entrenamiento.js.
//     <script src="/app.js"></script>
//     <script src="/composicion.js"></script>   ← agregar esta
// =====================================================

const _comp = {
  clienteId: null,
  cliente: null,
  meds: null,
  metas: null,       // null = tabla inexistente; [] = sin filas
  segs: null,
  cargando: false,
  error: null,
  tab: 'panorama',   // panorama | corporal | metas | actividad | fotos | calculadora
  actos: null,       // lo que el cliente registró de cardio/deportes (null = sin tabla)
  // Fotos de progreso. Se piden aparte al abrir su pestaña, no en compCargar:
  // firmar veinte URLs en cada carga del perfil sería pagar por algo que casi
  // nunca se mira. `fotosEn` es cuándo se firmaron, para no pasarse de los
  // cinco minutos que duran.
  fotos: null, fotosDe: null, fotosEn: 0, fotosError: null,
};

// =====================================================
// UMBRALES DEL AVISO DE META DESACTUALIZADA
// =====================================================
// El gasto energético se calcula sobre el peso: si el peso se movió, la meta
// que se fijó con el peso viejo ya no describe al cliente de hoy. Pero no
// toda variación merece recalcular — el peso oscila 1-2 kg por agua, sal y
// tránsito intestinal, y perseguir ese ruido produce metas nerviosas que el
// cliente no alcanza a asentar.
//
// Se avisa cuando pasa CUALQUIERA de estas:
//   · el peso se movió ≥ 2.5 kg respecto al peso con el que se calculó la
//     meta vigente (o ≥ 3% del peso, lo que sea mayor: 2.5 kg no significan
//     lo mismo en alguien de 55 kg que en alguien de 110);
//   · el % de grasa se movió ≥ 2 puntos (cambia el método de cálculo y la
//     masa magra, que es lo que fija la proteína);
//   · la meta recalculada hoy se aparta ≥ 100 kcal de la vigente;
//   · hay medición nueva y la meta vigente se calculó SIN peso de referencia
//     (metas viejas, anteriores al historial).
const COMP_UMBRALES = { kg: 2.5, kg_pct: 0.03, grasa_pp: 2.0, kcal: 100 };

// Devuelve el diagnóstico del aviso, o null si no hay nada que avisar.
// NUNCA escribe: solo compara y explica.
function compEvaluarMeta(cliente, meds, metas) {
  const conPeso = (meds || []).filter(m => m.peso != null)
    .slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  const ultima = conPeso[conPeso.length - 1];
  if (!ultima) return null;                          // sin mediciones no hay nada que comparar

  // La meta vigente y el peso con el que se calculó. El historial es la
  // fuente buena (guarda peso_kg y grasa_pct del cálculo); si no existe, se
  // cae a la ficha, que no guarda el peso de referencia.
  const filas = (metas || []).filter(m => m.kcal);
  const vigente = filas[0] || null;
  const metaFicha = cliente.meta_calorias ? {
    kcal: cliente.meta_calorias, proteina_g: cliente.meta_proteina_g,
    carbos_g: cliente.meta_carbos_g, grasas_g: cliente.meta_grasas_g,
    fecha: (cliente.meta_calculada_en || '').slice(0, 10) || null,
    peso_kg: null, grasa_pct: null,
  } : null;
  const ref = vigente || metaFicha;
  if (!ref) {
    return {
      nivel: 'sin_meta',
      titulo: 'Este cliente no tiene meta nutricional',
      detalle: `Ya tiene medición (${ultima.peso} kg del ${fmt.fechaCorta(ultima.fecha)}) pero ninguna meta calculada. Sin meta, su app no tiene contra qué comparar lo que come.`,
      medicion: ultima,
    };
  }

  // ¿La medición es posterior a la meta? Si la meta es más nueva, ya está al día.
  const fechaMeta = ref.fecha || null;
  const medPosterior = !fechaMeta || (ultima.fecha || '') >= fechaMeta;

  const razones = [];
  const pesoRef = ref.peso_kg != null ? Number(ref.peso_kg) : null;
  const grasaRef = ref.grasa_pct != null ? Number(ref.grasa_pct) : null;

  let dPeso = null, dGrasa = null;
  if (pesoRef != null) {
    dPeso = +(Number(ultima.peso) - pesoRef).toFixed(2);
    const umbral = Math.max(COMP_UMBRALES.kg, pesoRef * COMP_UMBRALES.kg_pct);
    if (Math.abs(dPeso) >= umbral) {
      razones.push(`El peso se movió <strong>${dPeso > 0 ? '+' : ''}${dPeso} kg</strong> desde que se calculó la meta (${pesoRef} kg → ${ultima.peso} kg). El umbral para este cliente es ${umbral.toFixed(1)} kg.`);
    }
  } else if (medPosterior) {
    razones.push('La meta vigente no guarda con qué peso se calculó (es anterior al historial de metas), así que no se puede saber si sigue cuadrando. Recalcularla deja la trazabilidad al día.');
  }

  if (ultima.grasa_pct != null && grasaRef != null) {
    dGrasa = +(Number(ultima.grasa_pct) - grasaRef).toFixed(2);
    if (Math.abs(dGrasa) >= COMP_UMBRALES.grasa_pp) {
      razones.push(`El % de grasa se movió <strong>${dGrasa > 0 ? '+' : ''}${dGrasa} puntos</strong> (${grasaRef}% → ${ultima.grasa_pct}%). Cambia la masa magra, que es la que fija la proteína.`);
    }
  }

  // Qué saldría HOY con el peso y el %grasa nuevos (mismo motor de la ficha).
  const grasaHoy = ultima.grasa_pct != null ? Number(ultima.grasa_pct) : grasaRef;
  const sug = metaSugeridaDesdeMedicion(cliente, Number(ultima.peso), grasaHoy);
  let dKcal = null, propuesta = null;
  if (sug && sug.meta) {
    propuesta = sug.meta.redondeo;
    if (ref.kcal) {
      dKcal = propuesta.kcal - ref.kcal;
      if (Math.abs(dKcal) >= COMP_UMBRALES.kcal) {
        razones.push(`Recalculada hoy daría <strong>${propuesta.kcal} kcal</strong> contra las ${ref.kcal} vigentes: <strong>${dKcal > 0 ? '+' : ''}${dKcal} kcal</strong> de diferencia.`);
      }
    }
  }

  if (!razones.length) {
    return {
      nivel: 'ok',
      titulo: 'La meta sigue cuadrando',
      detalle: `Última medición: ${ultima.peso} kg${ultima.grasa_pct ? ` · ${ultima.grasa_pct}% grasa` : ''} (${fmt.fechaCorta(ultima.fecha)}). ${pesoRef != null ? `Se calculó con ${pesoRef} kg${dPeso != null ? `, ${dPeso > 0 ? '+' : ''}${dPeso} kg de diferencia` : ''}.` : ''}${dKcal != null ? ` Recalculada hoy daría ${propuesta.kcal} kcal (${dKcal > 0 ? '+' : ''}${dKcal}).` : ''} No hace falta tocarla.`,
      medicion: ultima, propuesta, ref, dPeso, dGrasa, dKcal,
    };
  }

  return {
    nivel: 'revisar',
    titulo: 'Conviene revisar la meta nutricional',
    razones,
    faltan: sug && sug.faltan ? sug.faltan : null,
    medicion: ultima, propuesta, ref, dPeso, dGrasa, dKcal,
    objetivo: sug && sug.objetivo ? sug.objetivo : null,
    metaCalc: sug && sug.meta ? sug.meta : null,
  };
}

function compAvisoHTML(av, clienteId) {
  if (!av) {
    return `<div class="card border-l-4 border-slate-300">
      <div class="font-bold text-slate-800 mb-1">📏 Sin mediciones</div>
      <p class="text-sm text-slate-600">Este cliente no tiene ninguna medición corporal registrada, así que no hay con qué evaluar la meta. Registra la primera y este panel empieza a vigilarla.</p>
      <button class="btn btn-primary btn-sm mt-3" onclick="nuevaMedicion('${clienteId}')">📏 Registrar medición</button>
    </div>`;
  }

  if (av.nivel === 'ok') {
    return `<div class="card border-l-4 border-emerald-400">
      <div class="font-bold text-emerald-800 mb-1">✅ ${av.titulo}</div>
      <p class="text-sm text-slate-600">${av.detalle}</p>
      <div class="text-[11px] text-slate-400 mt-2">Umbrales de aviso: ±${COMP_UMBRALES.kg} kg (o ±${COMP_UMBRALES.kg_pct * 100}% del peso) · ±${COMP_UMBRALES.grasa_pp} puntos de grasa · ±${COMP_UMBRALES.kcal} kcal de diferencia.</div>
    </div>`;
  }

  if (av.nivel === 'sin_meta') {
    return `<div class="card border-l-4 border-amber-400">
      <div class="font-bold text-amber-800 mb-1">⚠️ ${av.titulo}</div>
      <p class="text-sm text-slate-600">${av.detalle}</p>
      <button class="btn btn-primary btn-sm mt-3" onclick="compTab('calculadora')">🧮 Calcular su meta</button>
    </div>`;
  }

  const p = av.propuesta;
  const ref = av.ref || {};
  const linea = (label, nuevo, actual, color) => {
    const d = actual != null && nuevo != null ? nuevo - actual : null;
    return `<div class="flex justify-between gap-2 text-sm py-0.5">
      <span style="color:${color};font-weight:600">${label}</span>
      <span>${actual != null ? `<span class="text-slate-400">${actual}</span> → ` : ''}<strong>${nuevo ?? '—'}</strong>${d ? ` <span style="color:${d > 0 ? '#2563eb' : '#d97706'}">(${d > 0 ? '+' : ''}${d})</span>` : ''}</span>
    </div>`;
  };

  return `<div class="card border-l-4 border-amber-400">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <div class="font-bold text-amber-800">⚠️ ${av.titulo}</div>
        <p class="text-xs text-slate-500 mt-0.5">Última medición: <strong>${av.medicion.peso} kg</strong>${av.medicion.grasa_pct ? ` · ${av.medicion.grasa_pct}% grasa` : ''} · ${fmt.fechaCorta(av.medicion.fecha)}</p>
      </div>
      <span class="tag tag-yellow">pendiente de tu decisión</span>
    </div>

    <ul class="text-sm text-slate-700 mt-3 space-y-1 list-disc pl-5">
      ${av.razones.map(r => `<li>${r}</li>`).join('')}
    </ul>

    ${av.faltan ? `
      <div class="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mt-3">
        Para poder proponerte la meta nueva falta en el perfil: <strong>${av.faltan.join(', ')}</strong>.
        Complétalo en la ficha del cliente y vuelve.
      </div>`
    : p ? `
      <div class="bg-slate-50 rounded-xl p-3 mt-3">
        <div class="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1.5">Lo que saldría hoy (propuesta, no aplicada)</div>
        ${linea('Calorías', p.kcal, ref.kcal, '#059669')}
        ${linea('Proteína (g)', p.proteina, ref.proteina_g, '#2563eb')}
        ${linea('Carbos (g)', p.carbos, ref.carbos_g, '#d97706')}
        ${linea('Grasas (g)', p.grasas, ref.grasas_g, '#dc2626')}
        ${av.metaCalc ? `<div class="text-[11px] text-slate-500 mt-2">${av.metaCalc.metodo} · ${av.objetivo ? escapeHtml(av.objetivo.label) : ''} · TDEE ${av.metaCalc.tdee} · ritmo ≈ ${av.metaCalc.cambioSemanalKg > 0 ? '+' : ''}${av.metaCalc.cambioSemanalKg} kg/semana</div>` : ''}
        ${av.metaCalc ? av.metaCalc.avisos.map(x => `<div class="text-[11px] text-amber-700 bg-amber-50 rounded px-2 py-1 mt-1">⚠️ ${escapeHtml(x)}</div>`).join('') : ''}
      </div>` : ''}

    <div class="text-xs text-slate-500 mt-3 bg-white rounded-lg px-3 py-2 ring-1 ring-slate-100">
      <strong>Nada de esto se aplicó.</strong> El CRM no cambia metas solo: te avisa y te muestra el número.
      Cuando decidas, hazlo desde la calculadora (queda registrado en el historial con el peso y el objetivo del cálculo)
      y desde ahí decides si se la envías a su app.
    </div>

    <div class="flex flex-wrap gap-2 mt-3">
      <button class="btn btn-primary btn-sm" onclick="compTab('calculadora')">🧮 Abrir la calculadora con estos datos</button>
      <button class="btn btn-secondary btn-sm" onclick="nuevaMedicion('${clienteId}')">📏 Registrar otra medición</button>
      <button class="btn btn-secondary btn-sm" onclick="compAplazarAviso('${clienteId}')">🔕 Ya lo revisé, no me avises de esta medición</button>
    </div>
  </div>`;
}

// "Ya lo revisé": silencia el aviso SOLO para la medición actual, en este
// navegador. Si mañana entra una medición nueva, el aviso vuelve. No toca la
// base de datos ni la meta.
function compClaveSilencio(clienteId, med) {
  return `comp:visto:${clienteId}:${med?.fecha || ''}:${med?.peso ?? ''}:${med?.grasa_pct ?? ''}`;
}
window.compAplazarAviso = (clienteId) => {
  const av = compEvaluarMeta(_comp.cliente, _comp.meds, _comp.metas);
  if (!av || !av.medicion) return;
  try { localStorage.setItem(compClaveSilencio(clienteId, av.medicion), new Date().toISOString()); } catch (e) { /* sin localStorage: no se silencia */ }
  toast('Aviso silenciado para esta medición');
  rerenderView();
};
function compSilenciado(clienteId, med) {
  try { return !!localStorage.getItem(compClaveSilencio(clienteId, med)); } catch (e) { return false; }
}

// =====================================================
// HISTORIAL DE ACTIVIDAD FÍSICA
// =====================================================
// No hay una tabla de "nivel de actividad histórico" — y no hace falta
// inventarla: cada meta del historial guarda el PAL con el que se calculó,
// y cada seguimiento semanal guarda los días planeados y asistidos. Juntos
// dan la película: qué nivel se le asumió y qué hizo de verdad.
function compActividadHTML(cliente, metas, segs) {
  const nivelActual = cliente.nivel_actividad
    ? `${String(cliente.nivel_actividad).replace('_', ' ')} · PAL ${cliente.pal_factor || PAL_MAP[cliente.nivel_actividad] || '—'}`
    : null;

  // ── Serie de PAL asumido, desde el historial de metas ──
  const conPal = (metas || []).filter(m => m.pal).slice().reverse();   // antiguo → nuevo
  const palHtml = conPal.length >= 2 ? `
    <div class="bg-slate-50 rounded-xl p-3 mb-3">
      <div class="text-xs font-bold text-slate-700 mb-2">Nivel de actividad asumido en cada cálculo de meta (PAL)</div>
      ${lineChart([{ label: 'PAL', color: '#8b5cf6', points: conPal.map(m => m.pal) }],
        conPal.map(m => m.fecha ? fmt.fechaCorta(m.fecha) : '—'),
        { escalaFija: true, yMin: 1.1, yMax: 2.0, height: 200, unidad: 'PAL', decimales: 2 })}
      <div class="text-[10px] text-slate-500 mt-1">1.2 sedentario · 1.375 ligero · 1.55 moderado · 1.725 activo · 1.9 muy activo (factores FAO/OMS). Un PAL que sube sin que suba la asistencia real es una meta inflada.</div>
    </div>` : '';

  // ── Asistencia semanal real, desde los seguimientos ──
  const conAsist = (segs || []).filter(s => s.dias_planeados)
    .slice().sort((a, b) => (a.semana || '').localeCompare(b.semana || ''));
  const ult12 = conAsist.slice(-12);
  const pctDe = (s) => Math.round(((s.dias_asistidos || 0) / s.dias_planeados) * 100);
  const promPct = ult12.length ? Math.round(ult12.reduce((acc, s) => acc + pctDe(s), 0) / ult12.length) : null;
  const totalPlan = ult12.reduce((acc, s) => acc + (s.dias_planeados || 0), 0);
  const totalAsis = ult12.reduce((acc, s) => acc + (s.dias_asistidos || 0), 0);

  const asistHtml = ult12.length ? `
    <div class="bg-slate-50 rounded-xl p-3 mb-3">
      <div class="text-xs font-bold text-slate-700 mb-2">Asistencia real a entreno · últimas ${ult12.length} semanas registradas</div>
      ${ult12.length >= 2 ? `
        ${lineChart([
          { label: 'Asistidos', color: '#10b981', points: ult12.map(s => s.dias_asistidos ?? null) },
          { label: 'Planeados', color: '#94a3b8', points: ult12.map(s => s.dias_planeados ?? null) },
        ], ult12.map(s => fmt.labelSemana(s.semana)), { escalaFija: true, yMin: 0, yMax: Math.max(7, ...ult12.map(s => s.dias_planeados || 0)) + 1, height: 210, unidad: 'días', decimales: 0, area: false })}
        <div class="mt-1">${legendDot('#10b981', 'Días asistidos')}${legendDot('#94a3b8', 'Días planeados')}</div>` : ''}
      <div class="grid grid-cols-12 gap-1 mt-3">
        ${ult12.map(s => {
          const p = pctDe(s);
          const col = p >= 85 ? '#10b981' : p >= 60 ? '#f59e0b' : '#ef4444';
          return `<div class="text-center rounded-lg py-1" style="background:${col}1A" title="${fmt.labelSemana(s.semana)} · ${s.dias_asistidos ?? 0}/${s.dias_planeados}">
            <div class="text-[8px] text-slate-400 font-bold">${fmt.labelSemana(s.semana).replace(/'.*/, '')}</div>
            <div class="text-[10px] font-bold" style="color:${col}">${p}%</div>
          </div>`;
        }).join('')}
      </div>
    </div>` : '';

  const complementarias = cliente.actividades_complementarias
    ? `<div class="text-sm text-slate-700 mt-2"><span class="font-semibold">Actividades complementarias:</span> ${escapeHtml(cliente.actividades_complementarias)}</div>`
    : '';

  return `
    <div class="card">
      <div class="sec-title">🏃 Historial de actividad física</div>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
        <div class="bg-white rounded-xl border border-slate-200 p-3">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Nivel declarado hoy</div>
          <div class="text-sm font-bold text-slate-900 mt-0.5 capitalize">${nivelActual || '—'}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">Es el que alimenta el cálculo de la meta</div>
        </div>
        <div class="bg-white rounded-xl border border-slate-200 p-3">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Meta de días/semana</div>
          <div class="text-xl font-bold text-slate-900 mt-0.5">${metaDiasEntreno(cliente) || '—'}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">${(cliente.dias_entreno || []).join(' · ') || 'sin días fijos'}</div>
        </div>
        <div class="bg-white rounded-xl border border-slate-200 p-3">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Asistencia promedio</div>
          <div class="text-xl font-bold mt-0.5 ${promPct == null ? 'text-slate-400' : promPct >= 85 ? 'text-emerald-600' : promPct >= 60 ? 'text-amber-600' : 'text-red-500'}">${promPct != null ? promPct + '%' : '—'}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">${totalPlan ? `${totalAsis}/${totalPlan} entrenos` : 'sin seguimientos'}</div>
        </div>
        <div class="bg-white rounded-xl border border-slate-200 p-3">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Lugar de entreno</div>
          <div class="text-sm font-bold text-slate-900 mt-0.5 capitalize">${(cliente.lugar_entreno || '—').replace('_', ' ')}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">${cliente.antecedentes_deportivos ? 'con antecedentes deportivos' : 'sin antecedentes registrados'}</div>
        </div>
      </div>
      ${promPct != null && cliente.nivel_actividad ? compCoherenciaPal(cliente, promPct) : ''}
      ${palHtml}
      ${asistHtml}
      ${!palHtml && !asistHtml ? '<p class="text-xs text-slate-500">Todavía no hay historial: aparece cuando haya al menos dos metas calculadas o seguimientos semanales con días planeados.</p>' : ''}
      ${complementarias}
      ${cliente.antecedentes_deportivos ? `<div class="text-sm text-slate-600 mt-2">${campoColapsable('Antecedentes deportivos', cliente.antecedentes_deportivos, 'text-slate-600')}</div>` : ''}
    </div>
    ${compRegistradaHTML(_comp.actos)}`;
}

// ---------- Lo que de verdad hizo ----------
// El bloque de arriba es lo DECLARADO: el nivel que el cliente dijo tener y
// las actividades que escribió en su ficha. Esto es lo REGISTRADO: lo que
// marcó en su app, con minutos y kilómetros. Van separados a propósito —
// "dice que es activo" y "esta semana se movió 40 minutos" son cosas
// distintas, y la diferencia entre las dos es justo lo que hay que mirar
// para saber si el PAL con el que se calculó su meta se sostiene.
function compRegistradaHTML(actos) {
  if (actos === null) {
    return `
      <div class="card mt-3 border-l-4 border-slate-300">
        <div class="font-bold text-sm text-slate-800 mb-1">Actividad complementaria registrada</div>
        <p class="text-xs text-slate-600">
          Para que el cliente pueda marcar su cardio y sus deportes desde la app falta correr
          <code>carga/migracion-actividades.sql</code> en el SQL Editor de Supabase.
        </p>
      </div>`;
  }
  if (!actos.length) {
    return `
      <div class="card mt-3">
        <div class="sec-title">🏊 Actividad complementaria registrada</div>
        <p class="text-xs text-slate-500">
          No ha marcado nada en los últimos 90 días. Lo registra él desde su app,
          en “Además de la fuerza”.
        </p>
      </div>`;
  }

  const cat = Object.fromEntries((_compCatalogo || []).map(c => [c.slug, c]));
  const nombreDe = (a) => a.titulo || cat[a.tipo]?.nombre || a.tipo;
  const iconoDe = (a) => cat[a.tipo]?.icono || '✨';

  // Por semana ISO: es la unidad en la que se mira la adherencia y la que
  // cruza con `seguimientos` y con el mealtracker.
  const porSemana = {};
  actos.forEach(a => {
    const k = fmt.semanaISO(new Date(a.fecha + 'T00:00:00'));
    (porSemana[k] ||= { veces: 0, min: 0, km: 0, tipos: new Set() });
    porSemana[k].veces++;
    porSemana[k].min += Number(a.duracion_min) || 0;
    porSemana[k].km += Number(a.distancia_km) || 0;
    porSemana[k].tipos.add(a.tipo);
  });
  const semanas = Object.entries(porSemana).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12);

  // Qué hace, ordenado por cuánto. Responde "¿qué deporte hace de verdad?"
  // sin leer 90 filas.
  const porTipo = {};
  actos.forEach(a => {
    (porTipo[a.tipo] ||= { veces: 0, min: 0 });
    porTipo[a.tipo].veces++;
    porTipo[a.tipo].min += Number(a.duracion_min) || 0;
  });
  const tipos = Object.entries(porTipo).sort((a, b) => b[1].veces - a[1].veces);

  const totalMin = actos.reduce((a, x) => a + (Number(x.duracion_min) || 0), 0);
  const totalKm = Math.round(actos.reduce((a, x) => a + (Number(x.distancia_km) || 0), 0) * 10) / 10;
  const maxMin = Math.max(...semanas.map(([, v]) => v.min), 1);

  return `
    <div class="card mt-3">
      <div class="sec-title">🏊 Actividad complementaria registrada</div>
      <div class="text-[11px] text-slate-400 mb-3 -mt-1">
        Lo que marcó en su app en los últimos 90 días. No es lo que declaró: es lo que hizo.
      </div>

      <div class="grid grid-cols-3 gap-2 mb-3">
        <div class="bg-white rounded-xl border border-slate-200 p-3">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Veces</div>
          <div class="text-xl font-bold text-slate-900 mt-0.5">${actos.length}</div>
        </div>
        <div class="bg-white rounded-xl border border-slate-200 p-3">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Minutos</div>
          <div class="text-xl font-bold text-slate-900 mt-0.5">${totalMin}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">${Math.round(totalMin / Math.max(semanas.length, 1))}/semana</div>
        </div>
        <div class="bg-white rounded-xl border border-slate-200 p-3">
          <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Kilómetros</div>
          <div class="text-xl font-bold text-slate-900 mt-0.5">${totalKm || '—'}</div>
        </div>
      </div>

      <div class="text-xs font-bold text-slate-700 mb-2">Qué hace</div>
      <div class="flex flex-wrap gap-1 mb-4">
        ${tipos.map(([t, v]) => `
          <span class="tag tag-gray">${iconoDe({ tipo: t })} ${escapeHtml(cat[t]?.nombre || t)} · ${v.veces}${v.min ? ` · ${v.min} min` : ''}</span>
        `).join('')}
      </div>

      <div class="text-xs font-bold text-slate-700 mb-2">Minutos por semana</div>
      <div class="flex items-end gap-1 mb-4" style="height:54px">
        ${semanas.slice().reverse().map(([k, v]) => `
          <div class="flex-1 flex flex-col items-center justify-end h-full" title="${escapeHtml(k)} · ${v.veces} veces · ${v.min} min">
            <div class="w-full rounded-t" style="height:${Math.max(3, Math.round(v.min / maxMin * 42))}px;background:var(--brand-olive);opacity:.75"></div>
            <div class="text-[8px] text-slate-400 font-bold mt-0.5">${escapeHtml(k.slice(6))}</div>
          </div>`).join('')}
      </div>

      <details>
        <summary class="text-xs font-bold text-slate-600 cursor-pointer">Ver los ${actos.length} registros</summary>
        <table class="ent-tabla-ejs mt-2">
          <thead><tr>
            <th class="text-left">Día</th><th class="text-left">Qué</th>
            <th class="text-right">Min</th><th class="text-right">Km</th><th class="text-left">Intensidad</th>
          </tr></thead>
          <tbody>
            ${actos.slice(0, 120).map(a => `
              <tr>
                <td>${fmt.fechaCorta(a.fecha)}</td>
                <td>${iconoDe(a)} ${escapeHtml(nombreDe(a))}${a.origen === 'coach' ? ' <span class="tag tag-gray">tú</span>' : ''}</td>
                <td class="text-right">${a.duracion_min ?? '—'}</td>
                <td class="text-right">${a.distancia_km ?? '—'}</td>
                <td>${escapeHtml(a.intensidad || '—')}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </details>
    </div>`;
}

// Coherencia entre el nivel que se le asumió y lo que de verdad entrena. No
// es un juicio: es el aviso de que el TDEE puede estar inflado o corto.
function compCoherenciaPal(cliente, promPct) {
  const nivel = cliente.nivel_actividad;
  const pal = cliente.pal_factor || PAL_MAP[nivel];
  const altos = ['activo', 'muy_activo'];
  if (altos.includes(nivel) && promPct < 60) {
    return `<div class="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mb-3">
      ⚠️ Está clasificado como <strong>${String(nivel).replace('_', ' ')}</strong> (PAL ${pal}) pero solo cumple el
      <strong>${promPct}%</strong> de sus entrenos. Si esa asistencia es la real, su TDEE está inflado y la meta le queda
      alta — revisa el nivel antes de recalcular.
    </div>`;
  }
  if (nivel === 'sedentario' && promPct >= 85) {
    return `<div class="text-xs text-blue-700 bg-blue-50 rounded-lg px-3 py-2 mb-3">
      ℹ️ Está clasificado como <strong>sedentario</strong> (PAL ${pal}) pero cumple el <strong>${promPct}%</strong> de
      sus entrenos. Puede que su TDEE esté subestimado y la meta le quede corta.
    </div>`;
  }
  return '';
}

// =====================================================
// CALCULADORA DE META NUTRICIONAL
// =====================================================
// La misma de la sección 5 de la ficha: mismo motor (calcMetaNutricional),
// mismos objetivos, mismos avisos, mismo redondeo direccional y las mismas
// bases científicas a la vista. Lo único distinto es que aquí los campos son
// propios (prefijo cmp-) para no pelear con el formulario de la ficha, y que
// al fijar la meta se guarda de una — no queda "pendiente de Guardar".
window.compCalcVivo = () => {
  const el = document.getElementById('cmp-live');
  if (!el) return;
  const i = compLeerInputs();
  if (i.faltan.length) {
    el.innerHTML = `<div class="text-xs text-slate-500">🧮 <strong>Cálculo en vivo:</strong> faltan datos → <strong class="text-amber-700">${i.faltan.join(' · ')}</strong>. Complétalos en la ficha del cliente (✎ Editar) y vuelve.</div>`;
    return;
  }
  const base = calcMetaNutricional({
    peso: i.peso, altura: i.estatura, edad: i.edad, sexo: i.sexo, grasa_pct: i.grasa,
    pal: i.pal, objetivo_pct: 0, proteina_g_kg: i.gkg, grasa_pct_kcal: i.fatPct,
  });
  if (!base) { el.innerHTML = '<div class="text-xs text-slate-500">Datos insuficientes.</div>'; return; }

  const gasto = `
    <div class="flex items-baseline gap-3 flex-wrap">
      <span class="text-xs font-bold text-slate-600 uppercase">🧮 En vivo</span>
      <span class="text-sm"><span class="text-slate-500">BMR</span> <strong>${base.bmr}</strong></span>
      <span class="text-sm"><span class="text-slate-500">TDEE (mantenimiento)</span> <strong class="text-emerald-700">${base.tdee} kcal</strong></span>
      <span class="text-xs text-slate-400">${base.metodo} · PAL ${i.pal}</span>
    </div>`;

  const objData = OBJETIVOS_KCAL.find(o => o.key === i.objetivoK);
  if (!objData) {
    el.innerHTML = gasto + '<div class="text-xs text-slate-500 mt-2">Ese TDEE es tu referencia: elige arriba el <strong>objetivo calórico</strong> y verás la meta, el reparto y el ritmo esperado.</div>';
    return;
  }

  const meta = calcMetaNutricional({
    peso: i.peso, altura: i.estatura, edad: i.edad, sexo: i.sexo, grasa_pct: i.grasa,
    pal: i.pal, objetivo_pct: objData.pct, proteina_g_kg: i.gkg, grasa_pct_kcal: i.fatPct, ajuste_kcal: i.ajuste,
  });
  window._compMetaCalc = { meta, objetivo: objData, peso: i.peso, grasa: i.grasa, gkg: i.gkg, pal: i.pal };

  const d = meta.detalle, rd = meta.redondeo;
  const c = _comp.cliente || {};
  const seg = (pct, color) => `<div style="width:${pct}%;background:${color}" class="h-full"></div>`;
  const fila = (nombre, dd, redond, color) => `
    <tr class="border-b border-slate-100">
      <td class="py-0.5 pr-2 font-semibold" style="color:${color}">${nombre}</td>
      <td class="py-0.5 pr-2 text-right text-slate-400">${dd.g} g</td>
      <td class="py-0.5 pr-2 font-bold text-right">${redond} g</td>
      <td class="py-0.5 pr-2 text-right text-slate-500">${dd.pct}%</td>
      <td class="py-0.5 text-right text-slate-500">${dd.gkg} g/kg</td>
    </tr>`;

  el.innerHTML = `
    ${gasto}
    <div class="mt-2 flex items-baseline gap-3 flex-wrap">
      <span class="text-lg font-bold text-emerald-700">Meta: ${rd.kcal} kcal</span>
      ${typeof metaAjusteHTML === 'function' ? metaAjusteHTML('cmp-ajuste', i.ajuste, 'compCalcVivo') : ''}
      <span class="text-xs text-slate-400">(exacta: ${meta.kcal})</span>
      <span class="text-xs text-slate-500">= TDEE ${objData.pct >= 0 ? '+' : ''}${Math.round(objData.pct * 100)}% (${meta.kcal - meta.tdee >= 0 ? '+' : ''}${meta.kcal - meta.tdee} kcal/día)</span>
      <span class="text-xs font-semibold ${meta.cambioSemanalKg <= 0 ? 'text-blue-700' : 'text-orange-700'}">ritmo ≈ ${meta.cambioSemanalKg > 0 ? '+' : ''}${meta.cambioSemanalKg} kg/semana</span>
      ${c.meta_calorias ? `<span class="text-xs text-violet-700 bg-violet-50 rounded px-1.5 py-0.5">vs vigente (${c.meta_calorias} kcal): ${rd.kcal - c.meta_calorias >= 0 ? '+' : ''}${rd.kcal - c.meta_calorias} kcal</span>` : ''}
    </div>
    <div class="flex h-2.5 rounded-full overflow-hidden mt-2 mb-1" title="Reparto de las kcal">
      ${seg(d.proteina.pct, '#2563eb')}${seg(d.carbos.pct, '#d97706')}${seg(d.grasas.pct, '#dc2626')}
    </div>
    <table class="w-full text-sm">
      <tr class="text-[10px] uppercase text-slate-400"><td></td><td class="text-right pr-2">Exacto</td><td class="text-right pr-2">Cliente ve</td><td class="text-right pr-2">% kcal</td><td class="text-right">g/kg</td></tr>
      ${fila('Proteína', d.proteina, rd.proteina, '#2563eb')}
      ${fila('Carbos', d.carbos, rd.carbos, '#d97706')}
      ${fila('Grasas', d.grasas, rd.grasas, '#dc2626')}
    </table>
    <div class="text-[10px] text-slate-400 mt-0.5">"Cliente ve" = redondeo direccional (kcal a 50: ↓ en déficit / ↑ en superávit · proteína a 5 ↑ · grasa a 5 ↓ · carbo = resto). La precisión decimal es falsa: fórmula ±10%, etiquetado ±20%, registro ±10-20%.</div>
    <div class="text-[11px] text-emerald-800 bg-emerald-50/70 rounded-lg px-2 py-1 mt-1">💬 Para comunicárselo como rango: <strong>${rd.kcal - 50}–${rd.kcal + 50} kcal · mínimo ${rd.proteina} g de proteína</strong> · carbos ~${rd.carbos} g · grasas ~${rd.grasas} g</div>
    ${meta.avisos.map(x => `<div class="text-xs text-amber-700 bg-amber-50 rounded-lg px-2 py-1 mt-1">⚠️ ${escapeHtml(x)}</div>`).join('')}`;
};

function compLeerInputs() {
  const c = _comp.cliente || {};
  const val = (id) => document.getElementById(id)?.value;
  const peso = Number(val('cmp-peso'));
  const grasaRaw = val('cmp-grasa');
  const faltan = [];
  if (!peso) faltan.push('peso');
  if (!c.estatura_cm) faltan.push('estatura (ficha, sección 3)');
  if (!c.fecha_nacimiento) faltan.push('fecha de nacimiento (ficha, sección 1)');
  if (!c.sexo) faltan.push('sexo (ficha, sección 1)');
  if (!c.pal_factor && !c.nivel_actividad) faltan.push('nivel de actividad (ficha, sección 4)');
  return {
    faltan, peso,
    estatura: c.estatura_cm,
    sexo: c.sexo,
    edad: c.fecha_nacimiento ? helpers.edadDe(c.fecha_nacimiento) : null,
    grasa: grasaRaw ? Number(grasaRaw) : null,
    pal: c.pal_factor || PAL_MAP[c.nivel_actividad] || null,
    objetivoK: val('cmp-objk') || '',
    gkg: val('cmp-gkg'),
    fatPct: val('cmp-fatpct'),
    ajuste: Number(document.getElementById('cmp-ajuste')?.value) || 0,
  };
}

// Fija la meta: la guarda en el cliente, deja el punto en el historial (con el
// peso, el objetivo y el PAL del cálculo) y pregunta si se la envía a su app.
// Pide confirmación mostrando el antes y el después: acá nada pasa solo.
window.compFijarMeta = async () => {
  const st = window._compMetaCalc;
  const c = _comp.cliente;
  if (!st || !c) { toast('Primero completa el cálculo'); return; }
  const r = st.meta.redondeo;
  const ok = confirm(
    `Cambiar la meta nutricional de ${c.nombre}\n\n` +
    `Vigente: ${c.meta_calorias ? `${c.meta_calorias} kcal · P${c.meta_proteina_g} C${c.meta_carbos_g} G${c.meta_grasas_g}` : 'sin meta'}\n` +
    `Nueva:   ${r.kcal} kcal · P${r.proteina} C${r.carbos} G${r.grasas}\n\n` +
    `Calculada con ${st.peso} kg${st.grasa != null ? ` y ${st.grasa}% grasa` : ''} · ${st.objetivo.label}\n\n` +
    `Esto cambia la meta en el CRM y la deja en el historial. ¿Confirmas?`
  );
  if (!ok) return;

  const { error } = await sb.from('clientes').update({
    meta_calorias: r.kcal,
    meta_proteina_g: r.proteina,
    meta_grasas_g: r.grasas,
    meta_carbos_g: r.carbos,
    meta_metodo: st.meta.metodo,
    meta_argumento: st.meta.argumento,
    meta_calculada_en: new Date().toISOString(),
    ...(st.objetivo ? { objetivo_calorico: st.objetivo.key } : {}),
    ...(st.gkg ? { proteina_g_kg: Number(st.gkg) } : {}),
    ...(st.meta.grasa_pct_kcal ? { grasa_pct_kcal: Number(st.meta.grasa_pct_kcal) } : {}),
  }).eq('id', c.id);
  if (error) { toast(error.message); return; }
  invalidarCache('clientes');

  await registrarMetaHistorial(c.id, {
    kcal: r.kcal, proteina_g: r.proteina, carbos_g: r.carbos, grasas_g: r.grasas,
    metodo: st.meta.metodo,
    argumento: st.meta.argumento,
    origen: 'calculo',
    nota: 'Calculada desde Composición del cliente',
    fecha: fmt.hoy(),
    peso_kg: st.peso,
    grasa_pct: st.grasa ?? null,
    objetivo: st.objetivo.label,
    objetivo_pct: st.objetivo.pct,
    proteina_g_kg: st.gkg ? Number(st.gkg) : null,
    grasa_pct_kcal: st.meta.grasa_pct_kcal ?? null,
    pal: st.pal || null,
    bmr: st.meta.bmr,
    tdee: st.meta.tdee,
    cambio_semanal_kg: st.meta.cambioSemanalKg,
  });

  toast('✓ Meta guardada y registrada en el historial');
  if (mtConfigured()) await enviarMetaMealtracker(c.id, { kcal: r.kcal, p: r.proteina, c: r.carbos, g: r.grasas });
  compCargar(c.id, { forzar: true });
};

function compCalculadoraHTML(cliente, meds, av) {
  const conPeso = (meds || []).filter(m => m.peso != null);
  const ult = conPeso[conPeso.length - 1] || null;
  const pesoPre = ult?.peso ?? '';
  const grasaPre = ult?.grasa_pct ?? '';

  return `
    <div class="card">
      <div class="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <div class="sec-title !mb-0">🧮 Calculadora de meta nutricional</div>
          <div class="text-[11px] text-slate-400">La misma de la sección 5 de la ficha, con los datos de la última medición precargados.</div>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="verCliente('${cliente.id}')">📋 Abrir la ficha completa</button>
      </div>

      ${av && av.nivel === 'revisar' ? `<div class="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2 mb-3">⚠️ Hay un aviso abierto de meta desactualizada. Los campos ya vienen con la medición nueva.</div>` : ''}

      <div class="grid grid-cols-2 gap-3">
        <div>
          <label>Peso para el cálculo (kg)</label>
          <input id="cmp-peso" type="number" step="0.1" min="30" max="250" value="${pesoPre}" oninput="compCalcVivo()">
          <p class="text-xs text-slate-500 mt-1">${ult ? `Precargado de la medición del ${fmt.fechaCorta(ult.fecha)}` : 'Sin mediciones: escríbelo a mano'}</p>
        </div>
        <div>
          <label>% grasa corporal (opcional)</label>
          <input id="cmp-grasa" type="number" step="0.1" min="3" max="60" value="${grasaPre}" oninput="compCalcVivo()">
          <p class="text-xs text-slate-500 mt-1">Con él uso Katch-McArdle (más preciso); sin él, Mifflin-St Jeor</p>
        </div>

        <div class="col-span-2 bg-white rounded-xl px-3 py-2 ring-1 ring-slate-100">${tablaGrasaHtml()}</div>

        <div>
          <label>Objetivo calórico</label>
          <select id="cmp-objk" onchange="metaAjusteCero('cmp-ajuste'); compCalcVivo()">
            <option value="">—</option>
            ${OBJETIVOS_KCAL.map(o => `<option value="${o.key}" ${cliente.objetivo_calorico === o.key ? 'selected' : ''}>${o.label}</option>`).join('')}
          </select>
          <p class="text-xs text-slate-500 mt-1">Elígelo VIENDO el TDEE del panel de abajo — cada % se aplica sobre ese gasto</p>
        </div>
        <div>
          <label>Proteína (g/kg de peso)</label>
          <input id="cmp-gkg" type="number" step="0.1" min="1" max="3.5" value="${cliente.proteina_g_kg ?? 1.8}" oninput="compCalcVivo()">
          <p class="text-xs text-slate-500 mt-1">Déficit 2.0-2.7 · recomp 1.8-2.2 · superávit 1.6-2.2</p>
        </div>
        <div>
          <label>Grasas (% de las kcal)</label>
          <input id="cmp-fatpct" type="number" step="1" min="15" max="40" value="${cliente.grasa_pct_kcal ?? 25}" oninput="compCalcVivo()">
          <p class="text-xs text-slate-500 mt-1">AMDR 20-35% · típico 25% · piso 0.5 g/kg</p>
        </div>
        <div class="flex items-end pb-1">
          <p class="text-xs text-slate-500">El carbohidrato no se configura: es el <strong>resto</strong> de las kcal tras proteína y grasa.</p>
        </div>

        <input type="hidden" id="cmp-ajuste" value="0">
        <div class="col-span-2 bg-white rounded-xl p-3 ring-1 ring-emerald-200" id="cmp-live"></div>

        <div class="col-span-2 flex flex-wrap items-center gap-2">
          <button class="btn btn-primary" onclick="compFijarMeta()">📌 Fijar esta meta y guardarla</button>
          <span class="text-xs text-slate-500">Pide confirmación mostrando la meta vigente y la nueva. Después te ofrece enviarla a su app.</span>
        </div>

        ${typeof metaAgenteHTML === 'function' ? `<div class="col-span-2">${metaAgenteHTML(cliente.id, 'directo')}</div>` : ''}

        <div class="col-span-2 bg-slate-50 rounded-xl px-3 py-2.5">
          <div class="text-xs font-bold text-slate-600 uppercase mb-1">Meta vigente en la ficha</div>
          ${cliente.meta_calorias ? `
            <div class="font-bold text-emerald-700">${cliente.meta_calorias} kcal · ${cliente.meta_proteina_g}g prote · ${cliente.meta_carbos_g}g carbos · ${cliente.meta_grasas_g}g grasas</div>
            <div class="text-xs text-slate-500 mt-1">${cliente.meta_metodo || ''}${cliente.meta_calculada_en ? ` · fijada el ${new Date(cliente.meta_calculada_en).toLocaleDateString('es-CO')}` : ''}</div>
            ${cliente.meta_argumento ? `<details class="mt-2"><summary class="text-xs text-emerald-700 cursor-pointer">Ver argumento del cálculo</summary><pre class="text-xs text-slate-600 mt-1 whitespace-pre-wrap">${escapeHtml(cliente.meta_argumento)}</pre></details>` : ''}
          ` : '<div class="text-xs text-slate-500">Sin meta fijada.</div>'}
          <div class="text-xs mt-2 pt-2 border-t border-slate-200 ${cliente.meta_enviada_mt?.kcal ? 'text-violet-700' : 'text-slate-400'}">
            ${cliente.meta_enviada_mt?.kcal
              ? `📤 Último envío a su app: <strong>${cliente.meta_enviada_mt.kcal} kcal</strong> · P${cliente.meta_enviada_mt.p} C${cliente.meta_enviada_mt.c} G${cliente.meta_enviada_mt.g}${cliente.meta_enviada_mt.at ? ` · ${new Date(cliente.meta_enviada_mt.at).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}`
              : '📤 Aún no le has enviado ninguna meta a su app.'}
          </div>
        </div>

        <details class="col-span-2 bg-emerald-50/60 rounded-xl px-3 py-2 ring-1 ring-emerald-100">
          <summary class="text-xs font-bold text-emerald-800 cursor-pointer">📚 Guía de rangos por objetivo (respaldo científico)</summary>
          <div class="mt-2 space-y-3 text-xs">
            ${[['Proteína (g por kg de peso corporal)', GUIA_MACROS.proteina], ['Grasa (% de las kcal)', GUIA_MACROS.grasa], ['Carbohidrato (referencia, no se configura)', GUIA_MACROS.carbo]].map(([titulo, filas]) => `
              <div>
                <div class="font-bold text-slate-700 mb-1">${titulo}</div>
                <table class="w-full">
                  ${filas.map(([caso, rango, nota]) => `<tr class="border-b border-emerald-100/70"><td class="py-1 pr-2 text-slate-600">${caso}</td><td class="py-1 pr-2 font-semibold text-emerald-800 whitespace-nowrap">${rango}</td><td class="py-1 text-slate-500">${nota}</td></tr>`).join('')}
                </table>
              </div>`).join('')}
          </div>
        </details>

        <div class="col-span-2 bg-white rounded-xl px-3 py-2.5 ring-1 ring-emerald-100">
          <div class="text-xs font-bold text-emerald-800 mb-2">🔬 Bases científicas del cálculo</div>
          <div class="space-y-2">
            ${FORMULAS_META.map(([nombre, explicacion, formula]) => `
              <div class="text-xs border-b border-emerald-50 pb-2">
                <div class="font-bold text-slate-700">${nombre}</div>
                <div class="text-slate-600 mt-0.5">${explicacion}</div>
                <div class="font-mono text-[11px] text-emerald-700 mt-0.5 bg-emerald-50/70 rounded px-1.5 py-0.5 inline-block">${formula}</div>
              </div>`).join('')}
          </div>
          <details class="mt-2">
            <summary class="text-xs text-emerald-700 cursor-pointer font-semibold">📖 Referencias bibliográficas completas (${BIBLIOGRAFIA_META.length})</summary>
            <ol class="mt-1.5 space-y-1 list-decimal list-inside">
              ${BIBLIOGRAFIA_META.map(ref => `<li class="text-[11px] text-slate-500">${ref}</li>`).join('')}
            </ol>
          </details>
        </div>
      </div>
    </div>`;
}

// =====================================================
// CARGA Y VISTA
// =====================================================
async function compCargar(clienteId, { forzar = false } = {}) {
  const otroCliente = _comp.clienteId !== clienteId;
  _comp.cargando = true; _comp.error = null; _comp.clienteId = clienteId;
  // Si es el MISMO cliente (un 🔄 Actualizar, o volver de guardar una
  // medición) no se borra la pantalla: se deja lo que hay y se cambia por
  // debajo cuando llegan los datos. Vaciar para volver a llenar en 200 ms es
  // justo lo que hacía sentir lento el CRM.
  if (otroCliente) {
    _comp.cliente = null; _comp.meds = []; _comp.metas = null; _comp.segs = [];
    // Las fotos del cliente anterior NO se quedan en pantalla ni un instante.
    _comp.fotos = null; _comp.fotosDe = null; _comp.fotosEn = 0; _comp.fotosError = null;
    rerenderView();
  }
  try {
    // 🔄 Actualizar tiene que traer datos frescos de verdad, no lo cacheado.
    if (forzar) invalidarCache('clientes', 'mediciones', 'metas', 'seguimientos');
    const [cliente, meds, metas, segs, actos] = await Promise.all([
      db.clientes.get(clienteId),
      db.mediciones.listCliente(clienteId),
      db.metas.listCliente(clienteId),
      db.seguimientos.listCliente(clienteId),
      compActividades(clienteId),
    ]);
    if (!cliente) throw new Error('Cliente no encontrado');
    _comp.cliente = cliente;
    _comp.meds = meds || [];
    _comp.metas = metas;              // null = falta la migración de metas_historial
    _comp.segs = segs || [];
    _comp.actos = actos;              // null = falta la migración de actividades
  } catch (e) {
    _comp.error = e.message || String(e);
    _comp.cliente = null;
  }
  _comp.cargando = false;
  rerenderView();
}

// Lo que el cliente registró en su app: cardio, deportes, caminatas. Los
// últimos tres meses, que es el horizonte en el que una tendencia significa
// algo. Devuelve null —y no []— si la tabla no existe todavía, para poder
// distinguir "no ha registrado nada" de "falta correr la migración".
let _compCatalogo = null;
async function compActividades(clienteId) {
  const desde = (() => {
    const d = new Date(); d.setDate(d.getDate() - 90);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const { data, error } = await sb.from('actividades')
    .select('id,fecha,tipo,titulo,duracion_min,distancia_km,intensidad,rpe,origen')
    .eq('cliente_id', clienteId).gte('fecha', desde).order('fecha', { ascending: false });
  if (error) return null;
  if (!_compCatalogo) {
    const { data: cat } = await sb.from('actividades_catalogo')
      .select('slug,nombre,categoria,icono').order('orden');
    _compCatalogo = cat || [];
  }
  return data || [];
}

// ═══════════════════════════════════════════════════════════════════════
// FOTOS DE PROGRESO
// ═══════════════════════════════════════════════════════════════════════
// Son lo más sensible que hay en el CRM. Dos cosas a tener claras:
//
//   · El bucket es privado: lo que se pinta son URLs FIRMADAS que caducan en
//     cinco minutos. Salir de la pestaña y volver a los diez minutos vuelve
//     a pedirlas, y por eso la caché dura menos que la firma.
//   · Desde aquí NO se borran. Son del cliente: si quiere quitarlas, lo hace
//     desde su app. Un coach borrando fotos del cuerpo de alguien sin que se
//     entere es justo lo que no queremos poder hacer.
const COMP_FOTO_SEG = 300;
async function compCargarFotos() {
  const id = _comp.clienteId;
  if (!id) return;
  // Si las firmas siguen vivas, no se vuelve a pedir nada.
  if (_comp.fotos && _comp.fotosDe === id && Date.now() - _comp.fotosEn < (COMP_FOTO_SEG - 60) * 1000) return;
  _comp.fotos = null; _comp.fotosDe = id; _comp.fotosError = null; rerenderView();
  try {
    const { data, error } = await sb.from('fotos_progreso')
      .select('id,fecha,pose,ruta,peso_kg,nota')
      .eq('cliente_id', id).order('fecha', { ascending: false }).limit(200);
    if (error) throw error;
    const filas = data || [];
    const firmadas = await Promise.all(filas.map(async f => {
      const { data: u } = await sb.storage.from('progreso').createSignedUrl(f.ruta, COMP_FOTO_SEG);
      return u?.signedUrl ? { ...f, url: u.signedUrl } : null;
    }));
    _comp.fotos = firmadas.filter(Boolean);
    _comp.fotosEn = Date.now();
  } catch (e) {
    // null = no se pudo; [] = no tiene ninguna. La pantalla los distingue.
    _comp.fotos = null; _comp.fotosEn = 0; _comp.fotosError = e.message || String(e);
  }
  rerenderView();
}

const COMP_POSES = { frente: 'De frente', lado: 'De lado', espalda: 'De espalda', otra: 'Otra' };

function compFotosHTML() {
  const fotos = _comp.fotos;
  if (fotos === null && _comp.fotosError) {
    return `<div class="card text-sm text-slate-500">
      No pude cargar las fotos. ${_comp.fotosError.includes('does not exist') || _comp.fotosError.includes('relation')
        ? 'Parece que falta correr <code>migracion-fotos.sql</code> en Supabase.'
        : escapeHtml(_comp.fotosError)}
    </div>`;
  }
  if (fotos === null) return '<div class="card text-sm text-slate-400">Pidiendo las fotos…</div>';
  if (!fotos.length) {
    return `<div class="card text-sm text-slate-500">
      <div class="flex items-center gap-3 flex-wrap">
        <span style="flex:1;min-width:220px">Todavía no tiene fotos. Las sube desde su app, en <strong>Entrenamiento → Fotos de progreso</strong>. Si te las mandó por WhatsApp, súbelas tú aquí y le salen en su app.</span>
        <button type="button" class="btn btn-primary btn-sm" data-fotos-subir onclick="compSubirFotos()">Subir fotos</button>
      </div>
    </div>`;
  }

  // Agrupadas por pose, porque comparar una de frente con una de lado no
  // enseña progreso.
  const porPose = {};
  fotos.forEach(f => (porPose[f.pose] || (porPose[f.pose] = [])).push(f));
  // «Nueva»: subida después de la última vez que abriste esta pestaña (la
  // primera vez, las de los últimos 7 días).
  const vistoHasta = _comp.fotosVistoHasta || '';
  const esNueva = (f) => !!vistoHasta && String(f.fecha || '') > vistoHasta;
  const nuevas = fotos.filter(esNueva).length;
  const meds = _comp.meds || [];
  // El peso y la grasa de cada foto: lo que traiga la foto; si no, la
  // medición más cercana (hasta 14 días).
  const medidaDe = (f) => {
    const t = Date.parse(`${f.fecha}T12:00:00Z`);
    let mejor = null, dist = 15 * 86400000;
    for (const m of meds) {
      if (!m.fecha) continue;
      const d = Math.abs(Date.parse(`${m.fecha}T12:00:00Z`) - t);
      if (d < dist && (m.peso != null || m.grasa_pct != null)) { dist = d; mejor = m; }
    }
    return { peso: f.peso_kg != null ? Number(f.peso_kg) : (mejor && mejor.peso != null ? Number(mejor.peso) : null), grasa: mejor && mejor.grasa_pct != null ? Number(mejor.grasa_pct) : null };
  };
  const kg = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${String(+Math.abs(n).toFixed(2)).replace('.', ',')} kg`;
  const pts = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${String(+Math.abs(n).toFixed(2)).replace('.', ',')} pts grasa`;
  const etiqueta = (f) => { const m = medidaDe(f); return `${fmt.fechaCorta(f.fecha)}${m.peso != null ? ` · ${String(m.peso).replace('.', ',')} kg` : ''}`; };

  // Comparador lado a lado: la más vieja contra la más nueva de cada pose
  // (se puede cambiar cualquiera de las dos).
  const comparadores = Object.entries(porPose).filter(([, l]) => l.length >= 2).map(([pose, lista]) => {
    const orden = lista.slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    const sel = (_comp.fotosCmp || {})[pose] || {};
    const a = orden.find(f => f.id === sel.a) || orden[0];
    const b = orden.find(f => f.id === sel.b) || orden[orden.length - 1];
    const ma = medidaDe(a), mb = medidaDe(b);
    const dias = Math.round((Date.parse(`${b.fecha}T12:00:00Z`) - Date.parse(`${a.fecha}T12:00:00Z`)) / 86400000);
    const tiempo = Math.abs(dias) >= 14 ? `${Math.round(Math.abs(dias) / 7)} semanas` : `${Math.abs(dias)} ${Math.abs(dias) === 1 ? 'día' : 'días'}`;
    const dif = [ma.peso != null && mb.peso != null ? kg(mb.peso - ma.peso) : null, ma.grasa != null && mb.grasa != null ? pts(mb.grasa - ma.grasa) : null].filter(Boolean);
    const lado = (f, cual) => `
      <div>
        <div style="position:relative">
          <img src="${escapeHtml(f.url)}" alt="${fmt.fechaCorta(f.fecha)}" class="w-full rounded-xl bg-slate-100" style="aspect-ratio:3/4;object-fit:cover">
          <span class="tag" style="position:absolute;left:8px;top:8px;background:${cual === 'b' ? '#3C7BD6' : 'rgba(31,31,31,.78)'};color:#fff;font-weight:700">${etiqueta(f)}</span>
        </div>
        <select class="mt-1 w-full text-xs" onchange="compFotoLado('${pose}','${cual}',this.value)">
          ${orden.map(x => `<option value="${x.id}" ${x.id === f.id ? 'selected' : ''}>${etiqueta(x)}</option>`).join('')}
        </select>
      </div>`;
    return `
      <div class="card mb-3" data-fotos-comparar="${pose}" style="max-width:640px">
        <div class="font-bold text-slate-900 text-sm mb-2">${COMP_POSES[pose] || pose} <span class="text-slate-400 font-normal">· antes y ahora</span></div>
        <div class="grid grid-cols-2 gap-2">${lado(a, 'a')}${lado(b, 'b')}</div>
        <div class="grid grid-cols-3 gap-2 mt-3 rounded-xl p-3" style="background:#F6F6F8">
          <div><div class="text-[11px] text-slate-500">Diferencia</div><div class="font-bold" style="color:${dif.length ? '#2F7A45' : '#94A3B8'}">${dif.length ? dif.join(' · ') : 'sin medidas'}</div></div>
          <div><div class="text-[11px] text-slate-500">Tiempo</div><div class="font-bold text-slate-900">${tiempo}</div></div>
          <div><div class="text-[11px] text-slate-500">Fotos</div><div class="font-bold text-slate-900">${orden.length}</div></div>
        </div>
      </div>`;
  }).join('');

  return `
    <div class="flex items-center gap-2 mb-3 px-1" data-fotos-cabecera>
      <div class="font-bold text-slate-900">Fotos de progreso</div>
      ${nuevas ? `<span class="tag" data-fotos-nuevas style="background:#E6F4EA;color:#2F7A45;font-weight:700">${nuevas} ${nuevas === 1 ? 'nueva' : 'nuevas'}</span>` : ''}
      <span class="text-xs text-slate-400 ml-auto">Te llega un aviso al teléfono cuando sube fotos, como con las medidas.</span>
      <button type="button" class="btn btn-primary btn-sm" data-fotos-subir onclick="compSubirFotos()">Subir fotos</button>
    </div>
    ${comparadores}
    ${Object.entries(porPose).map(([pose, lista]) => `
    <div class="card mb-3">
      <div class="font-bold text-slate-900 text-sm mb-2">
        ${COMP_POSES[pose] || pose}
        <span class="text-slate-400 font-normal">· ${lista.length} foto${lista.length === 1 ? '' : 's'}</span>
      </div>
      <div class="grid gap-2" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr))">
        ${lista.map(f => `
          <a href="${escapeHtml(f.url)}" target="_blank" rel="noopener" class="block" ${esNueva(f) ? 'data-foto-nueva' : ''}>
            <img src="${escapeHtml(f.url)}" alt="${fmt.fechaCorta(f.fecha)}" loading="lazy"
                 class="w-full rounded-lg bg-slate-100" style="aspect-ratio:3/4;object-fit:cover">
            <div class="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
              <span>${etiqueta(f)}</span>${esNueva(f) ? '<span class="tag" style="background:#E6F4EA;color:#2F7A45;font-weight:700;padding:0 6px">nueva</span>' : ''}
            </div>
            ${f.nota ? `<div class="text-[11px] text-slate-400">${escapeHtml(f.nota)}</div>` : ''}
          </a>`).join('')}
      </div>
    </div>`).join('')}
    <div class="text-[11px] text-slate-400 px-1">
      Los enlaces caducan en 5 minutos. Si una imagen deja de verse, cambia de pestaña y vuelve.
    </div>`;
}

// ── Subir fotos que te mandó por WhatsApp ───────────────────────────────
// Quedan igual que si las hubiera subido él desde su app: misma carpeta
// (su id delante), misma tabla, y le salen en Entrenamiento → Fotos de
// progreso con el comparativo. Desde aquí tampoco se borran.
// Necesita migraciones/fotos-subir-crm.sql (el permiso para guardar en la
// carpeta de fotos).
const COMP_FOTO_TIPOS = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
const _compSubir = { archivos: [] };
window.compSubirFotos = () => {
  _compSubir.archivos = [];
  const c = _comp.cliente;
  const nombre = c && c.nombre ? String(c.nombre).split(' ')[0] : 'tu cliente';
  openModal(modalShell(`Subir fotos de ${escapeHtml(nombre)}`, `
    <p class="text-sm text-slate-600 mb-3">Elige las fotos que te mandó por WhatsApp (guárdalas antes en el computador). Le salen en su app como si las hubiera subido él, con el comparativo.</p>
    <input type="file" id="cfs-archivos" accept="image/jpeg,image/png,image/webp,image/heic" multiple onchange="compSubirElegidas(this.files)" class="text-sm mb-3">
    <div class="grid grid-cols-2 gap-3 mb-3">
      <div class="text-xs text-slate-500"><span>Fecha en que se las tomó</span><input type="date" id="cfs-fecha" value="${fmt.hoy()}" max="${fmt.hoy()}" class="w-full mt-1"></div>
      <div class="text-xs text-slate-500"><span>Peso ese día (opcional)</span><input type="text" inputmode="decimal" id="cfs-peso" placeholder="kg" class="w-full mt-1"></div>
    </div>
    <div id="cfs-lista" data-fotos-subir-lista></div>
    <div id="cfs-estado" class="text-sm text-slate-500 mt-2"></div>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
     <button class="btn btn-primary" id="cfs-ok" data-fotos-subir-ok onclick="compSubirGuardar()" disabled>Subir</button>`));
};
window.compSubirElegidas = (files) => {
  const poses = ['frente', 'lado', 'espalda'];
  _compSubir.archivos = Array.from(files || []).map((f, i) => ({ f, pose: poses[i] || 'otra', url: URL.createObjectURL(f) }));
  compSubirPintar();
};
window.compSubirPose = (i, pose) => { if (_compSubir.archivos[i]) _compSubir.archivos[i].pose = pose; };
function compSubirPintar() {
  const el = document.getElementById('cfs-lista');
  if (!el) return;
  el.innerHTML = _compSubir.archivos.length ? `<div class="grid gap-3" style="grid-template-columns:repeat(auto-fill,minmax(120px,1fr))">${_compSubir.archivos.map((a, i) => `
    <div data-fotos-subir-item>
      <img src="${a.url}" alt="" class="w-full rounded-lg bg-slate-100" style="aspect-ratio:3/4;object-fit:cover">
      <select class="mt-1 w-full text-xs" onchange="compSubirPose(${i}, this.value)">
        ${Object.entries(COMP_POSES).map(([k, t]) => `<option value="${k}" ${k === a.pose ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
    </div>`).join('')}</div>` : '';
  const ok = document.getElementById('cfs-ok');
  if (ok) ok.disabled = !_compSubir.archivos.length;
}
window.compSubirGuardar = async () => {
  const id = _comp.clienteId;
  const lista = _compSubir.archivos;
  const fecha = (document.getElementById('cfs-fecha')?.value || '').trim();
  const pesoTxt = (document.getElementById('cfs-peso')?.value || '').trim().replace(',', '.');
  const peso = pesoTxt ? Number(pesoTxt) : null;
  const estado = document.getElementById('cfs-estado');
  const ok = document.getElementById('cfs-ok');
  if (!id || !lista.length) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha > fmt.hoy()) return toast('Revisa la fecha');
  if (pesoTxt && !(peso > 20 && peso < 400)) return toast('Revisa el peso');
  for (const a of lista) {
    if (!COMP_FOTO_TIPOS[String(a.f.type || '').toLowerCase()]) return toast(`«${a.f.name}» no es una foto (JPG, PNG, WEBP o HEIC)`);
    if (a.f.size > 10 * 1024 * 1024) return toast(`«${a.f.name}» pesa más de 10 MB`);
  }
  if (ok) ok.disabled = true;
  let uid = null;
  try { const { data: { user } } = await sb.auth.getUser(); uid = user && user.id; } catch (e) { uid = null; }
  let bien = 0, sinPermiso = false;
  const faltan = [];
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (estado) estado.textContent = `Subiendo ${i + 1} de ${lista.length}…`;
    const ext = COMP_FOTO_TIPOS[String(a.f.type).toLowerCase()];
    const ruta = `${id}/${fecha}-${a.pose}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const { error: e1 } = await sb.storage.from('progreso').upload(ruta, a.f, { contentType: a.f.type, upsert: false });
    if (e1) { if (/row-level|policy|unauthorized|403/i.test(e1.message || '')) sinPermiso = true; console.warn('subir foto', e1); faltan.push(a); continue; }
    const { error: e2 } = await sb.from('fotos_progreso').insert({ user_id: uid, cliente_id: id, fecha, pose: a.pose, ruta, peso_kg: peso, nota: null });
    if (e2) { console.warn('guardar foto', e2); faltan.push(a); continue; }
    bien++;
  }
  if (bien === lista.length) {
    closeModal();
    toast(bien === 1 ? 'Foto subida. Ya le sale en su app' : `${bien} fotos subidas. Ya le salen en su app`);
  } else {
    // Quedan solo las que no se subieron: reintentar no duplica las demás.
    _compSubir.archivos = faltan; compSubirPintar();
    if (estado) estado.innerHTML = sinPermiso
      ? '<span style="color:#B3261E">No hay permiso para guardar en la carpeta de fotos. Corre <code>migraciones/fotos-subir-crm.sql</code> en Supabase y vuelve a intentar.</span>'
      : `<span style="color:#B3261E">Se subieron ${bien} de ${lista.length}. Vuelve a intentar con las que faltan.</span>`;
  }
  _comp.fotos = null; _comp.fotosEn = 0;
  compCargarFotos();
};

window.compFotoLado = (pose, cual, id) => {
  _comp.fotosCmp = _comp.fotosCmp || {};
  _comp.fotosCmp[pose] = { ...(_comp.fotosCmp[pose] || {}), [cual]: id };
  rerenderView();
};

window.compElegirCliente = (id) => { _comp.tab = 'panorama'; compCargar(id); };
window.compTab = (t) => {
  _comp.tab = t; rerenderView();
  setTimeout(() => { if (t === 'calculadora') compCalcVivo(); }, 0);
  // Las fotos se piden solo al abrir la pestaña: firmar veinte URLs en cada
  // carga del perfil sería pagar por algo que casi nunca se mira.
  if (t === 'fotos') {
    // Qué cuenta como «nueva»: lo subido después de la última visita a esta
    // pestaña (en este navegador). La primera vez, los últimos 7 días.
    try {
      const k = `crm:fotosVistas:${_comp.clienteId}`;
      const hace7 = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
      _comp.fotosVistoHasta = localStorage.getItem(k) || hace7;
      localStorage.setItem(k, fmt.hoy());
    } catch (e) { _comp.fotosVistoHasta = ''; }
    compCargarFotos();
  }
};
window.compRefrescar = () => compCargar(_comp.clienteId, { forzar: true });

const COMP_TABS = [
  ['panorama',    '🧭 Panorama'],
  ['corporal',    '⚖️ Peso y medidas'],
  ['metas',       '🎯 Historial de metas'],
  ['actividad',   '🏃 Actividad física'],
  ['fotos',       '📷 Fotos'],
  ['calculadora', '🧮 Calculadora de meta'],
];

// =====================================================
// EL EQUIPO DE UN VISTAZO
// =====================================================
// Todos los clientes activos en tres listas:
//   · Composición al día — su última medición tiene menos de seis semanas
//     (un ciclo con su medición al final).
//   · Hace rato sin actualizar — más de seis semanas, o nunca se midió.
//   · Posible cambio de meta — su última medición se aparta de verdad de la
//     meta vigente (los mismos umbrales del aviso: peso, % grasa o kcal).
//     No entra quien solo tiene una meta vieja sin peso de referencia: eso
//     va aparte, porque no dice que la meta esté mal.
// Solo lee. Tocar un cliente abre su composición.
const COMP_DIAS_AL_DIA = 42;

function compClasificar(c, meds, metas) {
  const conPeso = (meds || []).filter(m => m.peso != null).slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  const ultima = conPeso[conPeso.length - 1] || (meds || []).slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '')).pop() || null;
  const dias = ultima && ultima.fecha ? Math.round((Date.parse(fmt.hoy() + 'T12:00:00Z') - Date.parse(ultima.fecha + 'T12:00:00Z')) / 86400000) : null;
  const aviso = compEvaluarMeta(c, meds, metas);
  let genuino = false, motivos = [];
  if (aviso && aviso.nivel === 'revisar' && !compSilenciado(c.id, aviso.medicion)) {
    const pesoRef = aviso.ref && aviso.ref.peso_kg != null ? Number(aviso.ref.peso_kg) : null;
    if (aviso.dPeso != null && pesoRef != null && Math.abs(aviso.dPeso) >= Math.max(COMP_UMBRALES.kg, pesoRef * COMP_UMBRALES.kg_pct)) motivos.push(`peso ${aviso.dPeso > 0 ? '+' : ''}${aviso.dPeso} kg`);
    if (aviso.dGrasa != null && Math.abs(aviso.dGrasa) >= COMP_UMBRALES.grasa_pp) motivos.push(`grasa ${aviso.dGrasa > 0 ? '+' : ''}${aviso.dGrasa} pts`);
    if (aviso.dKcal != null && Math.abs(aviso.dKcal) >= COMP_UMBRALES.kcal) motivos.push(`recalculada ${aviso.dKcal > 0 ? '+' : ''}${aviso.dKcal} kcal`);
    genuino = motivos.length > 0;
  }
  const sinReferencia = !!(aviso && aviso.nivel === 'revisar' && !genuino && aviso.ref && aviso.ref.peso_kg == null);
  return { c, ultima, dias, aviso, genuino, motivos, sinReferencia, sinMeta: !!(aviso && aviso.nivel === 'sin_meta') };
}

async function compCargarEquipo(forzar = false) {
  if (_comp.equipo && !forzar) return;
  _comp.equipo = { cargando: true };
  rerenderView();
  try {
    if (forzar) invalidarCache('clientes', 'mediciones', 'metas');
    const clientes = (await db.clientes.list()).filter(c => (c.estado || 'activo') === 'activo');
    const ids = clientes.map(c => c.id);
    const tandas = []; for (let i = 0; i < ids.length; i += 60) tandas.push(ids.slice(i, i + 60));
    const todo = async (q) => {
      const out = [];
      for (let desde = 0; ; desde += 1000) {
        const { data, error } = await q().range(desde, desde + 999);
        if (error) return null;
        out.push(...(data || []));
        if (!data || data.length < 1000) return out;
      }
    };
    const meds = [], metas = [];
    let sinMetas = false;
    for (const t of tandas) {
      meds.push(...((await todo(() => sb.from('mediciones_corporales').select('*').in('cliente_id', t).order('fecha', { ascending: true }).order('id'))) || []));
      const m = await todo(() => sb.from('metas_historial').select('*').in('cliente_id', t).order('fecha', { ascending: false }).order('created_at', { ascending: false }));
      if (m === null) sinMetas = true; else metas.push(...m);
    }
    const filas = [];
    for (const c of clientes) {
      const susMeds = meds.filter(m => m.cliente_id === c.id);
      const f = compClasificar(c, susMeds, sinMetas ? null : metas.filter(m => m.cliente_id === c.id));
      // Cuánto cumple (lo que registra en su app) y cómo va su peso.
      let com = null; try { com = typeof esLeerComida === 'function' ? await esLeerComida(c) : null; } catch (e) { com = null; }
      filas.push({ ...f, cumple: mtCumple(com), tend: mtTendencia(susMeds) });
    }
    _comp.equipo = { filas, cargadoEn: Date.now() };
  } catch (e) {
    _comp.equipo = { error: e.message || String(e) };
  }
  rerenderView();
}

// =====================================================
// METAS NUTRICIONALES · TODO EL EQUIPO
// =====================================================
// Una fila por cliente con su meta vigente, cómo va su peso y si cumple la
// meta, y una sugerencia con número y razón. SOLO SUGIERE: «Revisar» abre
// su calculadora y la meta la cambias tú, como siempre. Las reglas, en orden:
//   1. Sin meta → «Calcular meta».
//   2. Sin medirse hace más de 6 semanas → «Pedir medición».
//   3. Su peso o su grasa cambiaron desde que se calculó la meta (los mismos
//      umbrales del aviso de arriba) → la meta recalculada con su peso de hoy.
//   4. Estancado 3 semanas o más: si cumple su meta (80 % de los días que
//      registra, a ±10 %) → bajar o subir 150 kcal según su objetivo; si no
//      la cumple → mantener (primero que la cumpla).
//   5. Baja más del 1 % de su peso por semana → subir 150 (cuidar músculo).
//   6. Lo demás → al día.
const MT_PASO = 150, MT_CUMPLE = 0.8, MT_SEMANAS = 3;
function mtObjetivo(c) {
  const k = String(c.objetivo_calorico || '');
  if (/^deficit/.test(k)) return 'perder';
  if (/^superavit/.test(k)) return 'ganar';
  if (k === 'mantener') return 'mantener';
  const t = String(c.objetivo || '').toLowerCase();
  if (/recomp/.test(t)) return 'recomp';
  if (/perd|baj|defin|grasa|adelgaz/.test(t)) return 'perder';
  if (/gan|m[uú]sc|volum|masa|subir/.test(t)) return 'ganar';
  return 'mantener';
}
const MT_OBJ = { perder: 'Perder grasa', ganar: 'Ganar músculo', recomp: 'Recomposición', mantener: 'Mantener' };
// Cuánto cumple: de los días que registró (últimos 14), los que quedaron a ±10 % de su meta.
function mtCumple(com) {
  const rd = (com && com.recent_days) || {};
  const dias = Object.entries(rd).filter(([f, v]) => v && Number(v.kcal) > 0 && Number(v.goal_kcal) > 0 && f < fmt.hoy());
  if (!dias.length) return null;
  const en = dias.filter(([, v]) => Math.abs(Number(v.kcal) / Number(v.goal_kcal) - 1) <= 0.1).length;
  return { pct: en / dias.length, dias: dias.length };
}
// Cómo va su peso: kg por semana entre la primera y la última medición de las últimas 5 semanas.
function mtTendencia(meds) {
  const d0 = new Date(fmt.hoy() + 'T12:00:00'); d0.setDate(d0.getDate() - 35);
  const desde = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
  const l = (meds || []).filter(m => m.peso != null && m.fecha >= desde).sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (l.length < 2) return null;
  const a = l[0], b = l[l.length - 1];
  const dias = Math.round((Date.parse(b.fecha) - Date.parse(a.fecha)) / 864e5);
  if (dias < 14) return null;
  const porSem = (Number(b.peso) - Number(a.peso)) / (dias / 7);
  return { porSem: +porSem.toFixed(2), semanas: Math.round(dias / 7), pctSem: porSem / Number(b.peso) };
}
function mtSugerencia(f) {
  const av = f.aviso, ref = av && av.ref;
  const obj = mtObjetivo(f.c), cumple = f.cumple, tend = f.tend;
  const kcal = ref && ref.kcal ? Number(ref.kcal) : null;
  const R = (tipo, texto, por, nueva = null) => ({ tipo, texto, por, nueva });
  if (f.sinMeta || (!kcal && f.c && !f.c.meta_calorias)) return R('sin', 'Calcular meta', 'Su app no tiene contra qué comparar lo que come.');
  if (f.dias == null || f.dias > COMP_DIAS_AL_DIA) return R('medir', 'Pedir medición', f.dias == null ? 'Nunca se ha medido: sin peso no se puede saber.' : `No se mide hace ${Math.round(f.dias / 7)} semanas: sin peso nuevo no se puede saber.`);
  if (f.genuino) {
    if (av.propuesta && kcal) {
      const d = av.propuesta.kcal - kcal;
      if (Math.abs(d) >= 50) return R(d < 0 ? 'bajar' : 'subir', `${d < 0 ? 'Bajar' : 'Subir'} a ${av.propuesta.kcal.toLocaleString('es-CO')} (${d > 0 ? '+' : ''}${d})`, `${f.motivos[0] ? f.motivos[0][0].toUpperCase() + f.motivos[0].slice(1) : 'Cambió'} desde que se calculó: con su peso de hoy la meta da ${av.propuesta.kcal.toLocaleString('es-CO')}.`, av.propuesta.kcal);
    }
    const m = f.motivos.join(' · ');
    return R('revisar', 'Recalcular', `${m.charAt(0).toUpperCase()}${m.slice(1)} desde que se calculó la meta. Completa su ficha (actividad y objetivo) para ver el número.`);
  }
  if (f.sinReferencia) return R('revisar', 'Recalcular', 'Su meta no guarda con qué peso se calculó: recalcularla deja la trazabilidad al día.');
  if (tend && kcal) {
    if (obj !== 'ganar' && tend.pctSem < -0.01) return R('subir', `Subir a ${(kcal + MT_PASO).toLocaleString('es-CO')} (+${MT_PASO})`, 'Baja más del 1 % de su peso por semana: riesgo de perder músculo.', kcal + MT_PASO);
    const quieto = Math.abs(tend.porSem) < 0.15 && tend.semanas >= MT_SEMANAS;
    const noSube = tend.porSem < 0.1 && tend.semanas >= MT_SEMANAS;
    if ((obj === 'perder' && quieto) || (obj === 'ganar' && noSube)) {
      if (!cumple || cumple.dias < 4) return R('mantener', 'Mantener', `${obj === 'perder' ? 'No baja' : 'No sube'} hace ${tend.semanas} semanas, pero registra poco: primero que registre para saber.`);
      if (cumple.pct < MT_CUMPLE) return R('mantener', 'Mantener', `${obj === 'perder' ? 'No baja' : 'No sube'}, pero solo cumple el ${Math.round(cumple.pct * 100)} %: primero que la cumpla.`);
      return obj === 'perder'
        ? R('bajar', `Bajar a ${(kcal - MT_PASO).toLocaleString('es-CO')} (−${MT_PASO})`, `Cumple la meta y no baja hace ${tend.semanas} semanas.`, kcal - MT_PASO)
        : R('subir', `Subir a ${(kcal + MT_PASO).toLocaleString('es-CO')} (+${MT_PASO})`, `Cumple la meta y no sube de peso hace ${tend.semanas} semanas.`, kcal + MT_PASO);
    }
  }
  return R('aldia', 'Al día', 'Su meta cuadra con su peso y su avance.');
}
const MT_PILL = { bajar: ['#FDEBDD', '#B45A1E'], subir: ['#E3EDFB', '#2F5FA6'], mantener: ['#E5F2E8', '#2F7F45'], aldia: ['#E5F2E8', '#2F7F45'], medir: ['#FFF4D6', '#7A5A00'], sin: ['#FBE3E1', '#B3392F'], revisar: ['#FFF4D6', '#7A5A00'] };
const MT_FILTROS = [['revisar', 'Para revisar'], ['todos', 'Todos'], ['bajar', 'Bajar'], ['subir', 'Subir'], ['recalcular', 'Recalcular'], ['medir', 'Sin medir'], ['sin', 'Sin meta'], ['aldia', 'Al día']];
window.mtFiltro = (k) => { _comp.filtroMetas = k; rerenderView(); };

function compEquipoHTML() {
  const eq = _comp.equipo || {};
  if (eq.cargando) return '<div class="card"><div class="sk sk-line" style="width:40%"></div><div class="sk sk-card" style="margin:.9rem 0"></div></div>';
  if (eq.error) return `<div class="card border-l-4 border-red-400"><div class="font-bold text-slate-800 mb-1">No pude cargar</div><p class="text-sm text-slate-600">${escapeHtml(eq.error)}</p></div>`;
  const filas = (eq.filas || []).map(f => ({ ...f, sug: mtSugerencia(f) }));
  const de = (t) => filas.filter(f => f.sug.tipo === t);
  const enFiltro = (f, k) => k === 'todos' ? true : k === 'revisar' ? !['aldia', 'mantener'].includes(f.sug.tipo) : k === 'aldia' ? ['aldia', 'mantener'].includes(f.sug.tipo) : k === 'recalcular' ? f.sug.tipo === 'revisar' : f.sug.tipo === k;
  const k = _comp.filtroMetas || 'revisar';
  const ORDEN = ['bajar', 'subir', 'revisar', 'sin', 'medir', 'mantener', 'aldia'];
  const lista = filas.filter(f => enFiltro(f, k)).sort((a, b) => ORDEN.indexOf(a.sug.tipo) - ORDEN.indexOf(b.sug.tipo) || a.c.nombre.localeCompare(b.c.nombre));
  const tile = (n, t, col) => `<div class="mt-tile"><b style="color:${col}">${n}</b><span>${t}</span></div>`;
  const num = (x, d = 1) => Number(x).toLocaleString('es-CO', { maximumFractionDigits: d });
  const fila = (f) => {
    const ref = f.aviso && f.aviso.ref, kcal = ref && ref.kcal ? ref.kcal : f.c.meta_calorias;
    const [bg, col] = MT_PILL[f.sug.tipo];
    const boton = f.sug.tipo === 'medir' ? `<button class="btn btn-secondary btn-sm" onclick="ppPedir('${f.c.id}','medidas')">Pedir</button>`
      : f.sug.tipo === 'sin' ? `<button class="btn btn-primary btn-sm" onclick="mtRevisar('${f.c.id}')">Calcular</button>`
      : ['aldia', 'mantener'].includes(f.sug.tipo) ? `<button class="btn btn-ghost btn-sm" onclick="compAbrirCliente('${f.c.id}')">Ver</button>`
      : `<button class="btn btn-primary btn-sm" data-mt-revisar onclick="mtRevisar('${f.c.id}')">Revisar</button>`;
    return `<tr data-mt-fila="${f.c.id}" data-mt-tipo="${f.sug.tipo}">
      <td><button type="button" class="mt-n" onclick="compAbrirCliente('${f.c.id}')">${escapeHtml(f.c.nombre)}</button></td>
      <td>${MT_OBJ[mtObjetivo(f.c)]}</td>
      <td>${kcal ? `${num(kcal, 0)} kcal` : 'Sin meta'}${ref && ref.fecha ? `<span class="mt-m">desde ${fmt.fechaCorta(ref.fecha)}${ref.peso_kg != null ? ` · con ${num(ref.peso_kg)} kg` : ''}</span>` : ''}</td>
      <td>${f.ultima && f.ultima.peso != null ? `${num(f.ultima.peso)} kg<span class="mt-m">${f.dias === 0 ? 'hoy' : `hace ${f.dias} días`}</span>` : '—'}</td>
      <td>${f.aviso && f.aviso.dPeso != null ? `<span style="color:${f.aviso.dPeso < 0 ? '#2F7F45' : f.aviso.dPeso > 0 ? '#B45A1E' : 'inherit'}">${f.aviso.dPeso > 0 ? '+' : ''}${num(f.aviso.dPeso)} kg</span>${f.aviso.dGrasa ? `<span class="mt-m">${f.aviso.dGrasa > 0 ? '+' : ''}${num(f.aviso.dGrasa)} pts grasa</span>` : ''}` : '—'}</td>
      <td>${f.tend ? `${f.tend.porSem > 0 ? '+' : ''}${num(f.tend.porSem, 2)} kg/sem<span class="mt-m">en ${f.tend.semanas} semanas</span>` : '—'}</td>
      <td>${f.cumple ? `<span style="color:${f.cumple.pct < MT_CUMPLE ? '#B3392F' : 'inherit'}">${Math.round(f.cumple.pct * 100)} %</span><span class="mt-m">${f.cumple.dias} días registrados</span>` : '—'}</td>
      <td><span class="mt-p" style="background:${bg};color:${col}">${escapeHtml(f.sug.texto)}</span><div class="mt-why">${escapeHtml(f.sug.por)}</div></td>
      <td class="mt-b">${boton}</td>
    </tr>`;
  };
  return `
    <div class="mt-tiles">
      ${tile(de('bajar').length, 'Conviene bajar la meta', '#B45A1E')}${tile(de('subir').length, 'Conviene subir la meta', '#2F5FA6')}${tile(de('revisar').length, 'Recalcular su meta', '#7A5A00')}
      ${tile(de('medir').length, `Sin medirse hace +6 semanas`, '#7A5A00')}${tile(de('sin').length, 'Sin meta', '#B3392F')}
      ${tile(de('aldia').length + de('mantener').length, 'Meta al día', '#2F7F45')}
    </div>
    <div class="mt-chips">${MT_FILTROS.map(([id, t]) => `<button class="chip ${k === id ? 'active' : ''}" data-mt-filtro="${id}" onclick="mtFiltro('${id}')">${t} <b>${filas.filter(f => enFiltro(f, id)).length}</b></button>`).join('')}</div>
    <div class="card mt-card" data-mt-tabla>
      ${lista.length ? `<div class="mt-scroll"><table class="mt-t"><thead><tr><th>Cliente</th><th>Objetivo</th><th>Meta vigente</th><th>Último peso</th><th>Desde la meta</th><th>Últimas semanas</th><th>Cumple la meta</th><th>Sugerencia</th><th></th></tr></thead>
        <tbody>${lista.map(fila).join('')}</tbody></table></div>` : '<div class="text-sm text-slate-500 py-3">Nadie en este filtro.</div>'}
    </div>
    <p class="text-xs text-slate-400 mt-2">Solo sugiere: la meta la cambias tú en su calculadora. «Cumple la meta» = días que registró a ±10 % de su meta, de los últimos 14. Reglas: estancado ${MT_SEMANAS}+ semanas cumpliendo ${Math.round(MT_CUMPLE * 100)} % → ±${MT_PASO} kcal; baja más del 1 % por semana → +${MT_PASO}.</p>`;
}
window.mtRevisar = (id) => { _comp.vistaEquipo = false; _comp.tab = 'calculadora'; compCargar(id); };
(function () {
  const s = document.createElement('style');
  s.textContent = `
  .mt-tiles{display:grid;grid-template-columns:repeat(6,1fr);gap:10px;margin-bottom:12px}
  .mt-tile{background:#fff;border-radius:16px;padding:12px 14px;box-shadow:0 1px 2px rgba(0,0,0,.04)}.mt-tile b{display:block;font-size:24px;font-weight:800}.mt-tile span{font-size:12.5px;color:#6E6E73}
  .mt-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}.mt-chips b{opacity:.65;margin-left:3px}
  .mt-card{padding:0;overflow:hidden}.mt-scroll{overflow-x:auto}
  .mt-t{width:100%;border-collapse:collapse;font-size:13px}.mt-t th{text-align:left;font-size:11.5px;color:#6E6E73;font-weight:700;padding:10px 12px;background:#FBFAF7;border-bottom:1px solid #EEE9E0;white-space:nowrap}
  .mt-t td{padding:10px 12px;border-bottom:1px solid #F1EDE5;vertical-align:top}.mt-t tr:last-child td{border-bottom:0}
  .mt-n{font-weight:800;color:#1F1F1F;background:none;border:0;padding:0;cursor:pointer;text-align:left;font-family:inherit;font-size:13.5px}.mt-n:hover{text-decoration:underline}
  .mt-m{display:block;color:#8A8A90;font-size:11.5px;margin-top:2px}
  .mt-p{display:inline-block;border-radius:99px;padding:3px 10px;font-weight:800;font-size:12px;white-space:nowrap}.mt-why{font-size:12px;color:#444;margin-top:4px;line-height:1.35;max-width:320px}
  .mt-b{text-align:right;white-space:nowrap}
  @media (max-width:900px){.mt-tiles{grid-template-columns:repeat(2,1fr)}}`;
  document.head.appendChild(s);
})();

window.compVerEquipo = (on) => { _comp.vistaEquipo = on; if (on) compCargarEquipo(); else rerenderView(); };
window.compAbrirCliente = (id) => { _comp.vistaEquipo = false; _comp.tab = 'panorama'; compCargar(id); };
window.compRefrescarEquipo = () => compCargarEquipo(true);

routes.composicion = async () => {
  const clientes = (await db.clientes.list()).filter(c => c.estado !== 'finalizado');
  if (_comp.vistaEquipo) {
    if (!_comp.equipo) { compCargarEquipo(); return; }
    view.innerHTML = `
      <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 class="text-lg font-bold text-slate-900">Metas nutricionales · todo el equipo</h2>
          <p class="text-xs text-slate-500">Quién tiene la meta al día, a quién se le quedó vieja después de cambiar de peso, quién está estancado y si conviene subirla o bajarla. Solo sugiere: la meta la cambias tú.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button class="btn btn-secondary btn-sm" onclick="compRefrescarEquipo()">🔄 Actualizar</button>
          <button class="btn btn-secondary btn-sm" onclick="compVerEquipo(false)">👤 Por cliente</button>
        </div>
      </div>
      ${compEquipoHTML()}`;
    return;
  }

  if (!_comp.clienteId && clientes.length) {
    _comp.clienteId = clientes[0].id;
    compCargar(clientes[0].id);
    cargando('Cargando composición…');
    return;
  }
  if (!clientes.length) { view.innerHTML = '<div class="card">Todavía no hay clientes activos.</div>'; return; }

  const cabecera = (nombre) => `
    <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
      <div>
        <h2 class="text-lg font-bold text-slate-900">🧬 Composición · ${escapeHtml(nombre || 'cliente')}</h2>
        <p class="text-xs text-slate-500">Peso, medidas, metas y actividad, en una sola película. El CRM avisa cuando la meta se queda vieja — cambiarla la cambias tú.</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <select class="text-sm !w-auto min-w-[200px]" onchange="compElegirCliente(this.value)">
          ${clientes.map(c => `<option value="${c.id}" ${c.id === _comp.clienteId ? 'selected' : ''}>${escapeHtml(c.nombre)}</option>`).join('')}
        </select>
        <button class="btn btn-secondary btn-sm" onclick="compVerEquipo(true)" data-comp-ver-equipo title="La meta nutricional de todo el equipo: subir, bajar o mantener">👥 Metas del equipo</button>
        <button class="btn btn-secondary btn-sm" onclick="compRefrescar()">🔄 Actualizar</button>
        <button class="btn btn-primary btn-sm" onclick="nuevaMedicion('${_comp.clienteId}')">📏 Nueva medición</button>
        ${_comp.clienteId ? `<button class="btn btn-secondary btn-sm" onclick="verNutricionCliente('${_comp.clienteId}')">🥗 Nutrición</button>` : ''}
      </div>
    </div>`;

  if (_comp.cargando && !_comp.cliente) {
    view.innerHTML = `${cabecera('')}<div class="card"><div class="sk sk-line" style="width:40%"></div><div class="sk sk-card" style="margin:.9rem 0"></div><div class="sk sk-line" style="width:65%"></div></div>`;
    return;
  }
  if (_comp.error) {
    view.innerHTML = `${cabecera('')}<div class="card border-l-4 border-red-400"><div class="font-bold text-slate-800 mb-1">No pude cargar</div><p class="text-sm text-slate-600">${escapeHtml(_comp.error)}</p></div>`;
    return;
  }
  const c = _comp.cliente;
  if (!c) { view.innerHTML = `${cabecera('')}<div class="card">Sin datos.</div>`; return; }

  const meds = _comp.meds || [];
  const metas = _comp.metas;
  const avisoRaw = compEvaluarMeta(c, meds, metas);
  const silenciado = avisoRaw && avisoRaw.nivel === 'revisar' && compSilenciado(c.id, avisoRaw.medicion);
  const aviso = silenciado ? { ...avisoRaw, nivel: 'ok', titulo: 'Aviso silenciado por ti', detalle: `Marcaste como revisada la medición del ${fmt.fechaCorta(avisoRaw.medicion.fecha)}. Si entra una medición nueva, el aviso vuelve solo.` } : avisoRaw;

  const tabs = COMP_TABS.map(([k, l]) => {
    const alerta = k === 'panorama' && aviso && aviso.nivel === 'revisar';
    return `<button class="px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap ${_comp.tab === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}" onclick="compTab('${k}')">${l}${alerta ? ' <span class="tag tag-yellow ml-1">1</span>' : ''}</button>`;
  }).join('');

  // ── Panorama: el aviso arriba y las tres películas resumidas debajo ──
  const conPeso = meds.filter(m => m.peso != null);
  const ultima = conPeso[conPeso.length - 1] || null;
  const primera = conPeso[0] || null;
  const dTotal = primera && ultima && primera !== ultima ? +(ultima.peso - primera.peso).toFixed(1) : null;
  const comp = ultima ? calcComposicionCorporal({
    peso: ultima.peso, grasa_pct: ultima.grasa_pct, edad: helpers.edadDe(c.fecha_nacimiento),
    sexo: c.sexo, altura_cm: c.estatura_cm,
  }) : null;
  const nMetas = Array.isArray(metas) ? metas.length : 0;

  const panorama = `
    ${compAvisoHTML(aviso, c.id)}
    <div class="grid grid-cols-2 md:grid-cols-4 gap-2 my-4">
      <div class="bg-white rounded-xl border border-slate-200 p-3">
        <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Peso actual</div>
        <div class="text-xl font-bold text-slate-900 mt-0.5">${ultima ? `${ultima.peso} kg` : '—'}</div>
        <div class="text-[11px] text-slate-500 mt-0.5">${ultima ? fmt.fechaCorta(ultima.fecha) : 'sin mediciones'}${dTotal != null ? ` · ${dTotal > 0 ? '+' : ''}${dTotal} kg desde el inicio` : ''}</div>
      </div>
      <div class="bg-white rounded-xl border border-slate-200 p-3">
        <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">% de grasa</div>
        <div class="text-xl font-bold text-slate-900 mt-0.5">${ultima?.grasa_pct != null ? `${ultima.grasa_pct}%` : '—'}</div>
        <div class="text-[11px] text-slate-500 mt-0.5">${comp?.masa_magra_kg != null ? `${comp.masa_magra_kg} kg de masa magra` : 'sin dato de grasa'}</div>
      </div>
      <div class="bg-white rounded-xl border border-slate-200 p-3">
        <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Meta vigente</div>
        <div class="text-xl font-bold text-emerald-700 mt-0.5">${c.meta_calorias ? `${c.meta_calorias}` : '—'}<span class="text-xs font-normal text-slate-400"> kcal</span></div>
        <div class="text-[11px] text-slate-500 mt-0.5">${c.meta_calorias ? `P${c.meta_proteina_g} C${c.meta_carbos_g} G${c.meta_grasas_g}` : 'sin meta calculada'}</div>
      </div>
      <div class="bg-white rounded-xl border border-slate-200 p-3">
        <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Historial</div>
        <div class="text-xl font-bold text-slate-900 mt-0.5">${meds.length} <span class="text-xs font-normal text-slate-400">medición(es)</span></div>
        <div class="text-[11px] text-slate-500 mt-0.5">${metas === null ? 'falta la migración de metas' : `${nMetas} meta(s) registradas`}</div>
      </div>
    </div>

    <div class="grid md:grid-cols-2 gap-4">
      <div class="card">
        <div class="flex items-center justify-between">
          <div class="sec-title !mb-0">⚖️ Peso y composición</div>
          <button class="btn btn-ghost text-xs" onclick="compTab('corporal')">ver todo →</button>
        </div>
        <div class="mt-2">${historialCorporalHTML(c, meds, { compacto: true })}</div>
      </div>
      <div class="card">
        <div class="flex items-center justify-between">
          <div class="sec-title !mb-0">🎯 Metas nutricionales</div>
          <button class="btn btn-ghost text-xs" onclick="compTab('metas')">ver todo →</button>
        </div>
        <div class="mt-2">${historialMetasHTML(c, metas, { max: 4, compacto: true })}</div>
      </div>
    </div>`;

  view.innerHTML = `${cabecera(c.nombre)}
    <div class="bg-slate-100 rounded-xl p-1 flex gap-1 mb-4 overflow-x-auto">${tabs}</div>
    ${_comp.tab === 'panorama' ? panorama
      : _comp.tab === 'corporal' ? `
        <div class="card">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <div class="sec-title !mb-0">⚖️ Historial de peso, % de grasa y medidas</div>
              <div class="text-[11px] text-slate-400">Cada registro con su delta contra el anterior y contra el primero. Magra, SMM y grasa en kg son estimaciones.</div>
            </div>
            <button class="btn btn-primary btn-sm" onclick="nuevaMedicion('${c.id}')">📏 Nueva medición</button>
          </div>
          ${historialCorporalHTML(c, meds, { editable: true })}
        </div>`
      : _comp.tab === 'metas' ? `
        <div class="card">
          <div class="sec-title">🎯 Historial de metas nutricionales</div>
          <div class="text-[11px] text-slate-400 mb-2 -mt-1">Qué meta rigió, desde cuándo, con qué peso y objetivo se calculó, y si llegó a su app.</div>
          ${historialMetasHTML(c, metas, { max: 30 })}
        </div>`
      : _comp.tab === 'actividad' ? compActividadHTML(c, metas, _comp.segs)
      : _comp.tab === 'fotos' ? compFotosHTML()
      : compCalculadoraHTML(c, meds, aviso)}`;

  if (_comp.tab === 'calculadora') setTimeout(compCalcVivo, 0);
};

// =====================================================
// REGISTRO EN EL CRM
// =====================================================
// Mismo truco que Nutrición y Entrenamiento: se clona un botón existente, así
// este archivo no obliga a tocar el HTML del shell más allá de cargarlo.
(function addComposicionNav() {
  try {
    const anchor = document.querySelector('.nav-item');
    if (!anchor || document.querySelector('.nav-item[data-view="composicion"]')) return;
    const btn = anchor.cloneNode(true);
    btn.dataset.view = 'composicion';
    btn.classList.remove('active');
    btn.textContent = '🧬 Composición';
    // Justo después de Nutrición: las dos caras del mismo cliente, juntas.
    const nutricion = document.querySelector('.nav-item[data-view="nutricion"]');
    const negocio = document.querySelector('.nav-item[data-view="negocio"]');
    anchor.parentNode.insertBefore(btn, (nutricion && nutricion.nextSibling) || negocio || null);
    btn.addEventListener('click', () => navigate('composicion'));
  } catch (e) { /* si el shell cambia, no rompe nada */ }
})();

// Atajo desde cualquier lado (ficha del cliente, sección de nutrición).
window.verComposicionCliente = (clienteId) => {
  _comp.tab = 'panorama';
  closeModal();
  navigate('composicion');
  compCargar(clienteId);
};
