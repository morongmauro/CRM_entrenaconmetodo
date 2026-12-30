// Clientes · «Con qué teléfono abren la app»: Samsung primero (su navegador
// arriba), los demás plegados y los que faltan por nombre.
import { createRequire } from 'module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'telefonos.js'), 'utf8');
let mal = 0; const ok = (n, v, d = '') => { if (!v) mal++; console.log(v ? 'ok  ' : 'MAL ', n, v ? '' : d); };
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 2 });
await p.setContent(`<style>${process.env.FIGTREE ? `@font-face{font-family:Figtree;src:url(data:font/woff2;base64,${fs.readFileSync(process.env.FIGTREE).toString('base64')});font-weight:300 900}` : ''}body{font-family:Figtree,sans-serif;background:#F3F1EB;margin:0;padding:24px}</style><div id="x"></div>`);
await p.evaluate(`window.normalizeName = s => s.toLowerCase().trim(); window.escapeHtml = s => String(s).replace(/</g, '&lt;'); ${src}`);
const pinta = (eq) => p.evaluate((eq) => {
  const cl = Object.keys(eq).map((nombre, i) => ({ id: 'c' + i, nombre })), m = new Map(cl.map(c => [normalizeName(c.nombre), { equipo: eq[c.nombre] }]));
  document.querySelector('#x').innerHTML = telefonosHTML(cl, m); document.querySelectorAll('details').forEach(d => { d.open = true; }); return document.querySelector('#x').innerText;
}, eq);
const V = Date.UTC(2026, 11, 28, 15);
let t = await pinta({ 'Cliente A': { marca: 'iPhone', navegador: 'Safari', oscuro: true, version: V }, 'Cliente B': { marca: 'Samsung', navegador: 'Chrome', version: V }, 'Cliente C': { marca: 'Samsung', navegador: 'Samsung', oscuro: true, version: V }, 'Cliente D': { marca: 'Samsung', navegador: 'Samsung', version: V }, 'Cliente E': null, 'Cliente F': { marca: 'Xiaomi', navegador: 'Chrome', repinta: true, version: V } });
ok('cuenta Android y Samsung por navegador', t.includes('4 con Android, 3 con Samsung (2 en el navegador de Samsung y 1 en otro). En iPhone la app siempre sale clara.'), t);
ok('primero a quien le puede salir oscura; iPhone aparte', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('[data-telefono]')].map(x => x.dataset.telefono))) === '["Samsung-Samsung","Xiaomi-Chrome","Samsung-Samsung","Samsung-Chrome","iPhone-Safari"]');
ok('avisa, dice la versión y quién falta', (t.match(/Teléfono en modo oscuro/g) || []).length === 2 && t.includes('Le puede salir oscura') && t.includes('App del 28 dic') && t.includes('Falta 1, sale cuando vuelva a abrir su app: Cliente E.'), t);
if (process.env.FOTO) await p.locator('[data-telefonos]').screenshot({ path: process.env.FOTO });
t = await pinta({ 'Cliente A': null }); ok('sin datos todavía, explica cuándo se llena', t.includes('la próxima vez que abra su app') && !t.includes('Falta'), t);
t = await pinta({ 'Cliente A': { marca: 'iPhone', navegador: 'Safari', oscuro: true } }); ok('solo iPhone: sin avisos', t.includes('0 con Android. En iPhone') && !t.includes('puede salir'), t);
await b.close(); console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0);
