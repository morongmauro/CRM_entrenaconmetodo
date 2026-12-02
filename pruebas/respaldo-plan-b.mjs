// Rutinas de respaldo (Plan B) en el CRM: la marca en «Datos de la rutina»,
// no ocupan día, el día que se usó dice «en lugar de» y, debajo del
// calendario, cuántas veces la usó y el aviso si la usa mucho.
//
//   TAILWIND_CSS=/ruta/tailwind.css node pruebas/respaldo-plan-b.mjs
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

const c18 = fixture.fases.find(f => f.nombre === 'Ciclo 18');   // 7 sep, 5 semanas
fixture.rutinas.forEach(r => { r.complementaria = false; r.respaldo = false; });
fixture.rutinas.push({ ...fixture.rutinas.find(r => r.fase_id === c18.id), id: 'rp-casa', nombre: 'En casa · peso corporal', dia_orden: 9,
  dias_semana: [], dia_semana: null, complementaria: false, respaldo: true });
// Lunes 14: le tocaba Upper e hizo la de casa. También el 16 y el 18.
fixture.sesiones = fixture.sesiones.filter(x => !['2026-09-14', '2026-09-16'].includes(x.fecha));
['2026-09-14', '2026-09-16', '2026-09-18', '2026-09-21', '2026-09-22', '2026-09-24', '2026-09-25', '2026-09-28', '2026-10-01', '2026-10-02'].forEach((f, k) => fixture.sesiones.push({ id: 'ses-rp' + k, cliente_id: 'c0', rutina_id: 'rp-casa', fase_id: c18.id, fecha: f, estado: 'completada' }));
const idDe = (n) => fixture.rutinas.find(r => r.nombre === n && r.fase_id === c18.id).id;

for (const [tag, ancho, alto] of [['ancho', 1440, 900], ['telefono', 390, 844]]) {
  console.log(`\n${tag} (${ancho}px)`);
  const { p, ctx, errores } = await abrir(ancho, alto);
  await p.evaluate(() => { fmt.hoy = () => '2026-10-10'; return verEntrenamientoCliente('c0'); });
  await p.waitForSelector('[data-cal-lote]', { timeout: 15000 });
  await p.evaluate((id) => entVerFase(id), c18.id);
  await p.waitForTimeout(900);
  await p.evaluate(() => { _ent.mes = '2026-09'; return entVistaClientes(); });
  await p.waitForTimeout(1500);
  const chips = (f) => p.locator(`.ent-celda[data-fecha="${f}"] .ent-chip-rutina .ent-chip-txt`).allInnerTexts();
  ok(`${tag} · la de respaldo no ocupa ningún día ni sale como «sin día»`, !(await p.locator('.ent-chip-rutina[data-rutina="rp-casa"]').count()) && await p.locator('text=sin día en la semana').count() === 0);
  const sus = p.locator('.ent-celda[data-fecha="2026-09-14"] [data-respaldo-hecha]');
  ok(`${tag} · lunes 14: «En casa» hecha, «en lugar de» la del día, y la del día tenue (no falta)`, (await sus.count()) === 1 && /en lugar de/.test(await sus.innerText())
    && await p.locator('.ent-celda[data-fecha="2026-09-14"] .ent-chip-rutina[data-reemplazada]').count() === 1, `${await sus.innerText().catch(() => '')} | ${(await chips('2026-09-14')).join()}`);
  await p.waitForSelector('[data-respaldo-usos="rp-casa"]:not(:has-text("Buscando"))', { timeout: 5000 }).catch(() => {});
  const usos = await p.locator('[data-respaldo-usos="rp-casa"]').innerText();
  ok(`${tag} · debajo: «La usó 10 veces» con los días y en lugar de qué`, /La usó 10 veces/.test(usos) && /vie 2 oct/.test(usos) && /en lugar de/.test(usos), usos);
  ok(`${tag} · el aviso de que la usa mucho`, await p.locator('[data-respaldo-mucho]').count() === 1, await p.locator('[data-cal-respaldo]').innerText());
  if (tag === 'ancho') {
    await p.locator('.ent-celda[data-fecha="2026-09-14"]').screenshot({ path: path.join(CAPTURAS, 'respaldo-celda.png') }).catch(() => {});
    await p.locator('[data-cal-respaldo]').screenshot({ path: path.join(CAPTURAS, 'respaldo-pie.png') }).catch(() => {});
    // La marca en «Datos de la rutina».
    const pull = idDe('Pull Training');
    await p.evaluate((id) => entAbrirConstructor(id), pull);
    await p.waitForTimeout(1200);
    await p.evaluate(() => entEditarDatosRutina());
    await p.waitForSelector('[data-rp-editor]', { timeout: 5000 });
    ok(`${tag} · «Datos de la rutina» trae «De respaldo» (apagada)`, !(await p.locator('#rt2-respaldo').isChecked()));
    await p.locator('#rt2-respaldo').check();
    await p.locator('#modal-content').screenshot({ path: path.join(CAPTURAS, 'respaldo-editor.png') }).catch(() => {});
    await p.evaluate(() => entGuardarDatosRutina());
    await p.waitForTimeout(900);
    const r = await p.evaluate((id) => TABLAS_FALSAS.rutinas.find(x => x.id === id), pull);
    ok(`${tag} · al guardarla queda de respaldo y sin días`, r.respaldo === true && JSON.stringify(r.dias_semana) === '[]' && r.complementaria === false, JSON.stringify(r));
  }
  ok(`${tag} · sin errores en la página`, errores.length === 0, errores.join(' | '));
  await ctx.close();
}
await b.close(); servidor.close();
console.log(mal ? `\n${mal} mal` : '\ntodo bien');
process.exit(mal ? 1 : 0);
