// Tablero de Composición: la columna «Meta nutricional» dice si la meta cuadra
// con el peso de hoy y con el objetivo, y qué hacer si no. Solo lee.
// Correr igual que composicion-equipo.mjs.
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
  const otro = (id, nombre) => ({ ...cliente, id, nombre });
  return {
    clientes: [cliente, otro('c1', 'Beto Ruiz'), otro('c2', 'Caro Díaz'), otro('c3', 'Dani Gómez')], seguimientos, pagos: [], pendientes: [],
    mediciones_corporales: [
      { id: 'm1', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(10), peso: 70, grasa_pct: 22 },
      { id: 'm2', user_id: 'coach-1', cliente_id: 'c1', fecha: hace(90), peso: 80, grasa_pct: 18 },
      { id: 'm3', user_id: 'coach-1', cliente_id: 'c3', fecha: hace(5), peso: 60, grasa_pct: 25 },
    ],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    metas_historial: [
      { id: 'g1', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(30), kcal: 2000, proteina_g: 150, carbos_g: 200, grasas_g: 60, peso_kg: 66, grasa_pct: 22, created_at: hace(30) + 'T10:00:00Z' },
      { id: 'g2', user_id: 'coach-1', cliente_id: 'c1', fecha: hace(100), kcal: 2400, proteina_g: 160, carbos_g: 260, grasas_g: 70, peso_kg: 80, grasa_pct: 18, created_at: hace(100) + 'T10:00:00Z' },
      { id: 'g3', user_id: 'coach-1', cliente_id: 'c3', fecha: hace(60), kcal: 1800, proteina_g: 120, carbos_g: 180, grasas_g: 55, created_at: hace(60) + 'T10:00:00Z' },
    ],
    nutricion_insights: [], ia_uso: [], push_pago_log: [],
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
    // Fotos de progreso de Ana: tres de frente (la más vieja con peso de su
    // medición, la nueva con su kg) y una sola de lado (sin comparador).
    fotos_progreso: [
      { id: 'f1', cliente_id: 'c0', fecha: hace(98), pose: 'frente', ruta: 'c0/f1.jpg', peso_kg: 72.2, nota: null },
      { id: 'f2', cliente_id: 'c0', fecha: hace(50), pose: 'frente', ruta: 'c0/f2.jpg', peso_kg: null, nota: 'misma luz' },
      { id: 'f3', cliente_id: 'c0', fecha: hace(1), pose: 'frente', ruta: 'c0/f3.jpg', peso_kg: 70, nota: null },
      { id: 'f4', cliente_id: 'c0', fecha: hace(1), pose: 'lado', ruta: 'c0/f4.jpg', peso_kg: 70, nota: null },
    ],
  };
}
const base = tablas;
const FICHA = { estatura_cm: 170, fecha_nacimiento: '1994-05-10', sexo: 'F', nivel_actividad: 'moderado', pal_factor: 1.55, proteina_g_kg: 2, grasa_pct_kcal: 25 };
function tablasMeta() {
  const T = base(), C = (id, nombre, x = {}) => ({ ...T.clientes[0], ...FICHA, id, nombre, mealtracker_id: null, meta_calorias: null, meta_metodo: null, meta_calculada_en: null, ...x });
  const med = (c, peso, dias, g = null) => ({ id: `md-${c}-${dias}`, cliente_id: c, fecha: hace(dias), peso, grasa_pct: g });
  const met = (c, kcal, peso, dias, x = {}) => ({ id: `mt-${c}`, user_id: 'coach-1', cliente_id: c, fecha: hace(dias), kcal, proteina_g: 130, carbos_g: 200, grasas_g: 60, peso_kg: peso, grasa_pct: null, created_at: hace(dias) + 'T10:00:00Z', ...x });
  T.clientes = [
    C('a', 'Alba', { objetivo: 'Perder grasa', objetivo_calorico: 'deficit_15' }), C('b', 'Beto', { objetivo: 'Perder grasa', objetivo_calorico: 'deficit_15' }),
    C('c', 'Caro', { objetivo: 'Perder grasa', objetivo_calorico: 'superavit_10' }), C('d', 'Dani', { objetivo: 'Ganar músculo', objetivo_calorico: 'superavit_10' }),
    C('e', 'Eli', { objetivo: 'Mantener', objetivo_calorico: 'mantener' }), C('f', 'Fer', { objetivo: 'Mantener', objetivo_calorico: null }), C('g', 'Gabo', { objetivo: 'Perder grasa', objetivo_calorico: 'deficit_15', meta_metodo: 'Gasto real (agente)' }),
  ];
  T.mediciones_corporales = [med('a', 70, 5), med('b', 80, 60), med('b', 74, 4), med('c', 70, 3), med('d', 66, 8), med('e', 70, 90), med('f', 70, 6), med('g', 70, 6)];
  T.metas_historial = [met('a', 0, 70, 5), met('b', 2100, 80, 60), met('c', 2300, 70, 3), met('e', 2000, 70, 90), met('f', 2000, 70, 6), met('g', 1500, 70, 6, { metodo: 'Gasto real (agente)' })];
  return T;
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
  await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; }, tablasMeta());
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



