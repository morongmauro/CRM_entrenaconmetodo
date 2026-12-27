// Las tres partes de una rutina en el constructor (calentamiento, principal y
// enfriamiento): sin guardar nada se ven como el cliente ya las veía; al
// arrastrar, con «Añadir aquí», con las flechas y desde «Más» quedan guardadas.
//   NODE_PATH=… TAILWIND_CSS=… node pruebas/rutina-secciones.mjs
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
const fixture = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'arnes', 'asistencia-datos.json'), 'utf8'));

function tablas() {
  // Algunos con video de YouTube, para ver su foto en la rutina.
  fixture.ejercicios.forEach((e, k) => { if (k % 2 === 0) { e.video_fuente = 'youtube'; e.video_ref = 'dQw4w9WgXcQ'; } });
  const ej = new Map(fixture.ejercicios.map(e => [e.id, e]));
  // El Supabase falso no resuelve los joins: se dejan puestos en la fila.
  const re = fixture.rutina_ejercicios.map(x => ({ ...x, momento: null, ejercicios: ej.get(x.ejercicio_id) }));
  const sl = fixture.series_log.map(x => ({ ...x, ejercicios: ej.get(x.ejercicio_id) && { nombre: ej.get(x.ejercicio_id).nombre, alias: ej.get(x.ejercicio_id).alias } }));
  const cliente = {
    id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', dias_entreno: ['L', 'X'], dias_entreno_cantidad: 2,
    objetivo: 'Ganar músculo', lugar_entreno: 'gym', monto: 280000, moneda: 'COP', dia_pago: 5, fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z',
  };
  // Lo que anotaste a mano en esas semanas (para ponerlo al lado de Trainerize).
  const seguimientos = ['2026-W37', '2026-W38', '2026-W39', '2026-W40'].map((semana, k) => ({
    id: 's' + k, user_id: 'coach-1', cliente_id: 'c0', semana, fecha: '2026-09-1' + k, fuerza_planeados: 5, fuerza_ejecutados: [4, 3, 5, 4][k], estado: 'hecho',
  }));
  return {
    clientes: [cliente], seguimientos, pagos: [], pendientes: [], mediciones_corporales: [],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    metas_historial: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
    fases: fixture.fases, rutinas: fixture.rutinas, rutina_ejercicios: re, rutina_bloques: fixture.rutina_bloques,
    sesiones: fixture.sesiones, series_log: sl, ejercicios: fixture.ejercicios, trainerize_resumen: fixture.trainerize_resumen,
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}

const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };

