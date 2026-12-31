// =====================================================
// COPIA DE TRABAJO · por qué el CRM abre al instante
//
// Antes cada clic le hacía a la base entre 100 y 200 preguntas parecidas (la
// misma tabla con otras fechas), y la pantalla esperaba 4 segundos al abrir y
// 2 por cliente. Ahora el navegador guarda una copia de las tablas de trabajo
// y contesta él mismo. La base solo dice qué cambió:
//  · se muestra la copia ya; por detrás se comprueba lo de ese cliente (o lo de
//    las últimas semanas) y, si cambió, la pantalla se pone al día sola;
//  · al guardar algo, esa tabla se vuelve a leer ANTES de mostrarse: nunca ves
//    viejo lo que acabas de cambiar;
//  · las series y los ejercicios de cada rutina (lo más pesado) se traen por
//    entreno y por rutina, solo los que hacen falta;
//  · clientes, pagos y ajustes NO van aquí: con ellos se cobra (ver memoria.js).
//
// Contesta solo lo que sabe contestar igual que la base. Cualquier pregunta
// rara (otro filtro, una columna que no existe, un conteo) sigue yendo a la base.
// Se borra al cerrar sesión y a los 14 días sin abrirlo. La usa memoria.js.
// =====================================================
(function () {
  const PAGINA = 1000, TOPE_FILAS = 12000, GUARDADA_MS = 14 * 86400000, DIA = 86400000;
  // Tabla → cada cuánto se comprueba entera (ms) y, si es larga, su fecha: así
  // se comprueban solo las últimas 7 semanas.
  const F = 'fecha', T = {};
  const pon = (ms, col, ...ts) => ts.forEach(t => { T[t] = { t, ms, col, filas: null, en: 0, lleno: 0, r: 0, sucia: 0, parte: new Map(), p: null, pp: new Map(), no: false }; });
  pon(45000, F, 'sesiones', 'actividades', 'evento_registros', 'mediciones_corporales', 'fotos_progreso', 'notas_entreno', 'seguimiento_mensajes');
  pon(45000, null, 'fases', 'rutinas', 'eventos', 'notas_cliente', 'comentarios_coach', 'respuestas_coach', 'toques_cliente', 'toques_marcas', 'toques_temas', 'toques_semana',
    'metas_historial', 'rutina_movimientos', 'rutina_extras', 'rutina_dias_quitados', 'cambios_ejercicio', 'pendientes', 'videos_tecnica', 'ausencias', 'bienestar',
    'capsulas_pedidas', 'pedidos_cliente', 'seguimiento_pedidos', 'seguimientos', 'ejercicios_no_sirven');
  pon(900000, null, 'ejercicios', 'actividades_catalogo', 'musculos', 'trainerize_resumen');
  const SIN_ID = new Set(['trainerize_resumen', 'actividades_catalogo', 'musculos']);
  // Lo pesado, por trozos: cada entreno sus series, cada rutina sus ejercicios.
  const K = { series_log: { de: 'sesion_id', por: 30 }, rutina_ejercicios: { de: 'rutina_id', por: 60 } };
  for (const t in K) Object.assign(K[t], { t, m: new Map(), sucia: 0, no: false });
  // tabla incrustada → por qué columna se une.
  const UNE = { rutinas: 'rutina_id', ejercicios: 'ejercicio_id', eventos: 'evento_id', fases: 'fase_id' };

  let base = null, novedad = () => {}, reloj = 0, usuario = '', cab = null, dir = '', vueltas = 0;
  class Fuera extends Error {}
  const fuera = (q) => { throw new Fuera(q); };

  // ── Guardado en el navegador ──────────────────────────────────────────
  let db = null; const porGuardar = new Map(); let tG = null;
  const abierta = new Promise((ok) => {
    try {
      const q = indexedDB.open('crm-copia', 1);
      q.onupgradeneeded = () => { q.result.createObjectStore('tablas'); q.result.createObjectStore('trozos'); };
      q.onsuccess = () => { db = q.result; db.onversionchange = () => { db.close(); db = null; }; ok(); }; q.onerror = () => ok(); q.onblocked = () => ok();
    } catch (e) { ok(); }
    setTimeout(ok, 600);
  });
  let leida = null;
  function leerGuardada() {
    return (leida = leida || abierta.then(() => new Promise((ok) => {
      if (!db) return ok(); setTimeout(ok, 1500);
      const quien = usuario, s = db.transaction('tablas').objectStore('tablas'), ks = s.getAllKeys(), vs = s.getAll();
      vs.onerror = () => ok();
      vs.onsuccess = () => {
        ks.result.forEach((k, i) => {
          const [q, t] = String(k).split('|'), v = vs.result[i], x = T[t];
          if (q !== quien || !x || Date.now() - v.en > GUARDADA_MS) { porGuardar.set('tablas|' + k, null); return; }
          if (!x.filas && !x.sucia) { x.filas = v.filas; x.lleno = v.lleno; x.r = 1; x.en = Date.now(); x.deAntes = true; }
        });
        ok();
      };
    })).catch(() => {}));
  }
  const guardar = (almacen, k, v) => { porGuardar.set(almacen + '|' + usuario + '|' + k, v); if (!tG) tG = setTimeout(bajar, 1500); };
  function bajar() {
    clearTimeout(tG); tG = null; if (!db || !porGuardar.size) return;
    try {
      const tx = db.transaction(['tablas', 'trozos'], 'readwrite');
      for (const [k, v] of porGuardar) { const i = k.indexOf('|'), s = tx.objectStore(k.slice(0, i)), c = k.slice(i + 1); if (v === null) s.delete(c); else s.put(typeof v === 'function' ? v() : v, c); }
    } catch (e) { /* sin guardado: solo se pierde la rapidez de la próxima vez */ }
    porGuardar.clear();
  }
  const guardarTabla = (x) => guardar('tablas', x.t, () => ({ en: Date.now(), lleno: x.lleno, filas: x.filas }));

  // ── Traer de la base ──────────────────────────────────────────────────
  async function pedir(tabla, q, cuenta) {
    const h = { ...cab, accept: 'application/json' }; if (cuenta) h.prefer = 'count=exact';
    // Con tope: una lectura que nunca contesta dejaba esperando a todas las de su tabla.
    const r = await base(`${dir}${tabla}?${q}`, { headers: h, signal: AbortSignal.timeout(25000) });
    if (!r.ok) { const e = new Error(tabla + ' ' + r.status); e.status = r.status; throw e; }
    return { filas: await r.json(), total: Number(((r.headers.get('content-range') || '').split('/')[1])) || null };
  }
  async function todas(tabla, filtro) {
    const o = SIN_ID.has(tabla) ? '' : '&order=id.asc', u = (n) => `select=*${filtro ? '&' + filtro : ''}${o}&limit=${PAGINA}&offset=${n * PAGINA}`;
    const a = await pedir(tabla, u(0), true);
    if (a.filas.length < PAGINA) return a.filas;
    if (SIN_ID.has(tabla) || (a.total || 0) > TOPE_FILAS) { const e = new Error('larga'); e.larga = true; throw e; }
    if (a.total) { const n = Math.ceil(a.total / PAGINA), r = await Promise.all([...Array(n - 1)].map((_, i) => pedir(tabla, u(i + 1)))); return a.filas.concat(...r.map(x => x.filas)); }
    for (let n = 1; ; n++) { const b = await pedir(tabla, u(n)); a.filas.push(...b.filas); if (b.filas.length < PAGINA) return a.filas; if (a.filas.length > TOPE_FILAS) { const e = new Error('larga'); e.larga = true; throw e; } }
  }
  const clave = (f) => f.id || JSON.stringify(f);
  // Como las devuelve la base sin pedir orden: según se fueron creando.
  const nacio = (a, b) => { const x = a.created_at || a.creado_en || '', y = b.created_at || b.creado_en || ''; return x < y ? -1 : x > y ? 1 : 0; };
  const ordenar = (l) => l.sort(nacio);
  // Cambia por `nuevas` las filas que cumplen `toca`. Dice si algo cambió.
  function mezclar(x, nuevas, toca) {
    const antes = new Map(), quedan = [], ids = new Set(nuevas.map(clave));
    (x.filas || []).forEach(f => { if (toca(f)) antes.set(clave(f), f); else if (!ids.has(clave(f))) quedan.push(f); else antes.set(clave(f), f); });
    let cambio = antes.size !== nuevas.length;
    const van = nuevas.map(f => { const v = antes.get(clave(f)); if (v && JSON.stringify(v) === JSON.stringify(f)) return v; cambio = true; return f; });
    if (cambio) x.filas = ordenar(quedan.concat(van));
    return cambio;
  }
  // Una lectura a la vez por tabla (o por cliente dentro de ella). Si guardaste
  // algo mientras venía, se vuelve a leer.
  async function traer(x, cli) {
    const cola = cli ? x.pp : null, ya = cli ? cola.get(cli) : x.p; if (ya) return ya;
    const p = (async () => {
      for (let i = 0; i < 6; i++) {
        const r0 = ++reloj, quien = usuario, hoy = Date.now();
        const larga = !cli && x.col && x.filas && x.filas.length >= PAGINA && x.r > x.sucia && hoy - x.lleno < 6 * 3600000;
        const desde = larga ? new Date(hoy - 49 * DIA).toISOString().slice(0, 10) : null;
        const filas = await todas(x.t, cli ? `cliente_id=eq.${cli}` : larga ? `${x.col}=gte.${desde}` : '');
        if (quien !== usuario) return false;
        if (x.sucia > r0) continue;
        const nueva = !x.filas, cambio = mezclar(x, filas, cli ? (f) => f.cliente_id === cli : larga ? (f) => String(f[x.col] || '') >= desde : () => true);
        if (!x.filas) x.filas = [];
        if (cli) x.parte.set(cli, { r: r0, en: Date.now() }); else { x.r = r0; x.en = Date.now(); if (!larga) x.lleno = Date.now(); }
        if (cambio || !cli) guardarTabla(x);
        return cambio && !nueva;
      }
      return false;
    })().finally(() => { if (cli) cola.delete(cli); else x.p = null; });
    if (cli) cola.set(cli, p); else x.p = p;
    return p;
  }
  const limpia = (x, cli) => x.filas && Math.max(x.r, cli && x.parte.has(cli) ? x.parte.get(cli).r : 0) > x.sucia;
  const falla = (x) => (e) => { if (e && (e.larga || e.status === 404 || e.status === 400)) x.no = true; throw e; };
  const callada = (x, cli) => { traer(x, cli).then(c => { if (c) novedad(); }).catch(e => { if (e && e.larga) x.no = true; }); };
  async function alDia(x, cli) {
    if (x.no) fuera('no');
    if (!limpia(x, cli)) {
      // Lo de un cliente recién cambiado: se lee lo suyo, no la tabla entera.
      if (x.filas && cli) await traer(x, cli).catch(falla(x)); else await traer(x).catch(falla(x));
      if (!limpia(x, cli)) fuera('sucia');
      return;
    }
    const en = Math.max(x.en, cli && x.parte.has(cli) ? x.parte.get(cli).en : 0), edad = Date.now() - en;
    if (cli && x.ms < 900000) { if (edad > 15000 && !x.p) callada(x, cli); } else if (edad > x.ms) callada(x);
  }

  // ── Lo pesado, por trozos ─────────────────────────────────────────────
  const enMano = new Map();   // trozo → la lectura que lo trae
  async function trozos(k, ids) {
    const falta = ids.filter(id => { const v = k.m.get(id); return !v || v.r <= k.sucia; });
    // Primero, lo que quedó guardado de otro día.
    const guardados = falta.filter(id => !k.m.has(id) && !k.sucia);
    if (guardados.length && db) await new Promise((ok) => {
      const s = db.transaction('trozos').objectStore('trozos'); let n = guardados.length; const ya = () => { if (!--n) ok(); }; setTimeout(ok, 1500);
      guardados.forEach(id => { const q = s.get(`${usuario}|${k.t}|${id}`); q.onsuccess = () => { const v = q.result; if (v && Date.now() - v.en < 30 * DIA && !k.m.has(id) && !k.sucia) k.m.set(id, { filas: v.filas, en: v.en, r: 1 }); ya(); }; q.onerror = ya; });
    }).catch(() => {});
    await traerTrozos(k, falta.filter(id => { const v = k.m.get(id); return !v || v.r <= k.sucia; }));
    // Un entreno de estos días puede seguir cambiando; uno viejo, casi nunca.
    const ses = k.t === 'series_log' ? new Map((T.sesiones.filas || []).map(s => [s.id, s.fecha])) : null, corte = new Date(Date.now() - 9 * DIA).toISOString().slice(0, 10);
    const viejos = ids.filter(id => { const v = k.m.get(id); return v && Date.now() - v.en > (ses && !(ses.get(id) < corte) ? 20000 : ses ? 7 * DIA : 300000); });
    if (viejos.length) traerTrozos(k, viejos).then(c => { if (c) novedad(); }).catch(() => {});
  }
  async function traerTrozos(k, ids) {
    const espero = new Set(), pido = [];
    ids.forEach(id => { const p = enMano.get(k.t + id); if (p) espero.add(p); else pido.push(id); });
    for (let i = 0; i < pido.length; i += k.por) {
      const g = pido.slice(i, i + k.por), p = grupo(k, g).finally(() => g.forEach(id => { if (enMano.get(k.t + id) === p) enMano.delete(k.t + id); }));
      g.forEach(id => enMano.set(k.t + id, p)); espero.add(p);
    }
    return (await Promise.all([...espero])).some(Boolean);
  }
  async function grupo(k, ids) {
    const r0 = ++reloj, quien = usuario;
    let filas;
    if (ids.length > 1) {
      filas = (await pedir(k.t, `select=*&${k.de}=in.(${ids.join(',')})&order=id.asc&limit=${PAGINA}`)).filas;
      if (filas.length >= PAGINA) { const m = ids.length >> 1; return (await Promise.all([grupo(k, ids.slice(0, m)), grupo(k, ids.slice(m))])).some(Boolean); }
    } else filas = await todas(k.t, `${k.de}=eq.${ids[0]}`);
    if (quien !== usuario) return false;
    if (k.sucia > r0) return grupo(k, ids);
    const por = new Map(ids.map(id => [id, []])); filas.forEach(f => { const l = por.get(f[k.de]); if (l) l.push(f); });
    let cambio = false;
    por.forEach((l, id) => { ordenar(l); const v = k.m.get(id), igual = v && JSON.stringify(v.filas) === JSON.stringify(l); if (v && !igual) cambio = true; k.m.set(id, { filas: igual ? v.filas : l, en: Date.now(), r: r0 }); guardar('trozos', `${k.t}|${id}`, { en: Date.now(), filas: l }); });
    return cambio;
  }

  // ── Contestar como contesta la base ───────────────────────────────────
  const ES_DIA = /^\d{4}-\d{2}-\d{2}$/, ES_HORA = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:/, ES_UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
  const conZona = (s) => (ES_DIA.test(s) || /(Z|[+-]\d{2}(:?\d{2})?)$/.test(s) ? s : s + 'Z');
  function contra(v, x) {   // -1, 0, 1 entre el valor de la fila y el del filtro
    if (typeof v === 'number') { const n = Number(x); if (!Number.isFinite(n)) fuera('número'); return v < n ? -1 : v > n ? 1 : 0; }
    if (typeof v !== 'string') fuera('tipo');
    if (ES_DIA.test(v)) { if (!/^\d{4}-\d{2}-\d{2}/.test(x)) fuera('fecha'); const y = x.slice(0, 10); return v < y ? -1 : v > y ? 1 : 0; }
    if (ES_HORA.test(v)) { const a = Date.parse(v), b = Date.parse(conZona(x)); if (!Number.isFinite(a) || !Number.isFinite(b)) fuera('hora'); return a < b ? -1 : a > b ? 1 : 0; }
    if (/^[\d:-]+$/.test(v) && /^[\d:-]+$/.test(x)) return v < x ? -1 : v > x ? 1 : 0;
    return fuera('texto');
  }
  const igual = (v, x) => (v == null ? false : typeof v === 'string' ? (ES_DIA.test(v) || ES_HORA.test(v) ? contra(v, x) === 0 : v === x) : typeof v === 'object' ? fuera('objeto') : String(v) === x || (typeof v === 'number' && v === Number(x)));
  function listaDe(s) {
    if (!/^\(.*\)$/s.test(s)) fuera('in'); s = s.slice(1, -1); const r = []; if (!s) return r;
    const re = /"((?:[^"\\]|\\.)*)"(?:,|$)|([^,]*)(?:,|$)/gy; let m;
    while (re.lastIndex < s.length && (m = re.exec(s))) r.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : m[2]);
    return r;
  }
  function filtro(col, txt) {
    let no = false; if (txt.startsWith('not.')) { no = true; txt = txt.slice(4); }
    const i = txt.indexOf('.'), op = txt.slice(0, i), x = txt.slice(i + 1); let f;
    if (op === 'eq') f = (v) => igual(v, x);
    else if (op === 'neq') f = (v) => v != null && !igual(v, x);
    else if (op === 'in') { const l = listaDe(x), s = new Set(l), simple = l.every(y => ES_UUID.test(y)); f = simple ? (v) => s.has(v) : (v) => l.some(y => igual(v, y)); }
    else if (op === 'is') { if (!['null', 'true', 'false'].includes(x)) fuera('is'); f = (v) => (x === 'null' ? v == null : v === (x === 'true')); }
    else if (['gt', 'gte', 'lt', 'lte'].includes(op)) f = (v) => { if (v == null) return false; const c = contra(v, x); return op === 'gt' ? c > 0 : op === 'gte' ? c >= 0 : op === 'lt' ? c < 0 : c <= 0; };
    else if (op === 'like') { const re = new RegExp('^' + x.split(/[*%]/).map(y => y.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/_/g, '.')).join('[^]*') + '$'); f = (v) => typeof v === 'string' && re.test(v); }
    else fuera('filtro ' + op);
    // Con un vacío, «no es igual a…» tampoco se cumple (así es SQL); «no es vacío» sí se contesta.
    return { col, op, x, no, pasa: no ? (r) => (op !== 'is' && r[col] == null ? false : !f(r[col])) : (r) => f(r[col]) };
  }
  function comparador(orden) {
    const cs = orden.split(',').map(s => { const [c, ...m] = s.split('.'); if (!/^[a-z_0-9]+$/.test(c)) fuera('orden'); const d = m.includes('desc'); return { c, d, nulos: m.includes('nullsfirst') ? true : m.includes('nullslast') ? false : d }; });
    // De qué está hecha cada columna se mira una vez, no en cada comparación. Las
    // fechas, las horas (la base las da todas en +00:00) y los códigos se ordenan
    // como texto; un texto cualquiera no: eso lo ordena la base, con sus tildes.
    const sirve = (v) => typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && (/^[\d:-]+$/.test(v) || (ES_HORA.test(v) && v.endsWith('+00:00')) || ES_UUID.test(v) || /^[a-z]+$/.test(v)));
    return {
      cols: cs.map(x => x.c),
      ordenar(l) {
        for (const { c } of cs) { let tipo = null; for (const f of l) { const v = f[c]; if (v == null) continue; if (!sirve(v) || (tipo && typeof v !== tipo)) fuera('orden de texto'); tipo = typeof v; } }
        return l.sort((a, b) => { for (const { c, d, nulos } of cs) { const x = a[c], y = b[c]; if (x === y) continue; if (x == null || y == null) { if (x == null && y == null) continue; return (x == null) === nulos ? -1 : 1; } return (x < y ? -1 : 1) * (d ? -1 : 1); } return 0; });
      },
    };
  }
  // «id,fecha,rutinas(nombre)» → columnas y tablas unidas.
  function columnas(sel) {
    const r = { todo: false, cols: [], une: [] }; let n = 0, a = '';
    const mete = (s) => {
      s = s.trim(); if (!s) return; const m = s.match(/^([a-z_0-9]+)\((.*)\)$/s);
      if (m) { if (!UNE[m[1]]) fuera('unión ' + m[1]); const d = columnas(m[2]); if (d.une.length) fuera('unión doble'); r.une.push({ t: m[1], ...d }); } else if (s === '*') r.todo = true; else if (/^[a-z_0-9]+$/.test(s)) r.cols.push(s); else fuera('columna ' + s);
    };
    for (const c of sel) { if (c === '(') n++; if (c === ')') n--; if (c === ',' && !n) { mete(a); a = ''; } else a += c; } mete(a);
    return r;
  }
  const recorta = (f, s) => { if (s.todo && !s.une.length) return f; const o = s.todo ? { ...f } : {}; if (!s.todo) for (const c of s.cols) o[c] = f[c]; return o; };

  async function contestar(url) {
    const u = new URL(url), tabla = u.pathname.split('/').pop(), x = T[tabla], k = K[tabla];
    if ((!x && !k) || (x || k).no) return null;
    let sel = '*', orden = null, lim = Infinity, salto = 0; const fs = [];
    for (const [c, v] of u.searchParams) {
      if (c === 'select') sel = v; else if (c === 'order') orden = v; else if (c === 'limit') lim = Number(v); else if (c === 'offset') salto = Number(v);
      else if (/^[a-z_0-9]+$/.test(c) && !['or', 'and', 'columns', 'on_conflict'].includes(c)) fs.push(filtro(c, v)); else fuera(c);
    }
    const s = columnas(sel.replace(/\s+/g, '')), cmp = orden ? comparador(orden) : null;
    let filas;
    if (k) {
      const f = fs.find(q => q.col === k.de && !q.no && (q.op === 'in' || q.op === 'eq')); if (!f) return null;
      const ids = [...new Set(f.op === 'in' ? listaDe(f.x) : [f.x])]; if (!ids.every(i => ES_UUID.test(i))) return null;
      await trozos(k, ids); filas = ids.flatMap(id => k.m.get(id).filas);
    } else {
      const f = fs.find(q => q.col === 'cliente_id' && q.op === 'eq' && !q.no);
      await alDia(x, f && ES_UUID.test(f.x) ? f.x : null); filas = x.filas;
    }
    for (const y of s.une) await alDia(T[y.t], null);
    // Una columna que esta copia no conoce: que responda la base (y su error, si lo hay).
    const usa = [...s.cols, ...fs.map(q => q.col), ...(cmp ? cmp.cols : []), ...s.une.map(y => UNE[y.t])];
    if (usa.length && filas.length && usa.some(c => !(c in filas[0]))) return null;
    // Tabla vacía: la base confirma una vez que esas columnas existen.
    if (usa.length && !filas.length && !k) { const f = `${tabla}|${usa.join()}`; if (!vistas.has(f)) { await pedir(tabla, u.search.slice(1)); vistas.add(f); try { localStorage.setItem('crm:columnas', JSON.stringify([...vistas].slice(-400))); } catch (e) { /* sin guardado */ } } }
    let r = filas.filter(f => fs.every(q => q.pasa(f)));
    if (cmp) r = cmp.ordenar(r);
    if (salto || lim !== Infinity) r = r.slice(salto, salto + lim);
    if (s.une.length) {
      const idx = s.une.map(y => { const m = new Map(T[y.t].filas.map(f => [f.id, f])), una = T[y.t].filas[0]; if (una && y.cols.some(c => !(c in una))) fuera('columna'); return [y, m]; });
      r = r.map(f => { const o = recorta(f, s); idx.forEach(([y, m]) => { const id = f[UNE[y.t]], g = id == null ? null : m.get(id); if (id != null && !g) fuera('sin pareja'); o[y.t] = g ? recorta(g, y) : null; }); return o; });
    } else if (!s.todo) r = r.map(f => recorta(f, s));
    vueltas++;
    return { ok: true, status: 200, statusText: 'OK', headers: [['content-type', 'application/json; charset=utf-8'], ['content-range', r.length ? `${salto}-${salto + r.length - 1}/*` : '*/*']], cuerpo: JSON.stringify(r) };
  }

  // Columnas que la base ya confirmó (no se borran nunca, así que se recuerda).
  const vistas = new Set((() => { try { return JSON.parse(localStorage.getItem('crm:columnas') || '[]'); } catch (e) { return []; } })());
  let precargada = false;
  function precargar() {
    if (precargada) return; precargada = true;
    // Lo que falta se trae ya, todo a la vez. Lo que estaba guardado se muestra, y
    // se comprueba un momento después: primero, que la pantalla aparezca.
    leerGuardada().then(() => {
      const xs = Object.values(T).filter(x => !x.no && !x.p);
      xs.filter(x => !x.filas).forEach(x => callada(x));
      setTimeout(() => xs.filter(x => x.deAntes && !x.p && !(x.ms >= 900000 && Date.now() - x.lleno < DIA / 4)).forEach(x => { x.deAntes = false; callada(x); }), 1300);
    });
  }
  window.copiaLocal = {
    iniciar(o) { base = o.base; novedad = o.novedad; },
    // null = que pregunte a la base como siempre.
    async responder(url, h, quien) {
      if (!quien || h.get('range') || h.get('prefer') || !/^(application\/json|\*\/\*)?$/.test(h.get('accept') || '') || (h.get('accept-profile') || 'public') !== 'public') return null;
      if (quien !== usuario) { if (usuario) this.olvidar(); usuario = quien; }
      cab = { apikey: h.get('apikey') || '', authorization: h.get('authorization') || '' }; dir = url.slice(0, url.indexOf('/rest/v1/') + 9);
      precargar();
      try { await leerGuardada(); return await contestar(url); } catch (e) { return null; }
    },
    // Se guardó algo en la tabla `t` (sin `t`: no se sabe en cuál, así que en todas).
    ensuciar(t) {
      reloj++;
      for (const n in T) if (!t || n === t) { T[n].sucia = reloj; if (usuario) guardar('tablas', n, null); }
      // Los trozos guardados se botan todos: no se sabe cuál cambió.
      for (const n in K) if (!t || n === t) { K[n].sucia = reloj; for (const c of [...porGuardar.keys()]) if (c.startsWith('trozos|')) porGuardar.delete(c); try { if (db) db.transaction('trozos', 'readwrite').objectStore('trozos').clear(); } catch (e) { /* sin guardado */ } }
    },
    olvidar() { usuario = ''; precargada = false; leida = null; reloj++; for (const n in T) Object.assign(T[n], { filas: null, en: 0, lleno: 0, r: 0, sucia: 0, parte: new Map(), p: null, pp: new Map(), no: false }); for (const n in K) Object.assign(K[n], { m: new Map(), sucia: 0, no: false }); porGuardar.clear(); try { if (db) { const tx = db.transaction(['tablas', 'trozos'], 'readwrite'); tx.objectStore('tablas').clear(); tx.objectStore('trozos').clear(); } } catch (e) { /* sin guardado */ } },
    ocupada: () => enMano.size > 0 || Object.values(T).some(x => x.p || x.pp.size),
    estado: () => ({ vueltas, tablas: Object.fromEntries(Object.values(T).map(x => [x.t, x.no ? 'no' : x.filas ? x.filas.length : null])) }),
  };
  window.addEventListener('pagehide', bajar);
  document.addEventListener('visibilitychange', () => { if (document.hidden) bajar(); });
})();
