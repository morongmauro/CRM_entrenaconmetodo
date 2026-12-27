// Tableros globales (tableros.js): Alimentación, Entrenamiento y Composición,
// y el detalle por cliente dentro de Seguimiento. Basado en seguimiento-areas.mjs.
// (Encabezado de seguimiento-areas.mjs): la barra con semáforos, el
// orden de las áreas, «La vez pasada le dijiste» con si cumplió, su rutina sin
// video pedido, la comida con gráfica y recomendaciones, los estancados, la
// medición mensual, la meta desactualizada, la caja para escribirle y
// «Siguiente cliente».
//
//   TAILWIND_CSS=estilos-tailwind.css node pruebas/seguimiento-areas.mjs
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
// «Hoy» es siempre un sábado (el último que pasó): la semana de ejemplo
// tiene entrenos hasta el viernes, y un martes todavía no existen. La prueba
// fija el reloj del navegador en ese día (abrir).
const HOY = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return iso(d); })();
const mas = (f, n) => { const [y, m, d] = f.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() + n); return iso(x); };
const offset = (f) => { const [y, m, d] = f.split('-').map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; };
const LUNES = mas(HOY, -offset(HOY));
const L = (k) => mas(LUNES, k);            // esta semana: L(0)=lunes … L(6)=domingo
const P = (k) => mas(LUNES, k - 7);        // semana pasada