for (const [tag, ancho, alto] of [['ancho', 1440, 900], ['telefono', 390, 844]]) {
  console.log(`\n${tag} (${ancho}px)`);
  const a = await abrir(ancho, alto), p = a.p;
  // La meta de Alba es la que da la calculadora con su peso y objetivo de hoy.
  await p.evaluate(() => { const c = TABLAS_FALSAS.clientes.find(x => x.id === 'a'); TABLAS_FALSAS.metas_historial.find(m => m.cliente_id === 'a').kcal = metaSugeridaDesdeMedicion(c, 70, null).meta.redondeo.kcal; });
  const antes = await p.evaluate(() => JSON.stringify([TABLAS_FALSAS.metas_historial, TABLAS_FALSAS.clientes]));
  await p.evaluate(() => navigate('composicion')); await p.waitForSelector('[data-tb-tabla="comp"]', { timeout: 15000 });
  const fila = async (id) => (await p.locator(`[data-tb-fila="${id}"] [data-tb-meta]`).innerText()).replace(/\s+/g, ' ');
  const F = {}; for (const id of 'abcdefg') F[id] = await fila(id);
  ok(`${tag} · la meta que cuadra con su peso y objetivo sale «Al día»`, /^Al día .*kcal, con 70 kg$/.test(F.a), F.a);
  ok(`${tag} · bajó 6 kg: dice a cuánto ajustarla y por qué`, /Ajustar a [\d.]+ tiene 2\.100 kcal; bajó 6 kg Ajustar/.test(F.b), F.b);
  ok(`${tag} · quiere bajar y tiene superávit: no va con su objetivo`, /No va con su objetivo 2\.300 kcal es para subir de peso/.test(F.c), F.c);
  ok(`${tag} · sin meta, con medición: «Calcular»`, /Sin meta ya se puede calcular Calcular/.test(F.d), F.d);
  ok(`${tag} · medición de 90 días: no se sabe, sin botón`, /^No se sabe 2\.000 kcal; su medición es vieja$/.test(F.e), F.e);
  ok(`${tag} · sin objetivo en la ficha no se afirma que esté al día`, /2\.000 kcal cuadra con su peso; falta su objetivo/.test(F.f), F.f);
  ok(`${tag} · una meta por su gasto real no se marca mal por no dar igual a la fórmula`, /^Al día 1\.500 kcal/.test(F.g), F.g);
  ok(`${tag} · arriba cuenta 3 por ajustar`, /Meta por ajustar\s*3/.test(await p.locator('[data-tb-filtros="comp"]').innerText()));
  await p.locator('[data-tb-tabla="comp"] th', { hasText: 'Meta nutricional' }).click(); await p.waitForTimeout(200);
  const orden = await p.locator('[data-tb-fila]').evaluateAll(e => e.map(x => x.dataset.tbFila).join(''));
  ok(`${tag} · al ordenar, primero lo que hay que atender (${orden})`, orden[0] === 'd' && 'bc'.includes(orden[1]) && 'ag'.includes(orden[6]));
  ok(`${tag} · sin scroll de lado en la página`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ok(`${tag} · no cambió nada: solo lee`, antes === await p.evaluate(() => JSON.stringify([TABLAS_FALSAS.metas_historial, TABLAS_FALSAS.clientes])));
  if (tag === 'ancho') await p.screenshot({ path: path.join(CAPTURAS, 'composicion-meta.png'), fullPage: true });
  await p.locator('[data-tb-fila="b"] [data-tb-meta-ir]').click(); await p.waitForTimeout(1200);
  ok(`${tag} · «Ajustar» abre la calculadora de esa persona`, /Composición · Beto/.test(await p.locator('#view').innerText()) && await p.evaluate(() => _comp.tab === 'calculadora'));
  ok(`${tag} · sin errores de JavaScript`, a.errores.length === 0, a.errores.join(' | '));
  await a.ctx.close();
}
await b.close(); servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
