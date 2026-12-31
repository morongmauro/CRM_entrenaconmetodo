// =====================================================
// CICLOS · cuándo empieza y termina el de cada cliente
// =====================================================
// En Entrenamiento, la pestaña «Ciclos»: una fila por cliente activo con su
// ciclo vigente (fechas, semana en la que va, días que le quedan), el que
// sigue, y una línea de tiempo con hoy marcado. Arriba, y también en Inicio,
// un aviso cuando hay que estar pendiente:
//   · un ciclo termina en 7 días o menos y no hay uno nuevo armado;
//   · ya terminó y no tiene ciclo nuevo;
//   · el ciclo vigente (o el que arranca en menos de 7 días) no está
//     enviado: el cliente no lo ve en su app.
//
// Solo lee. Carga DESPUÉS de entrenamiento.js (usa _ent, entVerCliente y
// evtSumarDias).
// =====================================================

const CIC_AVISO_DIAS = 7;       // «próximo a vencer»
const CIC_URGENTE_DIAS = 3;     // y ya urgente

const cicDias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
const cicFin = (f) => evtSumarDias(f.fecha_inicio, faseDias(f, 4) - 1);
const cicFecha = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return `${d} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][m - 1]}`;
};
const cicNombre = (f) => String(f?.nombre || 'Ciclo').replace(/\bcycle\b/i, 'Ciclo');

async function cicDatos() {
  const [clis, fasesR] = await Promise.all([
    db.clientes.list(),
    sb.from('fases').select('*'),
  ]);
  const activos = (clis || []).filter(c => String(c.estado || 'activo').toLowerCase() === 'activo');
  const porCli = new Map(activos.map(c => [c.id, []]));
  (fasesR.data || []).forEach(f => { if (porCli.has(f.cliente_id) && f.estado !== 'archivada') porCli.get(f.cliente_id).push(f); });
  const filas = activos.map(c => ({ cliente: c, ...cicEstado(porCli.get(c.id) || [], fmt.hoy()) }));
  try { await cicRutinas(filas); } catch (e) { /* sin rutinas: la lista sale igual, sin el detalle */ }
  return filas;
}

