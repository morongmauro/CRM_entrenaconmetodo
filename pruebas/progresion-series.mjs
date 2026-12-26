// Progresión serie por serie (progresion-series.js): la tabla de cada ejercicio
// en Seguimiento → Entrenamiento y en la nota del constructor de rutinas.
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/progresion-series.mjs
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

const iso = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + n); return d.toISOString().slice(0, 10); };
// La semana que se mira es la pasada si hoy es lunes: el entreno va el lunes de esta.
const DIAS = [-21, -14, -7, 0].map(iso);
const EJ = [['e1', 'Barbell Bench Press', 'Press banca con barra', 'empuje_horizontal'], ['e2', 'Incline Dumbbell Press', 'Press inclinado con mancuernas', 'empuje_horizontal'], ['e3', 'Cable Fly', 'Aperturas en polea', 'empuje_horizontal'], ['e4', 'Push Up', 'Flexión de brazos', 'empuje_horizontal'], ['e5', 'Lat Pulldown', 'Jalón al pecho', 'traccion_vertical']]
  .map(([id, nombre, alias, patron]) => ({ id, user_id: 'coach-1', nombre, alias, patron, tipo: 'fuerza', segmento: 'tren_superior', musculos: ['pectoral_mayor'], archivado: false, video_fuente: 'ninguno' }));
