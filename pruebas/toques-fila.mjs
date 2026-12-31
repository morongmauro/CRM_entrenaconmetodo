// Toques, la fila corta: lo principal en la celda, el resto en la ventana al
// pararse encima (nada se pierde), «Filas completas», y el teléfono con todo.
//   TAILWIND_CSS=… NODE_PATH=… node pruebas/toques-fila.mjs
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

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const HOY = iso(new Date());
const mas = (f, n) => { const [y, m, d] = f.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() + n); return iso(x); };
const LETRA = (f) => ['L', 'M', 'X', 'J', 'V', 'S', 'D'][(new Date(f + 'T12:00:00').getDay() + 6) % 7];


// (Base: la de toques.mjs.) Cinco clientes, cada uno con un caso:
//   Ana (c0): dejó una nota al terminar; hoy le mandaste el seguimiento y le
//     respondiste → verde, y es UN toque (un día), no dos.
//   Carlos (c1): te escribió ayer en la app y no le respondiste → rojo, le debes respuesta.
//   Lucía (c2): su último toque fue hace 20 días → rojo, frío.
//   Sofía (c5): todo al día → «Nada pendiente».
//   Marta (c4): seguimiento hace 10 días → amarillo, enfriándose.
//   Sofía (c5): seguimiento 4 días seguidos → amarillo, mucho.
function tablasBase() {
  const cli = (id, nombre, tel, extra = {}) => ({ id, user_id: 'coach-1', nombre, estado: 'activo', fecha_inicio: mas(HOY, -100), telefono: tel, created_at: '2026-01-01T00:00:00Z', ...extra });
  const clientes = [
    cli('c0', 'Ana Pérez', '+57 300 000 0001', { mealtracker_id: '11111111-1111-1111-1111-111111111111' }),
    cli('c1', 'Carlos Ruiz', '+57 300 000 0002'),
    cli('c2', 'Lucía Gómez', '+57 300 000 0003'),
    cli('c4', 'Marta Díaz', '+57 300 000 0004'),
    cli('c5', 'Sofía Mora', '+57 300 000 0005'),
    cli('c3', 'Pedro Viejo', '+57 300 000 0006', { estado: 'inactivo' }),
  ];
  const msj = (id, c, f) => ({ id, user_id: 'coach-1', cliente_id: c, fecha: f, created_at: f + 'T00:01:00Z', origen: 'seguimiento', titulo: 'Seguimiento', texto: 'Hola' });
  return {
    clientes,
    sesiones: [
      { id: 's0', cliente_id: 'c0', rutina_id: 'r1', fecha: HOY, estado: 'completada', origen: 'cliente', notas_cliente: 'Hoy me sentí con mucha energía' },
      { id: 's1', cliente_id: 'c4', rutina_id: 'r1', fecha: HOY, estado: 'completada', origen: 'cliente' },
    ],
    rutinas: [{ id: 'r1', nombre: 'Tren superior' }], fases: [],
    notas_entreno: [{ id: 'n1', cliente_id: 'c1', fecha: mas(HOY, -1), created_at: mas(HOY, -1) + 'T10:00:00Z', texto: 'Me duele la rodilla', leida_en: null }],
    respuestas_coach: [{ id: 'r0', cliente_id: 'c0', created_at: HOY + 'T12:00:00Z', texto: 'Bien' }],
    comentarios_coach: [], videos_tecnica: [], toques_cliente: [], toques_semana: [], notas_cliente: [], toques_marcas: [],
    seguimiento_mensajes: [msj('m1', 'c2', mas(HOY, -20)), msj('m2', 'c4', mas(HOY, -10)), msj('m3', 'c0', HOY), ...[0, 1, 2, 3].map(k => msj('ms' + k, 'c5', mas(HOY, -k)))],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro', mealtracker_app_url: 'https://mt.prueba', mealtracker_coach_password: 'x' }],
    seguimientos: [], seguimiento_pedidos: [], pagos: [], pendientes: [], mediciones_corporales: [],
    encuesta_app: [], metas_historial: [], ia_uso: [], push_pago_log: [], ausencias: [],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}
// Ana (c0): leyó «Las cinco capacidades» → sugerida la primera de Nutrición («Cuánto de cada macro»; antes «Cómo crece el músculo»).
// Carlos (c1): le enviaste «Cuándo subir el peso» hace 4 días y no la abre → Recordar.
// Lucía (c2): le enviaste «Dormir mejor» hace 2 días y la leyó ayer → esperando respuesta.
function tablas() {
  const T = tablasBase();
  T.capsulas_pedidas = [
    { id: 'k1', user_id: 'coach-1', cliente_id: 'c1', capsula_id: 'ent-04-subir-peso', capsula_titulo: 'Cuándo subir el peso', pregunta: '¿en qué ejercicio?', enviada_en: mas(HOY, -4) + 'T10:00:00Z', recordada_en: null, respondio_en: null, respuesta: null },
    { id: 'k2', user_id: 'coach-1', cliente_id: 'c2', capsula_id: 'bie-10-dormir-mejor', capsula_titulo: 'Dormir mejor con lo que tienes', pregunta: '¿qué hábito?', enviada_en: mas(HOY, -2) + 'T10:00:00Z', recordada_en: null, respondio_en: null, respuesta: null },
  ];
  return T;
}
const LECTURAS = [
  { client_name: 'Ana Pérez', source: 'capsula', section_key: 'cap:ent-01-capacidades', last_at: `${mas(HOY, -3)}T10:00:00Z` },
  { client_name: 'lucia gomez', source: 'capsula', section_key: 'cap:bie-10-dormir-mejor', last_at: `${mas(HOY, -1)}T10:00:00Z` },
  // Carlos abrió la que le enviaste y llegó a la mitad (el centro guarda los hitos).
  { client_name: 'Carlos Ruiz', source: 'avance', section_key: 'cap:ent-04-subir-peso#0', last_at: `${mas(HOY, -2)}T10:00:00Z` },
  { client_name: 'Carlos Ruiz', source: 'avance', section_key: 'cap:ent-04-subir-peso#25', last_at: `${mas(HOY, -2)}T10:01:00Z` },
  { client_name: 'Carlos Ruiz', source: 'avance', section_key: 'cap:ent-04-subir-peso#50', last_at: `${mas(HOY, -2)}T10:02:00Z` },
  // Lucía falló la pregunta de la mitad de «Dormir mejor».
  { client_name: 'lucia gomez', source: 'quiz', section_key: 'cap:bie-10-dormir-mejor#q2', section_label: 'falló · Cancela el entreno por una mala noche', last_at: `${mas(HOY, -1)}T10:05:00Z` },
];
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const PUSH = [];
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };
async function abrir(ancho, alto) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await ctx.addInitScript((t) => { window.ABIERTOS = []; window.open = (u) => { window.ABIERTOS.push(String(u)); return null; }; window.TABLAS_FALSAS = t; }, tablas());
  await p.route('**/*', (ruta) => {
    const u = ruta.request().url();
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
    if (u.includes('/rest/v1/reading_state')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify(LECTURAS) });
    if (u.startsWith('https://mt.prueba/api/push-send')) { try { PUSH.push(JSON.parse(ruta.request().postData() || '{}')); } catch (e) { /* nada */ } return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, sent: 1 }) }); }
    if (u.startsWith('https://mt.prueba/api/coach-auth')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ token: 't', expiresAt: Date.now() + 3600e3 }) });
    if (u.startsWith('https://mt.prueba/api/coach-data')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, uso: [], clients: [], reminders: [] }) });
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(800);
  return { ctx, p, errores };
}