// ── Rutinas de cada ciclo ────────────────────────────────────────────────
// Para el ciclo que va (o el último, si ya venció) y el que sigue: qué rutinas
// tiene, cuántos ejercicios lleva cada una y si es igual a una del ciclo
// anterior (mismos ejercicios). Un ciclo nuevo cuyas rutinas son todas
// iguales a las del anterior se marca: puede que falte cambiarlo.
// Tipo de rutina: fuerza principal, Plan B (de respaldo) o complementaria
// (bloques, cardio, movilidad, descanso activo).
const CIC_CATS = [['principal', 'Fuerza principal'], ['b', 'Plan B'], ['comp', 'Complementarias']];
function cicCategoria(r) {
  if (r && r.respaldo === true) return 'b';
  if (r && (r.complementaria === true || ['cardio', 'movilidad', 'descanso_activo'].includes(r.tipo_sesion))) return 'comp';
  return 'principal';
}
const cicTandas = (xs, n = 80) => { const out = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
async function cicRutinas(filas) {
  const anteriorDe = (f, x) => { if (!x) return null; const i = f.fases.findIndex(y => y.id === x.id); return i > 0 ? f.fases[i - 1] : null; };
  filas.forEach(f => {
    if (!f.fases) return;
    f.base = f.actual || f.ultima || null;            // el ciclo que se revisa
    f.previo = anteriorDe(f, f.base);
  });
  const faseIds = [...new Set(filas.flatMap(f => [f.base, f.previo, f.siguiente].filter(Boolean).map(x => x.id)))];
  if (!faseIds.length) return;
  const rutinas = [];
  for (const t of cicTandas(faseIds)) {
    // Todas las columnas: así no depende de que exista una u otra (archivada).
    const { data } = await sb.from('rutinas').select('*').in('fase_id', t);
    rutinas.push(...(data || []).filter(x => !x.archivada));
  }
  const ejs = {};
  for (const t of cicTandas(rutinas.map(x => x.id))) {
    let desde = 0;
    for (;;) {
      const { data } = await sb.from('rutina_ejercicios').select('rutina_id, ejercicio_id').in('rutina_id', t).order('id').range(desde, desde + 999);
      (data || []).forEach(x => (ejs[x.rutina_id] ||= []).push(x.ejercicio_id));
      if (!data || data.length < 1000) break;
      desde += 1000;
    }
  }
  const firma = (id) => (ejs[id] || []).slice().sort().join(',');
  const deFase = (fid) => rutinas.filter(x => x.fase_id === fid).sort((a, b) => (a.dia_orden || 0) - (b.dia_orden || 0) || String(a.nombre).localeCompare(String(b.nombre)))
    .map(x => ({ id: x.id, nombre: x.nombre, n: (ejs[x.id] || []).length, firma: firma(x.id), cat: cicCategoria(x) }));
  // Se compara cada tipo con su tipo: la fuerza principal con la principal,
  // el Plan B con el Plan B y las complementarias con las complementarias.
  // «Sin cambio» = la fuerza principal quedó igual (si no tiene, todas).
  const comparar = (nuevas, viejas) => {
    const porCat = {};
    CIC_CATS.forEach(([cat]) => {
      const nv = nuevas.filter(x => x.cat === cat), vj = viejas.filter(x => x.cat === cat);
      const libres = vj.map(v => v.firma);
      nv.forEach(x => { const i = x.n && libres.length ? libres.indexOf(x.firma) : -1; x.igual = i >= 0; if (i >= 0) libres.splice(i, 1); });
      const llenas = nv.filter(x => x.n);
      if (nv.length) porCat[cat] = { n: llenas.length, iguales: llenas.filter(x => x.igual).length, antes: vj.length };
    });
    nuevas.porCat = porCat;
    const base = nuevas.some(x => x.cat === 'principal') ? nuevas.filter(x => x.cat === 'principal') : nuevas;
    const viejasBase = nuevas.some(x => x.cat === 'principal') ? viejas.filter(x => x.cat === 'principal') : viejas;
    return base.length > 0 && viejasBase.length > 0 && base.every(x => x.igual);
  };
  filas.forEach(f => {
    if (!f.base) return;
    f.rutinas = deFase(f.base.id);
    f.vacias = f.rutinas.filter(x => !x.n).length;
    f.sinCambio = f.previo ? comparar(f.rutinas, deFase(f.previo.id)) : false;
    f.porCat = f.rutinas.porCat || null;
    if (f.siguiente) {
      f.rutinasSig = deFase(f.siguiente.id);
      f.sigSinCambio = comparar(f.rutinasSig, f.rutinas.map(x => ({ ...x })));
      f.vaciasSig = f.rutinasSig.filter(x => !x.n).length;
    }
  });
}

// Las rutinas de un ciclo en chips: nombre y cuántos ejercicios; vacía en
// rojo, igual a la del ciclo anterior en ámbar.
function cicChipsRutinas(lista, etiqueta, conAnterior = true) {
  if (!lista) return '';
  if (!lista.length) return `<div class="mt-2 text-[11px] font-bold" style="color:${CIC_TONO.rojo.tinta}">${etiqueta}: sin rutinas</div>`;
  // Tres grupos, cada uno en su línea: cambiaron, sin cambio y vacías.
  const chip = (x, t) => `<span class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold" style="background:${t.fondo};color:${t.tinta}" data-rutina-estado="${!x.n ? 'vacia' : x.igual ? 'igual' : 'ok'}">${escapeHtml(String(x.nombre || 'Rutina'))}${x.n ? ` · ${x.n} ej.` : ''}</span>`;
  const grupo = (titulo, xs, t, attr) => xs.length ? `<div class="flex flex-wrap items-center gap-1 mt-1" ${attr}>
      <span class="text-[11px] font-bold mr-1" style="color:${t.tinta}">${titulo} (${xs.length})</span>${xs.map(x => chip(x, t)).join('')}</div>` : '';
  const vacias = lista.filter(x => !x.n), iguales = lista.filter(x => x.n && x.igual), nuevas = lista.filter(x => x.n && !x.igual);
  return `<div class="mt-2" data-rutinas-ciclo>
    <div class="text-[11px] font-bold text-slate-500">${etiqueta}</div>
    ${grupo(conAnterior ? 'Cambiaron' : 'Rutinas', nuevas, CIC_TONO.ok, 'data-rutinas-cambiaron')}
    ${grupo('Sin cambio', iguales, CIC_TONO.ambar, 'data-rutinas-sin-cambio')}
    ${grupo('Vacías', vacias, CIC_TONO.rojo, 'data-rutinas-vacias-cli')}
  </div>`;
}

// El estado de un cliente: qué ciclo va, cuál sigue y qué tan urgente es.
// tono: rojo (actuar ya) · ambar (esta semana) · ok · gris (sin datos).
function cicEstado(fases, hoy) {
  const conFecha = fases.filter(f => f.fecha_inicio).map(f => ({ ...f, fin: cicFin(f) }))
    .sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio) || (a.orden || 0) - (b.orden || 0));
  if (!fases.length) return { tono: 'gris', orden: 5, texto: 'Sin ciclos todavía' };
  if (!conFecha.length) return { tono: 'gris', orden: 5, texto: 'Sus ciclos no tienen fecha de inicio' };

  const actuales = conFecha.filter(f => f.fecha_inicio <= hoy && f.fin >= hoy);
  const actual = actuales.length ? actuales[actuales.length - 1] : null;
  const siguiente = conFecha.find(f => f.fecha_inicio > hoy && (!actual || f.id !== actual.id)) || null;
  const ultima = [...conFecha].reverse().find(f => f.fin < hoy) || null;
  const base = { actual, siguiente, ultima, fases: conFecha };

  if (actual) {
    const quedan = cicDias(hoy, actual.fin);
    const semana = Math.min(Number(actual.semanas) || 4, Math.floor(cicDias(actual.fecha_inicio, hoy) / 7) + 1);
    const enviado = !!actual.visible_cliente;
    const r = { ...base, quedan, semana };
    const enDias = quedan === 0 ? 'hoy' : quedan === 1 ? 'mañana' : `en ${quedan} días`;
    if (!siguiente && quedan <= CIC_AVISO_DIAS) {
      return { ...r, tono: quedan <= CIC_URGENTE_DIAS ? 'rojo' : 'ambar', orden: quedan <= CIC_URGENTE_DIAS ? 0 : 2,
        texto: `Termina ${enDias} y no hay ciclo siguiente`, accion: 'Arma el siguiente' };
    }
    if (!enviado) {
      return { ...r, tono: 'rojo', orden: 1, texto: 'El ciclo que va no está enviado: no lo ve en su app', accion: 'Envíaselo' };
    }
    if (siguiente && !siguiente.visible_cliente && cicDias(hoy, siguiente.fecha_inicio) <= CIC_AVISO_DIAS) {
      return { ...r, tono: 'ambar', orden: 3, texto: `${cicNombre(siguiente)} arranca el ${cicFecha(siguiente.fecha_inicio)} y no está enviado`, accion: 'Envíaselo' };
    }
    return { ...r, tono: 'ok', orden: 4, texto: siguiente ? `Al día · después sigue ${cicNombre(siguiente)}` : `Al día · termina ${enDias}` };
  }
  if (siguiente) {
    const faltan = cicDias(hoy, siguiente.fecha_inicio);
    const sinEnviar = !siguiente.visible_cliente;
    return { ...base, faltan, tono: faltan <= CIC_AVISO_DIAS && sinEnviar ? 'ambar' : 'gris', orden: faltan <= CIC_AVISO_DIAS && sinEnviar ? 2 : 4,
      texto: `Sin ciclo ahora · ${cicNombre(siguiente)} arranca el ${cicFecha(siguiente.fecha_inicio)}${sinEnviar ? ' (sin enviar)' : ''}`,
      accion: sinEnviar ? 'Envíaselo' : null };
  }
  const hace = ultima ? cicDias(ultima.fin, hoy) : null;
  return { ...base, hace, tono: 'rojo', orden: 0,
    texto: ultima ? `Su ciclo terminó hace ${hace} ${hace === 1 ? 'día' : 'días'} y no tiene uno nuevo` : 'Sin ciclo vigente',
    accion: 'Arma el siguiente' };
}

