// Calendario del CRM sin parpadeo: al repintar después de un cambio, lo que
// ya estaba (con sus ✓ y eventos) no desaparece mientras llega lo nuevo, y
// la pestaña Rutinas trae el botón «Plan B».
//   TAILWIND_CSS=/ruta/tailwind.css node pruebas/calendario-sin-parpadeo.mjs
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
const c18 = fixture.fases.find(f => f.nombre === 'Ciclo 18');
fixture.rutinas.forEach(r => { r.respaldo = false; });
fixture.rutinas.push({ ...fixture.rutinas.find(r => r.fase_id === c18.id), id: 'rp-b', nombre: 'Plan B', dia_orden: 9, dias_semana: [], dia_semana: null, respaldo: false });
const { p, ctx, errores } = await abrir(1280, 900);
await p.evaluate(() => { fmt.hoy = () => '2026-09-20'; return verEntrenamientoCliente('c0'); });
await p.waitForSelector('[data-cal-lote]', { timeout: 15000 });
await p.evaluate((id) => entVerFase(id), c18.id);
await p.waitForTimeout(1500);
const antes = await p.locator('#ent-cal [data-cal-entreno]').count();
// Repintar (como después de mover o quitar algo) y vigilar lo que se ve.
const min = await p.evaluate(async () => {
  let minimo = Infinity;
  const mirar = () => { const n = document.querySelectorAll('#ent-cal [data-cal-entreno]').length; if (n < minimo) minimo = n; };
  const obs = new MutationObserver(mirar); obs.observe(document.body, { childList: true, subtree: true });
  const y0 = document.scrollingElement.scrollTop;
  await entVistaClientes(); await new Promise(r => setTimeout(r, 1200));
  obs.disconnect(); mirar();
  return { minimo, y0, y1: document.scrollingElement.scrollTop };
});
ok2('al repintar, el calendario nunca se queda sin lo que ya mostraba (los ✓ de lo entrenado)', antes > 0 && min.minimo === antes, `antes ${antes} · mínimo ${min.minimo}`);
// Pestaña Rutinas: «Plan B» sin abrir nada, y el aviso si el nombre suena a Plan B.
await p.evaluate(() => entSubtab('rutinas')); await p.waitForTimeout(1200);
ok2('Rutinas: la llamada «Plan B» sin marcar trae el aviso y su botón', await p.locator('[data-ent-rutina="rp-b"] [data-rp-aviso]').count() === 1 && await p.locator('[data-rp-aviso]').count() === 1);
await p.locator('[data-ent-rutina="rp-b"]').click();
await p.locator('[data-rp-toggle="rp-b"]').click(); await p.waitForTimeout(1200);
const fila = await p.evaluate(() => TABLAS_FALSAS.rutinas.find(r => r.id === 'rp-b'));
ok2('un toque en «Plan B» la marca de respaldo (sin días)', fila.respaldo === true && JSON.stringify(fila.dias_semana) === '[]', JSON.stringify(fila));
ok2('…y el botón queda «✓ Plan B» sin aviso', /✓ Plan B/.test(await p.locator('[data-rp-toggle="rp-b"]').innerText()) && await p.locator('[data-rp-aviso]').count() === 0);
ok2('…y pasa a la sección «Plan B · rutinas de respaldo»', await p.locator('[data-planb-seccion] [data-rutina-planb="rp-b"]').count() === 1);
if (process.env.FOTO) { await p.locator('[data-planb-seccion]').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(import.meta.dirname, 'capturas', 'plan-b-rutinas.png') }); }
if (process.env.FOTO) await p.locator('[data-planb-seccion]').screenshot({ path: path.join(import.meta.dirname, 'capturas', 'plan-b-seccion.png') });
// Otra más: «+ Rutina Plan B» crea una nueva ya de respaldo (puede haber varias).
await p.locator('[data-planb-nueva]').click(); await p.waitForTimeout(500);
await p.fill('#rt-nombre', 'Rodilla Recovery');
await p.locator('button:has-text("Crear y construir")').click(); await p.waitForTimeout(1500);
const nueva = await p.evaluate(() => TABLAS_FALSAS.rutinas.find(r => r.nombre === 'Rodilla Recovery'));
ok2('«+ Rutina Plan B» crea otra ya de respaldo (sin días)', nueva && nueva.respaldo === true && JSON.stringify(nueva.dias_semana) === '[]', JSON.stringify(nueva));
ok2('sin errores en la página', errores.length === 0, errores.join(' | '));
await ctx.close(); await b.close(); servidor.close();
console.log(mal2 ? `\n${mal2} mal` : '\ntodo bien'); process.exit(mal2 ? 1 : 0);
