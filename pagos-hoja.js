// =====================================================
// PAGOS · la misma estructura de Seguimiento
// =====================================================
// Una hoja con: cómo va el mes (con la frase que dice por quién empezar), los
// clientes a la izquierda y su detalle a la derecha, y la tabla de 12 meses.
// routes.pagos (app.js) lee y calcula; aquí solo se pinta. Cambiar de pestaña
// o de cliente no vuelve a leer nada.
// Carga DESPUÉS de app.js, hoja.js, pagos-pausa.js y pagos-sin-cobro.js.
// =====================================================

const _pg = { debe: {}, d: null, sel: null, ausencias: null };
const pgVista = () => (enMovil() && _pagosView === 'tabla' ? 'cobrar' : _pagosView);
const pgNombre1 = (c) => escapeHtml(String(c.nombre || '').trim().split(/\s+/)[0]);
const pgDias = (n) => `${n} día${n === 1 ? '' : 's'}`;
const pgMesNombre = (ym) => fmt.mesEsLargo(ym).split(' ')[0];
const pgMayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// Cómo está el pago de este mes de un cliente. `grupo` ordena la lista.
function pgEstado(c) {
  const p = _pg.d.map[c.id]?.[_pg.d.mesActual];
  const hoy = new Date().getDate(), dia = c.dia_pago;
  if (c.sin_cobro) return { grupo: 6, t: 'No paga', tono: 'g' };
  if (c.estado !== 'activo' && !(p && p.pagado)) return { grupo: 5, t: 'En pausa', tono: 'g' };
  if (p && Number(p.monto) === 0) return { grupo: 4, t: 'Mes sin cobro', tono: 'g' };
  if (p && p.pagado) return { grupo: 3, t: 'Pagado', tono: 'v' };
  if (!dia) return { grupo: 2, t: 'Sin fecha de corte', tono: 'n' };
  if (dia < hoy) {
    const n = hoy - dia;
    return n > (c.dias_gracia || 0) ? { grupo: 0, t: `Vencido, ${pgDias(n)}`, tono: 'r', dias: n } : { grupo: 2, t: 'En días de gracia', tono: 'n', dias: n };
  }
  return dia === hoy ? { grupo: 1, t: 'Vence hoy', tono: 'n' } : { grupo: 2, t: `En ${pgDias(dia - hoy)}`, tono: 'g' };
}
const pgMonto = (c) => { const p = _pg.d.map[c.id]?.[_pg.d.mesActual]; return p && Number(p.monto) > 0 ? fmt.money(p.monto, p.moneda || c.moneda) : fmt.money(c.monto, c.moneda); };
const pgAviso = (c) => { const v = _avisosApp && _avisosApp[c.nombre]; return v && v.due ? v : null; };
// Vencidos primero (el que más días lleva), luego por día de corte.
const pgOrden = (a, b) => { const x = pgEstado(a), y = pgEstado(b); return x.grupo - y.grupo || (y.dias || 0) - (x.dias || 0) || (a.dia_pago || 99) - (b.dia_pago || 99) || String(a.nombre).localeCompare(String(b.nombre), 'es'); };