const CIC_TONO = {
  rojo:  { punto: '#D9442B', fondo: '#FDECE8', tinta: '#A3301B' },
  ambar: { punto: '#E8A317', fondo: '#FDF4DF', tinta: '#8A5A00' },
  ok:    { punto: '#46965A', fondo: '#E9F4EC', tinta: '#2F6B3E' },
  gris:  { punto: '#A0A4AB', fondo: '#F1F2F4', tinta: '#5F6670' },
};

// El aviso de arriba (Entrenamiento e Inicio). Vacío si no hay nada.
window.cicAviso = async (idCaja) => {
  const caja = document.getElementById(idCaja);
  if (!caja) return;
  try {
    const filas = await cicDatos();
    const rojos = filas.filter(f => f.tono === 'rojo'), ambar = filas.filter(f => f.tono === 'ambar');
    if (!rojos.length && !ambar.length) { caja.innerHTML = ''; return; }
    const nombres = [...rojos, ...ambar].slice(0, 3).map(f => escapeHtml(String(f.cliente.nombre).split(' ')[0])).join(', ');
    const resto = rojos.length + ambar.length - 3;
    caja.innerHTML = `
      <button type="button" data-aviso-ciclos onclick="cicIr()" class="w-full text-left rounded-2xl border p-3 mb-4 flex items-center gap-3"
              style="background:${rojos.length ? CIC_TONO.rojo.fondo : CIC_TONO.ambar.fondo};border-color:${rojos.length ? '#F5C7BD' : '#F3DFAE'}">
        <span class="text-xl">🗓️</span>
        <span class="flex-1 min-w-0">
          <span class="block font-bold text-sm" style="color:${rojos.length ? CIC_TONO.rojo.tinta : CIC_TONO.ambar.tinta}">
            ${rojos.length + ambar.length} ${rojos.length + ambar.length === 1 ? 'ciclo necesita' : 'ciclos necesitan'} tu atención
          </span>
          <span class="block text-xs text-slate-600 truncate">${nombres}${resto > 0 ? ` y ${resto} más` : ''} · terminan pronto, ya terminaron o no están enviados</span>
        </span>
        <span class="text-xs font-bold text-slate-700 whitespace-nowrap">Ver ciclos →</span>
      </button>`;
  } catch (e) { caja.innerHTML = ''; }
};

