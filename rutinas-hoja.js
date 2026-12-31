// =====================================================
// RUTINAS · con la hoja de Seguimiento (hoja.js, hoja.css)
// =====================================================
// Lo que se ve en Rutinas; los datos y las acciones siguen en entrenamiento.js,
// ciclos-vencen.js y entreno-respaldo.js.
//   · La lista: quién necesita algo, y a la derecha cómo va el ciclo del que
//     tocas (entDetalleCliente). Doble clic en la fila abre sus rutinas.
//   · Un cliente: su ciclo arriba (con la frase que orienta) y debajo la
//     pestaña que mires. En «Rutinas», la lista y al lado la rutina con sus
//     ejercicios: foto, lo que hizo la última vez y cómo va.
// Elegir otra fila no vuelve a leer nada: solo cambia el detalle.
// Carga DESPUÉS de hoja.js, entrenamiento.js y ciclos-vencen.js.
// =====================================================

const _rh = { lista: null, sel: null, rut: null, prog: null, vencen: null };
const rhDia = { L: 'lunes', M: 'martes', X: 'miércoles', J: 'jueves', V: 'viernes', S: 'sábado', D: 'domingo' };
const rhLista = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] || '');
const rhMay = (t) => String(t || '').replace(/^./, z => z.toUpperCase());
const rhNom = (c) => escapeHtml(String(c.nombre || '').trim().split(/\s+/)[0]);
const rhDias = (n) => (n === 1 ? '1 día' : `${n} días`);
const rhFecha = (iso) => fmt.fechaCorta(String(iso).slice(0, 10));

// ── La barra de arriba ──────────────────────────────────────────────────
// Sin cliente: el título, el buscador y las pestañas. Con uno: su nombre.
function rhCabecera(cliente = null) {
  const caja = document.getElementById('ent-cabeza');
  if (!caja) return;
  if (cliente && !_ent.rutinaId) {
    const dias = (cliente.dias_entreno || []).length ? `Su ficha dice que entrena: ${cliente.dias_entreno.join(', ')}` : 'Sin días de entreno en su ficha';
    caja.innerHTML = `<div class="hj-h"><h2>Rutinas</h2>
      <span class="rh-chip">${entAvatar(cliente.nombre)}<b>${escapeHtml(cliente.nombre || 'Cliente')}</b><button type="button" class="hj-b c" data-ent-todos onclick="entVerCliente(null)" title="Volver a la lista de todos los clientes">Cambiar cliente</button></span>
      <span class="se-g">${cliente.objetivo ? `${escapeHtml(String(cliente.objetivo).replace(/\.\s*$/, ''))}. ` : ''}${dias}.</span>
      <button type="button" class="hj-b" data-ent-seg onclick="segIr('${cliente.id}')">Ver su seguimiento</button>
      <button type="button" class="hj-b n" data-ent-siguiente onclick="rhSiguiente()">Siguiente cliente</button>
      <button type="button" class="hj-b" data-ent-tab="ciclos" onclick="entTab('ciclos')" title="Cuántos días le faltan a cada cliente">Ciclos por vencer${_rh.vencen ? ` <i>${_rh.vencen}</i>` : ''}</button></div>`;
    rhContarVencen();
    return;
  }
  // Editando la rutina de un cliente, la pestaña que se ve es la del cliente.
  const tab = _ent.rutinaId && _ent.volver && _ent.volver.tab === 'clientes' ? 'clientes' : _ent.tab;
  const enLista = _ent.tab === 'clientes' && !_ent.rutinaId;
  caja.innerHTML = `<div class="hj-h"><h2>Rutinas</h2>${enLista ? `<span class="hj-in"><input type="search" data-ent-buscar placeholder="Buscar cliente" aria-label="Buscar cliente" autocomplete="off" value="${escapeHtml(_ent.buscar || '')}" oninput="entFiltrarClientes(this.value)"></span>` : ''}</div>
    ${rhTabsHTML(tab)}`;
}
// Con un cliente abierto no salen (ya están las suyas): ahí queda solo el botón
// «Ciclos por vencer», a un toque.
const rhTabsHTML = (tab) => hjTabs([['clientes', 'Clientes'], ['ciclos', 'Ciclos por vencer', _rh.vencen || null], ['rutinas', 'Plantillas de rutinas'], ['ejercicios', 'Galería de ejercicios']]
  .map(([k, t, n]) => ({ t, n, on: tab === k, fn: `entTab('${k}')`, attrs: `data-ent-tab="${k}"` })));
