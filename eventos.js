// =====================================================
// EVENTOS DEL CALENDARIO · lo que NO es una rutina
// =====================================================
// "Los lunes y miércoles hace natación." "El 15 toca medición de peso."
// "Esa semana está de viaje." Media planificación de un cliente son cosas
// así, y ninguna es una rutina.
//
// Meterlas como rutinas falsas parecía el atajo, pero ensucia el historial:
// una rutina que nadie ejecuta cuenta como rutina NO hecha, y la adherencia
// del cliente sale mal por una natación que sí hizo. Por eso tienen su propia
// tabla (`eventos`, ver entrenamientoecm/carga/migracion-eventos.sql).
//
// Dos formas de caer en el calendario:
//   · fecha        → una sola vez, ese día
//   · dias_semana  → se repite esos días mientras dure la fase
//
// La expansión a días concretos está DUPLICADA a propósito: aquí en JS y en
// SQL (`evento_fechas`). El CRM pinta el calendario sin ir al servidor por
// cada evento, y la app del cliente lee la función. Las dos tienen que dar
// los mismos días — hay una prueba que las compara.
//
// Va DESPUÉS de entrenamiento.js: usa su catálogo de días (ENT_DIAS) y sus
// helpers de app.js (sb, toast, escapeHtml, openModal). El calendario lo
// llama al pintar, que siempre es después de que cargue todo.
// =====================================================

const EVT_TIPOS = [
  ['actividad', '🏊 Actividad',  '#0e7490'],   // natación, fútbol, caminata
  // Lo que el cliente REGISTRA: le sale en su calendario con su botón
  // («Registrar peso», «Ya me medí», «Ya envié mis fotos») y te llega un
  // aviso al teléfono y a la Bandeja cuando lo marca.
  ['medidas',   '📏 Medición corporal',   '#7c3aed'],
  ['peso',      '⚖️ Peso',                '#6d28d9'],
  ['fotos',     '📸 Registro fotográfico', '#9333ea'],
  ['medicion',  '⚖️ Medición (general)',  '#7c3aed'],   // el tipo de antes; se sigue leyendo
  ['cita',      '📅 Cita',       '#b45309'],   // consulta, control médico
  ['nota',      '📌 Nota',       '#475569'],   // recordatorio sin acción
  ['descanso',  '😴 Descanso',   '#65a30d'],   // día libre a propósito
];

// El MISMO catálogo de actividades con que el cliente registra en su app
// (tabla actividades_catalogo). Así lo que le pones tú y lo que él marca se
// llaman igual, y la app sabe qué actividad es cuando le da «Ya lo hice».
// Sin la tabla, una lista mínima de respaldo.
const EVT_CATALOGO_MINIMO = [
  { slug: 'cinta', nombre: 'Caminadora', categoria: 'cardio', icono: '🏃' },
  { slug: 'eliptica', nombre: 'Elíptica', categoria: 'cardio', icono: '🌀' },
  { slug: 'escaladora', nombre: 'Escaladora', categoria: 'cardio', icono: '🪜' },
  { slug: 'bici_estatica', nombre: 'Bicicleta estática', categoria: 'cardio', icono: '🚲' },
  { slug: 'caminata', nombre: 'Caminata', categoria: 'cardio', icono: '🚶' },
  { slug: 'running', nombre: 'Running en calle', categoria: 'cardio', icono: '👟' },
  { slug: 'natacion', nombre: 'Natación', categoria: 'deporte', icono: '🏊' },
  { slug: 'tenis', nombre: 'Tenis', categoria: 'deporte', icono: '🎾' },
  { slug: 'yoga', nombre: 'Yoga', categoria: 'movilidad', icono: '🧘' },
  { slug: 'otro', nombre: 'Otra actividad', categoria: 'otro', icono: '✨' },
];
// Variantes de un toque: el título que más se usa para cada una. El título
// empieza con el nombre del catálogo, así la app la reconoce.
const EVT_VARIANTES = {
  cinta: ['Caminadora después de entrenar', 'Caminadora con inclinación'],
  caminata: ['Caminata corta', 'Caminata larga'],
  running: ['Running en calle suave', 'Running en calle a ritmo'],
  escaladora: ['Escaladora después de entrenar'],
  eliptica: ['Elíptica después de entrenar'],
  bici_estatica: ['Bicicleta estática después de entrenar'],
};
const EVT_CATEGORIAS = [['cardio', 'Cardio'], ['deporte', 'Deportes'], ['movilidad', 'Movilidad y recuperación'], ['otro', 'Otro']];
let _evtCatalogo = null;
async function evtCatalogo() {
  if (_evtCatalogo) return _evtCatalogo;
  try {
    const { data, error } = await sb.from('actividades_catalogo').select('slug,nombre,categoria,icono,remate,orden').eq('activo', true).order('orden');
    _evtCatalogo = !error && data && data.length ? data : EVT_CATALOGO_MINIMO;
  } catch (e) { _evtCatalogo = EVT_CATALOGO_MINIMO; }
  return _evtCatalogo;
}

const evtLabel = (t) => (EVT_TIPOS.find(x => x[0] === t) || EVT_TIPOS[0])[1];
const evtColor = (e) => e.color || (EVT_TIPOS.find(x => x[0] === e.tipo) || EVT_TIPOS[0])[2];