// La comida de los últimos 60 días para el % del ciclo: registra 5 de cada 7
// días; los martes se pasa de su meta (más del 10 %).
const MD = (() => {
  const md = {};
  for (let i = 0; i <= 60; i++) {
    const f = mas(HOY, -i);
    const o = offset(f);
    if (o === 2 || o === 6) continue;              // miércoles y domingo sin registro
    md[f] = { kcal: o === 1 ? 2600 : 2050, goal_kcal: 2100, s: 90, p: 100, c: 230, g: 70, gp: 140, gc: 220, gg: 75, az: o === 1 ? 48 : 18, fib: 21 };
  }
  return md;
})();
function tablas() {
  const cliente = { id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', objetivo: 'Ganar músculo', telefono: '+57 300 111 2233', mealtracker_id: 'u-ana', sexo: 'F', fecha_nacimiento: '1994-01-01', estatura_cm: 165, monto: 280000, moneda: 'COP', dia_pago: 5, fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z' };
  const bruno = { id: 'c1', user_id: 'coach-1', nombre: 'Bruno Díaz', estado: 'activo', telefono: '+57 300 999 0000', fecha_inicio: '2026-03-01', created_at: '2026-01-01T00:00:00Z' };
  const fase = { id: 'f1', user_id: 'coach-1', cliente_id: 'c0', nombre: 'Ciclo 19', semanas: 8, fecha_inicio: mas(LUNES, -21), dias_semana: ['L', 'X', 'V', 'S'], orden: 1, estado: 'activa', visible_cliente: true };
  const rut = (id, nombre, d, o) => ({ id, user_id: 'coach-1', cliente_id: 'c0', fase_id: 'f1', nombre, dia_orden: o, dias_semana: [d], archivada: false, tipo_sesion: 'fuerza' });
  const rutinas = [rut('r1', 'Push', 'L', 1), rut('r2', 'Lower', 'X', 2), rut('r3', 'Pull', 'V', 3), rut('r4', 'Legs', 'S', 4)];
  // El ciclo anterior (Ciclo 18): 4 semanas, solo los lunes.
  const fase0 = { id: 'f0', user_id: 'coach-1', cliente_id: 'c0', nombre: 'Ciclo 18', semanas: 4, fecha_inicio: mas(LUNES, -49), dias_semana: ['L'], orden: 0, estado: 'completada', visible_cliente: true };
  rutinas.push({ ...rut('r0', 'Full body', 'L', 1), fase_id: 'f0' });
  const ses = (id, fecha, rutina_id) => ({ id, cliente_id: 'c0', fase_id: 'f1', fecha, rutina_id, estado: 'completada', rpe: 7, rutinas: { nombre: rutinas.find(r => r.id === rutina_id).nombre } });
  const sesiones = [ses('o1', mas(LUNES, -14), 'r1'), ses('p1', P(0), 'r1'), ses('p3', P(4), 'r3'), ses('s1', L(0), 'r1'), ses('s2', L(4), 'r3')].filter(s => s.fecha <= HOY);
  [-49, -42, -35].forEach((d, k) => sesiones.push({ ...ses(`c${k}`, mas(LUNES, d), 'r1'), rutina_id: 'r0', fase_id: 'f0', rutinas: { nombre: 'Full body' } }));
  const ejercicios = [
    { id: 'e1', nombre: 'Remo con barra', alias: 'Barbell Row', tipo: 'fuerza' }, { id: 'e2', nombre: 'Press banca', alias: 'Bench Press', tipo: 'fuerza' },
    { id: 'e3', nombre: 'Elevación lateral', alias: 'Dumbbell Lateral Raise', tipo: 'fuerza' }, { id: 'e4', nombre: 'Sentadilla con barra', alias: 'Barbell Back Squat', tipo: 'fuerza' },
  ];
  const ej = (id) => { const e = ejercicios.find(x => x.id === id); return { nombre: e.nombre, alias: e.alias }; };
  let k = 0;
  const serie = (sesion_id, ejercicio_id, peso, reps = 8) => ({ id: `l${++k}`, sesion_id, ejercicio_id, serie_num: 1, reps, peso, unidad: 'kg', completada: true, ejercicios: ej(ejercicio_id) });
  const series_log = [
    serie('p3', 'e1', 50), serie('s2', 'e1', 55), serie('p1', 'e2', 57.5), serie('s1', 'e2', 60),
    // Elevación lateral: 12,5 × 10 en sus últimas 3 sesiones → estancado
    serie('o1', 'e3', 12.5, 10), serie('p1', 'e3', 12.5, 10), serie('s1', 'e3', 12.5, 10),
  ].filter(x => sesiones.some(s => s.id === x.sesion_id));
  return {
    clientes: [cliente, bruno], seguimientos: [], pagos: [], pendientes: [], fotos_progreso: [],
    // Última medición hace 40 días (toca la del mes) y la meta calculada con 88 kg (hoy pesa 84).
    mediciones_corporales: [
      { id: 'm1', cliente_id: 'c0', fecha: mas(HOY, -100), peso: 88, grasa_pct: 24 },
      { id: 'm2', cliente_id: 'c0', fecha: mas(HOY, -70), peso: 86, grasa_pct: 23 },
      { id: 'm3', cliente_id: 'c0', fecha: mas(HOY, -40), peso: 84, grasa_pct: 21.5 },
    ],
    metas_historial: [{ id: 'mh1', user_id: 'coach-1', cliente_id: 'c0', fecha: mas(HOY, -100), kcal: 2100, proteina_g: 140, carbos_g: 220, grasas_g: 65, peso_kg: 88, grasa_pct: 24, origen: 'calculo', created_at: mas(HOY, -100) + 'T10:00:00Z' }],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro', mealtracker_app_url: 'https://mt.prueba', mealtracker_coach_password: 'x' }],
    nutricion_insights: [], ia_uso: [], push_pago_log: [],
    fases: [fase0, fase], rutinas, rutina_bloques: [], sesiones, series_log, ejercicios,
    eventos: [], evento_registros: [], actividades: [],
    notas_entreno: [{ id: 'n1', user_id: 'coach-1', cliente_id: 'c0', fecha: L(0), rutina_id: 'r1', ejercicio_id: 'e2', texto: 'No tengo esta máquina en mi gym', leida_en: null, created_at: L(0) + 'T10:00:00Z', ejercicios: { nombre: 'Press banca', alias: 'Bench Press' } }],
    comentarios_coach: [],
    rutina_ejercicios: [{ id: 're1', rutina_id: 'r3', ejercicio_id: 'e1', reps: '6-8', orden: 1 }, { id: 're2', rutina_id: 'r1', ejercicio_id: 'e3', reps: '10-12', orden: 2 }, { id: 're3', rutina_id: 'r2', ejercicio_id: 'e4', reps: '6-8', orden: 1 }],
    videos_tecnica: [{ id: 'v1', cliente_id: 'c0', ejercicio_id: 'e2', ejercicio_nombre: 'Bench Press', estado: 'bien', pedido_en: P(0), revisado_en: L(0), created_at: P(0) }, { id: 'v2', cliente_id: 'c0', ejercicio_id: 'e1', ejercicio_nombre: 'Barbell Row', estado: 'bien', pedido_en: P(0), revisado_en: L(0), created_at: P(0) }],
    cambios_ejercicio: [], rutina_movimientos: [], rutina_extras: [], rutina_dias_quitados: [],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
    // La vez pasada le pediste subir el remo a 55 kg (lo hizo) y su medición (no la ha hecho).
    seguimiento_mensajes: [{ id: 'sm1', user_id: 'coach-1', cliente_id: 'c0', fecha: P(1), origen: 'escrito', titulo: 'Mensaje por WhatsApp', texto: 'Ana, esta semana sube el remo a 55 kg y mándame tu medición del mes.', created_at: P(1) + 'T12:00:00Z' }],
    seguimiento_pedidos: [
      { id: 'sp1', user_id: 'coach-1', cliente_id: 'c0', fecha: P(1), tipo: 'entreno', texto: 'Subir el remo a 55 kg', objetivo: { ejercicio: 'Remo con barra', peso_kg: 55 }, estado: 'pendiente', created_at: P(1) + 'T12:00:00Z' },
      { id: 'sp2', user_id: 'coach-1', cliente_id: 'c0', fecha: P(1), tipo: 'medicion', texto: 'Mandar la medición del mes', objetivo: {}, estado: 'pendiente', created_at: P(1) + 'T12:00:00Z' },
    ],
  };
}
// La app: comida de esta semana (4 días, proteína corta) y una receta cocinada.
function app(accion) {
  const rd = {}, hist = {}, det = {};
  [0, 1, 3, 4].map(L).filter(f => f <= HOY).forEach(f => {
    rd[f] = { kcal: 2050, p: 100, c: 230, g: 70, goal_kcal: 2100, goal_p: 140, goal_c: 220, goal_g: 75 };
    hist[f] = { kcal: 2050, p: 100, c: 230, g: 70 };
    det[f] = [
      { id: f + 'a', meal: 'desayuno', time: '07:30', kcal: 450, p: 18, c: 50, g: 18, rawInput: 'arepa con huevo y café', items: [{ name: 'Arepa', kcal: 200, p: 4, c: 40, g: 3 }, { name: 'Huevo', kcal: 150, p: 12, c: 1, g: 10 }, { name: 'Café con leche', kcal: 100, p: 2, c: 9, g: 5 }] },
      { id: f + 'b', meal: 'almuerzo', time: '13:00', kcal: 900, p: 50, c: 100, g: 30, rawInput: f === L(0) ? 'receta: Bowl burrito de pollo' : 'pollo con arroz', items: [{ name: 'Pechuga de pollo', kcal: 300, p: 45, c: 0, g: 6 }, { name: 'Arroz blanco', kcal: 400, p: 5, c: 90, g: 1 }] },
      { id: f + 'c', meal: 'cena', time: '20:00', kcal: 700, p: 32, c: 80, g: 22, rawInput: 'pasta', items: [{ name: 'Pasta', kcal: 500, p: 15, c: 80, g: 5 }] },
    ];
  });
  if (accion === 'detail') return { client: { user_id: 'u-ana', name: 'Ana Pérez', data: { history: hist, historyDetail: det, goals: { kcal: 2100, p: 140, c: 220, g: 65 }, favorites: [] } } };
  const mdB = {}; [1, 2, 6, 9].forEach(i => { const f = mas(HOY, -i); mdB[f] = { kcal: 1500, goal_kcal: 2400, s: 60, p: 150, c: 120, g: 50, gp: 150, gc: 260, gg: 80, az: 8, fib: 30 }; });
  return { clients: [{ user_id: 'u-ana', name: 'Ana Pérez', last_active: HOY, recent_days: rd, month_days: MD }, { user_id: 'u-bruno', name: 'Bruno Díaz', last_active: mas(HOY, -1), recent_days: {}, month_days: mdB }] };
}