window.cicIr = () => {
  _ent.tab = 'ciclos'; _ent.clienteId = null;
  if (typeof navigate === 'function' && _currentView !== 'entrenamiento') navigate('entrenamiento'); else routes.entrenamiento();
};

// La línea de tiempo de un cliente: 4 semanas atrás y 6 adelante, con hoy.
function cicLinea(f, hoy) {
  const desde = evtSumarDias(hoy, -28), hasta = evtSumarDias(hoy, 42), total = cicDias(desde, hasta);
  const pos = (iso) => Math.max(0, Math.min(100, (cicDias(desde, iso) / total) * 100));
  const tramos = (f.fases || []).filter(x => x.fin >= desde && x.fecha_inicio <= hasta).map(x => {
    const a = pos(x.fecha_inicio), b = pos(evtSumarDias(x.fin, 1));
    const esActual = f.actual && x.id === f.actual.id;
    const color = esActual ? '#5F6670' : x.fecha_inicio > hoy ? '#AEB3BA' : '#D3D6DB';
    return `<div title="${escapeHtml(cicNombre(x))} · ${cicFecha(x.fecha_inicio)} → ${cicFecha(x.fin)}${x.visible_cliente ? '' : ' · sin enviar'}"
      style="position:absolute;top:0;bottom:0;left:${a}%;width:${Math.max(1, b - a)}%;border-radius:6px;
             background:${x.visible_cliente ? color : `repeating-linear-gradient(135deg, ${color} 0 5px, ${color}88 5px 9px)`};
             box-shadow:inset 0 0 0 1px rgba(255,255,255,.9)"></div>`;
  }).join('');
  return `<div class="relative" style="height:12px;border-radius:6px;background:#F1F2F4" data-linea-ciclo>
      ${tramos}
      <div style="position:absolute;top:-4px;bottom:-4px;left:${pos(hoy)}%;width:2px;background:#1D1D1F;border-radius:2px" title="Hoy"></div>
    </div>`;
}

// Debajo de los días: las rutinas para revisar de un vistazo.
//   · Ciclo igual al anterior: el que va (o el que sigue) tiene las mismas
//     rutinas, con los mismos ejercicios, que el ciclo de antes.
function cicResumen(filas, hoy) {
  const ir = (f) => `<button type="button" class="hj-row cic-f" onclick="_ent.tab='clientes'; entVerCliente('${f.cliente.id}'); routes.entrenamiento()">
      <span class="m"><b>${escapeHtml(f.cliente.nombre)}</b><small>${f._det}</small></span></button>`;
  // Toda rutina con los mismos ejercicios que en el ciclo anterior, aunque
  // el resto haya cambiado: «2 de 4 sin cambio en Ciclo 5».
  const nIg = (xs) => (xs || []).filter(x => x.n && x.igual).length;
  const iguales = filas.filter(f => (f.actual && f.previo && nIg(f.rutinas)) || (f.siguiente && nIg(f.rutinasSig)))
    .map(f => {
      const partes = [];
      if (f.actual && f.previo && nIg(f.rutinas)) partes.push(`${nIg(f.rutinas) === f.rutinas.length ? 'todas' : `${nIg(f.rutinas)} de ${f.rutinas.length}`} en ${escapeHtml(cicNombre(f.actual))}`);
      if (f.siguiente && nIg(f.rutinasSig)) partes.push(`${nIg(f.rutinasSig) === f.rutinasSig.length ? 'todas' : `${nIg(f.rutinasSig)} de ${f.rutinasSig.length}`} en ${escapeHtml(cicNombre(f.siguiente))}`);
      return { ...f, _det: partes.join(' · ') };
    });
  const nVac = (n) => `${n} vacía${n === 1 ? '' : 's'}`;
  // Un ciclo sin ninguna rutina también cuenta: es lo mismo que tenerlas vacías.
  const sinRut = (f) => f.actual && f.rutinas && !f.rutinas.length;
  const sinRutSig = (f) => f.siguiente && f.rutinasSig && !f.rutinasSig.length;
  const vacias = filas.filter(f => f.vacias > 0 || f.vaciasSig > 0 || sinRut(f) || sinRutSig(f))
    .map(f => ({ ...f, _det: [sinRut(f) ? 'el que va sin rutinas' : f.vacias ? `${nVac(f.vacias)} en el que va` : null,
      sinRutSig(f) ? 'el que sigue sin rutinas' : f.vaciasSig ? `${nVac(f.vaciasSig)} en el que sigue` : null].filter(Boolean).join(' · ') }));
  const caja = (tono, titulo, nota, xs, attr) => `<div ${attr}><h5>${titulo} <i style="color:${xs.length ? CIC_TONO[tono].tinta : '#6E6A63'}">${xs.length}</i></h5>
      <small>${nota}</small>${xs.length ? xs.map(ir).join('') : '<p class="hj-nada">Nadie.</p>'}</div>`;
  return `<div class="cic-4" data-resumen-ciclos>
    ${caja('ambar', 'Rutinas sin cambio', 'Rutinas del ciclo nuevo con los mismos ejercicios que en el ciclo de antes.', iguales, 'data-ciclo-igual')}
    ${caja('rojo', 'Rutinas vacías', 'Ciclos sin rutinas o rutinas sin ningún ejercicio, en el que va o en el que sigue.', vacias, 'data-rutinas-vacias')}
  </div>`;
}

