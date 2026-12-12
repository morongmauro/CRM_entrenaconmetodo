// Bandeja › Historial: todo lo que te escribieron en su app y lo que les
// respondiste (a su app, en el ejercicio o por WhatsApp), y las pausas con
// sus días, cuándo vuelven y cómo quedó su fecha de corte.
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/bandeja-historial.mjs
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

const hace = (n) => { const t = new Date(); t.setDate(t.getDate() - n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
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
    clientes: [cliente], seguimientos, pagos: [], pendientes: [],
    // Peso y composición que registró en su app (y la anterior, para la diferencia) + 2 fotos el mismo día.
    mediciones_corporales: [
      { id: 'mc0', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(40), peso: 72, grasa_pct: 26 },
      { id: 'mc1', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(1), peso: 71.2, grasa_pct: 24.8, origen: 'cliente' },
    ],
    fotos_progreso: [
      { id: 'fp1', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(1), pose: 'frente', peso_kg: 71.2, created_at: hace(1) + 'T09:00:00Z' },
      { id: 'fp2', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(1), pose: 'perfil', peso_kg: null, created_at: hace(1) + 'T09:01:00Z' },
    ],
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
    comentarios_coach: [{ id: 'cc1', cliente_id: 'c0', ejercicio_id: fixture.ejercicios[0].id, tipo: 'puntual', texto: 'Hazla en la prensa de al lado, mismo peso', creado_en: hace(0) + 'T11:00:00Z' }],
    respuestas_coach: [{ id: 'rc1', cliente_id: 'c0', nota_clave: 'nota:n2', contexto: null, nota: 'Me molestó el hombro en el press', texto: 'Baja el peso y cuéntame cómo sigue', created_at: hace(1) + 'T12:00:00Z' }],
    seguimiento_mensajes: [{ id: 'sm1', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(4), origen: 'nota', titulo: 'Respuesta por WhatsApp', texto: 'Perfecto, te dejo una rutina de hotel', created_at: hace(4) + 'T15:00:00Z' }],
    ausencias: [{ id: 'au1', cliente_id: 'c0', user_id: 'coach', origen: 'cliente', motivo: 'viaje', desde: '2026-12-20', hasta: '2027-01-04', nota: 'Vacaciones en familia', pausa: 'aprobada', pausa_dias: 16, pausa_resuelta_en: hace(2) + 'T10:00:00Z', created_at: hace(3) + 'T09:00:00Z',
      pausa_cambios: { dias: 16, pago: { dia_antes: 27, dia_nuevo: 12, corte_antes: '2026-12-27', corte_nuevo: '2027-01-12' }, ciclo: { nombre: 'Ciclo 5', fin_antes: '2027-01-10', fin_nuevo: '2027-01-31' } } }],
    notas_entreno: [
      { id: 'n1', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(0), texto: 'No tengo esta máquina en mi gym', leida_en: null, created_at: hace(0) + 'T10:00:00Z', ejercicio_id: fixture.ejercicios[0].id, rutina_id: fixture.rutinas[0].id, ejercicios: { nombre: 'Prensa', alias: 'Leg Press', video_fuente: 'youtube', video_ref: 'vidPrensa01', video_inicio_seg: 0, poster_url: null } },
      { id: 'n2', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(1), texto: 'Me molestó el hombro en el press', leida_en: null, created_at: hace(1) + 'T10:00:00Z', ejercicios: null },
      { id: 'n3', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(4), texto: 'Esta semana viajo, entreno en el hotel', leida_en: hace(3) + 'T12:00:00Z', created_at: hace(4) + 'T10:00:00Z', ejercicios: null },
    ],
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
    if (u.includes('youtube-nocookie.com/embed')) return ruta.fulfill({ contentType: 'text/html', body: '<body style="margin:0;background:#111"></body>' });
    if ((u.includes('img.youtube.com') || u.includes('i.ytimg.com')) && process.env.PREV_IMG && fs.existsSync(process.env.PREV_IMG)) return ruta.fulfill({ contentType: 'image/jpeg', body: fs.readFileSync(process.env.PREV_IMG) });
    if (u.includes('img.youtube.com') || u.includes('i.ytimg.com')) return ruta.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#5F6670"/></svg>' });
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(800);
  return { ctx, p, errores };
}



for (const [tag, ancho, alto] of [['ancho', 1440, 900], ['telefono', 390, 844]]) {
  console.log(`\n${tag}`);
  const a = await abrir(ancho, alto);
  const p = a.p;
  await p.evaluate(() => { _bdj.filtro = 'historial'; navigate('bandeja'); });
  await p.locator('[data-bdh-lista]').waitFor({ timeout: 15000 });
  const t = (await p.locator('[data-bdh-lista]').innerText()).replace(/\s+/g, ' ');
  const it = (k) => p.locator(`[data-bdh-item="${k}"]`);
  const ti = async (k) => (await it(k).innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(`${tag} · llega todo: 3 mensajes y la pausa`, (await p.locator('[data-bdh-item]').count()) >= 4 && /máquina/.test(t) && /hombro/.test(t) && /hotel/.test(t) && /pausar su plan/.test(t), t.slice(0, 300));
  ok(`${tag} · tu respuesta «A su app» va debajo de su nota`, /Baja el peso y cuéntame/.test(await ti('nota:n2')) && /A su app/.test(await ti('nota:n2')), await ti('nota:n2'));
  ok(`${tag} · la respuesta en el ejercicio va debajo de su nota del ejercicio`, /prensa de al lado/.test(await ti('nota:n1')), await ti('nota:n1'));
  ok(`${tag} · la de WhatsApp también`, /rutina de hotel/.test(await ti('nota:n3')) && /Por WhatsApp/.test(await ti('nota:n3')), await ti('nota:n3'));
  const pz = await ti('aus:au1');
  ok(`${tag} · la pausa: 16 días, fuera 20 dic al 4 ene, retoma el 5 ene, corte 27 dic → 12 ene, aprobada`, /16 días/.test(pz) && /Retoma/.test(pz) && /5 (de )?ene/.test(pz) && /Fecha de corte/.test(pz) && /12 (de )?ene/.test(pz) && /Aprobada/.test(pz), pz);
  await p.locator('[data-bdh-buscar]').fill('zzz'); await p.waitForTimeout(200);
  ok(`${tag} · el buscador filtra por cliente`, (await p.locator('[data-bdh-item]').count()) === 0);
  await p.locator('[data-bdh-buscar]').fill('ana'); await p.waitForTimeout(200);
  if (tag === 'ancho') await p.screenshot({ path: path.join(CAPTURAS, 'bandeja-historial.png'), fullPage: true });
  ok(`${tag} · sin scroll de lado`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ok(`${tag} · sin errores de JavaScript`, a.errores.length === 0, a.errores.join(' | '));
  await a.ctx.close();
}
await b.close();
servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
