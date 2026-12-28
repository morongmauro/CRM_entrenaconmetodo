// =====================================================
// AGENTE DE RUTINAS · dentro de la sección Entrenamiento
// =====================================================
// "Agrégale press inclinado al push de Amali", "ponle el push el miércoles",
// "qué ejercicios de empuje no le he puesto", "qué pesos ha venido moviendo".
//
// LO QUE ESCRIBE NO SE GUARDA SOLO
// --------------------------------
// Las herramientas que MODIFICAN la rutina no tocan la base de datos: dejan
// el cambio PROPUESTO en una tarjeta, y tú lo aplicas o lo descartas. Es a
// propósito. Un modelo que se equivoca leyendo te da un dato malo y lo ves;
// un modelo que se equivoca escribiendo te deja la rutina de un cliente mal
// puesta y te enteras cuando el cliente entrena. El costo de revisar dos
// segundos es mucho menor que el de esa segunda posibilidad.
//
// Reusa el motor de asistente.js (mismo bucle, mismo endpoint, mismo contador
// de gasto) con su propio juego de herramientas y su propio perfil.
// Se carga DESPUÉS de entrenamiento.js y de asistente.js.
// =====================================================

const _rut = {
  chat: null,          // estado de la conversación (asisEstadoNuevo)
  propuestas: [],      // cambios pendientes de que el coach los apruebe
  ciclosPendientes: [], // ciclos propuestos (para poder ponerles rutinas antes de aplicar)
  seq: 0,
  abierto: false,      // el panel está desplegado
  aplicando: false,
};

const RUT_MAX_PROPUESTAS = 25;

// Los ejemplos cambian según qué pestaña estés mirando. Armar un calendario
// y revisar una rutina son dos trabajos distintos, y ofrecerle "¿qué pesos ha
// movido?" a quien está cuadrando la semana no le ahorra nada.
const RUT_EJEMPLOS_CALENDARIO = [
  'Créale una rutina de Lower para el martes, con calentamiento y core',
  'Quítale el martes al Lower',
  'Pon el Upper lunes, miércoles y viernes',
  'Pasa el Push del martes al viernes',
  'Agrégale natación los lunes y miércoles',
  'Deja los días como los venía entrenando',
  'Ponle medición de peso los viernes de la semana 1 y la 4',
  '¿Qué días le quedaron libres?',
];

const RUT_EJEMPLOS_PLAN = [
  'Arma un Push parecido al de Camilo, lunes y jueves, con calentamiento',
  'Créale el ciclo siguiente con las mismas rutinas',
  '¿Qué ejercicios de empuje NO le he puesto?',
  '¿Qué pesos ha venido moviendo en press banca?',
  'Agrégale fondos en paralelas al Push, 3×10',
  'Pon el Lower el miércoles',
  'Cámbiale las sentadillas por prensa',
  '¿Le falta algún patrón de movimiento en esta fase?',
];

// Dentro del constructor: lo que se pregunta mientras se arma UNA rutina.
const RUT_EJEMPLOS_CONSTRUCTOR = [
  '¿Le falta algún patrón o músculo a esta rutina?',
  'Agrégale fondos en paralelas, 3×10',
  'Súbele una serie a la sentadilla',
  '¿Qué pesos ha movido en los ejercicios de esta rutina?',
  '¿Qué le quitarías para que dure 50 minutos?',
  'Cámbiale el press banca por uno con mancuernas',
  'Dame alternativas para el primer ejercicio',
];

const rutEjemplos = () => rutAbierta() ? RUT_EJEMPLOS_CONSTRUCTOR
  : (typeof _ent === 'object' && _ent?.subtab === 'calendario')
    ? RUT_EJEMPLOS_CALENDARIO : RUT_EJEMPLOS_PLAN;

// La rutina abierta en el constructor (galería · rutina · asistencia), o
// null si no estás ahí. Con ella el agente sabe de qué rutina, de qué
// cliente y de qué fase le hablas sin que se lo repitas.
function rutAbierta() {
  if (typeof _ent !== 'object' || !_ent?.rutinaId || !_ent.rutina || _ent.rutina.id !== _ent.rutinaId) return null;
  return document.getElementById('cons-rutina') ? _ent.rutina : null;
}

// Lo que se le cuenta al empezar la conversación: dónde está el coach.
function rutPantalla() {
  if (_rut.global) return 'el coach está en el ASISTENTE GENERAL, sin un cliente abierto. Puede pedir cambios para UNO o VARIOS clientes '
    + '(«a Juan y a Ale agrégales…»). En CADA herramienta pon el nombre del cliente en `nombre`; si es para varios, hazlo cliente por cliente '
    + '(mira el plan de cada uno antes) y propón todo. Al terminar, resume en una lista qué quedó propuesto para cada cliente. Nada se guarda hasta que el coach aplique.';
  const r = rutAbierta();
  if (!r) return '';
  return `el coach está en el constructor de la rutina "${r.nombre}" (${_ent.consContexto || 'plantilla'}). `
    + 'Cuando diga "esta rutina", "aquí" o no nombre una, es esa: mírala con rutina_abierta.';
}

// =====================================================
// UTILIDADES
// =====================================================

// El cliente del panel es el que ya está abierto en la sección; si el coach
// nombra a otro, se busca. Así "agrégale X al push" funciona sin repetir el
// nombre en cada frase.
async function rutCliente(nombre) {
  if (nombre) {
    const c = await asisBuscarCliente(nombre);
    if (c) _rut.clienteActual = c.nombre;
    if (c) return c;
    return null;
  }
  // Desde el Asistente (varios clientes) no hay «cliente abierto»: hay que nombrarlo.
  if (_rut.global) return null;
  // En el constructor manda el cliente de la rutina abierta.
  const id = rutAbierta()?.cliente_id || _ent.clienteId;
  if (!id) return null;
  return (await db.clientes.list()).find(c => c.id === id)
      || await db.clientes.get(id);
}

function rutSinCliente(nombre) {
  if (!nombre && _rut.global) return { error: 'Estás en el Asistente con varios clientes: pon el nombre del cliente en `nombre` en cada herramienta (uno por llamada).' };
  return nombre
    ? { error: `No encontré a ningún cliente que se llame "${nombre}".` }
    : { error: 'No hay ningún cliente abierto. Pídele al coach que abra uno, o dime el nombre.' };
}

// Fases + rutinas de un cliente, que es lo que casi toda herramienta necesita.
// Las rutinas se leen con select('*'): si la muestra no trae la columna, falta
// correr su SQL. Sin muestra (cliente sin rutinas) no se puede saber: se deja pasar.
function rutFaltaColumnaBloque(muestra, { bloque, opcional }) {
  if (!muestra) return null;
  const tiene = (k) => Object.prototype.hasOwnProperty.call(muestra, k);
  if ((bloque || opcional) && !tiene('complementaria')) return 'Falta instalar los bloques complementarios: el coach debe correr carga/migracion-bloques-complementarios.sql en Supabase. Díselo; no propongas nada más.';
  if (opcional && !tiene('opcional')) return 'Falta instalar el bloque opcional: el coach debe correr migraciones/bloque-opcional.sql en Supabase (solo agrega una columna). Díselo; mientras tanto puedes crearlo como bloque complementario sin «opcional».';
  return null;
}

async function rutContexto(cliente, nombreFase) {
  const fases = await entDb.fases(cliente.id);
  if (!fases.length) return { fases: [], fase: null, rutinas: [] };
  let fase = null;
  if (nombreFase) {
    const n = normalizeName(nombreFase);
    fase = fases.find(f => normalizeName(f.nombre).includes(n)) || null;
  }
  // Sin fase nombrada: la que el coach tiene abierta, si es de este cliente;
  // si no, la activa; si no, la última.
  const ab = rutAbierta();
  if (!fase && ab?.fase_id) fase = fases.find(f => f.id === ab.fase_id) || null;
  if (!fase) fase = fases.find(f => f.id === _ent.faseId) || null;
  if (!fase) fase = fases.find(f => f.estado === 'activa') || fases[fases.length - 1];
  const rutinas = await entDb.rutinasDeFase(fase.id);
  return { fases, fase, rutinas };
}

// "push", "el push", "Push · Empuje", "día 1" — todas deben encontrar la misma.
// Sin nombre, o "esta", es la rutina abierta en el constructor.
const RUT_ESTA = ['esta', 'esta rutina', 'la abierta', 'la rutina abierta', 'aqui', 'la que tengo abierta', 'la actual'];
function rutBuscarRutina(rutinas, texto) {
  const ab = rutAbierta();
  if (ab && (!texto || RUT_ESTA.includes(normalizeName(texto)))) return rutinas.find(r => r.id === ab.id) || null;
  if (!texto) return null;
  const n = normalizeName(texto);
  return rutinas.find(r => normalizeName(r.nombre) === n)
      || rutinas.find(r => normalizeName(r.nombre).includes(n))
      || rutinas.find(r => n.includes(normalizeName(r.nombre)))
      || rutinas.find(r => String(r.dia_orden) === texto.replace(/\D/g, ''))
      || null;
}

async function rutBuscarEjercicio(texto) {
  if (!texto) return null;
  const todos = await entDb.ejercicios();
  const n = normalizeName(texto);
  return todos.find(e => normalizeName(e.nombre) === n)
      || todos.find(e => e.alias && normalizeName(e.alias) === n)
      || todos.find(e => normalizeName(e.nombre).includes(n))
      || todos.find(e => e.alias && normalizeName(e.alias).includes(n))
      || todos.map(e => ({ e, s: similitudNombre(e.nombre, texto) }))
          .filter(x => x.s >= 75).sort((a, b) => b.s - a.s)[0]?.e
      || null;
}

const RUT_DIAS_ALIAS = {
  lunes: 'L', lun: 'L', l: 'L',
  martes: 'M', mar: 'M', m: 'M',
  miercoles: 'X', mie: 'X', x: 'X',
  jueves: 'J', jue: 'J', j: 'J',
  viernes: 'V', vie: 'V', v: 'V',
  sabado: 'S', sab: 'S', s: 'S',
  domingo: 'D', dom: 'D', d: 'D',
};
// El modelo puede mandar 'X', 'miércoles' o 'Mie'. Todas valen.
function rutDia(txt) {
  if (!txt) return null;
  const k = normalizeName(String(txt));
  if (RUT_DIAS_ALIAS[k]) return RUT_DIAS_ALIAS[k];
  const may = String(txt).trim().toUpperCase();
  return ENT_DIAS.some(([d]) => d === may) ? may : null;
}

// Los días de una rutina. `dias_semana` (lista) es lo que manda; el viejo
// `dia_semana` se sigue leyendo para las rutinas que no han pasado por
// `migracion-calendario.sql`.
function rutDiasDe(r) {
  if (Array.isArray(r?.dias_semana) && r.dias_semana.length) return r.dias_semana;
  return r?.dia_semana ? [r.dia_semana] : [];
}
const rutOrdenDias = (a, b) => 'LMXJVSD'.indexOf(a) - 'LMXJVSD'.indexOf(b);
const rutDiasTexto = (r) => rutDiasDe(r).slice().sort(rutOrdenDias)
  .map(d => entLabel(ENT_DIAS, d)).join(', ');

// Uno o varios días, como venga: "martes", "L,X,V", "lunes y miércoles",
// ['L','X']. Devuelve `{ok, dias}` o `{ok:false, error}` nombrando lo que no
// entendió, porque un día mal leído mueve una rutina al día equivocado en
// silencio.
function rutDias(txt) {
  const bruto = Array.isArray(txt)
    ? txt
    : String(txt).split(/[,;/]|\s+y\s+|\s+/i);
  const dias = [];
  const malos = [];
  bruto.map(x => String(x).trim()).filter(Boolean).forEach(x => {
    const d = rutDia(x);
    if (!d) malos.push(x);
    else if (!dias.includes(d)) dias.push(d);
  });
  if (malos.length) {
    return { ok: false, error: `No entendí ${malos.map(m => `"${m}"`).join(', ')}. Usa lunes…domingo o L M X J V S D.` };
  }
  if (!dias.length) return { ok: false, error: 'No me dijiste ningún día.' };
  return { ok: true, dias: dias.sort(rutOrdenDias) };
}

// =====================================================
// PROPUESTAS · lo que el agente quiere cambiar, sin cambiarlo
// =====================================================
function rutProponer(descripcion, detalle, aplicar) {
  if (_rut.propuestas.length >= RUT_MAX_PROPUESTAS) {
    return { error: 'Ya hay demasiados cambios sin aplicar. Aplícalos o descártalos antes de proponer más.' };
  }
  const id = ++_rut.seq;
  // Con varios clientes, cada cambio dice de quién es.
  if (_rut.global && _rut.clienteActual && !String(descripcion).includes(_rut.clienteActual)) descripcion = `${_rut.clienteActual} · ${descripcion}`;
  _rut.propuestas.push({ id, descripcion, detalle, aplicar });
  rutPintar();
  return {
    estado: 'PROPUESTO — todavía NO está guardado',
    id,
    descripcion,
    nota: 'El coach tiene que pulsar "Aplicar" en la pantalla. No le digas que ya quedó hecho.',
  };
}