const { ctx, p, errores } = await abrir(1900, 1000);
await p.evaluate(() => navigate('toques')); await p.locator('[data-tq-tabla]').waitFor({ timeout: 15000 }); await p.waitForTimeout(2500);
const fila = (n) => p.locator('tr[data-tq-cliente]').nth(n), celda = (n, k) => fila(n).locator(`td[data-tq-k="${k}"]`);
const alto = await p.locator('tr[data-tq-cliente]').evaluateAll(l => l.map(x => Math.round(x.getBoundingClientRect().height)));
ok('cada fila cabe en 175 px (antes, unas 350)', Math.max(...alto) <= 175, alto.join());
ok('la tabla cabe sin deslizar de lado', await p.locator('[data-tq-tabla]').evaluate(e => e.scrollWidth <= e.clientWidth + 1), await p.locator('[data-tq-tabla]').evaluate(e => `${e.scrollWidth} ${e.clientWidth}`));
ok('en la celda no salen los temas, la semana sí', !(await celda(0, 'entreno').innerText()).includes('Adherencia') && /Tocar|✓/.test(await celda(0, 'entreno').innerText()));
const caja = p.locator('.vi-caja');
const abre = async (n, k) => { await p.mouse.move(5, 5); await p.waitForTimeout(250); await celda(n, k).hover({ position: { x: 20, y: 12 } }); await p.waitForTimeout(420); return await caja.isVisible() ? (await caja.innerText()).replace(/\s+/g, ' ') : ''; };
let t = await abre(0, 'entreno');
ok('pararse en Entrenamiento abre la ventana con el resto', /^Entrenamiento \S+ .*Fuerza.*Adherencia.*Técnica.*Abrió su app/.test(t), t);
ok('…y sus botones', await caja.getByText('Gestionar').count() === 1 && await caja.getByText('Ver rutinas').count() === 1);
ok('no repite lo que ya dice la celda', !/Tocar/.test(t), t);
// Todo lo que sale con «Filas completas» está en la celda corta o en la ventana.
const falta = [];
for (const k of ['cliente', 'escribio', 'toques', 'entreno', 'comida', 'aprende', 'pendientes']) for (const n of [0, 3]) {
  const corta = (await celda(n, k).innerText()), v = await abre(n, k);
  await p.evaluate(() => tqfAlternar()); const larga = await celda(n, k).innerText(); await p.evaluate(() => tqfAlternar());
  const N = (x) => x.toLowerCase().replace(/[^a-záéíóúñ0-9]+/g, ' ');
  const tiene = new Set(N(`${corta} ${v}`).split(' '));
  const no = N(larga).split(' ').filter(w => w.length > 3 && !tiene.has(w) && !['pedir', 'falta', 'auto'].includes(w)); if (no.length) falta.push(`${k}${n}: ${[...new Set(no)].join(' ')}`);
}
ok('nada se perdió: lo de la fila completa está en la celda o en la ventana', !falta.length, falta.join(' | '));
t = await abre(0, 'toques');
await caja.getByText('Esta semana no').click(); await p.waitForTimeout(900);
ok('los botones de la ventana funcionan («Esta semana no»)', /Esta semana no/.test(await celda(0, 'toques').innerText()) || await p.locator('[data-tq-nhf-deshacer]').count() > 0);
await p.mouse.move(5, 5); await p.waitForTimeout(400); ok('al salir se cierra', !(await caja.isVisible()));
await p.locator('[data-tq-completas]').click(); await p.waitForTimeout(200);
ok('«Filas completas» muestra todo en la fila y se recuerda', (await celda(0, 'entreno').innerText()).includes('Adherencia') && await p.evaluate(() => localStorage.getItem('crm:toques-completas')) === '1');
ok('…y ahí no sale la ventana', await abre(1, 'entreno') === '');
await p.locator('[data-tq-completas]').click(); await p.waitForTimeout(200);
await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(400);
ok('en el teléfono sale todo, sin ventana', (await celda(0, 'entreno').innerText()).includes('Adherencia') && !(await p.locator('.tq-res').first().isVisible()));
ok('sin errores', !errores.length, errores.join(' | '));
await ctx.close(); await b.close(); servidor.close();
console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0);
