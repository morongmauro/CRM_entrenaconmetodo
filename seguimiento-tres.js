// =====================================================
// SEGUIMIENTO › ALIMENTACIÓN, COMPOSICIÓN Y APRENDIZAJE · SUS TABLEROS
// =====================================================
// La misma estructura de Entrenamiento (seguimiento-entreno.js), en 3 partes:
//   1. Cómo viene      el calendario y el número grande, con su lectura.
//   2. Cómo come / cambia / aprende   una lista con el estado de cada cosa y,
//                      al lado, el detalle y qué hacer.
//   3. Novedades y conversaciones     lo abierto y lo hablado de ese tema.
// Todo sale de reglas sobre sus datos, sin IA. Lo que antes llenaba cada
// pestaña sigue intacto detrás de «Ver también».
//
// Datos: comida (getMealtrackerDataMerged: días, detalle y metas por fecha),
// ciclos (smCiclos), mediciones, metas y fotos; el Centro de Recursos y las
// cápsulas pedidas (capsulas-toques.js). Solo lee, salvo los botones de
// siempre (pedir medición, dejar una cápsula, anotar).
// Carga DESPUÉS de seguimiento-entreno.js y tableros.js.
// =====================================================
(function () {
  if (typeof stEtiquetar !== 'function' || !window._seH) return;
  const { esc, num, lista, dia10, entre, corta, cab, titular, colorDe, barra, motivo } = window._seH;
  const mil = (x) => Math.round(Number(x) || 0).toLocaleString('es-CO');
  const sum = (xs) => xs.reduce((a, x) => a + x, 0), prom = (xs) => (xs.length ? sum(xs) / xs.length : null);
  const pl = (n, s, p) => `${n} ${n === 1 ? s : p}`;
  const may = (t) => String(t || '').replace(/^./, m => m.toUpperCase());
  const sg = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${num(Math.abs(x), d)}`;
  const hace = (f) => { const d = entre(f, fmt.hoy()); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; };
  const corte = (t, n = 160) => { t = String(t || '').trim(); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t; };
  const puntosHTML = (ps) => `<ul class="se-pts" data-s3-puntos>${ps.map(([k, t]) => `<li class="se-p-${/Ojo|Toca/.test(k) ? 'ojo' : /Idea|Prepara|Meta/.test(k) ? 'idea' : 'dato'}"><b>${k}</b><span>${t}</span></li>`).join('')}</ul>`;
  const chispa = (v, w = 60) => {
    v = v.filter(x => x != null); if (v.length < 2) return '<span class="se-sp"></span>';
    const mn = Math.min(...v), mx = Math.max(...v), y = (x) => (mx === mn ? 12 : 20 - ((x - mn) / (mx - mn)) * 16), x = (i) => 3 + i * ((w - 6) / (v.length - 1));
    return `<svg class="se-sp" viewBox="0 0 ${w} 24" aria-hidden="true"><polyline points="${v.map((p, i) => `${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(' ')}" fill="none" stroke="#5F6670" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${x(v.length - 1).toFixed(1)}" cy="${y(v[v.length - 1]).toFixed(1)}" r="3" fill="#1F1F1F"/></svg>`;
  };
  const leer = async (q) => { try { const { data, error } = await q; return error ? [] : data || []; } catch (e) { return []; } };
  const T = { comida: {}, composicion: {}, aprendizaje: {} };
  const raiz = (k) => document.querySelector(`[data-s3="${k}"]`);
  const parte = (k, n) => { const r = raiz(k); return r && r.querySelector(`[data-s3-${n}]`); };

  // ── La lista con filtros y el detalle (parte 2 de las tres) ─────────────
  // items: { id, nombre, sub, serie, est, color } · ESTADOS: { k: [texto, tono] }
  function listaHTML(k, titulo, frase, items, ESTADOS, detalle) {
    const t = T[k];
    const cuenta = Object.keys(ESTADOS).map(e => [e, items.filter(x => x.est === e).length]).filter(([, n]) => n);
    if (!t.filtro || (t.filtro !== 'todos' && !cuenta.some(([e]) => e === t.filtro))) t.filtro = 'todos';
    const ver = t.filtro === 'todos' ? items : items.filter(x => x.est === t.filtro);
    if (!ver.some(x => x.id === t.id)) t.id = ver[0] && ver[0].id;
    const f = (e, n, c) => `<button type="button" class="${t.filtro === e ? 'on' : ''}" data-s3-filtro="${e}" onclick="s3Filtro('${k}','${e}')">${n} <i>${c}</i></button>`;
    const tag = (e) => `<span class="se-tag se-t-${ESTADOS[e][1]}">${ESTADOS[e][0]}</span>`;
    const x = ver.find(y => y.id === t.id);
    return `${cab(titulo, frase)}
      <div class="se-fil">${f('todos', 'Todo', items.length)}${cuenta.map(([e, n]) => f(e, ESTADOS[e][0], n)).join('')}</div>
      <div class="se-g2"><div class="se-lista">${ver.map(i => `<div class="se-ej${i.id === t.id ? ' on' : ''}"><i class="s3-col" style="background:${i.color || '#C9C5BC'}"></i><button type="button" class="se-ej-b" data-s3-item="${esc(i.id)}" onclick="s3Item('${k}','${esc(i.id)}')"><span class="se-ej-n"><b>${esc(i.nombre)}</b>${i.sub.map(s => `<small>${s}</small>`).join('')}</span>${i.serie ? chispa(i.serie) : ''}${tag(i.est)}</button></div>`).join('')}</div>
      <div class="se-ejd" data-s3-det>${x ? `<div class="se-ejd-h"><b>${esc(x.nombre)}</b>${tag(x.est)}</div>${detalle(x)}` : ''}</div></div>`;
  }
  const dato = (k, t) => (t ? `<div class="se-dato"><b>${k}</b><span>${t}</span></div>` : '');
  // La tabla del detalle: columnas (semanas o fechas) y, debajo, el cambio.
  function tablaHTML(cols, filas) {
    return `<div class="s3-tw"><table class="s3-t"><thead><tr><th></th>${cols.map((c, i) => `<th${i === cols.length - 1 ? ' class="u"' : ''}>${c}</th>`).join('')}</tr></thead><tbody>${filas.map(([n, xs, b]) => `<tr><td>${n}</td>${xs.map((x, i) => `<td${i === xs.length - 1 ? ' class="u"' : ''}>${x == null ? '<span class="se-g">—</span>' : Array.isArray(x) ? `<b>${x[0]}</b>${x[1] || ''}` : b ? `<b>${x}</b>` : x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  const cambio = (d, u, bueno, dec = 0) => (Math.abs(d) < (dec ? 0.05 : 0.5) ? '<span class="s3-d se-g">=</span>' : `<span class="s3-d ${bueno == null ? 'se-g' : bueno ? 'se-v' : 's3-n'}">${d > 0 ? '▲ +' : '▼ −'}${num(Math.abs(d), dec)}${u}</span>`);

  // ── 3. Novedades de ese tema ────────────────────────────────────────────
  const RE = {
    comida: /com(e|er|ida|ió|iendo)\b|aliment|desayun|almuerz|\bcen(a|ó|ar)|merienda|snack|prote[ií]n|calor[ií]a|kcal|macro|carbo|grasa|fibra|az[uú]car|dulce|postre|gaseosa|licor|cerveza|alcohol|receta|men[uú]|antojo|hambre|ansiedad|restaurante|meta nutric|registr\w* (la |su )?comida|huevo|pescado|pollo|carne|arroz|pasta|l[aá]cteo|leche|vegetarian|vegan|ayuno|suplement|creatina|agua\b/i,
    composicion: /\bpes(o|a|ar|arse|ó)\b|b[aá]scula|medid|medici[oó]n|cintura|cadera|\bfotos?\b|% de grasa|grasa corporal|\bkg\b|kilos|baj(ar|ó|ado) de peso|sub(ir|ió) de peso|\bropa\b|talla|m[uú]sculo|masa|inflamad|hinchad|retenci[oó]n/i,
    aprendizaje: /c[aá]psula|lectura|\ble(yó|er|ído)\b|gu[ií]a|podcast|centro de recursos|aprend|\bduda\b|no (me|le) qued[oó] claro|video explic/i,
  };
  const NOM = { comida: 'de comida', composicion: 'de su cuerpo', aprendizaje: 'de sus lecturas' };
  async function novedades(k, c, { presente = [], historia = [], frase = '', boton = '' } = {}) {
    const hoy = fmt.hoy(), notas = ((await anLeer(c.id).catch(() => [])) || []);
    const tipos = typeof AN_T !== 'undefined' ? AN_T : {};
    const suyas = notas.filter(n => RE[k].test(n.texto || ''));
    // Lo que comentaste en el tablero de esta sección.
    const com = (typeof cmLeer === 'function' ? await cmLeer(c.id).catch(() => []) : []).filter(n => n.tipo === `c:${k}`).map(n => [n.created_at || n.fecha, 'Comentaste', n.texto, 'En su tablero', dia10(n.fecha || n.created_at)]);
    const caja = parte(k, 3); if (!caja || T[k].cid !== c.id) return;
    const P = [...presente];
    suyas.filter(n => n.tipo === 'salud' && n.estado === 'abierto').forEach(n => P.push(['Salud', n.texto, `Desde el ${corta(n.fecha || n.created_at)}.`, 'r', '']));
    suyas.filter(n => n.tipo === 'pendiente' && n.estado === 'abierto').forEach(n => P.push(['Quedaste en', n.texto, `Anotado el ${corta(n.fecha || n.created_at)}${n.revisar_en ? ` · revisar el ${corta(n.revisar_en)}` : ''}.`, 'n', `<button type="button" class="se-lk" onclick="anCerrar('${esc(n.id)}','${esc(c.id)}')">Ya lo hice</button>`]));
    if (k === 'comida') notas.filter(n => n.tipo === 'viaje' && n.hasta && dia10(n.hasta) >= hoy).forEach(n => P.push(['Viaje', n.texto, `${corta(n.desde)} al ${corta(n.hasta)}. Déjale cómo elegir en restaurante.`, 'a', '']));
    suyas.filter(n => n.tipo === 'fijo' && n.estado === 'abierto').forEach(n => P.push(['Siempre', n.texto, '', 'g', '']));
    const H = [...suyas.map(n => [n.created_at || n.fecha, 'Hablaron', n.texto, tipos[n.tipo] ? tipos[n.tipo][1] : '', dia10(n.fecha || n.created_at)]), ...com, ...historia]
      .filter(x => x[2]).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    const ab = P.filter(x => x[0] !== 'Siempre').length, ult = suyas[0] && dia10(suyas[0].fecha || suyas[0].created_at), n = esc(stNom(c));
    const t = frase || `${ab ? `Tienes <b>${pl(ab, 'tema abierto', 'temas abiertos')}</b> con ${n}.` : `Nada pendiente con ${n}.`} ${ult ? `Lo último que anotaste ${NOM[k]} fue ${hace(ult)}.` : `Todavía no has anotado nada ${NOM[k]}.`}`;
    const VER = 5;
    caja.innerHTML = `${cab('Novedades y conversaciones', t, `${boton}<button type="button" class="btn btn-secondary btn-sm" data-s3-anotar onclick="anAbrir('${esc(c.id)}')">+ Anotar</button>`)}
      <div class="se-g3"><div><h5>Ten presente</h5>${P.length ? P.map(([a, b, s, col, bt]) => `<div class="se-nov" data-s3-nov><span class="se-tag se-t-${col}">${a}</span><div><p>${esc(b)}</p>${s ? `<small>${esc(s)}</small>` : ''} ${bt}</div></div>`).join('') : '<p class="se-g">Nada abierto.</p>'}</div>
      <div><h5>Lo que se ha dicho</h5>${H.length ? H.map(([, q, tx, e, f], i) => `<div class="se-his"${i >= VER ? ' hidden' : ''} data-s3-his><time>${corta(f)}</time><div><b>${q}</b>${e ? ` <span class="se-g">${esc(e)}</span>` : ''}<p>${esc(tx)}</p></div></div>`).join('') : `<p class="se-g">Cuando anotes algo ${NOM[k]}, sale aquí.</p>`}
        ${H.length > VER ? `<button type="button" class="se-lk" onclick="this.parentNode.querySelectorAll('[data-s3-his]').forEach(e=>e.hidden=false);this.remove()">${H.length - VER === 1 ? 'Ver el anterior' : `Ver los ${H.length - VER} anteriores`} ›</button>` : ''}</div></div>`;
  }

  // ═══════════════════════════════════════════════════════════════════════
  // ALIMENTACIÓN
  // ═══════════════════════════════════════════════════════════════════════
  const MAC = { p: ['Proteína', '#EE8434', 'g'], kcal: ['Calorías', '#46965A', 'kcal'], c: ['Carbos', '#E0A21A', 'g'], g: ['Grasa', '#3C7BD6', 'g'], fib: ['Fibra', '#8AA35B', 'g'], az: ['Azúcar añadida', '#D07A8C', 'g'] };
  const REF = { fib: 25, az: 25 };   // referencias al día: fibra, al menos; azúcar añadida, menos de
  const COMIDAS = [['desayuno', 'Desayuno'], ['almuerzo', 'Almuerzo'], ['cena', 'Cena'], ['snack', 'Snacks']];
  const cual = (m) => { m = normalizeName(m || ''); return /desayun/.test(m) ? 'desayuno' : /almuerz/.test(m) ? 'almuerzo' : /cena|comida$/.test(m) ? 'cena' : 'snack'; };
  function leerComida(c, d, ini, fin) {
    const hoy = fmt.hoy(), fuera = typeof ausDeCliente === 'function' ? ausDeCliente(c.id) : [], dias = [];
    for (let f = ini; f <= fin; f = evtSumarDias(f, 1)) {
      const v = (d.history || {})[f], det = (d.historyDetail || {})[f], g = goalsMTEnFecha(d, f), reg = !!(v && Number(v.kcal) > 0);
      const aus = fuera.find(a => dia10(a.desde) <= f && dia10(a.hasta) >= f) || null;
      const x = { f, cod: evtCodigoDe(f), reg, v: reg ? { kcal: Number(v.kcal), p: Number(v.p) || 0, c: Number(v.c) || 0, g: Number(v.g) || 0, fib: null, az: null } : null, meta: g, aus, det: Array.isArray(det) ? det : [] };
      if (reg && x.det.length) { x.v.fib = 0; x.v.az = 0; x.det.forEach(e => (e.items || []).forEach(it => { const m = nutMicrosItem(it); x.v.fib += m.fiber; x.v.az += m.sugar; })); }
      const r = reg && g.kcal ? x.v.kcal / g.kcal : null;
      x.e = reg ? (r == null ? 'reg' : r > 1.1 ? 'encima' : r < 0.9 ? 'debajo' : 'meta') : aus ? 'aus' : f > hoy ? 'futuro' : f === hoy ? 'hoy' : 'sin';
      dias.push(x);
    }
    const base = dias.filter(x => x.reg || x.e === 'sin'), reg = dias.filter(x => x.reg), enteros = reg.filter(x => x.f < hoy);
    return { ini, fin, hoy, dias, base, reg, ent: enteros.length ? enteros : reg, pct: base.length ? reg.length / base.length : null, enMeta: reg.filter(x => x.e === 'meta').length };
  }
  const media = (xs, k) => prom(xs.map(x => x.v[k]).filter(v => v != null));
  const metaDe = (xs, k) => prom(xs.map(x => x.meta[k]).filter(Boolean));
  // El estado de cada macro en el rango: contra su meta (±10 %) o su referencia.
  function macroDe(C, k) {
    const v = media(C.ent, k), m = REF[k] || metaDe(C.ent, k);
    if (v == null) return { k, v: null, m, est: 'nada' };
    if (!m) return { k, v, m: null, est: 'nada' };
    const r = v / m, est = k === 'fib' ? (r < 0.9 ? 'falta' : 'bien') : k === 'az' ? (r > 1 ? 'pasa' : 'bien') : r < 0.9 ? 'falta' : r > 1.1 && k !== 'p' ? 'pasa' : 'bien';
    const con = C.ent.filter(x => x.v[k] != null), si = con.filter(x => { const t = REF[k] || x.meta[k]; if (!t) return false; const q = x.v[k] / t; return k === 'fib' || k === 'p' ? q >= 0.9 : k === 'az' ? q <= 1 : q >= 0.9 && q <= 1.1; }).length;
    return { k, v, m, r, est, con: con.length, si };
  }
  const COD = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const semanasDe = (C) => { const o = []; for (let l = esLunes(C.ini); l <= C.fin; l = evtSumarDias(l, 7)) o.push([0, 1, 2, 3, 4, 5, 6].map(i => evtSumarDias(l, i))); return o; };
  function calComida(C) {
    const por = Object.fromEntries(C.dias.map(d => [d.f, d])), t = T.comida;
    const txt = (d) => { const p = [`<b>${corta(d.f)}</b>`]; if (d.reg) { p.push(`${mil(d.v.kcal)} kcal${d.meta.kcal ? ` de ${mil(d.meta.kcal)}` : ''}`, `proteína ${Math.round(d.v.p)}${d.meta.p ? ` de ${mil(d.meta.p)}` : ''} g`, `carbos ${Math.round(d.v.c)} g`, `grasa ${Math.round(d.v.g)} g`); const q = d.det.flatMap(e => (e.items || []).map(i => i.name)).filter(Boolean); if (q.length) p.push(esc(corte([...new Set(q)].join(', '), 150))); } else p.push(d.aus ? esc(motivo(d.aus).toLowerCase()) : d.e === 'futuro' ? 'por venir' : 'sin registro'); return p.join(' · '); };
    const cel = (f) => {
      const d = por[f]; if (!d) return '<i class="se-c se-fuera"></i>';
      const ll = d.reg && d.meta.p && d.v.p >= d.meta.p * 0.9;
      return `<button type="button" class="se-c s3-${d.e}${f === C.hoy ? ' se-hoy' : ''}${t.dia === f ? ' on' : ''}" data-s3-dia="${f}" onclick="s3Dia('comida','${f}')" aria-label="${esc(txt(d).replace(/<[^>]+>/g, ''))}"><span class="se-n">${Number(f.slice(8))}<b>${d.e === 'encima' ? '↑' : d.e === 'debajo' ? '↓' : ''}</b></span>${d.reg ? `<span class="se-rt">${mil(d.v.kcal)}</span><span class="s3-p${ll ? ' ll' : ''}">P ${Math.round(d.v.p)}</span>` : d.e === 'aus' ? `<span class="se-rt">${esc(motivo(d.aus))}</span>` : d.e === 'sin' ? '<span class="s3-p">sin registro</span>' : d.e === 'hoy' ? '<span class="s3-p">hoy</span>' : ''}</button>`;
    };
    const d = t.dia && por[t.dia], ley = [['meta', 'en su meta'], ['encima', 'por encima'], ['debajo', 'por debajo'], ['reg', 'registró'], ['sin', 'sin registro'], ['aus', 'vacaciones o viaje']].filter(([e]) => C.dias.some(x => x.e === e));
    return `<div class="se-cal" data-lg-no><div class="se-sem se-dias"><span></span>${COD.map(x => `<i>${x}</i>`).join('')}<b></b></div>${semanasDe(C).map((ds, i) => { const con = ds.map(f => por[f]).filter(x => x && (x.reg || x.e === 'sin')); return `<div class="se-sem${ds.includes(C.hoy) ? ' se-actual' : ''}"><span>S${i + 1}</span>${ds.map(cel).join('')}<b>${con.length ? `${con.filter(x => x.reg).length}/${con.length}` : ''}</b></div>`; }).join('')}
      <div class="se-det" data-s3-det-dia>${d ? `<span>${txt(d)}</span>` : ley.map(([e, x]) => `<span class="se-ley"><i class="se-c s3-${e}"></i> ${x}</span>`).join('') + (C.reg.some(x => x.meta.p) ? '<span class="s3-solo-pc"><b>P en negrita</b>: llegó a su proteína</span>' : '')}</div></div>`;
  }
  const comidasDe = (C, k) => { const con = C.ent.filter(x => x.det.length); return con.length ? COMIDAS.map(([q, n]) => [n, sum(con.flatMap(x => x.det.filter(e => cual(e.meal) === q).map(e => (k === 'fib' || k === 'az' ? sum((e.items || []).map(it => nutMicrosItem(it)[k === 'fib' ? 'fiber' : 'sugar'])) : Number(e[k]) || 0)))) / con.length, q]) : []; };
  function fuentes(C, k) {
    const m = new Map();
    C.ent.forEach(x => x.det.forEach(e => (e.items || []).forEach(it => {
      const n = normalizeName(it.name || ''); if (!n) return;
      const v = k === 'fib' ? nutMicrosItem(it).fiber : k === 'az' ? nutMicrosItem(it).sugar : Number(it[k]) || 0;
      const o = m.get(n) || { n: may(String(it.name).trim()), v: 0, x: 0 }; o.v += v; o.x++; m.set(n, o);
    })));
    return [...m.values()].filter(o => o.v > 0).sort((a, b) => b.v - a.v);
  }
  function queHacer(C, x) {
    const F = fuentes(C, x.k), top = F[0], por = comidasDe(C, x.k).filter(y => y[2] !== 'snack'), peor = [...por].sort((a, b) => a[1] - b[1])[0];
    const vez = (o) => `${esc(o.n.toLowerCase())} (${mil(o.v / o.x)} ${MAC[x.k][2]} por vez, ${o.x === 1 ? '1 vez' : `${o.x} veces`})`;
    if (x.v == null) return 'Todavía no hay detalle de alimentos para saberlo.';
    if (!x.m) return 'No tiene meta en su app. Fíjasela para poder comparar.';
    if (x.est === 'bien') return x.k === 'az' ? 'Va bien: por debajo de la referencia. No toques nada.' : 'Va bien: no toques nada aquí.';
    if (x.k === 'p') { const f = x.m - x.v, [q, g] = f <= 14 ? ['2 huevos', 12] : f <= 20 ? ['un yogur griego', 17] : f <= 35 ? ['100 g de pollo o carne', 30] : ['100 g de pollo y un yogur griego', 47]; return `Súmale <b>${q}</b> al día (+${g} g)${peor ? `, en ${/cena/i.test(peor[0]) ? 'la cena' : `el ${peor[0].toLowerCase()}`}, donde menos le entra (${Math.round(peor[1])} g)` : ''}. Con eso pasa de ${Math.round(x.v)} a ${Math.round(x.v + g)} g.`; }
    if (x.k === 'fib') return 'Pídele una fruta y una porción de verduras más al día (+8 g de fibra).';
    if (x.k === 'az') return top ? `Lo que más le suma: ${vez(top)}. Cámbialo por una opción sin azúcar o déjalo para una vez por semana.` : 'Pregúntale por bebidas y postres.';
    const dif = Math.abs(x.v - x.m), u = MAC[x.k][2];
    if (x.est === 'pasa') return `Le sobran <b>${mil(dif)} ${u}</b> al día.${top ? ` Lo que más le suma: ${vez(top)}. Baja esa porción antes de quitarla.` : ''}`;
    return `Le faltan <b>${mil(dif)} ${u}</b> al día.${peor ? ` Súmalas en ${/cena/i.test(peor[0]) ? 'la cena' : `el ${peor[0].toLowerCase()}`}, que es donde menos come.` : ''} Confirma primero que esté anotando todo.`;
  }
  function lecturaComida(C, A, c) {
    const n = esc(stNom(c)), p = [], hoy = C.dias.find(d => d.f === C.hoy), ay = C.dias.find(d => d.f === evtSumarDias(C.hoy, -1));
    const cerrado = C.fin < C.hoy, uno = (d) => `${mil(d.v.kcal)} kcal y ${Math.round(d.v.p)} g de proteína`;
    if (!cerrado && hoy) p.push(['Hoy', hoy.reg ? `lleva ${uno(hoy)}.` : hoy.aus ? `está fuera (${esc(motivo(hoy.aus).toLowerCase())}) hasta el ${corta(hoy.aus.hasta)}.` : `todavía no ha registrado.${ay && ay.reg ? ` Ayer: ${uno(ay)}.` : ay && !ay.aus ? ' Ayer tampoco.' : ''}`]);
    const sem = C.dias.filter(d => d.f >= esLunes(C.hoy) && (d.reg || d.e === 'sin')), sr = sem.filter(d => d.reg);
    if (!cerrado && sem.length) p.push(['Esta semana', `registró <b>${sr.length} de ${sem.length}</b> ${sem.length === 1 ? 'día' : 'días'}${sr.length ? `; proteína promedio ${Math.round(media(sr, 'p'))} g` : ''}.`]);
    let racha = 0; for (const d of [...C.dias].reverse()) { if (d.f >= C.hoy) continue; if (d.e === 'sin') racha++; else if (d.e !== 'aus') break; }
    if (!cerrado && racha >= 3 && !(hoy && hoy.reg)) p.push(['Ojo', `lleva <b>${racha} días sin registrar</b>. Escríbele hoy: pídele solo el desayuno de mañana.`]);
    const f = C.base.filter(d => 'SD'.includes(d.cod)), l = C.base.filter(d => !'SD'.includes(d.cod)), fr = f.filter(d => d.reg), lr = l.filter(d => d.reg);
    let finde = false;
    if (f.length >= 3 && l.length >= 5 && fr.length / f.length <= lr.length / l.length - 0.25) { finde = true; p.push(['Ojo', `fines de semana: registró <b>${fr.length} de ${f.length}</b> días.${fr.length && media(fr, 'kcal') > (metaDe(fr, 'kcal') || 1e9) * 1.1 ? ` Y cuando anota, se pasa (${mil(media(fr, 'kcal'))} kcal).` : ''}`]); }
    else if (fr.length >= 2 && metaDe(fr, 'kcal') && media(fr, 'kcal') > metaDe(fr, 'kcal') * 1.15 && media(lr, 'kcal') < metaDe(lr, 'kcal') * 1.1) { finde = true; p.push(['Ojo', `los fines de semana come <b>${mil(media(fr, 'kcal'))} kcal</b>; entre semana, ${mil(media(lr, 'kcal'))}.`]); }
    const av = T.comida.av;
    if (av && av.nivel === 'revisar' && !cerrado) p.push(['Prepara', `${av.razones[0].replace(/strong>/g, 'b>').replace(/ El umbral para este cliente.*$/, '')} <b>Conviene recalcular su meta.</b>`]);
    [...new Map(C.dias.filter(d => d.aus).map(d => [`${d.aus.desde}|${d.aus.hasta}`, d.aus])).values()].forEach(a => p.push(['Fuera', `${esc(motivo(a).toLowerCase())}, ${corta(a.desde)} al ${corta(a.hasta)}. Los días sin registro no le cuentan.`]));
    const rec = new Map(); C.reg.forEach(d => d.det.forEach(e => { const m = /^receta\s*:\s*(.+)$/i.exec(String(e.rawInput || '').trim()); if (m) rec.set(m[1].trim(), (rec.get(m[1].trim()) || 0) + 1); }));
    const vec = new Map(); C.ent.forEach(d => new Set(d.det.flatMap(e => (e.items || []).map(i => normalizeName(i.name || '')))).forEach(k => k && vec.set(k, (vec.get(k) || 0) + 1)));
    const rep = [...vec].filter(([, v]) => v >= 4 && v / Math.max(1, C.ent.length) >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
    if (rec.size || rep.length) p.push(['Además', `${rec.size ? `cocinó ${pl(rec.size, 'receta', 'recetas')} de la app (${esc(lista([...rec.keys()].slice(0, 2)))})` : ''}${rec.size && rep.length ? ' y ' : ''}${rep.length ? `repite ${esc(lista(rep))} casi a diario` : ''}.`]);
    const mal = ['p', 'kcal', 'c', 'g'].map(k => macroDe(C, k)).filter(x => x.est === 'falta' || x.est === 'pasa'), pr = mal.find(x => x.k === 'p'), kc = mal.find(x => x.k === 'kcal');
    let fr1;
    if (!C.reg.length) fr1 = `${n} no ha registrado comida en este ciclo. Pídele una sola comida al día para empezar.`;
    else {
      const reg = C.pct >= 0.85 ? 'registra casi todos los días' : C.pct >= 0.6 ? 'registra la mayoría de los días' : 'registra poco';
      const q = [kc ? `come ${kc.est === 'pasa' ? 'de más' : 'de menos'} (${mil(kc.v)} de ${mil(kc.m)} kcal)` : macroDe(C, 'kcal').m ? 'está en sus calorías' : '', pr ? `le falta <b>proteína</b> (${Math.round(pr.v)} de ${mil(pr.m)} g)` : ''].filter(Boolean);
      fr1 = `${n} ${reg}${q.length ? `: ${q.join(kc || !pr ? ' y ' : ', pero ')}` : ''}${finde ? '. Lo que más falla son los <b>fines de semana</b>' : ''}.${C.pct < 0.6 ? ' Primero que registre más; después ajustas la meta.' : !mal.length && !finde && C.pct >= 0.85 ? ' Díselo.' : ''}`;
    }
    return { frase: fr1, puntos: p };
  }
  function pintarComida1() {
    const t = T.comida, caja = parte('comida', 1); if (!caja) return;
    if (!t.d) { caja.innerHTML = cab('Cómo viene', 'No pude leer su registro de comidas, o no está vinculado con su app. Revisa el vínculo en su ficha.'); return; }
    const { C, A, ciclos } = t, i = t.ciclo, u = ciclos.length - 1, L = lecturaComida(C, A, t.c);
    const tog = u > 0 ? `<span class="se-tog"><button type="button" class="${i === u ? 'on' : ''}" data-s3-ciclo="actual" onclick="s3Ciclo(${u})">Ciclo actual</button><button type="button" class="${i === u - 1 ? 'on' : ''}" data-s3-ciclo="anterior" onclick="s3Ciclo(${u - 1})">Anterior</button></span>` : '';
    const dif = A && A.pct != null && C.pct != null ? Math.round(C.pct * 100) - Math.round(A.pct * 100) : null;
    const mc = ['kcal', 'p', 'c', 'g'].map(k => macroDe(C, k)).filter(x => x.v != null);
    caja.innerHTML = `${cab('Cómo viene', titular(L.frase), `<span class="se-g">${ciclos.length ? `${esc(smNombre(ciclos[i]))} · ` : 'Últimas 5 semanas · '}${corta(C.ini)} al ${corta(C.fin)}</span>${tog}`)}
      <div class="se-g1">${calComida(C)}<div class="se-der"><div class="se-cum" data-s3-cum><div><div class="se-big${C.pct == null ? '' : ' se-aro'}" style="color:${colorDe(C.pct)};--p:${Math.round((C.pct || 0) * 100)}"><span>${C.pct == null ? '—' : `${Math.round(C.pct * 100)} %`}</span></div>
        <div class="se-big-t"><b>${C.reg.length} de ${C.base.length} días</b> registrados</div>${C.reg.some(x => x.meta.kcal) ? `<div class="se-big-c"><b>${C.enMeta}</b> en su meta de calorías</div>` : ''}
        ${dif != null ? `<div class="se-big-c"><span class="se-cmp ${dif > 0 ? 'se-v' : dif < 0 ? 'se-r' : ''}">${dif > 0 ? `▲ +${dif}` : dif < 0 ? `▼ −${-dif}` : '='}</span> puntos contra ${esc(A.nombre)}</div>` : ''}</div>
        <div class="se-ruts s3-mac">${mc.map(x => `<div class="se-rut"><span>${MAC[x.k][0]}</span>${barra(x.m ? x.r : 0, x.est === 'bien' ? '#46965A' : x.est === 'nada' ? '#C9C5BC' : x.k === 'p' ? '#B4442F' : '#C77A1E')}<b>${mil(x.v)}${x.m ? ` / ${mil(x.m)}` : ''}${x.k === 'kcal' ? '' : ' g'}</b></div>`).join('')}</div></div>${puntosHTML(L.puntos)}</div></div>`;
  }
  const EC = { falta: ['Le falta', 'r'], pasa: ['Se pasa', 'n'], bien: ['En su meta', 'v'], nada: ['Sin dato', 'g'] };
  function pintarComida2() {
    const t = T.comida, caja = parte('comida', 2); if (!caja) return;
    if (!t.d || !t.C.reg.length) { caja.innerHTML = cab('Cómo come', 'Cuando registre, aquí ves cada macro: qué le falta, en qué comida y de dónde sale.'); return; }
    const C = t.C, hoy = C.hoy, sems = semanasDe(C).map(ds => ds.map(f => C.dias.find(d => d.f === f)).filter(Boolean)).filter(ds => ds.some(d => d.f <= hoy));
    const de = (ds) => ds.filter(d => d.reg && (d.f < hoy || C.ent === C.reg)), X = Object.keys(MAC).map(k => macroDe(C, k));
    const items = X.map(x => ({ id: x.k, x, nombre: MAC[x.k][0], color: MAC[x.k][1], est: x.est, serie: sems.map(ds => media(de(ds), x.k)),
      sub: x.v == null ? ['sin detalle de alimentos'] : [`${mil(x.v)} ${MAC[x.k][2]} al día${x.m ? ` · ${x.k === 'fib' ? 'referencia' : x.k === 'az' ? 'referencia: menos de' : 'meta'} ${mil(x.m)}` : ''}`, x.m ? `${x.k === 'p' || x.k === 'fib' ? 'llegó' : x.k === 'az' ? 'dentro' : 'en su meta'} ${x.si} de ${pl(x.con, 'día', 'días')}` : ''].filter(Boolean) }));
    const mal = X.filter(x => ['p', 'kcal', 'c', 'g'].includes(x.k) && (x.est === 'falta' || x.est === 'pasa')), pr = mal.find(x => x.k === 'p'), v = sems.map(ds => media(de(ds), 'p')).filter(z => z != null);
    const peor = pr && comidasDe(C, 'p').filter(y => y[2] !== 'snack').sort((a, b) => a[1] - b[1])[0];
    const frase = !mal.length ? (X[0].m ? 'Sus cuatro macros están en su meta. No cambies nada.' : 'No tiene meta en su app: aquí ves lo que come, sin compararlo.') : pr ? `Lo primero es la <b>proteína</b>${peor ? `, y se gana ${/cena/i.test(peor[0]) ? 'en la <b>cena</b>' : `en el <b>${peor[0].toLowerCase()}</b>`}: hoy le aporta ${Math.round(peor[1])} g` : ''}.${v.length >= 2 && v[v.length - 1] - v[v.length - 2] >= 8 ? ` Ya va subiendo: ${Math.round(v[v.length - 2])} a ${Math.round(v[v.length - 1])} g en la última semana.` : ''}`
      : `Lo que hay que ajustar: ${lista(mal.map(x => `<b>${MAC[x.k][0].toLowerCase()}</b> (${mil(x.v)} de ${mil(x.m)}${x.k === 'kcal' ? '' : ' g'})`))}.`;
    caja.innerHTML = listaHTML('comida', 'Cómo come', frase, items, EC, ({ x }) => {
      const u = MAC[x.k][2], F = fuentes(C, x.k).slice(0, 4), por = comidasDe(C, x.k), mejor = x.k === 'p' && [...C.ent].sort((a, b) => b.v.p - a.v.p)[0];
      const S = sems.map(de), val = S.map(ds => media(ds, x.k)), buena = (d) => (x.est === 'nada' ? null : x.k === 'p' || x.k === 'fib' ? d > 0 : x.k === 'az' ? d < 0 : null);
      return `<div class="se-g">${x.m ? `${REF[x.k] ? 'Referencia' : 'Meta'} ${mil(x.m)} ${u}` : 'Sin meta'}${mejor ? ` · su mejor día: <b>${Math.round(mejor.v.p)} g</b> (${corta(mejor.f)})` : ''}</div>
        <div class="s3-datos">${dato('Qué hacer', `<span data-s3-que>${queHacer(C, x)}</span>`)}
        ${por.length ? dato('Por comida', `<span class="s3-mc">${por.map(([n, y]) => `<i><b>${mil(y)} ${u}</b>${n}</i>`).join('')}</span>`) : ''}
        ${F.length ? dato('De dónde sale', `${lista(F.map(o => `${esc(o.n.toLowerCase())} (${o.x === 1 ? '1 vez' : `${o.x} veces`})`))}.`) : ''}</div>
        ${tablaHTML(sems.map((ds, i) => `Semana ${semanasDe(C).findIndex(q => q[0] === esLunes(ds[0].f)) + 1 || i + 1}`), [[MAC[x.k][0], val.map((y, i) => (y == null ? null : [`${mil(y)} ${u}`, i && val[i - 1] != null ? cambio(y - val[i - 1], u === 'g' ? ' g' : '', buena(y - val[i - 1])) : '']))],
          ...(x.m ? [[x.k === 'p' || x.k === 'fib' ? 'Llegó' : 'En su meta', S.map(ds => { const con = ds.filter(d => d.v[x.k] != null && (REF[x.k] || d.meta[x.k])); return con.length ? `${con.filter(d => { const q = d.v[x.k] / (REF[x.k] || d.meta[x.k]); return x.k === 'p' || x.k === 'fib' ? q >= 0.9 : x.k === 'az' ? q <= 1 : q >= 0.9 && q <= 1.1; }).length} de ${con.length}` : null; })]] : []),
          ['Registró', sems.map(ds => { const b = ds.filter(d => d.reg || d.e === 'sin'); return b.length ? `${b.filter(d => d.reg).length} de ${b.length}` : null; })]])}`;
    });
  }
  const metaTxt = (m) => [m.kcal ? `${mil(m.kcal)} kcal` : '', m.proteina_g ? `P ${m.proteina_g}` : '', m.carbos_g ? `C ${m.carbos_g}` : '', m.grasas_g ? `G ${m.grasas_g}` : ''].filter(Boolean).join(' · ');
  async function cargarComida(c) {
    const t = T.comida, vale = () => t.cid === c.id && raiz('comida');
    const [d, ciclos, meds, metas] = await Promise.all([getMealtrackerDataMerged(c).catch(() => null), smCiclos(c).catch(() => []), db.mediciones.listCliente(c.id).catch(() => []), db.metas.listCliente(c.id).catch(() => []), typeof ausCargar === 'function' ? ausCargar().catch(() => null) : null]);
    if (!vale()) return;
    try { t.av = compEvaluarMeta(c, meds || [], metas || []); } catch (e) { t.av = null; }
    Object.assign(t, { d, ciclos, metas: metas || [] });
    verCiclo(ciclos.length - 1);
    const caps = await capsulas(c, true); if (!vale()) return;
    novedades('comida', c, { presente: (await leer(sb.from('seguimiento_pedidos').select('*').eq('cliente_id', c.id).eq('tipo', 'comida').eq('estado', 'pendiente').order('fecha', { ascending: false }).limit(3))).map(p => ['Le pediste', p.texto, `El ${corta(p.fecha)}.`, 'a', '']),
      historia: [...(metas || []).filter(m => m.kcal).slice(0, 8).map(m => [m.created_at || m.fecha, 'Cambio de meta', metaTxt(m), m.peso_kg ? `calculada con ${num(m.peso_kg)} kg` : '', dia10(m.fecha || m.created_at)]),
        ...caps.filter(p => /^nut|^guia/.test(p.capsula_id)).map(p => [p.enviada_en, 'Le dejaste una cápsula', p.capsula_titulo || capTitulo(p.capsula_id), p.leida ? 'La leyó' : 'Sin abrir', dia10(p.enviada_en)])] });
  }
  function verCiclo(i) {
    const t = T.comida; t.ciclo = i; t.dia = null;
    const hoy = fmt.hoy(), r = (f) => { const x = leerComida(t.c, t.d, f.fecha_inicio, smFin(f) || hoy); x.nombre = smNombre(f); return x; };
    if (t.d) { t.C = i >= 0 ? r(t.ciclos[i]) : leerComida(t.c, t.d, evtSumarDias(esLunes(hoy), -28), evtSumarDias(esLunes(hoy), 6)); t.A = i > 0 ? r(t.ciclos[i - 1]) : null; if (t.A && !t.A.reg.length) t.A = null; }
    pintarComida1(); pintarComida2();
  }

  // ═══════════════════════════════════════════════════════════════════════
  // COMPOSICIÓN
  // ═══════════════════════════════════════════════════════════════════════
  const DIAS_MED = 30, MED = ['cintura', 'cadera', 'pecho', 'brazo', 'pierna'];
  const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const V = { peso: ['Peso', '#1F1F1F', 'kg'], grasa: ['% de grasa', '#EE8434', '%'], magra: ['Masa magra', '#3C7BD6', 'kg'], cintura: ['Cintura', '#8E7CE0', 'cm'], cadera: ['Cadera', '#8E7CE0', 'cm'], pecho: ['Pecho', '#8E7CE0', 'cm'], brazo: ['Brazo', '#8E7CE0', 'cm'], pierna: ['Pierna', '#8E7CE0', 'cm'] };
  const valor = (m, k) => { const n = (x) => (x == null || x === '' ? null : Number(x)); return k === 'grasa' ? n(m.grasa_pct) : k === 'magra' ? (m.peso != null && Number(m.grasa_pct) > 0 ? Number(m.peso) * (1 - Number(m.grasa_pct) / 100) : null) : n(m[k]); };
  const serie = (ms, k) => ms.map(m => ({ f: dia10(m.fecha), v: valor(m, k) })).filter(x => x.v != null);
  // ¿El cambio va para donde quiere? true · false (a cuidar) · null (neutro).
  function bien(k, d, obj, base) {
    const poco = Math.abs(d) < (k === 'peso' || k === 'magra' ? 0.3 : k === 'grasa' ? 0.4 : 0.6); if (poco) return null;
    if (k === 'peso') return obj === 'perder' ? d < 0 : obj === 'ganar' ? d > 0 : Math.abs(d) / base <= 0.02 ? null : false;
    if (k === 'grasa') return d < 0 ? true : obj === 'ganar' && d <= 1.5 ? null : false;
    if (k === 'magra') return d > 0;
    if (k === 'cintura') return d < 0 ? true : obj === 'ganar' && d <= 2 ? null : false;
    if (k === 'cadera') return obj === 'perder' ? d < 0 : null;
    return obj === 'perder' ? null : d > 0;
  }
  function rango() { const t = T.composicion; return t.desde ? t.meds.filter(m => dia10(m.fecha) >= t.desde) : t.meds; }
  function pintarComp1() {
    const t = T.composicion, caja = parte('composicion', 1); if (!caja) return;
    const n = esc(stNom(t.c)), hoy = fmt.hoy(), P = serie(t.meds, 'peso'), u = P[P.length - 1];
    if (!t.meds.length) { caja.innerHTML = cab('Cómo viene', `${n} todavía no tiene mediciones. Pídele la primera: sin punto de partida no se puede mostrar su avance.`); return; }
    const R = rango(), S = (k) => serie(R, k), p = S('peso'), a = p[0], b = p[p.length - 1], dK = p.length > 1 ? b.v - a.v : null, sem = p.length > 1 ? entre(a.f, b.f) / 7 : 0;
    const ult = dia10(t.meds[t.meds.length - 1].fecha), dias = entre(ult, hoy), toca = dias > DIAS_MED;
    const del = (k) => { const s = S(k); return s.length > 1 ? { d: s[s.length - 1].v - s[0].v, a: s[0], b: s[s.length - 1] } : null; };
    const G = del('grasa'), M = del('magra'), Ci = del('cintura');
    // La grasa en kg: del mismo par de fechas en que hay peso y % de grasa.
    const con = R.filter(m => m.peso != null && Number(m.grasa_pct) > 0), gk = con.length > 1 ? Number(con[con.length - 1].peso) * con[con.length - 1].grasa_pct / 100 - Number(con[0].peso) * con[0].grasa_pct / 100 : null;
    const ptos = [];
    ptos.push(toca ? ['Toca', `medición: la última fue ${hace(ult)} y se pide cada ${DIAS_MED}.`] : ['Bien', `se midió ${hace(ult)}. La próxima toca en ${pl(DIAS_MED - dias, 'día', 'días')}.`]);
    const ritmo = dK != null && sem >= 2 ? dK / sem : null, pr = ritmo != null ? ritmo / a.v : null;
    if (pr != null) {
      if (t.obj === 'perder') ptos.push(pr < -0.01 ? ['Ojo', `baja más del 1 % de su peso por semana (${num(Math.abs(ritmo), 2)} kg). Súbele un poco las calorías para no perder músculo.`] : pr < -0.002 ? ['Bien', 'baja a un ritmo sano: menos del 1 % de su peso por semana.'] : ['Ojo', 'su peso casi no se mueve. Antes de bajarle calorías, mira si registra todos los días.']);
      else if (t.obj === 'ganar') ptos.push(pr > 0.005 ? ['Ojo', 'sube más de 0,5 % por semana: parte puede ser grasa. Mira su cintura.'] : pr > 0.0005 ? ['Bien', 'sube despacio, que es lo que se busca.'] : ['Ojo', 'todavía no sube de peso. Mira si llega a sus calorías.']);
    }
    if (M && M.d <= -0.5 && t.obj !== 'ganar' && dK < 0) ptos.push(['Ojo', `de lo que bajó, ${num(-M.d)} kg son masa magra (estimado). Cuida su proteína y que siga cargando pesado.`]);
    if (t.av && t.av.nivel === 'revisar') ptos.push(['Meta', `${t.av.razones[0].replace(/strong>/g, 'b>').replace(/ El umbral para este cliente.*$/, '')} <b>Recalcúlala.</b>`]);
    else if (t.av && t.av.nivel === 'sin_meta') ptos.push(['Meta', 'no tiene meta nutricional. Ya hay medición para calcularla.']);
    if (t.fuerza) ptos.push(['Fuerza', t.fuerza]);
    const verbo = dK == null ? '' : dK < -0.3 ? `ha bajado <b>${num(-dK)} kg</b>` : dK > 0.3 ? `ha subido <b>${num(dK)} kg</b>` : 'mantiene su peso';
    const gr = gk != null && dK != null && dK < -0.3 && gk < 0 ? `, ${-gk >= -dK * 0.85 ? 'casi todo grasa' : -gk >= -dK * 0.55 ? 'la mayor parte grasa' : 'parte grasa y parte músculo'} (${num(Math.min(-gk, -dK))} de los ${num(-dK)})` : '';
    const frase = p.length < 2 ? `${n} solo tiene ${t.meds.length === 1 ? 'una medición' : 'una medición en este rango'}. Con la siguiente ya se ve el cambio.` : `${n} ${verbo}${gr}.${toca ? ` Pero lleva <b>${dias} días sin medirse</b>: pídele la medición antes de cambiar nada.` : ''}`;
    // Mes a mes: qué mandó. Los últimos 6, hasta este.
    const meses = [], fechas = [...t.meds.map(m => dia10(m.fecha)), ...t.fotos.map(x => dia10(x.fecha))].sort();
    let [y, m] = hoy.slice(0, 7).split('-').map(Number); for (let i = 0; i < 6; i++) { meses.unshift(`${y}-${String(m).padStart(2, '0')}`); if (--m < 1) { m = 12; y--; } }
    const vis = meses.filter(q => q >= fechas[0].slice(0, 7)), act = hoy.slice(0, 7);
    const q3 = (nom, fn) => `<span>${nom}</span>${vis.map(q => { const r = fn(q); return r ? `<i class="s3-q si" title="${esc(r[1])}">${r[0]}</i>` : q === act ? `<i class="s3-q ${toca ? 'to' : 'no'}">${toca ? 'Toca' : '—'}</i>` : '<i class="s3-q no">No mandó</i>'; }).join('')}`;
    const del1 = (q, f) => [...t.meds].reverse().find(x => dia10(x.fecha).startsWith(q) && f(x));
    const cal = `<div class="s3-mes" data-s3-meses data-lg-no style="grid-template-columns:84px repeat(${vis.length},minmax(0,118px))"><span></span>${vis.map(q => { const x = del1(q, () => true); return `<i>${MES[+q.slice(5) - 1]}<small>${x ? `día ${+dia10(x.fecha).slice(8)}` : '&nbsp;'}</small></i>`; }).join('')}
      ${q3('Peso', q => { const x = del1(q, z => z.peso != null); return x && [`${num(x.peso)} kg`, corta(x.fecha)]; })}${q3('Medidas', q => { const x = del1(q, z => MED.some(k => z[k] != null)); return x && ['✓', MED.filter(k => x[k] != null).map(k => `${k} ${num(x[k])} cm`).join(' · ')]; })}${q3('Fotos', q => { const x = t.fotos.filter(z => dia10(z.fecha).startsWith(q)); return x.length && ['✓', pl(x.length, 'foto', 'fotos')]; })}</div>`;
    const lin = (nom, v, u2, k, base) => (v == null ? '' : `<div class="s3-l"><span>${nom}</span><b class="${bien(k, v, t.obj, base || 1) ? 'se-v' : bien(k, v, t.obj, base || 1) === false ? 's3-n' : ''}">${sg(v)}${u2}</b></div>`);
    const tog = t.fase && t.meds.some(z => dia10(z.fecha) < t.fase.fecha_inicio) ? `<span class="se-tog"><button type="button" class="${t.desde ? '' : 'on'}" data-s3-rango="todo" onclick="s3Rango(0)">Desde el inicio</button><button type="button" class="${t.desde ? 'on' : ''}" data-s3-rango="ciclo" onclick="s3Rango(1)">Este ciclo</button></span>` : '';
    caja.innerHTML = `${cab('Cómo viene', titular(frase), `<span class="se-g">${R.length ? `${corta(R[0].fecha)} a hoy · ${pl(R.length, 'medición', 'mediciones')}` : 'Sin mediciones en este ciclo'}</span>${tog}`)}
      <div class="se-g1"><div>${cal}${p.length > 1 ? grafica(p) : ''}</div><div class="se-der"><div class="se-cum" data-s3-cum><div><div class="se-big" style="color:${dK == null ? '#1F1F1F' : bien('peso', dK, t.obj, a.v) ? '#2F7A45' : bien('peso', dK, t.obj, a.v) === false ? '#8A5A0C' : '#1F1F1F'}">${dK == null ? (u ? `${num(u.v)} kg` : '—') : `${sg(dK)} kg`}</div>
        <div class="se-big-t">${dK == null ? (u ? `el ${corta(u.f)}` : 'sin peso') : `<b>de ${num(a.v)} a ${num(b.v)} kg</b> en ${sem >= 8 ? pl(Math.round(sem / 4.345), 'mes', 'meses') : pl(Math.max(1, Math.round(sem)), 'semana', 'semanas')}`}</div>${ritmo != null && Math.abs(ritmo) >= 0.05 ? `<div class="se-big-c">≈ ${num(Math.abs(ritmo), 2)} kg por semana</div>` : ''}</div>
        <div class="se-ruts">${lin('Grasa', gk, ' kg', 'grasa')}${lin('Masa magra', M && M.d, ' kg', 'magra')}${G ? `<div class="s3-l"><span>% de grasa</span><b class="${bien('grasa', G.d, t.obj) ? 'se-v' : ''}">${num(G.a.v)} → ${num(G.b.v)}</b></div>` : ''}${lin('Cintura', Ci && Ci.d, ' cm', 'cintura')}</div></div>${puntosHTML(ptos)}</div></div>`;
  }
  function grafica(p) {
    const tel = innerWidth < 600, w = tel ? 320 : 640, h = 150, hueco = tel ? 84 : 74;
    p = p.slice(-8);
    const  vs = p.map(x => x.v), mn = Math.min(...vs), mx = Math.max(...vs), t0 = Date.parse(p[0].f), t1 = Date.parse(p[p.length - 1].f) || 1;
    const X = (x) => 34 + ((Date.parse(x.f) - t0) / Math.max(1, t1 - t0)) * (w - 68), Y = (x) => (mx === mn ? 70 : 104 - ((x.v - mn) / (mx - mn)) * 70);
    let ant = -99;
    return `<svg class="s3-g" viewBox="0 0 ${w} ${h}" role="img" aria-label="Su peso: de ${num(p[0].v)} a ${num(p[p.length - 1].v)} kg"><polyline points="${p.map(x => `${X(x).toFixed(1)},${Y(x).toFixed(1)}`).join(' ')}" fill="none" stroke="#1F1F1F" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${p.map((x, i) => { const cx = X(x), ver = cx - ant >= hueco && (i === p.length - 1 || X(p[p.length - 1]) - cx >= hueco) || i === 0; if (ver) ant = cx; const an = i === 0 ? 'start' : i === p.length - 1 ? 'end' : 'middle', tx = i === 0 ? cx - 8 : i === p.length - 1 ? cx + 8 : cx; return `<circle cx="${cx.toFixed(1)}" cy="${Y(x).toFixed(1)}" r="4.5" fill="#1F1F1F"/>${ver ? `<text x="${tx.toFixed(1)}" y="${(Y(x) - 13).toFixed(1)}" text-anchor="${an}" font-size="15" font-weight="700" fill="#1F1F1F">${num(x.v)} kg</text><text x="${tx.toFixed(1)}" y="142" text-anchor="${an}" font-size="14" fill="#6E6A63">${corta(x.f)}</text>` : ''}`; }).join('')}</svg>`;
  }
  const EB = { cuidar: ['A cuidar', 'n'], toca: ['Toca', 'r'], mejora: ['Mejora', 'v'], igual: ['Estable', 'g'], uno: ['1 dato', 'g'] };
  function pintarComp2() {
    const t = T.composicion, caja = parte('composicion', 2); if (!caja) return;
    const R = rango(), hoy = fmt.hoy();
    const items = Object.keys(V).map(k => {
      const s = serie(R, k); if (!s.length) return null;
      const u = s[s.length - 1], d = u.v - s[0].v, b = bien(k, d, t.obj, s[0].v), un = V[k][2] === '%' ? ' %' : ` ${V[k][2]}`;
      return { id: k, s, d, nombre: V[k][0], color: V[k][1], serie: s.map(x => x.v), est: s.length < 2 ? 'uno' : b === null ? 'igual' : b ? 'mejora' : 'cuidar',
        sub: [`${num(u.v)}${un} · ${corta(u.f)}${k === 'magra' ? ' · estimada' : ''}`, s.length > 1 ? `${sg(d)}${k === 'grasa' ? ' puntos' : un} desde el ${corta(s[0].f)}` : 'falta otra para comparar'] };
    }).filter(Boolean);
    const Fo = t.desde ? t.fotos.filter(x => dia10(x.fecha) >= t.desde) : t.fotos, tandas = [...new Set(Fo.map(x => dia10(x.fecha)))].sort();
    if (t.meds.length || tandas.length) items.push({ id: 'fotos', nombre: 'Fotos', color: '#5F6670', est: !tandas.length || entre(tandas[tandas.length - 1], hoy) > DIAS_MED ? 'toca' : tandas.length > 1 ? 'mejora' : 'uno', sub: tandas.length ? [`${pl(tandas.length, 'fecha', 'fechas')} · ${corta(tandas[tandas.length - 1])}`, tandas.length > 1 ? 'se pueden comparar' : 'falta otra para comparar'] : ['todavía no ha mandado'] });
    if (!items.length) { caja.innerHTML = cab('Cómo cambia', 'Con dos mediciones, aquí ves cada medida: si mejora, si hay que cuidarla y qué hacer.'); return; }
    items.forEach(i => { if (i.id === 'fotos' && i.est === 'mejora') { i.est = 'igual'; } });
    const E = { ...EB, igual: ['Estable', 'g'] }, by = (k) => items.find(x => x.id === k), g = by('grasa'), ci = by('cintura'), ma = by('magra'), cu = items.filter(x => x.est === 'cuidar' && x.id !== 'fotos'), me = items.filter(x => x.est === 'mejora');
    const frase = items.every(x => x.est === 'uno' || x.id === 'fotos') ? 'Hay un solo dato de cada medida. Con la próxima medición empieza la comparación.'
      : `${g && ci && g.est === 'mejora' && ci.est === 'mejora' ? 'La grasa y la cintura bajan juntas: <b>va por buen camino</b>.' : me.length ? `Mejora en <b>${lista(me.slice(0, 3).map(x => x.nombre.toLowerCase()))}</b>.` : 'Sin cambios claros todavía.'}${cu.length ? ` Lo que hay que cuidar: <b>${lista(cu.slice(0, 2).map(x => x.nombre.toLowerCase()))}</b>.` : ''}`;
    caja.innerHTML = listaHTML('composicion', 'Cómo cambia', frase, items, E, (x) => {
      const que = {
        peso: t.av && t.av.nivel === 'revisar' && x.est !== 'uno' ? 'Pídele el peso de hoy y recalcula su meta: la que tiene se calculó con otro peso.' : x.est === 'mejora' ? 'Sigue igual: no cambies su meta mientras vaya a este ritmo.' : x.est === 'uno' ? 'Pídele el peso esta semana, en ayunas y el mismo día.' : t.obj === 'perder' ? 'Mira primero su registro del fin de semana; si está completo, recalcula la meta.' : t.obj === 'ganar' ? 'Mira si llega a sus calorías; si llega, súbele 150 kcal.' : 'Se movió más de lo esperado para mantener. Revisa su meta.',
        grasa: x.est === 'mejora' ? 'Va bajando. Muéstraselo: motiva más que el peso.' : x.est === 'cuidar' ? 'Subió. Confirma que se midió igual (misma báscula, en ayunas) antes de cambiar algo.' : 'Mantén el plan y vuelve a medir en un mes.',
        magra: x.est === 'cuidar' ? 'Llévalo a su proteína todos los días y que no baje los pesos en fuerza.' : 'Va bien: su entreno y su proteína la están cuidando.',
        fotos: x.est === 'toca' ? 'Pídele fotos de frente, de lado y de espalda, con la misma luz.' : 'Pon la primera y la última lado a lado cuando le hables.',
      }[x.id] || (x.est === 'mejora' ? 'Va bien. Díselo con el número.' : x.est === 'cuidar' ? 'Mide de nuevo en el mismo punto antes de sacar conclusiones.' : 'Mantén el plan y vuelve a medir en un mes.');
      const cols = R.filter(m => ['peso', 'grasa', 'magra', ...MED].some(k => valor(m, k) != null)).slice(-4), filas = ['peso', 'grasa', 'magra', ...MED].filter(k => by(k)).sort((a, b) => (b === x.id) - (a === x.id)).slice(0, 5);
      const ini = by('peso') && by('peso').s, med = `${pl(R.length, 'vez', 'veces')}${R.length > 1 ? ` en ${pl(Math.max(1, Math.round(entre(R[0].fecha, hoy) / 30.4)), 'mes', 'meses')}` : ''}. ${entre(t.meds.length ? t.meds[t.meds.length - 1].fecha : hoy, hoy) > DIAS_MED ? 'Ya toca otra.' : ''}`;
      return `<div class="se-ejd-t">${x.id === 'peso' || x.id === 'fotos' ? `<div class="s3-fts" data-s3-fotos>${fotosHTML()}</div>` : ''}<div class="s3-datos">${dato('Qué hacer', `<span data-s3-que>${que}</span>`)}${x.s && x.s.length > 1 ? dato('El cambio', `de ${num(x.s[0].v)} a ${num(x.s[x.s.length - 1].v)}${V[x.id][2] === '%' ? ' %' : ` ${V[x.id][2]}`} en ${pl(Math.max(1, Math.round(entre(x.s[0].f, x.s[x.s.length - 1].f) / 7)), 'semana', 'semanas')}.`) : ''}${dato('Se midió', R.length ? med : '')}</div></div>
        ${cols.length ? tablaHTML([...cols.map(m => corta(m.fecha)), ...(cols.length > 1 ? ['Cambio'] : [])], filas.map(k => [V[k][0], [...cols.map((m, i) => { const v = valor(m, k), a = i ? valor(cols[i - 1], k) : null; return v == null ? null : [`${num(v)}${V[k][2] === '%' ? ' %' : ` ${V[k][2]}`}`, a != null ? cambio(v - a, '', bien(k, v - a, t.obj, a), 1) : '']; }), ...(cols.length > 1 ? [by(k).s.length > 1 ? [sg(by(k).d)] : null] : [])]])) : ''}`;
    });
  }
  // La primera y la última foto, de la misma pose (de frente si la hay).
  function parFotos() {
    const fs = T.composicion.desde ? T.composicion.fotos.filter(x => dia10(x.fecha) >= T.composicion.desde) : T.composicion.fotos;
    for (const pose of ['frente', 'lado', 'espalda', null]) { const l = fs.filter(x => !pose || x.pose === pose).sort((a, b) => dia10(a.fecha).localeCompare(dia10(b.fecha))); if (l.length > 1 && dia10(l[0].fecha) !== dia10(l[l.length - 1].fecha)) return [l[0], l[l.length - 1]]; }
    return fs.length ? [fs[fs.length - 1]] : [];
  }
  function fotosHTML() {
    const p = parFotos(), t = T.composicion;
    return p.length ? p.map((x, i) => `<button type="button" class="s3-ft" onclick="s3Mas('composicion','fotos')" aria-label="Ver sus fotos">${t.urls[x.id] ? `<img src="${esc(t.urls[x.id])}" alt="">` : ''}<span>${p.length > 1 && !i ? 'Inicio' : 'Última'}<br>${corta(x.fecha)}</span></button>`).join('') : '<span class="s3-ft s3-ft0">Sin fotos todavía</span>';
  }
  async function firmar() {
    const t = T.composicion, cid = t.cid;
    for (const x of parFotos()) if (!t.urls[x.id]) { try { const { data } = await sb.storage.from('progreso').createSignedUrl(x.ruta, 300); if (data && data.signedUrl) t.urls[x.id] = data.signedUrl; } catch (e) { /* sin foto */ } }
    if (t.cid === cid) document.querySelectorAll('[data-s3-fotos]').forEach(e => { e.innerHTML = fotosHTML(); });
  }
  async function cargarComp(c) {
    const t = T.composicion, vale = () => t.cid === c.id && raiz('composicion');
    const [meds, metas, fotos, ciclos] = await Promise.all([db.mediciones.listCliente(c.id).catch(() => []), db.metas.listCliente(c.id).catch(() => []), leer(sb.from('fotos_progreso').select('id,fecha,pose,ruta').eq('cliente_id', c.id).order('fecha', { ascending: false }).limit(200)), smCiclos(c).catch(() => [])]);
    if (!vale()) return;
    Object.assign(t, { meds: (meds || []).slice().sort((a, b) => dia10(a.fecha).localeCompare(dia10(b.fecha))), metas: metas || [], fotos, urls: {}, desde: null, fase: ciclos[ciclos.length - 1] || null, obj: mtObjetivo(c), fuerza: null });
    try { t.av = compEvaluarMeta(c, t.meds, t.metas); } catch (e) { t.av = null; }
    pintarComp1(); pintarComp2(); firmar();
    // Cómo va su fuerza mientras cambia de peso (llega después).
    if (t.meds.length > 1) window._seH.fuerza(c).then(f => { if (vale() && f && f.con >= 3) { t.fuerza = f.suben / f.con >= 0.5 ? `mejora en ${f.suben} de ${f.con} ejercicios: su cuerpo cambia sin perder fuerza.` : f.bajan / f.con >= 0.4 ? `baja en ${f.bajan} de ${f.con} ejercicios. Cuida que no sea por comer muy poco.` : `se mantiene (sube en ${f.suben} de ${f.con} ejercicios).`; pintarComp1(); } }).catch(() => {});
    let ped = [];
    try { const id = await resolverMealtrackerId(c), r = id ? await fetchRemindersMT(id) : null; ped = ((r && r.list) || []).filter(x => /medici|medid|peso|foto/i.test(x.text || '')); } catch (e) { ped = []; }
    if (!vale()) return;
    const pend = ped.filter(x => !x.done_at && x.created_at), ob = String(c.objetivo || '').trim();
    novedades('composicion', c, { presente: [...pend.map(x => ['Sin llegar', x.text, `Se la pediste en su app el ${corta(x.created_at)} (${hace(x.created_at)}).`, 'n', '']), ...(ob ? [['Siempre', `Su objetivo: ${ob}`, '', 'g', '']] : [])],
      historia: [...ped.map(x => [x.created_at, 'Le pediste', x.text, x.done_at ? 'Lo marcó hecho' : 'Sin marcar', dia10(x.created_at)]), ...t.metas.filter(m => m.kcal).slice(0, 8).map(m => [m.created_at || m.fecha, 'Meta nueva', metaTxt(m), m.peso_kg ? `con ${num(m.peso_kg)} kg` : '', dia10(m.fecha || m.created_at)]),
        ...t.meds.filter(m => String(m.notas || '').trim()).slice(-8).map(m => [m.fecha, 'Nota de la medición', m.notas, '', dia10(m.fecha)])].filter(x => x[0]) });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // APRENDIZAJE
  // ═══════════════════════════════════════════════════════════════════════
  // Lo pedido y lo leído de las cápsulas (lo mismo que usa Toques).
  let _capP = null, _capEn = 0;
  async function capsulas(c, conLeida) {
    if (typeof capCargar !== 'function') return [];
    if (!_capP || Date.now() - _capEn > 60000) { _capEn = Date.now(); _capP = db.clientes.list().then(l => capCargar(l)); }
    await _capP.catch(() => {});
    const L = capLeidas(c.id);
    return _capt.pedidos.filter(p => String(p.cliente_id) === String(c.id)).map(p => (conLeida ? { ...p, leida: L.has(p.capsula_id) } : p));
  }
  const EA = { duda: ['No le quedó claro', 'r'], sin: ['Sin abrir', 'n'], medias: ['A medias', 'n'], comp: ['Se comprometió', 'v'], leida: ['Leída', 'v'], sug: ['Sugerida', 'a'] };
  function pintarAp1() {
    const t = T.aprendizaje, caja = parte('aprendizaje', 1); if (!caja) return;
    const n = esc(stNom(t.c));
    if (!t.lec) { caja.innerHTML = cab('Cómo viene', 'No pude leer el Centro de Recursos. Recarga la página.'); return; }
    const hoy = fmt.hoy(), tot = apAvanceTotal(t.lec), bs = apBloques().map(b => ({ b, a: apAvanceBloque(t.lec, b) })).filter(x => x.a.total);
    const X = [...t.lec.capsulas, ...t.lec.guiaDetalle, ...t.lec.podcastDetalle].filter(x => x.vista && x.fecha), por = {}; X.forEach(x => { (por[dia10(x.fecha)] ||= []).push(x.title); });
    const D = t.items.filter(x => x.p && !x.p.por_su_cuenta), leyo = D.filter(x => x.est !== 'sin').length, sin = D.filter(x => x.est === 'sin'), dudas = t.items.filter(x => x.est === 'duda'), comp = t.items.filter(x => x.est === 'comp'), sug = t.items.find(x => x.est === 'sug' && x.porque);
    const sem = X.filter(x => dia10(x.fecha) >= esLunes(hoy)).length, u = t.lec.ultima, p = [];
    p.push(['Última vez', u ? `abrió algo ${hace(u)} (${corta(u)}).` : 'todavía no ha entrado al centro.']);
    p.push(['Esta semana', sem ? `abrió ${pl(sem, 'lectura', 'lecturas')}.` : 'no ha abierto nada nuevo.']);
    if (dudas.length) p.push(['Ojo', `no le quedó claro <b>${esc(dudas[0].nombre)}</b>. Explícaselo tú, en una frase y con su dato.`]);
    if (sin.length) p.push(['Ojo', `tiene <b>${sin.length} sin abrir</b> de las que le dejaste. ${sin.length > 1 ? 'No le dejes otra todavía: dile lo clave tú.' : 'Dile en una línea por qué le sirve esta semana.'}`]);
    if (comp.length) p.push(['Pregúntale', `se comprometió con «${esc(comp[0].p.compromiso)}» ${hace(comp[0].p.compromiso_en)}. Mira si lo hizo.`]);
    if (sug) p.push(['Idea', `déjale <b>${esc(sug.nombre)}</b>: ${esc(sug.porque.charAt(0).toLowerCase() + sug.porque.slice(1))}.`]);
    const conf = capConfusiones(t.c.id)[0]; if (conf) p.push(['Para hablar', `falló una pregunta de «${esc(capTitulo(conf.cap))}»: ${esc(conf.err)}.`]);
    const frase = !tot.vistas ? `${n} todavía no ha abierto nada. Déjale una sola, la que explique su semana, y dile por qué.`
      : D.length >= 2 && leyo / D.length < 0.4 ? `${n} casi no abre lo que le dejas (<b>${leyo} de ${D.length}</b>). Lo importante díselo tú en el toque; la cápsula es el extra.`
      : u && entre(u, hoy) > 21 ? `${n} dejó de leer: lleva <b>${entre(u, hoy)} días</b> sin abrir nada. No es obligatorio, pero es buen momento para dejarle una corta.`
      : `${n} sí lee${D.length ? `: abrió <b>${leyo} de ${D.length}</b> de las que le dejaste` : ''}.${dudas.length ? ' Tiene una duda sin responder.' : comp.length ? ' Lo que falta es ver si lo aplica.' : ''}`;
    const sems = []; for (let i = 7; i >= 0; i--) sems.push(evtSumarDias(esLunes(hoy), -7 * i));
    const cal = X.length ? `<div class="se-cal s3-ap" data-lg-no><div class="se-sem se-dias"><span></span>${COD.map(x => `<i>${x}</i>`).join('')}<b></b></div>${sems.map(l => { const ds = [0, 1, 2, 3, 4, 5, 6].map(i => evtSumarDias(l, i)), k = sum(ds.map(f => (por[f] || []).length)); return `<div class="se-sem${ds.includes(hoy) ? ' se-actual' : ''}"><span>${corta(l)}</span>${ds.map(f => { const q = por[f]; return `<button type="button" class="se-c ${q ? 's3-meta' : f > hoy ? 's3-futuro' : 's3-sin'}${f === hoy ? ' se-hoy' : ''}${t.dia === f ? ' on' : ''}" data-s3-dia="${f}" onclick="s3Dia('aprendizaje','${f}')" aria-label="${corta(f)}: ${q ? esc(q.join(', ')) : 'nada'}"><span class="se-n">${+f.slice(8)}</span>${q ? `<span class="se-rt s3-tit">${esc(q[0])}</span>${q.length > 1 ? `<span class="se-x">y ${q.length - 1} más</span>` : ''}` : ''}</button>`; }).join('')}<b>${k || ''}</b></div>`; }).join('')}
      <div class="se-det" data-s3-det-dia>${t.dia ? `<span><b>${corta(t.dia)}</b> · ${por[t.dia] ? esc(por[t.dia].join(' · ')) : 'no abrió nada'}</span>` : '<span class="se-ley"><i class="se-c s3-meta"></i> abrió algo</span><span>Cada lectura sale el último día que la abrió.</span>'}</div></div>` : `<p class="se-g s3-vac">${tot.vistas ? 'El centro no guardó en qué fechas abrió cada cosa.' : 'Sin lecturas todavía.'}</p>`;
    caja.innerHTML = `${cab('Cómo viene', titular(frase), '<span class="se-g">Últimas 8 semanas</span>')}
      <div class="se-g1">${cal}<div class="se-der"><div class="se-cum" data-s3-cum><div><div class="se-big se-aro" style="color:#B8560F;--p:${tot.pct}"><span>${tot.pct} %</span></div><div class="se-big-t"><b>${tot.vistas} de ${tot.total}</b> vistas</div>${D.length ? `<div class="se-big-c">abrió <b>${leyo} de ${D.length}</b> que le dejaste</div>` : ''}</div>
        <div class="se-ruts s3-blq">${bs.map(({ b, a }) => `<div class="se-rut"><span>${esc(b.label)}</span>${barra(a.pct / 100, '#EE8434')}<b>${a.vistas}/${a.total}</b></div>`).join('')}</div></div>${puntosHTML(p)}</div></div>
      <div class="s3-vt"><h4>Lo que ha visto</h4></div>${vistoHTML()}`;
  }
  // ¿Cambió algo después de leerla? Solo las que tienen un dato detrás.
  function efecto(x) {
    const d = T.aprendizaje.d, f0 = x.p && dia10(x.fecha || x.p.enviada_en); if (!d || !f0 || x.est === 'sin') return '';
    const hoy = fmt.hoy(), tr = (a, b) => { const o = []; for (let f = a; f <= b && f < hoy; f = evtSumarDias(f, 1)) { const v = (d.history || {})[f]; o.push(v && Number(v.kcal) > 0 ? v : null); } return o; };
    const an = tr(evtSumarDias(f0, -14), evtSumarDias(f0, -1)), de = tr(evtSumarDias(f0, 1), evtSumarDias(f0, 14)), si = (l) => l.filter(Boolean);
    if (x.p.motivo === 'proteina' && si(an).length >= 3 && si(de).length >= 3) { const a = prom(si(an).map(v => +v.p || 0)), b = prom(si(de).map(v => +v.p || 0)); return `Su proteína pasó de <b>${Math.round(a)}</b> a <b>${Math.round(b)} g</b> al día. ${b - a >= 8 ? 'Sirvió: díselo.' : 'Todavía no se nota.'}`; }
    if (x.p.motivo === 'registro' && de.length >= 5) { const a = si(an).length / an.length, b = si(de).length / de.length; return `Registraba el <b>${Math.round(a * 100)} %</b> de los días y ahora el <b>${Math.round(b * 100)} %</b>. ${b - a >= 0.1 ? 'Sirvió: díselo.' : 'Todavía no se nota.'}`; }
    return '';
  }
  function pintarAp2() {
    const t = T.aprendizaje, caja = parte('aprendizaje', 2); if (!caja) return;
    const items = t.items; if (!items.length) { caja.innerHTML = cab('Cómo aprende', 'No hay cápsulas para mostrar.'); return; }
    const c = (e) => items.filter(x => x.est === e).length, cid = esc(t.c.id);
    const frase = c('duda') ? `Tiene <b>${pl(c('duda'), 'duda', 'dudas')}</b> por responder.` : c('sin') ? `Hay ${pl(c('sin'), 'cápsula', 'cápsulas')} sin abrir${c('leida') + c('comp') ? ` y ${c('leida') + c('comp')} ${c('leida') + c('comp') === 1 ? 'leída' : 'leídas'}` : ''}.` : c('leida') + c('comp') ? `Va al día: <b>${c('leida') + c('comp')}</b> ${c('leida') + c('comp') === 1 ? 'leída' : 'leídas'} y nada pendiente.` : 'Todavía no ha leído ninguna. Estas son las que más le sirven esta semana.';
    caja.innerHTML = listaHTML('aprendizaje', 'Cómo aprende', frase, items, EA, (x) => {
      const p = x.p, av = p || x.vista ? capAvance(t.c.id, x.id) : -1, q = capQuiz(t.c.id).filter(z => z.cap === x.id), b = (tx, fn, k) => `<button type="button" class="btn ${k ? 'btn-primary' : 'btn-secondary'} btn-sm" data-s3-acc onclick="${fn}">${tx}</button>`;
      const que = x.est === 'duda' ? 'Respóndele la duda con un ejemplo suyo. No le mandes a leer otra vez.' : x.est === 'sin' ? (entre(p.recordada_en || p.enviada_en, fmt.hoy()) >= 3 ? 'Lleva días sin abrirla. Dile tú la idea clave en el próximo toque.' : 'Dale unos días. La app le recuerda una sola vez.') : x.est === 'medias' ? 'La empezó y no la terminó. Pregúntale qué le quedó de lo que leyó.' : x.est === 'comp' ? 'Pregúntale si lo hizo y qué se le dificultó.' : x.est === 'leida' ? 'Ya la leyó. Úsala de referencia: «¿te acuerdas de…?».' : 'Déjasela con una línea de por qué le sirve.';
      return `<div class="se-g">${esc(x.cat || 'Cápsula')}${p ? ` · ${p.por_su_cuenta ? 'la leyó por su cuenta' : `se la dejaste el ${corta(p.enviada_en)}${p.fuera_app ? ' por WhatsApp' : ''}`}` : ''}</div>
        <div class="s3-datos">${dato('Qué hacer', `<span data-s3-que>${que}</span>`)}${dato('Por qué', x.porque ? esc(x.porque) + '.' : p && p.mensaje ? `Le dijiste: «${esc(p.mensaje)}»` : '')}
        ${dato('Cómo la leyó', x.est === 'sug' ? '' : `${x.vista ? `${x.fecha ? `la abrió el ${corta(x.fecha)}` : 'ya la abrió'}${av > 0 ? ` · leyó hasta el ${av} %` : ''}` : av >= 0 ? may(capTextoAvance(av)) : 'No la ha abierto'}${q.length ? ` · ${q.filter(z => z.bien).length} de ${q.length} preguntas bien` : ''}.`)}
        ${dato('Su paso', p && p.compromiso ? `«${esc(p.compromiso)}» (${corta(p.compromiso_en)})` : '')}${dato('Su duda', p && p.duda ? `«${esc(p.duda)}» (${corta(p.duda_en)})` : '')}${dato('Después', efecto(x))}</div>
        <div class="s3-bs">${x.est === 'duda' ? b('Responder su duda', `capResponderDuda('${cid}','${esc(p.id)}')`, 1) : ''}${x.est === 'sin' && t.recordable === String(p.id) ? b('Recordarle en su app', `capRecordar('${cid}')`) : ''}${x.est === 'sug' ? b('Dejar en su app', `s3Dejar('${esc(x.id)}')`, 1) : ''}</div>`;
    });
  }
  // Todo lo que ha visto, por sección y con su detalle, y lo que le falta.
  function vistoHTML() {
    const t = T.aprendizaje; if (!t.lec) return '';
    const cid = t.c.id, qz = capQuiz(cid);
    const cols = apBloques().map(b => {
      const a = apAvanceBloque(t.lec, b); if (!a.total) return '';
      const fe = new Map(b.lee(t.lec).filter(x => x.vista !== false).map(x => [x.id, x])), nom = new Map(b.catalogo.map(x => [x.id, x.title]));
      const vio = [...fe.values()].map(x => ({ id: x.id, t: nom.get(x.id) || x.title || x.id, f: x.fecha || '' })).sort((x, y) => String(y.f).localeCompare(String(x.f))), falta = b.catalogo.filter(x => !fe.has(x.id));
      const fila = (x) => {
        const av = b.k === 'capsula' ? capAvance(cid, x.id) : -1, q = b.k === 'capsula' ? qz.filter(z => z.cap === x.id) : [];
        const d = [x.f ? corta(x.f) : '', av > 0 ? `leyó hasta el ${av} %` : '', q.length ? `${q.filter(z => z.bien).length} de ${q.length} preguntas bien` : ''].filter(Boolean).join(' · ');
        return `<li data-s3-visto><b>${esc(x.t)}</b>${d ? `<small>${d}</small>` : ''}</li>`;
      };
      return `<div class="s3-vb" data-s3-bloque="${b.k}"><h5>${esc(b.label)} <span class="se-g">${a.vistas} de ${a.total}</span></h5>
        ${vio.length ? `<ul>${vio.map(fila).join('')}</ul>` : '<p class="se-g">Todavía no ha abierto nada de aquí.</p>'}
        ${falta.length ? `<details><summary>Le ${falta.length === 1 ? 'falta 1' : `faltan ${falta.length}`} ›</summary><ul class="s3-fal">${falta.map(x => `<li>${esc(x.title)}</li>`).join('')}</ul></details>` : ''}</div>`;
    }).join('');
    return `<div class="s3-visto" data-s3-todo>${cols}</div>`;
  }
  async function cargarAp(c) {
    const t = T.aprendizaje, vale = () => t.cid === c.id && raiz('aprendizaje');
    const [lec, peds] = await Promise.all([fetchLecturasCentro(c).catch(() => null), capsulas(c), getMealtrackerDataMerged(c).then(d => { t.d = d; }).catch(() => { t.d = null; })]);
    if (!vale()) return;
    // Las señales de su semana (por qué sugiere cada una), con la semana ya calculada aquí.
    const lun = esLunes(fmt.hoy());
    if (typeof _tp !== 'undefined' && _tp.S && !_tp.S[`${c.id}|${lun}`] && _sa.S && _sa.S.lunes === lun) _tp.S[`${c.id}|${lun}`] = _sa.S;
    const cat = new Map(capCatalogo().map(x => [x.id, x])), cap = new Map(((lec && lec.capsulas) || []).map(x => [x.id, x])), out = new Map();
    [...peds].sort((a, b) => String(b.enviada_en).localeCompare(String(a.enviada_en))).forEach(p => {
      if (out.has(p.capsula_id)) return;
      const z = cap.get(p.capsula_id), vista = capLeidas(c.id).has(p.capsula_id), av = capAvance(c.id, p.capsula_id);
      const est = p.duda && !capDudaRespondida(c.id, p) && !t.resueltas.has(String(p.id)) ? 'duda' : p.compromiso ? 'comp' : vista || p.respondio_en ? 'leida' : av >= 0 ? 'medias' : 'sin';
      out.set(p.capsula_id, { id: p.capsula_id, p, vista, fecha: (z && z.fecha) || capLeidas(c.id).get(p.capsula_id) || '', nombre: p.capsula_titulo || capTitulo(p.capsula_id), cat: (cat.get(p.capsula_id) || {}).cat, est, porque: null, sub: [p.por_su_cuenta ? 'la leyó por su cuenta' : `se la dejaste el ${corta(p.enviada_en)}`, p.compromiso ? `«${esc(corte(p.compromiso, 44))}»` : ''].filter(Boolean) });
    });
    const sug = capSugerencias(c.id); sug.slice(0, sug.filter(s => s.porque).length ? Math.min(3, sug.filter(s => s.porque).length) : 2).forEach(s => { if (!out.has(s.cap.id)) out.set(s.cap.id, { id: s.cap.id, p: null, vista: false, nombre: s.cap.title, cat: s.cap.cat, est: 'sug', porque: s.porque, sub: [esc(s.porque || 'La siguiente en orden')] }); });
    cap.forEach(z => { if (z.vista && !out.has(z.id)) out.set(z.id, { id: z.id, p: null, vista: true, fecha: z.fecha || '', nombre: z.title, cat: z.cat, est: 'leida', porque: null, sub: [z.fecha ? `la abrió el ${corta(z.fecha)}` : 'la leyó por su cuenta'] }); });
    const O = Object.keys(EA), CO = { duda: '#B4442F', sin: '#EE8434', medias: '#EE8434', comp: '#46965A', leida: '#46965A', sug: '#3C7BD6' }, u = capDe(c.id);
    Object.assign(t, { lec, recordable: u.p ? String(u.p.id) : null, items: [...out.values()].map(x => ({ ...x, color: CO[x.est] })).sort((a, b) => O.indexOf(a.est) - O.indexOf(b.est) || String(b.fecha || '').localeCompare(String(a.fecha || ''))) });
    pintarAp1(); pintarAp2();
    const I = t.items.filter(x => x.p && !x.p.por_su_cuenta);
    novedades('aprendizaje', c, { presente: [...I.filter(x => x.est === 'duda').map(x => ['Su duda', x.p.duda, `De «${x.nombre}», el ${corta(x.p.duda_en)}.`, 'r', '']), ...I.filter(x => x.est === 'comp').slice(0, 2).map(x => ['Se comprometió', x.p.compromiso, `El ${corta(x.p.compromiso_en)}.`, 'v', '']), ...I.filter(x => x.est === 'sin').slice(0, 3).map(x => ['Sin abrir', x.nombre, `Se la dejaste ${hace(x.p.enviada_en)}.`, 'n', ''])],
      historia: I.flatMap(({ p, nombre }) => [[p.enviada_en, 'Le dejaste', nombre, p.mensaje ? `«${p.mensaje}»` : '', dia10(p.enviada_en)], p.recordada_en && [p.recordada_en, 'Le recordaste', nombre, '', dia10(p.recordada_en)], p.compromiso && [p.compromiso_en, 'Se comprometió', p.compromiso, nombre, dia10(p.compromiso_en)], p.duda && [p.duda_en, 'No le quedó claro', p.duda, nombre, dia10(p.duda_en)], p.respuesta && [p.respondio_en, 'Te respondió', p.respuesta, nombre, dia10(p.respondio_en)]]).filter(x => x && x[0]) });
  }
  window.s3Dejar = async (id) => { const c = T.aprendizaje.c; if (!c) return; await capEnviar(c.id); if (id) capElegir(c.id, id); };
  // Al dejar, recordar o responder una cápsula, este tablero se actualiza solo.
  if (typeof capRepintar === 'function') { const cr = capRepintar; capRepintar = function () { const z = cr.apply(this, arguments); _capP = null; const t = T.aprendizaje; if (t.c && raiz('aprendizaje')) cargarAp(t.c); return z; }; }
  if (typeof window.capDudaGuardar === 'function') { const dg = window.capDudaGuardar; window.capDudaGuardar = async function (id, fila) { if (T.aprendizaje.resueltas) T.aprendizaje.resueltas.add(String(fila)); return dg.apply(this, arguments); }; }

  // ═══════════════════════════════════════════════════════════════════════
  // ARMAZÓN: el tablero de cada pestaña y «Ver también» con lo de antes
  // ═══════════════════════════════════════════════════════════════════════
  const nut = (tab) => () => { if (typeof _np !== 'undefined') _np.tab = tab; }, comp = (tab) => () => { if (typeof _comp !== 'undefined') { _comp.tab = tab; if (tab === 'fotos') _comp.pideFotos = true; } };
  const TAB = {
    comida: { t2: 'Cómo come', carga: cargarComida, embed: 'nut', boton: ['Ajustar su meta', 'saRecalcular()'], mas: {
      dia: ['Día a día', ['[data-st-embed="nut"]'], nut('detalle')], literal: ['Historial literal', ['[data-st-embed="nut"]'], nut('literal')], despensa: ['Su despensa', ['[data-st-embed="nut"]'], nut('despensa')], alimentos: ['Alimentos', ['[data-st-embed="nut"]'], nut('alimentos')],
      metas: ['Historial de metas', ['#sa-meta', 'details[data-st-de="comida"]']], semana: ['Semana en detalle', ['.es-semh', '.sr-top', '[data-op-mejora]', '#sa-comida']] } },
    composicion: { t2: 'Cómo cambia', carga: cargarComp, embed: 'comp', boton: ['Pedir medición en su app', 'saPedirMedicion()'], mas: {
      graficas: ['Todas las gráficas', ['[data-st-embed="comp"]'], comp('corporal')], fotos: ['Fotos', ['[data-st-embed="comp"]'], comp('fotos')], calculadora: ['Calculadora de meta', ['[data-st-embed="comp"]'], comp('calculadora')], actividad: ['Actividad física', ['[data-st-embed="comp"]'], comp('actividad')],
      historial: ['Historial y resumen', ['#sa-composicion', '[data-op-mejora]', 'details[data-st-de="composicion"]']] } },
    aprendizaje: { t2: 'Cómo aprende', carga: cargarAp, boton: ['Dejarle una cápsula', 's3Dejar()'], mas: { todo: ['Copiar lo que le falta', ['[data-st-aprendizaje]']] } },
  };
  function armazon(sem, k, c) {
    const s = document.createElement('section'), D = TAB[k];
    s.className = 'se'; s.dataset.s3 = k; s.dataset.s3De = String(c.id); s.dataset.stDe = k;
    s.innerHTML = `${[['Cómo viene', 1], [D.t2, 2], ['Novedades y conversaciones', 3]].map(([t, n]) => `<div class="se-s" data-s3-${n}>${cab(t, 'Leyendo sus datos…')}</div>`).join('')}
      <div class="se-s se-ver"><button type="button" class="btn btn-primary btn-sm" data-s3-pri onclick="${D.boton[1]}">${D.boton[0]}</button>${k === 'composicion' ? `<button type="button" class="btn btn-secondary btn-sm" data-s3-nueva onclick="nuevaMedicion('${esc(c.id)}')">+ Nueva medición</button>` : ''}<span class="se-g">Ver también:</span>${Object.entries(D.mas).map(([m, [t]]) => `<button type="button" class="btn btn-secondary btn-sm" data-s3-mas="${m}" aria-expanded="false" onclick="s3Mas('${k}','${m}')">${t}</button>`).join('')}</div>`;
    sem.prepend(s);
  }
  // Lo de antes queda escondido hasta que se pide (no se quita nada).
  function acomodar(col) {
    const sem = col.querySelector('#seg-semana'); if (!sem) return;
    const D = TAB[_stTab];
    col.querySelectorAll('.s3-no').forEach(e => e.classList.remove('s3-no'));
    if (!D) return;
    const abre = D.mas[T[_stTab].mas] ? D.mas[T[_stTab].mas][1] : [], ver = new Set(abre.flatMap(q => [...col.querySelectorAll(q)]));
    const todos = [...sem.children, ...col.querySelectorAll(':scope > [data-st-de]')];
    todos.forEach(e => { if (e.dataset.s3 || e.matches('[data-se]')) return; if (!ver.has(e) && ![...ver].some(v => e.contains(v) || v.contains(e))) e.classList.add('s3-no'); });
    col.querySelectorAll(`[data-s3="${_stTab}"] [data-s3-mas]`).forEach(b => { const on = T[_stTab].mas === b.dataset.s3Mas; b.classList.toggle('on', on); b.setAttribute('aria-expanded', on ? 'true' : 'false'); });
  }
  window.s3Mas = (k, m) => {
    const t = T[k], col = document.querySelector('[data-st-col]'); if (!col || !TAB[k].mas[m]) return;
    t.mas = t.mas === m ? null : m; acomodar(col);
    if (!t.mas) return;
    const [, qs, antes] = TAB[k].mas[m];
    if (antes) { antes(); if (typeof tbEmbed === 'function') { _tb.embed = TAB[k].embed; Promise.resolve(tbEmbed(TAB[k].embed, t.c)).then(() => { if (m === 'fotos') compTab('fotos'); if (m === 'calculadora') setTimeout(() => { try { compCalcVivo(); } catch (e) { /* se llena al escribir */ } }, 60); }); } }
    qs.forEach(q => col.querySelectorAll(q).forEach(d => { if (d.tagName === 'DETAILS') d.open = true; }));
    const el = qs.map(q => col.querySelector(q)).find(Boolean); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  // El detalle pesado (Nutrición y Composición completas) se carga solo al pedirlo.
  window._s3Espera = (tipo) => { const k = tipo === 'nut' ? 'comida' : 'composicion', m = T[k].mas; return !(m && TAB[k].mas[m] && TAB[k].mas[m][2]); };
  const pinta = { comida: [pintarComida1, pintarComida2], composicion: [pintarComp1, pintarComp2], aprendizaje: [pintarAp1, pintarAp2] };
  const conScroll = (k, fn) => { const l = parte(k, 2) && parte(k, 2).querySelector('.se-lista'), y = l ? l.scrollTop : 0; fn(); const m = parte(k, 2) && parte(k, 2).querySelector('.se-lista'); if (m) m.scrollTop = y; };
  window.s3Dia = (k, f) => { T[k].dia = T[k].dia === f ? null : f; pinta[k][0](); };
  window.s3Filtro = (k, e) => { T[k].filtro = e; pinta[k][1](); if (k === 'composicion') firmar(); };
  window.s3Item = (k, id) => { T[k].id = id; conScroll(k, pinta[k][1]); if (k === 'composicion') firmar(); if (innerWidth < 900) parte(k, 2).querySelector('[data-s3-det]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  window.s3Ciclo = (i) => verCiclo(i);
  window.s3Rango = (c) => { const t = T.composicion; t.desde = c ? t.fase.fecha_inicio : null; pintarComp1(); pintarComp2(); firmar(); };

  const falla = (k) => (e) => { console.error(e); [1, 2, 3].forEach(n => { const x = parte(k, n); if (x && /Leyendo sus datos/.test(x.textContent)) x.innerHTML = cab(n === 1 ? 'Cómo viene' : n === 2 ? TAB[k].t2 : 'Novedades y conversaciones', 'No pude leer estos datos. Recarga la página.'); }); };
  const base = stEtiquetar;
  stEtiquetar = function () {
    base.apply(this, arguments);
    const col = document.querySelector('[data-st-col]'), sem = col && col.querySelector('#seg-semana'), k = _stTab;
    const c = typeof _sa !== 'undefined' && _sa.cliente && String(_sa.cliente.id) === String(_selectedClienteId) ? _sa.cliente : null;
    if (!sem || !c) return;
    sem.querySelectorAll(':scope > [data-s3]').forEach(s => { if (s.dataset.s3De !== String(c.id)) s.remove(); });
    if (TAB[k] && !sem.querySelector(`:scope > [data-s3="${k}"]`)) {
      const mas = T[k].cid === c.id ? T[k].mas : null;
      T[k] = { c, cid: c.id, filtro: 'todos', id: null, dia: null, mas, urls: {}, resueltas: (T[k].cid === c.id && T[k].resueltas) || new Set() };
      armazon(sem, k, c); TAB[k].carga(c).catch(falla(k));
    }
    acomodar(col);
  };
  // Lo que anotas o mides aparece enseguida en el tablero abierto.
  const recargar = (c) => { if (c && TAB[_stTab] && T[_stTab].cid === c.id && raiz(_stTab)) TAB[_stTab].carga(c).catch(falla(_stTab)); };
  if (typeof window.anPintarSeguimiento === 'function') { const an = window.anPintarSeguimiento; window.anPintarSeguimiento = async function (c) { const r = await an.apply(this, arguments); recargar(c); return r; }; }

  const st = document.createElement('style');
  st.textContent = `
    .s3-no{display:none!important}
    .s3-meta{background:#DDEFE1!important;color:#1F4F2D!important}.s3-encima{background:#FBE6D3!important;color:#8A3F0B!important}.s3-debajo{background:#E8DEEE!important;color:#5A3A7E!important}.s3-reg{background:#ECEAE4!important;color:#1F1F1F!important}.s3-sin{background:#F4F2EC!important;color:#6B675F!important}.s3-aus{background:#DFEAF9!important;color:#23528F!important}.s3-futuro,.s3-hoy{color:#6E6A63}
    .se-c .s3-p{font-size:14px;font-weight:500}.se-c .s3-p.ll{font-weight:800}
    [data-s3] .s3-mac .se-rut{grid-template-columns:76px minmax(40px,1fr) 118px}[data-s3] .s3-blq .se-rut{grid-template-columns:168px minmax(40px,1fr) 52px}
    [data-s3] .se-cum>.se-ruts{flex-basis:300px;max-width:400px}
    .s3-col{width:6px;height:46px;border-radius:9px;flex:none;margin-left:4px}
    .s3-datos{margin:10px 0 16px;flex:1;min-width:0}.s3-mc{display:flex;flex-wrap:wrap;gap:6px 22px}.s3-mc i{font-style:normal;color:#55534E;display:grid;font-size:14.5px}.s3-mc b{font-size:18px;color:#1F1F1F}
    .s3-tw{overflow-x:auto;max-width:100%}.s3-t{border-collapse:collapse}.s3-t th{font-size:14.5px;color:#6E6A63;font-weight:600;text-align:left;padding:8px 18px 8px 10px;border-bottom:1px solid rgba(31,31,31,.12);white-space:nowrap;text-transform:none;letter-spacing:0}.s3-t td{padding:9px 18px 9px 10px;font-size:15px;border-bottom:1px solid rgba(31,31,31,.1);vertical-align:top;white-space:nowrap}.s3-t td b{font-size:16.5px}.s3-t .u{background:#F3F1EB}
    .s3-d{display:block;font-size:14px;font-weight:700}.s3-n{color:#8A5A0C}
    .s3-mes{display:grid;gap:6px;align-items:center;font-size:15px;font-weight:600;max-width:800px}.s3-mes i{font-style:normal;text-align:center}.s3-mes>i>small{display:block;color:#6E6A63;font-weight:500}.s3-q{border-radius:10px;padding:9px 2px;font-weight:700;min-width:0}.s3-q.si{background:#1F1F1F;color:#fff}.s3-q.no{background:#F4F2EC;color:#6B675F;font-weight:500}.s3-q.to{background:#FBE3DE;color:#A03A27}
    .s3-g{width:100%;max-width:640px;height:auto;margin-top:16px;display:block}.s3-l{display:flex;justify-content:space-between;gap:20px;font-size:15.5px}
    .s3-fts{display:flex;gap:8px;flex:none!important}.s3-ft{width:112px;height:150px;border:0;border-radius:12px;position:relative;display:block;overflow:hidden;background:#5F6670;padding:0;cursor:pointer}.s3-ft img{width:100%;height:100%;object-fit:cover}.s3-ft span{position:absolute;left:0;right:0;bottom:0;padding:22px 8px 8px;color:#fff;font-size:14px;font-weight:700;line-height:1.2;text-align:left;background:linear-gradient(transparent,rgba(20,20,20,.72))}.s3-ft0{background:#F4F2EC;color:#55534E;font-size:14px;display:grid;place-items:center;text-align:center;cursor:default;padding:8px}
    #view .se .s3-t th,#view .se .s3-t td,#view .se .s3-t td .s3-d,#view .se .s3-t td .se-g{font-size:14.5px!important}#view .se .s3-t td b{font-size:16.5px!important}#view .se .s3-bs .btn,#view .se .se-ver .btn,#view .se .se-cab .btn{font-size:14.5px!important}
    #view .se .s3-vt{margin:26px 0 12px}#view .se .s3-vt h4{margin:0;font-size:18px;font-weight:700}.s3-visto{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:18px 28px}#view .se .s3-vb h5{margin:0 0 6px;font-size:15px;font-weight:700}.s3-vb h5 span{font-weight:500;margin-left:4px}.s3-vb ul{list-style:none;margin:0;padding:0;max-height:330px;overflow:auto}.s3-vb li{padding:7px 0;border-top:1px solid #ECE9E2}.s3-vb li b{display:block;font-weight:600}.s3-vb li small{display:block;font-size:14px;color:#55534E}.s3-vb summary{cursor:pointer;color:#2752A8;font-weight:600;padding:8px 0;list-style:none}.s3-vb summary::-webkit-details-marker{display:none}.s3-fal li{color:#55534E}
    .s3-ap .se-c .s3-tit{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font-weight:600;line-height:1.15}
    [data-s3="aprendizaje"] .se-nov{grid-template-columns:142px 1fr}.s3-ap .se-ley .se-c{min-height:16px!important;height:16px;padding:0}#view .se .se-fil button,#view .se .se-fil button i,#view .se .se-tog button,#view .se .se-ej-n small,#view .se .s3-mes small{font-size:14.5px!important}
    .s3-bs{display:flex;flex-wrap:wrap;gap:8px}.s3-ap .se-sem{grid-template-columns:62px repeat(7,72px) 24px}.s3-ap .se-c{min-height:44px}.s3-ap .se-sem>span{white-space:nowrap}.s3-vac{margin:0}
    [data-s3="aprendizaje"] .se-dato,[data-s3="composicion"] .se-dato{grid-template-columns:118px 1fr}
    @media (max-width:1100px){.s3-ap .se-sem{grid-template-columns:repeat(7,minmax(0,1fr))}}
    @media (max-width:600px){.s3-solo-pc{display:none}[data-s3] .se-c .se-rt,[data-s3] .se-c .s3-p,[data-s3] .se-c .se-n{font-size:12px;letter-spacing:-.02em}[data-s3] .se-c{padding:4px 2px 4px 4px}[data-s3] .se-c .s3-p,.s3-ap .se-c .se-rt{display:none}[data-s3] .se-c .se-rt{letter-spacing:-.04em}.s3-mes{font-size:12.5px;gap:4px;grid-template-columns:58px repeat(6,minmax(0,1fr))}.s3-q{font-size:12px}[data-s3] .se-ejd-t{flex-wrap:wrap}[data-s3] .se-dato{grid-template-columns:1fr!important;gap:2px}.s3-col{height:40px}}`;
  document.head.appendChild(st);
  window._s3T = T;
})();