// Las utilidades de fecha (evtISO, evtDia, evtSumarDias, evtCodigoDe) viven
// en entrenamiento.js, no aquí: el calendario mensual las necesita aunque
// este archivo no se haya subido, y tenerlas de este lado hacía que un solo
// archivo que faltara se llevara por delante toda la sección.

// Días quitados a mano de un evento que se repite (`fechas_excluidas`,
// carga/migracion-eventos-excluir.sql). Sin la columna, ninguno.
const evtQuitados = (ev) => new Set((ev?.fechas_excluidas || []).map(f => String(f).slice(0, 10)));

// En qué días concretos cae un evento. Espejo de `evento_fechas` en SQL.
function evtFechasDe(ev, fase) {
  if (ev.fecha) return [String(ev.fecha).slice(0, 10)];
  const dias = ev.dias_semana || [];
  if (!dias.length || !fase?.fecha_inicio || !fase?.semanas) return [];

  // Los días que le quitaste (o moviste) a la serie no cuentan.
  const quitados = evtQuitados(ev), corte = faseDias(fase);
  const fechas = [];
  for (let semana = 1; semana <= fase.semanas; semana++) {
    if (ev.semanas && ev.semanas.length && !ev.semanas.includes(semana)) continue;
    for (const codigo of dias) {
      const off = EVT_CODIGO_DIA.indexOf(codigo);
      // El último pedazo de un ciclo que no completa la semana.
      if (off < 0 || (semana - 1) * 7 + off >= corte) continue;
      const f = evtSumarDias(fase.fecha_inicio, (semana - 1) * 7 + off);
      if (!quitados.has(f)) fechas.push(f);
    }
  }
  return fechas.sort();
}

// { 'YYYY-MM-DD': [evento, …] } para todos los eventos de un cliente.
function evtPorFecha(eventos, fasesPorId) {
  const mapa = {};
  (eventos || []).forEach(ev => {
    evtFechasDe(ev, fasesPorId[ev.fase_id]).forEach(f => { (mapa[f] ||= []).push(ev); });
  });
  // UN REGISTRO POR DÍA (igual que en la app del cliente): si el mismo día
  // caen las fotos del fin de ciclo («auto») y las tuyas, o peso y medición,
  // queda uno. Gana el del fin de ciclo; entre peso y medición, la medición.
  const grupo = (t) => (t === 'fotos' ? 'fotos' : (t === 'medidas' || t === 'medicion' || t === 'peso') ? 'comp' : null);
  const rango = (ev) => (ev.auto ? 2 : 0) + (ev.tipo !== 'peso' ? 1 : 0);
  Object.keys(mapa).forEach(f => {
    const gana = {};
    mapa[f].forEach(ev => { const g = grupo(ev.tipo); if (g && (!gana[g] || rango(ev) > rango(gana[g]))) gana[g] = ev; });
    if (Object.keys(gana).length) mapa[f] = mapa[f].filter(ev => { const g = grupo(ev.tipo); return !g || gana[g] === ev; });
  });
  return mapa;
}

// =====================================================
// CAPA DE DATOS
// =====================================================
const evtDb = {
  // Si la migración de eventos no está corrida, esto devuelve null en vez de
  // romper el calendario: quien llama pinta las rutinas igual y avisa aparte.
  async lista(clienteId) {
    const { data, error } = await sb.from('eventos').select('*')
      .eq('cliente_id', clienteId).order('created_at');
    if (error) return null;
    return data || [];
  },
  async registros(clienteId, desde = null) {
    let q = sb.from('evento_registros').select('*').eq('cliente_id', clienteId);
    if (desde) q = q.gte('fecha', desde);
    const { data, error } = await q;
    if (error) return [];
    return data || [];
  },
  async crear(row) {
    const { data, error } = await sb.from('eventos').insert(row).select().single();
    if (error) { toast(error.message); return null; }
    return data;
  },
  async actualizar(id, row) {
    const { error } = await sb.from('eventos').update(row).eq('id', id);
    if (error) { toast(error.message); return false; }
    return true;
  },
  async borrar(id) {
    const { error } = await sb.from('eventos').delete().eq('id', id);
    if (error) { toast(error.message); return false; }
    return true;
  },
  async crearVarios(rows) {
    if (!rows.length) return [];
    const { data, error } = await sb.from('eventos').insert(rows).select();
    if (error) { toast(error.message); return null; }
    return data || [];
  },
  // Que un evento que se repite deje de caer en esos días. La fila (y lo que
  // el cliente ya marcó) se queda; solo se apunta qué días no van.
  async quitarDias(ev, fechas) {
    const lista = [...new Set([...evtQuitados(ev), ...fechas])].sort();
    const { error } = await sb.from('eventos').update({ fechas_excluidas: lista }).eq('id', ev.id);
    if (error) {
      toast(/fechas_excluidas/.test(error.message || '')
        ? 'Para quitar un solo día de algo que se repite falta correr carga/migracion-eventos-excluir.sql en Supabase'
        : error.message);
      return false;
    }
    ev.fechas_excluidas = lista;
    return true;
  },
};

// ¿Ya lo marcó el cliente ese día? Lo que marcó es su historial: no se borra.
const evtHecho = (ev, fecha) => !!(typeof _ent !== 'undefined' && _ent.eventosHechos && _ent.eventosHechos.has(`${ev.id}:${fecha}`));
const evtMarcados = (ev) => (typeof _ent !== 'undefined' && _ent.eventosHechos)
  ? [..._ent.eventosHechos].filter(k => k.startsWith(ev.id + ':')).map(k => k.slice(ev.id.length + 1)) : [];
