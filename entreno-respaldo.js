// =====================================================
// RUTINAS DE RESPALDO · Plan B (en casa, de viaje)
// =====================================================
// Una rutina del ciclo del cliente marcada «De respaldo» no va en ningún día:
// el cliente la añade cuando no puede hacer la de siempre («+ Añadir cardio,
// deporte u otra rutina» → «Otra rutina»). Hecha, cuenta como el entreno de
// ese día EN LUGAR de la que tocaba, que no se pierde (la puede mover).
//
// Aquí: la marca en «Datos de la rutina», el reemplazo en el calendario y,
// debajo del calendario, cuántas veces la usó y qué días. Si la usa mucho,
// se avisa: es algo para hablar con él.
//
// La marca es `rutinas.respaldo` (migraciones/rutina-respaldo.sql). Sin la
// columna, ninguna rutina lo es y todo sigue como antes.
// Espejo en la app: esRespaldo (api/_entreno.js).

const RP_SQL = 'migraciones/rutina-respaldo.sql';

function entEsRespaldo(r) { return r?.respaldo === true; }
const rpInstalado = (r) => !!r && Object.prototype.hasOwnProperty.call(r, 'respaldo');

// ── En «Datos de la rutina» ────────────────────────────────────────────
function rpEditorHtml(r) {
  if (!r || !r.fase_id) return '';
  if (!rpInstalado(r)) {
    return `<div class="mb-3 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5">
      Para marcar esta rutina como <b>de respaldo</b> (Plan B: el cliente la hace cuando no puede la de siempre) falta correr <code>${RP_SQL}</code>.</div>`;
  }
  return `
    <div class="mb-3 rounded-xl p-3" style="background:#FFF8E6;border:1px solid #F2C94C" data-rp-editor>
      <label class="flex items-start gap-2 cursor-pointer" style="font-weight:600">
        <input type="checkbox" id="rt2-respaldo" ${entEsRespaldo(r) ? 'checked' : ''} style="margin-top:3px"
               onchange="if (this.checked) { const b = document.getElementById('rt2-bloque'); if (b && b.checked) { b.checked = false; b.dispatchEvent(new Event('change')); } }">
        <span>De respaldo
          <span class="block text-xs font-normal text-slate-500">No va en ningún día. Tu cliente la añade cuando no puede hacer la de siempre (en casa, de viaje) y cuenta como su entreno de ese día en lugar de la que tocaba. Debajo del calendario ves cuándo la usó.</span></span>
      </label>
    </div>`;
}

// Lo que se guarda. De respaldo = sin días y sin ser bloque.
function rpLeerEditor(r) {
  const caja = document.getElementById('rt2-respaldo');
  if (!caja || !r) return {};
  if (caja.checked) return { respaldo: true, complementaria: false, dias_semana: [], dia_semana: null };
  if (entEsRespaldo(r)) return { respaldo: false };
  return {};
}

