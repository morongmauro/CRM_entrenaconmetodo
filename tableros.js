// =====================================================
// TABLEROS GLOBALES · una fila por cliente, como en Toques
// =====================================================
// Alimentación, Entrenamiento, Composición (y Aprendizaje, que ya era una
// tabla por cliente): la visión de todo el equipo de un vistazo. El detalle
// de cada cliente está en Seguimiento, en su pestaña; tocar una fila te
// lleva allá.
//   · Alimentación: lo que registró (días de cuántos), calorías, proteína,
//     carbohidratos, grasa (promedio de los días registrados contra la meta
//     de cada día), azúcar añadida y fibra (g al día), y el cumplimiento
//     global: días dentro de su meta (±10 % de calorías) de todos los días
//     del periodo (los que no registró cuentan como no cumplidos).
//     Sale de /api/coach-data (month_days). Sodio: la app no lo registra.
//   · Entrenamiento: su ciclo, entrenos hechos de los que tocaban y esfuerzo
//     promedio, esta semana y la pasada lado a lado (o los últimos 30 días),
//     el cumplimiento del ciclo y su último entreno. Los días fuera
//     (vacaciones, viaje) no cuentan.
//   · Composición: peso, cambio en 30 días y desde la primera medición,
//     % de grasa, músculo, cintura y si la medición está al día.
// Carga DESPUÉS de nutricion-plus.js, composicion.js, ciclos-vencen.js,
// seguimiento-semana.js y seguimiento-tabs.js.
// =====================================================