// ── Cuántos días le faltan a cada uno ────────────────────────────────────
// Una sola lista, del que está más cerca a vencer al que más le falta. Arriba
// los que ya vencieron; al final, quien todavía no tiene un ciclo andando.
const cicFaltan = (f) => (f.actual ? f.quedan : f.ultima && !f.siguiente ? -(f.hace || 0) : f.siguiente ? 5000 + (f.faltan || 0) : 9999);
const cicPorFaltan = (a, b) => cicFaltan(a) - cicFaltan(b) || String(a.cliente.nombre).localeCompare(String(b.cliente.nombre), 'es', { sensitivity: 'base' });
// En qué grupo cae: ya venció, vence pronto (7 días o menos), tiene tiempo, o
// no tiene un ciclo andando.
const cicGrupo = (f) => (f.actual ? (f.quedan <= CIC_AVISO_DIAS ? 'pronto' : 'tiempo') : f.ultima && !f.siguiente ? 'vencido' : 'sin');
const CIC_GRUPOS = [['todos', 'Todos'], ['vencido', 'Vencidos'], ['pronto', 'Vencen pronto'], ['tiempo', 'Con tiempo'], ['sin', 'Sin ciclo']];
// Se ordena tocando el título de la columna; al tocarlo otra vez, al revés.
const CIC_COLS = [['dias', 'Le faltan'], ['nombre', 'Cliente'], ['ciclo', 'Su ciclo'], ['fin', 'Cuándo termina'], ['sigue', 'El que sigue']];
const _cicL = { filas: [], ver: 'todos', col: 'dias', asc: true };
const cicSigue = (f) => (f.actual && !f.actual.visible_cliente ? 0 : !f.siguiente ? 1 : !f.siguiente.visible_cliente ? 2 : 3);
function cicOrdenada() {
  const { col, asc, ver } = _cicL, alfa = (a, b) => String(a.cliente.nombre).localeCompare(String(b.cliente.nombre), 'es', { sensitivity: 'base' });
  const fin = (f) => (f.actual ? f.actual.fin : f.ultima && !f.siguiente ? f.ultima.fin : f.siguiente ? `~${f.siguiente.fecha_inicio}` : '~~');
  const comp = { dias: cicPorFaltan, nombre: alfa, ciclo: (a, b) => (b.semana || 0) - (a.semana || 0) || cicPorFaltan(a, b), fin: (a, b) => (fin(a) < fin(b) ? -1 : fin(a) > fin(b) ? 1 : alfa(a, b)), sigue: (a, b) => cicSigue(a) - cicSigue(b) || cicPorFaltan(a, b) }[col];
  // Quien no tiene ciclo no tiene días ni fecha: siempre al final.
  const sin = (f) => (col === 'dias' || col === 'fin' ? cicGrupo(f) === 'sin' : false);
  return _cicL.filas.filter(f => ver === 'todos' || cicGrupo(f) === ver).sort((a, b) => sin(a) - sin(b) || (asc ? comp(a, b) : comp(b, a)));
}
window.cicOrdenar = (col) => { if (_cicL.col === col) _cicL.asc = !_cicL.asc; else { _cicL.col = col; _cicL.asc = true; } cicPintarDias(); };
window.cicFiltrar = (ver) => { _cicL.ver = ver; cicPintarDias(); };
function cicPintarDias() { const c = document.getElementById('cic-dias'); if (c) c.innerHTML = cicDiasHTML(); }
function cicDiasHTML() {
  const n = (k) => (k === 'todos' ? _cicL.filas.length : _cicL.filas.filter(f => cicGrupo(f) === k).length);
  return `<div class="cic-f0" role="group" aria-label="Ver">${CIC_GRUPOS.filter(([k]) => k === 'todos' || n(k) || _cicL.ver === k).map(([k, t]) => `<button type="button" data-cic-ver="${k}" aria-pressed="${_cicL.ver === k}" onclick="cicFiltrar('${k}')">${t} <i>${n(k)}</i></button>`).join('')}</div>
    <div class="cic-h" role="group" aria-label="Ordenar">${CIC_COLS.map(([k, t]) => `<button type="button" data-cic-orden="${k}" aria-pressed="${_cicL.col === k}" onclick="cicOrdenar('${k}')" title="Ordenar por ${t.toLowerCase()}">${t}<i>${_cicL.col === k ? (_cicL.asc ? '↑' : '↓') : '↕'}</i></button>`).join('')}</div>
    ${cicListaDias(cicOrdenada(), fmt.hoy())}`;
}
// Los que vencen el mismo día van juntos, con la fecha de título.
function cicTituloGrupo(f, hoy) {
  const g = cicGrupo(f);
  if (g !== 'pronto') return { vencido: 'Ya vencieron', tiempo: 'Con tiempo', sin: 'Sin ciclo' }[g];
  if (f.quedan === 0) return 'Vencen hoy';
  const d = new Date(`${String(f.actual.fin).slice(0, 10)}T12:00:00`);
  return `Vencen ${f.quedan === 1 ? 'mañana, ' : 'el '}${d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}`;
}
// La ventana de una fila: el ciclo que va, con lo que hizo en él.
viRegistrar('ciclo', (id) => {
  const f = _cicL.filas.find(x => x.cliente.id === id), a = f && (f.actual || f.ultima || f.siguiente); if (!a) return '';
  const rs = (f.rutinas || []).map(r => escapeHtml(r.nombre)), x = typeof rhAccion === 'function' ? rhAccion(f) : null;
  if (typeof asiDatos === 'function' && f.actual) asiDatos(id).then(d => {
    const c = document.querySelector(`.vi-caja [data-cic-prog="${id}"]`); if (!c || !d) return;
    const an = asiAnalizar(d, { faseId: a.id }), ses = (d.sesiones || []).filter(s => s.estado === 'completada' && String(s.fecha || '').slice(0, 10) >= String(a.fecha_inicio).slice(0, 10)).length;
    const est = typeof seEstadoEj === 'function' ? [...an.porEj].map(([k, e]) => { const v = prgVeces(d, k); return v.length ? seEstadoEj(e, prgPanorama(v)) : null; }).filter(Boolean).map(e => e[0]) : [];
    const suben = est.filter(t => /^(Récord|Subió)$/.test(t)).length, quietos = est.filter(t => /^Estancado$/.test(t)).length;
    c.innerHTML = viDatos([['Entrenos hechos', ses], est.length ? ['Sube en', `${suben} de ${est.length} ejercicios`] : null, quietos ? ['Estancados', `<span class="na">${quietos} ${quietos === 1 ? 'ejercicio' : 'ejercicios'}</span>`] : null]);
  }).catch(() => { /* sin progreso: quedan los demás datos */ });
  return `<h4>${escapeHtml(cicNombre(a))} de ${escapeHtml(f.cliente.nombre.split(' ')[0])}</h4><p>Del ${cicFecha(a.fecha_inicio)} al ${cicFecha(a.fin)}</p>
    <div data-cic-prog="${id}"></div>${viDatos([['Sus rutinas', rs.join(', ')], ['El que sigue', f.siguiente ? `${escapeHtml(cicNombre(f.siguiente))}, desde el ${cicFecha(f.siguiente.fecha_inicio)}${f.siguiente.visible_cliente ? '' : ' (sin enviar)'}` : f.actual || f.ultima ? '<span class="na">No tiene</span>' : '']])}
    <div class="vi-ac">${x ? `<button type="button" class="n" onclick="_ent.tab='clientes'; rhResolver('${id}','${x[0]}','${x[1]}')">${x[0] === 'armar' ? 'Armar el siguiente' : 'Enviárselo'}</button>` : ''}<button type="button" onclick="_ent.tab='clientes'; entVerCliente('${id}'); routes.entrenamiento()">Abrir sus rutinas</button></div>`;
});
function cicListaDias(filas, hoy) {
  const porFecha = _cicL.col === 'dias' || _cicL.col === 'fin'; let antes = '';
  const d = (n) => `${n === 1 ? 'día' : 'días'}`;
  return `<div class="cic-l" data-dias-ciclo>${filas.map(f => {
    const g = porFecha ? cicTituloGrupo(f, hoy) : '', titulo = g && g !== antes ? `<h5 class="cic-g" data-cic-grupo>${g}</h5>` : ''; antes = g;
    const a = f.actual, s = f.siguiente, u = f.ultima, listo = !!(s && s.visible_cliente);
    const venc = !a && !s && !!u;
    const tono = venc ? 'r' : !a ? 'g' : listo || f.quedan > CIC_AVISO_DIAS ? '' : f.quedan <= CIC_URGENTE_DIAS ? 'r' : 'n';
    const num = venc ? `<b>${f.hace}</b><small>${d(f.hace)} vencido</small>`
      : a ? (f.quedan === 0 ? '<b class="t">Hoy</b><small>termina</small>' : `<b>${f.quedan}</b><small>${f.quedan === 1 ? 'día le queda' : 'días le quedan'}</small>`)
        : '<b>—</b><small>sin ciclo</small>';
    const sub = a ? `${escapeHtml(cicNombre(a))}, semana ${f.semana} de ${Number(a.semanas) || 4}`
      : venc ? `${escapeHtml(cicNombre(u))} fue el último` : s ? `${escapeHtml(cicNombre(s))} es el primero` : 'Todavía no le has armado uno';
    const fin = a ? `Termina el ${cicFecha(a.fin)}` : venc ? `Terminó el ${cicFecha(u.fin)}` : s ? `Empieza el ${cicFecha(s.fecha_inicio)}` : '';
    // Un bloque por semana: las que pasaron, la que va (de color) y las que faltan.
    const nSem = a || venc ? Number((a || u).semanas) || 4 : 0, va = a ? f.semana : nSem + 1;
    const bloques = nSem ? `<i class="cic-sm" aria-hidden="true">${Array.from({ length: nSem }, (_, k) => `<u class="${k + 1 < va ? 'x' : k + 1 === va ? 'y' : ''}"></u>`).join('')}</i>` : '';
    const tag = a && !a.visible_cliente ? hjTag('El que va no está enviado', 'r')
      : s ? (listo ? hjTag(`${escapeHtml(cicNombre(s))} listo`, 'v') : hjTag(`${escapeHtml(cicNombre(s))} sin enviar`, 'n'))
        : !a && !venc ? hjTag('Ármale el primero', 'g') : hjTag('Sin el siguiente', tono === 'r' ? 'r' : tono === 'n' ? 'n' : 'g');
    const x = typeof rhAccion === 'function' ? rhAccion(f) : null;
    return `${titulo}<div class="cic-r ${tono}" data-dias-cliente="${f.cliente.id}" ${a || u || s ? `data-vi="ciclo:${f.cliente.id}" data-vi-espera="350"` : ''}>
      <button type="button" class="cic-ab" onclick="_ent.tab='clientes'; entVerCliente('${f.cliente.id}'); routes.entrenamiento()" title="Abrir sus rutinas">
        <span class="cic-n">${num}</span>
        <span class="cic-q">${typeof entAvatar === 'function' ? entAvatar(f.cliente.nombre) : ''}<b>${escapeHtml(f.cliente.nombre)}</b></span>
        <span class="cic-b">${bloques}<small>${sub}</small></span><span class="cic-fn">${fin}</span>
        <span class="cic-t">${tag}</span></button>
      <span class="cic-a">${x ? `<button type="button" class="hj-b c" onclick="_ent.tab='clientes'; rhResolver('${f.cliente.id}','${x[0]}','${x[1]}')">${x[0] === 'armar' ? 'Armar el siguiente' : 'Enviárselo'}</button>` : ''}</span>
    </div>`;
  }).join('') || '<p class="hj-nada">No hay nadie en este grupo.</p>'}</div>${filas.length ? '<p class="cic-lee">Cada bloque es una semana del ciclo. El de color es la semana en la que va.</p>' : ''}`;
}

