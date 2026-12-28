// node pruebas/arranque.mjs
// Ciclos: cuándo empieza y termina el de cada cliente, y el aviso cuando
// vence (pestaña «Ciclos» de Entrenamiento y aviso en Inicio).
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/ciclos.mjs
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


const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Una fase de `semanas` semanas que termina dentro de `terminaEn` días.
const fase = (id, cli, nombre, terminaEn, semanas, enviada) => ({ id, cliente_id: cli, user_id: 'coach-1', nombre, semanas, estado: enviada ? 'activa' : 'borrador',
  visible_cliente: enviada, fecha_inicio: iso(terminaEn - semanas * 7 + 1), orden: 1, created_at: '2026-01-01T00:00:00Z' });
function tablas() {
  const nombres = ['Ana Pérez', 'Beto Ruiz', 'Carla Gómez', 'Dani Mejía', 'Eva Ríos', 'Fede Salas', 'Gabi Duarte'];
  const clientes = nombres.map((nombre, i) => ({ id: 'c' + i, user_id: 'coach-1', nombre, estado: 'activo', monto: 1, moneda: 'COP', dia_pago: 5, created_at: '2026-01-01T00:00:00Z' }));
  clientes.push({ id: 'c9', user_id: 'coach-1', nombre: 'Inés Pausa', estado: 'pausa', monto: 1, moneda: 'COP', dia_pago: 5, created_at: '2026-01-01T00:00:00Z' });
  const fases = [
    fase('f0', 'c0', 'Cycle 3', 2, 4, true),                       // termina en 2 días, sin siguiente → rojo
    fase('f1', 'c1', 'Ciclo 5', 5, 5, true),                       // en 5 días, sin siguiente → ámbar
    fase('f2', 'c2', 'Ciclo 2', 20, 4, false),                     // el que va no está enviado → rojo
    fase('f3', 'c3', 'Ciclo 8', 20, 5, true), fase('f3b', 'c3', 'Ciclo 9', 55, 5, true),   // al día
    fase('f4', 'c4', 'Ciclo 1', -3, 4, true),                      // terminó hace 3 días → rojo
    fase('f6', 'c6', 'Ciclo 4', 4, 4, true), fase('f6b', 'c6', 'Ciclo 5', 39, 5, false),   // el siguiente arranca en 5 días sin enviar → ámbar
    fase('f9', 'c9', 'Ciclo 1', -40, 4, true),                     // en pausa: no cuenta
    fase('f1p', 'c1', 'Ciclo 4', -30, 5, true),                    // el anterior de Beto: mismas rutinas que el que va
  ];
  // Rutinas: Beto repite el ciclo anterior tal cual; Dani tiene el que sigue con una rutina vacía.
  const rut = (id, fid, cli, nombre) => ({ id, fase_id: fid, cliente_id: cli, user_id: 'coach-1', nombre, dia_orden: 1 });
  const rutinas = [rut('r1p', 'f1p', 'c1', 'Día A'), rut('r1', 'f1', 'c1', 'Día A'), rut('r1pb', 'f1p', 'c1', 'Día B'), rut('r1b', 'f1', 'c1', 'Día B'), rut('r3', 'f3', 'c3', 'Día A'), rut('r3b', 'f3b', 'c3', 'Día B')];
  const re = (id, r, e) => ({ id, rutina_id: r, ejercicio_id: e, user_id: 'coach-1', orden: 1 });
  const rutina_ejercicios = [re('x1', 'r1p', 'e1'), re('x2', 'r1p', 'e2'), re('x3', 'r1', 'e2'), re('x4', 'r1', 'e1'), re('x5', 'r3', 'e1'), re('x6', 'r3', 'e3'), re('x7', 'r1pb', 'e4'), re('x8', 'r1b', 'e3')];
  return { clientes, fases, seguimientos: [], pagos: [], pendientes: [], mediciones_corporales: [], settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    metas_historial: [], nutricion_insights: [], ia_uso: [], push_pago_log: [], rutinas, rutina_ejercicios, sesiones: [], series_log: [], ejercicios: [],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [] };
}
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };

// AL REFRESCAR no se ve el menú viejo: con los archivos llegando de a poco, la
// pantalla pasa de «Cargando» al CRM ya armado. Y Rutinas, desde el menú, abre
// en la lista con «Ciclos por vencer» a la vista.
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage();
const errores = []; p.on('pageerror', e => errores.push(e.message));
await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; window.__vistos = [];
  const mira = () => { const a = document.getElementById('app-screen'); if (a && !a.classList.contains('hidden')) { const m = [...document.querySelectorAll('#main-nav > *')].filter(x => x.offsetParent).map(x => x.textContent.trim()).join('·'); if (window.__vistos.at(-1) !== m) window.__vistos.push(m); } requestAnimationFrame(mira); }; requestAnimationFrame(mira); }, tablas());
let lento = false, n = 0;
await p.route('**/*', async (r) => { const u = r.request().url();
  if (u.startsWith(BASE)) { if (lento && /\.js\?/.test(u)) await new Promise(z => setTimeout(z, 40 + (n++) * 14)); return r.continue(); }
  if (u.includes('supabase-js')) return r.fulfill({ contentType: 'text/javascript', body: falso });
  return r.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' }); });
const lista = async () => { await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 }); await p.waitForTimeout(1200); };
await p.goto(BASE + '/'); await lista();
lento = true; await p.reload({ waitUntil: 'commit' }); await lista(); lento = false;
const vistos = await p.evaluate(() => window.__vistos);
ok('al refrescar, el menú sale de una vez como es hoy', vistos.length === 1 && /^Principal·Toques·Seguimiento/.test(vistos[0]) && !/Inicio|Cartera/.test(vistos[0]), JSON.stringify(vistos));
ok('la pantalla de «Cargando» se quita', !(await p.locator('#boot-screen').isVisible()));
const est = () => p.evaluate(() => ({ cli: _ent.clienteId, tabs: [...document.querySelectorAll('#ent-cabeza [data-ent-tab]')].filter(x => x.offsetParent).map(x => x.textContent.trim()) }));
const menu = async () => { await p.locator('.nav-item[data-view="entrenamiento"]').click(); await p.waitForTimeout(900); };
await p.evaluate(() => verEntrenamientoCliente('c0')); await p.waitForTimeout(1200);
let e = await est(); ok('con un cliente abierto queda el botón «Ciclos por vencer»', e.cli === 'c0' && e.tabs.length === 1 && /Ciclos por vencer 5/.test(e.tabs[0]), JSON.stringify(e));
if (process.env.FOTO) await p.screenshot({ path: process.env.FOTO });
await p.reload(); await lista(); e = await est(); ok('al refrescar se queda en el cliente en el que estabas', e.cli === 'c0', JSON.stringify(e));
await p.evaluate(() => navigate('toques')); await p.waitForTimeout(500); await menu(); e = await est();
ok('desde el menú, Rutinas abre en la lista de todos', !e.cli && e.tabs.length === 4 && (await p.locator('[data-ent-lista]').count()) === 1, JSON.stringify(e));
await p.locator('[data-ent-tab="ciclos"]').click(); await p.waitForTimeout(900);
ok('«Ciclos por vencer» muestra los días de cada uno', (await p.locator('[data-dias-cliente]').count()) === 7);
ok('sin errores', !errores.length, errores.join(' | '));
await b.close(); servidor.close(); console.log(mal ? `\n${mal} MAL` : '\ntodo bien'); process.exit(mal ? 1 : 0);