const evtRepite = (ev) => !ev.fecha && (ev.dias_semana || []).length > 0;

// El cardio que se corrió con su rutina se ve en otro día: al quitarlo o
// moverlo, lo que se toca es su día del plan.
const evtDiaDelPlan = (ev, fecha) => (typeof _ent !== 'undefined' && _ent.cardioMovido && _ent.cardioMovido[`${ev.id}:${fecha}`]) || fecha;

// Quitar UN día de un evento: si es de un solo día se borra la fila; si se
// repite, ese día deja de caer. Devuelve 'ok' | 'hecho' | 'error'.
async function evtQuitarUnDia(ev, fecha) {
  if (evtHecho(ev, fecha)) return 'hecho';
  fecha = evtDiaDelPlan(ev, fecha);
  if (!evtRepite(ev)) return (await evtDb.borrar(ev.id)) ? 'ok' : 'error';
  return (await evtDb.quitarDias(ev, [fecha])) ? 'ok' : 'error';
}

// Copia de un evento para otro día (lo que se mueve de una serie).
const evtCopiaDia = (ev, fecha, fase) => ({
  cliente_id: ev.cliente_id, fase_id: ev.fase_id || fase?.id || null, tipo: ev.tipo, titulo: ev.titulo,
  detalle: ev.detalle ?? null, hora: ev.hora ?? null, duracion_min: ev.duracion_min ?? null, color: ev.color ?? null,
  visible_cliente: ev.visible_cliente ?? null, fecha, dias_semana: [], semanas: null,
  ...(typeof coCopia === 'function' ? coCopia(ev) : {}),
});

// Mover UN día: el de un solo día cambia de fecha; el de una serie sale de
// ese día y queda como evento suelto en el nuevo.
async function evtMoverUnDia(ev, desde, hasta, fase) {
  if (desde === hasta) return 'igual';
  if (evtHecho(ev, desde)) return 'hecho';
  desde = evtDiaDelPlan(ev, desde);
  // created_at al día: lo eliges tú ahora, así que ya no sigue un cambio de
  // rutina anterior (evtCardioConRutina).
  if (!evtRepite(ev)) return (await evtDb.actualizar(ev.id, { fecha: hasta, created_at: new Date().toISOString() })) ? 'ok' : 'error';
  if (!(await evtDb.quitarDias(ev, [desde]))) return 'error';
  return (await evtDb.crear(evtCopiaDia(ev, hasta, fase))) ? 'ok' : 'error';
}

// =====================================================
// EDITOR
// =====================================================
// El modal no puede guardar su contexto en el DOM: al repintar el panel de
// "se repite / un solo día" se perdería a media edición.
const _evt = { ctx: null, modo: 'repite' };

