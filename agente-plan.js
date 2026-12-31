// =====================================================
// EL PLAN DEL AGENTE · un borrador, una confirmación
// =====================================================
// Lo que el agente quiere cambiar se arma en un BORRADOR encima de tus datos:
//   · Lee lo guardado MÁS lo que ya está en el borrador. Por eso una segunda
//     idea se cruza con la primera aunque no la hayas confirmado.
//   · Dos cambios de lo mismo se juntan en uno (mover es mover: nunca
//     «quitar» y luego «agregar»).
//   · Nada llega a la base hasta «Confirmar». Entra todo junto; si algo no
//     entra, se devuelve lo demás y no queda nada a medias.
//   · «Deshacer» deja cada cosa como estaba.
// En la página, lo que cambiaría se ve en GRIS; al confirmar queda en
// AMARILLO, y el amarillo se quita al hacer clic encima.
//
// `rutDb` y `rutEvt` son entDb y evtDb con el borrador puesto encima: los usan
// las herramientas del agente (asistente-rutinas.js). El resto del CRM sigue
// leyendo entDb/evtDb, o sea lo guardado.
// Va DESPUÉS de asistente-rutinas.js.
// =====================================================

const AGP_TABLAS = ['fases', 'rutinas', 'rutina_bloques', 'rutina_ejercicios', 'eventos', 'rutina_movimientos', 'rutina_extras', 'rutina_dias_quitados'];
const agpVacio = () => Object.fromEntries(AGP_TABLAS.map(t => [t, new Map()]));
const _agp = {
  lineas: [], filas: agpVacio(), base: agpVacio(), metas: new Map(),
  turno: Promise.resolve(), toca: null, nid: 0, nk: 0,
  mapa: null, marcas: null, hecho: null, nota: '',
};
const AGP_DIA = { L: 'lunes', M: 'martes', X: 'miércoles', J: 'jueves', V: 'viernes', S: 'sábado', D: 'domingo' };
const agpLista = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);
const agpDias = (ds) => agpLista((ds || []).slice().sort(rutOrdenDias).map(d => AGP_DIA[d] || d));
const agpEsNuevo = (id) => String(id).startsWith('nuevo-');
const agpIgual = (a, b) => (a != null && typeof a === 'object') || (b != null && typeof b === 'object')
  ? JSON.stringify(a ?? []) === JSON.stringify(b ?? []) : String(a ?? '') === String(b ?? '');

// `_rut.propuestas` sigue siendo la lista de lo pendiente (la usan el panel y
// el constructor); vaciarla vacía el borrador entero.
Object.defineProperty(_rut, 'propuestas', {
  get: () => _agp.lineas,
  set: (v) => { if (!v || !v.length) agpReset(); else _agp.lineas = v; },
});
function agpReset() { _agp.lineas = []; _agp.filas = agpVacio(); _agp.metas = new Map(); _agp.mapa = null; agpDecorarPronto(); }

// ── Leer y escribir en el borrador ──────────────────────────────────────
function agpLee(t, reales, entra = () => false) {
  const out = [];
  (reales || []).forEach(r => {
    _agp.base[t].set(r.id, r);
    const x = _agp.filas[t].get(r.id);
    if (!x) out.push(r); else if (x.k !== 'borra') out.push({ ...r, ...x.parche });
  });
  _agp.filas[t].forEach(x => { if (x.k === 'nuevo' && entra(x.fila)) out.push({ ...x.fila }); });
  return out;
}
const agpToca = (t, id) => { if (_agp.toca) _agp.toca.add(`${t}|${id}`); };
function agpNuevo(t, fila, extra = {}) {
  // Lo que cuelga de algo que aún no existe es parte de ese mismo cambio.
  if (fila.fase_id && agpEsNuevo(fila.fase_id) && !_agp.filas.fases.has(fila.fase_id)) throw new Error('Ese ciclo ya no está en los cambios');
  if (fila.rutina_id && agpEsNuevo(fila.rutina_id)) { if (!_agp.filas.rutinas.has(fila.rutina_id)) throw new Error('Esa rutina ya no está en los cambios'); agpToca('rutinas', fila.rutina_id); }
  const id = `nuevo-${_agp.nid}-${++_agp.nk}`;
  const f = { ...fila, id };
  _agp.filas[t].set(id, { k: 'nuevo', fila: f, parche: {}, ...extra });
  agpToca(t, id);
  return { ...f };
}
async function agpBase(t, id) {
  if (!_agp.base[t].has(id)) {
    const { data } = await sb.from(t).select('*').eq('id', id).maybeSingle();
    if (data) _agp.base[t].set(id, data);
  }
  return _agp.base[t].get(id) || {};
}
async function agpCambia(t, id, parche) {
  const x = _agp.filas[t].get(id);
  agpToca(t, id);
  if (x && x.k === 'nuevo') { Object.assign(x.fila, parche); Object.assign(x.parche, parche); return true; }
  const antes = await agpBase(t, id);
  const p = { ...(x && x.parche), ...parche };
  Object.keys(p).forEach(k => { if (k !== 'updated_at' && k !== 'created_at' && agpIgual(p[k], antes[k])) delete p[k]; });
  if (Object.keys(p).some(k => k !== 'updated_at' && k !== 'created_at')) _agp.filas[t].set(id, { k: 'cambio', parche: p, origen: (x && x.origen) });
  else _agp.filas[t].delete(id);   // quedó como estaba
  return true;
}
async function agpBorra(t, id) {
  const x = _agp.filas[t].get(id);
  agpToca(t, id);
  if (x && x.k === 'nuevo') { _agp.filas[t].delete(id); return true; }
  await agpBase(t, id);
  _agp.filas[t].set(id, { k: 'borra', parche: {} });
  return true;
}
async function agpConEjercicio(l) {
  const faltan = l.filter(x => !x.ejercicios || (x.ejercicios.id && x.ejercicios.id !== x.ejercicio_id));
  if (faltan.length) {
    const cat = await entDb.ejercicios();
    faltan.forEach(x => { x.ejercicios = cat.find(e => e.id === x.ejercicio_id) || x.ejercicios || null; });
  }
  return l.sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
}
async function agpClonar(id, faseDestino, nombre, via) {
  const src = _agp.filas.rutinas.get(id)?.fila || { ...(await agpBase('rutinas', id)), ...(_agp.filas.rutinas.get(id)?.parche || {}) };
  if (!src.nombre) return null;
  const fase = faseDestino ? (_agp.filas.fases.get(faseDestino)?.fila || await agpBase('fases', faseDestino)) : null;
  const heredado = _agp.filas.rutinas.get(id)?.parche || {};
  const r = agpNuevo('rutinas', { ...src, nombre: nombre || (via === 'duplicar' ? `${src.nombre} (copia)` : src.nombre), fase_id: via === 'duplicar' ? src.fase_id : (faseDestino || null),
    cliente_id: via === 'duplicar' ? src.cliente_id : (fase ? fase.cliente_id : null) }, agpEsNuevo(id) ? {} : { copia: { de: id, via, nombre: nombre || null } });
  _agp.filas.rutinas.get(r.id).parche = { ...heredado, ...(via === 'duplicar' && nombre ? { nombre } : {}) };
  const ejs = (await rutDb.ejerciciosDeRutinas([id]))[id] || [], bl = {};
  if (agpEsNuevo(id)) [..._agp.filas.rutina_bloques.values()].filter(b => b.fila.rutina_id === id).forEach(b => { bl[b.fila.id] = agpNuevo('rutina_bloques', { ...b.fila, rutina_id: r.id }).id; });
  ejs.forEach(x => agpNuevo('rutina_ejercicios', { ...x, rutina_id: r.id, bloque_id: bl[x.bloque_id] || x.bloque_id || null }, { de: x.id }));
  return r.id;
}