const _tb = { per: { nut: 'sem', ent: 'sem' }, orden: {}, filas: {}, cols: {}, defs: {}, fil: {} };
const TB_PER = [['sem', 'Esta semana'], ['pas', 'Semana pasada'], ['30', 'Últimos 30 días']];
// Entrenamiento muestra las dos semanas a la vez.
const TB_PER_ENT = [['sem', 'Esta semana y la pasada'], ['30', 'Últimos 30 días']];
const TB_TONO = { verde: ['#E4F1E7', '#2F7F45'], amarillo: ['#FDEFD9', '#9A5B12'], rojo: ['#FBE3DE', '#B2402B'], gris: ['#F1EEE8', '#6B6F76'], blanco: ['transparent', '#1F1F1F'] };
const tbEsc = (s) => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s == null ? '' : s));
const tbNum = (x, d = 0) => (x == null || !isFinite(x) ? '—' : Number(x).toLocaleString('es-CO', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const tbHace = (f) => { if (!f) return null; return Math.round((Date.parse(fmt.hoy() + 'T12:00:00Z') - Date.parse(String(f).slice(0, 10) + 'T12:00:00Z')) / 864e5); };

function tbRango(per) {
  const hoy = fmt.hoy();
  const lunes = evtSumarDias(hoy, -evtOffsetDia(hoy));
  if (per === 'pas') return [evtSumarDias(lunes, -7), evtSumarDias(lunes, -1)];
  if (per === '30') return [evtSumarDias(hoy, -29), hoy];
  return [lunes, hoy];
}
function tbFechas(a, b) { const out = []; for (let f = a; f <= b && out.length < 400; f = evtSumarDias(f, 1)) out.push(f); return out; }

// Una celda con su color: el número grande y una línea chica debajo.
function tbCelda(valor, sub, tono = 'gris') {
  const [bg, col] = TB_TONO[tono] || TB_TONO.gris;
  return `<div class="tb-c" style="background:${bg};color:${col}"><b>${valor}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
}
const tbTonoPct = (p, [v1, v2], [a1, a2]) => (p == null ? 'gris' : p >= v1 && p <= v2 ? 'verde' : p >= a1 && p <= a2 ? 'amarillo' : 'rojo');

// La tabla: columnas que se ordenan al tocar el título; la fila abre a la persona.
const TB_CON_VENTANA = { nut: 1, ent: 1, comp: 1 };   // sus ventanas: ventanas-tablas.js
function tbTablaHTML(id, vacio = 'No hay clientes activos.') {
  const cols = _tb.cols[id], fil = tbFil(id), filas = (_tb.filas[id] || []).filter(fil ? fil[2] : () => true);
  if (fil && fil !== _tb.defs[id][0]) vacio = 'Nadie en este filtro.';
  const o = _tb.orden[id];
  if (o) {
    const col = cols.find(c => c.k === o.k);
    if (col && col.orden) filas.sort((a, b) => {
      const x = col.orden(a), y = col.orden(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * (o.asc ? 1 : -1);
    });
  }
  return `<div class="tb-wrap"><table class="tb-t" data-tb-tabla="${id}">
    <thead><tr>${cols.map(c => `<th ${c.orden ? `onclick="tbOrdenar('${id}','${c.k}')" class="tb-ord${o && o.k === c.k ? ' on' : ''}"` : ''} title="${tbEsc(c.ayuda || '')}">${c.t}${o && o.k === c.k ? (o.asc ? ' ↑' : ' ↓') : ''}${c.sub ? `<small>${c.sub}</small>` : ''}</th>`).join('')}</tr></thead>
    <tbody>${filas.length ? filas.map(f => `<tr data-tb-fila="${f.c.id}" onclick="tbAbrir('${f.c.id}','${_tb.tab[id]}')">${cols.map(c => `<td ${TB_CON_VENTANA[id] && c.k !== 'com' && c.k !== 'cli' ? `data-vi="tb:${id}|${f.c.id}|${c.k}" data-vi-espera="260"` : ''}>${c.html(f)}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${cols.length}" class="tb-vacio">${vacio}</td></tr>`}</tbody>
  </table></div>`;
}
_tb.tab = { nut: 'comida', ent: 'entreno', comp: 'composicion' };
window.tbOrdenar = (id, k) => {
  const o = _tb.orden[id];
  _tb.orden[id] = o && o.k === k ? { k, asc: !o.asc } : { k, asc: true };
  const caja = document.querySelector(`[data-tb-cuerpo="${id}"]`);
  if (caja) caja.innerHTML = tbTablaHTML(id);
};
window.tbAbrir = (id, tab) => {
  if (tab === 'ficha') return verCliente(id);   // la matriz de Clientes
  if (tab === 'aprende') return apAbrir(id);     // Aprendizaje: se despliega ahí mismo
  if (typeof stTab === 'function') { try { localStorage.setItem('crm:segTab2', tab); } catch (e) { /* nada */ } }
  if (typeof _stTab !== 'undefined') _stTab = tab;
  segIr(id);
};
const tbClienteHTML = (c, sub) => `<div class="tb-cli">${typeof helpers !== 'undefined' ? helpers.avatar(c.nombre, 8) : ''}<div><b>${tbEsc(c.nombre)}</b>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
// Arriba solo el título y sus botones al lado; las explicaciones van al pie.
function tbCabeceraHTML(titulo, id, extra = '') {
  return `<div class="tb-h"><h2>${titulo}</h2>
      <div class="tb-hr">${id ? `<div class="tb-per">${(id === 'ent' ? TB_PER_ENT : TB_PER).map(([k, t]) => `<button type="button" class="${_tb.per[id] === k ? 'on' : ''}" data-tb-per="${k}" onclick="tbPeriodo('${id}','${k}')">${t}</button>`).join('')}</div>` : ''}${extra}</div>
    </div>`;
}
window.tbPeriodo = (id, k) => { _tb.per[id] = k; rerenderView(); };
// UNA sola línea de filtros, cada uno con su número (antes eran cuadritos con
// el número y, debajo, los filtros). defs: [clave, nombre, quiénes, color, ayuda].
const tbChip = ([k, t, , col, ayuda], n, on, clic, attr) => `<button type="button" class="chip tb-chip ${on ? 'active' : ''}${n === 0 && !on ? ' cero' : ''}" aria-pressed="${on}" ${attr}="${k}" title="${tbEsc(ayuda || '')}" onclick="${clic}">${t}${n == null ? '' : ` <b${col && n ? ` style="color:${col}"` : ''}>${n}</b>`}</button>`;
const tbFil = (id) => { const d = _tb.defs[id]; return d ? d.find(x => x[0] === _tb.fil[id]) || d[0] : null; };
function tbFiltrosHTML(id) {
  const sel = tbFil(id), F = _tb.filas[id] || [];
  return `<div class="tb-filtros" data-tb-filtros="${id}">${_tb.defs[id].map(d => tbChip(d, F.filter(d[2]).length, d === sel, `tbFiltrar('${id}','${d[0]}')`, 'data-tb-filtro')).join('')}</div>`;
}
window.tbFiltrar = (id, k) => {
  _tb.fil[id] = _tb.fil[id] === k ? null : k;
  const f = document.querySelector(`[data-tb-filtros="${id}"]`), c = document.querySelector(`[data-tb-cuerpo="${id}"]`);
  if (f) f.outerHTML = tbFiltrosHTML(id);
  if (c) c.innerHTML = tbTablaHTML(id);
};
// La tabla completa: filtros, tabla y pie (promedios del equipo y cómo leerla).
const tbTodoHTML = (id, resumen, notas) => `${tbFiltrosHTML(id)}<div data-tb-cuerpo="${id}">${tbTablaHTML(id)}</div>${tbPieHTML(resumen, notas)}`;
const tbPieHTML = (resumen, notas) => `<div class="tb-pie">${resumen ? `<p class="tb-res">${resumen}</p>` : ''}${notas ? `<p>${notas}</p>` : ''}</div>`;
const tbActivos = async () => (await db.clientes.list()).filter(c => String(c.estado || 'activo').toLowerCase() === 'activo');

// ── ALIMENTACIÓN ────────────────────────────────────────────────────────
// La vista por cliente (la de antes) queda para Seguimiento → Alimentación.
const _tbNutCliente = routes.nutricion;
window.tbNutCliente = _tbNutCliente;
routes.nutricion = async () => {
  view.innerHTML = `${tbCabeceraHTML('Alimentación', 'nut')}
    <div data-tb-nut><div class="card text-sm text-slate-500">Leyendo lo que registró cada cliente…</div></div>`;
  const caja = view.querySelector('[data-tb-nut]');
  const clientes = await tbActivos();
  const [a, b] = tbRango(_tb.per.nut);
  const dias = tbFechas(a, b), N = dias.length;
  let sinApp = 0;
  const filas = [];
  for (const c of clientes) {
    let x = null;
    try { x = typeof esLeerComida === 'function' ? await esLeerComida(c) : null; } catch (e) { x = null; }
    const md = (x && x.month_days) || null;
    if (!md) sinApp++;
    const regs = md ? dias.filter(f => md[f]) : [];
    const ratio = (k, gk) => { const ds = regs.filter(f => md[f][gk]); if (!ds.length) return null; const v = ds.reduce((s, f) => s + (md[f][k] || 0), 0), g = ds.reduce((s, f) => s + md[f][gk], 0); return { pct: Math.round(v / g * 100), prom: Math.round(v / ds.length), meta: Math.round(g / ds.length) }; };
    const prom = (k) => { const ds = regs.filter(f => md[f][k] != null); return ds.length ? ds.reduce((s, f) => s + Number(md[f][k]), 0) / ds.length : null; };
    const enMeta = regs.filter(f => md[f].goal_kcal && Math.abs(md[f].kcal - md[f].goal_kcal) <= md[f].goal_kcal * 0.1).length;
    filas.push({ c, md, dias, sinApp: !md, reg: regs.length, N, regPct: N ? Math.round(regs.length / N * 100) : null,
      kcal: ratio('kcal', 'goal_kcal'), p: ratio('p', 'gp'), cc: ratio('c', 'gc'), g: ratio('g', 'gg'),
      az: prom('az'), fib: prom('fib'), enMeta, glob: md && N ? Math.round(enMeta / N * 100) : null });
  }
  if (!caja.isConnected) return;
  const sub = (r, u = '') => (r ? `${tbNum(r.prom)}${u} de ${tbNum(r.meta)}${u}` : '');
  const macro = (r, u, v, am) => (r ? tbCelda(`${r.pct} %`, sub(r, u), tbTonoPct(r.pct, v, am)) : tbCelda('—', 'sin datos'));
  _tb.cols.nut = [
    { k: 'cli', t: 'Cliente', orden: f => f.c.nombre, html: f => tbClienteHTML(f.c, f.sinApp ? 'Sin conexión con su app' : '') },
    { k: 'com', t: 'Comentario', ayuda: 'Lo que quieres recordar. Solo lo ves tú.', html: f => cmCelda(f.c.id, 'comida') },
    { k: 'reg', t: 'Registró', sub: 'días del periodo', orden: f => f.regPct, ayuda: 'Días con algo registrado de los días del periodo', html: f => (f.sinApp ? tbCelda('—', '') : tbCelda(`${f.reg} de ${f.N}`, `${f.regPct} %`, f.regPct >= 80 ? 'verde' : f.regPct >= 50 ? 'amarillo' : 'rojo')) },
    { k: 'kcal', t: 'Calorías', sub: 'vs su meta', orden: f => f.kcal && f.kcal.pct, html: f => macro(f.kcal, '', [90, 110], [80, 120]) },
    { k: 'p', t: 'Proteína', sub: 'vs su meta', orden: f => f.p && f.p.pct, html: f => macro(f.p, ' g', [90, 130], [75, 145]) },
    { k: 'c', t: 'Carbohidratos', sub: 'vs su meta', orden: f => f.cc && f.cc.pct, html: f => macro(f.cc, ' g', [85, 115], [70, 130]) },
    { k: 'g', t: 'Grasa', sub: 'vs su meta', orden: f => f.g && f.g.pct, html: f => macro(f.g, ' g', [85, 115], [70, 130]) },
    { k: 'az', t: 'Azúcar añadida', sub: 'g al día', ayuda: 'Ideal menos de 25 g al día; más de 50 g es mucho', orden: f => f.az, html: f => (f.az == null ? tbCelda('—', 'sin detalle') : tbCelda(`${tbNum(f.az)} g`, f.az <= 25 ? 'bien' : f.az <= 50 ? 'alto' : 'muy alto', f.az <= 25 ? 'verde' : f.az <= 50 ? 'amarillo' : 'rojo')) },
    { k: 'fib', t: 'Fibra', sub: 'g al día', ayuda: 'Ideal 25 g o más al día', orden: f => f.fib, html: f => (f.fib == null ? tbCelda('—', 'sin detalle') : tbCelda(`${tbNum(f.fib)} g`, f.fib >= 25 ? 'bien' : f.fib >= 15 ? 'baja' : 'muy baja', f.fib >= 25 ? 'verde' : f.fib >= 15 ? 'amarillo' : 'rojo')) },
    { k: 'glob', t: 'Cumplimiento', sub: 'días en su meta', ayuda: 'Días dentro de ±10 % de su meta de calorías, de todos los días del periodo (los que no registró cuentan como no cumplidos)', orden: f => f.glob, html: f => (f.glob == null ? tbCelda('—', '') : tbCelda(`${f.glob} %`, `${f.enMeta} de ${f.N} días`, f.glob >= 70 ? 'verde' : f.glob >= 40 ? 'amarillo' : 'rojo')) },
  ];
  _tb.filas.nut = filas;
  if (!_tb.orden.nut) _tb.orden.nut = { k: 'glob', asc: true };
  const conApp = filas.filter(f => !f.sinApp);
  const pr = (xs) => (xs.length ? Math.round(xs.reduce((s, v) => s + v, 0) / xs.length) : null);
  _tb.defs.nut = [['todos', 'Todos', () => true],
    ['nada', 'No registraron nada', f => !f.sinApp && !f.reg, '#B2402B', 'En el periodo que elegiste'],
    ['prote', 'Proteína baja', f => !f.sinApp && f.p && f.p.pct < 80, '#9A5B12', 'Menos del 80 % de su meta'],
    ...(sinApp ? [['sinapp', 'Sin conexión con su app', f => f.sinApp, '#9A5B12']] : [])];
  const v = (x) => (x == null ? '—' : `${x} %`);
  caja.innerHTML = tbTodoHTML('nut', !conApp.length ? '' : `Todo el equipo registró <b>${v(pr(conApp.map(f => f.regPct)))}</b> de los días y estuvo en su meta <b>${v(pr(conApp.map(f => f.glob)))}</b> de los días.`,
    'Toca un cliente para ver su detalle en Seguimiento. Calorías y macros: el promedio de los días que registró contra la meta de cada día. Cumplimiento: días dentro de ±10 % de su meta de calorías, de todos los días del periodo. Sodio: la app todavía no lo registra.');
};

// ── ENTRENAMIENTO ───────────────────────────────────────────────────────
routes['tablero-entreno'] = async () => {
  view.innerHTML = `${tbCabeceraHTML('Entrenamiento', 'ent', '<button type="button" class="btn btn-secondary btn-sm" onclick="navigate(\'entrenamiento\')">Ir a Rutinas</button>')}
    <div data-tb-ent><div class="card text-sm text-slate-500">Leyendo los entrenos de cada cliente…</div></div>`;
  const caja = view.querySelector('[data-tb-ent]');
  // Con «Esta semana y la pasada» se leen las dos; cada una es una columna.
  const dos = _tb.per.ent !== '30';
  const [a, b] = tbRango(dos ? 'sem' : '30');
  const [pa, pb] = dos ? tbRango('pas') : [null, null];
  const desde = pa || a;
  let filasCic = [], resumen = {}, ses = [];
  try { filasCic = typeof cicDatos === 'function' ? await cicDatos() : []; } catch (e) { filasCic = []; }
  try { resumen = typeof entResumenCiclos === 'function' ? await entResumenCiclos(Object.fromEntries(filasCic.map(f => [f.cliente.id, f]))) : {}; } catch (e) { resumen = {}; }
  try { const r = await sb.from('sesiones').select('cliente_id, fecha, estado, rpe').gte('fecha', evtSumarDias(a, -60)).lte('fecha', b); ses = r.data || []; } catch (e) { ses = []; }
  try { if (typeof ausCargar === 'function') await ausCargar(); } catch (e) { /* sin ausencias */ }
  // Lo que tocaba cada día sale del ciclo que iba ESE día: si el ciclo cambió
  // el lunes, la semana pasada se mide con el plan del ciclo anterior.
  const finDe = (x) => (typeof cicFin === 'function' ? cicFin(x) : b);
  const fasesDe = (fc) => (fc.fases || []).filter(x => x.fecha_inicio && x.fecha_inicio <= b && finDe(x) >= desde);
  const diasDe = {};
  try {
    const ids = [...new Set(filasCic.flatMap(fc => fasesDe(fc).map(x => x.id)))];
    for (let i = 0; i < ids.length; i += 80) {
      const { data } = await sb.from('rutinas').select('*').in('fase_id', ids.slice(i, i + 80));
      (data || []).filter(x => !x.archivada && !x.complementaria).forEach(x => (x.dias_semana || []).forEach(d => { (diasDe[x.fase_id] ||= new Set()).add(d); }));
    }
  } catch (e) { /* sin rutinas: no hay plan que comparar */ }
  if (!caja.isConnected) return;
  const hoy = fmt.hoy();
  const filas = filasCic.map(fc => {
    const c = fc.cliente, R = resumen[c.id] || null;
    const fuera = typeof ausFueraDe === 'function' ? ausFueraDe(c.id) : new Set();
    const fs = fasesDe(fc).sort((x, y) => (x.fecha_inicio < y.fecha_inicio ? 1 : -1));
    const mias = ses.filter(s => s.cliente_id === c.id && s.estado === 'completada');
    const medir = (x, y) => {
      const tocaba = tbFechas(x, y).filter(f => {
        if (f > hoy || fuera.has(f)) return false;
        const fase = fs.find(q => f >= q.fecha_inicio && f <= finDe(q));
        return !!(fase && diasDe[fase.id] && diasDe[fase.id].has(evtCodigoDe(f)));
      }), plan = tocaba.length;
      const suyas = mias.filter(s => String(s.fecha).slice(0, 10) >= x && String(s.fecha).slice(0, 10) <= y);
      const hechas = new Set(suyas.map(s => String(s.fecha).slice(0, 10))).size;
      const rpes = suyas.map(s => Number(s.rpe)).filter(v => v > 0);
      const lista = [...new Set([...tocaba, ...suyas.map(s => String(s.fecha).slice(0, 10))])].sort().map(f => { const s = suyas.find(q => String(q.fecha).slice(0, 10) === f); return { f, hizo: !!s, rpe: s && Number(s.rpe) > 0 ? Number(s.rpe) : null }; });
      return { lista, plan, hechas, pct: plan ? Math.min(100, Math.round(hechas / plan * 100)) : null, rpe: rpes.length ? rpes.reduce((s, v) => s + v, 0) / rpes.length : null };
    };
    const S = medir(a, b), P = pa ? medir(pa, pb) : null;
    const ultimo = mias.map(s => String(s.fecha).slice(0, 10)).filter(f => f <= hoy).sort().pop() || null;
    const semana = R ? Math.floor((tbHace(R.fase.fecha_inicio) || 0) / 7) + 1 : null;
    // Rutinas del ciclo contra las del anterior (cicRutinas en ciclos-vencen.js):
    // cuántas quedaron con los mismos ejercicios.
    const rts = (fc.rutinas || []).filter(x => x.n);
    const iguales = fc.previo ? rts.filter(x => x.igual).length : null;
    return { c, R, fc, rts, iguales, S, P, ultimo, dUlt: tbHace(ultimo), semana,
      fueraHoy: fuera.has(hoy) };
  });
  const tono = (p) => (p == null ? 'gris' : p >= 80 ? 'verde' : p >= 50 ? 'amarillo' : 'rojo');
  // Una columna por semana: entrenos hechos y esfuerzo.
  const colEnt = (k, q, sub, ayuda) => ({ k, t: 'Entrenos', sub, ayuda: `${ayuda} (sin contar los días fuera)`, orden: f => f[q].pct,
    html: f => { const x = f[q]; return x.plan ? tbCelda(`${x.hechas} de ${x.plan}`, `${x.pct} %`, tono(x.pct)) : tbCelda(x.hechas ? `${x.hechas}` : '—', x.hechas ? 'sin plan' : 'no le tocaba'); } });
  const colRpe = (k, q, sub) => ({ k, t: 'Esfuerzo', sub, ayuda: 'Promedio del 1 al 10 que marcó al terminar cada rutina', orden: f => f[q].rpe,
    html: f => { const v = f[q].rpe; return v == null ? tbCelda('—', 'sin dato') : tbCelda(tbNum(v, 1), v >= 9 ? 'muy alto' : v >= 6 ? 'bueno' : 'bajo', v >= 6 && v < 9 ? 'verde' : 'amarillo'); } });
  _tb.cols.ent = [
    { k: 'cli', t: 'Cliente', orden: f => f.c.nombre, html: f => tbClienteHTML(f.c, f.fueraHoy ? 'Fuera hoy (no cuenta)' : '') },
    { k: 'com', t: 'Comentario', ayuda: 'Lo que quieres recordar. Solo lo ves tú.', html: f => cmCelda(f.c.id, 'entreno') },
    { k: 'cic', t: 'Ciclo', orden: f => (f.R ? f.semana : null), html: f => (f.R ? `<div class="tb-tx"><b>${tbEsc(f.R.fase.nombre || 'Ciclo')}</b><small>semana ${Math.min(f.semana, f.R.fase.semanas || f.semana)} de ${f.R.fase.semanas || '?'} · ${f.R.quedan > 0 ? `quedan ${f.R.quedan} días` : 'terminó'}</small></div>` : '<div class="tb-tx"><b>Sin ciclo</b><small>ármalo en Rutinas</small></div>') },
    { k: 'rut', t: 'Rutinas', sub: 'vs ciclo anterior', ayuda: 'Cuántas rutinas del ciclo actual tienen los mismos ejercicios que en el ciclo anterior', orden: f => (f.iguales == null ? -1 : f.rts.length ? f.iguales / f.rts.length : 0), html: f => tbRutHTML(f) },
    ...(dos ? [colEnt('per', 'S', 'esta semana', 'Entrenos hechos de los que le tocaban de lunes a hoy'), colEnt('perP', 'P', 'semana pasada', 'Entrenos hechos de los que le tocaban de lunes a domingo pasados')]
      : [colEnt('per', 'S', 'últimos 30 días', 'Entrenos hechos de los que le tocaban en los últimos 30 días')]),
    ...(dos ? [colRpe('rpe', 'S', 'esta semana'), colRpe('rpeP', 'P', 'semana pasada')] : [colRpe('rpe', 'S', 'últimos 30 días')]),
    { k: 'ciclo', t: 'Cumplimiento', sub: 'del ciclo', ayuda: 'Entrenos hechos de los que le tocaban desde que empezó el ciclo', orden: f => (f.R ? f.R.pct : null), html: f => (f.R && f.R.planeadas ? tbCelda(`${f.R.pct} %`, `${f.R.hechas} de ${f.R.planeadas}`, tono(f.R.pct)) : tbCelda('—', '')) },
    { k: 'ult', t: 'Último entreno', orden: f => f.dUlt, html: f => (f.ultimo ? tbCelda(f.dUlt === 0 ? 'Hoy' : f.dUlt === 1 ? 'Ayer' : `Hace ${f.dUlt} días`, typeof fmt.fechaCorta === 'function' ? fmt.fechaCorta(f.ultimo) : f.ultimo, f.dUlt <= 3 ? 'verde' : f.dUlt <= 7 ? 'amarillo' : 'rojo') : tbCelda('Nunca', '', 'rojo')) },
  ];
  _tb.filas.ent = filas;
  if (!_tb.orden.ent) _tb.orden.ent = { k: 'per', asc: true };
  if (!_tb.cols.ent.some(c => c.k === _tb.orden.ent.k)) _tb.orden.ent = { k: 'per', asc: true };
  const pr = (xs) => (xs.length ? Math.round(xs.reduce((s, v) => s + v, 0) / xs.length) : null);
  const equipo = (q) => { const v = pr(filas.filter(f => f[q] && f[q].plan).map(f => f[q].pct)); return v == null ? '—' : `${v} %`; };
  const cero = (q) => filas.filter(f => f[q] && f[q].plan && !f[q].hechas).length;
  _tb.defs.ent = [['todos', 'Todos', () => true],
    ['cero', 'No entrenaron', f => f.S && f.S.plan && !f.S.hechas, '#B2402B', dos ? 'Esta semana, de los que les tocaba' : 'En los últimos 30 días, de los que les tocaba'],
    ['siete', 'Más de 7 días sin entrenar', f => f.dUlt == null || f.dUlt > 7, '#9A5B12'],
    ['igual', 'Rutinas sin cambiar', f => f.fc && f.fc.sinCambio, '#B2402B', 'Iguales a su ciclo anterior'],
    ['sinciclo', 'Sin ciclo', f => !f.R, '#9A5B12', 'Para armar en Rutinas']];
  caja.innerHTML = tbTodoHTML('ent', dos ? `Cumplimiento de todo el equipo: <b>${equipo('S')}</b> esta semana y <b data-tb-antes>${equipo('P')}</b> la pasada. No entrenaron: <b>${cero('S')}</b> esta semana y <b>${cero('P')}</b> la pasada.` : `Cumplimiento de todo el equipo en los últimos 30 días: <b>${equipo('S')}</b>.`,
    'Toca un cliente para ver su detalle en Seguimiento. Entrenos: los hechos de los que le tocaban por su plan semanal. Esta semana cuenta de lunes a hoy; la pasada, completa. Los días de vacaciones o viaje no cuentan. Esfuerzo: el promedio que marcó al terminar cada rutina.');
};

// La celda «Rutinas vs ciclo anterior»: igual (rojo), en parte (ámbar),
// cambiadas (verde) o primer ciclo; y si el siguiente ya está armado.
function tbRutHTML(f) {
  const fc = f.fc || {};
  if (!fc.base) return tbCelda('—', 'sin ciclo');
  const sem = f.R ? Math.min(f.semana, f.R.fase.semanas || f.semana) : null;
  const tot = f.R ? (f.R.fase.semanas || null) : null;
  const final = sem && tot && sem >= tot - 1;
  const sig = fc.siguiente ? (fc.sigSinCambio ? 'el siguiente también igual' : 'siguiente ciclo listo') : '';
  if (!f.rts.length) return tbCelda('Sin ejercicios', sig || 'rutinas vacías', 'rojo');
  if (f.iguales == null) return tbCelda('Primer ciclo', sig || 'no hay con qué comparar');
  const pc = fc.porCat || {};
  // Lo grande: la fuerza principal (si no tiene, todas juntas).
  const p = pc.principal && pc.principal.n ? pc.principal : { n: f.rts.length, iguales: f.iguales };
  const estado = (x) => (!x.n ? ['vacías', 'rojo'] : x.iguales === x.n ? ['igual', 'rojo'] : x.iguales ? [`${x.iguales} de ${x.n} igual`, 'amarillo'] : ['cambiada' + (x.n > 1 ? 's' : ''), 'verde']);
  const [txt, tono] = p.iguales === p.n ? ['Igual al anterior', 'rojo'] : p.iguales ? [`${p.iguales} de ${p.n} igual`, 'amarillo'] : ['Cambiadas', 'verde'];
  const sub = `Fuerza principal${p.iguales === p.n ? ` · ${p.n} de ${p.n} sin cambio${final && !fc.siguiente ? ' · cierra pronto' : ''}` : p.iguales ? ` · ${p.n - p.iguales} cambiaron` : ` · ${p.n} de ${p.n} nuevas`}`;
  // Debajo, Plan B y complementarias, cada una con su estado.
  const otras = [['b', 'Plan B'], ['comp', 'Complementarias']].filter(([k]) => pc[k]).map(([k, t]) => {
    const x = pc[k];
    if (!x.antes) return `<div class="tb-rut-o"><span>${t}</span><i class="tb-rut-gris">nuevo en este ciclo</i></div>`;
    const [e, to] = estado(x);
    return `<div class="tb-rut-o"><span>${t}</span><i class="tb-rut-${to}">${e}</i></div>`;
  }).join('');
  const malo = tono !== 'verde' || /tb-rut-(rojo|amarillo)/.test(otras);
  const ir = malo ? `<button type="button" class="tb-ir" onclick="event.stopPropagation();verEntrenamientoCliente('${f.c.id}')">Ver rutinas</button>` : '';
  return tbCelda(txt, sub + (sig ? ' · ' + sig : ''), tono) + (otras ? `<div class="tb-rut-otras">${otras}</div>` : '') + ir;
}

// ── COMPOSICIÓN ─────────────────────────────────────────────────────────
// ¿Su meta nutricional cuadra con su peso de hoy y con su objetivo? La cuenta
// es la misma de «Metas del equipo» y del aviso de Composición
// (compClasificar → compEvaluarMeta: ±2,5 kg o 3 % del peso, ±2 puntos de
// grasa o ±100 kcal al recalcular con su objetivo). Solo lee: «Ajustar» abre su
// calculadora. `n` ordena: primero lo que hay que atender.
function tbMeta(c, meds, metas) {
  if (typeof compClasificar !== 'function') return null;
  if (metas == null) return { n: 7, tono: 'gris', v: '—', sub: 'no se pudo leer' };
  const f = compClasificar(c, meds, metas), av = f.aviso, ref = av && av.ref;
  const kcal = Number((ref && ref.kcal) || c.meta_calorias) || null, k = (x) => `${tbNum(x)} kcal`, kg = (x) => `${tbNum(x, 1)} kg`;
  if (!kcal) return { n: 0, tono: 'rojo', v: 'Sin meta', sub: f.ultima ? 'ya se puede calcular' : 'falta medirse primero', boton: f.ultima ? 'Calcular' : null };
  if (f.dias == null || f.dias > COMP_DIAS_AL_DIA) return { n: 3, tono: 'gris', v: 'No se sabe', sub: `${k(kcal)}; ${f.dias == null ? 'nunca se ha medido' : 'su medición es vieja'}` };
  // El objetivo escrito y el de la calculadora se contradicen (bajar con superávit, o al revés).
  const t = String(c.objetivo || '').toLowerCase(), o = String(c.objetivo_calorico || ''), pierde = /perd|baj|defin|grasa|adelgaz/.test(t), gana = /gan|m[uú]sc|volum|masa|subir|recomp/.test(t);
  if ((pierde && !gana && /^superavit/.test(o)) || (gana && !pierde && /^deficit/.test(o))) return { n: 1, tono: 'rojo', v: 'No va con su objetivo', sub: `${k(kcal)} es para ${/^deficit/.test(o) ? 'bajar' : 'subir'} de peso`, boton: 'Ajustar' };
  const kgRef = ref && ref.peso_kg != null ? Number(ref.peso_kg) : null, cambioKg = av && av.dPeso != null && kgRef != null && Math.abs(av.dPeso) >= Math.max(COMP_UMBRALES.kg, kgRef * COMP_UMBRALES.kg_pct);
  const cambioGr = av && av.dGrasa != null && Math.abs(av.dGrasa) >= COMP_UMBRALES.grasa_pp;
  // Una meta puesta a mano o por su gasto real no tiene que dar igual a la fórmula.
  const propia = /gasto real|agente|manual/i.test(`${(ref && (ref.metodo || ref.origen)) || ''} ${c.meta_metodo || ''}`);
  if (f.genuino && (cambioKg || cambioGr || !propia)) {
    const por = cambioKg ? `${av.dPeso < 0 ? 'bajó' : 'subió'} ${kg(Math.abs(av.dPeso))}` : cambioGr ? `${av.dGrasa < 0 ? 'bajó' : 'subió'} ${tbNum(Math.abs(av.dGrasa), 1)} puntos de grasa` : 'no da igual al recalcular';
    const a = av.propuesta && Math.abs(av.propuesta.kcal - kcal) >= 50 ? av.propuesta.kcal : null;
    return { n: 1, tono: 'amarillo', v: a ? `Ajustar a ${tbNum(a)}` : 'Recalcular', sub: `tiene ${k(kcal)}; ${por}`, boton: 'Ajustar' };
  }
  if (f.sinReferencia) return { n: 2, tono: 'amarillo', v: 'Recalcular', sub: `${k(kcal)}; no guarda con qué peso`, boton: 'Ajustar' };
  if (av && av.nivel === 'revisar' && !f.genuino) return { n: 5, tono: 'gris', v: k(kcal), sub: 'la dejaste así' };
  // Sin los datos de la ficha solo se puede decir que cuadra con el peso, no con el objetivo.
  if (!av || !av.propuesta) return { n: 4, tono: 'gris', v: k(kcal), sub: 'cuadra con su peso; falta su objetivo en la ficha' };
  return { n: 6, tono: 'verde', v: 'Al día', sub: `${k(kcal)}, con ${kg(kgRef != null ? kgRef : f.ultima.peso)}` };
}
const tbMetaHTML = (c, m) => (!m ? tbCelda('—', '') : `<div class="tb-meta" data-tb-meta="${m.n}">${tbCelda(m.v, m.sub, m.tono)}${m.boton ? `<button type="button" class="btn btn-secondary btn-sm" data-tb-meta-ir onclick="event.stopPropagation();mtRevisar('${c.id}')">${m.boton}</button>` : ''}</div>`);
// La vista por cliente queda para Seguimiento → Composición. «Metas del
// equipo» sigue aquí, con su botón.
const _tbCompCliente = routes.composicion;
window.tbCompCliente = _tbCompCliente;
// Desde «Metas del equipo» (Revisar, tocar un nombre) se sigue abriendo su
// composición aquí mismo, con la calculadora; el menú vuelve al tablero.
routes.composicion = async () => {
  if (typeof _comp !== 'undefined' && (_comp.vistaEquipo || _comp.porCliente)) return _tbCompCliente();
  view.innerHTML = `${tbCabeceraHTML('Composición', null,
    '<button type="button" class="btn btn-secondary btn-sm" data-comp-ver-equipo onclick="compVerEquipo(true)">Metas del equipo</button>')}
    <div data-tb-comp><div class="card text-sm text-slate-500">Leyendo las mediciones…</div></div>`;
  const caja = view.querySelector('[data-tb-comp]');
  const clientes = await tbActivos();
  let meds = [], metas = null;
  await Promise.all([
    (async () => { try { const r = await sb.from('mediciones_corporales').select('*').order('fecha', { ascending: true }); meds = r.data || []; } catch (e) { meds = []; } })(),
    (async () => { try { const r = await sb.from('metas_historial').select('*').order('fecha', { ascending: false }).order('created_at', { ascending: false }); metas = r.error ? null : r.data || []; } catch (e) { metas = null; } })(),
  ]);
  if (!caja.isConnected) return;
  const hoy = fmt.hoy();
  const filas = clientes.map(c => {
    const m = meds.filter(x => x.cliente_id === c.id && x.fecha);
    const conPeso = m.filter(x => x.peso != null);
    const ult = m[m.length - 1] || null, uP = conPeso[conPeso.length - 1] || null, pP = conPeso[0] || null;
    const hace30 = evtSumarDias(hoy, -30);
    const ref30 = conPeso.filter(x => x.fecha <= hace30).pop() || null;
    const ultDe = (k) => m.filter(x => x[k] != null).pop() || null;
    const primDe = (k) => m.find(x => x[k] != null) || null;
    const d = (k) => { const u = ultDe(k), p = primDe(k); return u ? { v: Number(u[k]), cambio: p && p !== u ? Number(u[k]) - Number(p[k]) : null } : null; };
    return { c, med: m, ult, dias: ult ? tbHace(ult.fecha) : null,
      peso: uP ? Number(uP.peso) : null, c30: uP && ref30 && uP.fecha > hace30 ? Number(uP.peso) - Number(ref30.peso) : null,
      cIni: uP && pP && pP !== uP ? Number(uP.peso) - Number(pP.peso) : null,
      grasa: d('grasa_pct'), musc: d('masa_muscular_smm_kg'), cint: d('cintura'), objetivo: c.objetivo || '', meta: tbMeta(c, m, metas && metas.filter(x => x.cliente_id === c.id)) };
  });
  const baja = (f) => /baja|perder|grasa|defin/i.test(f.objetivo), sube = (f) => /gan|subir|masa|músculo|musculo|volumen/i.test(f.objetivo);
  const tonoCambio = (f, x, kind) => {
    if (x == null || Math.abs(x) < 0.05) return 'gris';
    if (kind === 'grasa' || kind === 'cint') return x < 0 ? 'verde' : 'amarillo';
    if (kind === 'musc') return x > 0 ? 'verde' : 'amarillo';
    return baja(f) ? (x < 0 ? 'verde' : 'amarillo') : sube(f) ? (x > 0 ? 'verde' : 'amarillo') : 'gris';
  };
  const sg = (x, u) => (x == null ? '' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${tbNum(Math.abs(x), 1)}${u}`);
  const conCambio = (f, o, u, kind) => (o ? tbCelda(`${tbNum(o.v, 1)}${u}`, o.cambio == null ? 'una medición' : `${sg(o.cambio, u)} desde la primera`, tonoCambio(f, o.cambio, kind)) : tbCelda('—', 'sin dato'));
  _tb.cols.comp = [
    { k: 'cli', t: 'Cliente', orden: f => f.c.nombre, html: f => tbClienteHTML(f.c, tbEsc(f.objetivo.split(',')[0] || '')) },
    { k: 'com', t: 'Comentario', ayuda: 'Lo que quieres recordar. Solo lo ves tú.', html: f => cmCelda(f.c.id, 'composicion') },
    { k: 'peso', t: 'Peso', sub: 'último', orden: f => f.peso, html: f => (f.peso == null ? tbCelda('—', 'sin peso') : tbCelda(`${tbNum(f.peso, 1)} kg`, f.cIni == null ? 'una medición' : `${sg(f.cIni, ' kg')} desde la primera`, tonoCambio(f, f.cIni, 'peso'))) },
    { k: 'meta', t: 'Meta nutricional', sub: 'según su peso y objetivo', ayuda: 'Se recalcula con su última medición y su objetivo. Avisa si cambió 2,5 kg (o 3 % de su peso), 2 puntos de grasa o 100 kcal', orden: f => f.meta && f.meta.n, html: f => tbMetaHTML(f.c, f.meta) },
    { k: 'c30', t: 'Cambio', sub: 'últimos 30 días', orden: f => f.c30, html: f => (f.c30 == null ? tbCelda('—', 'sin medición reciente') : tbCelda(sg(f.c30, ' kg') || '0 kg', '', tonoCambio(f, f.c30, 'peso'))) },
    { k: 'grasa', t: '% grasa', orden: f => f.grasa && f.grasa.v, html: f => conCambio(f, f.grasa, ' %', 'grasa') },
    { k: 'musc', t: 'Músculo', sub: 'kg', orden: f => f.musc && f.musc.v, html: f => conCambio(f, f.musc, ' kg', 'musc') },
    { k: 'cint', t: 'Cintura', sub: 'cm', orden: f => f.cint && f.cint.v, html: f => conCambio(f, f.cint, ' cm', 'cint') },
    { k: 'med', t: 'Última medición', ayuda: 'Al día: menos de 6 semanas', orden: f => f.dias, html: f => (f.ult ? tbCelda(f.dias === 0 ? 'Hoy' : `Hace ${f.dias} días`, f.dias <= 42 ? 'al día' : 'toca medir', f.dias <= 42 ? 'verde' : f.dias <= 60 ? 'amarillo' : 'rojo') : tbCelda('Nunca', 'toca medir', 'rojo')) },
  ];
  _tb.filas.comp = filas;
  if (!_tb.orden.comp) _tb.orden.comp = { k: 'med', asc: false };
  _tb.defs.comp = [['todos', 'Todos', () => true],
    ['toca', 'Toca medir', f => f.dias == null || f.dias > 42, '#B2402B', 'Más de 6 semanas o nunca'],
    ['meta', 'Meta por ajustar', f => f.meta && f.meta.n <= 2, '#9A5B12', 'No cuadra con su peso u objetivo'],
    ['bajo', 'Bajaron de peso', f => f.c30 != null && f.c30 < -0.2, '', 'En 30 días'],
    ['subio', 'Subieron de peso', f => f.c30 != null && f.c30 > 0.2, '', 'En 30 días'],
    ['aldia', 'Medición al día', f => f.dias != null && f.dias <= 42, '', 'Menos de 6 semanas']];
  caja.innerHTML = tbTodoHTML('comp', '', 'Toca un cliente para ver su detalle en Seguimiento. Verde: va hacia su objetivo (bajar o subir de peso, menos grasa o cintura, más músculo). Al día: medido hace menos de 6 semanas. La meta nutricional solo avisa: la cambias tú en su calculadora.');
};

(function () {
  if (typeof window.mtRevisar === 'function') { const base = window.mtRevisar; window.mtRevisar = (id) => { _comp.porCliente = true; return base(id); }; }
  if (typeof window.compAbrirCliente === 'function') { const base = window.compAbrirCliente; window.compAbrirCliente = (id) => { _comp.porCliente = true; return base(id); }; }
  if (typeof window.compVerEquipo === 'function') { const base = window.compVerEquipo; window.compVerEquipo = (on) => { if (!on) _comp.porCliente = false; return base(on); }; }
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('.nav-item[data-view="composicion"]') : null;
    if (b && typeof _comp !== 'undefined') { _comp.porCliente = false; _comp.vistaEquipo = false; }
  }, true);
})();

// ── En el menú: «Entrenamiento» en Tableros y tablas ─────────────────────
(function () {
  try {
    if (document.querySelector('.nav-item[data-view="tablero-entreno"]')) return;
    const base = document.querySelector('.nav-item[data-view="nutricion"]') || document.querySelector('.nav-item');
    if (!base) return;
    const btn = base.cloneNode(false);
    btn.dataset.view = 'tablero-entreno';
    btn.classList.remove('active');
    btn.textContent = 'Entrenamiento';
    base.after(btn);
    btn.addEventListener('click', () => navigate('tablero-entreno'));
  } catch (e) { /* si el menú cambia, no rompe nada */ }
})();

// ── Estilos ─────────────────────────────────────────────────────────────
(function () {
  if (document.getElementById('tb-css')) return;
  const s = document.createElement('style');
  s.id = 'tb-css';
  s.textContent = `
  .tb-h{display:flex;align-items:center;gap:10px 20px;flex-wrap:wrap;margin-bottom:12px}
  .tb-h h2{font-size:26px;font-weight:800;margin:0;letter-spacing:-.02em;color:#1F1F1F}
  .tb-hr{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .tb-per{display:flex;gap:4px;background:#ECE9E2;border-radius:999px;padding:4px}
  .tb-per button{border:0;background:transparent;border-radius:999px;padding:7px 14px;font:inherit;font-size:13px;font-weight:700;color:#55565B;cursor:pointer}
  .tb-per button.on{background:#1F1F1F;color:#fff}
  .tb-wrap{background:#fff;border:1px solid #ECE9E2;border-radius:16px;overflow:auto}
  .tb-t{width:100%;border-collapse:collapse;min-width:900px}
  .tb-t th{position:sticky;top:0;background:#FAF9F6;text-align:left;font-size:12.5px;font-weight:700;color:#55565B;padding:10px 8px;border-bottom:1px solid #ECE9E2;white-space:nowrap}
  .tb-t th small{display:block;font-size:11px;font-weight:500;color:#9A9A9A}
  .tb-t th.tb-ord{cursor:pointer}
  .tb-t th.tb-ord:hover,.tb-t th.on{color:#1F1F1F}
  .tb-t td{padding:6px 8px;border-bottom:1px solid #F1EEE8;vertical-align:middle}
  .tb-tx{min-width:104px}
  .tb-t tbody tr{cursor:pointer}
  .tb-t tbody tr:hover td{background:#FBFAF7}
  .tb-meta{display:flex;align-items:center;gap:8px}.tb-meta .tb-c{min-width:150px}.tb-meta .tb-c small{white-space:normal}
  .tb-c{border-radius:10px;padding:6px 9px;min-width:84px;display:flex;flex-direction:column;line-height:1.2}
  .tb-c b{font-size:14.5px}
  .tb-c small{font-size:11px;opacity:.85;white-space:nowrap}
  [data-tb-tabla="ent"] td:nth-child(4) .tb-c small{white-space:normal}
  .tb-cli{display:flex;align-items:center;gap:10px;min-width:170px}
  .tb-cli b{display:block;font-size:14px;color:#1F1F1F}
  .tb-cli small{display:block;font-size:11.5px;color:#8A8F98;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .tb-tx b{display:block;font-size:13.5px}
  .tb-tx small{display:block;font-size:11.5px;color:#8A8F98}
  .tb-rut-otras{margin-top:6px;display:flex;flex-direction:column;gap:3px}
  .tb-rut-o{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:#55565B}
  .tb-rut-o i{font-style:normal;font-weight:700}
  .tb-rut-rojo{color:#B2402B}.tb-rut-amarillo{color:#9A5B12}.tb-rut-verde{color:#2F6B3C}.tb-rut-gris{color:#8A8F98;font-weight:500!important}
  .tb-ir{margin-top:6px;border:1px solid #E2DFD8;background:#fff;border-radius:999px;padding:3px 10px;font:inherit;font-size:12px;font-weight:600;color:#1F1F1F;cursor:pointer}
  .tb-ir:hover{background:#F3F1EB}
  .tb-vacio{text-align:center;color:#8A8F98;padding:24px!important}
  .tb-pie{font-size:13px;color:#7A7A7A;margin:12px 0 18px;line-height:1.5;max-width:900px}
  .tb-pie p{margin:0 0 4px}.tb-pie .tb-res{font-size:14px;color:#55565B}.tb-pie .tb-res b{color:#1F1F1F}
  .tb-filtros{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}
  .tb-chip b{font-weight:800;margin-left:6px}.tb-chip.active b{color:inherit!important}.tb-chip.cero{color:#8A8F98}
  .tb-raya{width:1px;height:22px;background:#DAD6CC;margin:0 4px}
  @media (max-width:760px){.tb-filtros,.tb-linea{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}.tb-linea .tb-filtros{overflow:visible}.tb-filtros>*,.tb-linea>*{flex:none}}`;
  document.head.appendChild(s);
})();

// ── En Seguimiento: el detalle completo de cada cliente ──────────────────
// Alimentación (resumen, lecturas, calendario, semana a semana, día a día,
// historial literal, su despensa, alimentos, propuestas) y Composición
// (panorama, peso y medidas, metas, actividad, fotos, calculadora): las
// mismas vistas de antes, dentro de su pestaña. Lo que tocas ahí repinta
// solo ese bloque, no todo el Seguimiento.
_tb.embed = null;   // 'nut' | 'comp' mientras lo que se toca es de ese bloque
async function tbEmbed(tipo, c) {
  const caja = document.querySelector(`[data-st-embed="${tipo}"]`);
  if (!caja || !c) return;
  caja.dataset.stCliente = String(c.id);
  const cuerpo = caja.querySelector('[data-st-embed-cuerpo]');
  if (tipo === 'nut') {
    if (typeof _nut === 'undefined') return;
    if (_nut.clienteId !== c.id || (!_nut.data && !_nut.cargando && !_nut.error)) {
      _tb.embed = 'nut'; _nut.ia = null; if (typeof _np !== 'undefined') { _np.mesAncla = null; }
      nutCargar(c.id, _nut.semana || fmt.semanaISO());
      return;
    }
    await conVista(cuerpo, () => _tbNutCliente());
  } else {
    if (typeof _comp === 'undefined') return;
    _comp.vistaEquipo = false;
    if (_comp.clienteId !== c.id || (!_comp.cliente && !_comp.cargando && !_comp.error)) {
      _tb.embed = 'comp'; _comp.tab = _comp.tab || 'panorama';
      compCargar(c.id);
      return;
    }
    await conVista(cuerpo, () => _tbCompCliente());
  }
}
// Lo que se toca dentro del bloque repinta el bloque; afuera, todo.
document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest ? e.target.closest('[data-st-embed]') : null;
  _tb.embed = b ? b.dataset.stEmbed : null;
}, true);
(function () {
  const base = window.rerenderView;
  window.rerenderView = function (op = {}) {
    const tipo = _tb.embed;
    const caja = tipo && _currentView === 'seguimiento' && !op.nueva ? document.querySelector(`[data-st-embed="${tipo}"]`) : null;
    const c = typeof _sa !== 'undefined' ? _sa.cliente : null;
    if (caja && c && String(c.id) === String(_selectedClienteId)) return tbEmbed(tipo, c);
    return base.apply(this, arguments);
  };
  // Los atajos de la ficha llevan a Seguimiento, a su pestaña.
  window.verNutricionCliente = (id) => { if (typeof closeModal === 'function') closeModal(); tbAbrir(id, 'comida'); };
  window.verComposicionCliente = (id) => { if (typeof closeModal === 'function') closeModal(); tbAbrir(id, 'composicion'); };
  // Ponerlos en su pestaña y pintarlos al abrirla.
  if (typeof stEtiquetar !== 'function') return;
  const etiq = stEtiquetar;
  stEtiquetar = function () {
    etiq();
    const sem = document.querySelector('[data-st-col] #seg-semana');
    const c = typeof _sa !== 'undefined' ? _sa.cliente : null;
    if (!sem || !c || String(c.id) !== String(_selectedClienteId)) return;
    const poner = (tipo, tab, titulo) => {
      if (sem.querySelector(`[data-st-embed="${tipo}"]`)) return;
      sem.insertAdjacentHTML('beforeend', `<section class="st-embed" data-st-embed="${tipo}" data-st-de="${tab}">
        <div class="st-embed-h">${titulo}</div><div data-st-embed-cuerpo><div class="es-card"><div class="es-vacio">Cargando…</div></div></div></section>`);
    };
    poner('nut', 'comida', 'Todo su detalle de alimentación');
    poner('comp', 'composicion', 'Todo su detalle de composición');
    [['nut', 'comida'], ['comp', 'composicion']].forEach(([tipo, tab]) => {
      const caja = sem.querySelector(`[data-st-embed="${tipo}"]`);
      if (_stTab === tab && caja && caja.dataset.stCliente !== String(c.id) && !(window._s3Espera && window._s3Espera(tipo))) tbEmbed(tipo, c);
    });
  };
  const s = document.createElement('style');
  s.textContent = `
  .st-embed{margin-top:18px}
  .st-embed-h{font-size:12px;font-weight:800;color:#8A8F98;text-transform:uppercase;letter-spacing:.05em;margin:0 0 8px 2px}
  /* Dentro de Seguimiento ya se sabe quién es: sin su selector ni el atajo a Seguimiento. */
  [data-st-embed] select[onchange^="nutElegirCliente"],[data-st-embed] select[onchange^="compElegirCliente"],
  [data-st-embed] [data-comp-ver-equipo],[data-st-embed] .es-franja{display:none!important}
  [data-st-embed] h2{font-size:16px!important}`;
  document.head.appendChild(s);
})();
