// Clientes · «App en pantalla de inicio» (clientes-app.js): un tema por fila con
// su barra, a quién le falta, y nadie se pierde aunque la lista sea larga.
import { createRequire } from 'module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const lee = (f) => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8');
let mal = 0; const ok = (n, v, d = '') => { if (!v) mal++; console.log(v ? '  ok  ' : '  MAL ', n, v ? '' : JSON.stringify(d)); };
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 900 } }), er = []; p.on('pageerror', e => er.push(e.message));
await p.setContent(`<style>${lee('hoja.css')}</style><body class="estilo-p"><div id="view"><div id="x" class="ca"></div></div>`);
await p.evaluate(`window.VISTOS=[];window.verCliente=(id)=>VISTOS.push(id);window.fmt={fechaCorta:f=>f};window.normalizeName=s=>s.toLowerCase().trim();window.escapeHtml=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');${lee('telefonos.js')};${lee('clientes-app.js')}`);
const pinta = (n) => p.evaluate((n) => { const cl = Array.from({ length: n }, (_, i) => ({ id: 'c' + i, nombre: i < 2 ? `Ana ${'AB'[i]}` : i === 2 ? 'Leo <b>x</b>' : `Cliente${i} Prueba`, estado: 'activo', email: i % 2 ? 'a@b.co' : '', app_clave_hash: i % 5 === 1 ? 'h' : null }));
  const m = new Map(cl.filter((c, i) => i % 3).map((c, i) => [normalizeName(c.nombre), { pwa: '2026-11-02T10:00:00Z', push: i % 2 ? 'x' : null, nueva: 'x', pwaNueva: i % 4 ? '2026-12-02T10:00:00Z' : null, recorrido: i % 2 ? '2026-12-03' : null, abreEn: i === 1 ? 'navegador' : 'icono', abreEnAt: '2026-12-20', equipo: { marca: 'iPhone', navegador: 'Safari' } }]));
  document.querySelector('#x').innerHTML = clientesAppHTML(cl, m); return document.querySelector('#x').innerText; }, n);
const cuenta = (a) => p.locator(`[${a}]`).innerText();
let t = await pinta(40);
ok('cuatro temas, cada uno con su barra', await p.locator('.ca-f .ca-b').count() === 4 && /Con qué teléfono la abren[\s\S]*Cuenta de la app[\s\S]*App nueva[\s\S]*Recorrido guiado/.test(t), t);
ok('las cuentas', await cuenta('data-cuenta-con-clave') === '8 de 40' && /^\d+ de 40$/.test(await cuenta('data-cuenta-app-nueva')) && /Ana B, tu|de 40 ya tienen la app nueva/.test(t), t.slice(0, 300));
const cor = p.locator('[data-cuenta-sin-correo]'), antes = await cor.locator('.ca-l:visible').count();
ok('lista larga: 12 nombres y «y N más»', antes === 13 && / y \d+ más$/.test((await cor.innerText()).trim()), await cor.innerText());
const faltan = Number((await cor.innerText()).match(/y (\d+) más/)[1]); await cor.locator('[data-ca-mas]').click();
ok('«N más» muestra a todos, sin perder a nadie', await cor.locator('.ca-l:visible').count() === 12 + faltan && 12 + faltan === await p.evaluate(() => Array.from({ length: 40 }, (_, i) => i).filter(i => !(i % 2) && i % 5 !== 1).length), await cor.innerText());
ok('dos con el mismo nombre salen completos; el resto, solo el primero', /Ana A/.test(t) && /Cliente4\b/.test(t) && !/Cliente4 Prueba/.test(await cor.innerText()));
ok('un nombre con símbolos no rompe la página', await p.locator('#x b b, #x button b').count() === 0);
await cor.locator('.ca-l').first().click(); ok('tocar un nombre abre su ficha', JSON.stringify(await p.evaluate(() => VISTOS)) === '["c0"]');
ok('quiénes ya están: a un toque, con fecha y avisos', !/con avisos/.test(t)); await p.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
ok('…y se ve completo al abrir', /con avisos/.test(await p.locator('[data-app-nueva-panel]').innerText()) && /sin avisos/.test(await p.locator('[data-app-nueva-panel]').innerText()));
ok('los «Ver quiénes…» se ven como enlace', await p.locator('.ca-ver summary .ca-l').first().evaluate(e => getComputedStyle(e).color) === 'rgb(47, 108, 196)');
for (const w of [1200, 390]) { await p.setViewportSize({ width: w, height: 900 }); ok(`cabe a ${w} px`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
t = await pinta(0); ok('sin clientes no falla', /0 de 0/.test(t)); ok('sin errores', !er.length, er);
await b.close(); console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0);