// entDb con el borrador encima.
const rutDb = Object.assign(Object.create(entDb), {
  async fases(cli) { return agpLee('fases', await entDb.fases(cli), f => f.cliente_id === cli); },
  async rutinasDeFase(fid) {
    return agpLee('rutinas', agpEsNuevo(fid) ? [] : await entDb.rutinasDeFase(fid), f => f.fase_id === fid && !f.archivada).sort((a, b) => (a.dia_orden ?? 99) - (b.dia_orden ?? 99));
  },
  async ejerciciosDeRutinas(ids) {
    const reales = (ids || []).filter(x => !agpEsNuevo(x)), por = reales.length ? await entDb.ejerciciosDeRutinas(reales) : {}, out = {};
    for (const id of ids || []) {
      const l = agpLee('rutina_ejercicios', por[id], f => f.rutina_id === id);
      if (l.length) out[id] = await agpConEjercicio(l.map(x => ({ ...x })));
    }
    return out;
  },
  async crearRutina(row) { return agpNuevo('rutinas', row); },
  async actualizarRutina(id, row) { return agpCambia('rutinas', id, row); },
  async borrarRutina(id) { return agpBorra('rutinas', id); },
  async agregarEjercicio(row) { return agpNuevo('rutina_ejercicios', row); },
  async actualizarRE(id, row, meta = {}) { const r = await agpCambia('rutina_ejercicios', id, row); const x = _agp.filas.rutina_ejercicios.get(id); if (x) x.origen = meta.origen || 'agente'; return r; },
  async quitarRE(id) { return agpBorra('rutina_ejercicios', id); },
  async crearBloque(row) { return agpNuevo('rutina_bloques', row); },
  async crearFase(row) { return agpNuevo('fases', row); },
  async actualizarFase(id, row) { return agpCambia('fases', id, row); },
  async copiarRutina(id, fase, nombre) { return agpClonar(id, fase, nombre, 'copiar'); },
  async duplicarRutina(id) { return agpClonar(id, null, null, 'duplicar'); },
});
const rutEvt = Object.assign(Object.create(evtDb), {
  async lista(cli) { const l = await evtDb.lista(cli); return l === null ? null : agpLee('eventos', l, e => e.cliente_id === cli); },
  async crear(row) { return agpNuevo('eventos', row); },
  async actualizar(id, row) { return agpCambia('eventos', id, row); },
  async quitarDias(ev, fechas) { return agpCambia('eventos', ev.id, { fechas_excluidas: [...new Set([...evtQuitados(ev), ...fechas])].sort() }); },
  // Lo que el cliente ya marcó es su historial: si hay marcas, el evento deja
  // de salir de hoy en adelante, pero no se borra.
  async borrar(id) {
    const x = _agp.filas.eventos.get(id);
    if (x && x.k === 'nuevo') return agpBorra('eventos', id);
    const ev = { ...(await agpBase('eventos', id)), ...(x ? x.parche : {}) };
    const marcas = ev.cliente_id ? (await evtDb.registros(ev.cliente_id)).filter(r => r.evento_id === id) : [];
    if (!marcas.length) return agpBorra('eventos', id);
    if (ev.fecha) throw new Error(`«${ev.titulo}» ya lo marcó como hecho: se queda en su registro`);
    const fase = (await rutDb.fases(ev.cliente_id)).find(f => f.id === ev.fase_id), hoy = fmt.hoy();
    return this.quitarDias(ev, evtFechasDe(ev, fase).filter(f => f >= hoy && !marcas.some(m => String(m.fecha).slice(0, 10) === f)));
  },
});
// Los cambios de UN día (mover, quitar o poner una rutina en una fecha).
async function agpCambiosDia(faseId) {
  const c = agpEsNuevo(faseId) ? { movimientos: [], extras: [], quitados: [] } : await fzDb.cambios(faseId), de = (f) => f.fase_id === faseId;
  return { movimientos: agpLee('rutina_movimientos', c.movimientos, de), extras: agpLee('rutina_extras', c.extras, de), quitados: agpLee('rutina_dias_quitados', c.quitados, de) };
}
const agpRutinaDe = (fase, rutinas, c) => entRutinaPorFechaDia(fase, fzPorDia(fase, rutinas), c.movimientos,
  (c.extras || []).map(x => ({ fecha: String(x.fecha).slice(0, 10), rutina: rutinas.find(r => r.id === x.rutina_id), origen: x.origen || 'cliente' })).filter(x => x.rutina), c.quitados);
// La rutina del constructor, con lo que el agente ya le tiene preparado.
async function agpAbierta() {
  const r = rutAbierta();
  if (!r) return null;
  return { ...agpLee('rutinas', [r])[0], ejercicios: await agpConEjercicio(agpLee('rutina_ejercicios', r.ejercicios || [], f => f.rutina_id === r.id).map(x => ({ ...x }))) };
}

// ── Proponer: entra al borrador ─────────────────────────────────────────
// `aplicar` es lo mismo de siempre (llama a rutDb/rutEvt), solo que ahora
// corre contra el borrador. Uno a la vez, en orden.
function rutProponer(descripcion, detalle, aplicar) {
  const r = _agp.turno.then(() => agpProponer(descripcion, detalle, aplicar));
  _agp.turno = r.catch(() => {});
  return r;
}
const agpFoto = () => ({ filas: Object.fromEntries(AGP_TABLAS.map(t => [t, new Map([..._agp.filas[t]].map(([k, x]) => [k, { ...x, parche: { ...x.parche }, ...(x.fila ? { fila: { ...x.fila } } : {}) }]))])), metas: new Map(_agp.metas) });
async function agpCorrer(fn, nid) {
  _agp.nid = nid; _agp.nk = 0; _agp.toca = new Set();
  try { await fn(); return _agp.toca; } finally { _agp.toca = null; }
}
const agpViva = (clave) => { const [t, id] = clave.split('|'); return t === 'metas' ? _agp.metas.has(id) : _agp.filas[t].has(id); };
async function agpProponer(descripcion, detalle, aplicar) {
  if (_rut.propuestas.length >= RUT_MAX_PROPUESTAS) return { error: 'Ya hay demasiados cambios sin confirmar. Pídele que confirme estos antes de seguir.' };
  if (_rut.global && _rut.clienteActual && !String(descripcion).includes(_rut.clienteActual)) descripcion = `${_rut.clienteActual} · ${descripcion}`;
  const id = ++_rut.seq, foto = agpFoto();
  let claves;
  try { claves = await agpCorrer(aplicar, id); }
  catch (e) { Object.assign(_agp, foto); return { error: e?.message || String(e) }; }
  _agp.hecho = null;
  agpJuntar({ id, descripcion, detalle, claves, fns: [[id, aplicar]] });
  _agp.lineas = _agp.lineas.filter(l => !l.claves.size || [...l.claves].some(agpViva));
  await agpCalcular();
  rutPintar(); agpDecorarPronto();
  const cuantos = _agp.lineas.length;
  return {
    estado: 'PROPUESTO — todavía NO está guardado',
    id,
    descripcion,
    en_total: `${cuantos} cambio${cuantos === 1 ? '' : 's'} por confirmar`,
    nota: 'El coach confirma TODO con un solo botón («Confirmar»). No digas que ya quedó hecho. Lo que leas desde ahora ya incluye este cambio.',
  };
}
// Un cambio más de lo mismo no es otra línea: se junta y dice cómo queda.
function agpJuntar(nueva) {
  const mismas = _agp.lineas.filter(l => [...l.claves].some(k => nueva.claves.has(k)));
  if (!mismas.length) { _agp.lineas.push(nueva); return; }
  const l = mismas[0], otras = [...mismas.slice(1), nueva];
  otras.forEach(o => { o.claves.forEach(k => l.claves.add(k)); l.fns.push(...o.fns); });
  _agp.lineas = _agp.lineas.filter(x => x === l || !mismas.includes(x));
  const neto = agpNeto(l);
  if (neto) [l.descripcion, l.detalle] = neto;
  else l.detalle = [l.detalle, ...otras.map(o => `${o.descripcion}${o.detalle ? `: ${o.detalle}` : ''}`)].filter(Boolean).join('\n');
}
// Solo días de rutinas: el resultado, no los pasos.
function agpNeto(l) {
  const ks = [...l.claves].filter(agpViva);
  if (!ks.length || !ks.every(k => /^(rutinas|fases|eventos)\|/.test(k))) return null;
  const partes = [], actividades = [];
  for (const k of ks) {
    const [t, id] = k.split('|'), x = _agp.filas[t].get(id), antes = _agp.base[t].get(id);
    if (x.k !== 'cambio' || Object.keys(x.parche).some(c => !['dias_semana', 'dia_semana', 'updated_at', 'fechas_excluidas', 'fechas_quitadas'].includes(c))) return null;
    if (t !== 'fases' && x.parche.dias_semana) (t === 'rutinas' ? partes : actividades).push(`${antes.nombre || antes.titulo}: ${agpDeA(rutDiasDe(antes), x.parche.dias_semana)}`);
  }
  if (!partes.length && !actividades.length) return null;
  return [partes.length ? partes.join(' · ') : actividades.join(' · '), partes.length && actividades.length ? `Va con: ${actividades.join(' · ')}\nTodo el ciclo` : 'Todo el ciclo'];
}
function agpDeA(antes, despues) {
  const sale = antes.filter(d => !despues.includes(d)), entra = despues.filter(d => !antes.includes(d));
  if (sale.length && entra.length) return `${agpDias(sale)} → ${agpDias(entra)}`;
  if (entra.length) return antes.length ? `se suma ${agpDias(entra)}` : agpDias(entra);
  return despues.length ? `deja ${agpDias(sale)}` : 'queda sin día';
}
window.rutQuitarPropuesta = async (id) => {
  // Se quita esa línea y se vuelven a armar las demás, en orden.
  await _agp.turno;
  const quedan = _agp.lineas.filter(l => l.id !== id), fns = quedan.flatMap(l => l.fns.map(f => [l, f])).sort((a, b) => a[1][0] - b[1][0]);
  _agp.filas = agpVacio(); _agp.metas = new Map();
  const malas = new Set();
  for (const [l, [nid, fn]] of fns) { try { await agpCorrer(fn, nid); } catch (e) { malas.add(l); } }
  _agp.lineas = quedan.filter(l => !malas.has(l) && (!l.claves.size || [...l.claves].some(agpViva)));
  _agp.nota = 'El coach quitó un cambio de la lista antes de confirmar.';
  await agpCalcular();
  rutPintar(); agpDecorarPronto();
};
window.rutDescartar = () => {
  _agp.nota = `El coach CANCELÓ estos cambios (no se guardaron): ${_agp.lineas.map(l => l.descripcion).join('; ')}.`;
  _rut.ciclosPendientes = [];
  agpReset(); rutPintar();
  toast('No cambié nada');
};