// `ctx` trae { clienteId, fase, alGuardar }. La fase importa: sin ella un
// evento no puede repetirse (no hay rango donde repetir), y el formulario lo
// dice en vez de dejar guardar algo que nunca se pintaría.
window.evtEditar = (ev, ctx) => {
  const e = ev || {};
  const esNuevo = !e.id;
  const fase = ctx.fase;
  const repite = !e.fecha && (e.dias_semana || []).length > 0;
  // Si se abre desde un día concreto, arranca en «un solo día» con esa fecha.
  const modo = esNuevo ? (fase && !e.fecha ? 'repite' : 'fecha') : (repite ? 'repite' : 'fecha');

  openModal(modalShell(esNuevo ? 'Nuevo evento' : 'Editar evento', `
    <div class="grid md:grid-cols-2 gap-3 mb-3">
      <div><label>Qué es</label>
        <select id="ev-tipo" onchange="evtMostrarCatalogo()">
          ${EVT_TIPOS.map(([id, lab]) => `<option value="${id}" ${(e.tipo || 'actividad') === id ? 'selected' : ''}>${lab}</option>`).join('')}
        </select></div>
      <div><label>Título *</label>
        <input id="ev-titulo" value="${escapeHtml(e.titulo || '')}" placeholder="Natación"></div>
    </div>
    <div id="ev-catalogo" class="mb-3 ${(e.tipo || 'actividad') === 'actividad' ? '' : 'hidden'}"></div>
    ${typeof coHtml === 'function' ? coHtml(e) : ''}

    <div class="sec-title">Cuándo</div>
    <div class="flex gap-2 mb-3">
      <button type="button" class="chip ${modo === 'repite' ? 'active' : ''}" data-evmodo="repite"
              onclick="evtModo('repite')" ${fase ? '' : 'disabled title="Para repetir hace falta una fase: es la que pone la fecha de inicio y cuántas semanas dura"'}>
        🔁 Se repite</button>
      <button type="button" class="chip ${modo === 'fecha' ? 'active' : ''}" data-evmodo="fecha"
              onclick="evtModo('fecha')">📅 Un solo día</button>
    </div>

    <div id="ev-panel-repite" class="${modo === 'repite' ? '' : 'hidden'}">
      <label>Qué días</label>
      <div class="flex flex-wrap gap-1 mt-1 mb-3">
        ${ENT_DIAS.map(([id, lab]) => `
          <label class="tag-pill cursor-pointer" style="${(e.dias_semana || []).includes(id) ? 'background:#d1fae5;color:#065f46' : ''}">
            <input type="checkbox" class="ev-dia" value="${id}" ${(e.dias_semana || []).includes(id) ? 'checked' : ''}
                   onchange="this.parentNode.style.cssText = this.checked ? 'background:#d1fae5;color:#065f46' : ''"
                   style="margin-right:3px;vertical-align:middle">${lab}
          </label>`).join('')}
      </div>
      ${fase ? `
        <label>En qué semanas de “${escapeHtml(fase.nombre)}”</label>
        <div class="flex flex-wrap gap-1 mt-1">
          ${Array.from({ length: fase.semanas || 0 }, (_, i) => i + 1).map(n => `
            <label class="tag-pill cursor-pointer" style="${(e.semanas || []).includes(n) ? 'background:#dbeafe;color:#1e40af' : ''}">
              <input type="checkbox" class="ev-semana" value="${n}" ${(e.semanas || []).includes(n) ? 'checked' : ''}
                     onchange="this.parentNode.style.cssText = this.checked ? 'background:#dbeafe;color:#1e40af' : ''"
                     style="margin-right:3px;vertical-align:middle">${n}
            </label>`).join('')}
        </div>
        <p class="text-xs text-slate-400 mt-1">Sin marcar ninguna = todas las semanas.</p>` : ''}
    </div>

    <div id="ev-panel-fecha" class="${modo === 'fecha' ? '' : 'hidden'}">
      <label>Día</label>
      <input id="ev-fecha" type="date" value="${e.fecha ? String(e.fecha).slice(0, 10) : ''}">
    </div>

    <div class="grid grid-cols-2 gap-3 mt-3 mb-3">
      <div><label>Hora (opcional)</label>
        <input id="ev-hora" type="time" value="${e.hora ? String(e.hora).slice(0, 5) : ''}"></div>
      <div><label>Duración (min)</label>
        <input id="ev-duracion" type="number" min="0" value="${e.duracion_min ?? ''}"></div>
    </div>

    <div class="mb-3"><label>Detalle (lo lee el cliente)</label>
      <textarea id="ev-detalle" rows="2" placeholder="45 min de estilo libre, suave">${escapeHtml(e.detalle || '')}</textarea></div>

    <div><label>¿Lo ve el cliente?</label>
      <select id="ev-visible">
        <option value="" ${e.visible_cliente == null ? 'selected' : ''}>Como la fase (recomendado)</option>
        <option value="si" ${e.visible_cliente === true ? 'selected' : ''}>Sí, siempre</option>
        <option value="no" ${e.visible_cliente === false ? 'selected' : ''}>No, solo yo</option>
      </select>
      <p class="text-xs text-slate-400 mt-1">
        ${fase
          ? 'Con “como la fase”, aparece en su app el día que envíes la fase — ni antes.'
          : 'Este evento no está en ninguna fase, así que “como la fase” lo deja oculto. Ponlo en “Sí” para que lo vea.'}
      </p></div>
  `, `
    ${e.id ? `<button class="btn btn-danger btn-sm" onclick="evtBorrar('${e.id}')">Borrar</button>` : ''}
    <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary" onclick="evtGuardar(${e.id ? `'${e.id}'` : 'null'})">Guardar</button>
  `));

  _evt.ctx = ctx;
  _evt.modo = modo;
  evtPintarCatalogo();
};

// El catálogo del cliente, para elegir con un toque (cardio y deportes).
async function evtPintarCatalogo() {
  const caja = $('#ev-catalogo');
  if (!caja) return;
  const cat = await evtCatalogo();
  if (!$('#ev-catalogo')) return;
  const titulo = ($('#ev-titulo')?.value || '').trim();
  const elegido = evtSlugDe(titulo, cat);
  const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  caja.innerHTML = `
    <label>Elige del catálogo (es el mismo que usa tu cliente)</label>
    ${EVT_CATEGORIAS.map(([c, lab]) => {
      const de = cat.filter(a => (a.categoria || 'otro') === c);
      if (!de.length) return '';
      return `
        <div class="text-[11px] font-semibold text-slate-500 mt-2 mb-1">${lab}</div>
        <div class="flex flex-wrap gap-1.5">
          ${de.map(a => `<button type="button" class="chip ${elegido === a.slug ? 'active' : ''}" data-ev-act="${escapeHtml(a.slug)}"
                    onclick="evtElegirActividad('${escapeHtml(a.slug)}')">${a.icono || ''} ${escapeHtml(a.nombre)}</button>`).join('')}
        </div>`;
    }).join('')}
    ${elegido && EVT_VARIANTES[elegido] ? `
      <div class="text-[11px] font-semibold text-slate-500 mt-2 mb-1">Como título</div>
      <div class="flex flex-wrap gap-1.5">
        ${EVT_VARIANTES[elegido].map(v => `<button type="button" class="chip ${norm(v) === norm(titulo) ? 'active' : ''}" data-ev-variante
                  onclick="evtVariante(this.textContent)">${escapeHtml(v)}</button>`).join('')}
      </div>` : ''}`;
}