// ── En la lista de rutinas del ciclo (pestaña Rutinas) ─────────────────
// Un botón a la vista para marcarla o desmarcarla, sin abrir «Datos de la
// rutina». Y si el nombre suena a Plan B («plan b», «respaldo», «en casa»,
// «hotel»…) pero no está marcada, se avisa: así no se queda sin salir en la app.
const RP_NOMBRE_B = /plan\s*b\b|respaldo|back\s*-?up|en casa|hotel|viaje/i;
function rpBotonLista(r) {
  if (!rpInstalado(r) || !r.fase_id) return '';
  const on = entEsRespaldo(r);
  return `<button class="btn btn-sm ${on ? '' : 'btn-ghost'}" data-rp-toggle="${r.id}" onclick="rpToggle('${r.id}')"
    style="${on ? 'background:#FFF4D6;color:#7A5A00;border:1px solid #F2C94C' : ''}"
    title="${on ? 'Es de respaldo: el cliente la ve en «Otra rutina» y no va en ningún día. Toca para quitarle la marca.' : 'Marcarla de respaldo (Plan B): no va en ningún día; el cliente la hace cuando no puede la de siempre.'}">${on ? '✓ Plan B' : 'Plan B'}</button>`;
}
function rpAvisoLista(r) {
  if (!rpInstalado(r) || entEsRespaldo(r) || !RP_NOMBRE_B.test(r.nombre || '')) return '';
  return `<div class="text-xs mt-0.5" data-rp-aviso style="color:#8A4A1C">¿Es de respaldo? Toca <b>Plan B</b> para que tu cliente la vea en la app.</div>`;
}
// Sección «Plan B» debajo de las rutinas del ciclo: las de respaldo (puede
// haber varias: en casa, de viaje, rodilla…) y el botón para crear una nueva.
// Siempre se ve, para que nunca quede escondido dónde va el Plan B.
function rpSeccionLista(fase, tarjetasHTML, unaRutina) {
  if (!fase) return '';
  const instalado = unaRutina ? rpInstalado(unaRutina) : true;
  return `
    <div class="mt-5 rounded-2xl p-4" data-planb-seccion style="background:#FFFBF0;border:1px solid #F2E2A8">
      <div class="flex items-center justify-between gap-2 flex-wrap mb-1">
        <div class="font-bold text-slate-900" style="font-size:15px">Plan B · rutinas de respaldo</div>
        ${instalado ? `<button class="btn btn-sm" data-planb-nueva onclick="entNuevaRutina('${fase.id}', '${_ent.clienteId}', true)" style="background:#1F1F1F;color:#fff">+ Rutina Plan B</button>` : ''}
      </div>
      <div class="text-xs text-slate-600 mb-3">No van en ningún día. Tu cliente las ve en su app en «Añadir → Otra rutina» el día que no puede hacer la de siempre (en casa, de viaje, con molestia), y cuentan como su entreno de ese día. Puedes tener varias. Para convertir una rutina de arriba, toca su botón <b>Plan B</b>.</div>
      ${!instalado
        ? `<div class="text-xs rounded-lg px-3 py-2" style="background:#fff;border:1px solid #F2C94C;color:#5A4500">Para usar Plan B falta pegar en Supabase el SQL <code>${RP_SQL}</code>.</div>`
        : (tarjetasHTML || `<div class="text-sm text-slate-500" data-planb-vacio>Todavía no tiene rutinas Plan B en este ciclo.</div>`)}
    </div>`;
}
window.rpToggle = async (id) => {
  const r = (_ent.rutinasCache || []).find(x => x.id === id);
  if (!r) return;
  const on = !entEsRespaldo(r);
  if (on && entDiasDe(r).length && !confirm(`${r.nombre} hoy va los ${entDiasTexto(r)}. Al marcarla de respaldo deja de ir en esos días (queda para cuando el cliente la necesite). ¿Seguir?`)) return;
  const cambios = on ? { respaldo: true, complementaria: false, dias_semana: [], dia_semana: null } : { respaldo: false };
  await entDb.actualizarRutina(r.id, cambios);
  Object.assign(r, cambios);
  toast(on ? `${r.nombre}: de respaldo (Plan B). Tu cliente la ve en «Otra rutina».` : `${r.nombre}: ya no es de respaldo.`);
  entVistaClientes();
};

// ── En el calendario ───────────────────────────────────────────────────
// La de respaldo que hizo ese día (completada), si la hay.
function rpHechaEl(fecha, sesionesPorFecha) {
  if (!sesionesPorFecha) return null;
  const ids = new Set((_ent.rutinasCache || []).filter(entEsRespaldo).map(r => r.id));
  if (!ids.size) return null;
  const s = (sesionesPorFecha[fecha] || []).find(x => x.estado === 'completada' && ids.has(x.rutina_id));
  if (!s) return null;
  const r = (_ent.rutinasCache || []).find(x => x.id === s.rutina_id);
  return r ? { id: r.id, nombre: r.nombre } : null;
}

// Debajo del calendario: sus rutinas de respaldo y cuándo las usó.
function rpPieHtml(rutinas) {
  const lista = (rutinas || []).filter(entEsRespaldo);
  if (!lista.length) return '';
  return `
    <div class="card mt-3" data-cal-respaldo>
      <div class="font-bold text-sm text-slate-800 mb-1">Rutinas de respaldo (Plan B)</div>
      <p class="text-xs text-slate-600 mb-2">No van en ningún día: tu cliente las añade cuando no puede hacer la de siempre, y cuentan como su entreno de ese día.</p>
      <div class="flex flex-col gap-2">
        ${lista.map(r => `
          <div class="rounded-lg px-3 py-2" style="background:#f8fafc;border:1px solid #e2e8f0" data-respaldo-rutina="${r.id}">
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-sm text-slate-800 cursor-pointer" onclick="entAbrirRutinaDesdeCalendario('${r.id}')">${escapeHtml(r.nombre)}</span>
              <span class="tag" style="background:#FFF4D6;color:#7A5A00;font-weight:700">De respaldo</span>
            </div>
            <div class="text-xs text-slate-500 mt-1" data-respaldo-usos="${r.id}">Buscando cuándo la usó…</div>
          </div>`).join('')}
      </div>
      <div data-respaldo-aviso></div>
    </div>`;
}