async function rhContarVencen() { if (_rh.vencen != null) return; try { rhVencen(await cicDatos()); } catch (e) { /* sin el número */ } }
// Cuántos ciclos piden algo: sale junto a la pestaña en cuanto se sabe.
function rhVencen(filas) {
  _rh.vencen = (filas || []).filter(f => f.tono === 'rojo' || f.tono === 'ambar').length;
  const b = document.querySelector('#ent-cabeza [data-ent-tab="ciclos"]');
  if (b) b.innerHTML = `Ciclos por vencer${_rh.vencen ? ` <i>${_rh.vencen}</i>` : ''}`;
}
window.rhSiguiente = async () => {
  const ids = (_rh.lista && _rh.lista.orden) || (await db.clientes.list()).filter(c => c.estado === 'activo').sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))).map(c => c.id);
  if (ids.length) entVerCliente(ids[(ids.indexOf(_ent.clienteId) + 1) % ids.length]);
};

// ── La lista de clientes ────────────────────────────────────────────────
// Lo que pide cada uno, en dos palabras: [texto, color].
function rhPide(e, r) {
  if (!e) return ['Sin ciclos', 'g'];
  if (!e.actual) return e.siguiente ? [`Empieza el ${rhFecha(e.siguiente.fecha_inicio)}`, e.siguiente.visible_cliente ? 'g' : 'n'] : e.ultima ? ['Sin ciclo', 'r'] : ['Sin ciclos', 'g'];
  if (!e.actual.visible_cliente) return ['Sin enviar', 'r'];
  if (e.tono === 'rojo' || e.tono === 'ambar') return e.accion === 'Envíaselo' ? ['Falta enviar el que sigue', 'n'] : [e.quedan === 0 ? 'Termina hoy' : e.quedan === 1 ? 'Termina mañana' : `Termina en ${e.quedan} días`, e.tono === 'rojo' ? 'r' : 'n'];
  if (e.sinCambio) return ['Sin cambios', 'n'];
  if (r && r.abrio == null) return ['No la ha abierto', 'n'];
  return ['Al día', 'v'];
}
const rhSemana = (r) => { const s = Number(r.fase.semanas) || 0; return [Math.min(s || 99, Math.floor((r.lleva - 1) / 7) + 1), s]; };

// La frase de arriba: a quién mirar primero, y por qué.
function rhFrase(lista, estado, resumen) {
  const de = (f) => lista.filter(c => estado[c.id] && f(estado[c.id], resumen[c.id], c));
  const b = (cs) => rhLista(cs.slice(0, 3).map(c => `<b>${rhNom(c)}</b>`)) + (cs.length > 3 ? ` y ${cs.length - 3} más` : '');
  const v = (cs, uno, varios) => (cs.length > 1 ? varios : uno), p = [];
  const sin = de(e => !e.actual && !e.siguiente && e.ultima), fin = de(e => e.actual && !e.siguiente && e.accion === 'Arma el siguiente');
  const env = de(e => e.accion === 'Envíaselo'), ig = de(e => e.actual && e.sinCambio), no = de((e, r) => e.actual && e.actual.visible_cliente && r && r.abrio == null);
  if (sin.length) p.push(`${b(sin)} ${v(sin, 'no tiene ciclo: el último ya terminó', 'no tienen ciclo: el último ya terminó')}.`);
  if (fin.length) p.push(fin.length === 1 ? `${b(fin)} se queda sin rutina ${estado[fin[0].id].quedan === 0 ? 'hoy' : estado[fin[0].id].quedan === 1 ? 'mañana' : `en ${estado[fin[0].id].quedan} días`}.` : `${b(fin)} se quedan sin rutina en ${rhDias(Math.max(...fin.map(c => estado[c.id].quedan)))} o menos.`);
  if (env.length) p.push(`A ${b(env)} le${env.length > 1 ? 's' : ''} falta que envíes un ciclo.`);
  if (ig.length && p.length < 3) p.push(`${b(ig)} ${v(ig, 'repite', 'repiten')} las rutinas del ciclo anterior.`);
  if (no.length && p.length < 3) p.push(`${b(no)} no ${v(no, 'ha', 'han')} abierto sus rutinas.`);
  return p.join(' ') || (lista.length ? 'Todos tienen su ciclo al día.' : '');
}