// Qué actividad del catálogo es un título: el nombre del catálogo contenido
// en el título («Caminadora con inclinación» → caminadora). La app usa la
// misma regla (entrenoDatos.js, slugDeEvento).
function evtSlugDe(titulo, cat) {
  const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const t = norm(titulo);
  if (!t) return null;
  const hit = (cat || []).filter(a => a.slug !== 'otro' && t.includes(norm(a.nombre)))
    .sort((a, b) => b.nombre.length - a.nombre.length)[0];
  return hit ? hit.slug : null;
}

window.evtMostrarCatalogo = () => {
  const es = ($('#ev-tipo')?.value || 'actividad') === 'actividad';
  $('#ev-catalogo')?.classList.toggle('hidden', !es);
  $('#ev-cardio-opciones')?.classList.toggle('hidden', !es);
};

window.evtElegirActividad = async (slug) => {
  const a = (await evtCatalogo()).find(x => x.slug === slug);
  const inp = $('#ev-titulo');
  if (a && inp) inp.value = a.slug === 'otro' ? '' : a.nombre;
  evtPintarCatalogo();
  if (a && a.slug === 'otro') inp?.focus();
};

window.evtVariante = (texto) => {
  const inp = $('#ev-titulo');
  if (inp) inp.value = String(texto).trim();
  evtPintarCatalogo();
};

window.evtModo = (m) => {
  _evt.modo = m;
  $$('[data-evmodo]').forEach(b => b.classList.toggle('active', b.dataset.evmodo === m));
  $('#ev-panel-repite')?.classList.toggle('hidden', m !== 'repite');
  $('#ev-panel-fecha')?.classList.toggle('hidden', m !== 'fecha');
};

window.evtGuardar = async (id) => {
  const ctx = _evt.ctx || {};
  const titulo = $('#ev-titulo')?.value.trim();
  if (!titulo) return toast('Ponle un título');

  const marcados = (clase) => $$(`.${clase}:checked`).map(i => i.value);
  const repite = _evt.modo === 'repite';
  const dias = repite ? marcados('ev-dia') : [];
  const fecha = repite ? null : ($('#ev-fecha')?.value || null);

  // La base tiene el mismo CHECK, pero un error de Postgres aquí sería
  // «violates check constraint eventos_cuando_ck», que no le dice nada a
  // nadie. Mejor atajarlo con la frase que explica qué falta.
  if (repite && !dias.length) return toast('Marca al menos un día de la semana');
  if (repite && !ctx.fase) return toast('Para repetir hace falta una fase');
  if (!repite && !fecha) return toast('Elige el día');

  const vis = $('#ev-visible')?.value;
  const row = {
    cliente_id: ctx.clienteId,
    fase_id: repite ? ctx.fase.id : (ctx.fase?.id || null),
    tipo: $('#ev-tipo')?.value || 'actividad',
    titulo,
    detalle: $('#ev-detalle')?.value.trim() || null,
    hora: $('#ev-hora')?.value || null,
    duracion_min: $('#ev-duracion')?.value ? Number($('#ev-duracion').value) : null,
    fecha,
    dias_semana: dias,
    semanas: repite && marcados('ev-semana').length ? marcados('ev-semana').map(Number) : null,
    visible_cliente: vis === 'si' ? true : vis === 'no' ? false : null,
  };

  // Cardio a elegir (cardio-opciones.js): la lista, los tiempos y la intensidad.
  if (typeof coLeer === 'function') Object.assign(row, await coLeer(row));
  const ok = id ? await evtDb.actualizar(id, row) : !!(await evtDb.crear(row));
  if (!ok) return;
  closeModal();
  toast(id ? 'Evento actualizado' : 'Evento creado');
  ctx.alGuardar?.();
};

window.evtBorrar = async (id) => {
  const ctx = _evt.ctx || {};
  const ev = (typeof _ent !== 'undefined' && _ent.eventosCache || []).find(x => x.id === id) || { id };
  const marcados = evtMarcados(ev);
  if (marcados.length && evtRepite(ev)) {
    // Borrar la fila se llevaría lo que ya marcó. Se quitan los días que
    // faltan y lo hecho se queda en su historial.
    if (!confirm(`Ya marcó ${marcados.length} día(s) de «${ev.titulo}». Se quitan los días que faltan (desde hoy) y lo que hizo se conserva. ¿Seguir?`)) return;
    const fases = Object.fromEntries((_ent.fases || []).map(f => [f.id, f]));
    const hoy = fmt.hoy();
    const quedan = evtFechasDe(ev, fases[ev.fase_id] || ctx.fase).filter(f => f >= hoy && !marcados.includes(f));
    if (!(await evtDb.quitarDias(ev, quedan))) return;
  } else if (marcados.length) {
    return toast('Ese día ya lo marcó como hecho: queda en su historial');
  } else {
    if (!confirm(evtRepite(ev) ? `¿Borrar «${ev.titulo}» de TODOS sus días?` : '¿Borrar este evento del calendario?')) return;
    if (!(await evtDb.borrar(id))) return;
  }
  closeModal();
  toast('Evento borrado');
  ctx.alGuardar?.();
};

window.evtNuevo = (ctx, prefill = {}) => evtEditar(prefill, ctx);

