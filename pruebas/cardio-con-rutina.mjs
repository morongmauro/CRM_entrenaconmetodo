// El cardio de después de entrenar está atado a su rutina: si el cliente la
// pasa a otro día, en tu calendario sale en ese día; quitarlo o moverlo toca
// solo esa fecha del plan.   NODE_PATH=… TAILWIND_CSS=… node pruebas/cardio-con-rutina.mjs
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
  const re = fixture.rutina_ejercicios.map(x => ({ ...x, ejercicios: ej.get(x.ejercicio_id) }));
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
    eventos: [], evento_registros: [], rutina_movimientos: [],
    actividades_catalogo: [
      { slug: 'cinta', nombre: 'Caminadora', categoria: 'cardio', icono: '🏃', orden: 10, activo: true },
      { slug: 'escaladora', nombre: 'Escaladora', categoria: 'cardio', icono: '🪜', orden: 40, activo: true },
      { slug: 'caminata', nombre: 'Caminata', categoria: 'cardio', icono: '🚶', orden: 70, activo: true },
      { slug: 'running', nombre: 'Running en calle', categoria: 'cardio', icono: '👟', orden: 60, activo: true },
      { slug: 'natacion', nombre: 'Natación', categoria: 'deporte', icono: '🏊', orden: 100, activo: true },
      { slug: 'tenis', nombre: 'Tenis', categoria: 'deporte', icono: '🎾', orden: 110, activo: true },
      { slug: 'yoga', nombre: 'Yoga', categoria: 'movilidad', icono: '🧘', orden: 200, activo: true },
      { slug: 'otro', nombre: 'Otra actividad', categoria: 'otro', icono: '✨', orden: 900, activo: true },
    ],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}

const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };

async function abrir(ancho, alto) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 });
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


const { p, errores } = await abrir(1440, 1000);
await p.evaluate(() => verEntrenamientoCliente('c0'));
await p.waitForSelector('[data-cal-actividad]', { timeout: 15000 });
// Un ciclo desde este lunes, con el cardio el primer día que tiene rutina.
const d = await p.evaluate(async () => {
  const f = TABLAS_FALSAS.fases.find(x => x.nombre === 'Ciclo 18'), hoy = fmt.hoy();
  let lunes = hoy; while (evtCodigoDe(lunes) !== 'L') lunes = evtSumarDias(lunes, -1);
  f.fecha_inicio = lunes; f.semanas = 6; f.estado = 'activa'; f.visible_cliente = true;
  TABLAS_FALSAS.sesiones.length = 0;
  _ent.fases = null; _ent.faseId = f.id; await verEntrenamientoCliente('c0'); await new Promise(r => setTimeout(r, 900));
  _ent.mes = null; entVerFase(f.id); await new Promise(r => setTimeout(r, 900));
  const rd = _ent.rutinaDe, sem = Array.from({ length: 7 }, (_, i) => evtSumarDias(evtSumarDias(lunes, 7), i));
  const con = sem.filter(x => rd(x)), sin = sem.filter(x => !rd(x));
  return { fase: f.id, con, sin, r: rd(con[0]).id, r2: con[1] && rd(con[1]).id };
});
const pintar = () => p.evaluate(async (desde) => { _ent.mes = desde.slice(0, 7); _ent.eventosCache = null; entVistaClientes(); await new Promise(r => setTimeout(r, 1100)); }, d.con[0]);
const donde = (id) => p.evaluate((x) => [...document.querySelectorAll(`#ent-cal [data-evento="${x}"]`)].map(e => e.closest('[data-fecha]').dataset.fecha), id);
const cod = (f) => 'LMXJVSD'[(new Date(f + 'T12:00:00Z').getUTCDay() + 6) % 7];
await p.evaluate(({ fase, c }) => TABLAS_FALSAS.eventos.push({ id: 'ev1', cliente_id: 'c0', fase_id: fase, tipo: 'actividad', titulo: 'Cardio después de entrenar', dias_semana: [c], semanas: [2], fecha: null, visible_cliente: true, created_at: '2026-01-01T00:00:00Z' }), { fase: d.fase, c: cod(d.con[0]) });
await pintar();
ok('sale en el día de su rutina', (await donde('ev1')).join() === d.con[0], JSON.stringify([await donde('ev1'), d]));
await p.locator('#ent-cal').screenshot({ path: path.join(CAPTURAS, 'cardio-rutina-antes.png') });
await p.evaluate(({ d }) => { TABLAS_FALSAS.rutina_movimientos.push({ id: 'm1', cliente_id: 'c0', fase_id: d.fase, rutina_id: d.r, desde: d.con[0], hasta: d.sin[0], origen: 'cliente', created_at: '2026-12-01T00:00:00Z' }); }, { d });
await pintar();
ok('el cliente pasa la rutina a otro día y el cardio va con ella', (await donde('ev1')).join() === d.sin[0], JSON.stringify([await donde('ev1'), d]));
await p.locator('#ent-cal').screenshot({ path: path.join(CAPTURAS, 'cardio-rutina-despues.png') });
await p.evaluate((f) => entDiaPanel(f), d.sin[0]);
ok('el panel de ese día lo muestra', await p.locator('#modal-content [data-dia-evento="ev1"]').count() === 1);
await p.evaluate((f) => entQuitarEventoDia('ev1', f), d.sin[0]); await p.waitForTimeout(500);
const ex = await p.evaluate(() => TABLAS_FALSAS.eventos.find(e => e.id === 'ev1').fechas_excluidas);
ok('quitarlo de ahí quita solo su fecha del plan, sin preguntar', JSON.stringify(ex) === JSON.stringify([d.con[0]]), JSON.stringify(ex));
await pintar(); ok('…y ya no sale', (await donde('ev1')).length === 0, JSON.stringify(await donde('ev1')));
ok('sin errores en la página', !errores.length, errores.join(' | '));
await b.close(); servidor.close(); console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0);