// Cuándo le toca pagar, contando desde HOY: lo más viejo que debe; si no debe
// nada, el corte de este mes; y si ya pagó este mes, el del siguiente.
function pgCorteDe(ym, dia) { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(Math.min(dia, new Date(y, m, 0).getDate())).padStart(2, '0')}`; }
function pgToca(c) {
  if (c.sin_cobro) return { nivel: 3 };
  if (c.estado !== 'activo') return { nivel: 2 };
  if (!c.dia_pago) return { nivel: 1 };
  const D = _pg.d, M = D.map[c.id] || {}, mes = D.mesActual, hoy = new Date();
  // Con la tabla corrida a otros meses, los atrasados no se leen: vale lo último que se vio.
  const ve = D.meses[0] < mes, debe = ve ? Object.keys(M).filter(m => m < mes && !M[m].pagado && Number(M[m].monto) > 0).sort()[0] : _pg.debe[c.id];
  if (ve) _pg.debe[c.id] = debe;
  const p = M[mes], listo = p && (p.pagado || Number(p.monto) === 0);
  const f = pgCorteDe(debe || (listo ? pagSumarMes(mes, 1) : mes), c.dia_pago);
  const d = Math.round((new Date(f + 'T00:00:00') - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86400000);
  return { nivel: 0, d, listo: !debe && listo };
}
function pgTocaHTML(c) {
  const t = pgToca(c);
  if (t.nivel) return '';
  if (t.d < 0) return `<span class="${-t.d > (c.dias_gracia || 0) ? 'pg-v' : 'pg-c'}">Venció hace ${pgDias(-t.d)}</span>`;
  const cuando = t.d === 0 ? 'hoy' : t.d === 1 ? 'mañana' : `en ${pgDias(t.d)}`;
  return `<span class="${t.d <= 7 ? 'pg-c' : 'pg-l'}">${t.listo ? 'Al día; paga' : 'Paga'} ${cuando}</span>`;
}
// La tabla: vencidos (el más atrasado primero), luego el que paga más pronto.
const pgOrdenFecha = (a, b) => { const x = pgToca(a), y = pgToca(b); return x.nivel - y.nivel || (x.d || 0) - (y.d || 0) || String(a.nombre).localeCompare(String(b.nombre), 'es'); };

function pgCabecera() {
  const n = _pg.d.cobrar.length, v = pgVista();
  return `<div class="hj-h"><h2>Pagos</h2>
      <button type="button" class="hj-b" onclick="enviarRecordatoriosPago()" title="Envía una notificación de recordatorio de pago a TODOS los clientes en deuda (con avisos activos). Te muestra la lista antes de enviar.">Recordatorio de pago</button>
      <button type="button" class="hj-b" onclick="verHistorialPago()" title="Ver a quiénes y qué día se enviaron recordatorios de pago">Historial</button>
      <button type="button" class="hj-b" onclick="generarMesActual()" title="Crea los cobros pendientes del mes actual con el último monto de cada cliente">Generar mes</button></div>
    ${hjTabs([
      !enMovil() && { t: 'Tabla 12 meses', on: v === 'tabla', fn: "switchPagView('tabla')", attrs: 'data-pagos-vista="tabla"' },
      { t: 'Por cobrar', n, on: v === 'cobrar', fn: "switchPagView('cobrar')", attrs: 'data-pagos-vista="cobrar"' },
      { t: 'Todos', n: _pg.d.todos.length, on: v === 'todos', fn: "switchPagView('todos')", attrs: 'data-pagos-vista="todos"' },
    ], 'data-pagos-vistas')}`;
}

// La frase: cuánto falta y por quién empezar.
function pgFrase() {
  const D = _pg.d, deben = D.todos.filter(c => c.estado === 'activo' && !c.sin_cobro && pgEstado(c).grupo <= 2);
  if (!D.porCobrarMes) return D.cobradoMes ? '<b>Ya te pagaron todos</b> los de este mes.' : '';
  const c = D.cobrar[0], falta = `Te faltan <b data-pagos-falta>${fmt.moneyCop(D.porCobrarMes)}</b> de ${deben.length} ${deben.length === 1 ? 'cliente' : 'clientes'}.`;
  if (!c) { const s = deben.filter(x => x.dia_pago).sort(pgOrden)[0]; return `${falta} Hoy no hay nadie vencido${s ? `: sigue <b>${pgNombre1(s)}</b>, el ${s.dia_pago}` : ''}.`; }
  const e = pgEstado(c), v = pgAviso(c);
  const visto = !v ? '' : v.bloqueo ? ' y su app ya está bloqueada' : v.visto ? ' y ya vio el aviso' : ' y no ha visto el aviso';
  return `${falta} Empieza por <b>${pgNombre1(c)}</b>: ${e.dias ? `venció hace ${pgDias(e.dias)}` : 'vence hoy'}${visto}.`;
}

const pgDatoFila = (n, v) => `<div><span class="se-g">${n}</span><div>${v}</div></div>`;
// Solo el primer nombre, salvo que se repita entre los que se muestran.
const pgCorto = (c, entre) => { const n = pgNombre1(c); return entre.filter(x => pgNombre1(x) === n).length > 1 ? escapeHtml(c.nombre) : n; };
// Tus clientes del mes en una tira: quién pagó, quién vence y quién debe.
function pgTiraHTML(cuentan) {
  const hoy = new Date().getDate(), en = { pagaron: 0, semana: 0, gracia: 0, luego: 0, sinFecha: 0, vencidos: 0 };
  cuentan.forEach(c => { const e = pgEstado(c); en[e.grupo === 3 ? 'pagaron' : e.grupo === 0 ? 'vencidos' : e.grupo === 1 ? 'semana' : !c.dia_pago ? 'sinFecha' : c.dia_pago < hoy ? 'gracia' : c.dia_pago - hoy <= 7 ? 'semana' : 'luego'] += 1; });
  const partes = [['pagaron', '#46965A', `de ${cuentan.length} pagaron`, `de ${cuentan.length} pagó`], ['semana', '#F2C94C', 'vencen en 7 días o menos', 'vence en 7 días o menos'], ['gracia', '#EE8434', 'en días de gracia'], ['luego', '#CFCBC0', 'más adelante'], ['sinFecha', '#8E8A82', 'sin fecha de corte'], ['vencidos', '#C5503A', 'vencidos', 'vencido']].filter(([k]) => en[k] || k === 'pagaron');
  return `<div class="pg-tira" data-pagos-tira aria-hidden="true">${partes.filter(([k]) => en[k]).map(([k, c]) => `<i style="flex:${en[k]};background:${c}"></i>`).join('') || '<i style="flex:1;background:#E9E6DF"></i>'}</div>
      <div class="pg-tira-l">${partes.map(([k, c, t, uno]) => `<span data-tira="${k}"><i style="background:${c}"></i><b>${en[k]}</b> ${en[k] === 1 && uno ? uno : t}</span>`).join('')}</div>`;
}

function pgResumenHTML() {
  const D = _pg.d, pct = D.totalMes > 0 ? Math.round((D.cobradoMes / D.totalMes) * 100) : 0;
  const cuentan = D.todos.filter(c => c.estado === 'activo' && !c.sin_cobro && pgEstado(c).grupo !== 4);
  const pagaron = cuentan.filter(c => pgEstado(c).grupo === 3).length;
  // Los nombres van cortos aquí; el monto sale al pasar el puntero y en la lista.
  const lista = (g, nada) => { const q = D.cobrar.filter(c => pgEstado(c).grupo === g); return q.length ? `${q.slice(0, 6).map(c => `<span title="${escapeHtml(c.nombre)}, ${pgMonto(c)}">${pgCorto(c, cuentan)}</span>`).join(', ')}${q.length > 6 ? ` y ${q.length - 6} más` : ''}` : nada; };
  // El próximo corte: este mes si queda alguno; si no, el primero del siguiente.
  const hoy = new Date().getDate(), con = cuentan.filter(c => c.dia_pago).sort((a, b) => a.dia_pago - b.dia_pago);
  const px = con.find(c => c.dia_pago > hoy && pgEstado(c).grupo !== 3) || con[0];
  const pxMes = px && px.dia_pago > hoy && pgEstado(px).grupo !== 3 ? D.mesActual : pagSumarMes(D.mesActual, 1);
  return `<section class="se-s" data-pagos-totales>
    ${hjCab(`Cómo va ${pgMesNombre(D.mesActual)}`, '', pgFrase())}
    ${D.sinCobro.length ? `<p class="hj-n pg-sin" data-pagos-sin-generar>${D.sinCobro.length === 1 ? 'Falta el cobro' : 'Faltan los cobros'} de ${D.sinCobro.slice(0, 6).map(c => escapeHtml(c.nombre)).join(', ')}${D.sinCobro.length > 6 ? ` y ${D.sinCobro.length - 6} más` : ''}. Mientras no exista, no le${D.sinCobro.length === 1 ? '' : 's'} llega ningún aviso de pago.
      <button type="button" class="hj-b c" onclick="generarMesActual()">Generarlos ahora</button></p>` : ''}
    <div class="pg-res">${hjAro(pct / 100, '#46965A', `${pct} %`, 132, 13, 30)}<div>
      <div class="pg-monto"><b data-pagos-cobrado>${fmt.moneyCop(D.cobradoMes)}</b> <span class="se-g">de <span data-pagos-total-mes>${fmt.moneyCop(D.totalMes)}</span> recibidos</span></div>
      ${pgTiraHTML(cuentan)}</div></div>
    ${D.sinCobroMonto > 0 ? `<p class="se-g pg-incluye">Lo que falta incluye ${fmt.moneyCop(D.sinCobroMonto)} de cobros aún sin generar.</p>` : ''}
    <div class="pg-datos">
      ${pgDatoFila('Vencidos', lista(0, 'Nadie'))}
      ${px ? pgDatoFila('Próximo', `<span title="${escapeHtml(px.nombre)}">${pgCorto(px, cuentan)}</span>, el ${px.dia_pago} de ${pgMesNombre(pxMes)}`) : ''}
      ${pgDatoFila('Hoy', lista(1, 'Nadie vence'))}
      ${pgDatoFila('12 meses', `${fmt.moneyCop(D.totalAnio)}, recibidos y por recibir <span class="se-g">(USD a ${(_settings.usd_cop_rate || 0).toLocaleString('es-CO')})</span>`)}
    </div></section>`;
}

function pgFilaHTML(c) {
  const e = pgEstado(c), v = pgAviso(c), nota = c.sin_cobro ? 'No genera pagos' : `${pgMonto(c)}${c.dia_pago ? `, corte el ${c.dia_pago}` : ''}`;
  const item = e.grupo === 0 ? 'data-pagos-cobrar-item="vencido"' : e.grupo === 1 ? 'data-pagos-cobrar-item="hoy"' : '';
  return `<button type="button" class="hj-row ${c.id === _pg.sel ? 'on' : ''}" data-pagos-cliente="${c.id}" data-vi="pago:${c.id}" data-vi-espera="450" ${item} onclick="pgElegir('${c.id}')">
    ${entAvatar(c.nombre)}<span class="m"><b>${escapeHtml(c.nombre)}</b><small>${nota}${v && v.bloqueo ? ' · app bloqueada' : ''}</small></span>${hjTag(e.t, e.tono)}</button>`;
}

function pgListaHTML() {
  const todos = pgVista() === 'todos', D = _pg.d;
  const lista = (todos ? D.todos : D.todos.filter(c => c.estado === 'activo' && pgEstado(c).grupo <= 2)).slice().sort(pgOrden);
  if (!lista.some(c => c.id === _pg.sel)) _pg.sel = lista[0] ? lista[0].id : null;
  const G = [['Vencidos', [0]], ['Hoy', [1]], ['Más adelante este mes', [2]], ['Ya pagaron', [3]], ['Mes sin cobro', [4]], ['En pausa', [5]], ['No generan pagos', [6]]];
  const grupos = G.map(([t, g]) => [t, lista.filter(c => g.includes(pgEstado(c).grupo))]).filter(([, x]) => x.length);
  return `<section class="se-s" id="pagos-cobrar" data-pagos-cobrar>
    ${hjCab(todos ? 'Todos tus clientes' : 'Por cobrar', '')}
    ${lista.length ? hjDos('pagos', grupos.map(([t, x]) => `<div class="hj-gr">${t} <i>${x.length}</i></div>${x.map(pgFilaHTML).join('')}`).join(''), pgDetalleHTML(_pg.sel))
      : `<p class="hj-nada">${todos ? 'Sin clientes.' : 'No hay nada por cobrar este mes.'}</p>`}</section>`;
}

// Lo que ve en su app: lo dice la app, no lo calcula el CRM.
function pgAppHTML(c) {
  if (_avisosApp === null) return _avisosAppError === 'sin-conexion' ? 'Falta poner la URL de tu app en Ajustes → Conexión Mealtracker.' : _avisosAppError ? escapeHtml(_avisosAppError) : 'Consultando…';
  const v = _avisosApp[c.nombre];
  if (!v) return 'Sin vincular: su nombre en la app debe ser igual al del CRM.';
  const hist = `<button type="button" data-ver-historial-aviso class="se-lk" onclick="verHistorialAviso('${c.id}')" title="Cuándo le salió el aviso, cada vez que lo vio y cuándo se bloqueó">Historial ›</button>`;
  if (!v.due) return `Sin aviso de pago. ${hist}`;
  const meses = (v.meses || []).map(pgMesNombre).join(' y ');
  return `<span data-aviso-app-tarjeta>Le sale el aviso${meses ? ` de ${meses}` : ''}. ${v.bloqueo ? `<b class="se-r">App bloqueada · ${pgDias(v.dias_vencido)}</b>` : v.prorroga_hasta ? `Prórroga hasta ${fechaCortaDia(v.prorroga_hasta)}` : `Va en el día ${v.dias_vencido || 1} de ${v.dias_gracia || 8} antes de bloquearse`}. <span class="${v.visto ? '' : 'hj-n'}">${v.visto ? `Lo vio ${fmt.hace(v.visto)}` : 'No lo ha visto'}.</span></span> ${hist}`;
}

function pgDetalleHTML(id) {
  const D = _pg.d, c = D.todos.find(x => x.id === id);
  if (!c) return '<p class="hj-nada">Elige un cliente.</p>';
  const e = pgEstado(c), M = D.map[id] || {}, p = M[D.mesActual], v = pgAviso(c), debe = e.grupo <= 2;
  const pagos = Object.keys(M).filter(m => M[m].pagado && Number(M[m].monto) > 0).sort().reverse().slice(0, 4)
    .map(m => `${pgMayus(pgMesNombre(m))}${M[m].fecha_pago ? `, el ${Number(String(M[m].fecha_pago).slice(8, 10))}` : ''}${M[m].metodo ? ` (${escapeHtml(M[m].metodo)})` : ''}`);
  const antes = c.estado === 'activo' && !c.sin_cobro ? Object.keys(M).filter(m => m < D.mesActual && !M[m].pagado && Number(M[m].monto) > 0).sort() : [];
  return `<div data-pagos-det="${id}">
    <div class="hj-t-h"><button type="button" class="hj-nom" onclick="verCliente('${id}')" title="Abrir su ficha"><b>${escapeHtml(c.nombre)}</b></button>${hjTag(e.t, e.tono)}</div>
    <div class="hj-ac">
      ${debe ? `<button type="button" class="hj-b n" onclick="marcarPagoRapido('${id}')">Marcar pagado</button>` : ''}
      ${v ? `<button type="button" class="hj-b" data-pagos-dar-dias onclick="abrirDarDias('${id}')">${v.prorroga_hasta ? 'Cambiar días' : 'Dar más días'}</button>` : ''}
      ${c.sin_cobro ? '' : `<button type="button" class="hj-b" data-pagos-det-corte onclick="pagCambiarCorte('${id}')">${c.dia_pago ? 'Cambiar corte' : 'Poner corte'}</button>`}
      ${debe ? `<button type="button" class="hj-b" onclick="copiarRecordatorioPago('${id}')" title="Copia el mensaje para pegarlo donde le escribes">Copiar recordatorio</button>` : ''}
      <button type="button" class="hj-b" onclick="abrirPago('${id}', '${D.mesActual}')">${p ? 'Editar el pago' : 'Registrar el pago'}</button>
    </div>
    ${hjDato(pgMayus(pgMesNombre(D.mesActual)), c.sin_cobro ? 'No genera pagos: no cuenta en los totales ni se le cobra.' : e.grupo === 4 ? 'Mes sin cobro (monto 0).' : `<b>${pgMonto(c)}</b>${p && p.pagado && p.fecha_pago ? `, pagado el ${fmt.fechaCorta(p.fecha_pago)}` : ''}${p && p.metodo ? ` · ${escapeHtml(p.metodo)}` : ''}${p ? '' : ' <span class="se-g">(cobro sin generar)</span>'}`)}
    ${p && p.nota ? hjDato('Nota', escapeHtml(p.nota)) : ''}
    ${antes.length ? hjDato('<span class="se-r">También debe</span>', antes.map(m => `<button type="button" class="se-lk" onclick="abrirPago('${id}', '${m}')">${pgMayus(pgMesNombre(m))}, ${fmt.money(M[m].monto, M[m].moneda || c.moneda)} ›</button>`).join(' ')) : ''}
    ${c.sin_cobro ? '' : hjDato('Corte', `<div data-pagos-dia="${id}">${c.dia_pago ? `El ${c.dia_pago} de cada mes.` : 'Sin fecha de corte.'}</div>`)}
    ${hjDato('Estado', pagEstadoSelect(c))}
    ${c.sin_cobro ? '' : hjDato('En su app', pgAppHTML(c))}
    ${hjDato('Últimos pagos', pagos.length ? `${pagos.join('. ')}.` : '<span class="se-g">Sin pagos en estos meses.</span>')}</div>`;
}

window.pgElegir = (id) => {
  _pg.sel = id;
  document.querySelectorAll('[data-pagos-cliente]').forEach(b => b.classList.toggle('on', b.dataset.pagosCliente === id));
  hjPintarDetalle('pagos', pgDetalleHTML(id));
  hjAbrir('pagos');
  pgCortes();
};
// Cortes movidos y pausas de hoy, con lo que ya se leyó al entrar.
function pgCortes() { if (typeof pzCortesPagos === 'function') pzCortesPagos(_pg.ausencias).then(f => { if (f) _pg.ausencias = f; }).catch(() => {}); }

function pgPintar() {
  const D = _pg.d; if (!D) return;
  const v = pgVista(), tabla = !enMovil() && v !== 'todos';
  view.innerHTML = `<div class="hj" data-pagos-hoja>${pgCabecera()}
    <div class="se">${v === 'tabla' ? '' : (v === 'cobrar' ? pgResumenHTML() : '') + pgListaHTML()}
      <div id="pagos-content" class="${tabla ? 'se-s' : ''}"></div></div></div>`;
  if (tabla) renderPagosTabla(D.todos, D.map, D.meses, D.totalesMes, D.totalAnio, D.pagadoMesT, D.faltaMesT);
  if (typeof scPintar === 'function') scPintar().catch(() => {});
  pgCortes();
}