// =====================================================
// EN LOTE · añadir, quitar o mover entre dos fechas
// =====================================================
// «Caminata de lunes a viernes del 13 al 31.» «Quita las caminatas de la
// semana que está de viaje.» «Pasa la fuerza de los lunes a los martes en
// octubre.» Se elige qué (cardio y deportes, o fuerza), entre qué fechas y
// qué días de la semana; antes de hacer nada dice cuántos días toca.
//
// Al añadir cardio, si las fechas son semanas enteras de la fase, se guarda
// como UN evento que se repite (así «Copiar este ciclo» lo lleva al
// siguiente); si no, un evento por día. La fuerza, si el rango es el ciclo
// entero, cambia el plan semanal; si no, fecha por fecha (entreno-dias.js).
// Lo que el cliente ya marcó o entrenó no se toca.
const _lote = { accion: 'agregar', que: 'act' };

const evtRango = (desde, hasta, dias) => {
  const out = [];
  if (!desde || !hasta || desde > hasta) return out;
  for (let f = desde; f <= hasta && out.length < 400; f = evtSumarDias(f, 1)) {
    if (dias.includes(evtCodigoDe(f))) out.push(f);
  }
  return out;
};

window.evtLote = (ctx, accion = 'agregar', que = 'act') => {
  const fase = ctx.fase;
  const fin = fase?.fecha_inicio && fase?.semanas ? evtSumarDias(fase.fecha_inicio, faseDias(fase) - 1) : '';
  const hoy = fmt.hoy();
  const desde = fase?.fecha_inicio && fase.fecha_inicio > hoy ? fase.fecha_inicio : hoy;
  // Lo que ya tiene puesto, para elegir qué quitar o mover.
  const titulos = [...new Set((ctx.eventos || []).filter(e => e.tipo === 'actividad').map(e => e.titulo))].sort();
  const otros = [...new Set((ctx.eventos || []).filter(e => e.tipo !== 'actividad').map(e => e.titulo))].sort();
  const rutinas = (typeof _ent !== 'undefined' && _ent.rutinasCache) || [];
  const hayFuerza = typeof fzLotePlan === 'function';
  _lote.ctx = ctx;
  _lote.accion = accion;
  _lote.que = hayFuerza ? que : 'act';
  const diaSel = (id, def) => `<select id="${id}" onchange="evtLoteVista()">${ENT_DIAS.map(([d, lab]) => `<option value="${d}" ${d === def ? 'selected' : ''}>${lab}</option>`).join('')}</select>`;
  openModal(modalShell('Calendario en lote', `
    ${hayFuerza ? `
    <div class="flex gap-2 mb-2" data-lote-que-chips>
      <button type="button" class="chip ${_lote.que === 'act' ? 'active' : ''}" data-lote-que="act" onclick="evtLoteQue('act')">🏃 Cardio y deportes</button>
      <button type="button" class="chip ${_lote.que === 'fuerza' ? 'active' : ''}" data-lote-que="fuerza" onclick="evtLoteQue('fuerza')">🏋️ Fuerza</button>
    </div>` : ''}
    <div class="flex gap-2 mb-3" data-lote-accion>
      <button type="button" class="chip ${accion === 'agregar' ? 'active' : ''}" data-lote="agregar" onclick="evtLoteAccion('agregar')">＋ Añadir</button>
      <button type="button" class="chip ${accion === 'quitar' ? 'active' : ''}" data-lote="quitar" onclick="evtLoteAccion('quitar')">✕ Quitar</button>
      ${hayFuerza ? `<button type="button" class="chip ${accion === 'mover' ? 'active' : ''}" data-lote="mover" onclick="evtLoteAccion('mover')">⇄ Mover</button>` : ''}
    </div>

    <div id="lote-agregar" class="${accion === 'agregar' && _lote.que === 'act' ? '' : 'hidden'}">
      <input type="hidden" id="ev-tipo" value="actividad">
      <div class="mb-2"><label>Qué actividad *</label>
        <input id="ev-titulo" placeholder="Caminata" oninput="evtLoteVista()"></div>
      <div id="ev-catalogo" class="mb-3"></div>
      <div class="grid grid-cols-2 gap-3 mb-3">
        <div><label>Duración (min)</label><input id="lote-duracion" type="number" min="0"></div>
        <div><label>Hora (opcional)</label><input id="lote-hora" type="time"></div>
      </div>
      <div class="mb-3"><label>Detalle (lo lee el cliente)</label>
        <textarea id="lote-detalle" rows="2" placeholder="Ritmo suave, 30 min"></textarea></div>
    </div>

    <div id="lote-quitar" class="${accion !== 'agregar' && _lote.que === 'act' ? '' : 'hidden'} mb-3">
      <label id="lote-que-label">${accion === 'mover' ? 'Qué mover' : 'Qué quitar'}</label>
      <select id="lote-que" onchange="evtLoteVista()">
        <option value="*act">Todo el cardio y los deportes</option>
        ${titulos.map(t => `<option value="t:${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('')}
        ${otros.length ? `<optgroup label="Otros eventos">${otros.map(t => `<option value="t:${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('')}</optgroup>` : ''}
      </select>
    </div>

    <div id="lote-fuerza" class="${_lote.que === 'fuerza' ? '' : 'hidden'} mb-3">
      <label>Qué rutina</label>
      <select id="lote-rutina" onchange="evtLoteVista()">
        <option value="" id="lote-rutina-todas">Cualquier rutina</option>
        ${rutinas.map(r => `<option value="${r.id}">${escapeHtml(r.nombre)}</option>`).join('')}
      </select>
      ${rutinas.length ? '' : '<p class="text-xs text-slate-500 mt-1">Esta fase todavía no tiene rutinas.</p>'}
    </div>

    <div class="grid grid-cols-2 gap-3 mb-2">
      <div><label>Desde</label><input id="lote-desde" type="date" value="${desde}" onchange="evtLoteVista()"></div>
      <div><label>Hasta</label><input id="lote-hasta" type="date" value="${fin || ''}" onchange="evtLoteVista()"></div>
    </div>
    <div id="lote-dias-caja" class="${accion === 'mover' ? 'hidden' : ''}">
      <label>Qué días de la semana</label>
      <div class="flex flex-wrap gap-1 mt-1 mb-3">
        ${ENT_DIAS.map(([id, lab]) => `
          <label class="tag-pill cursor-pointer"><input type="checkbox" class="lote-dia" value="${id}" checked onchange="evtLoteVista()"
                 style="margin-right:3px;vertical-align:middle">${lab}</label>`).join('')}
      </div>
    </div>
    <div id="lote-mover-caja" class="${accion === 'mover' ? '' : 'hidden'} grid grid-cols-2 gap-3 mb-3">
      <div><label>Del</label>${diaSel('lote-de', 'L')}</div>
      <div><label>Al</label>${diaSel('lote-a', 'M')}</div>
    </div>
    <div id="lote-vista" class="text-sm rounded-lg px-3 py-2" style="background:#f1f5f9;color:#334155"></div>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary" id="lote-ok" onclick="evtLoteHacer()">Hacer</button>
  `));
  evtPintarCatalogo();
  // Al tocar una actividad del catálogo se actualiza también el resumen.
  $('#ev-catalogo')?.addEventListener('click', () => setTimeout(evtLoteVista, 0));
  evtLoteMostrar();
};

// Qué se ve según «qué» y «acción».
function evtLoteMostrar() {
  const a = _lote.accion, q = _lote.que;
  $$('[data-lote]').forEach(b => b.classList.toggle('active', b.dataset.lote === a));
  $$('[data-lote-que]').forEach(b => b.classList.toggle('active', b.dataset.loteQue === q));
  $('#lote-agregar')?.classList.toggle('hidden', !(a === 'agregar' && q === 'act'));
  $('#lote-quitar')?.classList.toggle('hidden', !(a !== 'agregar' && q === 'act'));
  $('#lote-fuerza')?.classList.toggle('hidden', q !== 'fuerza');
  $('#lote-dias-caja')?.classList.toggle('hidden', a === 'mover');
  $('#lote-mover-caja')?.classList.toggle('hidden', a !== 'mover');
  const lab = $('#lote-que-label'); if (lab) lab.textContent = a === 'mover' ? 'Qué mover' : 'Qué quitar';
  // Al añadir fuerza hay que decir cuál; al quitar o mover, puede ser cualquiera.
  const todas = $('#lote-rutina-todas');
  if (todas) {
    todas.hidden = a === 'agregar';
    const sel = $('#lote-rutina');
    if (a === 'agregar' && sel && !sel.value && sel.options.length > 1) sel.selectedIndex = 1;
  }
  evtLoteVista();
}

window.evtLoteAccion = (a) => { _lote.accion = a; evtLoteMostrar(); };
window.evtLoteQue = (q) => { _lote.que = q; evtLoteMostrar(); };

// Lo que eligió en la ventana, para la fuerza y para mover.
const evtLoteFiltro = () => ({
  accion: _lote.accion,
  rutinaId: $('#lote-rutina')?.value || '',
  desde: $('#lote-desde')?.value, hasta: $('#lote-hasta')?.value,
  dias: $$('.lote-dia:checked').map(i => i.value),
  de: $('#lote-de')?.value, a: $('#lote-a')?.value,
});
const evtLoteEventos = (ctx) => {
  const que = $('#lote-que')?.value || '*act';
  return (ctx.eventos || []).filter(ev => que === '*act' ? ev.tipo === 'actividad' : ev.titulo === que.slice(2));
};

// Qué va a pasar, antes de hacerlo.
function evtLotePlan() {
  const ctx = _lote.ctx || {};
  const dias = $$('.lote-dia:checked').map(i => i.value);
  const desde = $('#lote-desde')?.value, hasta = $('#lote-hasta')?.value;
  const fechas = evtRango(desde, hasta, dias);
  if (_lote.accion === 'agregar') return { fechas, dias, desde, hasta };
  const fasesPorId = Object.fromEntries((ctx.fases || [ctx.fase]).filter(Boolean).map(f => [f.id, f]));
  const enRango = new Set(fechas);
  const quitar = [], marcados = [];
  evtLoteEventos(ctx).forEach(ev => {
    const suyas = evtFechasDe(ev, fasesPorId[ev.fase_id]).filter(f => enRango.has(f));
    const libres = suyas.filter(f => !evtHecho(ev, f));
    if (suyas.length - libres.length) marcados.push(...suyas.filter(f => evtHecho(ev, f)));
    if (libres.length) quitar.push({ ev, fechas: libres });
  });
  return { fechas, dias, desde, hasta, quitar, marcados, total: quitar.reduce((a, x) => a + x.fechas.length, 0) };
}

window.evtLoteVista = () => {
  const caja = $('#lote-vista');
  if (!caja) return;
  const ctx = _lote.ctx || {};
  if (_lote.que === 'fuerza') { caja.innerHTML = fzLotePlan(evtLoteFiltro()).texto; return; }
  if (_lote.accion === 'mover') { caja.innerHTML = fzLotePlanEventos(evtLoteFiltro(), evtLoteEventos(ctx)).texto; return; }
  const pl = evtLotePlan();
  const corto = (f) => fmt.fechaCorta ? fmt.fechaCorta(f) : f;
  if (_lote.accion === 'agregar') {
    const t = ($('#ev-titulo')?.value || '').trim();
    caja.innerHTML = pl.fechas.length
      ? `Se añade <b>${escapeHtml(t || 'la actividad')}</b> en <b>${pl.fechas.length} día(s)</b>, del ${corto(pl.fechas[0])} al ${corto(pl.fechas.at(-1))}. Lo que ya tenga esos días se queda.`
      : 'Elige fechas y días: no cae ningún día.';
  } else {
    caja.innerHTML = pl.total
      ? `Se quitan <b>${pl.total} día(s)</b> (${pl.quitar.map(x => escapeHtml(x.ev.titulo)).filter((v, i, a) => a.indexOf(v) === i).join(', ')}).`
        + (pl.marcados.length ? ` <span class="text-slate-500">${pl.marcados.length} que ya marcó como hechos se quedan.</span>` : '')
      : 'No hay nada que quitar con esos filtros.' + (pl.marcados.length ? ` (${pl.marcados.length} día(s) ya los marcó: se quedan.)` : '');
  }
};

window.evtLoteHacer = async () => {
  const ctx = _lote.ctx || {};
  const btn = $('#lote-ok'); if (btn) btn.disabled = true;
  try {
    if (_lote.que === 'fuerza') {
      const f = evtLoteFiltro();
      if (!fzLotePlan(f).pasos.length) return toast('Con esos filtros no hay nada que cambiar');
      const n = await fzLoteHacer(f);
      toast(n ? `Fuerza: ${n} cambio(s) hechos` : 'No se pudo hacer el cambio');
    } else if (_lote.accion === 'mover') {
      const f = evtLoteFiltro(), evs = evtLoteEventos(ctx);
      if (!fzLotePlanEventos(f, evs).pasos.length) return toast('Con esos filtros no hay nada que mover');
      const n = await fzLoteHacerEventos(f, evs);
      toast(`${n} día(s) movidos`);
    } else if (_lote.accion === 'agregar') {
      const pl = evtLotePlan();
      const titulo = ($('#ev-titulo')?.value || '').trim();
      if (!titulo) return toast('Elige o escribe la actividad');
      if (!pl.fechas.length) return toast('Con esas fechas y días no cae ningún día');
      const base = {
        cliente_id: ctx.clienteId, tipo: 'actividad', titulo,
        detalle: $('#lote-detalle')?.value.trim() || null, hora: $('#lote-hora')?.value || null,
        duracion_min: $('#lote-duracion')?.value ? Number($('#lote-duracion').value) : null, visible_cliente: null,
      };
      const rows = evtLoteFilas(base, pl, ctx.fase, ctx.fases || []);
      const hechos = await evtDb.crearVarios(rows);
      if (!hechos) return;
      toast(`${titulo}: ${pl.fechas.length} día(s) añadidos`);
    } else {
      const pl = evtLotePlan();
      if (!pl.total) return toast('No hay nada que quitar con esos filtros');
      let n = 0;
      for (const { ev, fechas } of pl.quitar) {
        if (!evtRepite(ev)) { if (await evtDb.borrar(ev.id)) n += 1; continue; }
        if (await evtDb.quitarDias(ev, fechas)) n += fechas.length; else return;
      }
      toast(`${n} día(s) quitados` + (pl.marcados.length ? ` · ${pl.marcados.length} ya marcados se quedan` : ''));
    }
    closeModal();
    ctx.alGuardar?.();
  } finally { if (btn) btn.disabled = false; }
};

// Las filas a crear: UN evento que se repite si las fechas son exactamente
// sus días en semanas de la fase; si no, uno por día.
function evtLoteFilas(base, pl, fase, fases) {
  if (fase?.fecha_inicio && fase?.semanas) {
    const semanaDe = (f) => Math.floor((evtDia(f) - evtDia(fase.fecha_inicio)) / 86400000 / 7) + 1;
    const dentro = pl.fechas.every(f => semanaDe(f) >= 1 && semanaDe(f) <= fase.semanas);
    if (dentro) {
      const semanas = [...new Set(pl.fechas.map(semanaDe))].sort((a, b) => a - b);
      const prueba = { ...base, fase_id: fase.id, fecha: null, dias_semana: pl.dias.slice(),
                       semanas: semanas.length === fase.semanas ? null : semanas };
      const fechas = evtFechasDe(prueba, fase);
      if (fechas.length === pl.fechas.length && fechas.every((f, i) => f === pl.fechas[i])) return [prueba];
    }
  }
  const faseDe = (f) => (fases || []).find(x => x.fecha_inicio && x.semanas && f >= x.fecha_inicio && f <= evtSumarDias(x.fecha_inicio, faseDias(x) - 1));
  return pl.fechas.map(f => ({ ...base, fase_id: (faseDe(f) || fase)?.id || null, fecha: f, dias_semana: [], semanas: null }));
}
