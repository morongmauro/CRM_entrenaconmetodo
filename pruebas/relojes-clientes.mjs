// Clientes · «Qué reloj usa cada quien»: se elige a mano, admite dos, cuenta por
// marca, filtra, queda guardado y, si no se pudo guardar, lo dice y lo devuelve.
//   TAILWIND_CSS=/ruta/tailwind.css node pruebas/relojes-clientes.mjs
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

const cli = (id, nombre) => ({ id, user_id: 'coach-1', nombre, estado: 'activo', fecha_inicio: '2026-06-01', telefono: '+57 300 000 0000', created_at: '2026-01-01T00:00:00Z' });
let conColumna = true;
const tablas = () => ({
  clientes: ['Cliente A', 'Cliente B', 'Cliente C', 'Cliente D', 'Cliente E', 'Cliente F', 'Cliente G', 'Cliente H'].map((n, i) => ({ ...cli('c' + i, n), ...(conColumna ? { relojes: [['garmin'], ['apple', 'oura'], null, ['samsung'], ['garmin'], ['ninguno'], null, ['fitbit']][i] } : {}) })),
  fases: [], sesiones: [], rutinas: [], notas_entreno: [],
  settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
  seguimientos: [], seguimiento_mensajes: [], seguimiento_pedidos: [], pagos: [], pendientes: [], mediciones_corporales: [],
  encuesta_app: [], metas_historial: [], ia_uso: [], push_pago_log: [],
  comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
});

const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };

async function abrir(fallas = 0, ancho = 1280) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await ctx.addInitScript(([t, f]) => { window.TABLAS_FALSAS = t; window.FALLAR_TABLA = { clientes: f }; }, [tablas(), fallas]);
  await p.route('**/*', (ruta) => {
    const u = ruta.request().url();
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.appendChild(s);})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(1200);
  return { ctx, p, errores };
}
const chips = (p) => p.locator('#cli-relojes [data-reloj-filtro]').allInnerTexts();
const fila = (p, id) => p.locator(`[data-reloj-cliente="${id}"]`);
const ir = async (p) => { await p.evaluate(() => { _cliAbierto.relojes = true; return navigate('clientes'); }); await p.locator('#cli-relojes').waitFor({ timeout: 15000 }); await p.waitForTimeout(500); };
{
  const { ctx, p, errores } = await abrir(); await ir(p);
  const c = await chips(p);
  ok('cuenta por marca y los que faltan', JSON.stringify(c) === JSON.stringify(['Todos 8', 'Sin anotar 2', 'Garmin 2', 'Apple Watch 1', 'Samsung 1', 'Fitbit o Pixel 1', 'Oura 1', 'No usa 1']), JSON.stringify(c));
  await p.locator('#cli-relojes').locator('xpath=..').screenshot({ path: path.join(CAPTURAS, 'relojes-clientes.png') });
  await fila(p, 'c2').locator('select').selectOption('garmin'); await p.waitForTimeout(300);
  ok('al elegir queda anotado y la cuenta sube', /Garmin/.test(await fila(p, 'c2').innerText()) && (await chips(p)).includes('Garmin 3'), JSON.stringify(await chips(p)));
  await fila(p, 'c2').locator('select').selectOption('whoop'); await p.waitForTimeout(300);
  ok('admite reloj y anillo o banda', (await fila(p, 'c2').locator('.rl-marca').count()) === 2);
  await p.evaluate(() => navigate('hoy')); await p.waitForTimeout(700); await ir(p);
  ok('al volver sigue guardado', (await fila(p, 'c2').locator('.rl-marca').count()) === 2);
  await fila(p, 'c2').getByRole('button', { name: /Quitar WHOOP/ }).click(); await p.waitForTimeout(300);
  ok('la × lo quita', (await fila(p, 'c2').locator('.rl-marca').count()) === 1);
  await p.locator('[data-reloj-filtro="garmin"]').click();
  ok('filtra por marca y dice cómo se conectaría', (await p.locator('[data-reloj-cliente]').count()) === 3 && /Garmin apruebe/.test(await p.locator('#cli-relojes').innerText()));
  await p.locator('[data-reloj-filtro="todos"]').click();
  await p.evaluate(() => { const f = sb.from; sb.from = (t) => (t === 'clientes' ? { update: () => ({ eq: async () => ({ error: { message: 'sin conexión' } }) }) } : f.call(sb, t)); });
  await fila(p, 'c6').locator('select').selectOption('polar'); await p.waitForTimeout(400);
  ok('si no se guardó, no lo muestra como guardado', (await fila(p, 'c6').locator('.rl-marca').count()) === 0);
  ok('sin errores', !errores.length, errores.join(' | ')); await ctx.close();
}
{
  const { ctx, p } = await abrir(0, 390); await ir(p);
  ok('en el celular nada se sale de lo ancho', await p.evaluate(() => [...document.querySelectorAll('#cli-relojes *')].every(e => e.getBoundingClientRect().right <= innerWidth)));
  await p.locator('#cli-relojes').screenshot({ path: path.join(CAPTURAS, 'relojes-clientes-cel.png') }); await ctx.close();
}
{
  conColumna = false; const { ctx, p } = await abrir(); await ir(p);
  ok('sin el SQL: lo dice y no deja llenar en vano', /relojes-clientes\.sql/.test(await p.locator('#cli-relojes').innerText()) && !(await p.locator('#cli-relojes select').count())); await ctx.close();
}
await b.close(); servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
