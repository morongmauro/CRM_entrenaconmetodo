// Journey: el camino de cada cliente (journey.js).
//   NODE_PATH=… TAILWIND_CSS=… node pruebas/journey.mjs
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
  const cli = (id, nombre, ini, extra = {}) => ({ id, user_id: 'coach-1', nombre, estado: 'activo', monto: 300000, moneda: 'COP', dia_pago: 7, objetivo: 'Ganar músculo', fecha_inicio: ini, created_at: ini + 'T00:00:00Z', journey: null, ...extra });
  // 16 semanas de Vera entrenando L, X y V.
  const ses = []; for (let i = 1; i <= 120; i++) { const d = new Date(Date.UTC(2026, 11, 23 - i)); if ([1, 3, 5].includes(d.getUTCDay())) ses.push({ id: 's' + i, cliente_id: 'v', fecha: d.toISOString().slice(0, 10), estado: 'completada', origen: 'cliente', records: i === 40 ? [{ nombre: 'Press', peso: 50, reps: 8 }] : null }); }
  const fases = [['f1', '2026-07-06'], ['f2', '2026-08-17'], ['f3', '2026-09-28'], ['f4', '2026-11-09']].map(([id, f]) => ({ id, cliente_id: 'v', nombre: id, fecha_inicio: f, semanas: 6, visible_cliente: true, estado: 'activa' }));
  return {
    clientes: [cli('i', 'Iván Prueba', '2026-12-21', { objetivo: null }), cli('v', 'Vera Prueba', '2026-01-05'), cli('w', 'Walter Prueba', '2026-01-05'), cli('x', 'Ximena Prueba', '2026-02-05', { estado: 'pausa' }),
      cli('z', 'Zoe Prueba', '2025-02-05', { estado: 'finalizado' })],
    fases, rutinas: ['f1', 'f2', 'f3', 'f4'].map((f, k) => ({ id: 'r' + k, fase_id: f, nombre: 'Full', dias_semana: ['L', 'X', 'V'] })),
    sesiones: ses, mediciones_corporales: [{ id: 'm1', cliente_id: 'v', fecha: '2026-08-01' }, { id: 'm2', cliente_id: 'v', fecha: '2026-09-01' }],
    metas_historial: [{ id: 'g1', cliente_id: 'i', fecha: '2026-12-22' }], pagos: [], ausencias: [], seguimientos: [], pendientes: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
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
const J = (id) => p.evaluate((i) => TABLAS_FALSAS.clientes.find(c => c.id === i).journey || {}, id);
const foto = (n) => p.screenshot({ path: path.join(CAPTURAS, n) });
const pop = p.locator('[data-jn-pop]');
const paso = (id) => pop.locator(`[data-jn-paso="${id}"]`);
const va = () => p.locator('[data-jn-va]').innerText();
await p.evaluate(() => navigate('journey'));
await p.locator('[data-jn-camino]').waitFor({ timeout: 15000 }); await p.waitForTimeout(700);
ok('menú: «Journey» va después de Seguimiento', await p.evaluate(() => { const v = [...document.querySelectorAll('#main-nav .nav-item')].filter(b => b.offsetParent).map(b => b.dataset.view); return v[v.indexOf('seguimiento') + 1] === 'journey'; }));
ok('abre en el cliente que apenas empieza, en Diagnóstico', (await va()) === 'Diagnóstico' && /Iván Prueba/.test(await p.locator('.jn-cli').innerText()) && /día 3/.test(await p.locator('.jn-cli').innerText()), await p.locator('.jn-cli').innerText());
ok('6 etapas', (await p.locator('[data-jn-etapa]').count()) === 6);
ok('la ventana empieza cerrada', await pop.isHidden());
await p.locator('[data-jn-etapa="0"]').hover(); await p.waitForTimeout(150);
ok('al pararte encima se abre', await pop.isVisible() && /Diagnóstico/.test(await pop.innerText()));
ok('lo automático ya viene lleno (fechas) y lo que falta, no', (await paso('fechas').getAttribute('aria-checked')) === 'true' && (await paso('objetivo').getAttribute('aria-checked')) === 'false');
await p.mouse.move(700, 20); await p.waitForTimeout(500);
ok('al salir se cierra', await pop.isHidden());
await p.locator('[data-jn-etapa="0"]').hover(); await p.waitForTimeout(100);
await paso('reunion').hover(); await p.waitForTimeout(500);
ok('se puede pasar de la etapa a la ventana sin que se cierre', await pop.isVisible());
await paso('reunion').click(); await p.waitForTimeout(400);
ok('marcar: queda guardado con su fecha', /^2026-12-23/.test((await J('i')).reunion || '') && await pop.isVisible() && /Tú · /.test(await paso('reunion').innerText()), JSON.stringify(await J('i')));
await paso('fechas').click(); await p.waitForTimeout(300);
ok('lo automático se puede desmarcar', (await paso('fechas').getAttribute('aria-checked')) === 'false' && (await J('i'))._no.fechas === 1);
await paso('fechas').click(); await p.waitForTimeout(300);
ok('…y volver a marcar', (await paso('fechas').getAttribute('aria-checked')) === 'true' && !((await J('i'))._no || {}).fechas);
await pop.locator('[data-jn-toda]').click(); await p.waitForTimeout(500);
ok('«Marcar toda la etapa»: la completa y pasa sola a Activación', (await va()) === 'Activación' && !!(await J('i')).objetivo, await va());
await p.locator('[data-jn-etapa="1"]').click(); await p.waitForTimeout(200);
await p.mouse.move(700, 20); await p.waitForTimeout(500);
ok('con clic se queda abierta', await pop.isVisible() && (await paso('meta').getAttribute('aria-checked')) === 'true');
await foto('journey-uno.png');
await p.locator('.jn-h h2').click(); await p.waitForTimeout(150);
ok('clic afuera la cierra', await pop.isHidden());
await foto('journey-uno-cerrado.png');
await p.locator('[data-jn-sigue] [data-jn-paso="explicado"]').click(); await p.waitForTimeout(400);
ok('«Lo que sigue» también marca', !!(await J('i')).explicado);
await p.locator('[data-jn-etapa="1"]').click(); await pop.locator('[data-jn-pasar]').click(); await p.waitForTimeout(500);
ok('«Pasar a Aprendizaje» lo mueve aunque falten checks', (await va()) === 'Aprendizaje' && (await J('i'))._etapa === 2);
await p.locator('[data-jn-etapa="0"]').click(); await pop.locator('[data-jn-mover]').click(); await p.waitForTimeout(500);
ok('se puede devolver a una etapa ya completa y ahí se queda', (await va()) === 'Diagnóstico' && (await J('i'))._fija === true, await va());
await p.locator('[data-jn-etapa="5"]').click(); await p.waitForTimeout(150);
const cab = await pop.evaluate(e => { const r = e.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; });
ok('la ventana de la última etapa cabe en la pantalla', cab); await p.keyboard.press('Escape');
ok('Escape la cierra', await pop.isHidden());

// Los que ya estaban: en Sostenibilidad, con lo suyo lleno.
await p.locator('[data-jn-sel] summary').click(); await p.locator('.jn-pan input').fill('vera'); await p.waitForTimeout(100);
ok('cambiar cliente: busca', (await p.locator('[data-jn-op]:visible').count()) === 1);
await p.locator('[data-jn-op="Vera Prueba"]').click(); await p.waitForTimeout(500);
ok('la que ya estaba va en Sostenibilidad', (await va()) === 'Sostenibilidad' && !(await J('v'))._etapa);
await p.locator('[data-jn-etapa="5"]').click(); await p.waitForTimeout(150);
ok('3 ciclos y 3 meses constante se llenan solos; la revisión del mes, no', (await paso('ciclos3').getAttribute('aria-checked')) === 'true' && (await paso('constante').getAttribute('aria-checked')) === 'true' && (await paso('revision_mes').getAttribute('aria-checked')) === 'false', await pop.innerText());
await paso('revision_mes').click(); await p.waitForTimeout(400);
ok('revisión del mes: vale este mes y en enero vuelve a faltar', await p.evaluate(() => { const c = _clientesCache.find(x => x.id === 'v'); const r = (h) => jnEstado(c, {}, h).etapas[5].pasos.find(x => x.id === 'revision_mes').ok; return r('2026-12-30') && !r('2027-01-02'); }));
await p.locator('.jn-h h2').click();
await p.locator('[data-jn-etapa="3"]').click(); await p.waitForTimeout(150);
ok('Ejecución: semanas, récord y ciclo terminado salen de sus datos', (await Promise.all(['dos_semanas', 'subio', 'ciclo_fin'].map(i => paso(i).getAttribute('aria-checked')))).every(x => x === 'true'), await pop.innerText());

await p.locator('[data-jn-tab="todos"]').click(); await p.waitForTimeout(400);
const filas = await p.locator('[data-jn-fila]').evaluateAll(x => x.map(f => f.dataset.jnFila).join(','));
ok('todos: activos y en pausa, primero el que va más atrás', filas === 'i,v,w,x', filas);
await foto('journey-todos.png');
await p.locator('[data-jn-fila="w"]').click(); await p.waitForTimeout(400);
ok('tocar una fila abre su camino', /Walter/.test(await p.locator('.jn-cli').innerText()));
await p.evaluate(() => verCliente('v')); await p.locator('[data-ficha-journey]').waitFor({ timeout: 8000 });
ok('ficha: dice su etapa', /Sostenibilidad/.test(await p.locator('[data-ficha-journey]').innerText()));
await p.evaluate(() => { closeModal(); });

// Teléfono
await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500);
await p.evaluate(() => jnElegir('i')); await p.waitForTimeout(500);
await p.locator('.jn-lista [data-jn-etapa="1"]').click(); await p.waitForTimeout(300);
ok('teléfono: la etapa se abre ahí mismo', await p.locator('.jn-lista [data-jn-pop]').isVisible());
ok('teléfono: sin desplazamiento a los lados', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), String(await p.evaluate(() => document.documentElement.scrollWidth)));
await p.locator('.jn-cam').scrollIntoViewIfNeeded(); await foto('journey-telefono.png');

ok('sin errores', errores.length === 0, errores.join(' | '));
await b.close(); servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
