// LAS VENTANAS DE LAS TABLAS (dic 2026)
// Al pararse sobre una celda sale el día a día detrás de su número, con el
// botón que sigue. Solo lee lo que la tabla ya cargó: no consulta nada más.
// Usa ventana-info.js. Carga DESPUÉS de tableros.js, crm-prueba.js, listado.js,
// enganche.js y pagos-hoja.js.
(() => {
  const esc = (s) => escapeHtml(String(s == null ? '' : s)), n1 = (c) => esc(String(c.nombre || '').split(' ')[0]);
  const DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const dia = (f, corto) => { const d = new Date(`${f}T12:00:00`); return corto ? `${DIA[d.getDay()].slice(0, 3)} ${d.getDate()}` : DIA[d.getDay()]; };
  const fecha = (f) => new Date(`${String(f).slice(0, 10)}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/ de /g, ' ');
  const col = (t, k) => `<span class="v-${k}">${t}</span>`, tono = (p, [a, b], [c, d]) => (p >= a && p <= b ? 'v' : p >= c && p <= d ? 'n' : 'r');
  const caja = (t, sub, filas, bs) => `<h4>${t}</h4><p class="tq-v-n">${sub}</p>${viDatos(filas)}<div class="vi-ac">${bs.map(([x, fn], i) => `<button type="button" class="${i ? '' : 'n'}" onclick="${fn}">${x}</button>`).join('')}</div>`;

  // ── Alimentación: el número de la celda, día por día ──
  const NUT = { kcal: ['Calorías', 'kcal', 'goal_kcal', '', [90, 110], [80, 120]], p: ['Proteína', 'p', 'gp', ' g', [90, 130], [75, 145]], c: ['Carbohidratos', 'c', 'gc', ' g', [85, 115], [70, 130]], g: ['Grasa', 'g', 'gg', ' g', [85, 115], [70, 130]] };
  function nut(f, k) {
    const D = f.dias || [], md = f.md; if (!md) return '';
    const ult = D.slice(-7).reverse(), ir = [['Ver sus comidas', `tbAbrir('${f.c.id}','comida')`]], reg = (x) => md[x] && (md[x].kcal != null || md[x].p != null);
    if (NUT[k]) {
      const [t, v, g, u, A, B] = NUT[k], meta = ult.map(x => md[x] && md[x][g]).find(Boolean);
      return caja(t, `${esc(f.c.nombre)}${meta ? `, meta ${tbNum(meta)}${u}` : ''}`, [...ult.map(x => [dia(x, D.length > 7), !reg(x) ? col('no registró', 'g') : md[x][g] ? col(`${tbNum(md[x][v])}${u}`, tono(md[x][v] / md[x][g] * 100, A, B)) : `${tbNum(md[x][v])}${u}`]), f[k === 'c' ? 'cc' : k] ? ['Promedio', `${tbNum(f[k === 'c' ? 'cc' : k].prom)}${u}`] : null], ir);
    }
    if (k === 'az' || k === 'fib') return caja(k === 'az' ? 'Azúcar añadida' : 'Fibra', esc(f.c.nombre), ult.map(x => [dia(x, D.length > 7), md[x] && md[x][k] != null ? `${tbNum(md[x][k])} g` : col('sin detalle', 'g')]), ir);
    return caja(k === 'glob' ? 'Días en su meta' : 'Qué días registró', esc(f.c.nombre), ult.map(x => { const m = md[x]; return [dia(x, D.length > 7), !reg(x) ? col('no registró', 'r') : m.goal_kcal && Math.abs(m.kcal - m.goal_kcal) <= m.goal_kcal * 0.1 ? col('en su meta', 'v') : m.goal_kcal ? col(`${tbNum(Math.abs(m.kcal - m.goal_kcal))} kcal ${m.kcal > m.goal_kcal ? 'de más' : 'de menos'}`, 'n') : 'registró']; }), ir);
  }
  // ── Entrenamiento: lo que hizo cada día que le tocaba ──
  function ent(f, k) {
    const X = k === 'perP' || k === 'rpeP' ? f.P : f.S, ir = [['Ver su seguimiento', `tbAbrir('${f.c.id}','entreno')`], ['Sus rutinas', `verEntrenamientoCliente('${f.c.id}')`]];
    if (['per', 'perP', 'rpe', 'rpeP'].includes(k)) {
      const ds = X && X.lista ? X.lista.slice(-9).reverse() : []; if (!ds.length) return '';
      return caja('Lo que entrenó', `${esc(f.c.nombre)}, ${k.endsWith('P') ? 'la semana pasada' : _tb.per.ent === '30' ? 'últimos 30 días' : 'esta semana'}`, ds.map(x => [dia(x.f, ds.length > 7 || _tb.per.ent === '30'), x.hizo ? (x.rpe ? `Hecho, esfuerzo ${tbNum(x.rpe, 1)}` : 'Hecho') : x.f === fmt.hoy() ? col('le toca hoy', 'n') : col('no la hizo', 'r')]), ir);
    }
    const a = f.fc && f.fc.actual; if (!a && !f.R) return '';
    const e = f.fc, s = e.siguiente;
    return caja(`${esc(cicNombre(a || f.R.fase))} de ${n1(f.c)}`, a ? `Del ${cicFecha(a.fecha_inicio)} al ${cicFecha(a.fin)}` : '', [f.R && f.R.planeadas ? ['Entrenos hechos', `${f.R.hechas} de ${f.R.planeadas}`] : null, a ? ['Le queda', e.quedan === 0 ? 'Termina hoy' : `${e.quedan} ${e.quedan === 1 ? 'día' : 'días'}`] : null,
      ['Sus rutinas', (f.rts || []).map(r => esc(r.nombre)).join(', ')], f.iguales ? ['Sin cambiar', col((f.rts || []).filter(r => r.igual).map(r => esc(r.nombre)).join(', '), 'n')] : null, ['El que sigue', s ? esc(cicNombre(s)) : col('No tiene', 'n')], f.ultimo ? ['Último entreno', fecha(f.ultimo)] : null], ir);
  }
  // ── Composición: sus últimas mediciones de ese dato ──
  const COMP = { peso: ['Peso', 'peso', ' kg'], c30: ['Peso', 'peso', ' kg'], grasa: ['% de grasa', 'grasa_pct', ' %'], musc: ['Músculo', 'masa_muscular_smm_kg', ' kg'], cint: ['Cintura', 'cintura', ' cm'] };
  function comp(f, k) {
    const M = f.med || [], ir = [['Ver su composición', `tbAbrir('${f.c.id}','composicion')`]]; if (!M.length) return '';
    if (COMP[k]) {
      const [t, c, u] = COMP[k], xs = M.filter(m => m[c] != null); if (!xs.length) return '';
      const u6 = xs.slice(-6).reverse(), dif = xs.length > 1 ? Number(xs[xs.length - 1][c]) - Number(xs[0][c]) : null;
      return caja(`${t} de ${n1(f.c)}`, `${xs.length} ${xs.length === 1 ? 'medición' : 'mediciones'}`, [...u6.map(m => [fecha(m.fecha), `${tbNum(m[c], 1)}${u}`]), dif != null ? ['Desde la primera', `${dif > 0 ? '+' : dif < 0 ? '−' : ''}${tbNum(Math.abs(dif), 1)}${u}`] : null], ir);
    }
    const u = M[M.length - 1];
    return caja(`Última medición de ${n1(f.c)}`, fecha(u.fecha), [['Peso', u.peso != null ? `${tbNum(u.peso, 1)} kg` : ''], ['Grasa', u.grasa_pct != null ? `${tbNum(u.grasa_pct, 1)} %` : ''], ['Músculo', u.masa_muscular_smm_kg != null ? `${tbNum(u.masa_muscular_smm_kg, 1)} kg` : ''], ['Cintura', u.cintura != null ? `${tbNum(u.cintura, 1)} cm` : ''], f.meta && k === 'meta' ? ['Su meta', `${esc(f.meta.v)}. ${esc(f.meta.sub)}`] : null], k === 'meta' ? [['Revisar su meta', `mtRevisar('${f.c.id}')`], ...ir] : ir);
  }
  const TB = { nut, ent, comp };
  viRegistrar('tb', (id) => { const [t, cid, k] = id.split('|'), f = ((_tb.filas || {})[t] || []).find(x => String(x.c.id) === cid); return f && TB[t] && k !== 'cli' ? TB[t](f, k) : ''; });

  // ── Equipo › Estado: por qué está así ──
  viRegistrar('eq', (cid) => {
    const f = _cpr.datos && (_cpr.datos.filas || []).find(x => String(x.c.id) === cid); if (!f) return '';
    const e = f.eng, s = f.senales.map(x => x.texto.replace(/<[^>]+>/g, ''));
    return caja({ intervenir: 'Por qué toca intervenir', observar: 'Por qué está en observar', normal: 'Va bien', pausa: 'Está en pausa' }[f.estado] || 'Cómo va', `${esc(f.c.nombre)}</p>${s.length ? `<div class="vi-por">${s.slice(0, 3).map(x => `<span>${esc(x)}.</span>`).join('')}</div>` : ''}<p hidden>`, [e ? ['Comida', `${e.comida28} de 28 días`] : null, e ? ['Sin actividad', e.sinActividad == null ? 'nunca ha entrado' : e.sinActividad === 0 ? 'entró hoy' : `${e.sinActividad} ${e.sinActividad === 1 ? 'día' : 'días'}`] : null, ['Medición', f.diasMed == null ? 'nunca' : `hace ${f.diasMed} días`], f.ciclo ? ['Ciclo', `${esc(f.ciclo.nombre)}, le quedan ${f.ciclo.queda} días`] : null, ['Lo que sigue', esc(f.proxima)]], [['Seguimiento', `cpSeguimiento('${cid}')`], ['Sus rutinas', `verEntrenamientoCliente('${cid}')`]]);
  });
  // ── Pagos: sus últimos meses ──
  viRegistrar('pago', (cid) => {
    const D = _pg.d, c = D && D.todos.find(x => String(x.id) === cid); if (!c) return '';
    const m = D.map[cid] || {}, meses = Object.keys(m).filter(x => x <= D.mesActual).sort().reverse(), e = pgEstado(c);
    const mes = (x) => { const t = pgMesNombre(x); return t.charAt(0).toUpperCase() + t.slice(1); };
    const de = (x) => { const p = m[x]; return Number(p.monto) === 0 ? col('sin cobro', 'g') : p.pagado ? col(p.fecha_pago ? `pagado el ${Number(String(p.fecha_pago).slice(8, 10))}` : 'pagado', 'v') : x === D.mesActual ? col(e.t.toLowerCase(), e.tono === 'r' ? 'r' : 'n') : col('sin pagar', 'r'); };
    return caja(`Pagos de ${n1(c)}`, `${c.dia_pago ? `Corte el día ${c.dia_pago}` : 'Sin fecha de corte'}, ${pgMonto(c)}`, [...meses.slice(0, 5).map(x => [mes(x), de(x)]), c.fecha_inicio ? ['Está contigo desde', fecha(c.fecha_inicio)] : null], [['Abrir sus pagos', `pgElegir('${cid}')`]]);
  });

  // ── Las pestañas dicen qué hay adentro ──
  // Al pararse encima crecen un poco y sale una línea. Ninguna cambia de sitio.
  const T = { 'Clientes': 'Uno por uno, con su ciclo y sus rutinas', 'Ciclos por vencer': 'Cuántos días le faltan a cada uno', 'Plantillas de rutinas': 'Las rutinas que reusas', 'Galería de ejercicios': 'Videos, músculos y fichas', 'Editar ciclos': 'Fechas, duración y envío', 'Editar rutinas': 'Los ejercicios de cada día', 'Editar calendario': 'Qué va cada día',
    'Estado': 'Cómo va cada uno y por qué', 'Ángulos': '13 formas de ordenar al equipo', 'Uso de la app': 'Quién la usa y quién se enfría', 'Por cobrar': 'Vencidos, hoy y este mes', 'Tabla 12 meses': 'Cada mes, pagado o no', 'Un cliente': 'Su camino, etapa por etapa', 'Por cliente': 'Qué ha leído cada uno', 'Por contenido': 'Qué es lo más leído', 'Matriz': 'Cada cápsula con cada cliente',
    'Responder': 'Te escribieron y falta contestar', 'Te toca': 'Ya es hora de escribirles', 'Al día': 'Les escribiste hace poco', 'Pausa': 'De viaje o en pausa', 'Por pedir video': 'Toca pedirles un video', 'Videos por revisar': 'Te llegaron y faltan', 'Por pedir': 'Video, fotos o medición',
    'Entrenamiento': 'Calendario, cumplimiento y progreso', 'Alimentación': 'Lo que comió contra su meta', 'Composición': 'Peso, grasa y medidas', 'Aprendizaje': 'Lo que ha leído y visto', 'Resumen': 'Lo principal de la semana', 'Tabla': 'Todos, con sus datos', 'Tarjetas': 'Su contacto y su plan', 'Esta semana y la pasada': 'Las dos, lado a lado', 'Últimos 30 días': 'El último mes completo', 'Esta semana': 'De lunes a hoy', 'Semana pasada': 'De lunes a domingo' };
  document.addEventListener('mouseover', (e) => {
    const b = e.target.closest && e.target.closest('.hj-tb button,.tb-per button,.st-tab'); if (!b || b.dataset.dice != null) return;
    const t = b.textContent.replace(/\s*\d+\s*$/, '').trim(); b.dataset.dice = b.dataset.dicePropio || T[t] || '';
    if (b.dataset.dice && b.title) b.removeAttribute('title');
  });
})();
