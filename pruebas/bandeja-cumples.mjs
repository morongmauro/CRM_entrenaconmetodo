// Bandeja: avisa los cumpleaños (bandeja-cumples.js).
//   NODE_PATH=… TAILWIND_CSS=… node pruebas/bandeja-cumples.mjs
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

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const MES = iso(new Date());
function tablas() {
  const cli = (id, nombre, nac, extra = {}) => ({ id, user_id: 'coach-1', nombre, fecha_nacimiento: nac, estado: 'activo', monto: 300000, moneda: 'COP', dia_pago: 7, fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z', ...extra });
  return {
    clientes: [cli('a', 'Ana Prueba', '1992-12-23', { trato: 'Anita' }), cli('b', 'Bruno Prueba', '1988-12-21'), cli('c', 'Carla Prueba', '1995-12-24'), cli('d', 'Dario Prueba', '1990-12-28'),
      cli('e', 'Elena Prueba', '1991-01-14'), cli('f', 'Fabio Prueba', null), cli('g', 'Gina Prueba', '1990-12-23', { estado: 'finalizado' })],
    pagos: [], ausencias: [], fases: [], sesiones: [], seguimientos: [], pendientes: [], mediciones_corporales: [], metas_historial: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };
const ctx = await b.newContext({ permissions: ['clipboard-read', 'clipboard-write'], timezoneId: 'America/Bogota', viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
await p.clock.setFixedTime(new Date('2026-12-23T15:00:00Z'));
const errores = [];
p.on('pageerror', e => errores.push(e.message));
await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; }, tablas());
await p.route('**/*', (ruta) => {
  const u = ruta.request().url();
  if (u.startsWith(BASE)) return ruta.continue();
  if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
  if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
  if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
  return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
});
await p.goto(BASE + '/');
await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
await p.waitForTimeout(600);
await p.evaluate(() => navigate('bandeja'));
const caja = p.locator('[data-bdj-cumples]');
await caja.waitFor({ timeout: 15000 }); await p.waitForTimeout(600);
const txt = async () => (await caja.innerText()).replace(/\s+/g, ' ');
const ids = () => caja.locator('[data-bdc]').evaluateAll(x => x.map(e => e.dataset.bdc).join(','));
const menu = () => p.locator('.nav-item[data-view="bandeja"]').first().innerText();
let t = await txt();
ok('salen: el de hoy, el que pasó y los próximos 7 días, en orden', (await ids()) === 'a,b,c,d', await ids());
ok('dice cuándo y cuántos años', /Ana Prueba Hoy · cumple 34/.test(t) && /Bruno Prueba Fue el lunes, 21 de diciembre, hace 2 días · cumplió 38/.test(t) && /Carla Prueba Mañana/.test(t) && /Dario Prueba El lunes, 28 de diciembre, en 5 días/.test(t), t);
ok('los finalizados no salen', !/Gina/.test(t));
ok('va arriba de «Mensajes por responder»', await caja.evaluate(c => !!(c.compareDocumentPosition(document.querySelector('[data-bdj-mensajes]')) & 4)));
// Los botones van en el detalle (derecha) de quien tocas.
const abrir = async (id) => { await caja.locator(`[data-bdc="${id}"]`).click(); await p.waitForTimeout(200); return p.locator('[data-bdj-det]'); };
const conBoton = []; for (const id of ['a', 'b', 'c', 'd']) if (await (await abrir(id)).locator('[data-bdc-listo]').count()) conBoton.push(id);
ok('botones solo en hoy y los que pasaron', conBoton.join() === 'a,b', conBoton.join());
ok('cuentan en el número de la Bandeja', /\(2\)/.test(await menu()), await menu());
ok('dice a quién le falta la fecha', /A 1 le falta la fecha/.test(t), t);
await p.screenshot({ path: path.join(CAPTURAS, 'bandeja-cumples.png') });
await (await abrir('a')).locator('[data-bdc-copiar]').click(); await p.waitForTimeout(200);
const cop = await p.evaluate(() => navigator.clipboard.readText());
ok('copia la felicitación con su trato', /^¡Feliz cumpleaños, Anita!/.test(cop), cop);
await p.locator('[data-bdj-det] [data-bdc-listo]').click(); await p.waitForTimeout(700);
await (await abrir('b')).locator('[data-bdc-listo]').click(); await p.waitForTimeout(700);
ok('«Ya felicité» los quita y baja el número', (await ids()) === 'c,d' && !/\(\d/.test(await menu()), (await ids()) + ' ' + await menu());
ok('sin nadie por felicitar, baja', await caja.evaluate(c => !!(c.compareDocumentPosition(document.querySelector('[data-bdj-mensajes]')) & 2)));
const puro = await p.evaluate(() => {
  const L = (nac, hoy) => bdcLista([{ id: 'x', nombre: 'X', estado: 'activo', fecha_nacimiento: nac }], hoy)[0];
  return [L('1990-01-02', '2026-12-30').dias, L('1990-12-30', '2027-01-02').dias, L('1990-12-30', '2027-01-02').edad, L('1992-02-29', '2026-02-28').dias, L('1992-02-29', '2028-02-29').dias].join(',');
});
ok('cruza de año y 29 de febrero', puro === '3,-3,36,0,0', puro);
await p.evaluate(() => { TABLAS_FALSAS.clientes = TABLAS_FALSAS.clientes.filter(c => c.id === 'e'); invalidarCache('clientes'); return routes.bandeja(); });
await p.waitForTimeout(500);
ok('nadie cerca: dice quién es el próximo', /El próximo es Elena Prueba, el 14 de enero/.test(await txt()), await txt());

ok('sin errores', errores.length === 0, errores.join(' | '));
await b.close(); servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