async function abrir(ancho, alto) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  p.on('dialog', d => d.accept());
  await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; }, tablas());
  await p.route('**/*', (ruta) => {
    const u = ruta.request().url();
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
    if (u.includes('img.youtube.com') || u.includes('i.ytimg.com')) return ruta.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#5F6670"/></svg>' });
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(800);
  return { ctx, p, errores };
}

const push = fixture.rutinas.find(r => fixture.fases.find(f => f.id === r.fase_id)?.nombre === 'Ciclo 18' && r.nombre === 'Push Training');
const ids = () => p.evaluate(() => _ent.rutina.ejercicios.map(x => x.id));
const enBase = () => p.evaluate((rid) => TABLAS_FALSAS.rutina_ejercicios.filter(x => x.rutina_id === rid).sort((a, b) => a.orden - b.orden).map(x => ({ id: x.id, ej: x.ejercicio_id, orden: x.orden, bloque: x.bloque_id || null })), push.id);
// Marca en el DOM: si la página se pintara entera, desaparece.
const marcar = () => p.evaluate(() => { document.getElementById('cons-col-rutina').dataset.marca = 'sigo'; document.getElementById('cons-col-gal').dataset.marca = 'sigo'; });
const sigue = () => p.evaluate(() => document.getElementById('cons-col-rutina')?.dataset.marca === 'sigo' && document.getElementById('cons-col-gal')?.dataset.marca === 'sigo');
let p;

const partes = () => p.evaluate(() => _ent.rutina.ejercicios.map(x => x.momento));
const enPantalla = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-seccion]')].map(s => [s.dataset.seccion, [...s.querySelectorAll('.ent-fila')].map(f => f.dataset.re)])));
const ordenadas = (l) => l.every((x, i) => x && (!i || ['calentamiento', 'principal', 'enfriamiento'].indexOf(x) >= ['calentamiento', 'principal', 'enfriamiento'].indexOf(l[i - 1])));
const guardado = () => p.evaluate((rid) => TABLAS_FALSAS.rutina_ejercicios.filter(x => x.rutina_id === rid).sort((a, b) => a.orden - b.orden).map(x => x.momento), push.id);
const espera = (ms) => p.waitForTimeout(ms);
try {
  const a = await abrir(1600, 900); p = a.p;
  await p.evaluate((id) => entAbrirConstructor(id), push.id);
  await p.waitForSelector('#cons-gal-lista .ent-gal', { timeout: 15000 }); await espera(500);
  const ini = await enPantalla(), todos = (await ids()).length;
  ok('las tres partes, en orden y con todos los ejercicios', Object.keys(ini).join() === 'calentamiento,principal,enfriamiento' && Object.values(ini).flat().length === todos && Object.values(ini).every(l => l.length), JSON.stringify(Object.values(ini).map(l => l.length)));
  ok('solo mirar no guarda nada', (await guardado()).every(x => x == null));
  await p.locator('[data-seccion="enfriamiento"]').evaluate(e => e.scrollIntoView({ block: 'center' })); await espera(300);

  // Arrastrar el último de fuerza al principio del enfriamiento.
  const mueve = ini.principal.at(-1);
  await p.locator(`.ent-fila[data-re="${mueve}"] .ent-agarre`).first().dragTo(p.locator('[data-seccion="enfriamiento"] .ent-hueco').first()); await espera(700);
  let v = await enPantalla();
  ok('arrastrado, queda de primero en Enfriamiento', v.enfriamiento[0] === mueve && !v.principal.includes(mueve), JSON.stringify(v.enfriamiento));
  let g = await guardado();
  ok('y queda guardada la parte de todos, en orden', g.length === todos && ordenadas(g), JSON.stringify(g));

  // La flecha en el borde lo devuelve a Fuerza sin mover a los demás.
  const antes = await ids();
  await p.evaluate((id) => entMoverRE(id, -1), mueve); await espera(500);
  v = await enPantalla();
  ok('la flecha ↑ en el borde lo pasa a la parte de arriba, sin cambiar el orden', v.principal.at(-1) === mueve && JSON.stringify(await ids()) === JSON.stringify(antes));

  // «Añadir aquí».
  await p.locator('[data-sec-aqui="calentamiento"]').click(); await espera(200);
  ok('«Añadir aquí» queda marcado', (await p.locator('[data-sec-aqui="calentamiento"]').getAttribute('aria-pressed')) === 'true');
  const fuerza = await p.evaluate(() => _ent.ejercicios.find(e => e.tipo === 'fuerza' && !_ent.rutina.ejercicios.some(x => x.ejercicio_id === e.id)).id);
  await p.evaluate((id) => entAgregarARutina(id), fuerza); await espera(700);
  v = await enPantalla(); let r = await p.evaluate((id) => _ent.rutina.ejercicios.find(x => x.ejercicio_id === id), fuerza);
  ok('uno de fuerza añadido ahí entra en Calentamiento', r.momento === 'calentamiento' && v.calentamiento.at(-1) === r.id, r.momento);
  await p.locator('[data-sec-aqui="calentamiento"]').click(); await espera(200);
  const f2 = await p.evaluate(() => _ent.ejercicios.find(e => e.tipo === 'fuerza' && !_ent.rutina.ejercicios.some(x => x.ejercicio_id === e.id)).id);
  await p.evaluate((id) => entAgregarARutina(id), f2); await espera(700);
  ok('sin elegir, uno de fuerza va al trabajo principal, no al final de la rutina', (await enPantalla()).principal.at(-1) === await p.evaluate((id) => _ent.rutina.ejercicios.find(x => x.ejercicio_id === id).id, f2));

  // Desde «Más», y un circuito entero.
  await p.evaluate((id) => secMover(id, 'enfriamiento'), r.id); await espera(500);
  ok('desde «Más» también cambia de parte', (await enPantalla()).enfriamiento.includes(r.id));
  const [x, y] = (await enPantalla()).principal.slice(0, 2);
  await p.evaluate(([d, o]) => entJuntarEnCircuito(d, { reId: o }), [x, y]); await espera(500);
  await p.evaluate((id) => secMover(id, 'calentamiento'), y); await espera(500);
  v = await enPantalla();
  ok('un circuito cambia de parte entero', v.calentamiento.includes(x) && v.calentamiento.includes(y));
  g = await guardado();
  ok('al final todo sigue guardado y en orden', ordenadas(g) && ordenadas(await partes()), JSON.stringify(g));

  // Lo recargado de la base se ve igual.
  const pre = await enPantalla(); await p.evaluate(() => entRefrescarRutina()); await espera(400);
  ok('al volver a abrirla se ve igual', JSON.stringify(await enPantalla()) === JSON.stringify(pre));
  await p.evaluate(() => { document.querySelector('[data-seccion="calentamiento"]').scrollIntoView({ block: 'start' }); }); await espera(400);
  await p.screenshot({ path: path.join(CAPTURAS, 'rutina-secciones.png') });

  // Rutina nueva: las tres partes vacías, listas para arrastrar.
  await p.evaluate(() => { _ent.rutina.ejercicios = []; _ent.rutina.bloques = []; entRepintarRutina(); }); await espera(300);
  ok('rutina vacía: tres sitios donde soltar', (await p.locator('[data-seccion] .ent-hueco-fijo').count()) === 3);
  await p.screenshot({ path: path.join(CAPTURAS, 'rutina-secciones-vacia.png') });
  ok('sin errores de JavaScript', !a.errores.length, a.errores.join(' | '));
  await a.ctx.close();

  const c = await abrir(390, 844); p = c.p;
  await p.evaluate((id) => entAbrirConstructor(id), push.id); await p.waitForSelector('[data-seccion]', { timeout: 15000 }); await espera(500);
  ok('teléfono: nada se sale a los lados', await p.evaluate(() => [...document.querySelectorAll('.rs-cab')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)));
  await c.ctx.close();
} catch (e) { ok('se cortó: ' + e.message.split('\n').slice(0, 5).join(' | '), false); }
await b.close(); servidor.close(); console.log(mal ? `\n${mal} MAL` : '\ntodo bien'); process.exit(mal ? 1 : 0);