const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };

async function abrir(ancho, alto) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1 });
  await ctx.clock.install({ time: new Date(`${HOY}T12:00:00`) }); await ctx.clock.resume();
  const p = await ctx.newPage();
  const errores = [];
  const abiertos = [];
  p.on('pageerror', e => errores.push(e.message));
  p.on('dialog', d => d.accept());
  await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; window.open = (u) => { (window.__abiertos ||= []).push(u); return null; }; }, tablas());
  await p.route('**/*', async (ruta) => {
    const u = ruta.request().url();
    if (u.startsWith(BASE + '/api/coach-insight') && /"modo":"clave"/.test(ruta.request().postData() || '')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ clave: [
      { tipo: 'accion', texto: 'Mandarle la versión de 30 minutos del Upper' },
      { tipo: 'salud', texto: 'Preguntar cómo sigue la rodilla derecha' },
      { tipo: 'recordar', texto: 'Viaja a Cartagena del 20 al 27; entrena en el hotel' },
    ] }) });
    if (u.startsWith(BASE + '/api/coach-insight')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ pedidos: [
      { tipo: 'entreno', texto: 'Subir elevación lateral a 15 kg', ejercicio: 'Elevación lateral', peso_kg: 15, foco: null },
      { tipo: 'comida', texto: 'Sumar un huevo en el desayuno', ejercicio: null, peso_kg: null, foco: 'proteina' },
    ] }) });
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
    if (u.startsWith('https://mt.prueba/api/coach-auth')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ token: 't', expiresAt: Date.now() + 3600e3 }) });
    if (u.startsWith('https://mt.prueba/api/coach-data')) {
      const a = new URL(u).searchParams.get('action');
      if (a === 'reminders') return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify(ruta.request().method() === 'PATCH' ? { ok: true } : { reminders: [] }) });
      return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify(app(a)) });
    }
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(800);
  return { ctx, p, errores };
}