window.rutAplicar = async () => {
  if (!_rut.propuestas.length || _rut.aplicando) return;
  _rut.aplicando = true;
  rutPintar();
  let hechos = 0;
  const fallos = [];
  // En orden: un "agrega el ejercicio" y un "ahora súbele las series" tienen
  // que pasar en ese orden o el segundo no encuentra qué editar.
  for (const p of _rut.propuestas) {
    try { await p.aplicar(); hechos++; }
    catch (e) { fallos.push(`${p.descripcion}: ${e?.message || e}`); }
  }
  _rut.propuestas = [];
  _rut.ciclosPendientes = [];
  _rut.aplicando = false;
  _ent.ejercicios = null;                 // la galería puede haber cambiado
  toast(fallos.length
    ? `✓ ${hechos} aplicado(s) · ${fallos.length} con error`
    : `✓ ${hechos} cambio(s) aplicado(s)`);
  if (fallos.length) console.warn('Cambios que fallaron:', fallos);
  // En el constructor se repinta la rutina (y su asistencia) sin sacarte de
  // ahí; en la vista del cliente, la sección entera.
  if (_rut.global) { /* en el Asistente: no hay sección de entrenamiento que repintar */ }
  else if (rutAbierta()) await entRefrescarRutina({ asistencia: true });
  else await entVistaClientes();
  rutPintar();
};

window.rutDescartar = () => {
  _rut.propuestas = [];
  _rut.ciclosPendientes = [];
  rutPintar();
  toast('Cambios descartados');
};

window.rutQuitarPropuesta = (id) => {
  _rut.propuestas = _rut.propuestas.filter(p => p.id !== id);
  rutPintar();
};