const rpFechaCorta = (f) => {
  const d = new Date(`${f}T12:00:00`);
  return `${['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getDay()]} ${d.getDate()} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getMonth()]}`;
};

// Cuántas veces la usó en este ciclo, qué días y en lugar de qué. Y si en
// las últimas 4 semanas fue la mitad o más de sus entrenos, el aviso.
async function rpCargarUsos(cliente, fase, rutinas) {
  const lista = (rutinas || []).filter(entEsRespaldo);
  if (!lista.length || !cliente?.id || !fase?.id) return;
  const ids = lista.map(r => r.id);
  const hoy = fmt.hoy();
  const desde4 = evtSumarDias(hoy, -27);
  const [{ data: usos }, { data: recientes }] = await Promise.all([
    sb.from('sesiones').select('id, rutina_id, fecha, estado').eq('cliente_id', cliente.id).in('rutina_id', ids).eq('estado', 'completada').order('fecha', { ascending: false }),
    sb.from('sesiones').select('id, rutina_id, fecha, estado').eq('cliente_id', cliente.id).eq('estado', 'completada').gte('fecha', desde4),
  ]).catch(() => [{ data: null }, { data: null }]);
  const caja = document.querySelector('[data-cal-respaldo]');
  if (!caja) return;
  // Qué tocaba ese día, con lo movido (lo mismo que pinta el calendario).
  let rutinaDe = null;
  try { rutinaDe = typeof fzPreparar === 'function' ? await fzPreparar(fase, (_ent.rutinasCache || []).filter(r => r.fase_id === fase.id)) : null; } catch (e) { rutinaDe = null; }
  const { porDia } = entRepartirRutinas(fase, _ent.rutinasCache || []);
  const tocaba = (f) => { const r = rutinaDe ? rutinaDe(f) : porDia[evtCodigoDe(f)]?.r; return r && !entEsRespaldo(r) ? r.nombre : null; };
  lista.forEach(r => {
    const el = caja.querySelector(`[data-respaldo-usos="${r.id}"]`);
    if (!el) return;
    const suyas = (usos || []).filter(x => x.rutina_id === r.id);
    if (!Array.isArray(usos)) { el.textContent = 'No pude leer cuándo la usó.'; return; }
    if (!suyas.length) { el.textContent = 'Todavía no la ha usado.'; return; }
    el.innerHTML = `<b class="text-slate-700">La usó ${suyas.length} ${suyas.length === 1 ? 'vez' : 'veces'}</b>: `
      + suyas.slice(0, 8).map(x => { const f = String(x.fecha).slice(0, 10); const t = tocaba(f); return `${rpFechaCorta(f)}${t ? ` <span class="text-slate-400">(en lugar de ${escapeHtml(t)})</span>` : ''}`; }).join(' · ')
      + (suyas.length > 8 ? ' · …' : '');
  });
  // La señal: mucho Plan B en las últimas 4 semanas.
  const bloques = new Set((_ent.rutinasCache || []).filter(x => x.complementaria === true).map(x => x.id));
  const dias = new Set((recientes || []).filter(x => !bloques.has(x.rutina_id)).map(x => String(x.fecha).slice(0, 10)));
  const conRespaldo = new Set((recientes || []).filter(x => ids.includes(x.rutina_id)).map(x => String(x.fecha).slice(0, 10)));
  const aviso = caja.querySelector('[data-respaldo-aviso]');
  if (aviso && conRespaldo.size >= 3 && conRespaldo.size * 2 >= dias.size) {
    aviso.innerHTML = `<div class="mt-2 text-xs rounded-lg px-3 py-2" style="background:#FDEBDD;color:#8A4A1C" data-respaldo-mucho>
      <b>Lo está usando mucho:</b> ${conRespaldo.size} de sus ${dias.size} días de entreno en las últimas 4 semanas fueron con la de respaldo. Vale la pena hablarlo: quizás el plan necesita ajustarse a su semana real.</div>`;
  }
}