const { ctx, p, errores } = await abrir(1440, 1000);
// Bruno: una medición reciente con músculo y cintura.
await p.evaluate(({ h10, h50 }) => {
  TABLAS_FALSAS.mediciones_corporales.push(
    { id: 'mb1', cliente_id: 'c1', fecha: h50, peso: 72, grasa_pct: 15, masa_muscular_smm_kg: 33, cintura: 80 },
    { id: 'mb2', cliente_id: 'c1', fecha: h10, peso: 73.5, grasa_pct: 14.5, masa_muscular_smm_kg: 34.2, cintura: 79 });
}, { h10: mas(HOY, -10), h50: mas(HOY, -50) });

// ── Alimentación ──
await p.evaluate(() => navigate('nutricion'));
await p.locator('[data-tb-tabla="nut"]').waitFor({ timeout: 15000 });
await p.locator('[data-tb-per="30"]').click();
await p.locator('[data-tb-tabla="nut"]').waitFor({ timeout: 15000 });
const nut = (await p.locator('[data-tb-tabla="nut"]').innerText()).replace(/\s+/g, ' ');
ok('alimentación: una fila por cliente con registro, macros, azúcar, fibra y cumplimiento', (await p.locator('[data-tb-tabla="nut"] tbody tr').count()) === 2 && /Registró/.test(nut) && /Proteína/.test(nut) && /Azúcar añadida/.test(nut) && /Cumplimiento/.test(nut), nut.slice(0, 300));
ok('alimentación: Bruno registró 4 de 30 días, calorías 63 %', /Bruno Díaz[\s\S]*4 de 30[\s\S]*63 %/.test(nut), nut);
await p.screenshot({ path: path.join(CAPTURAS, 'tablero-alimentacion.png') });

