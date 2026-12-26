// =====================================================
// SEGUIMIENTO › ENTRENAMIENTO · EL TABLERO DEL CLIENTE
// =====================================================
// Lo que se necesita para hacerle seguimiento, en el orden en que se lee:
//   1. Cómo viene      calendario chico del ciclo + cumplimiento + la lectura.
//   2. Cómo progresa   cada ejercicio con su estado (récord, subió, estancado…)
//                      y, al lado, sus series de las últimas veces y qué hacer.
//   3. Novedades       lo que hay que tener presente y el historial de lo
//                      hablado (Anotar, sus notas de la rutina, tus comentarios).
// Cada subsección abre con una frase del CRM: qué pasa y qué hacer. Todo sale
// de reglas sobre sus datos, sin IA (instantáneo y sin costo).
// Lo que antes llenaba la pestaña (mover días, videos y pedidos, gráficas,
// semana en detalle) sigue intacto, detrás de los botones de «Ver también».
//
// Solo lee. Carga DESPUÉS de seguimiento-tabs.js y progresion-series.js.
// =====================================================
(function () {
  if (typeof stEtiquetar !== 'function' || typeof asiDatos !== 'function' || typeof smLeer !== 'function') return;
  const esc = (s) => escapeHtml(String(s ?? ''));
  const num = (x, d = 1) => String(Math.round(Number(x) * 10 ** d) / 10 ** d).replace('.', ',');
  const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)} %`);
  const lista = (xs) => (xs.length < 2 ? xs[0] || '' : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);
  const dia10 = (x) => String(x || '').slice(0, 10);
  const entre = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(dia10(a) + 'T12:00:00Z')) / 864e5);
  const corta = (f) => esFechaCorta(dia10(f));
  const DIA = { L: 'lunes', M: 'martes', X: 'miércoles', J: 'jueves', V: 'viernes', S: 'sábados', D: 'domingos' };
  const rutN = (r) => (r && r.nombre) || 'la rutina';
  const _t = { cid: null, ciclo: null, ciclos: [], M: null, A: null, D: null, ej: [], id: null, filtro: 'todos', nov: null, mas: null, dia: null, tanda: 0 };

  // ── 1. Cómo viene ───────────────────────────────────────────────────────
  const hizo = (d) => d.fuerza === 'hecho' || d.fuerza === 'cubierto';
  function porRutina(M) {
    const r = new Map();
    M.dias.filter(d => d.plan && d.fuerza !== 'pendiente').forEach(d => {
      const k = String(d.plan.id), x = r.get(k) || { nombre: rutN(d.plan), de: 0, si: 0 };
      x.de++; if (hizo(d)) x.si++; r.set(k, x);
    });
    return [...r.values()];
  }
  // El día en que más falla: al menos 2 faltas y 4 de cada 10 veces.
  function diaFlojo(M) {
    const m = {};
    M.dias.filter(d => d.plan && d.fuerza !== 'pendiente').forEach(d => { const x = (m[d.cod] ||= { cod: d.cod, de: 0, no: 0 }); x.de++; if (!hizo(d)) x.no++; });
    return Object.values(m).filter(x => x.no >= 2 && x.no / x.de >= 0.4).sort((a, b) => b.no - a.no)[0] || null;
  }
  function esfuerzo(M) {
    const v = M.dias.flatMap(d => d.ses || []).map(s => Number(s.rpe)).filter(x => x > 0);
    return v.length ? { prom: v.reduce((a, x) => a + x, 0) / v.length, ult: v.slice(-3), n: v.length } : null;
  }
  // La frase de arriba y los puntos: qué pasa hoy, cómo va y qué hacer.
  function lecturaCiclo(M, A, n) {
    const p = [], hoy = M.hoy, d0 = M.dias.find(d => d.f === hoy);
    if (d0 && d0.plan) p.push(hizo(d0) ? ['Hoy', `ya hizo <b>${esc(rutN(d0.plan))}</b>.`] : ['Hoy', `le toca <b>${esc(rutN(d0.plan))}</b>.`]);
    else if (d0) { const s = M.dias.find(d => d.f > hoy && d.plan); p.push(['Hoy', `descansa.${s ? ` Le toca <b>${esc(rutN(s.plan))}</b> el ${corta(s.f)}.` : ''}`]); }
    const sem = M.dias.filter(d => d.f >= esLunes(hoy) && d.f <= evtSumarDias(esLunes(hoy), 6) && d.plan), si = sem.filter(hizo).length, no = sem.filter(d => d.fuerza === 'falto');
    if (!M.cerrado && sem.length) p.push(['Esta semana', `lleva <b>${si} de ${sem.length}</b> rutinas${no.length ? `; se saltó ${esc(lista(no.map(d => rutN(d.plan))))}` : ''}.`]);
    const f = diaFlojo(M);
    if (f) p.push(['Ojo', `falla los <b>${DIA[f.cod]}</b> (${f.no} de ${f.de}). Propónle pasar esa rutina a otro día.`]);
    const rut = porRutina(M).filter(r => r.de >= 2 && r.si / r.de < 0.6).sort((a, b) => a.si / a.de - b.si / b.de)[0];
    if (rut && !f) p.push(['Ojo', `<b>${esc(rut.nombre)}</b> es la que más se salta (${rut.si} de ${rut.de}). Pregúntale si es por el día o por la rutina.`]);
    const e = esfuerzo(M);
    if (e && e.ult.length === 3 && e.ult.every(x => x >= 9)) p.push(['Ojo', 'marcó esfuerzo 9 o 10 en sus últimos 3 entrenos. Baja carga o dale una semana suave.']);
    else if (e && e.n >= 3 && e.prom <= 5) p.push(['Idea', `su esfuerzo promedio es ${num(e.prom)} de 10: tiene espacio para subir carga.`]);
    const ult = [...M.dias].reverse().find(d => d.ses && d.ses.length);
    if (!M.cerrado && ult && entre(ult.f, hoy) >= 5) p.push(['Ojo', `su último entreno fue hace <b>${entre(ult.f, hoy)} días</b>. Escríbele hoy.`]);
    if (!M.cerrado && M.semanas) { const q = entre(hoy, M.fin); if (q <= 10) p.push(['Prepara', `el ciclo ${q <= 0 ? 'termina <b>hoy</b>' : `termina en <b>${q} día${q === 1 ? '' : 's'}</b>`}. Ten listo el siguiente.`]); }
    const x = M.F.pct, delta = x != null && A && A.F.pct != null ? Math.round(x * 100) - Math.round(A.F.pct * 100) : null;
    const comp = delta == null ? '' : delta >= 5 ? `, mejor que el ciclo anterior (+${delta} puntos)` : delta <= -5 ? `, por debajo del ciclo anterior (${delta} puntos)` : ', igual que el ciclo anterior';
    const frase = x == null ? 'Todavía no le tocaba ninguna rutina en este ciclo.'
      : x >= 0.85 ? `${n} ${M.cerrado ? 'cumplió' : 'viene cumpliendo'}: ${M.F.hechas} de ${M.F.plan} rutinas${comp}. Díselo.`
      : x >= 0.7 ? `${n} ${M.cerrado ? 'cumplió bien' : 'va bien'}, con algunas faltas: ${M.F.hechas} de ${M.F.plan} rutinas${comp}.`
      : x >= 0.5 ? `${n} ${M.cerrado ? 'cumplió' : 'va'} a medias: ${M.F.hechas} de ${M.F.plan} rutinas${comp}.`
      : `${n} ${M.cerrado ? 'se quedó corto' : 'se está quedando'}: ${M.F.hechas} de ${M.F.plan} rutinas${comp}. Antes de cambiarle el plan, pregúntale qué se le atraviesa.`.replace('se quedó corto', 'se quedó por debajo');
    return { frase, puntos: p };
  }
  function calHTML(M) {
    const semanas = [];
    for (let l = esLunes(M.ini); l <= M.fin; l = evtSumarDias(l, 7)) semanas.push(l);
    const por = Object.fromEntries(M.dias.map(d => [d.f, d]));
    const cel = (f) => {
      const d = por[f]; if (!d) return '<i class="se-c se-fuera"></i>';
      const e = d.plan ? d.fuerza : d.ses && d.ses.length ? 'hecho' : 'nada';
      const cardio = d.cardio === 'hecho' ? ' se-cardio' : '';
      const t = d.plan ? `${rutN(d.plan)}: ${{ hecho: 'hecha', cubierto: 'la hizo otro día', falto: 'sin hacer', pendiente: 'por hacer' }[e] || ''}` : e === 'hecho' ? 'Entrenó' : 'Descanso';
      return `<button type="button" class="se-c se-${e}${f === M.hoy ? ' se-hoy' : ''}${cardio}${_t.dia === f ? ' on' : ''}" data-se-dia="${f}" onclick="seDia('${f}')" title="${esc(`${corta(f)} · ${t}`)}" aria-label="${esc(`${corta(f)}, ${t}`)}">${e === 'hecho' || e === 'cubierto' ? '✓' : e === 'falto' ? '×' : Number(f.slice(8))}</button>`;
    };
    const filas = semanas.map((l, i) => {
      const ds = [0, 1, 2, 3, 4, 5, 6].map(k => evtSumarDias(l, k)), con = ds.map(f => por[f]).filter(d => d && d.plan);
      const ya = l <= M.hoy;
      return `<div class="se-sem${M.hoy >= l && M.hoy <= ds[6] ? ' se-actual' : ''}"><span>S${i + 1}</span>${ds.map(cel).join('')}<b>${con.length && ya ? `${con.filter(hizo).length}/${con.length}` : ''}</b></div>`;
    }).join('');
    const d = _t.dia && por[_t.dia];
    const det = d ? `<b>${corta(d.f)}</b> · ${d.plan ? `${esc(rutN(d.plan))}, ${{ hecho: 'hecha', cubierto: 'la hizo otro día', falto: 'sin hacer', pendiente: 'por hacer' }[d.fuerza] || ''}` : d.ses && d.ses.length ? 'entrenó sin tenerlo en el plan' : 'descanso'}${d.ses && d.ses[0] && d.ses[0].rpe ? ` · esfuerzo ${d.ses[0].rpe} de 10` : ''}${d.cardio === 'hecho' ? ' · hizo cardio' : ''}`
      : '<span class="se-ley"><i class="se-c se-hecho">✓</i> hecha</span><span class="se-ley"><i class="se-c se-falto">×</i> sin hacer</span><span class="se-ley"><i class="se-c se-pendiente"></i> por hacer</span><span class="se-ley"><i class="se-pt"></i> cardio</span>';
    return `<div class="se-cal" data-se-cal><div class="se-sem se-dias"><span></span>${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => `<i>${x}</i>`).join('')}<b></b></div>${filas}<div class="se-det" data-se-det>${det}</div></div>`;
  }
  const colorDe = (x) => (x == null ? '#55534E' : x >= 0.85 ? '#2F7A45' : x >= 0.6 ? '#8A5A0C' : '#B4442F');
  const barra = (x, col) => `<span class="se-bar"><i style="width:${Math.min(100, Math.round((x || 0) * 100))}%;background:${col}"></i></span>`;
  function cumplHTML(M, A) {
    const cmp = (x, a) => { if (x == null || a == null) return ''; const d = Math.round(x * 100) - Math.round(a * 100); return `<span class="se-cmp ${d > 0 ? 'se-v' : d < 0 ? 'se-r' : ''}">${d > 0 ? `▲ +${d}` : d < 0 ? `▼ −${-d}` : '= igual'}${d ? ' puntos' : ''}</span> <span class="se-g">contra ${esc(smNombre(A.fase))} (${pct(a)})</span>`; };
    const e = esfuerzo(M);
    return `<div class="se-cum" data-se-cum>
      <div class="se-big" style="color:${colorDe(M.F.pct)}">${pct(M.F.pct)}</div>
      <div class="se-big-t"><b>${M.F.hechas} de ${M.F.plan} rutinas</b>${M.F.quedan ? ` · le quedan ${M.F.quedan}` : ''}</div>
      <div class="se-big-c">${cmp(M.F.pct, A && A.F.pct)}</div>
      <div class="se-ruts">${porRutina(M).map(r => `<div class="se-rut"><span>${esc(r.nombre)}</span>${barra(r.si / r.de, colorDe(r.si / r.de))}<b>${r.si}/${r.de}</b></div>`).join('')}
        ${M.C.plan ? `<div class="se-rut" data-se-cardio><span>Cardio</span>${barra(M.C.pct, '#46965A')}<b>${M.C.hechos}/${M.C.plan}</b></div>` : ''}
        ${e ? `<div class="se-rut"><span>Esfuerzo</span>${barra(e.prom / 10, '#5F6670')}<b>${num(e.prom)}</b></div>` : ''}</div>
    </div>`;
  }
  function pintarCiclo() {
    const caja = document.querySelector('[data-se-1]'); if (!caja) return;
    const { M, A, ciclos } = _t, n = esc(stNom(_t.c));
    if (!ciclos.length) { caja.innerHTML = cab('Cómo viene', 'No tiene un ciclo activo. Ármaselo en Rutinas para poder medir su cumplimiento.'); return; }
    if (!M) return;
    const L = lecturaCiclo(M, A, n), i = _t.ciclo, u = ciclos.length - 1;
    const tog = u > 0 ? `<span class="se-tog"><button type="button" class="${i === u ? 'on' : ''}" data-se-ciclo="actual" onclick="seCiclo(${u})">Ciclo actual</button><button type="button" class="${i === u - 1 ? 'on' : ''}" data-se-ciclo="anterior" onclick="seCiclo(${u - 1})">Anterior</button></span>` : '';
    caja.innerHTML = `${cab('Cómo viene', L.frase, `<span class="se-g">${esc(smNombre(M.fase))}${M.semanas ? ` · ${M.cerrado ? `${M.semanas} semanas` : `semana ${M.semana} de ${M.semanas}`}` : ''} · ${corta(M.ini)} al ${corta(M.fin)}</span>${tog}`)}
      <div class="se-g1">${calHTML(M)}${cumplHTML(M, A)}
        <ul class="se-pts" data-se-puntos>${L.puntos.map(([k, t]) => `<li class="se-p-${k === 'Ojo' ? 'ojo' : k === 'Idea' || k === 'Prepara' ? 'idea' : 'dato'}"><b>${k}</b><span>${t}</span></li>`).join('')}</ul></div>`;
  }

  // ── 2. Cómo progresa ────────────────────────────────────────────────────
  const EST = { record: ['Récord', 'v'], subio: ['Subió', 'v'], estancado: ['Estancado', 'n'], bajo: ['Bajó', 'r'], salta: ['Lo salta', 'r'], igual: ['Igual', 'g'], pocos: ['Pocos datos', 'g'] };
  const ORDEN = Object.keys(EST);
  async function armarEjercicios(d) {
    const nom = new Map();
    (d.series || []).forEach(l => { if (l.ejercicios) nom.set(l.ejercicio_id, { id: l.ejercicio_id, ...l.ejercicios }); });
    const hoy = fmt.hoy(), fase = _t.ciclos[_t.ciclos.length - 1] || null, faseDe = new Map((d.rutinas || []).map(r => [r.id, r.fase_id]));
    const faltan = [...new Set((d.lineas || []).filter(l => fase && faseDe.get(l.rutina_id) === fase.id && !nom.has(l.ejercicio_id)).map(l => l.ejercicio_id))];
    for (const ids of asiTandas(faltan)) { const { data } = await sb.from('ejercicios').select('id, nombre, alias').in('id', ids); (data || []).forEach(e => nom.set(e.id, e)); }
    const an = asiAnalizar(d, { faseId: fase && fase.id, ejercicios: [...nom.values()] });
    const out = [];
    for (const a of an.porEj.values()) {
      const ej = nom.get(a.id); if (!ej) continue;
      const pr = (d.lineas || []).filter(l => l.ejercicio_id === a.id && fase && faseDe.get(l.rutina_id) === fase.id)[0] || null;
      const u = a.puntos[a.puntos.length - 1];
      if (!pr && !(u && entre(u.fecha, hoy) <= 45)) continue;
      const veces = prgVeces(d, a.id), v = veces[veces.length - 1];
      // Movilidad y calentamiento (1 serie, sin peso) van aparte: no se progresan.
      const suave = !a.puntos.some(p => p.kg > 0) && Number((pr || a.presc || {}).series || 0) < 2;
      const est = a.salto ? 'salta' : a.puntos.length < 2 ? 'pocos' : a.tendencia === 'sube' ? 'record' : a.tendencia === 'estancado' ? 'estancado'
        : v && v.sube > v.baja ? 'subio' : a.tendencia === 'baja' || (v && v.baja > v.sube) ? 'bajo' : 'igual';
      const mejor = a.puntos.length ? a.puntos.reduce((m, p) => (p.valor > m.valor ? p : m)) : null;
      const rec = a.puntos.slice(-6), pri = rec[0];
      out.push({ id: String(a.id), a, pr, veces, suave, est, mejor, nombre: entNombres(ej).grande || ej.nombre, sug: asiSugerencia(a, pr),
        dkg: u && pri && u.kg && pri.kg ? u.kg - pri.kg : 0, drep: u && pri ? u.reps - pri.reps : 0, pct: u && pri && pri.valor ? u.valor / pri.valor - 1 : 0 });
    }
    return out.sort((x, y) => ORDEN.indexOf(x.est) - ORDEN.indexOf(y.est) || y.pct - x.pct || x.nombre.localeCompare(y.nombre));
  }
  const chispa = (a) => {
    const v = a.puntos.slice(-6).map(p => p.valor); if (v.length < 2) return '<span class="se-sp"></span>';
    const mn = Math.min(...v), mx = Math.max(...v), y = (x) => 20 - ((x - mn) / (mx - mn || 1)) * 16, x = (i) => 3 + i * (54 / (v.length - 1));
    return `<svg class="se-sp" viewBox="0 0 60 24" aria-hidden="true"><polyline points="${v.map((p, i) => `${x(i).toFixed(1)},${(mx === mn ? 12 : y(p)).toFixed(1)}`).join(' ')}" fill="none" stroke="#5F6670" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(v.length - 1)}" cy="${mx === mn ? 12 : y(v[v.length - 1])}" r="3" fill="#1F1F1F"/></svg>`;
  };
  const tag = (e) => `<span class="se-tag se-t-${EST[e][1]}">${EST[e][0]}</span>`;
  const ultTxt = (x) => { const p = x.a.puntos[x.a.puntos.length - 1]; return p ? `${p.kg ? `${num(p.kg)} kg × ${p.reps}` : `${p.reps} reps`} · ${corta(p.fecha)}` : 'Sin registros'; };
  function lecturaFuerza(es) {
    const de = (k) => es.filter(x => x.est === k), con = es.filter(x => x.a.puntos.length >= 2);
    if (!con.length) return 'Todavía no hay dos registros del mismo ejercicio para comparar.';
    const suben = de('record').length + de('subio').length, top = de('record').concat(de('subio')).sort((a, b) => b.pct - a.pct)[0];
    const p = [`Mejora en ${suben} de ${con.length} ejercicios${top ? `; el que más, <b>${esc(top.nombre)}</b>${top.dkg > 0 ? ` (+${num(top.dkg)} kg en sus últimas ${Math.min(6, top.a.puntos.length)} veces)` : top.drep > 0 ? ` (+${top.drep} reps)` : ''}` : ''}.`];
    if (de('estancado').length) p.push(`${de('estancado').length === 1 ? 'Está estancado' : 'Están estancados'}: <b>${esc(lista(de('estancado').slice(0, 3).map(x => x.nombre)))}</b>.`);
    if (de('salta').length) p.push(`Se salta <b>${esc(lista(de('salta').slice(0, 2).map(x => x.nombre)))}</b>.`);
    return p.join(' ');
  }
  function pintarFuerza() {
    const caja = document.querySelector('[data-se-2]'); if (!caja || !_t.ejListo) return;
    const pri = _t.ej.filter(x => !x.suave), sua = _t.ej.filter(x => x.suave);
    if (!_t.ej.length) { caja.innerHTML = cab('Cómo progresa', 'Todavía no tiene ejercicios con registro en este ciclo.'); return; }
    const cuenta = ORDEN.map(k => [k, pri.filter(x => x.est === k).length]).filter(([, n]) => n);
    if (_t.filtro !== 'todos' && _t.filtro !== 'suave' && !cuenta.some(([k]) => k === _t.filtro)) _t.filtro = 'todos';
    const ver = _t.filtro === 'suave' ? sua : _t.filtro === 'todos' ? pri : pri.filter(x => x.est === _t.filtro);
    if (!ver.some(x => x.id === _t.id)) _t.id = (ver[0] || pri[0] || sua[0]).id;
    const f = (k, t, n) => `<button type="button" class="${_t.filtro === k ? 'on' : ''}" data-se-filtro="${k}" onclick="seFiltro('${k}')">${t} <i>${n}</i></button>`;
    const prev = caja.querySelector('.se-lista'), y = prev ? prev.scrollTop : 0;
    caja.innerHTML = `${cab('Cómo progresa', lecturaFuerza(pri))}
      <div class="se-fil">${f('todos', 'Todos', pri.length)}${cuenta.map(([k, n]) => f(k, EST[k][0], n)).join('')}${sua.length ? f('suave', 'Movilidad y calentamiento', sua.length) : ''}</div>
      <div class="se-g2"><div class="se-lista">${ver.map(x => `<button type="button" class="se-ej${x.id === _t.id ? ' on' : ''}" data-se-ej="${esc(x.id)}" onclick="seEj('${esc(x.id)}')"><span class="se-ej-n"><b>${esc(x.nombre)}</b><small>${ultTxt(x)}</small></span>${chispa(x.a)}${tag(x.est)}</button>`).join('')}</div>
      <div class="se-ejd" data-se-ejd>${ejHTML(_t.ej.find(x => x.id === _t.id))}</div></div>`;
    const l = caja.querySelector('.se-lista'); if (l) l.scrollTop = y;
    caja.querySelectorAll('.prg-w').forEach(w => { w.scrollLeft = w.scrollWidth; });
  }
  function ejHTML(x) {
    if (!x) return '';
    const p = x.pr, m = x.mejor;
    return `<div class="se-ejd-h"><b>${esc(x.nombre)}</b>${tag(x.est)}</div>
      <div class="se-g">${p ? `Le mandaste ${esc(p.series || '?')} × ${esc(p.reps || '?')}` : 'No está en el ciclo actual'}${m ? ` · Su mejor marca: <b>${m.kg ? `${num(m.kg)} kg × ${m.reps}` : `${m.reps} reps`}</b> (${corta(m.fecha)})` : ''}</div>
      <p class="se-que"><b>Qué hacer:</b> ${esc(x.sug.txt)}</p>
      ${x.veces.length ? prgTablaHTML(x.veces.slice(-4)) : '<div class="se-g">Todavía no registra series.</div>'}
      ${x.veces.length > 4 ? `<button type="button" class="se-lk" onclick="prgVerTodas('${esc(_t.cid)}','${esc(x.id)}')">Ver sus ${x.veces.length} veces ›</button>` : ''}`;
  }

  // ── 3. Novedades y conversaciones ───────────────────────────────────────
  async function leerNovedades(c) {
    const leer = async (q) => { try { const { data, error } = await q; return error ? [] : data || []; } catch (e) { return []; } };
    const [notas, suyas, tuyas] = await Promise.all([
      anLeer(c.id).catch(() => []),
      leer(sb.from('notas_entreno').select('*, ejercicios(nombre, alias)').eq('cliente_id', c.id).order('created_at', { ascending: false }).limit(40)),
      leer(sb.from('comentarios_coach').select('*').eq('cliente_id', String(c.id)).order('creado_en', { ascending: false }).limit(40)),
    ]);
    return { notas: notas || [], suyas, tuyas };
  }
  const ZONA = [[/rodilla|cadera|tobillo|gl[uú]teo|isquio|cu[aá]driceps|pantorrilla|pierna/i, 'los ejercicios de pierna'], [/hombro|manguito|codo|mu[ñn]eca|pecho/i, 'empujes y jalones'], [/espalda|lumbar|columna|ci[aá]tic/i, 'peso muerto, remos y sentadilla'], [/cuello|cervical/i, 'los ejercicios por encima de la cabeza']];
  function presente(N) {
    const hoy = fmt.hoy(), x = [];
    N.notas.filter(n => n.tipo === 'salud' && n.estado === 'abierto').forEach(n => { const z = ZONA.find(([r]) => r.test(n.texto || '')); x.push(['Salud', n.texto, `Desde el ${corta(n.fecha || n.created_at)}. ${z ? `Pregúntale cómo sigue antes de subir carga en ${z[1]}.` : 'Pregúntale cómo sigue.'}`, 'r', `<button type="button" class="se-lk" onclick="anCerrar('${esc(n.id)}','${esc(_t.cid)}')">Ya está bien</button>`]); });
    N.suyas.filter(n => !n.leida_en).slice(0, 4).forEach(n => x.push(['Sin responder', `«${n.texto || ''}»`, `Te lo escribió${n.ejercicios ? ` en ${entNombres(n.ejercicios).grande}` : ''} el ${corta(n.created_at)}.`, 'n', '<button type="button" class="se-lk" onclick="navigate(\'bandeja\')">Responder en Bandeja ›</button>']));
    N.notas.filter(n => n.tipo === 'viaje' && n.hasta && dia10(n.hasta) >= hoy).forEach(n => x.push(['Viaje', n.texto, `${corta(n.desde)} al ${corta(n.hasta)}. Déjale su Plan B y confirma si va a tener gimnasio.`, 'a', '']));
    N.notas.filter(n => n.tipo === 'pendiente' && n.estado === 'abierto').forEach(n => x.push(['Quedaste en', n.texto, `Anotado el ${corta(n.fecha || n.created_at)}${n.revisar_en ? ` · revisar el ${corta(n.revisar_en)}` : ''}.`, 'n', `<button type="button" class="se-lk" onclick="anCerrar('${esc(n.id)}','${esc(_t.cid)}')">Ya lo hice</button>`]));
    N.notas.filter(n => n.tipo === 'fijo' && n.estado === 'abierto').forEach(n => x.push(['Siempre', n.texto, '', 'g', '']));
    return x;
  }
  const VER = 6;
  function pintarNovedades() {
    const caja = document.querySelector('[data-se-3]'); if (!caja || !_t.nov) return;
    const N = _t.nov, hoy = fmt.hoy(), n = esc(stNom(_t.c)), P = presente(N);
    const T = typeof AN_T !== 'undefined' ? AN_T : {};
    const H = [...N.notas.map(x => [x.created_at || x.fecha, 'Hablaron', x.texto, T[x.tipo] ? T[x.tipo][1] : '', dia10(x.fecha || x.created_at)]),
      ...N.suyas.map(x => [x.created_at, 'Te escribió', x.texto, x.ejercicios ? entNombres(x.ejercicios).grande : 'En su rutina', dia10(x.created_at)]),
      ...N.tuyas.map(x => [x.creado_en, 'Le dijiste', x.texto, x.leido_en ? 'Lo leyó' : 'En su rutina', dia10(x.creado_en)])]
      .filter(x => x[2]).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    const ult = N.notas[0] && dia10(N.notas[0].fecha || N.notas[0].created_at), hace = ult ? entre(ult, hoy) : null;
    const urg = P.filter(x => x[0] !== 'Siempre').length;
    const frase = [urg ? `Hay <b>${urg} ${urg === 1 ? 'tema abierto' : 'temas abiertos'}</b> con ${n}.` : `No hay temas abiertos con ${n}.`,
      hace == null ? 'Todavía no has anotado ninguna conversación.' : hace >= 10 ? `La última conversación que anotaste fue hace <b>${hace} días</b>.` : `Lo último que anotaste fue ${hace <= 0 ? 'hoy' : hace === 1 ? 'ayer' : `hace ${hace} días`}.`].join(' ');
    caja.innerHTML = `${cab('Novedades y conversaciones', frase, `<button type="button" class="btn btn-secondary btn-sm" data-se-anotar onclick="anAbrir('${esc(_t.cid)}')">+ Anotar</button>`)}
      <div class="se-g3"><div><h5>Ten presente</h5>${P.length ? P.map(([k, t, s, c, b]) => `<div class="se-nov" data-se-nov><span class="se-tag se-t-${c}">${k}</span><div><p>${esc(t)}</p>${s ? `<small>${esc(s)}</small>` : ''} ${b}</div></div>`).join('') : '<p class="se-g">Nada abierto: ni molestias, ni viajes, ni mensajes sin responder.</p>'}</div>
      <div><h5>Lo que se ha dicho</h5>${H.length ? H.map(([, q, t, e, f], i) => `<div class="se-his"${i >= VER ? ' hidden' : ''} data-se-his><time>${corta(f)}</time><div><b>${q}</b>${e ? ` <span class="se-g">${esc(e)}</span>` : ''}<p>${esc(t)}</p></div></div>`).join('') : `<p class="se-g">Aquí queda todo lo que anotes con «Anotar» y lo que se escriban en las rutinas.</p>`}
        ${H.length > VER ? `<button type="button" class="se-lk" data-se-mas-his onclick="this.parentNode.querySelectorAll('[data-se-his]').forEach(e=>e.hidden=false);this.remove()">Ver los ${H.length - VER} anteriores ›</button>` : ''}</div></div>`;
  }

  // ── Armazón ─────────────────────────────────────────────────────────────
  function cab(t, frase, der = '') { return `<div class="se-cab"><h4>${t}</h4>${der ? `<div class="se-cab-d">${der}</div>` : ''}</div><p class="se-frase">${frase}</p>`; }
  const MAS = { mover: ['Mover días del calendario', ['[data-st-entcal]']], pedidos: ['Videos y pedidos', ['#sa-pedi']], graficas: ['Gráficas de fuerza', ['[data-seg-progreso]', '#sa-fuerza']], semana: ['Semana en detalle', ['.sr-top', '[data-op-mejora]', '[data-seg-adherencia]']] };
  function armazon(sem, c) {
    const s = document.createElement('section');
    s.className = 'se'; s.dataset.se = String(c.id); s.dataset.stDe = 'entreno';
    s.innerHTML = `<div class="se-s" data-se-1>${cab('Cómo viene', 'Leyendo su ciclo…')}</div><div class="se-s" data-se-2>${cab('Cómo progresa', 'Leyendo sus series…')}</div><div class="se-s" data-se-3>${cab('Novedades y conversaciones', 'Leyendo sus notas…')}</div>
      <div class="se-s se-ver"><button type="button" class="btn btn-primary btn-sm" data-se-rutinas onclick="verEntrenamientoCliente('${esc(c.id)}')">Ver / editar rutinas</button><span class="se-g">Ver también:</span>${Object.entries(MAS).map(([k, [t]]) => `<button type="button" class="btn btn-secondary btn-sm" data-se-mas="${k}" aria-expanded="false" onclick="seMas('${k}')">${t}</button>`).join('')}</div>`;
    sem.prepend(s);
    return s;
  }
  // Lo de antes, escondido hasta que se pide (no se quita nada).
  function acomodar(col) {
    const en = _stTab === 'entreno';
    const sem = col.querySelector('#seg-semana'); if (!sem) return;
    Object.entries(MAS).forEach(([k, [, sels]]) => sels.forEach(q => col.querySelectorAll(q).forEach(el => el.classList.toggle('se-no', en && _t.mas !== k))));
    ['[data-st-rutinas]', '.es-semh', '[data-es-ultimo]'].forEach(q => col.querySelectorAll(q).forEach(el => el.classList.toggle('se-no', en && !(q === '.es-semh' && _t.mas === 'semana'))));
    col.querySelectorAll('[data-st-de="entreno comida composicion"]').forEach(el => { if (!el.children.length) el.classList.toggle('se-no', en); });
    col.querySelectorAll('[data-se-mas]').forEach(b => { b.classList.toggle('on', _t.mas === b.dataset.seMas); b.setAttribute('aria-expanded', _t.mas === b.dataset.seMas ? 'true' : 'false'); });
  }
  async function cargar(c) {
    const yo = ++_t.tanda, vale = () => _t.tanda === yo && _t.cid === c.id;
    const falla = (n, t) => { const x = document.querySelector(`[data-se-${n}]`); if (vale() && x) x.innerHTML = cab(t, 'No pude leer estos datos. Recarga la página.'); };
    Object.assign(_t, { c, cid: c.id, ciclos: [], M: null, A: null, ej: [], ejListo: false, nov: null, mas: null, dia: null, id: null, filtro: 'todos' });
    leerNovedades(c).then(N => { if (vale()) { _t.nov = N; pintarNovedades(); } }).catch(() => falla(3, 'Novedades y conversaciones'));
    const pd = asiDatos(c.id);
    try { _t.ciclos = await smCiclos(c); } catch (e) { return falla(1, 'Cómo viene'); }
    if (!vale()) return;
    pd.then(d => (vale() ? armarEjercicios(d) : null)).then(es => { if (es && vale()) { _t.ej = es; _t.ejListo = true; pintarFuerza(); } }).catch(() => falla(2, 'Cómo progresa'));
    await verCiclo(_t.ciclos.length - 1).catch(() => falla(1, 'Cómo viene'));
  }
  async function verCiclo(i) {
    const cid = _t.cid, cs = _t.ciclos;
    _t.ciclo = i; _t.dia = null;
    if (i < 0) return pintarCiclo();
    const M = await smLeer(_t.c, cs[i]); if (_t.cid !== cid || _t.ciclo !== i) return;
    _t.M = M; _t.A = null; pintarCiclo();
    // La comparación llega después: no se espera para mostrar el ciclo.
    if (i > 0) { const A = await smLeer(_t.c, cs[i - 1]).catch(() => null); if (_t.cid === cid && _t.ciclo === i) { _t.A = A; pintarCiclo(); } }
  }
  window.seCiclo = (i) => verCiclo(i);
  window.seDia = (f) => { _t.dia = _t.dia === f ? null : f; pintarCiclo(); };
  window.seFiltro = (k) => { _t.filtro = k; pintarFuerza(); };
  window.seEj = (id) => { _t.id = String(id); pintarFuerza(); if (innerWidth < 900) document.querySelector('[data-se-ejd]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  window.seMas = (k) => {
    _t.mas = _t.mas === k ? null : k;
    const col = document.querySelector('[data-st-col]'); if (!col) return;
    acomodar(col);
    if (_t.mas) {
      const el = MAS[k][1].map(q => col.querySelector(q)).find(e => e && !e.classList.contains('se-no'));
      MAS[k][1].forEach(q => { const d = col.querySelector(q); if (d && d.tagName === 'DETAILS') d.open = true; });
      if (k === 'mover' && typeof stPintarCalEntreno === 'function' && el && !el.dataset.stCliente) stPintarCalEntreno(_t.c);
      // Las tablas se pintaron escondidas: se abren mostrando la última vez.
      MAS[k][1].forEach(q => col.querySelectorAll(q + ' .prg-w,' + q + ' .prg-t').forEach(w => { w.scrollLeft = w.scrollWidth; }));
      if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };

  const base = stEtiquetar;
  stEtiquetar = function () {
    base.apply(this, arguments);
    const col = document.querySelector('[data-st-col]'), sem = col && col.querySelector('#seg-semana');
    const c = typeof _sa !== 'undefined' && _sa.cliente && String(_sa.cliente.id) === String(_selectedClienteId) ? _sa.cliente : (typeof _es !== 'undefined' && _es.cliente && String(_es.cliente.id) === String(_selectedClienteId) ? _es.cliente : null);
    if (!sem || !c) return;
    // El cliente en una sola barra: el selector y, al lado, sus datos y atajos.
    const sel = col.querySelector(':scope > .st-sel'), cb = col.querySelector(':scope > [data-seg-cabecera]');
    if (sel && cb) { const t = document.createElement('div'); t.className = 'se-top'; sel.before(t); t.append(sel, cb); }
    let s = sem.querySelector(':scope > [data-se]');
    if (s && s.dataset.se !== String(c.id)) { s.remove(); s = null; }
    if (_stTab === 'entreno' && !s) { armazon(sem, c); cargar(c); }
    acomodar(col);
  };
  // Lo que anotas desde aquí aparece enseguida.
  if (typeof window.anPintarSeguimiento === 'function') {
    const an = window.anPintarSeguimiento;
    window.anPintarSeguimiento = async function (c) { const r = await an.apply(this, arguments); if (c && _t.cid === c.id && document.querySelector('[data-se-3]') && _t.nov) { _t.nov.notas = (await anLeer(c.id)) || []; pintarNovedades(); } return r; };
  }

  const st = document.createElement('style');
  st.textContent = `
    .se-no{display:none!important}
    .se{background:#fff;border-radius:20px;border:1px solid rgba(31,31,31,.07);padding:4px 26px;color:#1F1F1F;font-size:15.5px;line-height:1.45}
    .se-s{padding:22px 0}.se-s+.se-s{border-top:1px solid rgba(31,31,31,.12)}
    .se-cab{display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px}
    #view .se-cab h4{font-size:21px!important;font-weight:800!important;letter-spacing:-.02em;margin:0;color:#1F1F1F;text-transform:none}
    .se-cab-d{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}
    .se-frase{font-size:17px;line-height:1.45;margin:6px 0 18px;max-width:78ch;padding-left:12px;border-left:3px solid #F2C94C}
    .se-g,#view .se small{font-size:14.5px!important;color:#55534E;font-weight:500}
    .se-tog,.se-fil{display:inline-flex;gap:16px}.se-fil{display:flex;flex-wrap:wrap;margin-bottom:12px}
    .se-tog button,.se-fil button{border:0;background:none;padding:6px 0;font:inherit;font-size:15px;font-weight:600;color:#55534E;cursor:pointer;border-bottom:3px solid transparent}
    .se-tog button:hover,.se-fil button:hover{color:#1F1F1F}.se-tog .on,.se-fil .on{color:#1F1F1F!important;border-bottom-color:#F2C94C!important;font-weight:800!important}
    .se-fil i{font-style:normal;font-weight:600;color:#6E6A63}
    .se-g1{display:grid;grid-template-columns:max-content minmax(210px,290px) minmax(260px,1fr);gap:20px 40px;align-items:start}
    .se-sem{display:grid;grid-template-columns:30px repeat(7,32px) 36px;gap:4px;align-items:center;margin-bottom:4px}
    .se-sem>span{font-size:14px;color:#6E6A63;font-weight:600}.se-sem>b{font-size:14.5px;font-weight:700;text-align:right;font-variant-numeric:tabular-nums}
    .se-actual>span{color:#1F1F1F;font-weight:800}.se-dias i{font-style:normal;text-align:center;font-size:14px;font-weight:600;color:#6E6A63}
    .se-c{position:relative;width:32px;height:32px;border-radius:9px;border:0;background:none;display:grid;place-items:center;font:inherit;font-size:14px;font-style:normal;font-weight:600;color:#6E6A63;padding:0}
    button.se-c{cursor:pointer}button.se-c:hover{box-shadow:0 0 0 2px rgba(31,31,31,.35)}
    .se-hecho{background:#1F1F1F!important;color:#F2C94C!important;font-weight:800}.se-cubierto{background:#5F6670!important;color:#fff!important}
    .se-falto{background:#FBE9E5!important;color:#B4442F!important;font-size:18px!important;font-weight:700}
    .se-pendiente{box-shadow:inset 0 0 0 1.5px #B9B5AC;color:#1F1F1F}.se-hoy{outline:2px solid #F2C94C;outline-offset:1px}.se-c.on{box-shadow:0 0 0 2px #1F1F1F}
    .se-cardio::after,.se-pt{content:'';width:7px;height:7px;border-radius:9px;background:#46965A}.se-cardio::after{position:absolute;right:-2px;top:-2px;border:1.5px solid #fff}
    .se-det{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:14px;color:#55534E;margin-top:10px;max-width:330px;min-height:22px}.se-ley{display:inline-flex;align-items:center;gap:6px}.se-ley .se-c{width:18px;height:18px;border-radius:5px;font-size:12px!important}
    .se-pt{display:inline-block}
    .se-big{font-size:46px;font-weight:800;letter-spacing:-.04em;line-height:1;font-variant-numeric:tabular-nums}.se-big-t{font-size:15.5px;margin-top:6px}.se-big-c{font-size:14.5px;margin-top:2px}.se-cmp{font-weight:700}.se-v{color:#2F7A45}.se-r{color:#B4442F}
    .se-ruts{margin-top:14px;display:grid;gap:9px}.se-rut{display:grid;grid-template-columns:84px minmax(50px,1fr) 36px;gap:10px;align-items:center;font-size:15px}.se-rut>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.se-rut b{text-align:right;font-variant-numeric:tabular-nums}
    .se-bar{height:8px;border-radius:9px;background:#ECEAE4;overflow:hidden;display:block}.se-bar i{display:block;height:100%;border-radius:9px}
    .se-pts{list-style:none;margin:0;padding:0;max-width:62ch}.se-pts li{display:grid;grid-template-columns:104px 1fr;gap:12px;padding:9px 0;font-size:16px;line-height:1.4}.se-pts li+li{border-top:1px solid rgba(31,31,31,.08)}.se-pts li>b{font-weight:800}.se-p-ojo>b{color:#B4442F}.se-p-idea>b{color:#8A5A0C}
    .se-g2{display:grid;grid-template-columns:minmax(330px,440px) minmax(0,720px);gap:18px 36px;align-items:start}
    .se-lista{max-height:470px;overflow-y:auto;scrollbar-width:thin;padding-right:4px}
    .se-ej{display:flex;align-items:center;gap:12px;width:100%;border:0;background:none;border-radius:12px;padding:9px 10px;font:inherit;text-align:left;cursor:pointer;color:#1F1F1F}.se-ej:hover{background:rgba(31,31,31,.04)}.se-ej.on{background:#F3F1EB}
    .se-ej-n{flex:1;min-width:0}.se-ej-n b{display:block;font-size:16px;font-weight:700;line-height:1.25}.se-ej-n small{display:block}.se-sp{width:60px;height:24px;flex:none}
    .se-ej>.se-tag{min-width:96px;text-align:center}.se-tag{flex:none;font-size:14px;font-weight:700;border-radius:7px;padding:3px 9px;line-height:1.3;white-space:nowrap}
    .se-t-v{background:#E1F0E4;color:#24663A}.se-t-n{background:#FBE6D3;color:#8A3F0B}.se-t-r{background:#FBE3DE;color:#A03A27}.se-t-a{background:#DFEAF9;color:#23528F}.se-t-g{background:#EFEDE7;color:#4F4B44}
    .se-ejd-h{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}.se-ejd-h>b{font-size:20px;font-weight:800;letter-spacing:-.01em}.se-que{font-size:16px;margin:10px 0 12px;max-width:66ch}
    #view .se .prg-t th,#view .se .prg-t td span{font-size:14.5px!important}.se-ejd .prg-t{width:auto}.se-ejd .prg-t td b{font-size:17px}
    .se-g3{display:grid;grid-template-columns:minmax(300px,1fr) minmax(320px,1.25fr);gap:20px 44px;align-items:start;max-width:1240px}
    #view .se h5{font-size:16px!important;font-weight:800!important;margin:0 0 4px;color:#1F1F1F;text-transform:none}
    .se-nov,.se-his{display:grid;gap:12px;padding:11px 0;border-top:1px solid rgba(31,31,31,.08)}.se-nov{grid-template-columns:118px 1fr;align-items:start}.se-nov>.se-tag{justify-self:start}.se-his{grid-template-columns:64px 1fr}.se-his[hidden]{display:none}
    .se-nov p,.se-his p{margin:0;font-size:16px;line-height:1.4;white-space:pre-line}.se-nov small{display:block}.se-his time{font-size:14.5px;color:#6E6A63;font-weight:600}
    .se-lk{border:0;background:none;padding:6px 0;font:inherit;font-size:15px;font-weight:600;color:#2752A8;cursor:pointer}.se-lk:hover{text-decoration:underline;text-underline-offset:3px}
    .se-ver{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.se-ver .on{background:#1F1F1F!important;color:#fff!important}
    @media (max-width:1280px){.se-g1{grid-template-columns:max-content minmax(210px,1fr)}.se-pts{grid-column:1/-1}}
    @media (max-width:600px){.se-ej svg{display:none}.se-ej{gap:8px}}@media (max-width:900px){.se{padding:0 16px}.se-g1,.se-g2,.se-g3{grid-template-columns:minmax(0,1fr)}.se-lista{max-height:none}.se-pts li{grid-template-columns:1fr;gap:0}.se-nov{grid-template-columns:1fr;gap:6px}.se-ejd{scroll-margin-top:70px}}`;
  document.head.appendChild(st);
  window._seT = _t;
})();
