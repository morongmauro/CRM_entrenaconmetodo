// Que el CRM no vuelva a ponerse lento: 40 clientes, con espera de red.
//  · abrir una sección o un cliente no pasa de N consultas;
//  · cuando termina de cargar, la página se queda quieta (sin ciclos);
//  · Toques no sigue leyendo cuando ya te fuiste, y un filtro no lee nada;
//  · Seguimiento abre en Entrenamiento y sale el aviso de versión nueva.
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/rapidez.mjs
import { createRequire } from 'module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const require_ = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require_('playwright')); }
catch { console.error('Falta playwright (npm i -D playwright, o NODE_PATH=…)'); process.exit(2); }

const RAIZ = path.join(import.meta.dirname, '..');
const CAPTURAS = path.join(import.meta.dirname, 'capturas');
fs.mkdirSync(CAPTURAS, { recursive: true });
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };
const servidor = http.createServer((req, res) => {
  let f = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (f === '/') f = '/index.html';
  const p = path.join(RAIZ, f);
  if (!p.startsWith(RAIZ) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => servidor.listen(0, r));
const BASE = `http://127.0.0.1:${servidor.address().port}`;
const tailwind = process.env.TAILWIND_CSS && fs.existsSync(process.env.TAILWIND_CSS) ? fs.readFileSync(process.env.TAILWIND_CSS, 'utf8') : '';
const falso = fs.readFileSync(path.join(import.meta.dirname, 'arnes', 'supabase-falso.js'), 'utf8');

const iso = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + n); return d.toISOString().slice(0, 10); };
const HOY = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.toISOString().slice(0, 10); })();
const hace = (n) => { const d = new Date(HOY + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const nota = (id, tipo, estado, texto, dias, extra = {}) => ({ id, user_id: 'coach-1', cliente_id: 'c0', tipo, estado, texto, fecha: hace(dias), created_at: hace(dias) + 'T15:30:00Z', ...extra });
let tablas = function () {
  const cap = (id, capsula_id, capsula_titulo, d, x = {}) => ({ id, user_id: 'coach-1', cliente_id: 'c0', capsula_id, capsula_titulo, enviada_en: hace(d) + 'T14:00:00Z', created_at: hace(d) + 'T14:00:00Z', ...x });
  const sesiones = [], series_log = [];
  [50, 43, 36, 29, 22, 15, 8].forEach((d, w) => { const f = hace(d); sesiones.push({ id: 's' + w, cliente_id: 'c0', fecha: f, estado: 'completada', rutina_id: d > 28 ? 'r0' : 'r1', fase_id: d > 28 ? 'f0' : 'f1', rpe: 7, rutinas: { nombre: 'Push' } }); ['e1', 'e2', 'e3'].forEach((e, k) => series_log.push({ id: e + w, sesion_id: 's' + w, ejercicio_id: e, serie_num: 1, peso: k === 2 ? 30 : 40 + k * 10 + w * 2.5, reps: 10, unidad: 'kg', completada: true, ejercicios: { nombre: 'Ejercicio ' + e } })); });
  return {
    clientes: [{ id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', sexo: 'F', objetivo: 'Bajar grasa', fecha_nacimiento: '1994-01-01', estatura_cm: 165, mealtracker_id: 'u-ana', monto: 280000, moneda: 'COP', dia_pago: 5, fecha_inicio: hace(120), created_at: hace(120) },
      { id: 'c1', user_id: 'coach-1', nombre: 'Bruno Díaz', estado: 'activo', fecha_inicio: hace(20), created_at: hace(20) }],
    seguimientos: [], pagos: [], pendientes: [], settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro', mealtracker_app_url: 'https://mt.prueba', mealtracker_coach_password: 'x' }],
    fases: [['f0', 'Ciclo 18', -56, 4], ['f1', 'Ciclo 19', -28, 6]].map(([id, nombre, d, semanas], orden) => ({ id, user_id: 'coach-1', cliente_id: 'c0', nombre, fecha_inicio: iso(d), semanas, orden, estado: id === 'f1' ? 'activa' : 'finalizada', visible_cliente: true })),
    rutinas: ['0', '1'].map(k => ({ id: 'r' + k, fase_id: 'f' + k, cliente_id: 'c0', user_id: 'coach-1', nombre: 'Push', dia_orden: 1, dias_semana: ['L'], archivada: false })),
    rutina_ejercicios: [], rutina_bloques: [], sesiones, series_log, ejercicios: [], eventos: [], evento_registros: [], actividades: [], actividades_catalogo: [], notas_entreno: [], comentarios_coach: [], videos_tecnica: [], cambios_ejercicio: [], rutina_movimientos: [], rutina_extras: [], rutina_dias_quitados: [], trainerize_resumen: [],
    ausencias: [{ id: 'a1', cliente_id: 'c0', desde: iso(-27), hasta: iso(-26), motivo: 'vacaciones', origen: 'cliente', anulada_en: null }],
    mediciones_corporales: [[100, 88, 24, 92, 104], [70, 86, 23, 90.5, 102], [40, 84, 21.5, null, null]].map(([d, peso, grasa_pct, cintura, cadera], i) => ({ id: 'm' + i, cliente_id: 'c0', fecha: hace(d), peso, grasa_pct, cintura, cadera, notas: i ? '' : 'Medición de inicio' })),
    fotos_progreso: [[100, 'frente'], [100, 'lado'], [40, 'frente']].map(([d, pose], i) => ({ id: 'ft' + i, cliente_id: 'c0', fecha: hace(d), pose, ruta: `c0/${i}.jpg` })),
    metas_historial: [{ id: 'mh1', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(100), kcal: 2100, proteina_g: 140, carbos_g: 220, grasas_g: 65, peso_kg: 88, grasa_pct: 24, origen: 'calculo', created_at: hace(100) + 'T10:00:00Z' }],
    notas_cliente: [nota('n1', 'pendiente', 'abierto', 'Mandarle ideas de desayuno sin huevo.', 10), nota('n2', 'fijo', 'abierto', 'No le gusta el pescado.', 60), nota('n3', 'viaje', 'abierto', 'Se va a la playa el puente.', 6, { desde: hace(-3), hasta: hace(-7) }), nota('n4', 'conversacion', 'cerrado', 'Se ve mejor en las fotos y la ropa le queda más floja.', 38), nota('n5', 'conversacion', 'cerrado', 'La rodilla le molesta en la sentadilla.', 4)],
    seguimiento_mensajes: [], seguimiento_pedidos: [{ id: 'sp1', cliente_id: 'c0', fecha: hace(8), tipo: 'comida', texto: 'Registrar los sábados', objetivo: {}, estado: 'pendiente', created_at: hace(8) }],
    capsulas_pedidas: [cap('k1', 'nut-07-cada-macro', 'Cuánto de cada macro', 14, { motivo: 'proteina', compromiso: 'Sumar un yogur al desayuno', compromiso_en: hace(12) + 'T10:00:00Z' }), cap('k2', 'ent-04-subir-peso', 'Cuándo subir el peso', 9, { duda: 'No me quedó claro: cuánto subir', duda_en: hace(5) + 'T10:00:00Z' }), cap('k3', 'nut-22-comer-fuera', 'Comer fuera de casa', 6), cap('k4', 'bie-27-semana-mala', 'Una semana mala', 30, { mensaje: 'Para cuando se complique la semana' })],
    toques_marcas: [], toques_cliente: [], comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
  };
};
// La comida de los dos ciclos: entre semana en su meta y corta de proteína; los
// fines de semana casi no registra y, cuando lo hace, se pasa.
function app(accion) {
  const history = {}, historyDetail = {}, month_days = {};
  for (let n = -56; n <= 6; n++) {
    const f = iso(n), d = ((n % 7) + 7) % 7; if (f > HOY || f === HOY) continue;
    if (n === -27 || n === -26) continue;
    if (d >= 5 && ![-23, -9].includes(n)) continue;
    if (n < -28 && d === 2) continue;
    const alto = d >= 5, p = alto ? 88 : n >= -7 ? 125 : 104, kcal = alto ? 2710 : n === -20 ? 1690 : 2090, c = alto ? 340 : 270, g = 68;
    history[f] = { kcal, p, c, g };
    historyDetail[f] = [
      { id: f + 'a', meal: 'desayuno', kcal: 450, p: 14, c: 60, g: 18, rawInput: 'arepa con café', items: [{ name: 'Arepa', kcal: 300, p: 8, c: 50, g: 8, fiber: 3, sugar: 0 }, { name: 'Café con leche', kcal: 150, p: 6, c: 10, g: 10, fiber: 0, sugar: 0 }] },
      { id: f + 'b', meal: 'almuerzo', kcal: 900, p: 50, c: 110, g: 25, rawInput: d === 0 ? 'receta: Bowl burrito de pollo' : 'pollo con arroz', items: [{ name: 'Pechuga de pollo', kcal: 300, p: 45, c: 0, g: 6, fiber: 0, sugar: 0 }, { name: 'Arroz blanco', kcal: 600, p: 5, c: 110, g: 2, fiber: 1, sugar: 0 }] },
      { id: f + 'c', meal: 'cena', kcal: kcal - 1350, p: p - 64, c: c - 170, g: g - 43, rawInput: 'pasta', items: [{ name: 'Pasta', kcal: kcal - 1550, p: p - 64, c: c - 200, g: g - 43, fiber: 3, sugar: 0 }, ...(alto || d >= 2 ? [{ name: 'Gaseosa', kcal: 200, p: 0, c: 50, g: 0, fiber: 0, sugar: 50 }] : [])] }];
    month_days[f] = { kcal, goal_kcal: 2100, s: 90, p, c, g, gp: 140, gc: 220, gg: 65, az: 0, fib: 7 };
  }
  if (accion === 'detail') return { client: { user_id: 'u-ana', name: 'Ana Pérez', data: { history, historyDetail, goals: { kcal: 2100, p: 140, c: 220, g: 65 }, favorites: [] } } };
  return { clients: [{ user_id: 'u-ana', name: 'Ana Pérez', updated_at: HOY, last_active: HOY, recent_days: Object.fromEntries(Object.entries(month_days).slice(-14).map(([f, d]) => [f, { ...d, goal_p: 140, goal_c: 220, goal_g: 65 }])), month_days }] };
}
const lect = (source, section_key, section_label, d) => ({ client_name: 'Ana Pérez', source, section_key, section_label, last_at: hace(d) + 'T20:00:00Z' });
const LECT = [lect('capsula', 'cap:nut-07-cada-macro', '', 13), lect('avance', 'cap:nut-07-cada-macro#75', '', 13), lect('quiz', 'cap:nut-07-cada-macro#q1', 'acertó', 13), lect('capsula', 'cap:ent-04-subir-peso', '', 6), lect('capsula', 'cap:bie-27-semana-mala', '', 27), lect('hub', 'programa', '', 45), lect('hub', 'app', '', 45), lect('guia', '1', '', 20)];

const LAT=Number(process.env.LAT??60),CPU=Number(process.env.CPU??4);
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };
async function abrir(ancho, alto) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: Number(process.env.ESCALA || 1) });
  const p = await ctx.newPage(), errores = [];
  p.on('pageerror', e => errores.push(e.message)); p.on('console', m => { if (m.type() === 'error' && /TypeError|ReferenceError/.test(m.text())) errores.push(m.text()); });
  p.on('dialog', d => d.accept());
  await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; }, tablas());
  const J = (x) => ({ contentType: 'application/json', body: JSON.stringify(x) });
  await p.route('**/*', (ruta) => {
    const u = ruta.request().url();
    // Sin leer por adelantado: aquí se cuenta lo que pide cada clic.
    if (u.includes('/calentar.js')) return ruta.fulfill({ contentType: 'text/javascript', body: '' });
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso.replace('Promise.resolve().then(ejecutar)', '(window.__q=(window.__q||0)+1,window.__v=(window.__v||0)+1,(window.__qs=window.__qs||[]).push(nombre),new Promise(r=>setTimeout(r,'+LAT+')).then(ejecutar).finally(()=>{window.__v--;}))') });
    if (u.startsWith('https://mt.prueba/api/coach-auth')) return ruta.fulfill(J({ token: 't', expiresAt: Date.now() + 3600e3 }));
    if (u.startsWith('https://mt.prueba/api/coach-data')) { const a = new URL(u).searchParams.get('action'); return ruta.fulfill(J(a === 'reminders' ? { reminders: [{ id: 'r1', text: 'Toca tu medición del mes: peso, % de grasa y fotos.', created_at: hace(12) + 'T10:00:00Z', done_at: null }] } : app(a))); }
    if (u.includes('/rest/v1/reading_state')) return ruta.fulfill(J(LECT));
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 }); await p.waitForTimeout(800);
  return { ctx, p, errores };
}