// ── Entrenamiento ──
// Carla: ciclo actual con las mismas rutinas que el anterior. Ana: el Push
// del Ciclo 19 repite los ejercicios del Full body del Ciclo 18 (1 de 3 igual).
await p.evaluate(({ ini0, ini1 }) => {
  TABLAS_FALSAS.clientes.push({ id: 'c2', user_id: 'coach-1', nombre: 'Carla Ruiz', estado: 'activo', fecha_inicio: '2026-01-01', created_at: '2026-01-01T00:00:00Z' });
  TABLAS_FALSAS.fases.push(
    { id: 'g0', user_id: 'coach-1', cliente_id: 'c2', nombre: 'Ciclo 4', semanas: 4, fecha_inicio: ini0, orden: 0, estado: 'completada', visible_cliente: true },
    { id: 'g1', user_id: 'coach-1', cliente_id: 'c2', nombre: 'Ciclo 5', semanas: 6, fecha_inicio: ini1, orden: 1, estado: 'activa', visible_cliente: true });
  const r = (id, fase_id, nombre, d) => ({ id, user_id: 'coach-1', cliente_id: 'c2', fase_id, nombre, dia_orden: 1, dias_semana: [d], archivada: false, tipo_sesion: 'fuerza' });
  TABLAS_FALSAS.rutinas.push(r('q0', 'g0', 'Upper', 'L'), r('q1', 'g0', 'Lower', 'J'), r('q2', 'g1', 'Upper', 'L'), r('q3', 'g1', 'Lower', 'J'),
    { ...r('q4', 'g0', 'Plan B', 'L'), respaldo: true, dias_semana: [] }, { ...r('q5', 'g1', 'Plan B', 'L'), respaldo: true, dias_semana: [] },
    { ...r('q6', 'g0', 'Movilidad', 'S'), tipo_sesion: 'movilidad' }, { ...r('q7', 'g1', 'Movilidad', 'S'), tipo_sesion: 'movilidad' });
  TABLAS_FALSAS.rutina_ejercicios.push(
    { id: 'x1', rutina_id: 'q0', ejercicio_id: 'e2', orden: 1 }, { id: 'x2', rutina_id: 'q1', ejercicio_id: 'e4', orden: 1 },
    { id: 'x3', rutina_id: 'q2', ejercicio_id: 'e2', orden: 1 }, { id: 'x4', rutina_id: 'q3', ejercicio_id: 'e4', orden: 1 },
    { id: 'x5', rutina_id: 'r0', ejercicio_id: 'e3', orden: 1 },
    { id: 'x6', rutina_id: 'q4', ejercicio_id: 'e1', orden: 1 }, { id: 'x7', rutina_id: 'q5', ejercicio_id: 'e3', orden: 1 },
    { id: 'x8', rutina_id: 'q6', ejercicio_id: 'e3', orden: 1 }, { id: 'x9', rutina_id: 'q7', ejercicio_id: 'e3', orden: 1 });
  _clientesCache = null; invalidarCache('clientes');
}, { ini0: mas(LUNES, -56), ini1: mas(LUNES, -28) });
await p.evaluate(() => navigate('tablero-entreno'));
await p.locator('[data-tb-tabla="ent"]').waitFor({ timeout: 15000 });
const ent = (await p.locator('[data-tb-tabla="ent"]').innerText()).replace(/\s+/g, ' ');
ok('entrenamiento: ciclo, entrenos del periodo, cumplimiento del ciclo, esfuerzo y último entreno', /Ciclo 19/.test(ent) && /semana 4 de 8/.test(ent) && /Sin ciclo/.test(ent) && /7/.test(ent), ent.slice(0, 400));
ok('entrenamiento: en el menú, en Tableros y tablas (y solo él marcado)', await p.locator('#main-nav .nav-item[data-view="tablero-entreno"]').count() === 1 && await p.evaluate(() => document.querySelector('.nav-item[data-view="tablero-entreno"]').classList.contains('active') && !document.querySelector('.nav-item[data-view="nutricion"]').classList.contains('active')), await p.evaluate(() => [...document.querySelectorAll('#main-nav .nav-item')].map(b => b.dataset.view + ':' + b.className + ':' + (b.getAttribute('style')||'')).filter(x => /nutricion|tablero/.test(x)).join(' | ')));
const titulos = await p.locator('[data-tb-tabla="ent"] thead').innerText();
ok('entrenamiento: esta semana y la pasada, lado a lado, en entrenos y esfuerzo', (titulos.match(/esta semana/gi) || []).length === 2 && (titulos.match(/semana pasada/gi) || []).length === 2, titulos);
// «Hoy» es sábado. Ana: esta semana L y V de L X V S (2 de 4); la pasada, igual.
const celdas = async (n) => (await p.locator('[data-tb-tabla="ent"] tbody tr', { hasText: n }).first().locator('td').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim());
{ const c = await celdas('Ana Pérez');
  ok('entrenamiento: Ana 2 de 4 esta semana y 2 de 4 la pasada, esfuerzo 7 en las dos', /^2 de 4 50 %/.test(c[4]) && /^2 de 4 50 %/.test(c[5]) && /^7 /.test(c[6]) && /^7 /.test(c[7]), JSON.stringify(c)); }
