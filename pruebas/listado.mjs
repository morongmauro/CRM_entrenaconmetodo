// El Listado (listado.js): todos los clientes activos desde varios ángulos
// (tiempo de entreno, cumplimiento, ciclo, pago, meta, performance, app,
// días, composición, seguimiento, último entreno), ordenando por el elegido.
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/progreso-fuerza.mjs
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

// ── Una semana de ejemplo, relativa a hoy ──
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const HOY = iso(new Date());
const mas = (f, n) => { const [y, m, d] = f.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() + n); return iso(x); };
const offset = (f) => { const [y, m, d] = f.split('-').map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; };
// La semana que repasa el diálogo: la actual, y los lunes la que acaba de cerrar (esLunesInicial).
const LUNES = offset(HOY) === 0 ? mas(HOY, -7) : mas(HOY, -offset(HOY));
const L = (k) => mas(LUNES, k);            // esta semana: L(0)=lunes … L(6)=domingo
const P = (k) => mas(LUNES, k - 7);        // semana pasada
// Una hora de ese día, pero nunca en el futuro (un lunes de madrugada las 16:00 aún no llegan).
const TS = (f, h) => new Date(Math.min(Date.parse(`${f}T${h}Z`), Date.now() - 60000)).toISOString();

const PENDIENTES = () => [
  { id: 'p1', user_id: 'coach-1', cliente_id: 'c0', para: 'coach', scope: 'general', descripcion: 'Revisar su técnica de sentadilla', fecha_limite: mas(HOY, -1), prioridad: 'media', estado: 'abierto', created_at: '2026-10-01T10:00:00Z' },
  { id: 'p2', user_id: 'coach-1', cliente_id: 'c0', para: 'coach', scope: 'general', descripcion: 'Preguntarle cómo le fue con el viaje', fecha_limite: mas(HOY, 5), prioridad: 'media', estado: 'abierto', created_at: '2026-10-02T10:00:00Z' },
  { id: 'p3', user_id: 'coach-1', cliente_id: 'c0', para: 'cliente', scope: 'general', descripcion: 'Mandar fotos', fecha_limite: null, prioridad: 'media', estado: 'abierto', created_at: '2026-10-02T10:00:00Z' },
  { id: 'p4', user_id: 'coach-1', cliente_id: 'c0', para: 'coach', scope: 'general', descripcion: 'Vieja ya hecha', fecha_limite: '2026-01-01', prioridad: 'media', estado: 'completado', completado_en: '2026-01-02', created_at: '2026-01-01T10:00:00Z' },
];
function tablasBase() {
  const cliente = { id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', objetivo: 'Ganar músculo', monto: 280000, moneda: 'COP', dia_pago: 5, fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z' };
  const fase = { id: 'f1', user_id: 'coach-1', cliente_id: 'c0', nombre: 'Ciclo 19', semanas: 5, fecha_inicio: mas(LUNES, -14), dias_semana: ['L', 'X', 'V', 'S'], orden: 1, estado: 'activa', visible_cliente: true };
  const rut = (id, nombre, d, o) => ({ id, user_id: 'coach-1', cliente_id: 'c0', fase_id: 'f1', nombre, dia_orden: o, dias_semana: [d], archivada: false, tipo_sesion: 'fuerza' });
  const rutinas = [rut('r1', 'Push', 'L', 1), rut('r2', 'Lower', 'X', 2), rut('r3', 'Pull', 'V', 3), rut('r4', 'Legs', 'S', 4)];
  const ses = (id, fecha, rutina_id, extra = {}) => ({ id, cliente_id: 'c0', fase_id: 'f1', fecha, rutina_id, estado: 'completada', rpe: 7, rutinas: { nombre: rutinas.find(r => r.id === rutina_id).nombre }, ...extra });
  const sesiones = [
    // semana pasada: 3 de 4
    ses('p1', P(0), 'r1'), ses('p2', P(2), 'r2'), ses('p3', P(4), 'r3'),
    // esta semana: lunes y viernes (el miércoles no)
    ses('s1', L(0), 'r1', { rpe: 8, records: [{ nombre: 'Press banca', peso: 60, unidad: 'kg', reps: 8 }] }),
    ses('s2', L(4), 'r3', { rpe: 7 }),
  ].filter(s => s.fecha <= HOY);
  const ejercicios = [{ id: 'e1', nombre: 'Remo con barra', alias: 'Barbell Row' }, { id: 'e2', nombre: 'Press banca', alias: 'Bench Press' }];
  const serie = (id, sesion_id, ejercicio_id, peso) => ({ id, sesion_id, ejercicio_id, serie_num: 1, reps: 8, peso, unidad: 'kg', completada: true, ejercicios: { nombre: ejercicios.find(e => e.id === ejercicio_id).nombre, alias: ejercicios.find(e => e.id === ejercicio_id).alias } });
  const series_log = [serie('l1', 'p3', 'e1', 50), serie('l2', 's2', 'e1', 55), { ...serie('l5', 's2', 'e1', 55), serie_num: 2 }, serie('l3', 'p1', 'e2', 57.5), serie('l4', 's1', 'e2', 60)].filter(x => sesiones.some(s => s.id === x.sesion_id));
  const eventos = [
    { id: 'ev1', cliente_id: 'c0', fase_id: 'f1', tipo: 'actividad', titulo: 'Caminadora', dias_semana: ['M', 'J'], duracion_min: 25, visible_cliente: true, created_at: '2026-01-01' },
    { id: 'ev2', cliente_id: 'c0', fase_id: 'f1', tipo: 'peso', titulo: 'Peso', fecha: L(3), visible_cliente: true, created_at: '2026-01-01' },
  ];
  const evento_registros = [{ id: 'g1', cliente_id: 'c0', evento_id: 'ev1', fecha: L(1), estado: 'hecho' }].filter(r => r.fecha <= HOY);
  const actividades = [{ id: 'a1', cliente_id: 'c0', fecha: P(6), tipo: 'deporte', titulo: 'Fútbol', duracion_min: 60 }];
  const notas_entreno = [{ id: 'n1', user_id: 'coach-1', cliente_id: 'c0', fecha: L(0), rutina_id: 'r1', ejercicio_id: 'e2', texto: 'No tengo esta máquina en mi gym', leida_en: null, created_at: TS(L(0), '10:00:00'), ejercicios: { nombre: 'Press banca', alias: 'Bench Press' } }];
  return {
    clientes: [cliente], seguimientos: [], pagos: [], pendientes: PENDIENTES(), mediciones_corporales: [], fotos_progreso: [],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro', mealtracker_app_url: 'https://mt.prueba', mealtracker_coach_password: 'x' }],
    metas_historial: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
    fases: [fase], rutinas, rutina_ejercicios: [], rutina_bloques: [], sesiones, series_log, ejercicios,
    eventos, evento_registros, actividades, notas_entreno,
    // Lo que se habló y se cambió esta semana
    comentarios_coach: [{ id: 'k1', user_id: 'coach-1', cliente_id: 'c0', ejercicio_id: 'e1', tipo: 'puntual', texto: 'Baja la barra más lento', creado_en: TS(L(0), '15:00:00'), leido_en: null, quitado_en: null }],
    rutina_ejercicios: [{ id: 're1', rutina_id: 'r3', ejercicio_id: 'e1', reps: '6-8', orden: 1 }],
    videos_tecnica: [{ id: 'v1', cliente_id: 'c0', ejercicio_id: 'e2', ejercicio_nombre: 'Bench Press', estado: 'mejorar', pedido_en: P(0), revisado_en: L(0), nota: 'Baja la barra hasta tocar el pecho.', created_at: P(0) }],
    cambios_ejercicio: [{ id: 'x1', user_id: 'coach-1', cliente_id: 'c0', rutina_id: 'r1', rutina_nombre: 'Push', nombre_antes: 'Chest Press Machine', nombre_despues: 'Bench Press', origen: 'alternativas', creado_at: TS(L(0), '16:00:00') }],
    rutina_movimientos: [], rutina_extras: [], rutina_dias_quitados: [],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}
// La comida del Mealtracker: lunes a viernes de esta semana menos el miércoles,
// cerca de la meta en calorías y con la proteína corta.
function comida() {
  const rd = {};
  [0, 1, 3, 4].map(L).filter(f => f <= HOY).forEach(f => { rd[f] = { kcal: 2050, p: 100, goal_kcal: 2100, goal_p: 140 }; });
  [0, 1, 2, 3, 4, 5, 6].map(P).forEach(f => { rd[f] = { kcal: 2000, p: 120, goal_kcal: 2100, goal_p: 140 }; });
  // Su app tiene 2.000 kcal; en el CRM la meta es 2.100 (para «Distinta»).
  return { clients: [{ name: 'Ana Pérez', last_active: HOY, recent_days: rd, goals: { kcal: 2000, p: 140, c: 200, g: 60 } }] };
}

// Un segundo cliente, con números distintos a los de Ana.
function tablas() {
  const T = tablasBase();
  T.clientes.push({ id: 'c1', user_id: 'coach-1', nombre: 'Bruno Díaz', estado: 'activo', sexo: 'M', dias_entreno_cantidad: 3, fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z' });
  T.clientes[0].sexo = 'F'; T.clientes[0].dias_entreno_cantidad = 4;
  // Ana: meta de 2.100 kcal calculada con 62 kg; hoy pesa 59 (amerita cambio). Bruno: sin meta.
  Object.assign(T.clientes[0], { meta_calorias: 2100, meta_proteina_g: 140, meta_carbos_g: 220, meta_grasas_g: 60, meta_calculada_en: mas(HOY, -40) + 'T10:00:00Z' });
  T.metas_historial.push({ id: 'mh1', cliente_id: 'c0', fecha: mas(HOY, -40), kcal: 2100, proteina_g: 140, carbos_g: 220, grasas_g: 60, peso_kg: 62, grasa_pct: 24, origen: 'calculo', created_at: mas(HOY, -40) + 'T10:00:00Z' });
  T.sesiones.forEach(s => { s.duracion_seg = 3000; s.origen = 'cliente'; });
  T.sesiones.push({ id: 'b1', cliente_id: 'c1', fase_id: null, fecha: mas(HOY, -10), rutina_id: 'r1', estado: 'completada', duracion_seg: 4200, origen: 'cliente' });
  T.seguimientos.push(
    { id: 's1', cliente_id: 'c0', semana: '2026-W43', fecha: mas(HOY, -6), score_entreno: 90, score_alim_metas: 85, score_alim_registro: 80, score_global: 85 },
    { id: 's2', cliente_id: 'c1', semana: '2026-W43', fecha: mas(HOY, -6), score_entreno: 40, score_alim_metas: 45, score_alim_registro: 30, score_global: 38 });
  T.mediciones_corporales.push(
    { id: 'm1', cliente_id: 'c0', fecha: mas(HOY, -60), peso: 60, grasa_pct: 24 }, { id: 'm2', cliente_id: 'c0', fecha: mas(HOY, -5), peso: 59, grasa_pct: 22.5 },
    { id: 'm3', cliente_id: 'c1', fecha: mas(HOY, -45), peso: 90, grasa_pct: 28 });
  T.encuesta_app = [{ id: 'e1', cliente_id: 'c0', util: 5, facil: 4, agradable: 5, recomienda: 9 }];
  return T;
}

const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };

async function abrir(ancho, alto, conComida = true) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1 });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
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
    if (u.startsWith('https://mt.prueba/api/coach-auth')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ token: 't', expiresAt: Date.now() + 3600e3 }) });
    if (u.startsWith('https://mt.prueba/api/coach-data')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify(conComida ? comida() : { clients: [] }) });
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(800);
  return { ctx, p, errores };
}