function rhListaHTML(clientes, estado, resumen) {
  const peso = (c) => { const e = estado[c.id]; return !e ? 9 : e.orden === 4 && rhPide(e, resumen[c.id])[0] !== 'Al día' ? 3.5 : e.orden; };
  const lista = clientes.slice().sort((a, b) => peso(a) - peso(b) || String(a.nombre).localeCompare(String(b.nombre)));
  _rh.lista = { porId: Object.fromEntries(lista.map(c => [c.id, c])), orden: lista.map(c => c.id), estado, resumen };
  if (!lista.some(c => c.id === _rh.sel)) _rh.sel = lista[0] ? lista[0].id : null;
  const fila = (c) => {
    const e = estado[c.id], r = resumen[c.id], [t, tono] = rhPide(e, r), [s, n] = r ? rhSemana(r) : [];
    const sub = r ? `${escapeHtml(r.fase.nombre || 'Ciclo')}, semana ${s}${n ? ` de ${n}` : ''}` : escapeHtml(e ? e.texto : 'Sin ciclos todavía');
    return `<button type="button" class="hj-row ${c.id === _rh.sel ? 'on' : ''}" data-cliente-ent="${c.id}" data-nombre-buscar="${escapeHtml(entNormBuscar(c.nombre))}" onclick="rhElegir('${c.id}')" ondblclick="entVerCliente('${c.id}')" title="Doble clic abre sus rutinas">
      ${entAvatar(c.nombre)}<span class="m"><b>${escapeHtml(c.nombre)}</b><small>${sub}</small></span>${r ? rhSemanas(s, n) : ''}${hjTag(t, tono, e ? `data-ciclo-tono="${e.tono}"` : '')}</button>`;
  };
  return `<div class="hj" data-ent-lista><div class="se"><section class="se-s">
    ${hjCab('Quién necesita algo', `${lista.length} ${lista.length === 1 ? 'cliente' : 'clientes'}`, rhFrase(lista, estado, resumen))}
    ${lista.length ? hjDos('ent-lista', `${lista.map(fila).join('')}<p class="hj-nada" data-ent-sin-resultados style="display:none">Nadie con ese nombre.</p>`, rhDetalleHTML(_rh.sel))
      : '<p class="hj-nada">No hay clientes activos.</p>'}</section></div></div>`;
}
window.rhElegir = (id) => {
  _rh.sel = id;
  document.querySelectorAll('[data-ent-lista] [data-cliente-ent]').forEach(b => b.classList.toggle('on', b.dataset.clienteEnt === id));
  hjPintarDetalle('ent-lista', rhDetalleHTML(id));
  hjAbrir('ent-lista');
};
// Resolverlo desde la lista: abre el cliente y ahí mismo la ventana.
window.rhResolver = async (clienteId, accion, faseId) => {
  _ent.clienteId = clienteId; _ent.mes = null; _ent.eventosCache = null; _ent.faseId = null;
  await entVistaClientes();
  if (accion === 'armar') entDuplicarCiclo(faseId); else entEnviarFase(faseId);
};
// El botón que resuelve lo de su ciclo, si hay algo que resolver.
function rhAccion(e) {
  if (!e || !e.accion) return null;
  if (e.accion === 'Envíaselo') { const f = e.siguiente && !e.siguiente.visible_cliente && (!e.actual || e.actual.visible_cliente) ? e.siguiente : e.actual; return f ? ['enviar', f.id, 'Enviárselo'] : null; }
  const base = e.actual || e.ultima;
  return base ? ['armar', base.id, 'Armar el siguiente ciclo'] : null;
}