// Un ciclo que empezó este lunes: la semana pasada se mide con el ciclo anterior.
{ const ant = await p.evaluate(({ lun }) => { const f = TABLAS_FALSAS.fases.find(x => x.id === 'f1'); const v = [f.fecha_inicio, f.semanas];
    f.fecha_inicio = lun; TABLAS_FALSAS.fases.find(x => x.id === 'f0').semanas = 7; if (window.olvidarLecturas) olvidarLecturas(); rerenderView(); return v; }, { lun: LUNES });
  await p.waitForTimeout(1500);
  const c = await celdas('Ana Pérez');
  ok('entrenamiento: con ciclo nuevo desde el lunes, la semana pasada usa el plan del anterior (1 día)', /^2 de 4/.test(c[4]) && /^2 de 1/.test(c[5]), JSON.stringify(c));
  await p.evaluate((v) => { const f = TABLAS_FALSAS.fases.find(x => x.id === 'f1'); [f.fecha_inicio, f.semanas] = v; TABLAS_FALSAS.fases.find(x => x.id === 'f0').semanas = 4; if (window.olvidarLecturas) olvidarLecturas(); rerenderView(); }, ant);
  await p.waitForTimeout(1500); }
await p.locator('[data-tb-per="30"]').click(); await p.waitForTimeout(1500);
ok('entrenamiento: «Últimos 30 días» sigue, con una sola columna', ((await p.locator('[data-tb-tabla="ent"] thead').innerText()).match(/30 días/g) || []).length === 2);
await p.locator('[data-tb-per="sem"]').click(); await p.waitForTimeout(1500);
const filaDe = async (n) => (await p.locator('[data-tb-tabla="ent"] tbody tr', { hasText: n }).first().innerText()).replace(/\s+/g, ' ');
ok('rutinas vs ciclo anterior: Carla «Igual al anterior» (2 de 2 sin cambio)', /Igual al anterior/.test(await filaDe('Carla')) && /2 de 2 sin cambio/.test(await filaDe('Carla')), await filaDe('Carla'));
ok('rutinas vs ciclo anterior: Carla distingue Plan B cambiado y complementarias iguales', /Plan B cambiada/.test(await filaDe('Carla')) && /Complementarias igual/.test(await filaDe('Carla')), await filaDe('Carla'));
ok('rutinas vs ciclo anterior: Ana «1 de 3 igual»', /1 de 3 igual/.test(await filaDe('Ana Pérez')), await filaDe('Ana Pérez'));
ok('rutinas vs ciclo anterior: arriba «Rutinas sin cambiar · 1»', /Rutinas sin cambiar\s*1/.test(await p.locator('[data-tb-ent]').innerText()));
await p.locator('[data-tb-tabla="ent"] tbody tr', { hasText: 'Carla' }).first().getByRole('button', { name: 'Ver rutinas' }).click();
await p.waitForTimeout(1200);
ok('«Ver rutinas» lleva a Rutinas con ese cliente', await p.evaluate(() => _currentView === 'entrenamiento' && String(_ent.clienteId) === 'c2'));
await p.evaluate(() => navigate('tablero-entreno'));
await p.locator('[data-tb-tabla="ent"]').waitFor({ timeout: 15000 });
await p.waitForTimeout(500);
await p.screenshot({ path: path.join(CAPTURAS, 'tablero-entrenamiento.png') });