// =====================================================
// ALTERNATIVAS Y VARIANTES · tarjetas para elegir
// =====================================================
// La rutina de la que se habla: la abierta en el constructor (también si es
// una plantilla de biblioteca) o, por nombre, una del plan del cliente.
async function rutResolverRutina({ nombre, rutina, fase } = {}) {
  const ab = rutAbierta();
  if (ab && (!rutina || RUT_ESTA.includes(normalizeName(rutina)) || normalizeName(rutina) === normalizeName(ab.nombre))) {
    const cliente = ab.cliente_id ? await rutCliente() : null;
    return { r: ab, ejs: ab.ejercicios || [], cliente };
  }
  const c = await rutCliente(nombre);
  if (!c) return { error: rutSinCliente(nombre).error };
  const { fase: f, rutinas } = await rutContexto(c, fase);
  if (!f) return { error: `${c.nombre} no tiene fases.` };
  const r = rutBuscarRutina(rutinas, rutina);
  if (!r) return { error: `No encontré la rutina "${rutina}".`, rutinas_de_esta_fase: rutinas.map(x => x.nombre) };
  const ejs = (await entDb.ejerciciosDeRutinas([r.id]))[r.id] || [];
  return { r, ejs, cliente: c };
}
// El renglón de la rutina por el nombre del ejercicio (inglés o español) o
// por su posición («el 3»).
function rutBuscarRE(ejs, texto) {
  if (!texto) return null;
  const n = Number(String(texto).replace(/[^\d]/g, ''));
  if (/^\s*#?\d+\s*$/.test(String(texto)) && n >= 1 && n <= ejs.length) return ejs[n - 1];
  const t = normalizeName(texto);
  return ejs.find(x => normalizeName(x.ejercicios?.nombre) === t || normalizeName(x.ejercicios?.alias) === t)
    || ejs.find(x => normalizeName(x.ejercicios?.nombre).includes(t) || normalizeName(x.ejercicios?.alias).includes(t))
    || null;
}
// Tarjetas del turno que está respondiendo el asistente.
function rutTarjeta(t) {
  const turno = _rut.chat?.visible?.[_rut.chat.visible.length - 1];
  if (!turno) return null;
  (turno.tarjetas ||= []).push(t);
  t.id = ++_rut.seq;
  rutPintar();
  return t.id;
}
const rutTarjetaPorId = (id) => (_rut.chat?.visible || []).flatMap(m => m.tarjetas || []).find(t => t.id === id) || null;
const rutPrescripcion = (x) => [x.series != null && x.reps != null ? `${x.series}×${x.reps}` : (x.series != null ? `${x.series} series` : (x.reps ? `${x.reps} reps` : '')),
  x.descanso_seg != null ? `${x.descanso_seg}s` : '', x.rir != null ? `RIR ${x.rir}` : ''].filter(Boolean).join(' · ');
// La nota de un ejercicio le sale al cliente como «Tu coach: …»: siempre se
// enseña entera ANTES de aplicar, para que nada salga sin que la leas.
const rutNotaVe = (n) => (n && String(n).trim() ? ` · sale a tu nombre: «${String(n).trim()}»` : '');
const RUT_CAMPOS_RE = ['series', 'reps', 'peso_objetivo', 'descanso_seg', 'rir', 'notas'];
function rutFilaDe(x) {
  const row = {};
  if (x.series != null) row.series = Number(x.series);
  if (x.reps != null) row.reps = String(x.reps);
  if (x.peso_objetivo != null) row.peso_objetivo = String(x.peso_objetivo);
  if (x.descanso_seg != null) row.descanso_seg = Number(x.descanso_seg);
  if (x.rir != null) row.rir = Number(x.rir);
  if (x.notas != null) row.notas = String(x.notas);
  return row;
}

// Elegir una de las opciones: queda propuesta la sustitución.
window.rutElegirOpcion = (tarjetaId, i) => {
  const t = rutTarjetaPorId(tarjetaId);
  const o = t && t.opciones[i];
  if (!t || !o || t.elegida != null) return;
  t.elegida = i;
  const row = { ejercicio_id: o.e.id, ...rutFilaDe(o) };
  rutProponer(
    `Cambiar ${entNombres(t.sale).grande} por ${entNombres(o.e).grande} en "${t.rutina}"`,
    ['mismo lugar' + (t.bloque ? ' y circuito' : ''), rutPrescripcion(o)].filter(Boolean).join(' · '),
    () => entDb.actualizarRE(t.reId, row, { origen: 'agente' }).then(ok => { if (ok === false) throw new Error('No se guardó'); }),
  );
};
// La variante: reemplazar la rutina actual o guardarla como nueva (biblioteca).
window.rutUsarVariante = (tarjetaId, modo) => {
  const t = rutTarjetaPorId(tarjetaId);
  if (!t || t.usada) return;
  t.usada = modo;
  const cambios = t.filas.filter(f => f.cambia);
  const parche = (f) => ({ ejercicio_id: f.e.id, ...rutFilaDe(f) });
  if (modo === 'reemplazar') {
    rutProponer(
      `Reemplazar "${t.rutina}" por su variante ${t.tipo}`,
      `${cambios.length} de ${t.filas.length} posiciones cambian · mismo orden y circuitos`,
      async () => {
        for (const f of cambios) { const ok = await entDb.actualizarRE(f.reId, parche(f), { origen: 'agente-variante' }); if (ok === false) throw new Error('No se guardó'); }
      },
    );
  } else {
    rutProponer(
      `Guardar «${t.titulo}» como rutina nueva en tu biblioteca`,
      `Copia de "${t.rutina}" con ${cambios.length} cambio${cambios.length === 1 ? '' : 's'} · la original queda igual`,
      async () => {
        const nueva = await entDb.copiarRutina(t.rutinaId, null, t.titulo);
        if (!nueva) throw new Error('La copia no se creó');
        // La copia trae renglones nuevos: cada cambio va al renglón que ocupa
        // el mismo lugar (orden y ejercicio) que tenía en la original.
        const porId = await entDb.ejerciciosDeRutinas([t.rutinaId, nueva]);
        const enOrden = (l) => (l || []).slice().sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || String(a.ejercicio_id).localeCompare(String(b.ejercicio_id)));
        const orig = enOrden(porId[t.rutinaId]), ejs = enOrden(porId[nueva]);
        for (const f of cambios) {
          const re = ejs[orig.findIndex(x => x.id === f.reId)];
          if (re) { const ok = await entDb.actualizarRE(re.id, parche(f), { origen: 'agente-variante' }); if (ok === false) throw new Error('No se guardó'); }
        }
      },
    );
  }
  rutPintar();
};
// Los botones de variante del constructor: la pregunta ya armada (y con el
// nivel Profundo, que es el que razona; el Rápido no arma rutinas enteras).
const RUT_VARIANTES = {
  desafiante: ['Más desafiante', 'Propónme una variante MÁS DESAFIANTE de esta rutina'],
  sencilla: ['Más sencilla', 'Propónme una variante MÁS SENCILLA de esta rutina'],
  sin_peso: ['Sin peso', 'Propónme una variante SIN PESO de esta rutina (peso corporal o banda)'],
  con_peso: ['Con peso', 'Propónme una variante CON PESO de esta rutina'],
};
window.rutVariante = (k) => {
  const v = RUT_VARIANTES[k];
  if (!v || !rutAbierta()) return;
  if (!_rut.chat) _rut.chat = asisEstadoNuevo('rutinas');
  if (!_rut.abierto) _rut.abierto = true;
  if ((_rut.chat.nivel || nivelIaGuardado('rutinas')) === 'rapido') _rut.chat.nivel = 'profundo';
  rutPreguntar(`${v[1]}: mismo orden de patrones, ejercicios de la galería y series, reps, descanso y RIR ajustados. Muéstramela como variante para elegir.`);
};
// Desde la ventana «Alternativas» del constructor: que el asistente elija.
window.rutPedirAlternativas = (reId) => {
  const ab = rutAbierta();
  const re = ab && (ab.ejercicios || []).find(x => x.id === reId);
  if (!re) return;
  if (!_rut.chat) _rut.chat = asisEstadoNuevo('rutinas');
  _rut.abierto = true;
  if ((_rut.chat.nivel || nivelIaGuardado('rutinas')) === 'rapido') _rut.chat.nivel = 'profundo';
  const pos = ab.ejercicios.indexOf(re) + 1;
  rutPreguntar(`Dame alternativas para ${entNombres(re.ejercicios || {}).grande} (posición ${pos}) de esta rutina`);
  setTimeout(() => document.getElementById('rut-panel')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
};
function rutTarjetasHTML(m) {
  return (m.tarjetas || []).map(t => t.clase === 'opciones' ? `
    <div class="rut-opciones" data-rut-opciones>
      <div class="rut-op-sale" data-rut-sale>${typeof entMiniPreviewHTML === 'function' ? entMiniPreviewHTML(t.sale) : ''}
        <div class="rut-op-titulo">Con qué cambiar <b>${escapeHtml(entNombres(t.sale).grande)}</b></div></div>
      ${t.opciones.map((o, i) => `
        <div class="rut-op${t.elegida === i ? ' elegida' : ''}${t.elegida != null && t.elegida !== i ? ' apagada' : ''}">
          ${typeof entMiniPreviewHTML === 'function' ? entMiniPreviewHTML(o.e) : ''}
          <div class="min-w-0 flex-1">
            <div class="rut-op-nombre">${escapeHtml(entNombres(o.e).grande)}</div>
            ${entNombres(o.e).chico ? `<div class="rut-op-chico">${escapeHtml(entNombres(o.e).chico)}</div>` : ''}
            <div class="rut-op-por">${escapeHtml(o.por_que)}</div>
            ${rutPrescripcion(o) ? `<div class="rut-op-pres">${escapeHtml(rutPrescripcion(o))}</div>` : ''}
          </div>
          <button class="btn btn-sm ${t.elegida === i ? 'btn-secondary' : 'btn-primary'}" data-rut-elegir onclick="rutElegirOpcion(${t.id}, ${i})" ${t.elegida != null ? 'disabled' : ''}>${t.elegida === i ? 'Elegida ✓' : 'Elegir'}</button>
        </div>`).join('')}
      ${t.elegida != null ? '<div class="rut-op-nota">Quedó en los cambios sin aplicar, arriba.</div>' : ''}
    </div>` : `
    <div class="rut-variante" data-rut-variante>
      <div class="rut-op-titulo">Variante <b>${escapeHtml(t.tipo)}</b> · ${escapeHtml(t.rutina)}</div>
      ${t.explicacion ? `<div class="rut-op-por">${escapeHtml(t.explicacion)}</div>` : ''}
      <ol class="rut-var-lista">
        ${t.filas.map(f => `
          <li class="${f.cambia ? 'cambia' : ''}">
            <span class="rut-var-n">${f.posicion}</span>
            <span class="min-w-0">
              <span class="rut-var-ej">${escapeHtml(entNombres(f.e).grande)}${f.cambiaEj ? ` <span class="rut-var-antes">en vez de ${escapeHtml(entNombres(f.antes).grande)}</span>` : ''}</span>
              <span class="rut-var-pres">${escapeHtml(rutPrescripcion(f))}${f.por_que ? ` · ${escapeHtml(f.por_que)}` : ''}</span>
            </span>
          </li>`).join('')}
      </ol>
      <div class="flex gap-2 flex-wrap mt-2">
        <button class="btn btn-primary btn-sm" data-rut-reemplazar onclick="rutUsarVariante(${t.id}, 'reemplazar')" ${t.usada ? 'disabled' : ''}>${t.usada === 'reemplazar' ? 'Reemplazar ✓' : 'Reemplazar la actual'}</button>
        <button class="btn btn-secondary btn-sm" data-rut-nueva onclick="rutUsarVariante(${t.id}, 'nueva')" ${t.usada ? 'disabled' : ''}>${t.usada === 'nueva' ? 'Guardar como nueva ✓' : 'Guardar como rutina nueva'}</button>
      </div>
      ${t.usada ? '<div class="rut-op-nota">Quedó en los cambios sin aplicar, arriba.</div>' : ''}
    </div>`).join('');
}

// =====================================================
// HERRAMIENTAS · lectura
// =====================================================
const RUT_HERRAMIENTAS = {

  // La rutina del constructor TAL COMO ESTÁ AHORA (con lo que el coach haya
  // movido a mano después de empezar la conversación).
  async rutina_abierta() {
    const r = rutAbierta();
    if (!r) return { error: 'El coach no tiene ninguna rutina abierta en el constructor. Pregúntale cuál, o usa ver_rutina.' };
    const cliente = r.cliente_id ? await rutCliente() : null;
    const bloques = Object.fromEntries((r.bloques || []).map(b => [b.id, b]));
    const t = entEstimarTiempo(r);
    return {
      rutina: r.nombre,
      donde: _ent.consContexto || 'Plantilla de biblioteca',
      es_plantilla_de_biblioteca: !r.cliente_id,
      cliente: cliente?.nombre || null,
      lugar_de_entreno: cliente?.lugar_entreno || null,
      lesion_actual: cliente?.lesion_actual || null,
      restricciones: cliente?.restricciones_lesiones || null,
      dias_semana: rutDiasDe(r),
      duracion_estimada_min: Math.round(t.total / 60),
      ejercicios: (r.ejercicios || []).map((re, i) => {
        const e = re.ejercicios || {};
        const b = re.bloque_id ? bloques[re.bloque_id] : null;
        return {
          posicion: i + 1,
          ejercicio: entNombres(e).grande,
          en_espanol: entNombres(e).chico || null,
          patron: entLabel(ENT_PATRONES, e.patron),
          musculos: (e.musculos_primarios || []).join(', ') || null,
          equipo: (e.equipo || []).join(', ') || null,
          bloque: b ? `${b.nombre || entLabel(ENT_TIPOS_BLOQUE, b.tipo)}${b.vueltas ? ` · ${b.vueltas} vueltas` : ''}` : null,
          series: re.series,
          reps: re.reps,
          peso_objetivo: re.peso_objetivo || null,
          descanso_seg: re.descanso_seg,
          rir: re.rir,
          notas: re.notas || null,
          minutos: t.porRE[re.id] ? Math.round(t.porRE[re.id] / 60) : null,
        };
      }),
    };
  },

  async plan_del_cliente({ nombre } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const fases = await entDb.fases(c.id);
    if (!fases.length) return { cliente: c.nombre, fases: [], nota: 'Este cliente no tiene ninguna fase creada.' };

    const salida = [];
    for (const f of fases) {
      const rutinas = await entDb.rutinasDeFase(f.id);
      const ejs = await entDb.ejerciciosDeRutinas(rutinas.map(r => r.id));
      const { porDia, sinDia } = entRepartirRutinas(f, rutinas);
      salida.push({
        fase: f.nombre,
        estado: f.estado,
        semanas: f.semanas,
        desde: f.fecha_inicio,
        hasta: entFechaFin(f),
        semana_en_curso: entSemanaActual(f),
        dias_declarados: f.dias_semana || [],
        objetivo: f.objetivo || null,
        calendario: ENT_DIAS.map(([d, lab]) => ({
          dia: lab,
          codigo: d,
          rutina: porDia[d] ? porDia[d].r.nombre : null,
          dia_fijado_en_la_rutina: porDia[d] ? porDia[d].fijada : null,
        })),
        rutinas: rutinas.map(r => ({
          nombre: r.nombre,
          dia_orden: r.dia_orden,
          dias_semana: rutDiasDe(r),
          ejercicios: (ejs[r.id] || []).length,
          duracion_min: r.duracion_estimada_min || null,
          ...(r.complementaria === true ? { bloque_complementario: true, opcional: r.opcional === true } : {}),
        })),
        rutinas_sin_dia: sinDia.map(r => r.nombre),
      });
    }
    return {
      cliente: c.nombre,
      dias_de_entreno_en_su_ficha: (c.dias_entreno || []).join(', ') || null,
      lugar_de_entreno: c.lugar_entreno || null,
      lesion_actual: c.lesion_actual || null,
      restricciones: c.restricciones_lesiones || null,
      fase_abierta_en_pantalla: fases.find(f => f.id === _ent.faseId)?.nombre || null,
      fases: salida,
    };
  },

  async ver_rutina({ nombre, rutina, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene fases.` };
    const r = rutBuscarRutina(rutinas, rutina);
    if (!r) return { error: `No encontré la rutina "${rutina}" en la fase "${f.nombre}".`, rutinas_de_esta_fase: rutinas.map(x => x.nombre) };
    const ejs = (await entDb.ejerciciosDeRutinas([r.id]))[r.id] || [];
    return {
      cliente: c.nombre,
      fase: f.nombre,
      rutina: r.nombre,
      dias_semana: rutDiasDe(r),
      dia_orden: r.dia_orden,
      duracion_min: r.duracion_estimada_min || null,
      ejercicios: ejs.map((re, i) => {
        const e = re.ejercicios || {};
        return {
          posicion: i + 1,
          ejercicio: entNombres(e).grande,
          en_espanol: entNombres(e).chico || null,
          patron: entLabel(ENT_PATRONES, e.patron),
          musculos: (e.musculos_primarios || []).join(', ') || null,
          equipo: (e.equipo || []).join(', ') || null,
          series: re.series,
          reps: re.reps,
          peso_objetivo: re.peso_objetivo || null,
          descanso_seg: re.descanso_seg,
          rir: re.rir,
          notas: re.notas || null,
        };
      }),
    };
  },

  async buscar_ejercicios({ q, patron, segmento, musculo, equipo, lugar, nivel, limite = 25 } = {}) {
    let lista = await entDb.ejercicios();
    const n = (v) => normalizeName(String(v || ''));
    if (q) lista = lista.filter(e => n(e.nombre).includes(n(q)) || n(e.alias).includes(n(q)) || n(e.busqueda).includes(n(q)));
    if (patron) lista = lista.filter(e => e.patron === patron);
    if (segmento) lista = lista.filter(e => e.segmento === segmento);
    if (nivel) lista = lista.filter(e => e.nivel === nivel);
    if (musculo) lista = lista.filter(e =>
      [...(e.musculos_primarios || []), ...(e.musculos_secundarios || [])].some(m => n(m).includes(n(musculo))));
    if (equipo) lista = lista.filter(e => (e.equipo || []).some(x => n(x).includes(n(equipo))));
    if (lugar) lista = lista.filter(e => (e.lugar || []).includes(lugar));
    return {
      total_encontrados: lista.length,
      mostrando: Math.min(lista.length, limite),
      ejercicios: lista.slice(0, limite).map(e => ({
        nombre: entNombres(e).grande,
        en_espanol: entNombres(e).chico || null,
        patron: entLabel(ENT_PATRONES, e.patron),
        segmento: entLabel(ENT_SEGMENTOS, e.segmento),
        musculos_primarios: (e.musculos_primarios || []).join(', ') || null,
        equipo: (e.equipo || []).join(', ') || null,
        nivel: e.nivel,
        unilateral: e.unilateral || false,
        notas_del_coach: e.notas_coach || null,
      })),
    };
  },

  // "Sugiéreme qué ejercicios NO le he puesto en empuje" — esta es la
  // herramienta que responde eso. Cruza lo que hay en el plan contra la
  // galería completa y devuelve la diferencia, que es lo que el coach quiere
  // ver. Hacerlo aquí y no en el modelo evita que se invente un ejercicio que
  // no está en la galería.
  async cobertura_del_plan({ nombre, fase, patron } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene fases.` };
    const ejsPorRutina = await entDb.ejerciciosDeRutinas(rutinas.map(r => r.id));

    // Las series SEMANALES: una rutina que cae 2 días a la semana cuenta dos
    // veces (antes contaba una y el volumen salía a la mitad).
    const enPlan = [];
    rutinas.forEach(r => {
      const veces = Math.max(1, rutDiasDe(r).length);
      (ejsPorRutina[r.id] || []).forEach(re => {
        if (re.ejercicios) enPlan.push({ ...re.ejercicios, _rutina: r.nombre, _series: (Number(re.series) || 0) * veces, _veces: veces });
      });
    });
    const idsEnPlan = new Set(enPlan.map(e => e.id));
    const galeria = await entDb.ejercicios();
    const musculos = await entDb.musculos();
    const nombreMusculo = (slug) => (musculos.find(m => m.slug === slug) || {}).nombre || slug;

    const patrones = patron ? [patron] : ENT_PATRONES.map(([p]) => p);
    const porPatron = patrones.map(p => {
      const dentro = enPlan.filter(e => e.patron === p);
      const fuera = galeria.filter(e => e.patron === p && !idsEnPlan.has(e.id));
      return {
        patron: entLabel(ENT_PATRONES, p),
        codigo: p,
        series_semanales: dentro.reduce((a, e) => a + (e._series || 0), 0),
        en_el_plan: dentro.map(e => `${e.nombre} (${e._rutina}, ${e._series} series a la semana${e._veces > 1 ? `: ${e._veces} días` : ''})`),
        en_la_galeria_sin_usar: fuera.map(e => ({
          nombre: e.nombre,
          musculos: (e.musculos_primarios || []).map(nombreMusculo).join(', ') || null,
          equipo: (e.equipo || []).join(', ') || null,
          nivel: e.nivel,
        })),
      };
    });

    // Músculos: cuántas series semanales recibe cada uno como primario.
    const seriesPorMusculo = {};
    enPlan.forEach(e => (e.musculos_primarios || []).forEach(m => {
      seriesPorMusculo[m] = (seriesPorMusculo[m] || 0) + (e._series || 0);
    }));
    const cobertura = musculos.map(m => ({
      musculo: m.nombre,
      series_semanales: seriesPorMusculo[m.slug] || 0,
    })).sort((a, b) => a.series_semanales - b.series_semanales);

    return {
      cliente: c.nombre,
      fase: f.nombre,
      lugar_de_entreno: c.lugar_entreno || null,
      restricciones: c.restricciones_lesiones || null,
      lesion_actual: c.lesion_actual || null,
      total_ejercicios_en_el_plan: enPlan.length,
      por_patron: porPatron,
      series_por_musculo: cobertura,
      nota: 'Las series ya son SEMANALES (multiplicadas por los días que cae cada rutina). en_la_galeria_sin_usar son ejercicios que YA existen en la galería del coach. No propongas ejercicios que no estén en esta lista: no los podría añadir.',
    };
  },

  // «Revísale el calendario» / antes de proponer días: la semana de su fase,
  // día por día (fuerza, bloques y lo demás del calendario) y los problemas
  // que se pueden ver con los datos, sin opinar: el agente decide qué proponer.
  async revisar_calendario({ nombre, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene fases.` };
    const ejsPorRutina = await entDb.ejerciciosDeRutinas(rutinas.map(r => r.id));
    const musculos = await entDb.musculos();
    const nombreMusculo = (slug) => (musculos.find(m => m.slug === slug) || {}).nombre || slug;
    // Lo que más trabaja cada rutina: músculos primarios con 4 series o más.
    const fuertes = {};
    rutinas.forEach(r => {
      const cuenta = {};
      (ejsPorRutina[r.id] || []).forEach(re => (re.ejercicios?.musculos_primarios || []).forEach(m => { cuenta[m] = (cuenta[m] || 0) + (Number(re.series) || 0); }));
      fuertes[r.id] = Object.entries(cuenta).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).map(([m]) => m);
    });
    const esBloque = (r) => r.complementaria === true;
    const fuerza = rutinas.filter(r => !esBloque(r));
    let eventos = [];
    try { eventos = ((await evtDb.lista(c.id)) || []).filter(ev => !ev.fecha && (!ev.fase_id || ev.fase_id === f.id)); } catch (e) { eventos = []; }
    const LET = ENT_DIAS.map(([d]) => d);
    const semana = LET.map(d => ({
      dia: entLabel(ENT_DIAS, d),
      fuerza: fuerza.filter(r => rutDiasDe(r).includes(d)).map(r => r.nombre),
      bloques: rutinas.filter(r => esBloque(r) && (rutDiasDe(r).includes(d) || !rutDiasDe(r).length)).map(r => r.nombre + (r.opcional ? ' (opcional)' : '')),
      calendario: eventos.filter(ev => (ev.dias_semana || []).includes(d)).map(ev => `${ev.titulo} (${ev.tipo})`),
    }));
    const problemas = [];
    fuerza.filter(r => !rutDiasDe(r).length).forEach(r => problemas.push(`«${r.nombre}» no tiene día: no le sale en el calendario.`));
    LET.forEach((d, i) => {
      const hoy = fuerza.filter(r => rutDiasDe(r).includes(d));
      if (hoy.length > 1) problemas.push(`${entLabel(ENT_DIAS, d)} tiene ${hoy.length} rutinas de fuerza: ${hoy.map(r => r.nombre).join(' y ')}.`);
      const sig = fuerza.filter(r => rutDiasDe(r).includes(LET[(i + 1) % 7]));
      hoy.forEach(a => sig.forEach(b => {
        if (a.id === b.id && rutDiasDe(a).length < 2) return;
        const comun = (fuertes[a.id] || []).filter(m => (fuertes[b.id] || []).includes(m));
        if (comun.length) problemas.push(`${entLabel(ENT_DIAS, d)} y ${entLabel(ENT_DIAS, LET[(i + 1) % 7])} seguidos cargan lo mismo (${comun.slice(0, 3).map(nombreMusculo).join(', ')}): «${a.nombre}» y luego «${b.nombre}».`);
      }));
    });
    const conFuerza = semana.filter(x => x.fuerza.length).length;
    if (conFuerza === 7) problemas.push('Fuerza los 7 días: no queda ningún día de descanso.');
    const declarados = new Set(f.dias_semana || []);
    const usados = new Set(fuerza.flatMap(rutDiasDe));
    const sobran = [...usados].filter(d => declarados.size && !declarados.has(d));
    if (sobran.length) problemas.push(`Hay rutinas en ${sobran.map(d => entLabel(ENT_DIAS, d)).join(', ')}, que no están entre los días de la fase (${[...declarados].map(d => entLabel(ENT_DIAS, d)).join(', ')}).`);
    return {
      cliente: c.nombre, fase: f.nombre,
      dias_de_fuerza_por_semana: conFuerza,
      semana, problemas,
      nota: problemas.length ? 'Explica cada problema en una línea y, si el coach quiere, propón el arreglo con editar_rutina (dias_semana) o editar_dias_de_fase.' : 'Sin problemas a la vista con los datos del plan.',
    };
  },

  // "Dime qué pesos ha venido registrando" — sale de lo que el cliente marcó
  // en su app (sesiones + series_log), no de lo que el coach prescribió.
  async pesos_registrados({ nombre, ejercicio, semanas = 8 } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const dias = Math.min(Math.max(Number(semanas) || 8, 1), 52) * 7;
    const desde = new Date(Date.now() - dias * 86400000).toISOString().slice(0, 10);

    const sesiones = await entDb.sesiones(c.id, { desde });
    if (sesiones === null) {
      return { error: 'No pude leer el historial de entreno. Puede que falte correr el schema del módulo de entrenamiento en Supabase.' };
    }
    if (!sesiones.length) {
      return { cliente: c.nombre, sesiones: 0, nota: `No hay sesiones registradas en las últimas ${semanas} semanas. Ojo: eso significa que no hay REGISTRO, no que no haya entrenado.` };
    }

    const series = await entDb.seriesDeSesiones(sesiones.map(s => s.id));
    const porFecha = Object.fromEntries(sesiones.map(s => [s.id, s]));

    // Un ejercicio concreto: la progresión sesión por sesión, que es como se
    // lee de verdad. Sin promediar: "60×8, 60×8, 60×7, 57.5×6" es el dato.
    if (ejercicio) {
      const e = await rutBuscarEjercicio(ejercicio);
      if (!e) return { error: `No encontré el ejercicio "${ejercicio}" en la galería.` };
      const suyas = series.filter(s => s.ejercicio_id === e.id);
      if (!suyas.length) {
        return { cliente: c.nombre, ejercicio: e.nombre, sesiones: 0, nota: `Nunca ha registrado ${e.nombre} en ese periodo.` };
      }
      const porSesion = {};
      suyas.forEach(s => { (porSesion[s.sesion_id] ||= []).push(s); });
      const record = await entDb.recordEjercicio(c.id, e.id);
      return {
        cliente: c.nombre,
        ejercicio: e.nombre,
        record: record ? `${record.peso} ${record.unidad || 'kg'} × ${record.reps} el ${record.fecha}` : null,
        sesiones: Object.keys(porSesion).length,
        historial: Object.entries(porSesion)
          .map(([sid, filas]) => ({
            fecha: porFecha[sid]?.fecha,
            rpe_de_la_sesion: porFecha[sid]?.rpe ?? null,
            notas_del_cliente: porFecha[sid]?.notas_cliente || null,
            series: filas.sort((a, b) => a.serie_num - b.serie_num)
              .map(f => `${f.peso ?? '—'} ${f.unidad || 'kg'} × ${f.reps ?? '—'}${f.rir != null ? ` (RIR ${f.rir})` : ''}`),
          }))
          .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))),
      };
    }

    // Sin ejercicio: el panorama — qué movió y cómo va cada cosa.
    const porEjercicio = {};
    series.forEach(s => {
      const nom = s.ejercicios?.nombre || s.ejercicio_id;
      const f = porFecha[s.sesion_id]?.fecha;
      const reg = (porEjercicio[nom] ||= { veces: new Set(), maximo: null, ultimo: null, ultimaFecha: null });
      reg.veces.add(s.sesion_id);
      if (s.peso != null && (reg.maximo === null || s.peso > reg.maximo)) reg.maximo = s.peso;
      if (f && (!reg.ultimaFecha || f > reg.ultimaFecha)) { reg.ultimaFecha = f; reg.ultimo = s.peso; }
    });
    return {
      cliente: c.nombre,
      periodo: `últimas ${semanas} semanas`,
      sesiones_registradas: sesiones.length,
      sesiones: sesiones.slice(0, 12).map(s => ({
        fecha: s.fecha,
        rutina: s.rutinas?.nombre || null,
        estado: s.estado,
        rpe: s.rpe ?? null,
        notas_del_cliente: s.notas_cliente || null,
      })),
      ejercicios: Object.entries(porEjercicio).map(([nom, r]) => ({
        ejercicio: nom,
        sesiones: r.veces.size,
        peso_maximo: r.maximo,
        ultimo_peso: r.ultimo,
        ultima_vez: r.ultimaFecha,
      })).sort((a, b) => b.sesiones - a.sesiones),
    };
  },

  // =====================================================
  // HERRAMIENTAS · escritura (dejan el cambio PROPUESTO)
  // =====================================================

  async agregar_ejercicio_a_rutina({ nombre, rutina, ejercicio, series = 3, reps = '10', peso_objetivo, descanso_seg = 90, notas, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene fases.` };
    const r = rutBuscarRutina(rutinas, rutina);
    if (!r) return { error: `No encontré la rutina "${rutina}".`, rutinas_de_esta_fase: rutinas.map(x => x.nombre) };
    const e = await rutBuscarEjercicio(ejercicio);
    if (!e) return { error: `"${ejercicio}" no está en la galería. Solo puedo añadir ejercicios que ya existan; búscalos con buscar_ejercicios.` };

    const ejs = (await entDb.ejerciciosDeRutinas([r.id]))[r.id] || [];
    if (ejs.some(x => x.ejercicio_id === e.id)) {
      return { error: `${e.nombre} ya está en "${r.nombre}". Si quieres cambiarle series o reps, usa editar_ejercicio_de_rutina.` };
    }
    const orden = ejs.length + 1;
    const detalle = `${series}×${reps}${peso_objetivo ? ` · ${peso_objetivo}` : ''} · ${descanso_seg}s de descanso${rutNotaVe(notas)}`;
    return rutProponer(
      `Añadir ${e.nombre} a "${r.nombre}" de ${c.nombre}`,
      detalle,
      () => entDb.agregarEjercicio({
        rutina_id: r.id, ejercicio_id: e.id, orden,
        series: Number(series) || 3,
        reps: String(reps || '10'),
        peso_objetivo: peso_objetivo || null,
        descanso_seg: Number(descanso_seg) || 90,
        notas: notas || null,
      }),
    );
  },

  async editar_ejercicio_de_rutina({ nombre, rutina, ejercicio, series, reps, peso_objetivo, descanso_seg, rir, notas, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene fases.` };
    const r = rutBuscarRutina(rutinas, rutina);
    if (!r) return { error: `No encontré la rutina "${rutina}".`, rutinas_de_esta_fase: rutinas.map(x => x.nombre) };
    const ejs = (await entDb.ejerciciosDeRutinas([r.id]))[r.id] || [];
    const e = await rutBuscarEjercicio(ejercicio);
    const re = e ? ejs.find(x => x.ejercicio_id === e.id) : null;
    if (!re) return { error: `"${ejercicio}" no está en "${r.nombre}".`, ejercicios_de_la_rutina: ejs.map(x => x.ejercicios?.nombre).filter(Boolean) };

    const row = {};
    const cambios = [];
    if (series != null)        { row.series = Number(series); cambios.push(`series ${re.series} → ${row.series}`); }
    if (reps != null)          { row.reps = String(reps); cambios.push(`reps ${re.reps} → ${row.reps}`); }
    if (peso_objetivo != null) { row.peso_objetivo = String(peso_objetivo); cambios.push(`peso ${re.peso_objetivo || '—'} → ${row.peso_objetivo}`); }
    if (descanso_seg != null)  { row.descanso_seg = Number(descanso_seg); cambios.push(`descanso ${re.descanso_seg}s → ${row.descanso_seg}s`); }
    if (rir != null)           { row.rir = Number(rir); cambios.push(`RIR ${re.rir ?? '—'} → ${row.rir}`); }
    if (notas != null)         { row.notas = String(notas); cambios.push(`sale a tu nombre: «${row.notas.trim()}»`); }
    if (!cambios.length) return { error: 'No me dijiste qué cambiar.' };

    return rutProponer(
      `Cambiar ${e.nombre} en "${r.nombre}" de ${c.nombre}`,
      cambios.join(' · '),
      () => entDb.actualizarRE(re.id, row, { origen: 'agente' }),
    );
  },

  async quitar_ejercicio_de_rutina({ nombre, rutina, ejercicio, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene fases.` };
    const r = rutBuscarRutina(rutinas, rutina);
    if (!r) return { error: `No encontré la rutina "${rutina}".` };
    const ejs = (await entDb.ejerciciosDeRutinas([r.id]))[r.id] || [];
    const e = await rutBuscarEjercicio(ejercicio);
    const re = e ? ejs.find(x => x.ejercicio_id === e.id) : null;
    if (!re) return { error: `"${ejercicio}" no está en "${r.nombre}".`, ejercicios_de_la_rutina: ejs.map(x => x.ejercicios?.nombre).filter(Boolean) };
    return rutProponer(
      `Quitar ${e.nombre} de "${r.nombre}" de ${c.nombre}`,
      `Estaba en ${re.series}×${re.reps}`,
      () => entDb.quitarRE(re.id),
    );
  },

  async editar_rutina({ nombre, rutina, nuevo_nombre, dia_semana, dias_semana,
                        agregar_dias, quitar_dias, duracion_min, fase,
                        bloque_complementario, opcional, descripcion, respaldo } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene fases.` };
    const r = rutBuscarRutina(rutinas, rutina);
    if (!r) return { error: `No encontré la rutina "${rutina}".`, rutinas_de_esta_fase: rutinas.map(x => x.nombre) };

    const row = {};
    const cambios = [];
    if (nuevo_nombre) { row.nombre = String(nuevo_nombre); cambios.push(`nombre "${r.nombre}" → "${row.nombre}"`); }
    // Bloque complementario (va el mismo día que la fuerza, debajo) y opcional
    // (lo hace si le da el tiempo: no cuenta como pendiente ni en el cumplimiento).
    const faltaSql = rutFaltaColumnaBloque(r, { bloque: bloque_complementario !== undefined, opcional: opcional !== undefined });
    if (faltaSql) return { error: faltaSql };
    const seraBloque = bloque_complementario !== undefined ? !!bloque_complementario : r.complementaria === true;
    if (opcional === true && !seraBloque) return { error: 'Solo un bloque complementario puede ser opcional. Manda también bloque_complementario: true.' };
    if (bloque_complementario !== undefined && !!bloque_complementario !== (r.complementaria === true)) {
      row.complementaria = !!bloque_complementario; row.dia_semana = null;
      cambios.push(row.complementaria ? 'pasa a bloque complementario (va el mismo día que la fuerza, debajo de ella)' : 'deja de ser bloque complementario');
      if (!row.complementaria && r.opcional === true && opcional === undefined) { row.opcional = false; cambios.push('deja de ser opcional'); }
    }
    if (opcional !== undefined && !!opcional !== (r.opcional === true)) {
      row.opcional = !!opcional;
      cambios.push(row.opcional ? 'queda OPCIONAL (si le da el tiempo; no cuenta como pendiente ni en su cumplimiento)' : 'deja de ser opcional (vuelve a contar)');
    }
    if (descripcion !== undefined && String(descripcion || '') !== String(r.descripcion || '')) {
      row.descripcion = String(descripcion || '').trim() || null;
      cambios.push(row.descripcion ? `descripción (la lee el cliente): «${row.descripcion}»` : 'sin descripción');
    }
    // Un bloque comparte el día con la fuerza: ni ocupa el día ni choca con quien lo ocupa.
    const ocupa = (d) => (seraBloque ? null : rutinas.find(x => x.id !== r.id && x.complementaria !== true && rutDiasDe(x).includes(d)));

    // `dias_semana` es lo que manda; `dia_semana` se acepta como sinónimo
    // porque es como se llamaba antes y como lo dice mucha gente ("ponla el
    // martes"). Los dos admiten uno o varios días.
    const pedido = dias_semana !== undefined ? dias_semana : dia_semana;
    if (pedido !== undefined) {
      if (pedido === null || pedido === '' || (Array.isArray(pedido) && !pedido.length)) {
        row.dias_semana = [];
        cambios.push('deja de tener días fijos');
      } else {
        const ds = rutDias(pedido);
        if (!ds.ok) return { error: ds.error };
        const choque = ds.dias
          .map(d => ({ d, otra: ocupa(d) }))
          .find(x => x.otra);
        if (choque) {
          return { error: `El ${entLabel(ENT_DIAS, choque.d)} ya lo ocupa "${choque.otra.nombre}". Quítaselo a esa primero, o elige otro día.` };
        }
        row.dias_semana = ds.dias;
        const antes = rutDiasTexto(r) || 'libre';
        cambios.push(`días ${antes} → ${ds.dias.map(d => entLabel(ENT_DIAS, d)).join(', ')}`);
      }
    }
    // Quitar y añadir días SUELTOS, sin repetir la lista entera. Es como se
    // habla de verdad: "quítale el martes", "ponla también el viernes". Con
    // solo `dias_semana` el agente tendría que recalcular la lista completa
    // cada vez, y basta que se equivoque una vez para borrarle un día al
    // cliente sin que nadie lo note.
    if (agregar_dias !== undefined || quitar_dias !== undefined) {
      if (row.dias_semana) {
        return { error: 'No mezcles: o me das la lista completa de días, o me dices cuáles quitar y cuáles añadir.' };
      }
      let dias = rutDiasDe(r).slice();

      if (quitar_dias !== undefined && quitar_dias !== null && quitar_dias !== '') {
        const q = rutDias(quitar_dias);
        if (!q.ok) return { error: q.error };
        const noTiene = q.dias.filter(d => !dias.includes(d));
        if (noTiene.length) {
          return { error: `"${r.nombre}" no está ${noTiene.map(d => 'el ' + entLabel(ENT_DIAS, d)).join(' ni ')}. Está ${rutDiasTexto(r) || 'sin días fijos'}.` };
        }
        dias = dias.filter(d => !q.dias.includes(d));
        cambios.push(`quita ${q.dias.map(d => entLabel(ENT_DIAS, d)).join(', ')}`);
      }

      if (agregar_dias !== undefined && agregar_dias !== null && agregar_dias !== '') {
        const g = rutDias(agregar_dias);
        if (!g.ok) return { error: g.error };
        const choque = g.dias
          .map(d => ({ d, otra: ocupa(d) }))
          .find(x => x.otra);
        if (choque) {
          return { error: `El ${entLabel(ENT_DIAS, choque.d)} ya lo ocupa "${choque.otra.nombre}". Quítaselo a esa primero, o elige otro día.` };
        }
        const yaEsta = g.dias.filter(d => dias.includes(d));
        if (yaEsta.length === g.dias.length) {
          return { error: `"${r.nombre}" ya está ${g.dias.map(d => 'el ' + entLabel(ENT_DIAS, d)).join(' y ')}. No hay nada que cambiar.` };
        }
        dias = [...new Set([...dias, ...g.dias])];
        cambios.push(`añade ${g.dias.map(d => entLabel(ENT_DIAS, d)).join(', ')}`);
      }

      row.dias_semana = dias.sort(rutOrdenDias);
      cambios.push(`queda ${row.dias_semana.map(d => entLabel(ENT_DIAS, d)).join(', ') || 'sin días fijos'}`);
    }

    if (duracion_min != null) { row.duracion_estimada_min = Number(duracion_min); cambios.push(`duración → ${row.duracion_estimada_min} min`); }
    // Plan B: de respaldo = sin días; el cliente la hace cuando no puede la de siempre.
    if (respaldo === true || respaldo === false) {
      if (typeof rpInstalado === 'function' && !rpInstalado(r)) return { error: 'Falta correr migraciones/rutina-respaldo.sql para marcar rutinas de respaldo.' };
      row.respaldo = respaldo;
      if (respaldo) { row.dias_semana = []; row.dia_semana = null; row.complementaria = false; }
      cambios.push(respaldo ? 'queda DE RESPALDO (Plan B): sin días; el cliente la ve en «Otra rutina»' : 'deja de ser de respaldo');
    }
    if (!cambios.length) return { error: 'No me dijiste qué cambiar de la rutina.' };

    // Si algún día nuevo no está entre los días de la fase, el calendario lo
    // mostraría sin que la fase lo declare. Se avisa, no se bloquea.
    const fuera = (row.dias_semana || []).filter(d => !(f.dias_semana || []).includes(d));
    const aviso = fuera.length
      ? `Ojo: la fase "${f.nombre}" no tiene ${fuera.map(d => entLabel(ENT_DIAS, d)).join(', ')} entre sus días. Quizá también quieras cambiar los días de la fase.`
      : null;

    const res = rutProponer(`Cambiar la rutina "${r.nombre}" de ${c.nombre}`, cambios.join(' · '),
      () => entDb.actualizarRutina(r.id, { ...row, updated_at: new Date().toISOString() }));
    return aviso ? { ...res, aviso } : res;
  },

  async editar_dias_de_fase({ nombre, dias, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene fases.` };
    const lista = Array.isArray(dias) ? dias : String(dias || '').split(/[,\s]+/);
    const codigos = lista.map(rutDia).filter(Boolean);
    if (!codigos.length) return { error: 'No entendí los días. Dímelos como lunes, miércoles, viernes.' };
    const unicos = [...new Set(codigos)];
    const antes = (f.dias_semana || []).map(d => entLabel(ENT_DIAS, d)).join(', ') || 'ninguno';
    return rutProponer(
      `Cambiar los días de la fase "${f.nombre}" de ${c.nombre}`,
      `${antes} → ${unicos.map(d => entLabel(ENT_DIAS, d)).join(', ')}`,
      () => entDb.actualizarFase(f.id, { dias_semana: unicos, updated_at: new Date().toISOString() }),
    );
  },

  async duplicar_rutina({ nombre, rutina, nuevo_nombre, dia_semana, dias_semana, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const { fase: f, rutinas } = await rutContexto(c, fase);
    if (!f) return { error: `${c.nombre} no tiene fases.` };
    const r = rutBuscarRutina(rutinas, rutina);
    if (!r) return { error: `No encontré la rutina "${rutina}".` };
    const pedido = dias_semana !== undefined ? dias_semana : dia_semana;
    const ds = (pedido === undefined || pedido === null || pedido === '') ? null : rutDias(pedido);
    if (ds && !ds.ok) return { error: ds.error };
    const d = ds ? ds.dias : null;
    return rutProponer(
      `Duplicar "${r.nombre}" de ${c.nombre}`,
      `${nuevo_nombre ? `se llamará "${nuevo_nombre}"` : 'copia con los mismos ejercicios'}${d ? ` · ${d.map(x => entLabel(ENT_DIAS, x)).join(', ')}` : ''}`,
      async () => {
        const nueva = await entDb.duplicarRutina(r.id);
        if (!nueva) throw new Error('La copia no se creó');
        const row = {};
        if (nuevo_nombre) row.nombre = String(nuevo_nombre);
        if (d) row.dias_semana = d;
        if (Object.keys(row).length) await entDb.actualizarRutina(nueva, row);
      },
    );
  },

  // ---- Crear: una rutina entera y un ciclo nuevo ----
  // Todo se valida ANTES de proponer: cada ejercicio tiene que estar en la
  // galería (si uno no está, no se propone nada y se dice cuál), los días se
  // entienden o se pregunta, y lo que «No le sirve» a este cliente se frena.
  // La tarjeta muestra la rutina completa para revisarla antes de aplicar.
  async crear_rutina({ nombre, fase, nombre_rutina, dias_semana, tipo_sesion = 'fuerza', notas_coach, partes = [], usar_aunque_no_le_sirva = false,
                       bloque_complementario = false, opcional = false, descripcion } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    if (!nombre_rutina || !String(nombre_rutina).trim()) return { error: 'Falta el nombre de la rutina.' };
    if (!Array.isArray(partes) || !partes.length) return { error: 'Faltan los ejercicios: manda las partes (calentamiento, fuerza…) con sus ejercicios.' };
    // El ciclo: uno que ya existe, o uno que propusiste crear en esta misma conversación.
    const pendiente = fase ? _rut.ciclosPendientes.find(x => x.clienteId === c.id && normalizeName(x.nombre) === normalizeName(fase)) : null;
    let faseReal = null, rutinas = [];
    if (!pendiente) {
      const ctx = await rutContexto(c, fase);
      if (!ctx.fase) return { error: `${c.nombre} no tiene ciclos. Créalo primero con crear_ciclo.` };
      if (fase && normalizeName(ctx.fase.nombre).indexOf(normalizeName(fase)) < 0) return { error: `No encontré el ciclo "${fase}" de ${c.nombre}.`, ciclos: ctx.fases.map(f => f.nombre) };
      faseReal = ctx.fase; rutinas = ctx.rutinas;
    }
    if (rutinas.some(r => normalizeName(r.nombre) === normalizeName(nombre_rutina))) return { error: `Ya hay una rutina "${nombre_rutina}" en "${faseReal.nombre}". Usa otro nombre o edita esa.` };
    // Opcional = bloque complementario que no cuenta: va con la fuerza del día, debajo.
    const esBloque = !!bloque_complementario || !!opcional;
    const faltaSql = rutFaltaColumnaBloque(rutinas[0] || (_ent.rutinasCache || [])[0], { bloque: esBloque, opcional: !!opcional });
    if (faltaSql) return { error: faltaSql };
    let dias = [];
    if (dias_semana !== undefined && dias_semana !== null && dias_semana !== '') {
      const ds = rutDias(dias_semana);
      if (!ds.ok) return { error: ds.error };
      dias = ds.dias;
    }
    // Cada ejercicio, contra la galería.
    const faltan = [], noSirven = [], filas = [];
    const vistos = new Set();
    for (const [i, parte] of partes.entries()) {
      const lista = Array.isArray(parte?.ejercicios) ? parte.ejercicios : [];
      if (!lista.length) return { error: `La parte ${i + 1}${parte?.titulo ? ` («${parte.titulo}»)` : ''} no tiene ejercicios.` };
      for (const x of lista) {
        const e = await rutBuscarEjercicio(x?.ejercicio);
        if (!e) { faltan.push(String(x?.ejercicio || '(sin nombre)')); continue; }
        if (vistos.has(e.id)) return { error: `${e.nombre} está dos veces. Quita uno.` };
        vistos.add(e.id);
        if (!usar_aunque_no_le_sirva && window.nsTiene && nsTiene(c.id, e.id)) noSirven.push(e.nombre);
        filas.push({ parte: i, e, series: Number(x.series) || 3, reps: String(x.reps ?? '10'), descanso_seg: x.descanso_seg != null ? Number(x.descanso_seg) : 90, peso_objetivo: x.peso_objetivo || null, rir: x.rir != null ? Number(x.rir) : null, notas: x.notas || null });
      }
    }
    if (faltan.length) return { error: `Estos no están en la galería: ${faltan.join(', ')}. No propuse nada. Búscalos con buscar_ejercicios y usa los que sí existen.` };
    if (noSirven.length) return { error: `A ${c.nombre} no le sirven: ${noSirven.join(', ')} (lo marcó el coach). Cámbialos, o pregúntale al coach y vuelve a llamar con usar_aunque_no_le_sirva: true.` };
    if (filas.length > 25) return { error: 'Son más de 25 ejercicios. Una rutina tan larga casi nunca tiene sentido: revísala.' };

    const diasTxt = dias.length ? dias.map(d => entLabel(ENT_DIAS, d)).join(', ') : 'sin día fijo';
    const lineas = partes.map((parte, i) => {
      const bl = parte.bloque && ['superserie', 'circuito'].includes(parte.bloque.tipo) ? ` (${parte.bloque.tipo}${parte.bloque.vueltas ? `, ${parte.bloque.vueltas} vueltas` : ''})` : '';
      const ejs = filas.filter(f => f.parte === i).map(f => `${entNombres(f.e).grande} ${f.series}×${f.reps}${f.peso_objetivo ? ` · ${f.peso_objetivo}` : ''}${rutNotaVe(f.notas)}`).join(' · ');
      return `${parte.titulo || `Parte ${i + 1}`}${bl}: ${ejs}`;
    });
    const destino = pendiente ? `${pendiente.nombre} (ciclo nuevo)` : faseReal.nombre;
    const queEs = opcional ? 'el bloque OPCIONAL' : esBloque ? 'el bloque complementario' : 'la rutina';
    const pie = [
      opcional ? 'Opcional: le sale cada día debajo de su fuerza; si no lo hace, no queda pendiente ni baja su cumplimiento.' : esBloque ? 'Bloque complementario: va el mismo día que la fuerza, debajo de ella.' : null,
      descripcion ? `Lo que lee el cliente: «${String(descripcion).trim()}»` : null,
    ].filter(Boolean);
    return rutProponer(
      `Crear ${queEs} "${nombre_rutina}" para ${c.nombre} · ${destino} · ${diasTxt}`,
      [...lineas, ...pie].join('\n'),
      async () => {
        const fid = pendiente ? (pendiente.faseId || (await entDb.fases(c.id)).find(f => normalizeName(f.nombre) === normalizeName(pendiente.nombre))?.id) : faseReal.id;
        if (!fid) throw new Error(`No encontré el ciclo "${destino}": aplica primero su creación.`);
        const hermanas = await entDb.rutinasDeFase(fid);
        const r = await entDb.crearRutina({
          nombre: String(nombre_rutina).trim(), fase_id: fid, cliente_id: c.id, dia_orden: hermanas.length + 1,
          tipo_sesion: tipo_sesion || 'fuerza', notas_coach: notas_coach || null, dias_semana: dias, dia_semana: null,
          ...(descripcion ? { descripcion: String(descripcion).trim() } : {}),
          ...(esBloque ? { complementaria: true } : {}), ...(opcional ? { opcional: true } : {}),
        });
        if (!r) throw new Error('La rutina no se creó');
        let orden = 0, ordenBloque = 0;
        for (const [i, parte] of partes.entries()) {
          let bloqueId = null;
          if (parte.bloque && ['superserie', 'circuito'].includes(parte.bloque.tipo)) {
            const b = await entDb.crearBloque({ rutina_id: r.id, tipo: parte.bloque.tipo, nombre: parte.titulo || null, orden: ++ordenBloque,
              vueltas: Number(parte.bloque.vueltas) || 1, descanso_seg: parte.bloque.descanso_seg != null ? Number(parte.bloque.descanso_seg) : null });
            bloqueId = b?.id || null;
          }
          for (const f of filas.filter(x => x.parte === i)) {
            const ok = await entDb.agregarEjercicio({ rutina_id: r.id, ejercicio_id: f.e.id, orden: ++orden, bloque_id: bloqueId,
              series: f.series, reps: f.reps, descanso_seg: f.descanso_seg, peso_objetivo: f.peso_objetivo, rir: f.rir, notas: f.notas });
            if (!ok) throw new Error(`No se pudo añadir ${f.e.nombre}`);
          }
        }
      },
    );
  },

  async crear_ciclo({ nombre, nombre_ciclo, semanas = 4, fecha_inicio, dias_semana, objetivo, copiar_rutinas_de } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    if (!nombre_ciclo || !String(nombre_ciclo).trim()) return { error: 'Falta el nombre del ciclo (por ejemplo «Ciclo 20»).' };
    const n = Number(semanas);
    if (!Number.isInteger(n) || n < 1 || n > 16) return { error: 'Las semanas van de 1 a 16.' };
    const fases = await entDb.fases(c.id);
    if (fases.some(f => normalizeName(f.nombre) === normalizeName(nombre_ciclo))) return { error: `${c.nombre} ya tiene un ciclo "${nombre_ciclo}".` };
    // Sin fecha: el día después de que termina el último ciclo (o el próximo lunes).
    let inicio = fecha_inicio ? String(fecha_inicio).slice(0, 10) : null;
    if (inicio && !/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return { error: 'La fecha de inicio va como AAAA-MM-DD.' };
    if (!inicio) {
      const fins = fases.map(f => (typeof entFechaFin === 'function' ? entFechaFin(f) : null)).filter(Boolean).sort();
      const base = fins.length ? new Date(`${fins[fins.length - 1]}T12:00:00`) : new Date();
      base.setDate(base.getDate() + 1);
      if (!fins.length) while (base.getDay() !== 1) base.setDate(base.getDate() + 1);
      inicio = base.toISOString().slice(0, 10);
    }
    let dias = null;
    if (dias_semana !== undefined && dias_semana !== null && dias_semana !== '') {
      const ds = rutDias(dias_semana);
      if (!ds.ok) return { error: ds.error };
      dias = ds.dias;
    }
    let origen = null, copiar = [];
    if (copiar_rutinas_de) {
      const ctx = await rutContexto(c, copiar_rutinas_de);
      if (!ctx.fase || normalizeName(ctx.fase.nombre).indexOf(normalizeName(copiar_rutinas_de)) < 0) return { error: `No encontré el ciclo "${copiar_rutinas_de}" para copiar sus rutinas.`, ciclos: fases.map(f => f.nombre) };
      origen = ctx.fase; copiar = ctx.rutinas.filter(r => !r.archivada);
    }
    const reg = { clienteId: c.id, nombre: String(nombre_ciclo).trim(), faseId: null };
    _rut.ciclosPendientes.push(reg);
    // Primer ciclo sin días dichos: los de su ficha («Su ficha dice que entrena…»).
    const diasFicha = !fases.length && Array.isArray(c.dias_entreno) && c.dias_entreno.length ? c.dias_entreno : null;
    const diasTxt = dias ? dias.map(d => entLabel(ENT_DIAS, d)).join(', ') : (fases.length ? 'los mismos días' : diasFicha ? `los de su ficha: ${diasFicha.map(d => entLabel(ENT_DIAS, d)).join(', ')}` : 'sin días');
    return rutProponer(
      `Crear el ciclo "${reg.nombre}" para ${c.nombre}`,
      `${n} semana${n === 1 ? '' : 's'} · empieza el ${inicio} · ${diasTxt}${objetivo ? ` · ${objetivo}` : ''}${copiar.length ? `\nCopia las rutinas de ${origen.nombre}: ${copiar.map(r => r.nombre).join(', ')}` : ''}`,
      async () => {
        const dDias = dias || (fases.length ? (fases[fases.length - 1].dias_semana || []) : (diasFicha || []));
        const f = await entDb.crearFase({ nombre: reg.nombre, semanas: n, fecha_inicio: inicio, dias_semana: dDias, objetivo: objetivo || null,
          estado: 'borrador', cliente_id: c.id, orden: fases.length + 1, updated_at: new Date().toISOString() });
        if (!f) throw new Error('El ciclo no se creó');
        reg.faseId = f.id;
        for (const r of copiar) await entDb.copiarRutina(r.id, f.id, null);
      },
    );
  },

  // ---- Alternativas y variantes ----
  async alternativas_de_ejercicio({ nombre, rutina, ejercicio, filtro, fase } = {}) {
    const x = await rutResolverRutina({ nombre, rutina, fase });
    if (x.error) return x;
    const re = rutBuscarRE(x.ejs, ejercicio);
    if (!re) return { error: `"${ejercicio}" no está en "${x.r.nombre}".`, ejercicios_de_la_rutina: x.ejs.map(e => entNombres(e.ejercicios || {}).grande) };
    await entDb.ejercicios();
    const src = (_ent.ejercicios || []).find(e => e.id === re.ejercicio_id) || re.ejercicios || {};
    let lista = altCandidatos(src, _ent.ejercicios || []);
    if (filtro) {
      const f = { sin_peso: { carga: 'sin_peso' }, con_peso: { carga: 'con_peso' }, facil: { nivel: 'facil' }, dificil: { nivel: 'dificil' }, casa: { lugar: 'casa' }, gym: { lugar: 'gym' } }[filtro] || {};
      const antes = _alt.filtros; _alt.filtros = f; _alt.q = '';
      lista = lista.filter(altPasaFiltros);
      _alt.filtros = antes;
    }
    const hechos = x.cliente ? await altCargarHechos(x.cliente.id) : null;
    const enRutina = new Set(x.ejs.map(e => e.ejercicio_id));
    return {
      rutina: x.r.nombre,
      cliente: x.cliente?.nombre || null,
      lugar_de_entreno: x.cliente?.lugar_entreno || null,
      lesion_actual: x.cliente?.lesion_actual || null,
      restricciones: x.cliente?.restricciones_lesiones || null,
      sale: { ejercicio: entNombres(src).grande, en_espanol: entNombres(src).chico || null, posicion: x.ejs.indexOf(re) + 1,
        prescripcion: rutPrescripcion(re), equipo: altEquipoTexto(src) || null, musculos: (src.musculos_primarios || []).join(', ') || null },
      alternativas: lista.slice(0, 15).map(a => ({
        ejercicio: entNombres(a.e).grande,
        en_espanol: entNombres(a.e).chico || null,
        por_que_se_parece: a.porque.join(', '),
        equipo: altEquipoTexto(a.e) || 'sin equipo',
        con_peso: altConCarga(a.e),
        dificultad: a.dif < 0 ? 'más fácil' : a.dif > 0 ? 'más difícil' : 'parecida',
        a_un_lado: !!a.e.unilateral,
        lugar: (a.e.lugar || []).join(', ') || null,
        ya_en_la_rutina: enRutina.has(a.e.id),
        veces_que_lo_hizo: hechos && hechos.get(a.e.id) ? hechos.get(a.e.id).size : 0,
        tiene_video: !!(a.e.video_fuente && a.e.video_fuente !== 'ninguno'),
      })),
      total_parecidos: lista.length,
    };
  },

  async mostrar_opciones_de_sustitucion({ nombre, rutina, ejercicio, opciones = [], fase } = {}) {
    const x = await rutResolverRutina({ nombre, rutina, fase });
    if (x.error) return x;
    const re = rutBuscarRE(x.ejs, ejercicio);
    if (!re) return { error: `"${ejercicio}" no está en "${x.r.nombre}".` };
    const malas = [], buenas = [];
    for (const o of (opciones || []).slice(0, 5)) {
      const e = await rutBuscarEjercicio(o.ejercicio);
      if (!e) malas.push(o.ejercicio); else if (e.id !== re.ejercicio_id) buenas.push({ ...o, e });
    }
    if (buenas.length < 2) return { error: 'Necesito al menos 2 opciones que estén en la galería.', no_estan_en_la_galeria: malas };
    rutTarjeta({ clase: 'opciones', rutina: x.r.nombre, reId: re.id, bloque: re.bloque_id || null, sale: re.ejercicios || {}, opciones: buenas });
    return {
      estado: 'OPCIONES EN PANTALLA — el coach elige una tocándola; tú no propongas la sustitución',
      opciones_mostradas: buenas.length,
      ...(malas.length ? { no_estan_en_la_galeria: malas } : {}),
    };
  },

  async sustituir_ejercicio({ nombre, rutina, ejercicio, por, fase, ...pres } = {}) {
    const x = await rutResolverRutina({ nombre, rutina, fase });
    if (x.error) return x;
    const re = rutBuscarRE(x.ejs, ejercicio);
    if (!re) return { error: `"${ejercicio}" no está en "${x.r.nombre}".`, ejercicios_de_la_rutina: x.ejs.map(e => entNombres(e.ejercicios || {}).grande) };
    const e = await rutBuscarEjercicio(por);
    if (!e) return { error: `"${por}" no está en la galería. Búscalo con alternativas_de_ejercicio o buscar_ejercicios.` };
    if (e.id === re.ejercicio_id) return { error: 'Es el mismo ejercicio.' };
    const row = { ejercicio_id: e.id, ...rutFilaDe(pres) };
    return rutProponer(
      `Cambiar ${entNombres(re.ejercicios || {}).grande} por ${entNombres(e).grande} en "${x.r.nombre}"`,
      ['mismo lugar' + (re.bloque_id ? ' y circuito' : ''), rutPrescripcion(pres)].filter(Boolean).join(' · '),
      () => entDb.actualizarRE(re.id, row, { origen: 'agente' }).then(ok => { if (ok === false) throw new Error('No se guardó'); }),
    );
  },

  async proponer_variante_de_rutina({ nombre, rutina, tipo, titulo, explicacion, ejercicios = [], fase } = {}) {
    const x = await rutResolverRutina({ nombre, rutina, fase });
    if (x.error) return x;
    if (!x.ejs.length) return { error: `"${x.r.nombre}" no tiene ejercicios.` };
    const porPos = new Map((ejercicios || []).map(f => [Number(f.posicion), f]));
    const faltan = x.ejs.map((_, i) => i + 1).filter(n => !porPos.has(n));
    if (faltan.length) return { error: `Faltan las posiciones ${faltan.join(', ')}: la variante lleva TODAS las de la rutina, en el mismo orden (si una no cambia, repítela igual).` };
    const filas = [], malas = [];
    for (let i = 0; i < x.ejs.length; i++) {
      const re = x.ejs[i], f = porPos.get(i + 1);
      const e = await rutBuscarEjercicio(f.ejercicio);
      if (!e) { malas.push(f.ejercicio); continue; }
      const antesPres = Object.fromEntries(RUT_CAMPOS_RE.map(k => [k, re[k] ?? null]));
      const nueva = { ...antesPres, ...Object.fromEntries(RUT_CAMPOS_RE.filter(k => f[k] != null).map(k => [k, f[k]])) };
      const cambiaEj = e.id !== re.ejercicio_id;
      const cambiaPres = RUT_CAMPOS_RE.some(k => String(nueva[k] ?? '') !== String(antesPres[k] ?? ''));
      filas.push({ posicion: i + 1, reId: re.id, e, antes: re.ejercicios || {}, cambiaEj, cambia: cambiaEj || cambiaPres, por_que: cambiaEj ? (f.por_que || '') : '', ...nueva });
    }
    if (malas.length) return { error: 'Estos no están en la galería: ' + malas.join(', ') + '. Búscalos con alternativas_de_ejercicio.' };
    if (!filas.some(f => f.cambia)) return { error: 'La variante quedó igual a la rutina actual: no hay nada que proponer.' };
    rutTarjeta({ clase: 'variante', rutina: x.r.nombre, rutinaId: x.r.id, tipo: tipo || 'nueva', titulo: titulo || `${x.r.nombre} · ${tipo || 'variante'}`, explicacion, filas });
    return {
      estado: 'VARIANTE EN PANTALLA — el coach elige "Reemplazar la actual" o "Guardar como rutina nueva"; no está guardada',
      posiciones: filas.length,
      cambian: filas.filter(f => f.cambia).length,
    };
  },

  // ---- Eventos: lo del calendario que no es una rutina ----
  // "agrégale natación lunes y miércoles", "ponle medición de peso el viernes
  // de la semana 1 y la 4", "quítale el fútbol". Son la mitad de las frases
  // que uno le dice al planificar y hasta ahora no tenían dónde caer.
  async ver_eventos({ nombre, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const eventos = await evtDb.lista(c.id);
    if (eventos === null) return { error: 'La tabla de eventos no está instalada todavía (falta correr carga/migracion-eventos.sql).' };
    const fases = await entDb.fases(c.id);
    const porId = Object.fromEntries(fases.map(f => [f.id, f]));
    // Lo del ciclo abierto en pantalla (o el que nombre), más lo de un solo
    // día sin ciclo. Los ciclos anteriores no se mezclan: confunden («hay dos
    // Pilates») y no se tocan salvo que el coach los nombre.
    const { fase: f } = await rutContexto(c, fase);
    const delCiclo = f ? eventos.filter(ev => ev.fase_id === f.id || !ev.fase_id) : eventos;
    const otros = eventos.length - delCiclo.length;
    return {
      cliente: c.nombre,
      ciclo: f ? f.nombre : null,
      ...(otros ? { en_otros_ciclos: `${otros} evento(s) más en otros ciclos (no se muestran; pide ese ciclo con "fase" si el coach lo nombra)` } : {}),
      eventos: delCiclo.map(ev => ({
        titulo: ev.titulo,
        tipo: ev.tipo,
        cuando: ev.fecha
          ? `el ${ev.fecha}`
          : `${(ev.dias_semana || []).map(d => entLabel(ENT_DIAS, d)).join(', ')}${ev.semanas?.length ? ` · solo semanas ${ev.semanas.join(', ')}` : ' · todas las semanas'}`,
        fase: porId[ev.fase_id]?.nombre || null,
        hora: ev.hora || null,
        detalle: ev.detalle || null,
        dias_en_que_cae: evtFechasDe(ev, porId[ev.fase_id]).length,
        lo_ve_el_cliente: ev.visible_cliente == null ? 'lo que diga la fase' : (ev.visible_cliente ? 'sí' : 'no'),
      })),
    };
  },

  async agregar_evento({ nombre, titulo, tipo, dias, fecha, semanas, hora, detalle, fase } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    if (!titulo) return { error: '¿Qué evento? Necesito un título, por ejemplo "Natación".' };
    const { fase: f } = await rutContexto(c, fase);

    const codigos = dias
      ? [...new Set((Array.isArray(dias) ? dias : String(dias).split(/[,\s]+/)).map(rutDia).filter(Boolean))]
      : [];
    if (!codigos.length && !fecha) {
      return { error: 'Dime cuándo: unos días de la semana ("lunes y miércoles") o una fecha concreta.' };
    }
    // Repetir necesita un rango, y el rango lo pone la fase. Sin fase, lo
    // único honesto es pedir una fecha en vez de crear algo que no se pintaría.
    if (codigos.length && !f) {
      return { error: `${c.nombre} no tiene ninguna fase, y sin fase no hay semanas sobre las que repetir. Créale una fase, o dime una fecha concreta.` };
    }

    const nums = semanas
      ? (Array.isArray(semanas) ? semanas : String(semanas).split(/[,\s]+/)).map(Number).filter(n => n > 0)
      : [];
    const t = ['actividad', 'medidas', 'peso', 'fotos', 'medicion', 'cita', 'nota', 'descanso'].includes(tipo) ? tipo : 'actividad';

    const cuando = codigos.length
      ? `${codigos.map(d => entLabel(ENT_DIAS, d)).join(', ')}${nums.length ? ` · semanas ${nums.join(', ')}` : ' · todas las semanas'} de "${f.nombre}"`
      : `el ${fecha}`;

    return rutProponer(
      `Añadir "${titulo}" al calendario de ${c.nombre}`,
      `${evtLabel(t)} · ${cuando}${hora ? ` · ${hora}` : ''}`,
      async () => {
        const creado = await evtDb.crear({
          cliente_id: c.id,
          fase_id: codigos.length ? f.id : (f?.id || null),
          tipo: t, titulo: String(titulo),
          detalle: detalle ? String(detalle) : null,
          hora: hora || null,
          fecha: codigos.length ? null : String(fecha),
          dias_semana: codigos,
          semanas: nums.length ? nums : null,
          visible_cliente: null,        // hereda de la fase: nada se publica solo
        });
        if (!creado) throw new Error('El evento no se creó');
      },
    );
  },

  // Quitar un evento. Si el mismo nombre está en varios ciclos (lo normal al
  // copiar un ciclo al siguiente), manda el ciclo que el coach tiene abierto
  // (o el que nombre): no se le pregunta lo obvio. Dentro de ese ciclo, si
  // hay varios con ese nombre, se quitan todos los de ese ciclo, salvo que
  // diga días o fecha para quedarse con uno.
  async quitar_evento({ nombre, titulo, fase, dias, fecha } = {}) {
    const c = await rutCliente(nombre);
    if (!c) return rutSinCliente(nombre);
    const eventos = await evtDb.lista(c.id);
    if (eventos === null) return { error: 'La tabla de eventos no está instalada todavía.' };
    const buscado = normalizeName(String(titulo || ''));
    if (!buscado) return { error: '¿Cuál evento?' };
    let encontrados = eventos.filter(ev => normalizeName(ev.titulo).includes(buscado));
    if (!encontrados.length) {
      return { error: `No encontré ningún evento que se llame "${titulo}".`, eventos_del_cliente: [...new Set(eventos.map(e => e.titulo))] };
    }
    const fases = await entDb.fases(c.id);
    const nomFase = (id) => fases.find(f => f.id === id)?.nombre || 'sin ciclo';
    // 1. El ciclo: el nombrado, o el abierto en pantalla, o el activo.
    if (encontrados.some(e => e.fase_id) && new Set(encontrados.map(e => e.fase_id)).size > 1) {
      const { fase: f } = await rutContexto(c, fase);
      const enEse = f ? encontrados.filter(e => e.fase_id === f.id) : [];
      if (enEse.length) encontrados = enEse;
    }
    // 2. Días o fecha, si los dio.
    const codigos = dias ? [...new Set((Array.isArray(dias) ? dias : String(dias).split(/[,\s]+/)).map(rutDia).filter(Boolean))] : [];
    if (fecha) { const x = encontrados.filter(e => String(e.fecha || '').slice(0, 10) === String(fecha)); if (x.length) encontrados = x; }
    if (codigos.length) { const x = encontrados.filter(e => codigos.every(d => (e.dias_semana || []).includes(d))); if (x.length) encontrados = x; }
    const cuando = (ev) => ev.fecha ? `el ${ev.fecha}` : `${(ev.dias_semana || []).map(d => entLabel(ENT_DIAS, d)).join(', ')}`;
    const ciclos = [...new Set(encontrados.map(e => nomFase(e.fase_id)))].join(', ');
    return rutProponer(
      encontrados.length === 1 ? `Quitar "${encontrados[0].titulo}" del calendario de ${c.nombre}` : `Quitar ${encontrados.length} eventos "${encontrados[0].titulo}" del calendario de ${c.nombre}`,
      `${ciclos} · ${encontrados.map(cuando).join(' · ')}`,
      async () => { for (const ev of encontrados) { if (!(await evtDb.borrar(ev.id))) throw new Error('No se pudo borrar'); } },
    );
  },
};

const RUT_ETIQUETAS = {
  plan_del_cliente: 'Mirando su plan',
  ver_rutina: 'Abriendo la rutina',
  rutina_abierta: 'Mirando la rutina abierta',
  buscar_ejercicios: 'Buscando en la galería',
  cobertura_del_plan: 'Cruzando el plan con la galería',
  pesos_registrados: 'Leyendo lo que ha levantado',
  agregar_ejercicio_a_rutina: 'Preparando un ejercicio nuevo',
  editar_ejercicio_de_rutina: 'Preparando un cambio',
  quitar_ejercicio_de_rutina: 'Preparando una eliminación',
  editar_rutina: 'Preparando un cambio de rutina',
  editar_dias_de_fase: 'Preparando los días de la fase',
  duplicar_rutina: 'Preparando una copia',
  crear_rutina: 'Armando la rutina',
  crear_ciclo: 'Preparando el ciclo nuevo',
  alternativas_de_ejercicio: 'Buscando alternativas en la galería',
  mostrar_opciones_de_sustitucion: 'Preparando las opciones',
  sustituir_ejercicio: 'Preparando el cambio',
  proponer_variante_de_rutina: 'Armando la variante',
  ver_eventos: 'Mirando su calendario',
  revisar_calendario: 'Revisando su semana',
  agregar_evento: 'Preparando un evento',
  quitar_evento: 'Preparando quitar un evento',
};

// =====================================================
// EL PANEL
// =====================================================
window.rutPreguntar = async (textoDirecto) => {
  const input = $('#rut-input');
  const pregunta = (textoDirecto ?? input?.value ?? '').trim();
  if (!_rut.chat) _rut.chat = asisEstadoNuevo('rutinas');
  if (!pregunta || _rut.chat.trabajando) return;
  if (input) input.value = '';

  const ch = _rut.chat;
  ch.error = null;
  ch.trabajando = true;
  ch.paso = 'Pensando';
  // Dónde está el coach, fijado al empezar: si cambiara a mitad de la
  // conversación, cambiaría su primer mensaje y se perdería la caché.
  if (!ch.mensajes.length) ch.pantalla = rutPantalla();
  ch.mensajes.push({ role: 'user', content: pregunta });
  ch.visible.push({ rol: 'coach', texto: pregunta });
  ch.visible.push({ rol: 'asistente', texto: '', herramientas: [] });
  rutPintar();

  const turno = ch.visible[ch.visible.length - 1];
  ch.secuencial = !!_rut.global;
  try {
    await asisMotor(ch, {
      perfil: 'rutinas',
      herramientas: RUT_HERRAMIENTAS,
      etiquetas: RUT_ETIQUETAS,
      alRepintar: rutPintar,
    });
  } catch (e) {
    ch.error = e?.message || String(e);
    turno.texto = turno.texto || '';
  }
  ch.trabajando = false;
  ch.paso = '';
  rutPintar();
};

window.rutLimpiar = () => {
  _rut.chat = asisEstadoNuevo('rutinas');
  _rut.propuestas = [];
  _rut.ciclosPendientes = [];
  rutPintar();
};

window.rutNivel = (nivel) => {
  if (!NIVELES_IA[nivel]) return;
  if (!_rut.chat) _rut.chat = asisEstadoNuevo('rutinas');
  _rut.chat.nivel = nivel;
  guardarNivelIa('rutinas', nivel);
  rutPintar();
};

window.rutToggle = () => {
  _rut.abierto = !_rut.abierto;
  if (!_rut.chat) _rut.chat = asisEstadoNuevo('rutinas');
  rutPintar();
  if (_rut.abierto) setTimeout(() => $('#rut-input')?.focus(), 80);
};

window.rutTeclado = (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); rutPreguntar(); }
};

function rutPropuestasHTML() {
  if (!_rut.propuestas.length) return '';
  return `
    <div class="rut-propuestas">
      <div class="flex items-center justify-between gap-2 flex-wrap mb-2">
        <div class="font-bold text-sm text-slate-900">
          ✋ ${_rut.propuestas.length} cambio${_rut.propuestas.length === 1 ? '' : 's'} sin aplicar
        </div>
        <div class="flex gap-1">
          <button class="btn btn-secondary btn-sm" onclick="rutDescartar()" ${_rut.aplicando ? 'disabled' : ''}>Descartar</button>
          <button class="btn btn-primary btn-sm" onclick="rutAplicar()" ${_rut.aplicando ? 'disabled' : ''}>
            ${_rut.aplicando ? 'Aplicando…' : 'Aplicar todo'}
          </button>
        </div>
      </div>
      <div class="flex flex-col gap-1">
        ${_rut.propuestas.map(p => `
          <div class="rut-propuesta">
            <div class="min-w-0">
              <div class="text-sm font-medium text-slate-800">${escapeHtml(p.descripcion)}</div>
              ${p.detalle ? `<div class="text-xs text-slate-500" style="white-space:pre-line">${escapeHtml(p.detalle)}</div>` : ''}
            </div>
            <button class="btn btn-ghost btn-sm flex-shrink-0" onclick="rutQuitarPropuesta(${p.id})" title="Quitar de la lista">✕</button>
          </div>`).join('')}
      </div>
      <div class="text-[11px] text-slate-500 mt-2">
        Nada de esto está guardado todavía. Revísalo y pulsa <strong>Aplicar todo</strong>.
      </div>
    </div>`;
}

function rutHiloHTML() {
  const ch = _rut.chat;
  if (!ch || !ch.visible.length) {
    return `
      <div class="py-4">
        <div class="text-xs text-slate-500 mb-2">
          ${rutAbierta()
            ? 'Ya sabe qué rutina tienes abierta, de quién es y cómo va. Pregúntale o pídele cambios; te los deja'
            : _ent?.subtab === 'calendario'
            ? 'Cuádrale la semana escribiendo, en vez de arrastrar. Los cambios te los deja'
            : 'Pregúntale sobre el plan de este cliente, o pídele cambios. Los cambios te los deja'}
          <strong>propuestos</strong>: nada se guarda sin que tú lo apruebes.
        </div>
        <div class="flex flex-col gap-1.5">
          ${rutEjemplos().map(e => `
            <button class="asis-ejemplo" onclick="rutPreguntar(${JSON.stringify(e).replace(/"/g, '&quot;')})">${escapeHtml(e)}</button>
          `).join('')}
        </div>
      </div>`;
  }
  return ch.visible.map(m => m.rol === 'coach' ? `
    <div class="flex justify-end mb-3">
      <div class="asis-burbuja asis-coach">${asisFormato(m.texto)}</div>
    </div>` : `
    <div class="flex justify-start mb-3">
      <div class="asis-burbuja asis-ia">
        ${(m.herramientas || []).length ? `
          <div class="flex flex-wrap gap-1 mb-2">
            ${[...new Set(m.herramientas)].map(h => `<span class="asis-paso">${escapeHtml(h)}</span>`).join('')}
          </div>` : ''}
        ${m.texto ? asisFormato(m.texto) : ((m.tarjetas || []).length ? '' : '<span class="text-slate-400 text-xs">…</span>')}
        ${rutTarjetasHTML(m)}
      </div>
    </div>`).join('') + (ch.trabajando ? `
    <div class="flex justify-start mb-3">
      <div class="asis-burbuja asis-ia text-slate-500 text-xs">
        <span class="asis-latido"></span> ${escapeHtml(ch.paso || 'Pensando')}…
      </div>
    </div>` : '') + (ch.error ? `
    <div class="card border-l-4 border-red-400 mt-2">
      <div class="font-bold text-slate-800 text-sm mb-1">No pude responder</div>
      <p class="text-xs text-slate-600">${escapeHtml(ch.error)}</p>
    </div>` : '');
}