// Las semanas del ciclo en rayitas: las que pasaron, la que va y las que faltan.
const rhSemanas = (s, n) => (n ? `<span class="rh-sem" title="Semana ${s} de ${n}" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i + 1 < s ? 'x' : i + 1 === s ? 'y' : ''}"></i>`).join('')}</span>` : '');
// Los dos aros del detalle: cuánto cumple y en qué semana va.
function rhAros(r) {
  const [s, n] = rhSemana(r), f = r.fase, dato = (aro, b, sub, attrs = '') => `<div ${attrs}>${aro}<div><b>${b}</b><span>${sub}</span></div></div>`;
  return `<div class="rh-aros">
    ${dato(hjAro((r.planeadas ? r.pct : 0) / 100, r.pct >= 80 ? '#46965A' : r.pct >= 50 ? '#EE8434' : '#C5503A', r.planeadas ? `${r.pct} %` : '0'), r.planeadas ? `${r.hechas} de ${r.planeadas} entrenos` : 'Sin entrenos aún', 'de los que tocaban hasta hoy', 'data-cumplimiento')}
    ${dato(hjAro(n ? s / n : 0, '#454B54', n ? `${s}/${n}` : `${s}`), n && s === n ? `Última semana, ${s} de ${n}` : `Semana ${s}${n ? ` de ${n}` : ''}`, `${escapeHtml(f.nombre || 'Ciclo')}. Lleva ${rhDias(r.lleva)}. ${r.quedan === 0 ? 'Termina hoy.' : `${r.quedan === 1 ? 'Falta' : 'Faltan'} ${rhDias(r.quedan)}.`}`)}</div>`;
}
// Los días que más se le pasan: solo si faltó 3 veces o más al mismo día.
const rhOjo = (r) => {
  const [d, n] = Object.entries(r.faltas || {}).sort((a, b) => b[1] - a[1])[0] || [];
  return n >= 3 && r.hechas < r.planeadas ? `No entrenó ${n} ${rhDia[d]}${/s$/.test(rhDia[d]) ? '' : 's'}. Prueba otro día en el siguiente ciclo.` : '';
};
const rhEnviado = (f, r) => (!f.visible_cliente ? '<span class="hj-n">Sin enviar</span>: no lo ve en su app.'
  : r.abrio == null ? 'Enviado. <span class="hj-n">No ha abierto sus rutinas.</span>' : `Enviado. ${r.abrio === 0 ? 'Entró hoy' : `Entró hace ${rhDias(r.abrio)}`}.`);

function rhDetalleHTML(id) {
  const L = _rh.lista, c = L && L.porId[id];
  if (!c) return '';
  const e = L.estado[id], r = L.resumen[id], [t, tono] = rhPide(e, r), a = rhAccion(e);
  const acc = `<div class="hj-ac">${a ? `<button type="button" class="hj-b n" data-ent-resolver="${a[0]}" onclick="rhResolver('${id}','${a[0]}','${a[1]}')">${a[2]}</button>` : ''}
    <button type="button" class="hj-b ${a ? '' : 'n'}" data-ent-abrir="${id}" onclick="entVerCliente('${id}')">Ver sus rutinas</button>
    <button type="button" class="hj-b" onclick="segIr('${id}')">Ver su seguimiento</button></div>`;
  const ficha = [c.objetivo ? escapeHtml(c.objetivo) : 'Sin objetivo definido', (c.dias_entreno || []).length ? `Entrena ${c.dias_entreno.join(', ')}` : ''].filter(Boolean).join('. ');
  const cab = `<div data-ent-det="${id}"><div class="hj-t-h"><b>${escapeHtml(c.nombre)}</b>${hjTag(t, tono)}</div>${acc}`;
  if (!r) return `${cab}${hjDato('Su ciclo', escapeHtml(e ? e.texto : 'Sin ciclos todavía'))}${hjDato('Su ficha', ficha)}</div>`;
  const f = r.fase, sig = e && e.siguiente;
  const ig = ((e && e.rutinas) || []).filter(x => x.n && x.igual).map(x => escapeHtml(x.nombre)), vac = ((e && e.rutinas) || []).filter(x => !x.n).map(x => escapeHtml(x.nombre));
  return `${cab}<div data-resumen-ciclo>${rhAros(r)}
    ${hjDato('Sus rutinas', r.rutinas.length ? r.rutinas.map(x => `<span>${escapeHtml(x.nombre)}${(x.dias_semana || []).length ? ` (${x.dias_semana.map(d => rhDia[d] || d).join(', ')})` : ''}</span>`).join(', ') : '<span class="hj-n">Este ciclo no tiene rutinas.</span>', 'data-rutinas-ciclo')}
    ${hjDato('Cambios', e && e.previo && (ig.length || vac.length) ? [ig.length ? `${ig.length === e.rutinas.length ? 'Todas siguen' : `${rhLista(ig)} ${ig.length > 1 ? 'siguen' : 'sigue'}`} igual que en ${escapeHtml(cicNombre(e.previo))}.` : '', vac.length ? `<span class="hj-n">${rhLista(vac)} sin ejercicios.</span>` : ''].filter(Boolean).join(' ') : '')}
    ${hjDato('En su app', rhEnviado(f, r))}
    ${hjDato('Después', sig ? `${escapeHtml(sig.nombre || 'Otro ciclo')}, desde el ${rhFecha(sig.fecha_inicio)}${sig.visible_cliente ? '.' : ' (sin enviar).'}` : 'Este es el último que le armaste.')}
    ${hjDato('Ojo', rhOjo(r))}${hjDato('Su ficha', ficha)}</div></div>`;
}

// ── Un cliente: su ciclo ────────────────────────────────────────────────
// La parte de arriba de la hoja. En «Rutinas», completa; en las demás
// pestañas, solo el título, la frase y los botones.
function rhCicloHTML(cliente, fases, fase, res) {
  const nuevo = `<button type="button" class="hj-b c" onclick="entNuevaFase()">+ Nueva fase</button><button type="button" class="hj-b c" data-traer-btn onclick="entImportarFase()" title="Una rutina de fuerza o el ciclo completo, con su calendario">Traer de otro cliente</button>`;
  if (!fases.length) return `<section class="se-s">${hjCab('Su ciclo', '', 'Este cliente no tiene ciclos todavía. Pídeselo al botón «Agente», crea uno con «+ Nueva fase», o trae uno que armaste para otro cliente.', nuevo)}</section>`;
  const elegir = fases.length > 1 ? `<label class="hj-sel" title="Mirar otro de sus ciclos"><select aria-label="Ciclo que miras" onchange="entVerFase(this.value)">${fases.map(f => `<option value="${f.id}" ${fase && f.id === fase.id ? 'selected' : ''}>${escapeHtml(f.nombre)}${entEtiquetaCiclo(f, fases) ? ` · ${entEtiquetaCiclo(f, fases)}` : ''}</option>`).join('')}</select></label>` : `<span class="se-g">${escapeHtml(fase ? fase.nombre : '')}</span>`;
  const hoy = fmt.hoy(), e = cicEstado(fases.filter(f => f.estado !== 'archivada'), hoy), ini = fase && fase.fecha_inicio ? String(fase.fecha_inicio).slice(0, 10) : null, fin = ini ? cicFin(fase) : null;
  const va = e.actual && fase && e.actual.id === fase.id, a = rhAccion(e), pide = (e.tono === 'rojo' || e.tono === 'ambar') && a;
  const boton = pide ? `<button type="button" class="hj-b n c" onclick="${a[0] === 'armar' ? 'entDuplicarCiclo' : 'entEnviarFase'}('${a[1]}')">${a[2]}</button>` : '';
  // Cada mensaje: lo que pasa y qué hacer. «Termina en 4 días y no hay ciclo
  // siguiente» se parte en dos para que se lea de un vistazo.
  const L = [], [pasa, ...hacer] = rhMay(escapeHtml(String(e.texto).replace(/^Al día · /, ''))).split(/ y (?=no )/);
  if (fase && !ini) L.push(['Este ciclo no tiene fecha de inicio.', 'Ponla en «Editar ciclos».']);
  else if (!va && ini && ini > hoy) L.push([`Este empieza el ${rhFecha(ini)}.`]);
  else if (!va && ini && fin < hoy) L.push([`Este ya terminó, el ${rhFecha(fin)}.`, e.actual ? `El que va es ${escapeHtml(cicNombre(e.actual))}.` : '']);
  if (pide || !e.actual) L.push([`${pasa}.`, hacer.length ? `${rhMay(hacer.join(' y '))}.` : '', boton]);
  // Aquí se construye: cumplimiento, si abrió la app y su semana están en
  // Seguimiento. Solo queda lo que cambia lo que vas a armar.
  if (_ent.subtab === 'rutinas' && fase) {
    const ig = _rhIguales(fase), oj = res ? rhOjo(res) : '';
    if (va && e.siguiente && !pide) L.push([`Después sigue ${escapeHtml(cicNombre(e.siguiente))}, desde el ${rhFecha(e.siguiente.fecha_inicio)}.`, e.siguiente.visible_cliente ? 'Ya está enviado.' : 'Está sin enviar.']);
    else if (va && !e.siguiente && !pide) L.push([`Termina el ${rhFecha(fin)}.`, 'Prepara el siguiente antes de ese día.']);
    if (ig.length) L.push([`${rhLista(ig)} ${ig.length > 1 ? 'siguen' : 'sigue'} igual que en el ciclo anterior.`, `Revisa si ${ig.length > 1 ? 'las cambias' : 'la cambias'}.`]);
    if (oj) { const k = oj.indexOf('. ') + 1; L.push([oj.slice(0, k), oj.slice(k + 1)]); }
  }
  const sem = va ? `, semana ${e.semana} de ${Number(fase.semanas) || 4}` : '';
  return `<section class="se-s" data-ent-ciclo>${hjCab('Su ciclo', '', '', `${elegir}${ini ? `<span class="se-g">Del ${rhFecha(ini)} al ${rhFecha(fin)}${sem}</span>` : ''}${nuevo}`)}
    ${hjMsj(L, `data-hj-frase ${pide ? 'data-aviso-ciclo-cliente' : ''}`)}</section>`;
}
const _rhIguales = (fase) => (!fase ? [] : (_ent.rutinasCache || []).filter(r => ((_ent.cicloComp || {})[r.id] || {}).igual).map(r => escapeHtml(r.nombre)));

// ── Sus rutinas ─────────────────────────────────────────────────────────
function entListaRutinasHTML(fase, rutinas, ejerciciosPorRutina) {
  if (!fase) return '<p class="hj-nada">Elige una fase.</p>';
  const esB = (r) => typeof entEsRespaldo === 'function' && entEsRespaldo(r), esBq = (r) => typeof entEsBloque === 'function' && entEsBloque(r);
  const deB = rutinas.filter(esB), otras = rutinas.filter(r => !esB(r)), nb = otras.filter(esBq).length;
  _rh.rut = { rutinas: [...otras, ...deB], ejs: ejerciciosPorRutina };
  if (!_rh.rut.rutinas.some(r => r.id === _ent.rutinaAbierta)) _ent.rutinaAbierta = _rh.rut.rutinas[0] ? _rh.rut.rutinas[0].id : null;
  const cuenta = rutinas.length ? rhLista([otras.length - nb ? `${otras.length - nb} del ciclo` : '', nb ? `${nb} ${nb === 1 ? 'bloque' : 'bloques'}` : '', deB.length ? `${deB.length} de Plan B` : ''].filter(Boolean)) : 'Esta fase no tiene rutinas todavía';
  const botones = `<button type="button" class="hj-b c" onclick="entNuevaRutina('${fase.id}', '${_ent.clienteId}')">+ Rutina nueva</button><button type="button" class="hj-b c" onclick="entAsignarPlantilla('${fase.id}')">Traer de la biblioteca</button>
    ${otras.length ? '<button type="button" class="hj-b c" data-ir-mezcla onclick="entSubtab(\'mezcla\')" title="Push + Pull → Upper, Upper + Lower → Full Body, o al revés">Unir o separar</button>' : ''}`;
  const fila = (r) => {
    const n = (ejerciciosPorRutina[r.id] || []).length, c = (_ent.cicloComp || {})[r.id];
    const tag = typeof rpAvisoLista === 'function' && rpAvisoLista(r) ? hjTag('¿Plan B?', 'n', 'data-rp-aviso title="Por el nombre parece de respaldo. Ábrela y toca «Pasar a Plan B» para que tu cliente la vea en la app."') : !n ? hjTag('Sin ejercicios', 'r') : esB(r) ? hjTag('Plan B', 'g') : c ? entEtiquetaCicloHTML(c) : esBq(r) ? hjTag('Bloque', 'g') : '';
    return `<button type="button" class="hj-row ${r.id === _ent.rutinaAbierta ? 'on' : ''}" data-ent-rutina="${r.id}" ${esB(r) ? `data-rutina-planb="${r.id}"` : ''} onclick="entToggleRutina('${r.id}')" ondblclick="entAbrirConstructor('${r.id}')" title="Doble clic la abre para construir">
      <span class="m"><b>${escapeHtml(r.nombre)}</b><small>${esB(r) ? 'Sin día fijo' : rhMay(rhLista(entDiasDe(r).map(d => rhDia[d] || d))) || 'Sin día'}, ${n} ${n === 1 ? 'ejercicio' : 'ejercicios'}</small></span>${tag}</button>`;
  };
  const planB = typeof rpSeccionLista === 'function' ? rpSeccionLista(fase, deB.map(fila).join(''), rutinas[0]) : '';
  return `${hjCab('Sus rutinas', cuenta, '', botones)}<div class="rh-sus">${hjDos('ent-rut', `${otras.map(fila).join('')}${planB}`, rhRutinaHTML(_ent.rutinaAbierta))}</div>`;
}
// Elegir una: solo cambia el detalle (los ejercicios ya se leyeron).
window.entToggleRutina = (id) => {
  _ent.rutinaAbierta = id;
  document.querySelectorAll('[data-hj-dos="ent-rut"] [data-ent-rutina]').forEach(b => b.classList.toggle('on', b.dataset.entRutina === id));
  hjPintarDetalle('ent-rut', rhRutinaHTML(id));
  hjAbrir('ent-rut');
};
function rhRutinaHTML(id) {
  const r = _rh.rut && _rh.rut.rutinas.find(x => x.id === id);
  if (!r) return '';
  const ejs = _rh.rut.ejs[r.id] || [], c = (_ent.cicloComp || {})[r.id], series = ejs.reduce((a, e) => a + (e.series || 0), 0);
  const esB = typeof entEsRespaldo === 'function' && entEsRespaldo(r), veces = _rh.prog && _rh.prog.id === _ent.clienteId ? (_rh.prog.hechas[r.id] || 0) : null;
  const datos = [esB ? 'Sin día fijo' : `Día ${r.dia_orden}${entDiasTexto(r) ? `, ${entDiasTexto(r)}` : ''}`, `${ejs.length} ${ejs.length === 1 ? 'ejercicio' : 'ejercicios'}`, series ? `${series} series` : '', r.duracion_estimada_min ? `${r.duracion_estimada_min} min` : '',
    veces ? `la ha hecho ${veces} ${veces === 1 ? 'vez' : 'veces'}` : ''].filter(Boolean).join(', ');
  return `<div data-ent-rut-det="${r.id}"><div class="hj-t-h"><b>${escapeHtml(r.nombre)}</b>${typeof entEsBloque === 'function' && entEsBloque(r) ? hjTag('Bloque complementario', 'g', 'data-tag-bloque title="Va el mismo día que la fuerza, debajo de ella"') : ''}<span class="se-g">${datos}</span></div>
    ${typeof rpAvisoLista === 'function' ? rpAvisoLista(r) : ''}
    <div class="hj-ac"><button type="button" class="hj-b n" onclick="entAbrirConstructor('${r.id}')">Construir</button>
      <button type="button" class="hj-b" onclick="entCopiarRutinaA('${r.id}')" title="Copiar a otro cliente o fase">Copiar a otro cliente</button>${typeof rpBotonLista === 'function' ? rpBotonLista(r) : ''}
      <button type="button" class="hj-b" onclick="entBorrarRutina('${r.id}')">Borrar</button></div>
    ${rhMsjRutina(veces, c)}${rhCambiosHTML(c)}
    ${entResumenEjerciciosHTML(ejs, r)}</div>`;
}
// Lo que hay que saber de esta rutina antes de tocarla.
function rhMsjRutina(veces, c) {
  if (veces !== 0) return '';
  const n = c ? c.cambios.filter(t => !/^− /.test(t)).length : 0;
  return hjMsj([['Todavía no la ha hecho.', n ? `Le cambiaste ${n} ${n === 1 ? 'cosa' : 'cosas'} y no la ha probado.` : '']], 'data-msj-rutina');
}
// Qué cambió frente al ciclo anterior: lo que entró, lo que salió y lo que se
// ajustó. Tres de cada uno; el resto, con «Ver los N».
function rhCambiosHTML(c) {
  if (!c || !c.cambios.length) return '';
  const G = [['Entraron', 'v', c.cambios.filter(t => /^\+ /.test(t)).map(t => t.slice(2))], ['Salieron', 'r', c.cambios.filter(t => /^− /.test(t)).map(t => t.slice(2))], ['Ajustados', '', c.cambios.filter(t => !/^[+−] /.test(t))]].filter(g => g[2].length);
  return `<div class="rh-cam" data-cambios-ciclo>${G.map(([t, k, xs]) => `<div data-cambio="${t}"><h5 class="${k}">${t} ${xs.length}</h5><ul>${xs.map((x, i) => `<li ${i > 2 ? 'hidden' : ''}>${escapeHtml(x)}</li>`).join('')}</ul>${xs.length > 3 ? `<button type="button" class="se-lk" onclick="this.previousElementSibling.querySelectorAll('li').forEach(e => e.hidden = false); this.remove()">Ver los ${xs.length}</button>` : ''}</div>`).join('')}</div>`;
}
function entEtiquetaCicloHTML(c) {
  if (!c) return '';
  return c.igual ? hjTag('Igual que antes', 'n', 'data-tag-ciclo="igual" title="Mismos ejercicios, orden, series, reps, peso y descanso que en el ciclo anterior"')
    : hjTag('Con cambios', 'v', `data-tag-ciclo="cambios" title="${escapeHtml(`Respecto al ciclo anterior:\n${c.cambios.join('\n')}`)}"`);
}

// Los ejercicios en modo lectura: lo que verá el cliente, y al lado cómo va.
function entResumenEjerciciosHTML(ejs, rutina) {
  if (!ejs.length) return `<p class="hj-nada">Rutina vacía. <button type="button" class="se-lk" onclick="entAbrirConstructor('${rutina.id}')">Añadir ejercicios ›</button></p>`;
  const P = _rh.prog && _rh.prog.id === _ent.clienteId ? _rh.prog : null;
  const fila = (re, i) => {
    const e = re.ejercicios || {}, nom = entNombres(e), f = entMiniatura(e), v = typeof entTieneVideo === 'function' && entTieneVideo(e), img = f ? `<img src="${escapeHtml(f)}" alt="" loading="lazy">` : '';
    const pide = [`${re.series ?? '—'} × ${escapeHtml(re.reps || '—')}`, re.peso_objetivo ? escapeHtml(re.peso_objetivo) : '', re.descanso_seg != null ? `descanso ${re.descanso_seg} s` : '', e.patron ? escapeHtml(entLabel(ENT_PATRONES, e.patron)) : ''].filter(Boolean).join(' · ');
    const suave = ['calentamiento', 'estiramiento_pasivo', 'cardio'].includes(e.tipo), k = P ? P.ej(e.id) : null;
    return `<tr><td class="rh-n">${i + 1}</td>
      <td class="rh-f">${v ? `<button type="button" class="se-mini" onclick="entVerVideoEj('${e.id}')" title="Ver el video" aria-label="Ver el video de ${escapeHtml(nom.grande || '')}">${img}<i aria-hidden="true">▶</i></button>` : `<span class="se-mini">${img}</span>`}</td>
      <td class="rh-e"><b>${escapeHtml(nom.grande)}</b> ${entNombreChico(e)}<small>${pide}</small>${re.notas ? `<small>${escapeHtml(re.notas)}</small>` : ''}</td>
      <td class="rh-u">${k ? (k.ult ? `${k.ult}<small>${k.fecha}</small>` : '<span class="tq-cero">Sin registros</span>') : P ? '' : '<span class="tq-cero">…</span>'}</td>
      <td>${k && k.est ? hjTag(k.est[0], k.est[1]) : ''}</td>
      <td class="rh-v">${typeof vtEtiquetaHTML === 'function' && _ent.clienteId && !suave ? vtEtiquetaHTML((_ent.vtUlt || {})[e.id], { ejercicioId: e.id, nombre: nom.grande, clienteId: _ent.clienteId }) : ''}</td></tr>`;
  };
  return `<div class="rh-tabw"><table class="hj-tab ent-tabla-ejs"><thead><tr><th>#</th><th></th><th>Ejercicio</th><th>La última vez</th><th>Cómo va</th><th title="Video de técnica pedido al cliente">Video</th></tr></thead><tbody>${ejs.map(fila).join('')}</tbody></table></div>`;
}