// ejercicio → por día → series [peso, reps, unidad]
const REG = {
  e1: [[[55, 12], [55, 12], [55, 10], [55, 9]], [[57.5, 12], [57.5, 11], [57.5, 10], [55, 9]], [[60, 12], [60, 11], [57.5, 12], [57.5, 10]], [[62.5, 11], [60, 12], [60, 10], [57.5, 9]]],
  e2: [[[20, 12], [20, 11], [20, 10]], [[20, 12], [20, 12], [20, 11]], [[22, 10], [22, 10], [20, 12]], [[22, 12], [22, 11], [22, 9]]],
  e3: [null, [[30, 15, 'lb'], [30, 15, 'lb'], [30, 14, 'lb']], [[35, 12, 'lb'], [35, 12, 'lb'], [35, 12, 'lb']], [[35, 12, 'lb'], [35, 12, 'lb'], [35, 12, 'lb']]],
  e4: [[[null, 10], [null, 8]], null, [[null, 12], [null, 9]], [[null, 11], [null, 9], [null, 8]]],
  e5: [[[40, 12], [40, 12]], [[45, 10], [45, 10]], null, null],
};
function tablas() {
  const ej = new Map(EJ.map(e => [e.id, e]));
  const sesiones = DIAS.map((fecha, i) => ({ id: 's' + i, user_id: 'coach-1', cliente_id: 'c0', fecha, estado: 'completada', rutina_id: i < 1 ? 'r0' : 'r1', fase_id: i < 1 ? 'f0' : 'f1', origen: i ? 'cliente' : 'importada', rpe: 7, created_at: fecha + 'T14:00:00Z', rutinas: { nombre: 'Push' } }));
  const series_log = Object.entries(REG).flatMap(([id, dias]) => dias.flatMap((d, i) => (d || []).map(([peso, reps, unidad], k) => ({ id: `${id}${i}${k}`, sesion_id: 's' + i, ejercicio_id: id, serie_num: k + 1, peso, reps, unidad: unidad || 'kg', completada: true, ejercicios: { nombre: ej.get(id).nombre, alias: ej.get(id).alias } }))));
  const re = ['r0', 'r1', 'r2'].flatMap(r => EJ.slice(0, 4).map((e, i) => ({ id: r + e.id, rutina_id: r, ejercicio_id: e.id, orden: i + 1, series: i ? 3 : 4, reps: '8-12', descanso_seg: 90, ejercicios: e })));
  return {
    clientes: [{ id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', dias_entreno: ['L'], dias_entreno_cantidad: 1, objetivo: 'Ganar músculo', lugar_entreno: 'gym', monto: 280000, moneda: 'COP', dia_pago: 5, fecha_inicio: iso(-200), created_at: iso(-200) + 'T00:00:00Z' }],
    seguimientos: [], pagos: [], pendientes: [], mediciones_corporales: [], settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    fases: [['f0', 'Ciclo 18', -42, 4, 'finalizada'], ['f1', 'Ciclo 19', -14, 4, 'activa'], ['f2', 'Ciclo 20', 14, 4, 'activa']].map(([id, nombre, d, semanas, estado], orden) => ({ id, user_id: 'coach-1', cliente_id: 'c0', nombre, fecha_inicio: iso(d), semanas, estado, orden, visible_cliente: id !== 'f2', dias_semana: ['L'], created_at: iso(d) + 'T00:00:00Z' })),
    rutinas: [['r0', 'f0'], ['r1', 'f1'], ['r2', 'f2']].map(([id, fase_id]) => ({ id, fase_id, cliente_id: 'c0', user_id: 'coach-1', nombre: 'Push', dia_orden: 1, dias_semana: ['L'], archivada: false, duracion_estimada_min: 55 })),
    rutina_ejercicios: re, rutina_bloques: [], sesiones, series_log, ejercicios: EJ, trainerize_resumen: [],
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

for (const [tag, w, h] of [['ancho', 1600, 1000], ['telefono', 390, 844]].filter(x => !process.env.SOLO || x[0] === process.env.SOLO)) {
  console.log(`\n${tag} (${w}px)`);
  const { ctx, p, errores } = await abrir(w, h);
  const limpio = async (l) => (await l.innerText()).replace(/\s+/g, ' ');

  // 1. Seguimiento → Entrenamiento.
  await p.evaluate(() => segIr('c0'));
  await p.locator('[data-st-tabs]').waitFor({ timeout: 15000 });
  await p.locator('[data-st-tab-btn="entreno"]').click();
  // El tablero nuevo va primero; esta tabla completa (ciclos, otros ejercicios) está en «Gráficas de fuerza».
  await p.locator('[data-se-mas="graficas"]').click({ timeout: 15000 });
  const det = p.locator('[data-prg-det]');
  await det.locator('[data-prg-tabla]').waitFor({ timeout: 15000 });
  await p.locator('[data-prg-fila="e1"]').click(); await p.waitForTimeout(400);
  let t = await limpio(det);
  ok(`${tag} · press banca: cada serie con peso × reps de las 4 veces`, /62,5 × 11/.test(t) && /60 × 12/.test(t) && /55 × 9/.test(t) && await det.locator('tbody tr').count() === 4 && await det.locator('thead th').count() === 5, t.slice(0, 400));
  ok(`${tag} · cada serie contra la misma de la vez anterior (+2,5 kg, +1 rep, −1 rep, igual)`, /▲ \+2,5 kg/.test(t) && /▲ \+1 rep/.test(t) && /▼ −1 rep/.test(t) && /= igual/.test(t), t);
  ok(`${tag} · promedio del día (60 kg y 10,5 reps) y en cuántas series subió (3 de 4)`, /Promedio.*60 kg 10,5 reps/.test(t) && /3 de 4 series/.test(t), t);
  ok(`${tag} · lo que le mandaste y el resumen`, /Le mandaste 4 series de 8-12 reps · Ciclo 19/.test(t) && /peso promedio de 55 a 60 kg \(\+5 kg\)/.test(t) && /subió en las series 1, 2 y 3; bajó en la serie 4/.test(t), t);
  if (tag === 'ancho') { await p.mouse.move(5, 5); await p.waitForTimeout(3500); await p.locator('.prg-g').screenshot({ path: path.join(CAPTURAS, 'progresion-seguimiento.png') }); }
  else { ok(`${tag} · abre mostrando la última vez, no la más vieja`, await det.evaluate(d => { const u = d.querySelector('thead .ult').getBoundingClientRect(), c = d.getBoundingClientRect(); return u.right <= c.right + 1 && u.left >= c.left; }));
    await p.waitForTimeout(3500); await det.screenshot({ path: path.join(CAPTURAS, 'progresion-seguimiento-telefono.png') }); ok(`${tag} · sin scroll de lado en la página`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); }
  await det.locator('[data-prg-vista="anterior"]').click(); await p.waitForTimeout(200);
  ok(`${tag} · «Ciclo anterior»: solo ese día`, await det.locator('thead th').count() === 2);
  await det.locator('[data-prg-vista="ciclo"]').click(); await p.waitForTimeout(200);
  ok(`${tag} · «Este ciclo»: 3 veces, y la primera se sigue comparando con el ciclo anterior`, await det.locator('thead th').count() === 4 && await det.locator('tbody tr').first().locator('.prg-sube').count() === 3);
  const uno = await det.locator('[data-prg-nombre]').innerText();
  await det.locator('[data-prg-sig]').click(); await p.waitForTimeout(200);
  ok(`${tag} · «Siguiente» pasa al otro ejercicio`, await det.locator('[data-prg-nombre]').innerText() !== uno);
  await p.evaluate(() => { prgVista('ultimas'); prgElegir('e3'); }); t = await limpio(det);
  ok(`${tag} · en libras: compara y promedia en lb`, /lb × reps/.test(t) && /\+5 lb/.test(t) && /35 lb/.test(t), t);
  await p.evaluate(() => prgElegir('e4')); t = await limpio(det);
  ok(`${tag} · sin peso: solo reps, y una serie nueva no cuenta como subida`, /11 reps ▼ −1 rep/.test(t) && !/kg/.test(t) && /0 de 2 series/.test(t), t);
  await det.locator('[data-prg-otro]').selectOption('e5'); await p.waitForTimeout(200); t = await limpio(det);
  ok(`${tag} · también los que no hizo esta semana`, /45 × 10/.test(t), t);

  // 2. El constructor: la nota de cada ejercicio, con sus últimas 3 veces.
  await p.evaluate(() => entAbrirConstructor('r2'));
  await p.locator('[data-asi-ej="e1"] [data-prg-nota]').first().waitFor({ state: 'attached', timeout: 15000 });
  await p.waitForTimeout(700);
  const nota = p.locator('#asi-contenido [data-asi-ej="e1"]').first();
  t = await nota.evaluate(e => e.textContent.replace(/\s+/g, ' '));
  ok(`${tag} · constructor: últimas 3 veces, serie por serie, con promedio y la sugerencia`, await nota.locator('thead th').count() === 4 && await nota.locator('tbody tr').count() === 4 && /62,5 × 11▲/.test(t) && /57,5 × 9▼/.test(t) && /Prom\..*60 × 10,5/.test(t) && await nota.locator('.rounded-lg.border').count() === 1, t);
  await p.screenshot({ path: path.join(CAPTURAS, `progresion-constructor-${tag}.png`) });
  if (tag === 'ancho') {
    await p.waitForTimeout(3500); await p.locator('#asi-contenido details').first().screenshot({ path: path.join(CAPTURAS, 'progresion-nota.png') });
    // En la mesa de 4 columnas la nota cabe junto a su ejercicio, con la sugerencia a la vista.
    await p.getByRole('button', { name: /Mesa de trabajo/ }).first().click(); await p.waitForTimeout(1500);
    const cajas = await p.evaluate(() => [...document.querySelectorAll('#m4-hist [data-m4-fila]')].map(e => { const c = e.getBoundingClientRect(), s = e.querySelector('.rounded-lg.border').getBoundingClientRect(), w = e.querySelector('.prg-w'); return [Math.round(c.bottom - s.bottom), w.scrollWidth - w.clientWidth]; }));
    ok(`${tag} · mesa: la tabla y la sugerencia caben junto al ejercicio`, cajas.length === 4 && cajas.every(([a, b]) => a >= 0 && b <= 1), JSON.stringify(cajas));
    await p.screenshot({ path: path.join(CAPTURAS, 'progresion-mesa.png') });
    await p.getByRole('button', { name: /Salir de la mesa/ }).first().click(); await p.waitForTimeout(900);
  }
  await nota.locator('[data-prg-todas]').evaluate(e => e.click());
  await p.locator('[data-prg-modal] [data-prg-tabla]').waitFor({ timeout: 5000 });
  ok(`${tag} · «Ver sus 4 veces» abre la tabla completa`, await p.locator('[data-prg-modal] thead th').count() === 5);
  ok(`${tag} · sin errores`, errores.length === 0, errores.join(' | '));
  await ctx.close();
}
console.log(mal ? `\n${mal} mal` : '\ntodo bien');
await b.close(); servidor.close(); process.exit(mal ? 1 : 0);