function rutPintar() {
  const caja = $('#rut-panel');
  if (!caja) return;
  caja.innerHTML = rutPanelHTML();
  const hilo = $('#rut-hilo');
  if (hilo) hilo.scrollTop = hilo.scrollHeight;
}

// El cliente abierto aún no tiene ciclos (la pantalla de «no tiene ciclos todavía»).
function rutSinCiclos() {
  try { return !!(_ent && _ent.clienteId && !_ent.faseId && !rutAbierta()); } catch (e) { return false; }
}

function rutPanelHTML() {
  const ch = _rut.chat;
  const pendientes = _rut.propuestas.length;
  // Cerrado no se muestra: el agente general (botón «Agente», arriba) hace lo
  // mismo, con las mismas herramientas de rutinas.
  if (!_rut.abierto) return '';
  if (!_rut.abierto) {
    // Cerrado se ve como un cuadro de texto: un toque y ya estás escribiendo
    // (se abre la conversación con el cursor puesto).
    const ejemplo = rutAbierta() ? 'Escríbele al agente sobre esta rutina: «cambia la sentadilla por prensa», «¿le falta algún patrón?»'
      : rutSinCiclos() ? 'Escríbele al agente: «crea el Ciclo 1 de 4 semanas, lunes, miércoles y viernes, con un Upper y un Lower»'
      : _ent?.subtab === 'calendario' ? 'Escríbele al agente: «pon el Upper lunes, miércoles y viernes»'
      : 'Escríbele al agente: «arma un Push parecido al de Camilo, lunes y jueves»';
    return `
      <button class="rut-abrir rut-escribir" data-rut-abrir onclick="rutToggle()" aria-label="Escribirle al agente de rutinas">
        <svg class="rut-escribir-ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>
        <span class="rut-escribir-txt">${escapeHtml(ejemplo)}</span>
        ${pendientes ? `<span class="tag tag-yellow">${pendientes} sin aplicar</span>` : ''}
        <span class="rut-escribir-btn">Escribir</span>
      </button>`;
  }
  return `
    <div class="card rut-caja">
      <div class="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <div class="font-bold text-slate-900 text-sm">${_rut.global ? '💬 Agente · todos tus clientes' : !rutAbierta() && _ent?.subtab === 'calendario' ? '💬 Agente del calendario' : '💬 Agente de rutinas'}</div>
        <div class="flex gap-1">
          <button class="btn btn-ghost btn-sm" onclick="abrirGuiaAgente('ent')"
                  title="${(_settings.guia_entrenamiento || '').trim() ? 'Está usando tu guía de entrenamiento. Tócalo para cambiarla.' : 'Dile cómo armas tú las rutinas: criterios, preferencias, tope de ejercicios…'}">
            ${(_settings.guia_entrenamiento || '').trim() ? '⚙️ Tu guía ✓' : '⚙️ Cómo trabaja'}
          </button>
          <button class="btn btn-ghost btn-sm" onclick="rutLimpiar()">Nueva conversación</button>
          ${_rut.global ? '' : '<button class="btn btn-ghost btn-sm" onclick="rutToggle()">Cerrar ✕</button>'}
        </div>
      </div>
      ${rutPropuestasHTML()}
      ${rutAbierta() ? `
        <div class="rut-variantes" data-rut-variantes>
          <button class="rut-var-btn rut-var-ej" data-cambiar-solo-ejercicios onclick="entCambiarEjercicios()">⇄ Cambiar solo los ejercicios</button>
          <span>Variante de esta rutina:</span>
          ${Object.entries(RUT_VARIANTES).map(([k, v]) => `<button class="rut-var-btn" data-variante="${k}" onclick="rutVariante('${k}')" ${ch?.trabajando ? 'disabled' : ''}>${v[0]}</button>`).join('')}
        </div>` : ''}
      <div id="rut-hilo" class="asis-hilo" style="max-height:42vh">${rutHiloHTML()}</div>
      <div class="flex gap-2 items-end mt-3">
        <textarea id="rut-input" rows="2" class="resize-none"
                  placeholder="${_rut.global ? 'Ej: a Juan y a Ale agrégales Rodilla Recovery como Plan B — o: ponle a Amalia y a Mauro la medición de peso los viernes'
                    : rutAbierta()
                    ? 'Ej: agrégale fondos, 3×10 — o: ¿le falta algún patrón a esta rutina?'
                    : _ent?.subtab === 'calendario'
                    ? 'Ej: quítale el martes al Lower — o: pon el Upper lunes, miércoles y viernes'
                    : 'Ej: agrégale fondos al Push, 3×10 — o: ¿qué pesos ha movido en sentadilla?'}"
                  onkeydown="rutTeclado(event)" ${ch?.trabajando ? 'disabled' : ''}></textarea>
        <button class="btn btn-primary flex-shrink-0" onclick="rutPreguntar()" ${ch?.trabajando ? 'disabled' : ''}>
          ${ch?.trabajando ? '…' : 'Preguntar'}
        </button>
      </div>
      <div class="mt-3">
        ${selectorNivelHTML('rutinas', ch?.nivel || nivelIaGuardado('rutinas'), 'rutNivel')}
        <div class="text-[11px] text-slate-400 mt-1.5" data-rut-estimado>Pasa el mouse sobre cada nivel para ver qué puede hacer aquí y cuánto cuesta. Para crear rutinas conviene <b>Profundo</b>.</div>
        <div class="text-[11px] text-slate-400 mt-1 text-right">${ch ? asisGastoHTML(ch) : ''}</div>
      </div>
    </div>`;
}

// Se engancha en la sección Entrenamiento: entVistaClientes lo pinta después
// del contenido, solo cuando hay un cliente abierto.
// El Asistente (varios clientes) y el panel de Entrenamiento (un cliente)
// llevan cada uno su conversación y sus cambios sin aplicar: no se mezclan.
window.rutUsarModo = (global) => {
  const k = global ? 'global' : 'local';
  if ((_rut.modoChat || 'local') === k) { _rut.global = global; return; }
  const guardar = { chat: _rut.chat, propuestas: _rut.propuestas, ciclosPendientes: _rut.ciclosPendientes, abierto: _rut.abierto };
  _rut[_rut.modoChat === 'global' ? 'estadoGlobal' : 'estadoLocal'] = guardar;
  const otro = _rut[global ? 'estadoGlobal' : 'estadoLocal'] || { chat: null, propuestas: [], ciclosPendientes: [], abierto: false };
  Object.assign(_rut, otro);
  _rut.modoChat = k;
  _rut.global = global;
  _rut.clienteActual = null;
};
window.rutMontarPanel = () => {
  rutUsarModo(false);
  const hueco = $('#rut-panel');
  if (hueco) rutPintar();
};
