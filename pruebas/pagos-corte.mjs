// Pagos: tocar la fecha de corte para cambiarla (pagos-corte.js).
//   NODE_PATH=… TAILWIND_CSS=… node pruebas/pagos-corte.mjs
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
  const cli = (id, nombre, dia, extra = {}) => ({ id, user_id: 'coach-1', nombre, estado: 'activo', monto: 300000, moneda: 'COP', dia_pago: dia, fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z', cortes_cambios: null, ...extra });
  const pago = (id, c, mes, pagado) => ({ id, user_id: 'coach-1', cliente_id: c, mes, monto: 300000, moneda: 'COP', pagado });
  return {
    clientes: [cli('a', 'Ana Prueba', 7), cli('b', 'Bruno Prueba', 28), cli('c', 'Carla Prueba', 7), cli('d', 'Dario Prueba', null),
      cli('e', 'Elena Prueba', 5, { estado: 'pausa', pausa_info: { tipo: 'sin_fecha', desde: '2026-12-10', remanentes: 26, corte_antes: '2027-01-05', dia_antes: 5 } })],
    pagos: [pago('p1', 'a', '2026-12', false), pago('p2', 'b', '2026-12', false), pago('p3', 'c', '2026-12', true)],
    ausencias: [], fases: [], seguimientos: [], pendientes: [], mediciones_corporales: [], metas_historial: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };
const ctx = await b.newContext({ timezoneId: 'America/Bogota', viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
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
await p.evaluate(() => navigate('pagos'));
await p.locator('[data-pagos-corte-editar="a"]').waitFor({ timeout: 15000 });
await p.waitForTimeout(1200);
const foto = (n, l) => (l || p).screenshot({ path: path.join(CAPTURAS, n) });
const cli = (id) => p.evaluate((i) => TABLAS_FALSAS.clientes.find(c => c.id === i), id);
const pagos = (id) => p.evaluate((i) => TABLAS_FALSAS.pagos.filter(x => x.cliente_id === i).map(x => `${x.mes}:${x.monto}:${x.pagado}`).sort().join(' '), id);
const abrir = async (id) => { await p.locator(`[data-pagos-corte-editar="${id}"]`).click(); await p.locator('[data-pc]').waitFor({ timeout: 5000 }); await p.waitForTimeout(200); };
const poner = async (f) => { await p.locator('#pc-fecha').fill(f); await p.waitForTimeout(300); return (await p.locator('[data-pc-res]').innerText()).replace(/\s+/g, ' '); };
const guardar = async () => { await p.locator('[data-pc-guardar]').click(); await p.waitForTimeout(1500); await p.locator('[data-pagos-corte-editar="a"]').waitFor({ timeout: 8000 }); };

await p.evaluate(() => switchPagView('cobrar')); await p.locator('[data-pagos-cobrar-item]').first().waitFor({ timeout: 8000 });
ok('«Para cobrar hoy»: se ve el nombre de quién debe', await p.locator('[data-pagos-cobrar-item]').first().evaluate(d => d.querySelector('.m b').getBoundingClientRect().width > 60 && /Ana Prueba/.test(d.textContent)));
await p.locator('#pagos-cobrar').screenshot({ path: path.join(CAPTURAS, 'pagos-cobrar.png') });
// 1. Mismo mes: Ana debe diciembre (corte 7) y pasa al 28.
await abrir('a');
ok('abre con su corte de hoy (7 dic) y sin cambios no deja guardar', (await p.locator('#pc-fecha').inputValue()) === '2026-12-07' && await p.locator('[data-pc-guardar]').isDisabled());
let t = await poner('2026-12-28');
ok('dice de dónde a dónde pasa y su día de pago', /7 de dic.*28 de dic/i.test(t) && /28 de cada mes/.test(t) && !(await p.locator('[data-pc-aviso]').count()), t);
await foto('pagos-corte-ventana.png');
await guardar();
let c = await cli('a');
ok('guarda: día 28, su cobro de diciembre sigue igual y queda el rastro', c.dia_pago === 28 && (await pagos('a')) === '2026-12:300000:false' && c.cortes_cambios.length === 1 && c.cortes_cambios[0].corte_antes === '2026-12-07' && c.cortes_cambios[0].corte_nuevo === '2026-12-28', JSON.stringify(c) + await pagos('a'));
await p.locator('.pay-table [data-pagos-dia="a"] [data-pagos-corte-cambio]').waitFor({ timeout: 5000 }).catch(() => {});
t = await p.locator('.pay-table [data-pagos-dia="a"]').innerText();
ok('en la tabla: el día nuevo con el corte viejo y el nuevo debajo', /28[\s\S]*antes[\s\S]*7 dic[\s\S]*nuevo[\s\S]*28 dic/i.test(t), t);

// 2. Pasa a otro mes: el cobro sin pagar se mueve y diciembre queda en $0.
await abrir('b'); t = await poner('2027-01-10');
ok('otro mes: avisa que el cobro de diciembre pasa a enero', /cobro de diciembre pasa a enero/.test(t) && !/sin cobro/i.test(t), t);
await foto('pagos-corte-otro-mes.png');
await guardar();
ok('…y así queda', (await cli('b')).dia_pago === 10 && (await pagos('b')) === '2026-12:0:true 2027-01:300000:false', await pagos('b'));

// 3. Ya pagó diciembre: el corte en juego es el de enero.
await abrir('c');
ok('si ya pagó este mes, propone el siguiente (7 ene)', (await p.locator('#pc-fecha').inputValue()) === '2027-01-07');
await poner('2027-01-20'); await guardar();
ok('…cambia el día sin tocar lo pagado', (await cli('c')).dia_pago === 20 && (await pagos('c')) === '2026-12:300000:true', await pagos('c'));

// 4. Sin día de pago: «Poner».
ok('sin fecha: el botón dice «Poner»', (await p.locator('[data-pagos-corte-editar="d"]').innerText()).trim() === 'Poner');
await abrir('d'); await poner('2027-01-15'); await guardar();
ok('…queda con su primer corte y diciembre no sale vencido', (await cli('d')).dia_pago === 15 && (await pagos('d')) === '2026-12:0:true 2027-01:300000:false' && !(await cli('d')).cortes_cambios, await pagos('d'));

// 5. En pausa sin fecha: al reactivarlo se respeta la fecha que pusiste.
await abrir('e'); t = await poner('2027-01-18');
ok('en pausa: lo explica', /en pausa/i.test(t), t);
await guardar();
c = await cli('e');
ok('…y no se recalcula al reactivar', c.dia_pago === 18 && c.pausa_info.desde === '2026-12-10' && c.pausa_info.remanentes === null, JSON.stringify(c.pausa_info));

// 6. Una fecha vencida hace más de 8 días y sin pagar: avisa del bloqueo. Cancelar no cambia nada.
await abrir('a'); t = await poner('2026-12-03');
ok('fecha muy pasada: avisa que su app se bloquea', /se bloquea/.test(t), t);
await p.locator('#pc-fecha').fill('2025-01-01'); await p.waitForTimeout(200);
ok('fuera de rango: no deja guardar', await p.locator('[data-pc-guardar]').isDisabled());
await p.evaluate(() => closeModal());
ok('cancelar: no cambia nada', (await cli('a')).dia_pago === 28);
await foto('pagos-corte-tabla.png', p.locator('.pay-table'));
// Dos cambios seguidos: en la tabla manda el último.
await abrir('a'); await poner('2026-12-30'); await guardar(); await p.waitForTimeout(500);
t = await p.locator('.pay-table [data-pagos-dia="a"]').innerText();
ok('dos cambios: muestra el último', /28 dic[\s\S]*30 dic/i.test(t), t);
await foto('pagos-corte-pagina.png');

ok('sin errores', errores.length === 0, errores.join(' | '));
await b.close(); servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