// 40 clientes con historia
const base = tablas; const N = 40;
function grandes() {
  const T = base(); const E = [];
  for (let e = 0; e < 200; e++) E.push({ id: 'e' + e, user_id: 'coach-1', nombre: 'Ejercicio ' + e, alias: 'Exercise ' + e, archivado: false, video_fuente: 'youtube', video_ref: 'abcdefghi' + String(e).padStart(2, '0') });
  T.ejercicios = E; T.series_log = T.series_log.map(x => ({ ...x }));
  for (let k = 1; k < N; k++) {
    const c = 'c' + k; const cl = { ...T.clientes[0], id: c, nombre: 'Cliente ' + String.fromCharCode(65 + k % 26) + k + ' Prueba', mealtracker_id: 'u' + k };
    const j = T.clientes.findIndex(x => x.id === c); if (j >= 0) T.clientes[j] = cl; else T.clientes.push(cl);
    for (const f of T.fases.filter(x => x.cliente_id === 'c0')) T.fases.push({ ...f, id: f.id + c, cliente_id: c });
    for (const r of ['0', '1']) for (const [q, nom, dia] of [['a', 'Push', 'L'], ['b', 'Lower', 'X'], ['d', 'Pull', 'V']]) {
      const id = 'r' + r + q + c; T.rutinas.push({ id, fase_id: 'f' + r + c, cliente_id: c, user_id: 'coach-1', nombre: nom, dia_orden: 1, dias_semana: [dia], archivada: false });
      for (let e = 0; e < 7; e++) T.rutina_ejercicios.push({ id: id + e, rutina_id: id, ejercicio_id: 'e' + ((k * 7 + e * 3 + (q.charCodeAt(0))) % 200), series: 3, reps: '8-10', orden: e, ejercicios: E[(k * 7 + e * 3 + q.charCodeAt(0)) % 200] });
    }
    for (let w = -8; w < 0; w++) for (const [q, d] of [['a', 0], ['b', 2], ['d', 4]]) {
      const sid = `s${c}${w}${q}`, f = iso(w * 7 + d); const r = (w < -4 ? 'r0' : 'r1') + q + c;
      T.sesiones.push({ id: sid, cliente_id: c, fecha: f, estado: 'completada', rutina_id: r, fase_id: (w < -4 ? 'f0' : 'f1') + c, rpe: 7, rutinas: { nombre: { a: 'Push', b: 'Lower', d: 'Pull' }[q] } });
      for (let e = 0; e < 7; e++) for (let n = 1; n <= 3; n++) { const ej = (k * 7 + e * 3 + q.charCodeAt(0)) % 200; T.series_log.push({ id: sid + e + n, sesion_id: sid, cliente_id: c, ejercicio_id: 'e' + ej, numero_serie: n, serie: n, peso_kg: 40 + w, reps: 8, completada: true, created_at: f + 'T18:00:00Z', ejercicios: { nombre: E[ej].nombre, alias: E[ej].alias } }); }
    }
  }
  return T;
}
tablas = grandes;

