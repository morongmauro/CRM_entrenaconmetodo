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
  // Le tocaba y ya pasó (los días de vacaciones o viaje no cuentan).
  const conto = (d) => d.plan && d.fuerza !== 'pendiente' && d.fuerza !== 'fuera';
  const motivo = (a) => (a && typeof ausMotivo === 'function' ? ausMotivo(a.motivo) : 'Fuera');
  function porRutina(M) {
    const r = new Map();
    M.dias.filter(conto).forEach(d => {
      const k = String(d.plan.id), x = r.get(k) || { nombre: rutN(d.plan), de: 0, si: 0 };
      x.de++; if (hizo(d)) x.si++; r.set(k, x);
    });
    return [...r.values()];
  }
  // El día en que más falla: al menos 2 faltas y 4 de cada 10 veces.
  function diaFlojo(M) {
    const m = {};
    M.dias.filter(conto).forEach(d => { const x = (m[d.cod] ||= { cod: d.cod, de: 0, no: 0 }); x.de++; if (!hizo(d)) x.no++; });
    return Object.values(m).filter(x => x.no >= 2 && x.no / x.de >= 0.4).sort((a, b) => b.no - a.no)[0] || null;
  }
  function esfuerzo(M) {
    const v = M.dias.flatMap(d => d.ses || []).map(s => Number(s.rpe)).filter(x => x > 0);
    return v.length ? { prom: v.reduce((a, x) => a + x, 0) / v.length, ult: v.slice(-3), n: v.length } : null;
  }
  // La frase de arriba y los puntos: qué pasa hoy, cómo va y qué hacer.
  function lecturaCiclo(M, A, n) {
    const p = [], hoy = M.hoy, d0 = M.dias.find(d => d.f === hoy);
    if (d0 && d0.aus && !d0.ses.length) p.push(['Hoy', `está fuera (<b>${esc(motivo(d0.aus).toLowerCase())}</b>) hasta el ${corta(d0.aus.hasta)}.`]);
    else if (d0 && d0.medio) p.push(['Hoy', `empezó <b>${esc(nomMedio(d0))}</b>${horaMedio(d0)} y sigue abierta: todavía no pulsa «Terminar».`]);
    else if (d0 && d0.plan) p.push(hizo(d0) ? ['Hoy', `ya hizo <b>${esc(rutN(d0.plan))}</b>.`] : ['Hoy', `le toca <b>${esc(rutN(d0.plan))}</b>.`]);
    else if (d0) { const s = M.dias.find(d => d.f > hoy && d.plan); p.push(['Hoy', `descansa.${s ? ` Le toca <b>${esc(rutN(s.plan))}</b> el ${corta(s.f)}.` : ''}`]); }
    const sem = M.dias.filter(d => d.f >= esLunes(hoy) && d.f <= evtSumarDias(esLunes(hoy), 6) && d.plan && d.fuerza !== 'fuera'), si = sem.filter(hizo).length, no = sem.filter(d => d.fuerza === 'falto');
    if (!M.cerrado && sem.length) p.push(['Esta semana', `lleva <b>${si} de ${sem.length}</b> rutinas${no.length ? `; se saltó ${esc(lista(no.map(d => rutN(d.plan))))}` : ''}.`]);
    const f = diaFlojo(M);
    if (f) p.push(['Ojo', `falla los <b>${DIA[f.cod]}</b> (${f.no} de ${f.de}). Propónle pasar esa rutina a otro día.`]);
    const rut = porRutina(M).filter(r => r.de >= 2 && r.si / r.de < 0.6).sort((a, b) => a.si / a.de - b.si / b.de)[0];
    if (rut && !f) p.push(['Ojo', `<b>${esc(rut.nombre)}</b> es la que más se salta (${rut.si} de ${rut.de}). Pregúntale si es por el día o por la rutina.`]);
    const e = esfuerzo(M);
    if (e && e.ult.length === 3 && e.ult.every(x => x >= 9)) p.push(['Ojo', 'marcó esfuerzo 9 o 10 en sus últimos 3 entrenos. Baja carga o dale una semana suave.']);
    else if (e && e.n >= 3 && e.prom <= 5) p.push(['Idea', `su esfuerzo promedio es ${num(e.prom)} de 10: tiene espacio para subir carga.`]);
    const ult = [...M.dias].reverse().find(d => d.ses && d.ses.length);
    if (!M.cerrado && !(d0 && d0.aus) && ult && entre(ult.f, hoy) >= 5) p.push(['Ojo', `su último entreno fue hace <b>${entre(ult.f, hoy)} días</b>. Escríbele hoy.`]);
    if (!M.cerrado && M.semanas) { const q = entre(hoy, M.fin); if (q <= 10) p.push(['Prepara', `el ciclo ${q <= 0 ? 'termina <b>hoy</b>' : `termina en <b>${q} día${q === 1 ? '' : 's'}</b>`}. Ten listo el siguiente.`]); }
    // Vacaciones, cambios de día y actividades: lo que explica el calendario.
    [...new Map(M.dias.filter(d => d.aus).map(d => [`${d.aus.desde}|${d.aus.hasta}`, d.aus])).values()].forEach(a => {
      const n = M.dias.filter(d => d.fuerza === 'fuera' && d.aus && d.aus.desde === a.desde && d.aus.hasta === a.hasta).length;
      p.push(['Fuera', `${esc(motivo(a).toLowerCase())}, ${corta(a.desde)} al ${corta(a.hasta)}.${n ? ` ${n === 1 ? 'La rutina de esos días no le cuenta' : `Las ${n} rutinas de esos días no le cuentan`} como falta.` : ''}`]);
    });
    const mov = M.dias.filter(d => d.paso && d.quien !== 'coach'), bien = mov.filter(d => { const g = M.dias.find(x => x.f === d.paso); return g && g.ses.length; }).length;
    if (mov.length) p.push(['Movió', `${mov.length === 1 ? '1 rutina' : `${mov.length} rutinas`} de día${bien === mov.length ? ` y ${mov.length === 1 ? 'la hizo' : 'las hizo todas'}` : `; hizo ${bien}`}: ${esc(lista(mov.slice(0, 3).map(d => `${rutN(d.base || d.plan)} del ${corta(d.f)} al ${corta(d.paso)}`)))}.`]);
    const act = M.dias.flatMap(d => d.acts || []), cu = {}; act.forEach(a => { cu[a.n] = (cu[a.n] || 0) + 1; });
    if (act.length) p.push(['Además', `${act.length === 1 ? 'hizo 1 actividad' : `hizo ${act.length} actividades`}: ${esc(lista(Object.entries(cu).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k}${v > 1 ? ` ×${v}` : ''}`)))}.`]);
    const x = M.F.pct, delta = x != null && A && A.F.pct != null ? Math.round(x * 100) - Math.round(A.F.pct * 100) : null;
    const comp = delta == null ? '' : delta >= 5 ? `, mejor que el ciclo anterior (+${delta} puntos)` : delta <= -5 ? `, por debajo del ciclo anterior (${delta} puntos)` : ', igual que el ciclo anterior';
    const frase = x == null ? 'Todavía no le tocaba ninguna rutina en este ciclo.'
      : x >= 0.85 ? `${n} ${M.cerrado ? 'cumplió' : 'viene cumpliendo'}: ${M.F.hechas} de ${M.F.plan} rutinas${comp}. Díselo.`
      : x >= 0.7 ? `${n} ${M.cerrado ? 'cumplió bien' : 'va bien'}, con algunas faltas: ${M.F.hechas} de ${M.F.plan} rutinas${comp}.`
      : x >= 0.5 ? `${n} ${M.cerrado ? 'cumplió' : 'va'} a medias: ${M.F.hechas} de ${M.F.plan} rutinas${comp}.`
      : `${n} ${M.cerrado ? 'se quedó corto' : 'se está quedando'}: ${M.F.hechas} de ${M.F.plan} rutinas${comp}. Antes de cambiarle el plan, pregúntale qué se le atraviesa.`.replace('se quedó corto', 'se quedó por debajo');
    // La segunda línea del titular: lo primero que hay que mirar, dicho corto.
    const sin = !M.cerrado && !(d0 && d0.aus) && ult ? entre(ult.f, hoy) : 0;
    const ojo = f ? `Se le caen los ${DIA[f.cod]}.` : sin >= 5 ? `Lleva ${sin} días sin entrenar.` : rut ? `La que más se salta es ${esc(rut.nombre)}.` : '';
    // Si venía bien y dejó de entrenar, el titular pide lo que toca hacer hoy.
    const paro = !f && sin >= 5 && x >= 0.7;
    return { frase: paro ? `Venía cumpliendo, escríbele hoy. ${M.F.hechas} de ${M.F.plan} rutinas${comp}.` : frase, puntos: p, ojo };
  }
  // Un día en palabras: la rutina, qué pasó con ella y qué más hizo.
  const DC = { L: 'lun', M: 'mar', X: 'mié', J: 'jue', V: 'vie', S: 'sáb', D: 'dom' };
  const diaC = (f) => DC[evtCodigoDe(f)];
  const corto = (n) => String(n || '').replace(/^(rutina|entreno|d[ií]a)\s*\d*\s*[·:\-–.]\s*/i, '');
  const actTxt = (a) => `${a.n}${a.min ? ` ${a.min} min` : ''}${a.km ? ` · ${num(a.km)} km` : ''}`;
  // La rutina que empezó y sigue abierta: cuál es y a qué hora marcó lo primero.
  const nomMedio = (d) => (d.medio.rutinas && d.medio.rutinas.nombre) || (d.plan && d.plan.id === d.medio.rutina_id && d.plan.nombre) || 'una rutina';
  const horaMedio = (d) => { const t = d.medio.created_at && new Date(d.medio.created_at); return t && !isNaN(t) ? ` a las ${t.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}` : ''; };
  function queDia(d) {
    const ses = d.ses || [], acts = d.acts || [], hechas = [...new Set(ses.map(x => (x.rutinas && x.rutinas.nombre) || (d.plan && d.plan.id === x.rutina_id && d.plan.nombre) || 'Entrenó'))];
    const T = [corta(d.f)]; let e = 'nada', m = '', r = '', s2 = '';
    if (ses.length) {
      e = 'hecho'; m = '✓'; r = hechas.map(corto).join(' + '); T.push(`hizo ${lista(hechas)}`);
      const otra = d.plan && !ses.some(x => x.rutina_id === d.plan.id);
      if (d.vino) { s2 = `del ${diaC(d.vino)}`; T.push(`era la del ${corta(d.vino)}`); }
      else if (otra && !d.paso) { s2 = `no ${corto(rutN(d.plan))}`; T.push(`le tocaba ${rutN(d.plan)}`); }
      const rp = ses.map(x => Number(x.rpe)).find(x => x > 0); if (rp) T.push(`esfuerzo ${rp} de 10`);
      const an = typeof entAnotadaDespues === 'function' ? ses.map(x => entAnotadaDespues(x, d.f)).find(Boolean) : ''; if (an) T.push(an.replace(' d ', ' días '));
    } else if (d.medio) { e = 'medias'; m = '<i class="se-media"></i>'; r = corto(nomMedio(d)); T.push(`empezó ${nomMedio(d)}${horaMedio(d)} y no la ha terminado`); }
    else if (d.fuerza === 'cubierto') { e = 'cubierto'; r = corto(rutN(d.plan)); s2 = d.paso ? `→ ${diaC(d.paso)}` : ''; T.push(`${rutN(d.plan)}: la hizo ${d.paso ? `el ${corta(d.paso)}` : 'otro día'}`); }
    else if (d.aus) { e = 'aus'; r = motivo(d.aus); T.push(`${motivo(d.aus)} (${corta(d.aus.desde)} al ${corta(d.aus.hasta)})`); if (d.plan) T.push(`${rutN(d.plan)} no le cuenta como falta`); }
    else if (d.plan) {
      e = d.fuerza; r = corto(rutN(d.plan)) + (d.segunda ? ` + ${corto(rutN(d.segunda))}` : ''); m = e === 'falto' ? '×' : '';
      T.push(`${rutN(d.plan)}: ${e === 'falto' ? 'sin hacer' : 'por hacer'}`);
      if (d.vino) { s2 = `del ${diaC(d.vino)}`; T.push(`movida del ${corta(d.vino)}${d.quien === 'coach' ? ' por ti' : ''}`); }
    } else if (d.base) {
      e = 'movida'; r = corto(rutN(d.base)); s2 = d.paso ? `→ ${diaC(d.paso)}` : 'quitada';
      T.push(d.paso ? `${rutN(d.base)}: ${d.quien === 'coach' ? 'la moviste' : 'la movió'} al ${corta(d.paso)}` : `${rutN(d.base)}: ${d.quien === 'coach' ? 'la quitaste' : 'dijo que no la hacía esa semana'}`);
    }
    if (e === 'nada' && !acts.length) T.push('descanso');
    if (acts.length) { if (e === 'nada') e = 'act'; T.push(`además: ${lista(acts.map(actTxt))}`.replace(/^además: /, e === 'act' ? '' : 'además: ')); }
    const bl = d.bloques || [], re = d.regs || [], g = d.pago, ya = d.f < _t.M.hoy;
    if (bl.length) { if (e === 'nada') e = 'act'; T.push(lista(bl.map(b => `${b.n} ${b.hecho ? 'hecho' : ya ? 'sin hacer' : 'por hacer'}`))); }
    if (re.length) T.push(lista(re.map(x => `${x.txt}${x.marca && !x.hecho ? (ya ? ' (no lo registró)' : ' (por registrar)') : ''}`)));
    if (g) T.push(g.e === 'movido' ? `su corte era este día, pasó al ${corta(g.a)}` : `corte de su mensualidad${g.de ? ` (antes era el ${corta(g.de)})` : ''}: ${g.e === 'si' ? `ya pagó${g.el ? `, el ${corta(g.el)}` : ''}` : g.e === 'libre' ? 'este mes no se cobra' : g.e === 'no' ? 'sin pagar' : g.e === 'nada' ? 'sin cobro registrado ese mes' : 'por pagar'}`);
    if (T.length > 2 && T[1] === 'descanso') T.splice(1, 1);
    const mas = [];
    if (acts.length) mas.push(['a', `${acts[0].n}${acts.length > 1 ? ` +${acts.length - 1}` : ''}`]);
    else if ((d.actPend || []).length) mas.push([ya ? 'an' : 'ap', d.actPend[0] + (d.actPend.length > 1 ? ` +${d.actPend.length - 1}` : '')]);
    bl.forEach(b => mas.push([b.hecho ? 'a' : ya ? 'an' : 'ap', corto(b.n)]));
    if (re.length) mas.push([re.every(x => x.hecho || !x.marca) ? 'r' : ya ? 'rn' : 'rp', re.map(x => x.n).join(', ')]);
    if (g) mas.push([`g${g.e === 'si' ? ' se-ok' : g.e === 'no' ? ' se-debe' : g.e === 'movido' ? ' se-viejo' : ''}`, g.e === 'si' ? '$ Pagó' : g.e === 'no' ? '$ Debe' : '$ Pago']);
    if ((d.actPend || []).length) T.push(`${d.f < _t.M.hoy ? 'no marcó' : 'tiene puesto'} ${lista(d.actPend)}`);
    return { e, m, r, s: s2, a: acts.length ? 1 : 0, mas, txt: T.join(' · ') };
  }
  function calHTML(M) {
    const semanas = [];
    for (let l = esLunes(M.ini); l <= M.fin; l = evtSumarDias(l, 7)) semanas.push(l);
    const por = Object.fromEntries(M.dias.map(d => [d.f, d]));
    const cel = (f) => {
      const d = por[f]; if (!d) return '<i class="se-c se-fuera"></i>';
      const x = queDia(d);
      return `<button type="button" class="se-c se-${x.e}${f === M.hoy ? ' se-hoy' : ''}${_t.dia === f ? ' on' : ''}" data-se-dia="${f}" onclick="seDia('${f}')" title="${esc(x.txt)}" aria-label="${esc(x.txt)}"><span class="se-n">${Number(f.slice(8))}${x.m ? `<b>${x.m}</b>` : ''}</span>${x.r ? `<span class="se-rt">${esc(x.r)}</span>` : ''}${x.s ? `<span class="se-x">${esc(x.s)}</span>` : ''}${x.mas.map(([k, t]) => `<span class="se-a se-a-${k}">${esc(t)}</span>`).join('')}</button>`;
    };
    const filas = semanas.map((l, i) => {
      const ds = [0, 1, 2, 3, 4, 5, 6].map(k => evtSumarDias(l, k)), con = ds.map(f => por[f]).filter(d => d && d.plan && d.fuerza !== 'fuera');
      const ya = l <= M.hoy;
      return `<div class="se-sem${M.hoy >= l && M.hoy <= ds[6] ? ' se-actual' : ''}"><span>${M.fase._mes ? '' : `S${i + 1}`}</span>${ds.map(cel).join('')}<b>${con.length && ya ? `${con.filter(hizo).length}/${con.length}` : ''}</b></div>`;
    }).join('');
    const L = [['hecho', 'hecha'], ['falto', 'sin hacer'], ['pendiente', 'por hacer'], ['medias', 'empezada, sin terminar', 1], ['cubierto', 'cambió de día', 1], ['act', 'cardio o deporte', 1], ['aus', 'vacaciones o viaje', 1], ['rk', 'peso, fotos o cita', 1]];
    const hay = new Set(M.dias.map(x => queDia(x)).flatMap(x => [x.e === 'movida' ? 'cubierto' : x.e, x.a ? 'act' : '', ...x.mas.map(y => (/^r/.test(y[0]) ? 'rk' : y[0].split(' ')[0]))]));
    const det = L.filter(([k, , op]) => !op || hay.has(k)).map(([k, t]) => `<span class="se-ley"><i class="se-c se-${k}"></i> ${t}</span>`).join('') + (hay.has('g') ? '<span class="se-ley"><b class="se-dol">$</b> su fecha de pago</span>' : '');
    return `<div class="se-cal" data-se-cal data-lg-no><div class="se-sem se-dias"><span></span>${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => `<i>${x}</i>`).join('')}<b></b></div>${filas}<div class="se-det" data-se-det>${det}</div></div>`;
  }
  const colorDe = (x) => (x == null ? '#55534E' : x >= 0.85 ? '#2F7A45' : x >= 0.6 ? '#8A5A0C' : '#B4442F');
  const barra = (x, col) => `<span class="se-bar"><i style="width:${Math.min(100, Math.round((x || 0) * 100))}%;background:${col}"></i></span>`;
  function cumplHTML(M, A) {
    const cmp = (x, a) => { if (x == null || a == null) return ''; const d = Math.round(x * 100) - Math.round(a * 100); return `<span class="se-cmp ${d > 0 ? 'se-v' : d < 0 ? 'se-r' : ''}">${d > 0 ? `▲ +${d}` : d < 0 ? `▼ −${-d}` : '= igual'}${d ? ' puntos' : ''}</span> <span class="se-g">contra ${esc(smNombre(A.fase))} (${pct(a)})</span>`; };
    const e = esfuerzo(M);
    return `<div class="se-cum" data-se-cum><div>
      <div class="se-big${M.F.pct == null ? '' : ' se-aro'}" style="color:${colorDe(M.F.pct)};--p:${Math.round((M.F.pct || 0) * 100)}"><span>${pct(M.F.pct)}</span></div>
      <div class="se-big-t"><b>${M.F.hechas} de ${M.F.plan} rutinas</b>${M.F.quedan ? ` · le quedan ${M.F.quedan}` : ''}</div>
      <div class="se-big-c">${cmp(M.F.pct, A && A.F.pct)}</div>
      </div><div class="se-ruts">${porRutina(M).map(r => `<div class="se-rut"><span>${esc(r.nombre)}</span>${barra(r.si / r.de, colorDe(r.si / r.de))}<b>${r.si}/${r.de}</b></div>`).join('')}
        ${M.C.plan ? `<div class="se-rut" data-se-cardio><span>Cardio</span>${barra(M.C.pct, '#46965A')}<b>${M.C.hechos}/${M.C.plan}</b></div>` : ''}
        ${e ? `<div class="se-rut"><span>Esfuerzo</span>${barra(e.prom / 10, '#5F6670')}<b>${num(e.prom)}</b></div>` : ''}</div>
    </div>`;
  }
  function pintarCiclo() {
    const caja = document.querySelector('[data-se-1]'); if (!caja) return;
    const { M, A, ciclos } = _t, n = esc(stNom(_t.c));
    if (!M) return;
    if (M.fase._mes) return pintarMes(caja, M, n);
    const L = lecturaCiclo(M, A, n), i = _t.ciclo, u = ciclos.length - 1;
    const tog = _t.mes ? mesTog(u) : u > 0 ? `<span class="se-tog"><button type="button" class="${i === u ? 'on' : ''}" data-se-ciclo="actual" onclick="seCiclo(${u})">Ciclo actual</button><button type="button" class="${i === u - 1 ? 'on' : ''}" data-se-ciclo="anterior" onclick="seCiclo(${u - 1})">Anterior</button></span>` : '';
    caja.innerHTML = `${cab('Cómo viene', titular(L.frase, L.ojo), `<span class="se-g">${esc(smNombre(M.fase))}${M.semanas ? ` · ${M.cerrado ? `${M.semanas} semanas` : `semana ${M.semana} de ${M.semanas}`}` : ''} · ${corta(M.ini)} al ${corta(M.fin)}</span>${tog}`)}
      <div class="se-g1">${calHTML(M)}<div class="se-der">${cumplHTML(M, A)}
        <ul class="se-pts" data-se-puntos>${L.puntos.map(([k, t]) => `<li class="se-p-${k === 'Ojo' ? 'ojo' : k === 'Idea' || k === 'Prepara' ? 'idea' : 'dato'}"><b>${k}</b><span>${t}</span>${accion(k, t)}</li>`).join('')}</ul></div></div>${diaHTML(M)}`;
  }
  // Lo que hay que hacer lleva su botón al lado: abre lo que ya existe.
  function accion(k, t) {
    if (!/Ojo|Idea|Prepara/.test(k)) return '';
    const id = esc(_t.c.id), b = (txt, fn) => ` <button type="button" class="se-hacer" data-se-hacer onclick="${fn}">${txt}</button>`;
    if (/Escríbele/.test(t) || /Pregúntale/.test(t)) return typeof window.msjAbrir === 'function' ? b('Escribirle', `msjAbrir('${id}')`) : '';
    if (/otro día/.test(t)) return b('Mover el día', "_t_seMover()");
    return b('Ver sus rutinas', `_ent.subtab='rutinas';verEntrenamientoCliente('${id}')`);
  }
  window._t_seMover = () => { if (_t.mas !== 'mover') seMas('mover'); };
  // Sin un ciclo corriendo: el calendario del mes, igual de completo, y qué falta.
  const mesTog = (u) => (u >= 0 ? `<span class="se-tog"><button type="button" class="${_t.ciclo === 'mes' ? 'on' : ''}" data-se-ciclo="mes" onclick="seCiclo('mes')">Este mes</button><button type="button" class="${_t.ciclo === 'mes' ? '' : 'on'}" data-se-ciclo="ultimo" onclick="seCiclo(${u})">Último ciclo</button></span>` : '');
  function pintarMes(caja, M, n) {
    const x = M.fase.prox, u = _t.ciclos.length - 1, k = x ? entre(M.hoy, x.fecha_inicio) : 0, ult = _t.ciclos[u];
    const frase = x ? `${esc(smNombre(x))} empieza ${k === 1 ? '<b>mañana</b>' : `en <b>${k} días</b>`}, el ${corta(x.fecha_inicio)}.${x.visible_cliente === false || x.estado === 'borrador' ? ' Todavía no se lo has enviado.' : ''}`
      : ult ? `${n} no tiene un ciclo corriendo: ${esc(smNombre(ult))} terminó el ${corta(smFin(ult))}. Ármale el siguiente.` : `${n} no tiene un ciclo activo. Ármaselo en Rutinas para medir su cumplimiento.`;
    const p = lecturaCiclo(M, null, n).puntos.filter(([q]) => ['Fuera', 'Además'].includes(q)), g = M.dias.find(d => d.pago && d.pago.e !== 'movido' && d.f >= M.hoy), debe = [...M.dias].reverse().find(d => d.pago && d.pago.e === 'no');
    if (debe) p.unshift(['Pago', `el corte del <b>${corta(debe.f)}</b> está sin pagar.`]);
    else if (g) p.unshift(['Pago', `su corte es el <b>${corta(g.f)}</b>${g.pago.e === 'si' ? ' y ya pagó' : ''}.`]);
    const re = M.dias.filter(d => d.f <= M.hoy).flatMap(d => (d.regs || []).filter(q => q.marca && q.hecho).map(q => `${q.n} el ${corta(d.f)}`));
    if (re.length) p.push(['Registró', `${esc(lista(re.slice(-4)))}.`]);
    caja.innerHTML = `${cab('Cómo viene', frase, `<span class="se-g">${corta(M.ini)} al ${corta(M.fin)}</span>${mesTog(u)}`)}
      <div class="se-g1">${calHTML(M)}<div class="se-der"><ul class="se-pts" data-se-puntos>${p.map(([q, t]) => `<li class="se-p-dato"><b>${q}</b><span>${t}</span></li>`).join('')}</ul></div></div>${diaHTML(M)}`;
  }
  // Lo que hizo un día, ejercicio por ejercicio (foto, series, peso y reps y
  // cómo le fue contra la vez anterior). Sin elegir nada: su último entreno.
  const diaDe = (M) => _t.dia || ([...M.dias].reverse().find(d => (d.ses || []).length) || {}).f || null;
  function diaHTML(M) {
    const f = diaDe(M), d = f && M.dias.find(x => x.f === f); if (!d) return '';
    const x = queDia(d), D = _t.datos, cabeza = (t, s) => `<div class="se-dh"><h5>${t}</h5>${s ? `<span class="se-g">${s}</span>` : ''}</div>`;
    const dl = `${DIA[evtCodigoDe(f)].replace(/^(sábado|domingo)s$/, '$1')} ${corta(f)}`, resto = x.txt.split(' · ').slice(1).map(esc).join(' · ');
    if (!(d.ses || []).length) {
      const r = d.plan || d.base, L = r && D ? (D.lineas || []).filter(l => l.rutina_id === r.id).sort((a, b) => (a.orden || 0) - (b.orden || 0)) : [];
      return `<div class="se-dia" data-se-dia-det>${cabeza(dl.replace(/^./, z => z.toUpperCase()), resto)}${L.length ? `<div class="se-dl">${L.map(l => { const e = _t.ej.find(z => z.id === String(l.ejercicio_id)); return e ? `<div class="se-di">${mini(e)}<div><b>${esc(e.nombre)}</b><small>${[l.series && `${l.series} series`, l.reps && `${esc(l.reps)} reps`].filter(Boolean).join(' × ')}</small></div></div>` : ''; }).join('')}</div>` : ''}</div>`;
    }
    const ses = d.ses.map(s => s.id), S = D ? (D.series || []).filter(l => ses.includes(l.sesion_id) && l.completada !== false) : null;
    const por = new Map(); (S || []).forEach(l => { const k = String(l.ejercicio_id); if (!por.has(k)) por.set(k, []); por.get(k).push(l); });
    const sf = new Map(((D && D.sesiones) || []).map(s => [s.id, dia10(s.fecha)]));
    const it = [...por].map(([id, L]) => {
      const e = _t.ej.find(z => z.id === id), md = (e && e.ej) || (_t.media && _t.media.get(id)) || {}, nom = e ? e.nombre : entNombres(L[0].ejercicios || md).grande || 'Ejercicio';
      // Cada serie; las iguales seguidas, juntas: «3 × 8 con 55 kg».
      const g = []; L.sort((a, b) => (a.serie_num || 0) - (b.serie_num || 0)).forEach(l => { const k = `${l.peso || 0}|${l.reps}|${l.unidad || 'kg'}`, u = g[g.length - 1]; if (u && u.k === k) u.n++; else g.push({ k, n: 1, l }); });
      const txt = g.map(({ n, l }) => `<span>${n > 1 ? `${n} × ` : ''}${l.reps == null ? '—' : l.reps}${Number(l.peso) > 0 ? ` con <b>${num(l.peso)} ${esc(l.unidad || 'kg')}</b>` : ' reps'}</span>`).join('');
      const kg = (l) => Number(l.peso || 0) * (/lb/.test(l.unidad || '') ? 0.4536 : 1), mejor = (l) => l.reduce((m, z) => (kg(z) > kg(m) || (kg(z) === kg(m) && Number(z.reps) > Number(m.reps)) ? z : m));
      const an = (D.series || []).filter(l => String(l.ejercicio_id) === id && l.completada !== false && Number(l.reps) > 0 && sf.get(l.sesion_id) < f), uf = an.map(l => sf.get(l.sesion_id)).sort().pop(), B = L.filter(l => Number(l.reps) > 0);
      let c = '';
      if (uf && B.length) { const a = mejor(an.filter(l => sf.get(l.sesion_id) === uf)), b = mejor(B), dk = kg(b) - kg(a), dr = Number(b.reps) - Number(a.reps); c = Math.abs(dk) >= 0.2 ? `<em class="${dk > 0 ? 'se-v' : 'se-r'}">${dk > 0 ? '▲ +' : '▼ −'}${num(Math.abs(dk))} kg</em>` : dr ? `<em class="${dr > 0 ? 'se-v' : 'se-r'}">${dr > 0 ? '▲ +' : '▼ −'}${Math.abs(dr)} ${Math.abs(dr) === 1 ? 'rep' : 'reps'}</em>` : '<em class="se-g">igual</em>'; }
      else if (B.length) c = '<em class="se-g">primera vez</em>';
      return `<div class="se-di" data-se-hizo>${mini({ id, ej: md, nombre: nom })}<div><b>${esc(nom)}</b> ${c}<small>${txt}</small></div></div>`;
    });
    return `<div class="se-dia" data-se-dia-det>${cabeza(`${_t.dia ? 'Lo que hizo el' : 'Su último entreno:'} ${dl}`, resto)}
      ${it.length ? `<div class="se-dl">${it.join('')}</div>` : `<p class="se-g">${S ? 'Marcó la rutina como hecha, pero no anotó series.' : 'Leyendo sus series…'}</p>`}</div>`;
  }

  // ── 2. Cómo progresa ────────────────────────────────────────────────────
  const EST = { record: ['Récord', 'v'], subio: ['Subió', 'v'], estancado: ['Estancado', 'n'], bajo: ['Bajó', 'r'], salta: ['Lo salta', 'r'], igual: ['Se mantiene', 'g'], pocos: ['Pocos datos', 'g'] };
  // Cómo va un ejercicio: contra hace 4 semanas, no contra la vez anterior.
  const estadoDe = (a, pan) => { const mov = pan ? (pan.dSem || pan.dIni).t : ''; return a.salto ? 'salta' : a.puntos.length < 2 ? 'pocos' : a.tendencia === 'sube' ? 'record' : a.tendencia === 'estancado' ? 'estancado' : mov === 'sube' ? 'subio' : mov === 'baja' ? 'bajo' : 'igual'; };
  window.seEstadoEj = (a, pan) => EST[estadoDe(a, pan)];
  const ORDEN = Object.keys(EST);
  async function armarEjercicios(d) {
    const nom = new Map();
    (d.series || []).forEach(l => { if (l.ejercicios) nom.set(l.ejercicio_id, { id: l.ejercicio_id, ...l.ejercicios }); });
    const hoy = fmt.hoy(), fase = _t.ciclos[_t.ciclos.length - 1] || null, faseDe = new Map((d.rutinas || []).map(r => [r.id, r.fase_id]));
    const faltan = [...new Set((d.lineas || []).filter(l => fase && faseDe.get(l.rutina_id) === fase.id && !nom.has(l.ejercicio_id)).map(l => l.ejercicio_id))];
    for (const ids of asiTandas(faltan)) { const { data } = await sb.from('ejercicios').select('id, nombre, alias').in('id', ids); (data || []).forEach(e => nom.set(e.id, e)); }
    const an = asiAnalizar(d, { faseId: fase && fase.id, ejercicios: [...nom.values()] });
    // La foto y el video de cada uno, y en qué va el video que le pediste.
    const media = new Map();
    (await Promise.all(asiTandas([...nom.keys()]).map(ids => sb.from('ejercicios').select('id, nombre, alias, video_fuente, video_ref, video_path, video_inicio_seg, poster_url, poster_path').in('id', ids)))).forEach(({ data }) => (data || []).forEach(e => media.set(e.id, e)));
    _t.media = new Map([...media].map(([k, v]) => [String(k), v]));
    if (entDb.firmarPosters) { try { await entDb.firmarPosters([...media.values()].map(m => m.poster_path).filter(Boolean)); } catch (e) { /* sin foto */ } }
    _t.vids = typeof vtEtiquetasCliente === 'function' ? await vtEtiquetasCliente(_t.cid, true).catch(() => ({})) : {};
    const C = fase ? await smLeer(_t.c, fase).catch(() => null) : null;
    const out = [];
    for (const a of an.porEj.values()) {
      const ej = nom.get(a.id); if (!ej) continue;
      const pr = (d.lineas || []).filter(l => l.ejercicio_id === a.id && fase && faseDe.get(l.rutina_id) === fase.id)[0] || null;
      const u = a.puntos[a.puntos.length - 1];
      if (!pr && !(u && entre(u.fecha, hoy) <= 45)) continue;
      const veces = prgVeces(d, a.id), pan = prgPanorama(veces);
      // Movilidad y calentamiento (1 serie, sin peso) van aparte: no se progresan.
      const suave = !a.puntos.some(p => p.kg > 0) && Number((pr || a.presc || {}).series || 0) < 2;
      const est = estadoDe(a, pan);
      const mejor = a.puntos.length ? a.puntos.reduce((m, p) => (p.valor > m.valor ? p : m)) : null;
      // En este ciclo: cuántas veces lo hizo de las que le tocaba, y por qué faltó.
      const suyas = new Set((d.lineas || []).filter(l => l.ejercicio_id === a.id && fase && faseDe.get(l.rutina_id) === fase.id).map(l => l.rutina_id));
      const enC = C ? veces.filter(z => dia10(z.fecha) >= C.ini && dia10(z.fecha) <= C.fin).length : 0;
      const toco = C ? C.dias.filter(z => conto(z) && suyas.has(z.plan.id)).length : 0, rutH = C ? C.dias.flatMap(z => z.ses).filter(z => suyas.has(z.rutina_id)).length : 0;
      const ciclo = pr && C ? { hizo: enC, de: Math.max(toco, enC), sinRut: Math.max(0, toco - Math.max(rutH, enC)), salto: Math.max(0, rutH - enC) } : null;
      out.push({ id: String(a.id), ej: media.get(a.id) || ej, ciclo, a, pr, veces, suave, est, mejor, nombre: entNombres(ej).grande || ej.nombre, sug: asiSugerencia(a, pr), pan, pct: pan && pan.dIni.pct != null ? pan.dIni.pct : 0 });
    }
    return out.sort((x, y) => ORDEN.indexOf(x.est) - ORDEN.indexOf(y.est) || y.pct - x.pct || x.nombre.localeCompare(y.nombre));
  }
  const chispa = (a) => {
    const v = a.puntos.slice(-12).map(p => p.valor); if (v.length < 2) return '<span class="se-sp"></span>';
    const mn = Math.min(...v), mx = Math.max(...v), y = (x) => 20 - ((x - mn) / (mx - mn || 1)) * 16, x = (i) => 3 + i * (54 / (v.length - 1));
    return `<svg class="se-sp" viewBox="0 0 60 24" aria-hidden="true"><polyline points="${v.map((p, i) => `${x(i).toFixed(1)},${(mx === mn ? 12 : y(p)).toFixed(1)}`).join(' ')}" fill="none" stroke="#5F6670" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(v.length - 1)}" cy="${mx === mn ? 12 : y(v[v.length - 1])}" r="3" fill="#1F1F1F"/></svg>`;
  };
  const tag = (e) => `<span class="se-tag se-t-${EST[e][1]}">${EST[e][0]}</span>`;
  const ultTxt = (x) => { const p = x.a.puntos[x.a.puntos.length - 1]; const I = x.pan && x.pan.dIni; return p ? `${p.kg ? `${num(p.kg)} kg × ${p.reps}` : `${p.reps} reps`}${I ? ` · <span class="${I.t === 'sube' ? 'se-v' : I.t === 'baja' ? 'se-r' : ''}">${I.t === 'sube' ? '▲ ' : I.t === 'baja' ? '▼ ' : ''}${I.txt}</span> desde el ${corta(x.pan.ini.fecha)}` : ` · ${corta(p.fecha)}`}` : 'Sin registros'; };
  // Todos sus ejercicios juntos: desde que empezó, las últimas 4 semanas y la última vez.
  const sum = (l) => l.reduce((a, b) => a + b, 0);
  function totales(es) {
    const P = es.map(x => x.pan).filter(Boolean), t = (k) => { const l = P.map(p => p[k]).filter(Boolean), q = l.map(d => d.pct).filter(v => v != null); return { de: l.length, n: l.filter(d => d.t === 'sube').length, b: l.filter(d => d.t === 'baja').length, pct: q.length ? sum(q) / q.length : 0 }; };
    return { ini: t('dIni'), sem: t('dSem'), ult: t('dUlt'), semanas: Math.max(1, ...P.map(p => p.semanas)) };
  }
  function totalesHTML(es) {
    const R = totales(es); if (!R.ini.de) return '';
    const c = (k, t, r) => { const v = Math.round(r.pct * 100); return `<div data-se-tot="${k}"><span>${t}</span><b class="${v > 0 ? 'prg-sube' : v < 0 ? 'prg-baja' : ''}">${r.de ? (v > 0 ? `▲ +${v} %` : v < 0 ? `▼ −${-v} %` : 'Igual') : '—'}</b><small>${r.de ? `subió en ${r.n} de ${r.de}${r.b ? `, bajó en ${r.b}` : ''}` : 'Sin registros de hace un mes'}</small></div>`; };
    return `<div class="prg-3 se-tot" data-se-totales title="Fuerza estimada con el peso y las reps de su mejor serie">${c('ini', 'Fuerza desde que empezó', R.ini)}${c('sem', 'Últimas 4 semanas', R.sem)}${c('ult', 'La última vez', R.ult)}</div>`;
  }
  function lecturaFuerza(es) {
    const de = (k) => es.filter(x => x.est === k), con = es.filter(x => x.a.puntos.length >= 2);
    if (!con.length) return 'Todavía no hay dos registros del mismo ejercicio para comparar.';
    const R = totales(es), top = con.filter(x => x.est !== 'estancado' && x.pan && x.pan.dIni.t === 'sube').sort((a, b) => b.pct - a.pct)[0];
    const p = [R.ini.pct >= 0.01 ? `Está <b>${Math.round(R.ini.pct * 100)} % más fuerte</b> que cuando empezó, hace ${R.semanas} ${R.semanas === 1 ? 'semana' : 'semanas'}${top ? `. Lo que más subió: <b>${esc(top.nombre)}</b> (${top.pan.dIni.txt})` : ''}.` : `Está casi igual que cuando empezó, hace ${R.semanas} ${R.semanas === 1 ? 'semana' : 'semanas'}.`];
    if (R.sem.de && R.ini.pct >= 0.01) p.push(R.sem.n ? `En las últimas 4 semanas subió en ${R.sem.n} de ${R.sem.de}.` : 'En las últimas 4 semanas se mantuvo.');
    if (de('estancado').length) p.push(`${de('estancado').length === 1 ? 'Lleva' : 'Llevan'} 4 semanas o más sin subir: <b>${esc(lista(de('estancado').slice(0, 3).map(x => x.nombre)))}</b>.`);
    if (de('salta').length) p.push(`Se salta <b>${esc(lista(de('salta').slice(0, 2).map(x => x.nombre)))}</b>.`);
    const v = es.map(x => (vid(x) || {}).estado), n = (k) => v.filter(z => z === k).length;
    const tv = [n('recibido') ? `<b>${n('recibido')} por revisar</b>` : '', n('pedido') ? `${n('pedido')} por llegar` : ''].filter(Boolean);
    if (tv.length) p.push(`Videos: ${tv.join(' y ')}.`);
    return p.join(' ');
  }
  // Su video de técnica: qué pasó con el último que le pediste.
  const vid = (x) => (_t.vids || {})[x.id] || (_t.vids || {})[`n:${x.nombre.toLowerCase()}`] || null;
  const VID = { pedido: ['por llegar', 'n', 'Marcar que llegó'], recibido: ['por revisar', 'a', 'Revisar'], mejorar: ['a mejorar', 'r', 'Ver o pedir otro'], mal: ['a mejorar', 'r', 'Ver o pedir otro'], bien: ['bien', 'v', 'Ver o pedir otro'] };
  function vidHTML(x) {
    if (typeof vtEtiquetaMenu !== 'function') return '';
    const v = vid(x), k = v && VID[v.estado], f = v && (v.revisado_en || v.updated_at || v.pedido_en);
    const t = !v ? 'Nunca le has pedido video de este ejercicio.'
      : v.estado === 'pedido' ? `Se lo pediste el ${corta(v.pedido_en)} (${vtHace(v.pedido_en)}) y no ha llegado.`
      : v.estado === 'recibido' ? 'Ya te lo mandó. Falta que lo revises.'
      : v.estado === 'bien' ? `Te lo mandó y quedó bien${f ? ` (${corta(f)})` : ''}.` : `Te lo mandó${f ? ` y lo revisaste el ${corta(f)}` : ''}: hay que corregir.`;
    return `<div class="se-dato" data-se-vid><b>Su video</b><span>${k ? `<span class="se-tag se-t-${k[1]}">${k[0]}</span> ` : ''}${t}${v && v.nota ? ` «${esc(v.nota)}»` : ''} <button type="button" class="se-lk" onclick="seVidMenu('${esc(x.id)}')">${k ? k[2] : 'Pedir video'} ›</button></span></div>`;
  }
  function cicloTxt(x) {
    const c = x.ciclo, t = x.veces.length;
    if (!c) return `No está en su ciclo actual. ${t === 1 ? 'Lo ha hecho 1 vez' : `Lo ha hecho ${t} veces`} en total.`;
    if (!c.de) return `Todavía no le ha tocado en este ciclo.${t ? ` Antes lo hizo ${t} ${t === 1 ? 'vez' : 'veces'}.` : ''}`;
    const q = [c.sinRut ? `${c.sinRut} ${c.sinRut === 1 ? 'vez' : 'veces'} no hizo la rutina` : '', c.salto ? `${c.salto} ${c.salto === 1 ? 'vez' : 'veces'} hizo la rutina pero no lo registró` : ''].filter(Boolean);
    return `Lo ha hecho <b>${c.hizo} de ${c.de} ${c.de === 1 ? 'vez' : 'veces'}</b>.${q.length ? ` ${q.join(' y ').replace(/^./, z => z.toUpperCase())}.` : c.hizo ? ' No se ha saltado ninguna.' : ''}${t > c.hizo ? ` Con los ciclos anteriores, ${t} en total.` : ''}`;
  }
  const mini = (x, g) => {
    const f = typeof entMiniatura === 'function' ? entMiniatura(x.ej) : null, v = typeof entTieneVideo === 'function' && entTieneVideo(x.ej);
    const den = f ? `<img src="${esc(f)}" alt="" loading="lazy">` : '';
    return v ? `<button type="button" class="se-mini${g ? ' se-mini-g' : ''}" data-se-ver="${esc(x.id)}" onclick="seVer('${esc(x.id)}')" title="Ver el video" aria-label="Ver el video de ${esc(x.nombre)}">${den}<i aria-hidden="true">▶</i></button>`
      : f || !g ? `<span class="se-mini${g ? ' se-mini-g' : ''}">${den}</span>` : '<span class="se-mini se-mini-g se-mini-no">Sin video en tu galería</span>';
  };
  const bajo = (x) => { const v = vid(x), k = v && VID[v.estado]; return [x.ciclo && x.ciclo.de ? `${x.ciclo.hizo} de ${x.ciclo.de} en el ciclo` : '', k && v.estado !== 'bien' ? `video ${k[0]}` : ''].filter(Boolean).join(' · '); };
  window.seTarea = async (id) => { const c = _t.c; await tcMarcar(id, true); const N = await leerNovedades(c); if (_t.c === c) { _t.nov = N; pintarNovedades(); } };
  window.seVer = (id) => { const md = _t.media && _t.media.get(String(id)), x = _t.ej.find(z => z.id === String(id)) || (md && { ej: md, nombre: entNombres(md).grande }), e = x && x.ej; if (e) videoGrande(e.video_fuente === 'youtube' ? { yt: e.video_ref, inicio: e.video_inicio_seg, titulo: x.nombre } : { path: e.video_path, titulo: x.nombre }); };
  window.seVidMenu = (id) => { const x = _t.ej.find(z => z.id === String(id)); if (x) vtEtiquetaMenu(_t.cid, x.id, x.nombre); };
  if (typeof vtEtiquetaTermina === 'function') {
    const fin = vtEtiquetaTermina;
    vtEtiquetaTermina = async function (cid) {
      const z = await fin.apply(this, arguments);
      if (_t.cid === cid && _t.ejListo && document.querySelector('[data-se-2]')) { _t.vids = await vtEtiquetasCliente(cid, true).catch(() => ({})); pintarFuerza(); }
      return z;
    };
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
    caja.innerHTML = `${cab('Cómo progresa', lecturaFuerza(pri))}${totalesHTML(pri)}
      <div class="se-fil">${f('todos', 'Todos', pri.length)}${cuenta.map(([k, n]) => f(k, EST[k][0], n)).join('')}${sua.length ? f('suave', 'Movilidad y calentamiento', sua.length) : ''}</div>
      <div class="se-g2"><div class="se-lista">${ver.map(x => `<div class="se-ej${x.id === _t.id ? ' on' : ''}">${mini(x)}<button type="button" class="se-ej-b" data-se-ej="${esc(x.id)}" onclick="seEj('${esc(x.id)}')"><span class="se-ej-n"><b>${esc(x.nombre)}</b><small>${ultTxt(x)}</small>${bajo(x) ? `<small>${bajo(x)}</small>` : ''}</span>${chispa(x.a)}${tag(x.est)}</button></div>`).join('')}</div>
      <div class="se-ejd" data-se-ejd>${ejHTML(_t.ej.find(x => x.id === _t.id))}</div></div>`;
    const l = caja.querySelector('.se-lista'); if (l) l.scrollTop = y;
    caja.querySelectorAll('.prg-w').forEach(w => { w.scrollLeft = w.scrollWidth; });
  }
  function ejHTML(x) {
    if (!x) return '';
    const p = x.pr, m = x.mejor;
    return `<div class="se-ejd-h"><b>${esc(x.nombre)}</b>${tag(x.est)}</div>
      <div class="se-g">${p ? `Le mandaste ${esc(p.series || '?')} × ${esc(p.reps || '?')}` : 'No está en el ciclo actual'}${m ? ` · Su mejor marca: <b>${m.kg ? `${num(m.kg)} kg × ${m.reps}` : `${m.reps} reps`}</b> (${corta(m.fecha)})` : ''}</div>
      <div class="se-ejd-t">${mini(x, true)}<div>
        <div class="se-dato"><b>Qué hacer</b><span data-se-que>${esc(x.sug.txt)}</span></div>
        <div class="se-dato" data-se-veces><b>${x.ciclo ? 'En este ciclo' : 'Veces'}</b><span>${cicloTxt(x)}</span></div>
        ${vidHTML(x)}</div></div>
      ${prgPanoramaHTML(x.veces)}
      ${x.veces.length ? prgTablaHTML(x.veces.length > 4 ? [{ ...x.veces[0], empezo: true }, ...x.veces.slice(-3)] : x.veces) : '<div class="se-g">Todavía no registra series.</div>'}
      ${x.veces.length > 4 ? `<button type="button" class="se-lk" onclick="prgVerTodas('${esc(_t.cid)}','${esc(x.id)}')">Ver sus ${x.veces.length} veces ›</button>` : ''}`;
  }

  // ── 3. Novedades y conversaciones ───────────────────────────────────────
  async function leerNovedades(c) {
    const leer = async (q) => { try { const { data, error } = await q; return error ? [] : data || []; } catch (e) { return []; } };
    const [notas, suyas, tuyas, tareas, com] = await Promise.all([
      anLeer(c.id).catch(() => []),
      leer(sb.from('notas_entreno').select('*, ejercicios(nombre, alias)').eq('cliente_id', c.id).order('created_at', { ascending: false }).limit(40)),
      leer(sb.from('comentarios_coach').select('*').eq('cliente_id', String(c.id)).order('creado_en', { ascending: false }).limit(40)),
      leer(sb.from('pendientes').select('id, descripcion, fecha_limite').eq('cliente_id', c.id).eq('para', 'coach').eq('estado', 'abierto')),
      typeof cmLeer === 'function' ? cmLeer(c.id).catch(() => []) : [],
    ]);
    return { notas: notas || [], suyas, tuyas, tareas, com };
  }
  const ZONA = [[/rodilla|cadera|tobillo|gl[uú]teo|isquio|cu[aá]driceps|pantorrilla|pierna/i, 'los ejercicios de pierna'], [/hombro|manguito|codo|mu[ñn]eca|pecho/i, 'empujes y jalones'], [/espalda|lumbar|columna|ci[aá]tic/i, 'peso muerto, remos y sentadilla'], [/cuello|cervical/i, 'los ejercicios por encima de la cabeza']];
  function presente(N) {
    const hoy = fmt.hoy(), x = [];
    N.notas.filter(n => n.tipo === 'salud' && n.estado === 'abierto').forEach(n => { const z = ZONA.find(([r]) => r.test(n.texto || '')); x.push(['Salud', n.texto, `Desde el ${corta(n.fecha || n.created_at)}. ${z ? `Pregúntale cómo sigue antes de subir carga en ${z[1]}.` : 'Pregúntale cómo sigue.'}`, 'r', `<button type="button" class="se-lk" onclick="anCerrar('${esc(n.id)}','${esc(_t.cid)}')">Ya está bien</button>`]); });
    N.suyas.filter(n => !n.leida_en).slice(0, 4).forEach(n => x.push(['Sin responder', `«${n.texto || ''}»`, `Te lo escribió${n.ejercicios ? ` en ${entNombres(n.ejercicios).grande}` : ''} el ${corta(n.created_at)}.`, 'n', '<button type="button" class="se-lk" onclick="navigate(\'bandeja\')">Responder en Bandeja ›</button>']));
    N.notas.filter(n => n.tipo === 'viaje' && n.hasta && dia10(n.hasta) >= hoy).forEach(n => x.push(['Viaje', n.texto, `${corta(n.desde)} al ${corta(n.hasta)}. Déjale su Plan B y confirma si va a tener gimnasio.`, 'a', '']));
    N.notas.filter(n => n.tipo === 'pendiente' && n.estado === 'abierto').forEach(n => x.push(['Quedaste en', n.texto, `Anotado el ${corta(n.fecha || n.created_at)}${n.revisar_en ? ` · revisar el ${corta(n.revisar_en)}` : ''}.`, 'n', `<button type="button" class="se-lk" onclick="anCerrar('${esc(n.id)}','${esc(_t.cid)}')">Ya lo hice</button>`]));
    // Tus tareas con el cliente (las que ya salen como «Quedaste en», no se repiten).
    const abiertas = N.notas.filter(n => n.estado === 'abierto' && n.texto).map(n => n.texto.trim());
    (N.tareas || []).filter(t => !abiertas.some(a => String(t.descripcion || '').includes(a))).sort((a, b) => String(a.fecha_limite || '9').localeCompare(String(b.fecha_limite || '9'))).forEach(t => { const v = t.fecha_limite && dia10(t.fecha_limite); x.push(['Tu tarea', t.descripcion, !v ? '' : v < hoy ? `Venció el ${corta(v)}.` : v === hoy ? 'Es para hoy.' : `Para el ${corta(v)}.`, v && v <= hoy ? 'r' : 'n', `<button type="button" class="se-lk" data-se-tarea onclick="seTarea('${esc(t.id)}')">Ya lo hice</button>`]); });
    N.notas.filter(n => n.tipo === 'fijo' && n.estado === 'abierto').forEach(n => x.push(['Siempre', n.texto, '', 'g', '']));
    return x;
  }
  const VER = 6;
  function pintarNovedades() {
    const caja = document.querySelector('[data-se-3]'); if (!caja || !_t.nov) return;
    const N = _t.nov, hoy = fmt.hoy(), n = esc(stNom(_t.c)), P = presente(N);
    const T = typeof AN_T !== 'undefined' ? AN_T : {};
    const H = [...N.notas.map(x => [x.created_at || x.fecha, 'Hablaron', x.texto, T[x.tipo] ? T[x.tipo][1] : '', dia10(x.fecha || x.created_at)]),
      ...(N.com || []).map(x => [x.created_at || x.fecha, 'Comentaste', x.texto, `En ${x.seccion}`, dia10(x.fecha || x.created_at)]),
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
  // La conclusión en grande y el resto debajo. Es la misma frase, con las mismas palabras.
  function titular(frase, ojo = '') {
    const m = /^([\s\S]+?)([:.])(?:\s+([\s\S]*))?$/.exec(String(frase)); if (!m) return `<b class="se-tit">${frase}</b>`;
    if (m[1].replace(/<[^>]+>/g, '').length > 74) return frase;
    return `${ojo ? `<b class="se-tit se-tit2">${ojo} </b>` : ''}<b class="se-tit">${m[1]}<i class="se-oc">${m[2]} </i></b>${m[3] ? `<span class="se-resto">${m[3]}</span>` : ''}`;
  }
  function cab(t, frase, der = '') { return `<div class="se-cab"><h4>${t}</h4>${der ? `<div class="se-cab-d">${der}</div>` : ''}</div><p class="se-frase">${frase}</p>`; }
  const MAS = { mover: ['Calendario grande: mover días', ['[data-st-entcal]']], pedidos: ['Videos y pedidos', ['#sa-pedi']], graficas: ['Gráficas de fuerza', ['[data-seg-progreso]', '#sa-fuerza']], semana: ['Semana en detalle', ['.sr-top', '[data-op-mejora]', '[data-seg-adherencia]']],
    sesiones: ['Entrenos uno por uno', ['[data-se-ses]']], lecturas: ['Tiempos y esfuerzo', ['[data-se-lec]']] };
  function armazon(sem, c) {
    const s = document.createElement('section');
    s.className = 'se'; s.dataset.se = String(c.id); s.dataset.stDe = 'entreno';
    s.innerHTML = `<div class="se-s" data-se-1>${cab('Cómo viene', 'Leyendo su ciclo…')}</div><div class="se-s" data-se-2>${cab('Cómo progresa', 'Leyendo sus series…')}</div><div class="se-s" data-se-3>${cab('Novedades y conversaciones', 'Leyendo sus notas…')}</div>
      <div class="se-s se-ver"><button type="button" class="btn btn-primary btn-sm" data-se-rutinas onclick="_ent.subtab='rutinas';verEntrenamientoCliente('${esc(c.id)}')">Ver / editar rutinas</button><span class="se-g">Ver también:</span>${Object.entries(MAS).map(([k, [t]]) => `<button type="button" class="btn btn-secondary btn-sm" data-se-mas="${k}" aria-expanded="false" onclick="seMas('${k}')">${t}</button>`).join('')}</div>
      <div class="se-s se-no" data-se-ses></div><div class="se-s se-no" data-se-lec></div>`;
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
    Object.assign(_t, { c, cid: c.id, ciclos: [], mes: null, M: null, A: null, ej: [], ejListo: false, nov: null, mas: null, dia: null, id: null, filtro: 'todos', datos: null, media: null });
    leerNovedades(c).then(N => { if (vale()) { _t.nov = N; pintarNovedades(); } }).catch(() => falla(3, 'Novedades y conversaciones'));
    const pd = asiDatos(c.id);
    try { _t.ciclos = await smCiclos(c); } catch (e) { return falla(1, 'Cómo viene'); }
    if (!vale()) return;
    pd.then(d => { if (!vale()) return null; _t.datos = d; pintarCiclo(); return armarEjercicios(d); }).then(es => { if (es && vale()) { _t.ej = es; _t.ejListo = true; pintarFuerza(); pintarCiclo(); } }).catch(() => falla(2, 'Cómo progresa'));
    // Si no hay ciclo corriendo, abre en el mes: el calendario nunca falta.
    const u = _t.ciclos.length - 1, fu = u >= 0 ? smFin(_t.ciclos[u]) : null;
    if (u < 0 || (fu && fu < fmt.hoy())) { _t.mes = await smMes(c); if (!vale()) return; }
    await verCiclo(_t.mes ? 'mes' : u).catch(() => falla(1, 'Cómo viene'));
  }
  async function verCiclo(i) {
    const cid = _t.cid, cs = _t.ciclos;
    _t.ciclo = i; _t.dia = null;
    const M = await smLeer(_t.c, i === 'mes' ? _t.mes : cs[i]); if (_t.cid !== cid || _t.ciclo !== i) return;
    _t.M = M; _t.A = null; pintarCiclo();
    // La comparación llega después: no se espera para mostrar el ciclo.
    if (i > 0) { const A = await smLeer(_t.c, cs[i - 1]).catch(() => null); if (_t.cid === cid && _t.ciclo === i) { _t.A = A; pintarCiclo(); } }
  }
  window.seCiclo = (i) => verCiclo(i);
  window.seDia = (f) => { _t.dia = _t.dia === f ? null : f; pintarCiclo(); };
  window.seFiltro = (k) => { _t.filtro = k; pintarFuerza(); };
  window.seEj = (id) => { _t.id = String(id); pintarFuerza(); if (innerWidth < 900) document.querySelector('[data-se-ejd]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  // Venían de Rutinas: cada entreno con sus minutos, su RPE y «Mover» o
  // «Quitar» si se equivocó al marcar; y cuánto tarda y descansa de verdad.
  function llenar(k) {
    const x = document.querySelector(k === 'sesiones' ? '[data-se-ses]' : '[data-se-lec]'); if (!x || !_t.c) return;
    if (k === 'sesiones') { x.innerHTML = `${cab('Entrenos uno por uno', 'Lo que marcó en su app, del más nuevo al más viejo.')}<div id="ent-sesiones"><p class="se-g">Leyendo lo que registró…</p></div>`; entPintarSesiones(_t.c); }
    else { x.innerHTML = `${cab('Tiempos y esfuerzo', 'Qué tan duro lo siente, cuánto dura su rutina y cuánto descansa de verdad.')}<div id="ent-lecturas" data-sin-tablas><p class="se-g">Calculando…</p></div>`; entPintarLecturas(_t.c); }
  }
  // Se movió o se quitó un entreno: la lista y el ciclo se ponen al día.
  window.seSesionCambiada = () => { if (!_t.c || !document.querySelector('[data-se-1]')) return; if (_t.mas === 'sesiones') llenar('sesiones'); verCiclo(_t.ciclo).catch(() => {}); };
  // Lo de arriba termina de llegar y empuja la página: se vuelve a bajar
  // hasta la lista, salvo que ya te hayas movido.
  function bajarA(q) {
    let suelta = false; const soltar = () => { suelta = true; };
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(e => addEventListener(e, soltar, { once: true, passive: true }));
    [300, 900, 1800, 3200, 4500].forEach(ms => setTimeout(() => { const x = document.querySelector(q); if (x && !suelta && !x.classList.contains('se-no')) x.scrollIntoView({ block: 'start' }); }, ms));
  }
  // Desde otra sección (Toques): abre Seguimiento › Entrenamiento con la lista.
  window.seVerEntrenos = (id) => {
    if (typeof _stTab !== 'undefined') _stTab = 'entreno';
    try { localStorage.setItem('crm:segTab2', 'entreno'); } catch (e) { /* sin almacenamiento */ }
    _t.pedir = String(id); segIr(id);
  };
  window.seMas = (k) => {
    _t.mas = _t.mas === k ? null : k;
    const col = document.querySelector('[data-st-col]'); if (!col) return;
    acomodar(col);
    if (_t.mas) {
      const el = MAS[k][1].map(q => col.querySelector(q)).find(e => e && !e.classList.contains('se-no'));
      MAS[k][1].forEach(q => { const d = col.querySelector(q); if (d && d.tagName === 'DETAILS') d.open = true; });
      if (k === 'sesiones' || k === 'lecturas') llenar(k);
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
    if (sel && cb) {
      const t = document.createElement('div'); t.className = 'se-top';
      t.innerHTML = '<h2 class="text-2xl font-bold text-slate-900 se-top-h">Seguimiento</h2>';
      sel.before(t); t.append(sel, cb);
      // En el computador todo cabe en dos renglones: quién es y qué ajustarle, y
      // debajo las pestañas con los enlaces.
      const der = col.querySelector('.st-tabs-r');
      if (der && !(typeof enMovil === 'function' && enMovil())) {
        const s2 = cb.querySelector('.seg-cab-s'), nt = sel.querySelector('.st-sel-t'), bts = cb.querySelector('.seg-cab-btns'), sig = der.querySelector('.st-sig');
        if (s2 && nt) nt.append(s2);
        const mesa = der.querySelector('[data-seg-controles]');
        bts.querySelectorAll('.btn:not([data-seg-ir="entreno"]):not([data-seg-ir="comida"])').forEach(b => { b.className = 'st-tl'; der.insertBefore(b, mesa); });
        if (sig) bts.append(sig);
      }
    }
    // En el teléfono, «‹ Clientes» va al lado del título y la tarjeta sube.
    const v = cb && typeof enMovil === 'function' && enMovil() && cb.querySelector('.seg-volver'), tit = document.querySelector('#view > .flex:first-child');
    if (v && tit) { tit.querySelectorAll('.seg-volver').forEach(x => x.remove()); tit.append(v); }
    let s = sem.querySelector(':scope > [data-se]');
    if (s && s.dataset.se !== String(c.id)) { s.remove(); s = null; }
    if (_stTab === 'entreno' && !s) { armazon(sem, c); cargar(c); }
    acomodar(col);
    if (_t.pedir === String(c.id) && _stTab === 'entreno') { _t.pedir = null; if (_t.mas !== 'sesiones') setTimeout(() => window.seMas('sesiones'), 0); bajarA('[data-se-ses]'); }
  };
  // Lo que anotas desde aquí aparece enseguida.
  if (typeof window.anPintarSeguimiento === 'function') {
    const an = window.anPintarSeguimiento;
    window.anPintarSeguimiento = async function (c) { const r = await an.apply(this, arguments); if (c && _t.cid === c.id && document.querySelector('[data-se-3]') && _t.nov) { _t.nov.notas = (await anLeer(c.id)) || []; pintarNovedades(); } return r; };
  }

  // Un comentario nuevo de las tablas, igual.
  window.seComentarios = async (id) => { if (_t.cid === String(id) && _t.nov && document.querySelector('[data-se-3]')) { _t.nov.com = await cmLeer(id).catch(() => []); pintarNovedades(); } };

  // Los estilos .se-* están en hoja.css (los comparten todas las secciones).
  window._seT = _t;
  // Lo que comparten los tableros de Alimentación, Composición y Aprendizaje (seguimiento-tres.js).
  const fuerza = async (c) => {
    const d = await asiDatos(c.id), ej = new Map((d.series || []).filter(l => l.ejercicios).map(l => [l.ejercicio_id, { id: l.ejercicio_id, ...l.ejercicios }]));
    const an = asiAnalizar(d, { ejercicios: [...ej.values()] }), xs = [...an.porEj.values()].filter(a => a.puntos.length >= 3 && entre(a.puntos[a.puntos.length - 1].fecha, fmt.hoy()) <= 45);
    const de = (a) => { const v = a.puntos.slice(-6); return v[0].valor ? v[v.length - 1].valor / v[0].valor - 1 : 0; };
    return { con: xs.length, suben: xs.filter(a => de(a) > 0.02).length, bajan: xs.filter(a => de(a) < -0.03).length };
  };
  window._seH = { esc, num, lista, dia10, entre, corta, cab, titular, colorDe, barra, motivo, fuerza };
})();
