// Agente del calendario · quitar un evento que está en varios ciclos: usa el
// ciclo abierto en pantalla, sin preguntar, y no toca el ciclo anterior.
//   TAILWIND_CSS=/ruta/tailwind.css node pruebas/agente-quitar-evento.mjs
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
    eventos: [], evento_registros: [], rutina_movimientos: [], rutina_extras: [], rutina_dias_quitados: [],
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

let mal2 = 0; const ok2 = (n, c, x = '') => { if (!c) mal2++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${n}${c ? '' : '  ' + x}`); };
const f18 = fixture.fases.find(f => f.nombre === 'Ciclo 18');
const otra = fixture.fases.find(f => f.id !== f18.id && f.cliente_id === f18.cliente_id);
const { p, ctx, errores } = await abrir(1280, 900);
await p.evaluate(({ a, b }) => {
  TABLAS_FALSAS.eventos = [
    { id: 'ev-pil-18', user_id: 'coach-1', cliente_id: 'c0', fase_id: a, tipo: 'actividad', titulo: 'Pilates', dias_semana: ['L', 'S', 'D'], fecha: null, semanas: null, visible_cliente: null },
    { id: 'ev-pil-ant', user_id: 'coach-1', cliente_id: 'c0', fase_id: b, tipo: 'actividad', titulo: 'Pilates', dias_semana: ['L', 'S', 'D'], fecha: null, semanas: null, visible_cliente: null },
    { id: 'ev-run-18', user_id: 'coach-1', cliente_id: 'c0', fase_id: a, tipo: 'actividad', titulo: 'Running en calle', dias_semana: ['X'], fecha: null, semanas: null, visible_cliente: null },
  ];
  fmt.hoy = () => '2026-09-16';
  return verEntrenamientoCliente('c0');
}, { a: f18.id, b: otra ? otra.id : 'f-otra' });
await p.waitForSelector('[data-cal-lote]', { timeout: 15000 });
await p.evaluate((id) => entVerFase(id), f18.id);
await p.waitForTimeout(1200);
const ve = await p.evaluate(() => RUT_HERRAMIENTAS.ver_eventos({}));
ok2('ver el calendario: solo lo del ciclo abierto (un Pilates, no dos) y avisa que hay más en otros ciclos', ve.eventos.filter(e => e.titulo === 'Pilates').length === 1 && /otros ciclos/.test(ve.en_otros_ciclos || ''), JSON.stringify(ve));
const r = await p.evaluate(() => RUT_HERRAMIENTAS.quitar_evento({ titulo: 'pilates' }));
ok2('«quita pilates»: lo propone sin preguntar cuál', /PROPUESTO/.test(r.estado || '') && !r.error, JSON.stringify(r));
ok2('…solo el del ciclo abierto (Ciclo 18)', /Quitar "Pilates"/.test(r.descripcion || ''), r.descripcion);
await p.evaluate(() => _rut.propuestas[_rut.propuestas.length - 1].aplicar());
await p.waitForTimeout(400);
const quedan = await p.evaluate(() => TABLAS_FALSAS.eventos.map(e => e.id));
ok2('al aplicar: se va el Pilates del ciclo abierto y el del ciclo anterior queda', !quedan.includes('ev-pil-18') && quedan.includes('ev-pil-ant') && quedan.includes('ev-run-18'), JSON.stringify(quedan));
const r2 = await p.evaluate(() => RUT_HERRAMIENTAS.quitar_evento({ titulo: 'Natación' }));
ok2('si no existe, lo dice y lista los que hay', !!r2.error && Array.isArray(r2.eventos_del_cliente), JSON.stringify(r2));
ok2('sin errores en la página', errores.length === 0, errores.join(' | '));
await ctx.close(); await b.close(); servidor.close();
console.log(mal2 ? `\n${mal2} mal` : '\ntodo bien'); process.exit(mal2 ? 1 : 0);