for (const [tag, ancho] of [['ancho', 1440], ['telefono', 390]]) {
  console.log(`\n${tag}`);
  const { ctx, p, errores } = await abrir(ancho, 1100);
  await p.evaluate(() => navigate('listado'));
  await p.locator('[data-lis-tabla]').waitFor({ timeout: 15000 });
  const angulos = await p.locator('[data-lis-angulo]').count();
  ok(`${tag} · Listado: está en el menú y trae los ángulos (${angulos})`, angulos === 13 && await p.locator('.nav-item[data-view="listado"]').count() === 1);
  const filas = await p.locator('[data-lis-fila]').count();
  ok(`${tag} · una fila por cliente activo (${filas})`, filas === 2);
  const ana = await p.locator('[data-lis-fila="c0"]').innerText();
  ok(`${tag} · Ana: tiempo, alineación, performance, app, composición (ISSA) y seguimiento`, /50 min/.test(ana) && /85%/.test(ana) && /9\/10/.test(ana) && /22,5 % grasa/.test(ana) && /Vigente/.test(ana) && /Fit/.test(ana) && /-1,5 pts/.test(ana), ana.replace(/\s+/g, ' ').slice(0, 500));
  // Ordenar por performance: Ana (85) antes que Bruno (38); invertido, al revés.
  await p.locator('[data-lis-angulo="performance"]').click();
  let orden = await p.locator('[data-lis-fila]').evaluateAll(els => els.map(e => e.dataset.lisFila));
  ok(`${tag} · ángulo Performance: lo mejor primero`, JSON.stringify(orden) === '["c0","c1"]' && /1 con 75% o más/.test(await p.locator('[data-lis-resumen]').innerText()), JSON.stringify(orden));
  await p.locator('[data-lis-invertir]').click();
  orden = await p.locator('[data-lis-fila]').evaluateAll(els => els.map(e => e.dataset.lisFila));
  ok(`${tag} · «Ver lo que va peor primero» lo invierte`, JSON.stringify(orden) === '["c1","c0"]', JSON.stringify(orden));
  await p.locator('[data-lis-angulo="tiempo"]').click();
  orden = await p.locator('[data-lis-fila]').evaluateAll(els => els.map(e => e.dataset.lisFila));
  ok(`${tag} · ángulo Tiempo: el que más tarda primero (Bruno 70 min)`, JSON.stringify(orden) === '["c1","c0"]' && /tiempo de entreno/i.test(await p.locator('th.lis-foco').innerText()), JSON.stringify(orden));
  // Meta nutricional: lo que pide acción primero (Bruno sin meta, luego Ana a revisar).
  await p.locator('[data-lis-angulo="nutri"]').click();
  orden = await p.locator('[data-lis-fila]').evaluateAll(els => els.map(e => e.dataset.lisFila));
  const nAna = (await p.locator('[data-lis-fila="c0"] [data-lis-col="nutri"]').innerText()).replace(/\s+/g, ' ');
  const nBru = (await p.locator('[data-lis-fila="c1"] [data-lis-col="nutri"]').innerText()).replace(/\s+/g, ' ');
  ok(`${tag} · Meta nutricional: sin meta primero, luego a revisar`, JSON.stringify(orden) === '["c1","c0"]' && /Ver lo mejor primero/.test(await p.locator('[data-lis-invertir]').getAttribute('title')), JSON.stringify(orden));
  ok(`${tag} · Ana: 2.100 kcal, desde, «Sí, revisar» (bajó 3 kg) y su app muestra otra (2.000)`, /2\.100 kcal/.test(nAna) && /140 g proteína/.test(nAna) && /hace 5 semanas/.test(nAna) && /Sí, revisar/.test(nAna) && /bajó 3 kg/.test(nAna) && /Distinta/.test(nAna) && /2\.000 kcal/.test(nAna), nAna);
  ok(`${tag} · Bruno: «Sin meta» y sin cuenta en la app`, /Sin meta/.test(nBru) && /Sin cuenta en la app/.test(nBru), nBru);
  ok(`${tag} · resumen de Meta nutricional`, /1 con meta · 1 amerita cambio · 1 que su app no muestra bien · 1 sin meta/.test(await p.locator('[data-lis-resumen]').innerText()), await p.locator('[data-lis-resumen]').innerText());
  if (tag === 'ancho') await p.screenshot({ path: path.join(CAPTURAS, 'listado-meta-nutricional.png') });
  // Composición: vencida (Bruno, hace 45 días) antes que vigente.
  await p.locator('[data-lis-angulo="composicion"]').click();
  orden = await p.locator('[data-lis-fila]').evaluateAll(els => els.map(e => e.dataset.lisFila));
  const cBru = (await p.locator('[data-lis-fila="c1"] [data-lis-col="composicion"]').innerText()).replace(/\s+/g, ' ');
  ok(`${tag} · Composición: la vencida primero («Vencida · Hace 45 días»)`, JSON.stringify(orden) === '["c1","c0"]' && /Vencida/.test(cBru) && /Hace 45 días/.test(cBru), JSON.stringify(orden) + ' ' + cBru);
  ok(`${tag} · resumen de Composición`, /2 con medición · 1 vigentes · 1 vencidas · 0 sin medición/.test(await p.locator('[data-lis-resumen]').innerText()), await p.locator('[data-lis-resumen]').innerText());
  for (const [id] of [['cumplimiento'], ['ciclo'], ['pago'], ['meta'], ['app'], ['dias'], ['composicion'], ['seguimiento'], ['actividad'], ['todo']]) await p.locator(`[data-lis-angulo="${id}"]`).click();
  ok(`${tag} · todos los ángulos se abren sin error`, errores.length === 0, errores.join(' | '));
  await p.locator('[data-lis-angulo="performance"]').click();
  await p.screenshot({ path: path.join(CAPTURAS, `listado-${tag}.png`) });
  if (tag === 'telefono') ok(`${tag} · sin scroll de lado en la página (la tabla se desliza dentro de su tarjeta)`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await ctx.close();
}
await b.close(); servidor.close();
console.log(mal ? `\n${mal} falla(s)` : '\ntodo bien');
process.exit(mal ? 1 : 0);