// La meta nutricional (agente.js): se guarda, queda en su historial y va a su app.
function agpMeta(c, meta, por) { _agp.metas.set(c.id, { c, meta, por }); agpToca('metas', c.id); }
async function agpEscribirMeta(id, m, por, nota) {
  const { error } = await sb.from('clientes').update({ meta_calorias: m.kcal, meta_proteina_g: m.p, meta_carbos_g: m.c, meta_grasas_g: m.g,
    meta_metodo: 'Agente', meta_argumento: por, meta_calculada_en: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
  if (typeof invalidarCache === 'function') invalidarCache('clientes');
  if (m.kcal && typeof registrarMetaHistorial === 'function') await registrarMetaHistorial(id, { kcal: m.kcal, proteina_g: m.p, carbos_g: m.c, grasas_g: m.g, metodo: 'Agente', argumento: por, origen: 'calculo', nota, fecha: fmt.hoy() }).catch(() => {});
  if (m.kcal && typeof enviarMetaMealtracker === 'function') await enviarMetaMealtracker(id, { kcal: m.kcal, p: m.p, c: m.c, g: m.g }).catch(() => {});
}

// ── Confirmar: todo junto, o nada ───────────────────────────────────────
async function agpGuardar() {
  const F = _agp.filas, ids = {}, atras = [];
  const real = (x) => ids[x] || x;
  const fila = (f) => { const { id, ejercicios, ...r } = f; ['fase_id', 'rutina_id', 'bloque_id'].forEach(k => { if (r[k]) r[k] = real(r[k]); }); return r; };
  const q = async (consulta, que) => { const { data, error } = await consulta; if (error) throw new Error(`${que}: ${error.message}`); return data; };
  const poner = async (t, x, que) => {
    const r = await q(sb.from(t).insert(fila(x.fila)).select().single(), que);
    ids[x.fila.id] = r.id; atras.push(() => q(sb.from(t).delete().eq('id', r.id), que));
  };
  const quitar = async (t, id, que) => {
    const { ejercicios, ...antes } = _agp.base[t].get(id) || {};
    await q(sb.from(t).delete().eq('id', id), que);
    if (antes.id) atras.push(() => q(sb.from(t).insert(antes), que));
  };
  const cambiar = async (t, id, parche, que) => {
    const antes = _agp.base[t].get(id) || {};
    const p = fila(parche);
    if (t === 'rutina_ejercicios') { if ((await entDb.actualizarRE(id, p, { origen: F[t].get(id)?.origen || 'agente' })) === false) throw new Error(`${que}: no se guardó`); }
    else await q(sb.from(t).update(p).eq('id', id), que);
    const vuelta = Object.fromEntries(Object.keys(p).filter(k => k !== 'updated_at').map(k => [k, antes[k] ?? null]));
    atras.push(() => (t === 'rutina_ejercicios' && vuelta.ejercicio_id ? entDb.actualizarRE(id, vuelta, { origen: 'agente', avisado: true }) : q(sb.from(t).update(vuelta).eq('id', id), que)));
  };
  const de = (t, k) => [...F[t]].filter(([, x]) => x.k === k);
  // Lo que no depende uno de otro se guarda a la vez. Si algo falla, se espera
  // a los demás antes de devolver todo: nada queda a medias.
  const juntos = async (l, fn) => { const r = await Promise.allSettled(l.map(fn)), m = r.find(x => x.status === 'rejected'); if (m) throw m.reason; };
  try {
    for (const [, x] of de('fases', 'nuevo')) await poner('fases', x, 'El ciclo');
    // Copias: con la función de la base (trae circuitos y todo) y luego lo que cambió en la copia.
    const deCopia = new Set();
    for (const [tid, x] of de('rutinas', 'nuevo').filter(([, y]) => y.copia)) {
      const nueva = x.copia.via === 'duplicar' ? await entDb.duplicarRutina(x.copia.de) : await entDb.copiarRutina(x.copia.de, x.fila.fase_id ? real(x.fila.fase_id) : null, x.copia.nombre);
      if (!nueva) throw new Error('La copia de la rutina no se creó');
      ids[tid] = nueva; atras.push(() => q(sb.from('rutinas').delete().eq('id', nueva), 'La copia'));
      if (Object.keys(x.parche).length) await q(sb.from('rutinas').update(fila(x.parche)).eq('id', nueva), 'La copia');
      const orden = (l) => (l || []).slice().sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || String(a.ejercicio_id).localeCompare(String(b.ejercicio_id)));
      const por = await entDb.ejerciciosDeRutinas([x.copia.de, nueva]), src = orden(por[x.copia.de]), cop = orden(por[nueva]), usados = new Set();
      const quiere = de('rutina_ejercicios', 'nuevo').filter(([, y]) => y.fila.rutina_id === tid);
      for (const [rid, y] of quiere) {
        const c = y.de ? cop[src.findIndex(s => s.id === y.de)] : null;
        if (!c) continue;                                   // se añadió después de copiar: va con los nuevos
        deCopia.add(rid); usados.add(c.id); ids[rid] = c.id;
        const p = Object.fromEntries(['ejercicio_id', 'orden', ...RUT_CAMPOS_RE].filter(k => k in y.fila && !agpIgual(y.fila[k], c[k])).map(k => [k, y.fila[k]]));
        if (Object.keys(p).length) await q(sb.from('rutina_ejercicios').update(p).eq('id', c.id), 'Un ejercicio de la copia');
      }
      for (const c of cop.filter(z => quiere.length && !usados.has(z.id))) await q(sb.from('rutina_ejercicios').delete().eq('id', c.id), 'Un ejercicio de la copia');
    }
    await juntos(de('rutinas', 'nuevo').filter(([, y]) => !y.copia), ([, x]) => poner('rutinas', x, 'La rutina'));
    await juntos(de('rutina_bloques', 'nuevo'), ([, x]) => poner('rutina_bloques', x, 'El circuito'));
    await juntos(['rutina_ejercicios', 'eventos', 'rutina_extras', 'rutina_dias_quitados', 'rutina_movimientos'].flatMap(t => de(t, 'borra').map(([id]) => [t, id])), ([t, id]) => quitar(t, id, 'No pude quitar'));
    for (const t of ['fases', 'rutinas', 'rutina_ejercicios', 'eventos']) for (const [id, x] of de(t, 'cambio')) await cambiar(t, id, x.parche, 'No pude cambiar');
    await juntos(de('rutina_ejercicios', 'nuevo').filter(([k]) => !deCopia.has(k)), ([, x]) => poner('rutina_ejercicios', x, 'Un ejercicio'));
    await juntos(['eventos', 'rutina_movimientos', 'rutina_dias_quitados', 'rutina_extras'].flatMap(t => de(t, 'nuevo').map(([, x]) => [t, x])), ([t, x]) => poner(t, x, 'No pude guardar'));
    for (const [id, { c, meta, por }] of _agp.metas) {
      const antes = { kcal: c.meta_calorias ?? null, p: c.meta_proteina_g ?? null, c: c.meta_carbos_g ?? null, g: c.meta_grasas_g ?? null };
      await agpEscribirMeta(id, meta, por, 'Cambio pedido al agente');
      atras.push(() => agpEscribirMeta(id, antes, c.meta_argumento || '', 'Se deshizo el cambio del agente'));
    }
  } catch (e) {
    for (const f of atras.reverse()) { try { await f(); } catch (x) { console.warn('devolver', x); } }
    throw e;
  }
  return { ids, atras };
}
window.rutAplicar = async () => {
  await _agp.turno;
  if (!_rut.propuestas.length || _rut.aplicando) return;
  _rut.aplicando = true; rutPintar();
  const fotoPantalla = typeof agmFoto === 'function' ? agmFoto() : null, lineas = _agp.lineas, mapa = _agp.mapa;
  try {
    const { ids, atras } = await agpGuardar();
    _agp.marcas = agpMarcasDe(mapa, ids);
    _agp.hecho = { lineas: lineas.map(l => l.descripcion), atras, cliente: mapa && Object.keys(mapa)[0] };
    _agp.nota = `El coach CONFIRMÓ y ya quedó guardado: ${lineas.map(l => l.descripcion).join('; ')}.`;
    _rut.ciclosPendientes = []; agpReset();
    _rut.aplicando = false;
    toast(`Listo: ${lineas.length} cambio${lineas.length === 1 ? '' : 's'} guardado${lineas.length === 1 ? '' : 's'}`);
  } catch (e) {
    _rut.aplicando = false;
    toast(`No guardé nada: ${e?.message || e}`);
    _agp.nota = `Al confirmar hubo un error y NO se guardó nada: ${e?.message || e}.`;
    if (typeof _ag !== 'undefined' && _ag.chat) _ag.chat.error = `No guardé nada. ${e?.message || e}`;
    rutPintar();
    return;
  }
  await agpRefrescar(fotoPantalla);
};
window.agpDeshacer = async () => {
  const h = _agp.hecho;
  if (!h || _rut.aplicando) return;
  _rut.aplicando = true; rutPintar();
  let mal = 0;
  for (const f of h.atras.slice().reverse()) { try { await f(); } catch (e) { mal++; console.warn('deshacer', e); } }
  _agp.hecho = null; _agp.marcas = null; _rut.aplicando = false;
  _agp.nota = `El coach DESHIZO: ${h.lineas.join('; ')}. Quedó como estaba antes.`;
  toast(mal ? 'Deshice casi todo; revisa el calendario' : 'Deshecho: quedó como estaba');
  await agpRefrescar(null);
};
window.agpListo = () => { _agp.hecho = null; rutPintar(); };
async function agpRefrescar(foto) {
  _ent.ejercicios = null;
  const v = typeof _currentView !== 'undefined' ? _currentView : '';
  try {
    if (v === 'entrenamiento' || !v) { if (rutAbierta()) await entRefrescarRutina({ asistencia: true }); else if ($('#ent-body')) await entVistaClientes(); }
    else if (typeof rerenderView === 'function') { if (v === 'toques' && typeof _tq !== 'undefined') { _tq.datos = null; _tq.leido = 0; } await rerenderView(); }
  } catch (e) { console.warn('refrescar', e); }
  rutPintar();
  if (!foto) return agpDecorarPronto();
  if (typeof agmQuieta === 'function') await agmQuieta();
  agpDecorar();
  const primero = document.querySelector('#view .agp-listo');
  if (primero) { try { primero.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* nada */ } }
  // En esta pantalla no hay un lugar exacto: se marca lo que cambió de texto, o su cliente.
  else if (typeof agmMarcar === 'function') {
    const n = agmMarcar(agmCambios(foto), true);
    if (!n && _agp.hecho) agmMarcar((await agmClientesEn(_agp.hecho.lineas.join(' | '))).map(agmDeCliente), true);
  }
}

// ── Qué días cambian: lo de hoy en adelante, antes y después ────────────
async function agpCalcular() {
  const F = _agp.filas, fases = new Map(), clis = new Set();
  const junta = (cli, fid) => { if (cli) { clis.add(cli); if (fid) (fases.get(cli) || fases.set(cli, new Set()).get(cli)).add(fid); } };
  F.fases.forEach((x, id) => junta((x.fila || _agp.base.fases.get(id) || {}).cliente_id, id));
  ['rutinas', 'eventos', 'rutina_movimientos', 'rutina_extras', 'rutina_dias_quitados'].forEach(t => F[t].forEach((x, id) => { const f = x.fila || _agp.base[t].get(id) || {}; junta(f.cliente_id, f.fase_id); }));
  if (![...clis].length) { _agp.mapa = null; return; }
  const mapa = {}, hoy = fmt.hoy();
  for (const cli of clis) {
    try {
      const [fR, evR] = await Promise.all([entDb.fases(cli), evtDb.lista(cli).then(l => l || [])]);
      const fP = agpLee('fases', fR, f => f.cliente_id === cli), evP = agpLee('eventos', evR, e => e.cliente_id === cli);
      // El cardio de después de entrenar puede venir de rutinas de cualquier ciclo tocado.
      const quien = new Set(fases.get(cli) || []);
      const lado = async (fs, evs, plan) => {
        const planes = [];
        for (const f of fs.filter(x => quien.has(x.id))) {
          const ruts = plan ? await rutDb.rutinasDeFase(f.id) : await entDb.rutinasDeFase(f.id);
          const c = plan ? await agpCambiosDia(f.id) : await fzDb.cambios(f.id);
          planes.push({ fase: f, ruts, rutinaDe: agpRutinaDe(f, ruts, c) });
        }
        const porId = Object.fromEntries(fs.map(f => [f.id, f]));
        const ev = evtCardioConRutina(evtPorFecha(evs, porId), evtSigueEn(planes));
        const dia = (f) => {
          const out = [];
          planes.forEach(p => {
            [p.rutinaDe(f), p.rutinaDe.segunda(f)].filter(Boolean).forEach(r => out.push({ k: 'r', id: r.id, t: r.nombre }));
            if (typeof bqDelDia === 'function') bqDelDia(p.fase, p.ruts, f).forEach(r => out.push({ k: 'r', id: r.id, t: r.nombre }));
          });
          (ev[f] || []).forEach(e => out.push({ k: 'e', id: e.id, t: e.titulo }));
          return out;
        };
        return { dia, planes, ev };
      };
      const R = await lado(fR, evR, false), P = await lado(fP, evP, true);
      const dias = new Set([...Object.keys(R.ev), ...Object.keys(P.ev)].filter(f => f >= hoy));
      [...R.planes, ...P.planes].forEach(({ fase: f }) => { if (f.fecha_inicio && f.semanas) for (let i = 0; i < faseDias(f); i++) { const d = evtSumarDias(String(f.fecha_inicio).slice(0, 10), i); if (d >= hoy) dias.add(d); } });
      const fechas = {}, igual = (a, b) => a.k === b.k && a.t === b.t;
      [...dias].sort().forEach(f => {
        const a = R.dia(f), b = P.dia(f), sale = a.filter(x => !b.some(y => igual(x, y))), entra = b.filter(x => !a.some(y => igual(x, y)));
        if (sale.length || entra.length) fechas[f] = { sale, entra };
      });
      const ks = Object.keys(fechas), res = [...F.rutina_ejercicios.keys()];
      const repite = ks.length > 1 && ks.some(f => f >= evtSumarDias(ks[0], 7));
      let semana = null;
      if (ks.length) {
        let l0 = evtSumarDias(ks[0], -((new Date(`${ks[0]}T12:00:00`).getDay() + 6) % 7));
        // Si es de todas las semanas, se muestra una entera (no la que ya va empezada).
        if (repite && l0 < hoy) l0 = evtSumarDias(l0, 7);
        semana = Array.from({ length: 7 }, (_, i) => { const f = evtSumarDias(l0, i), x = fechas[f]; return { f, pasado: f < hoy, items: f < hoy ? [] : [...P.dia(f).map(y => ({ t: y.t, e: x && x.entra.some(z => igual(z, y)) ? 'entra' : 'igual' })), ...(x ? x.sale.map(y => ({ t: y.t, e: 'sale' })) : [])] }; });
      }
      mapa[cli] = { fechas, semana, repite, res };
    } catch (e) { console.warn('vista previa', e); }
  }
  _agp.mapa = mapa;
}
const agpMarcasDe = (mapa, ids) => {
  const real = (x) => ids[x] || x, F = _agp.filas;
  const out = { dias: {}, res: new Set([...F.rutina_ejercicios].filter(([, x]) => x.k !== 'borra').map(([id]) => real(id))), rutinas: new Set([...F.rutinas].filter(([, x]) => x.k !== 'borra').map(([id]) => real(id))) };
  F.rutina_ejercicios.forEach((x, id) => { const r = (x.fila || _agp.base.rutina_ejercicios.get(id) || {}).rutina_id; if (r) out.rutinas.add(real(r)); });
  Object.entries(mapa || {}).forEach(([cli, m]) => { out.dias[cli] = Object.fromEntries(Object.entries(m.fechas).map(([f, x]) => [f, x.entra.map(y => ({ ...y, id: real(y.id) }))])); });
  return out;
};

// ── En la página: gris lo que cambiaría, amarillo lo que cambió ─────────
let _agpT = null, _agpObs = null;
function agpDecorarPronto() { clearTimeout(_agpT); _agpT = setTimeout(agpDecorar, 90); }
function agpDecorar() {
  const vista = document.getElementById('view');
  if (!vista) return;
  if (_agpObs) _agpObs.disconnect();
  try {
    vista.querySelectorAll('.agp-gris').forEach(x => x.remove());
    vista.querySelectorAll('.agp-sale,.agp-cambia,.agp-listo').forEach(x => x.classList.remove('agp-sale', 'agp-cambia', 'agp-listo'));
    const v = typeof _currentView !== 'undefined' ? _currentView : '';
    const cli = v === 'seguimiento' ? _selectedClienteId : _ent.clienteId;
    const chip = (t) => { const d = document.createElement('div'); d.className = 'agp-gris'; d.textContent = t; d.title = 'Así quedaría. Aún no está guardado.'; return d; };
    const m = _agp.mapa && _agp.mapa[cli], celda = (f) => vista.querySelector(`.ent-celda[data-fecha="${f}"]`), chica = (f) => vista.querySelector(`[data-se-dia="${f}"]`);
    const busca = (c, x) => c && [...c.querySelectorAll(x.k === 'e' ? '[data-evento]' : '[data-rutina],[data-rutina-segunda],[data-bloque-chip]')].find(e => [e.dataset.evento, e.dataset.rutina, e.dataset.rutinaSegunda].includes(String(x.id)) || agmTexto(e).replace(/[✕✓]/g, '').trim() === x.t);
    if (m) Object.entries(m.fechas).forEach(([f, x]) => {
      const c = celda(f), s = chica(f);
      if (c) { x.sale.forEach(y => { const e = busca(c, y); if (e) e.classList.add('agp-sale'); }); const cu = c.querySelector('.ent-celda-cuerpo') || c; x.entra.slice().reverse().forEach(y => cu.prepend(chip(y.t))); }
      if (s) { if (x.sale.length) s.classList.add('agp-sale'); x.entra.forEach(y => s.appendChild(chip(y.t))); }
    });
    // La rutina abierta (o en la lista): ejercicio por ejercicio.
    if (_agp.lineas.length) {
      _agp.filas.rutina_ejercicios.forEach((x, id) => { const e = vista.querySelector(`.ent-fila[data-re="${id}"]`); if (e) e.classList.add(x.k === 'borra' ? 'agp-sale' : 'agp-cambia'); });
      const ab = rutAbierta(), ult = [...vista.querySelectorAll('.ent-fila[data-re]')].pop();
      if (ab && ult) [..._agp.filas.rutina_ejercicios.values()].filter(x => x.k === 'nuevo' && x.fila.rutina_id === ab.id).reverse().forEach(x => {
        const e = (_ent.ejercicios || []).find(z => z.id === x.fila.ejercicio_id); ult.after(chip(`+ ${e ? entNombres(e).grande : 'Ejercicio'} · ${rutPrescripcion(x.fila)}`)); });
      _agp.filas.rutinas.forEach((x, id) => { const e = vista.querySelector(`[data-ent-rutina="${id}"]`); if (e) e.classList.add('agp-cambia'); });
    }
    const M = _agp.marcas;
    if (M) {
      Object.entries((M.dias && M.dias[cli]) || {}).forEach(([f, xs]) => { const c = celda(f), s = chica(f); xs.forEach(x => { const e = busca(c, x); if (e) e.classList.add('agp-listo'); }); if (s && xs.length) s.classList.add('agp-listo'); });
      M.res.forEach(id => { const e = vista.querySelector(`.ent-fila[data-re="${id}"]`); if (e) e.classList.add('agp-listo'); });
      M.rutinas.forEach(id => { const e = vista.querySelector(`[data-ent-rutina="${id}"]`); if (e) e.classList.add('agp-listo'); });
    }
  } catch (e) { console.warn('señalar', e); }
  if (!_agpObs) _agpObs = new MutationObserver(() => { if (_agp.mapa || _agp.marcas || _agp.lineas.length) agpDecorarPronto(); });
  _agpObs.observe(vista, { childList: true, subtree: true });
}
// Un clic encima quita el amarillo de ESE lugar (y el clic hace lo de siempre).
document.addEventListener('click', (ev) => {
  const e = ev.target.closest && ev.target.closest('.agp-listo');
  if (!e || !_agp.marcas) return;
  const M = _agp.marcas, f = e.dataset.seDia || e.closest('[data-fecha]')?.dataset.fecha;
  if (f) Object.values(M.dias).forEach(d => { delete d[f]; });
  if (e.dataset.re) M.res.delete(e.dataset.re);
  if (e.dataset.entRutina) M.rutinas.delete(e.dataset.entRutina);
  (e.closest('.ent-celda') ? e.closest('.ent-celda').querySelectorAll('.agp-listo') : [e]).forEach(x => x.classList.remove('agp-listo'));
  e.classList.remove('agp-listo');
}, true);
// Ver el cambio en su calendario.
window.agpVer = (cli) => {
  _ent.tab = 'clientes'; _ent.clienteId = cli; _ent.rutinaId = null; _ent.subtab = 'calendario';
  if (typeof _currentView !== 'undefined' && _currentView === 'entrenamiento') return entVistaClientes().then(agpDecorarPronto);
  navigate('entrenamiento'); setTimeout(agpDecorarPronto, 1200);
};

// ── La tarjeta: qué entendió, cómo queda y un solo botón ────────────────
function agpSemanaHTML(m) {
  if (!m || !m.semana) return '';
  const L = ['L', 'M', 'X', 'J', 'V', 'S', 'D'], a = m.semana[0].f, b = m.semana[6].f, c = (f) => (fmt.fechaCorta ? fmt.fechaCorta(f) : f);
  return `<div class="agp-sem" lang="es" data-agp-semana><div class="agp-sem-t">${m.repite ? 'Así quedaría cada semana' : `Semana del ${c(a)} al ${c(b)}`}</div><div class="agp-sem-g">${m.semana.map((d, i) => `<div class="${d.pasado ? 'ya' : ''}"><i>${L[i]}</i>${d.items.map(x => `<span class="agp-${x.e}">${escapeHtml(x.t)}</span>`).join('')}</div>`).join('')}</div></div>`;
}
function rutPropuestasHTML() {
  const h = _agp.hecho;
  if (!_agp.lineas.length) {
    return h ? `<div class="agp-card agp-ok" data-agp-hecho><div class="agp-t"><b>Listo, ya quedó.</b> <span>Lo que cambió está en amarillo en la página.</span></div>
      <div class="agp-bts">${h.cliente ? `<button type="button" class="agp-b" data-agp-ver onclick="agpVer('${h.cliente}')">Ver en su calendario</button>` : ''}<button type="button" class="agp-b" data-agp-deshacer onclick="agpDeshacer()" ${_rut.aplicando ? 'disabled' : ''}>${_rut.aplicando ? 'Deshaciendo…' : 'Deshacer'}</button><button type="button" class="agp-b agp-x" onclick="agpListo()">Cerrar</button></div></div>` : '';
  }
  const clis = Object.entries(_agp.mapa || {}).filter(([, m]) => m.semana), n = _agp.lineas.length;
  return `<div class="agp-card" data-agp-plan>
    <div class="agp-t"><b>Esto voy a hacer</b> <span>Nada se guarda hasta que confirmes.</span></div>
    <ol class="agp-l ${n === 1 ? 'uno' : ''}">${_agp.lineas.map(p => `<li class="rut-propuesta"><div><b>${escapeHtml(p.descripcion)}</b>${p.detalle ? `<small>${escapeHtml(p.detalle)}</small>` : ''}</div>${n > 1 ? `<button type="button" onclick="rutQuitarPropuesta(${p.id})" title="Quitar este cambio" aria-label="Quitar este cambio">✕</button>` : ''}</li>`).join('')}</ol>
    ${clis.length === 1 ? agpSemanaHTML(clis[0][1]) : ''}
    <div class="agp-bts"><button type="button" class="agp-b agp-si" data-agp-confirmar onclick="rutAplicar()" ${_rut.aplicando ? 'disabled' : ''}>${_rut.aplicando ? 'Guardando…' : n > 1 ? `Confirmar los ${n}` : 'Confirmar'}</button><button type="button" class="agp-b" data-agp-cancelar onclick="rutDescartar()" ${_rut.aplicando ? 'disabled' : ''}>Cancelar</button>${clis.length ? `<button type="button" class="agp-b agp-x" data-agp-ver onclick="agpVer('${clis[0][0]}')">Verlo en su calendario</button>` : ''}</div></div>`;
}

// ── Herramientas que hacen el cambio de una ─────────────────────────────
const agpEsFecha = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '').trim());
const agpEsFuerza = (r) => !(typeof entEsBloque === 'function' && entEsBloque(r)) && !(typeof entEsRespaldo === 'function' && entEsRespaldo(r));
const agpFecha = (f) => `${AGP_DIA[evtCodigoDe(f)]} ${fmt.fechaCorta ? fmt.fechaCorta(f) : f}`;
// Mover un evento de un día de la semana a otro. Si el cliente ya marcó ese
// día alguna vez, lo marcado se queda y se mueve de esta semana en adelante.
async function agpMoverEventoSemanal(ev, fase, cambio) {
  const dias = ev.dias_semana || [], nuevos = entOrdenDias([...new Set(dias.map(d => cambio[d] || d))]);
  const mueve = dias.filter(d => cambio[d]);
  const marcas = agpEsNuevo(ev.id) ? [] : (await evtDb.registros(ev.cliente_id)).filter(r => r.evento_id === ev.id && mueve.includes(evtCodigoDe(String(r.fecha).slice(0, 10))));
  if (!marcas.length) {
    const fila = { dias_semana: nuevos }, ex = (ev.fechas_excluidas || []).map(f => String(f).slice(0, 10));
    if (ex.length) fila.fechas_excluidas = [...new Set(ex.map(f => { const d = evtCodigoDe(f); return cambio[d] ? evtSumarDias(f, 'LMXJVSD'.indexOf(cambio[d]) - 'LMXJVSD'.indexOf(d)) : f; }))].sort();
    return rutEvt.actualizar(ev.id, fila);
  }
  const hoy = fmt.hoy(), ya = new Set(marcas.map(r => String(r.fecha).slice(0, 10)));
  const futuras = evtFechasDe(ev, fase).filter(f => f >= hoy && mueve.includes(evtCodigoDe(f)) && !ya.has(f));
  const sem = [...new Set(futuras.map(f => Math.floor((evtDia(f) - evtDia(fase.fecha_inicio)) / 604800000) + 1))];
  await rutEvt.quitarDias(ev, futuras);
  if (sem.length) await rutEvt.crear({ ...evtCopiaDia(ev, null, fase), fecha: null, dias_semana: entOrdenDias(mueve.map(d => cambio[d])), semanas: sem });
  return true;
}
const agpEntreno = async (cli, fechas) => {
  const s = await entDb.sesiones(cli, { desde: fechas.slice().sort()[0] });
  return fechas.find(f => (s || []).some(x => String(x.fecha).slice(0, 10) === f && ['completada', 'en_curso'].includes(x.estado))) || null;
};
// Lo que se pide mover: una rutina, un evento, o lo que haya ese día.
async function agpQue(c, f, rutinas, que, desde) {
  const eventos = ((await rutEvt.lista(c.id)) || []).filter(e => !e.fase_id || !f || e.fase_id === f.id);
  if (que) {
    const n = normalizeName(que), r = rutBuscarRutina(rutinas, que), ev = eventos.filter(e => normalizeName(e.titulo).includes(n) || n.includes(normalizeName(e.titulo)));
    if (r && !(ev.length && normalizeName(r.nombre) !== n && ev.some(e => normalizeName(e.titulo) === n))) return { r, eventos };
    const caeDesde = (e) => !desde || (agpEsFecha(desde) ? evtFechasDe(e, f).includes(desde) : (e.dias_semana || []).includes(rutDia(desde)) || (e.fecha && evtCodigoDe(String(e.fecha).slice(0, 10)) === rutDia(desde)));
    const x = ev.find(caeDesde) || ev[0];
    if (x) return { ev: x, eventos };
    return { error: `No encontré "${que}" ni como rutina ni en su calendario.`, rutinas: rutinas.map(z => z.nombre), en_el_calendario: [...new Set(eventos.map(e => e.titulo))] };
  }
  const d = agpEsFecha(desde) ? evtCodigoDe(desde) : rutDia(desde);
  let r = rutinas.find(x => agpEsFuerza(x) && rutDiasDe(x).includes(d));
  if (agpEsFecha(desde) && f) r = agpRutinaDe(f, rutinas, await agpCambiosDia(f.id))(desde) || null;
  if (r) return { r, eventos };
  const evs = eventos.filter(e => (agpEsFecha(desde) ? evtFechasDe(e, f).includes(desde) : (e.dias_semana || []).includes(d)));
  return evs.length === 1 ? { ev: evs[0], eventos } : { error: evs.length ? 'Ese día hay varias cosas: dime cuál.' : 'Ese día no tiene nada para mover.', ese_dia: evs.map(e => e.titulo) };
}
Object.assign(RUT_HERRAMIENTAS, {
  // MOVER de verdad: un cambio, no quitar y poner.
  async mover_en_calendario({ nombre, que, desde, hasta, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!hasta) return { error: '¿A qué día?' };
    const x = await agpQue(c, f, rutinas, que, desde);
    if (x.error) return x;
    const quien = x.r ? x.r.nombre : x.ev.titulo;
    if (agpEsFecha(hasta) || agpEsFecha(desde)) {
      // UNA fecha: las otras semanas siguen igual.
      let de = desde, a = hasta;
      if (!agpEsFecha(a)) { const d = rutDia(a); if (!d) return { error: `No entendí el día "${a}".` }; a = evtSumarDias(de, 'LMXJVSD'.indexOf(d) - 'LMXJVSD'.indexOf(evtCodigoDe(de))); }
      const rd = f && f.fecha_inicio ? agpRutinaDe(f, rutinas, await agpCambiosDia(f.id)) : null;
      if (!agpEsFecha(de)) {
        const lunes = evtSumarDias(a, -'LMXJVSD'.indexOf(evtCodigoDe(a))), sem = Array.from({ length: 7 }, (_, i) => evtSumarDias(lunes, i)), d = de ? rutDia(de) : null;
        de = sem.find(z => (!d || evtCodigoDe(z) === d) && (x.r ? rd && rd(z) && rd(z).id === x.r.id : evtFechasDe(x.ev, f).includes(z)));
        if (!de) return { error: `Esa semana no encontré ${quien}. Dime de qué fecha la muevo.` };
      }
      if (de === a) return { error: 'Es el mismo día.' };
      if (x.ev) {
        if ((await evtDb.registros(c.id)).some(r => r.evento_id === x.ev.id && String(r.fecha).slice(0, 10) === de)) return { error: `Ya lo marcó como hecho el ${agpFecha(de)}: se queda en su registro.` };
        return rutProponer(`Mover ${quien}: ${agpFecha(de)} → ${agpFecha(a)}`, 'Solo ese día', async () => {
          if (x.ev.fecha) return rutEvt.actualizar(x.ev.id, { fecha: a });
          await rutEvt.quitarDias(x.ev, [de]); await rutEvt.crear(evtCopiaDia(x.ev, a, f));
        });
      }
      if (!rd || !fzEnFase(f, a) || !fzEnFase(f, de)) return { error: 'Esa fecha está fuera del ciclo.' };
      const hecho = await agpEntreno(c.id, [de, a]);
      if (hecho) return { error: `El ${agpFecha(hecho)} ya entrenó: eso queda en su registro y no se mueve.` };
      if (!rd(de) || rd(de).id !== x.r.id) return { error: `El ${agpFecha(de)} no le toca ${quien}, le toca ${rd(de) ? rd(de).nombre : 'descanso'}.` };
      const ahi = rd(a), nueva = { cliente_id: c.id, fase_id: f.id, origen: 'coach' };
      if (rd.extra(de) && ahi) return { error: `El ${agpFecha(a)} ya tiene ${ahi.nombre}.` };
      return rutProponer(`Mover ${quien}: ${agpFecha(de)} → ${agpFecha(a)}`, `Solo esa semana${ahi && !rd.extra(a) ? ` · ${ahi.nombre} pasa al ${agpFecha(de)}` : ''}`, async () => {
        const cam = await agpCambiosDia(f.id), ex = (z) => cam.extras.filter(e => String(e.fecha).slice(0, 10) === z);
        if (rd.extra(de)) { for (const e of ex(de)) await agpBorra('rutina_extras', e.id); agpNuevo('rutina_extras', { ...nueva, rutina_id: x.r.id, fecha: a }); return; }
        if (ahi && rd.extra(a)) for (const e of ex(a)) await agpBorra('rutina_extras', e.id);
        agpNuevo('rutina_movimientos', { ...nueva, rutina_id: x.r.id, desde: de, hasta: a, created_at: new Date().toISOString() });
      });
    }
    // Todas las semanas del ciclo.
    const b = rutDia(hasta), dias = x.r ? rutDiasDe(x.r) : (x.ev.dias_semana || []);
    if (!b) return { error: `No entendí el día "${hasta}".` };
    if (!x.r && x.ev.fecha) return { error: `${quien} es de un solo día (${x.ev.fecha}): dame la fecha nueva en AAAA-MM-DD.` };
    const a = desde ? rutDia(desde) : (dias.length === 1 ? dias[0] : null);
    if (!a && dias.length > 1) return { error: `${quien} está ${agpDias(dias)}: ¿cuál de esos días muevo?` };
    if (a && !dias.includes(a)) return { error: `${quien} no está el ${AGP_DIA[a]}. Está ${agpDias(dias) || 'sin día fijo'}.` };
    if (a === b) return { error: 'Es el mismo día.' };
    if (x.ev) return rutProponer(`Mover ${quien}: ${AGP_DIA[a]} → ${AGP_DIA[b]}`, `Todas las semanas de «${f.nombre}»`, () => agpMoverEventoSemanal(x.ev, f, { [a]: b }));
    const fuerza = agpEsFuerza(x.r), otra = fuerza ? rutinas.find(z => z.id !== x.r.id && agpEsFuerza(z) && rutDiasDe(z).includes(b)) : null;
    // El cardio de después de entrenar va con su rutina.
    const cambio = a ? { [a]: b, ...(otra ? { [b]: a } : {}) } : {};
    const cardio = a && fuerza ? x.eventos.filter(e => !e.fecha && evtDespuesDeEntrenar(e) && (e.dias_semana || []).some(d => cambio[d])) : [];
    return rutProponer(a ? `Mover ${quien}: ${AGP_DIA[a]} → ${AGP_DIA[b]}` : `Poner ${quien} el ${AGP_DIA[b]}`,
      [`Todas las semanas de «${f.nombre}»`, otra ? (a ? `${otra.nombre} pasa al ${AGP_DIA[a]}` : `${otra.nombre} deja ese día`) : '', cardio.length ? `Va con su ${agpLista([...new Set(cardio.map(e => e.titulo.toLowerCase()))])}` : ''].filter(Boolean).join(' · '),
      async () => {
        const pasa = (ds, q2, p) => entOrdenDias([...new Set([...ds.filter(d => d !== q2), ...(p ? [p] : [])])]);
        await rutDb.actualizarRutina(x.r.id, { dias_semana: pasa(dias, a, b), dia_semana: null });
        if (otra) await rutDb.actualizarRutina(otra.id, { dias_semana: pasa(rutDiasDe(otra), b, a), dia_semana: null });
        for (const e of cardio) await agpMoverEventoSemanal(e, f, cambio);
        if (fuerza) await agpDiasFase(f);
      });
  },
  // «Agrega este calendario»: la semana entera de una vez.
  async organizar_semana({ nombre, dias = [], fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene ciclos. Créalo primero con crear_ciclo.` };
    if (!Array.isArray(dias) || !dias.length) return { error: 'Dame los días: [{dia, rutina, actividades}].' };
    const plan = {}, act = [], malas = [];
    for (const x of dias) {
      const d = rutDia(x.dia);
      if (!d) return { error: `No entendí el día "${x.dia}".` };
      if (x.rutina !== undefined) {
        if (!x.rutina || /^(descanso|libre|off|nada)/.test(normalizeName(x.rutina))) plan[d] = null;
        else { const r = rutBuscarRutina(rutinas, x.rutina); if (r) plan[d] = r; else malas.push(x.rutina); }
      }
      (x.actividades || []).forEach(t => act.push([d, String(t).trim()]));
    }
    if (malas.length) return { error: `En «${f.nombre}» no hay: ${agpLista([...new Set(malas)])}. Si son rutinas nuevas, créalas primero con crear_rutina; si no son de gimnasio, van en actividades.`, rutinas_que_si_hay: rutinas.map(r => r.nombre) };
    const nuevos = rutinas.filter(agpEsFuerza).map(r => [r, entOrdenDias([...rutDiasDe(r).filter(d => !(d in plan)), ...Object.keys(plan).filter(d => plan[d] && plan[d].id === r.id)])]).filter(([r, ds]) => !agpIgual(ds, entOrdenDias([...rutDiasDe(r)])));
    const evs = ((await rutEvt.lista(c.id)) || []).filter(e => e.fase_id === f.id && !e.fecha), porTitulo = {};
    act.forEach(([d, t]) => { const n = normalizeName(t); if (t && !evs.some(e => normalizeName(e.titulo) === n && (e.dias_semana || []).includes(d))) (porTitulo[t] ||= []).push(d); });
    if (!nuevos.length && !Object.keys(porTitulo).length) return { sin_cambios: 'La semana ya está así.' };
    const sinDia = nuevos.filter(([, ds]) => !ds.length).map(([r]) => r.nombre);
    // El cardio de después de entrenar se va con su rutina.
    const cambio = {}, solos = [];
    nuevos.forEach(([r, ds]) => { const sale = entOrdenDias(rutDiasDe(r).filter(d => !ds.includes(d))), entra = ds.filter(d => !rutDiasDe(r).includes(d)); sale.forEach((d, i) => { if (entra[i]) cambio[d] = entra[i]; }); });
    const cardio = evs.filter(e => evtDespuesDeEntrenar(e) && (e.dias_semana || []).some(d => cambio[d]));
    const conFuerza = new Set([...nuevos.flatMap(([, ds]) => ds), ...rutinas.filter(r => agpEsFuerza(r) && !nuevos.some(([x]) => x.id === r.id)).flatMap(rutDiasDe)]);
    evs.filter(evtDespuesDeEntrenar).forEach(e => (e.dias_semana || []).forEach(d => { if (!conFuerza.has(cambio[d] || d)) solos.push(`${e.titulo} (${AGP_DIA[cambio[d] || d]})`); }));
    return rutProponer(`Organizar la semana de ${c.nombre}`,
      [...nuevos.map(([r, ds]) => `${r.nombre}: ${agpDeA(rutDiasDe(r), ds)}`), ...cardio.map(e => `${e.titulo}: ${agpDeA(e.dias_semana, entOrdenDias([...new Set(e.dias_semana.map(d => cambio[d] || d))]))}`), ...Object.entries(porTitulo).map(([t, ds]) => `${t}: ${agpDias(ds)}`), `Todas las semanas de «${f.nombre}»`].join('\n'),
      async () => {
        for (const [r, ds] of nuevos) await rutDb.actualizarRutina(r.id, { dias_semana: ds, dia_semana: null });
        for (const e of cardio) await agpMoverEventoSemanal(e, f, cambio);
        for (const [t, ds] of Object.entries(porTitulo)) await rutEvt.crear({ cliente_id: c.id, fase_id: f.id, tipo: 'actividad', titulo: t, detalle: null, hora: null, fecha: null, dias_semana: entOrdenDias(ds), semanas: null, visible_cliente: null });
        await agpDiasFase(f);
      }).then(r => ({ ...r, ...(sinDia.length || solos.length ? { aviso: [sinDia.length ? `Quedan sin día: ${agpLista(sinDia)}.` : '', solos.length ? `Queda cardio de después de entrenar en días sin rutina: ${agpLista(solos)}.` : '', 'Díselo en una línea.'].filter(Boolean).join(' ') } : {}) }));
  },
  // Una rutina en UNA fecha: ponerla o quitarla, sin tocar las otras semanas.
  async rutina_en_una_fecha({ nombre, accion, rutina, fecha, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!agpEsFecha(fecha)) return { error: 'La fecha va como AAAA-MM-DD.' };
    if (!f || !fzEnFase(f, fecha)) return { error: 'Esa fecha está fuera del ciclo.' };
    if (await agpEntreno(c.id, [fecha])) return { error: `El ${agpFecha(fecha)} ya entrenó: eso queda en su registro.` };
    const rd = agpRutinaDe(f, rutinas, await agpCambiosDia(f.id)), ahi = rd(fecha), nueva = { cliente_id: c.id, fase_id: f.id, origen: 'coach', fecha };
    const limpiar = async () => { const cam = await agpCambiosDia(f.id); for (const e of cam.extras.filter(z => String(z.fecha).slice(0, 10) === fecha)) await agpBorra('rutina_extras', e.id); };
    const quitarPlan = async () => { const { origen, ...q } = nueva; const cam = await agpCambiosDia(f.id); for (const e of cam.quitados.filter(z => String(z.fecha).slice(0, 10) === fecha)) await agpBorra('rutina_dias_quitados', e.id); agpNuevo('rutina_dias_quitados', { ...q, rutina_id: ahi.id, created_at: new Date().toISOString() }); };
    if (accion === 'quitar') {
      // Un bloque complementario (una movilidad, un recovery): se quita él, no la fuerza de ese día.
      const bq = rutina && typeof bqDelDia === 'function' ? rutBuscarRutina(bqDelDia(f, rutinas, fecha), rutina) : null;
      if (bq) return rutProponer(`Quitar ${bq.nombre} del ${agpFecha(fecha)}`, 'Solo ese día', async () => { agpCambia('rutinas', bq.id, { fechas_quitadas: [...new Set([...bqQuitadas(bq), fecha])].sort() }); });
      if (!ahi) return { error: `El ${agpFecha(fecha)} no tiene rutina.` };
      return rutProponer(`Quitar ${ahi.nombre} del ${agpFecha(fecha)}`, 'Solo ese día', async () => { if (rd.extra(fecha)) await limpiar(); else await quitarPlan(); });
    }
    const r = rutBuscarRutina(rutinas, rutina);
    if (!r) return { error: `No encontré la rutina "${rutina}".`, rutinas_de_esta_fase: rutinas.map(z => z.nombre) };
    if (ahi && ahi.id === r.id) return { sin_cambios: `El ${agpFecha(fecha)} ya tiene ${r.nombre}.` };
    return rutProponer(`Poner ${r.nombre} el ${agpFecha(fecha)}`, `Solo ese día${ahi ? ` · en lugar de ${ahi.nombre}` : ''}`, async () => { await limpiar(); if (ahi && !rd.extra(fecha)) await quitarPlan(); agpNuevo('rutina_extras', { ...nueva, rutina_id: r.id }); });
  },
  async editar_evento({ nombre, titulo, nuevo_titulo, hora, detalle, semanas, dias, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    const x = await agpQue(c, f, [], titulo, null);
    if (x.error || !x.ev) return x.error ? x : { error: `No encontré "${titulo}" en su calendario.` };
    const ev = x.ev, row = {}, txt = [];
    if (nuevo_titulo) { row.titulo = String(nuevo_titulo); txt.push(`se llama «${row.titulo}»`); }
    if (hora !== undefined) { row.hora = hora || null; txt.push(hora ? `a las ${hora}` : 'sin hora'); }
    if (detalle !== undefined) { row.detalle = detalle || null; txt.push(detalle ? `dice «${detalle}»` : 'sin detalle'); }
    if (semanas !== undefined) { const n = String(semanas || '').split(/[,\s]+/).map(Number).filter(z => z > 0); row.semanas = n.length ? n : null; txt.push(n.length ? `solo semanas ${agpLista(n.map(String))}` : 'todas las semanas'); }
    if (dias) { const d = rutDias(dias); if (!d.ok) return { error: d.error }; row.dias_semana = d.dias; row.fecha = null; txt.push(agpDeA(ev.dias_semana || [], d.dias)); }
    if (!txt.length) return { error: 'No me dijiste qué cambiar.' };
    return rutProponer(`Cambiar ${ev.titulo} en su calendario`, txt.join(' · '), () => rutEvt.actualizar(ev.id, row));
  },
});
// Los días del ciclo son los que tienen fuerza (si no, una rutina sin día se
// acomodaría sola en el que quedó libre).
async function agpDiasFase(f) {
  if (!Array.isArray(f.dias_semana)) return;
  const usados = entOrdenDias([...new Set((await rutDb.rutinasDeFase(f.id)).filter(agpEsFuerza).flatMap(rutDiasDe))]);
  if (usados.length) await rutDb.actualizarFase(f.id, { dias_semana: usados });
}
Object.assign(RUT_ETIQUETAS, { mover_en_calendario: 'Preparando el movimiento', organizar_semana: 'Organizando la semana', rutina_en_una_fecha: 'Preparando ese día', editar_evento: 'Preparando el cambio' });

(function () {
  const s = document.createElement('style');
  s.textContent = `
  .agp-gris{border:1.5px dashed #9A9DA3;background:#ECEBE7;color:#55565B;border-radius:8px;padding:3px 7px;font-size:12.5px;font-weight:700;line-height:1.25;margin:2px 0;overflow:hidden;text-overflow:ellipsis}
  .se-c .agp-gris{padding:0 3px;font-size:11px;margin:1px 0 0;width:100%;white-space:nowrap}
  .ent-fila ~ .agp-gris{padding:10px 14px;font-size:14px;margin:6px 0}
  #view .agp-sale{opacity:.5;filter:grayscale(1)}#view .agp-sale,#view .agp-sale .ent-chip-txt,#view .agp-sale .se-rt{text-decoration:line-through}
  #view .agp-cambia{outline:2px dashed #9A9DA3;outline-offset:2px}
  #view .agp-listo,#view .ent-chip.agp-listo{background:#F2C94C!important;color:#1F1F1F!important;box-shadow:0 0 0 2px #F2C94C!important;opacity:1}
  #view .agp-listo .ent-chip-txt,#view .agp-listo .se-rt,#view .agp-listo .se-n{color:#1F1F1F!important}
  .agp-card{background:#fff;border:1px solid #E6E3DC;border-radius:18px;padding:14px 16px;box-shadow:0 8px 24px rgba(31,31,31,.08);color:#1F1F1F;font-size:14px}
  #rut-panel .agp-card{margin-bottom:12px}
  .agp-t b{font-size:16px}.agp-t span{color:#6B6F76;font-size:14px;display:block;margin-top:1px}
  .agp-l{margin:10px 0 0;padding:0;list-style:none;counter-reset:n;max-height:32vh;overflow:auto}
  .agp-l li{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid #F1EEE8;counter-increment:n;background:none;border-radius:0;justify-content:flex-start}
  .agp-l li>div{flex:1;min-width:0}.agp-l:not(.uno) li>div::before{content:counter(n) '. ';font-weight:700;color:#65676D}
  .agp-l li b{font-weight:700}.agp-l li small{display:block;font-size:14px;color:#55565B;white-space:pre-line;margin-top:2px;line-height:1.4}
  .agp-l li button{border:0;background:none;color:#65676D;font-size:15px;cursor:pointer;padding:2px 6px}
  .agp-sem{margin-top:6px;border-top:1px solid #F1EEE8;padding-top:10px}.agp-sem-t{font-size:14px;color:#55565B;margin-bottom:6px}
  .agp-sem-g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}.agp-sem-g>div{min-width:0}.agp-sem-g .ya{opacity:.35}
  .agp-sem-g i{display:block;font-style:normal;font-size:12.5px;color:#65676D;text-align:center;margin-bottom:3px}
  .agp-sem-g span{display:block;font-size:12px;font-weight:700;line-height:1.2;border-radius:8px;padding:5px 4px;margin-bottom:3px;text-align:center;overflow-wrap:break-word;hyphens:auto;background:#1F1F1F;color:#fff}
  .agp-sem-g .agp-entra{background:#ECEBE7;color:#1F1F1F;box-shadow:inset 0 0 0 1.5px #9A9DA3}.agp-sem-g .agp-sale{background:none;color:#65676D;text-decoration:line-through;font-weight:600}
  .agp-bts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.agp-b{border:0;border-radius:999px;background:#F3F1EB;color:#1F1F1F;font:inherit;font-weight:700;font-size:14px;padding:9px 16px;cursor:pointer}
  .agp-b.agp-si{background:#1F1F1F;color:#fff}.agp-b.agp-x{background:none;color:#2F6CC4;padding:9px 6px}.agp-b:disabled{opacity:.5}`;
  document.head.appendChild(s);
})();