// ── Composición ──
await p.evaluate(() => navigate('composicion'));
await p.locator('[data-tb-tabla="comp"]').waitFor({ timeout: 15000 });
const comp = (await p.locator('[data-tb-tabla="comp"]').innerText()).replace(/\s+/g, ' ');
ok('composición: peso, cambio, grasa, músculo, cintura y última medición', /84 kg/.test(comp) && /73,5 kg/.test(comp) && /Hace 40 días/.test(comp) && /34,2 kg/.test(comp), comp);
await p.screenshot({ path: path.join(CAPTURAS, 'tablero-composicion.png') });

// ── La fila abre Seguimiento en su pestaña, con el detalle completo ──
await p.locator('[data-tb-tabla="comp"] tr[data-tb-fila="c0"]').click();
await p.locator('[data-s3="composicion"] [data-s3-mas="graficas"]').click();
await p.locator('[data-st-embed="comp"] [data-st-embed-cuerpo]').waitFor({ timeout: 15000 });
await p.waitForFunction(() => { const c = document.querySelector('[data-st-embed="comp"]'); return c && /Composición/.test(c.innerText) && !/Cargando…/.test(c.innerText); }, null, { timeout: 15000 }).catch(() => {});
ok('la fila abre Seguimiento en Composición, con su detalle completo', await p.evaluate(() => _currentView === 'seguimiento' && _stTab === 'composicion' && _selectedClienteId === 'c0') && await p.locator('[data-st-embed="comp"]').isVisible(), await p.locator('[data-st-embed="comp"]').innerText().catch(() => ''));
await p.locator('[data-st-embed="comp"]').scrollIntoViewIfNeeded();
await p.screenshot({ path: path.join(CAPTURAS, 'seguimiento-comp-detalle.png') });

await p.locator('[data-st-tab-btn="comida"]').click();
await p.locator('[data-s3="comida"] [data-s3-mas="dia"]').click();
await p.waitForFunction(() => { const c = document.querySelector('[data-st-embed="nut"]'); return c && /Historial literal|Día a día/.test(c.innerText); }, null, { timeout: 20000 }).catch(() => {});
const det = await p.locator('[data-st-embed="nut"]').innerText().catch(() => '');
ok('Seguimiento → Alimentación: su detalle completo (día a día, historial literal, su despensa…)', /Día a día/.test(det) && /Historial literal/.test(det) && /Su despensa/.test(det), det.slice(0, 300));
await p.locator('[data-st-embed="nut"]').scrollIntoViewIfNeeded();
await p.screenshot({ path: path.join(CAPTURAS, 'seguimiento-nut-detalle.png') });
// Cambiar de pestaña adentro repinta solo ese bloque (no todo Seguimiento).
await p.evaluate(() => { window.__marca = document.querySelector('[data-st-tabs]'); });
await p.locator('[data-st-embed="nut"] button', { hasText: 'Historial literal' }).first().click();
await p.waitForTimeout(1200);
ok('pestaña de adentro: repinta solo su bloque', await p.evaluate(() => window.__marca === document.querySelector('[data-st-tabs]')));
ok('sin errores', errores.length === 0, errores.join(' | '));
await ctx.close();
await b.close(); servidor.close();
console.log(mal ? `\n${mal} falla(s)` : '\ntodo bien');
process.exit(mal ? 1 : 0);