// La pestaña «Ciclos».
window.cicVista = async () => {
  const body = $('#ent-body');
  if (!body) return;
  body.innerHTML = '<div class="hj"><div class="se"><p class="hj-nada">Leyendo los ciclos…</p></div></div>';
  const hoy = fmt.hoy();
  let filas;
  try { filas = await cicDatos(); } catch (e) { body.innerHTML = '<div class="card text-sm text-slate-500">No pude leer las fases.</div>'; return; }
  filas.sort(cicPorFaltan);
  const cuenta = (t) => filas.filter(f => f.tono === t).length;
  if (typeof rhVencen === 'function') rhVencen(filas);
  const r = cuenta('rojo'), am = cuenta('ambar'), ok = cuenta('ok');
  const frase = r || am ? `${[r ? `<b>${r}</b> para actuar ya` : '', am ? `<b>${am}</b> para esta semana` : ''].filter(Boolean).join(' y ')}. ${ok} al día.` : 'Todos los ciclos están al día.';

  body.innerHTML = `<div class="hj"><div class="se"><section class="se-s">
    ${`${hjCab('Cuántos días le faltan a cada uno', 'Todos tus clientes activos. Toca un título para ordenar')}${hjMsj([[frase]], 'data-hj-frase', '')}`}
    <div id="cic-dias">${(_cicL.filas = filas.slice(), cicDiasHTML())}</div></section><section class="se-s">
    ${hjCab('Rutinas por revisar', 'Las que repiten ejercicios y las que están vacías')}
    ${cicResumen(filas, hoy)}</section><section class="se-s"><details data-ciclos-detalle><summary class="cic-mas" style="color:#2752A8 !important">Ver el calendario y las rutinas de cada ciclo</summary>
    ${hjCab('Cuándo empieza y termina el de cada uno', `<span class="cic-ley"><span><i style="background:#5F6670"></i>el que va</span><span><i style="background:#AEB3BA"></i>el que sigue</span><span><i style="background:repeating-linear-gradient(135deg,#AEB3BA 0 5px,#fff 5px 9px)"></i>sin enviar</span><span><i style="width:2px;background:#1D1D1F"></i>hoy</span></span>`)}
    <div class="cic-2" data-lista-ciclos>
      ${filas.map(f => {
        const t = CIC_TONO[f.tono];
        const a = f.actual;
        const pct = a ? Math.round(Math.min(100, Math.max(0, (cicDias(a.fecha_inicio, hoy) + 1) / (faseDias(a, 4)) * 100))) : null;
        return `
        <button type="button" class="cic-c" data-ciclo-cliente="${f.cliente.id}" data-tono="${f.tono}"
                onclick="_ent.tab='clientes'; entVerCliente('${f.cliente.id}'); routes.entrenamiento()">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="font-bold text-slate-900 truncate">${escapeHtml(f.cliente.nombre)}</div>
              <div class="text-xs text-slate-500 mt-0.5">
                ${a ? `<b class="text-slate-700">${escapeHtml(cicNombre(a))}</b> · ${cicFecha(a.fecha_inicio)} → ${cicFecha(a.fin)} · semana ${f.semana} de ${Number(a.semanas) || 4}`
                    : f.ultima ? `Último: ${escapeHtml(cicNombre(f.ultima))} · terminó el ${cicFecha(f.ultima.fin)}` : 'Sin ciclo vigente'}
              </div>
            </div>
            <div class="text-right flex-shrink-0">
              ${a ? `<div class="text-lg font-extrabold leading-none" style="color:${f.tono === 'ok' ? '#1D1D1F' : t.tinta}">${f.quedan}</div>
                     <div class="text-[10px] text-slate-500">${f.quedan === 1 ? 'día queda' : 'días quedan'}</div>` : ''}
            </div>
          </div>
          ${a ? `<div class="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full rounded-full" style="width:${pct}%;background:${t.punto}"></div></div>` : ''}
          <div class="mt-2">${cicLinea(f, hoy)}</div>
          ${cicChipsRutinas(f.rutinas, f.actual ? `Rutinas del ciclo que va${f.previo ? ` (comparadas con ${escapeHtml(cicNombre(f.previo))})` : ''}` : 'Rutinas del último ciclo', !!f.previo)}
          ${f.siguiente ? cicChipsRutinas(f.rutinasSig, `Rutinas del que sigue (comparadas con ${escapeHtml(cicNombre(f.actual || f.ultima || {}))})`) : ''}
          <div class="mt-2 flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold" style="background:${t.fondo};color:${t.tinta}">
              <i style="width:7px;height:7px;border-radius:99px;background:${t.punto}"></i>${escapeHtml(f.texto)}</span>
            ${f.siguiente ? `<span class="text-[11px] text-slate-500 whitespace-nowrap">Sigue: ${escapeHtml(cicNombre(f.siguiente))} · ${cicFecha(f.siguiente.fecha_inicio)}${f.siguiente.visible_cliente ? ' ✓' : ''}</span>`
              : f.accion ? `<span class="text-[11px] font-bold text-slate-700 whitespace-nowrap">${f.accion} →</span>` : ''}
          </div>
        </button>`;
      }).join('') || '<p class="hj-nada">No hay clientes activos.</p>'}
    </div></details></section></div></div>`;
};

// Si Inicio ya se pintó antes de que cargara este archivo (pasa al abrir el
// CRM), el aviso se pinta ahora.
if (document.getElementById('cic-aviso-inicio')) cicAviso('cic-aviso-inicio');
