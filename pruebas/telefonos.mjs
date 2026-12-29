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
  document.querySelector('#x').innerHTML = telefonosHTML(cl, m); return document.querySelector('#x').innerText;
}, eq);
let t = await pinta({ 'Cliente A': { marca: 'iPhone', navegador: 'Safari' }, 'Cliente B': { marca: 'Samsung', navegador: 'Chrome' }, 'Cliente C': { marca: 'Samsung', navegador: 'Samsung', oscuro: true }, 'Cliente D': { marca: 'Samsung', navegador: 'Samsung' }, 'Cliente E': null, 'Cliente F': { marca: 'Android', navegador: 'Chrome' } });
ok('cuenta los Samsung por navegador', t.includes('3 con Samsung: 2 en el navegador de Samsung y 1 en otro.'), t);
ok('Samsung primero, su navegador arriba', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('[data-telefono]')].map(x => x.dataset.telefono))) === '["Samsung-Samsung","Samsung-Samsung","Samsung-Chrome","iPhone-Safari","Android-Chrome"]');
ok('dice quién está en modo oscuro y quién falta', t.includes('Teléfono en modo oscuro') && t.includes('Le puede salir oscura') && t.includes('Faltan 1, salen cuando vuelvan a abrir su app: Cliente E.'), t);
if (process.env.FOTO) await p.locator('[data-telefonos]').screenshot({ path: process.env.FOTO });
t = await pinta({ 'Cliente A': null }); ok('sin datos todavía, explica cuándo se llena', t.includes('la próxima vez que abra su app') && !t.includes('Faltan'), t);
t = await pinta({ 'Cliente A': { marca: 'iPhone', navegador: 'Safari' } }); ok('sin Samsung', t.includes('Ninguno con Samsung'), t);
await b.close(); console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0);