const { p, errores } = await abrir(1600, 950);
const quieta = async (max = 9000) => { const t = Date.now(); let q = -1, n = 0; while (Date.now() - t < max) { const x = await p.evaluate(() => __q + '|' + __v); if (x === q && x.endsWith('|0')) { if (++n >= 3) return true; } else n = 0; q = x; await p.waitForTimeout(150); } return false; };
const contar = async (f, max) => { await p.evaluate(() => { __q = 0; __qs = []; }); await p.evaluate(f); const s = await quieta(max); return [await p.evaluate(() => __q), s]; };
const movs = () => p.evaluate(async () => { let n = 0; const o = new MutationObserver(m => { n += m.length; }); o.observe(document.getElementById('view'), { childList: true, subtree: true, attributes: true, characterData: true }); await new Promise(r => setTimeout(r, 1500)); o.disconnect(); return n; });
await quieta();
let [n, q] = await contar(() => { navigate('toques'); }, 15000);
ok('Toques: carga y se queda quieto', q && n <= 90, n + ' consultas');
ok('Toques: llenó las celdas de los clientes', await p.evaluate(() => { const c = [...document.querySelectorAll('tr[data-tq-cliente] [data-tm-barra="entreno"] .tm-dato')]; return c.length >= 35 && c.every(x => x.innerText && x.innerText !== '…'); }));
[n] = await contar(() => { tqFiltro('g:toca'); }); ok('Toques: un filtro no vuelve a leer', n === 0, n + ' consultas'); await p.evaluate(() => { tqFiltro('todos'); });
[n, q] = await contar(() => { navigate('seguimiento'); }); ok('Seguimiento: abre en Entrenamiento, con Resumen al final', await p.evaluate(() => { const b = [...document.querySelectorAll('[data-st-tab-btn]')].map(x => x.dataset.stTabBtn); return b[0] === 'entreno' && b[b.length - 1] === 'resumen' && document.querySelector('[data-st-tab-btn].on').dataset.stTabBtn === 'entreno'; }));
[n, q] = await contar(() => { segIr('c5'); }); ok('Seguimiento: un cliente, menos de 130 consultas', q && n < 130, n + ' consultas');
let m = await movs(); ok('Seguimiento: al terminar, nada se mueve', m === 0, m + ' cambios');
for (const k of ['comida', 'composicion', 'aprendizaje', 'resumen']) { await p.evaluate((k) => { stTab(k); }, k); await quieta(5000); await p.waitForTimeout(500); m = await movs(); ok(`Seguimiento › ${k}: al terminar, nada se mueve`, m === 0, m + ' cambios'); }
await p.evaluate(() => { _tq.datos = null; _tp.S = {}; navigate('toques'); }); await p.waitForTimeout(500); await p.evaluate(() => { navigate('clientes'); }); await quieta(12000);
await p.evaluate(() => { __q = 0; }); await p.waitForTimeout(1500); n = await p.evaluate(() => __q); ok('Al salir de Toques, deja de leer', n <= 2, n + ' consultas');
await p.route(BASE + '/', async (r) => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace(/app\.js\?v=\w+/, 'app.js?v=otra') }); });
await p.evaluate(() => versionMirar()); ok('Versión nueva: sale el aviso con «Actualizar»', await p.locator('[data-version-nueva] button').isVisible());
ok('sin errores', !errores.length, errores.join(' | '));
await b.close(); servidor.close(); console.log(mal ? `\n${mal} MAL` : '\ntodo bien'); process.exit(mal ? 1 : 0);