// Lo que hizo la última vez y cómo va: los mismos datos de Seguimiento y del
// constructor (asiDatos, que guarda lo leído). Llega después, sin hacer
// esperar la pantalla.
async function rhProgreso(clienteId, fase) {
  if (typeof asiDatos !== 'function' || typeof prgVeces !== 'function') return;
  const ejs = _rh.rut ? Object.values(_rh.rut.ejs).flat().map(re => re.ejercicios).filter(Boolean) : [];
  let d = null;
  const [datos] = await Promise.all([asiDatos(clienteId).catch(() => null), entDb.firmarPosters(ejs.map(e => e.poster_path).filter(Boolean)).catch(() => null)]);
  d = datos;
  if (_ent.clienteId !== clienteId || !document.querySelector('[data-hj-dos="ent-rut"]')) return;
  if (d) {
    const an = asiAnalizar(d, { faseId: fase && fase.id, ejercicios: ejs }), listo = {}, hechas = {};
    (d.sesiones || []).filter(s => s.estado === 'completada').forEach(s => { hechas[s.rutina_id] = (hechas[s.rutina_id] || 0) + 1; });
    _rh.prog = { id: clienteId, hechas, ej: (id) => {
      if (listo[id]) return listo[id];
      const veces = prgVeces(d, id), u = veces[veces.length - 1], a = an.porEj.get(id);
      return (listo[id] = { ult: u ? prgTopeTxt(u) : '', fecha: u ? rhFecha(u.fecha) : '', est: a && (u || a.salto) && typeof seEstadoEj === 'function' ? seEstadoEj(a, prgPanorama(veces)) : null });
    } };
  } else _rh.prog = { id: clienteId, hechas: {}, ej: () => null };
  hjPintarDetalle('ent-rut', rhRutinaHTML(_ent.rutinaAbierta));
}
