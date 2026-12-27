// Toques → columnas Entrenamiento, Alimentación y Aprendizaje (toques-panel.js):
// cada celda resume la semana y lo que le has tocado del tema; al hacer clic
// se abre la pestaña lateral con su calendario, gráficas, comida de cada día,
// ejercicios con su foto y lo que ha leído.
//
//   TAILWIND_CSS=estilos-tailwind.css node pruebas/toques-panel.mjs
import { createRequire } from 'module';
import { cerrarDetalle, detalleDe } from './arnes/hoja.mjs';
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


function tablas() {
  const cliente = { id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', objetivo: 'Ganar músculo', telefono: '+57 300 111 2233', mealtracker_id: 'u-ana', sexo: 'F', fecha_nacimiento: '1994-01-01', estatura_cm: 165, monto: 280000, moneda: 'COP', dia_pago: 5, fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z' };
  const bruno = { id: 'c1', user_id: 'coach-1', nombre: 'Bruno Díaz', estado: 'activo', telefono: '+57 300 999 0000', fecha_inicio: '2026-03-01', created_at: '2026-01-01T00:00:00Z' };
  const fase = { id: 'f1', user_id: 'coach-1', cliente_id: 'c0', nombre: 'Ciclo 19', semanas: 8, fecha_inicio: mas(LUNES, -21), dias_semana: ['L', 'X', 'V', 'S'], orden: 1, estado: 'activa', visible_cliente: true };
  const rut = (id, nombre, d, o) => ({ id, user_id: 'coach-1', cliente_id: 'c0', fase_id: 'f1', nombre, dia_orden: o, dias_semana: [d], archivada: false, tipo_sesion: 'fuerza' });
  const rutinas = [rut('r1', 'Push', 'L', 1), rut('r2', 'Lower', 'X', 2), rut('r3', 'Pull', 'V', 3), rut('r4', 'Legs', 'S', 4)];
  const ses = (id, fecha, rutina_id) => ({ id, cliente_id: 'c0', fase_id: 'f1', fecha, rutina_id, estado: 'completada', rpe: 7, rutinas: { nombre: rutinas.find(r => r.id === rutina_id).nombre } });
  const sesiones = [ses('o1', mas(LUNES, -14), 'r1'), ses('p1', P(0), 'r1'), ses('p3', P(4), 'r3'), ses('s1', L(0), 'r1'), ses('s2', L(4), 'r3')].filter(s => s.fecha <= HOY);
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
    fases: [fase], rutinas, rutina_bloques: [], sesiones, series_log, ejercicios,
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
  return { clients: [{ user_id: 'u-ana', name: 'Ana Pérez', last_active: HOY, recent_days: rd }] };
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


{
  console.log('\ntoques · columnas y pestaña');
  const { ctx, p, errores } = await abrir(1600, 1000);
  await p.evaluate(() => document.querySelector('[data-pantalla-resumen]')?.remove());
  await p.evaluate(() => navigate('toques'));
  await p.locator('[data-tq-tabla]').waitFor({ timeout: 15000 });
  const cab = await p.locator('[data-tq-tabla] thead').innerText();
  ok('la tabla trae Entreno, Comida y Aprende', /Entreno/.test(cab) && /Comida/.test(cab) && /Aprende/.test(cab), cab);
  await detalleDe(p, 'c0');
  const ent = p.locator('[data-tq-det="c0"] [data-tq="entreno"]');
  const com = p.locator('[data-tq-det="c0"] [data-tq="comida"]');
  await p.waitForFunction(() => { const c = document.querySelector('[data-tq-det="c0"] [data-tq="comida"]'); return c && /Ver y gestionar/.test(c.innerText); }, null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(600);
  const tE = (await ent.innerText()).replace(/\s+/g, ' ');
  const tC = (await com.innerText()).replace(/\s+/g, ' ');
  ok(`celda Entrenamiento: entrenos de la semana (${tE})`, /2/.test(tE) && /Ver y gestionar/.test(tE), tE);
  ok(`celda Alimentación: días registrados y proteína (${tC})`, /4/.test(tC) && /Ver y gestionar/.test(tC), tC);
  if (process.env.FOTO) await p.locator('[data-tq-tabla] table').screenshot({ path: path.join(CAPTURAS, 'toques-columnas.png') });

  const corto = async (a) => (await p.locator(`tr[data-tq-cliente="c0"] [data-tm-barra="${a}"]`).innerText()).trim();
  ok('en la fila, el dato corto de cada área', /^\D*2 de 4$/.test(await corto('entreno')) && /% prot\.|de \d días/.test(await corto('comida')), `${await corto('entreno')} · ${await corto('comida')}`);
  await com.click();
  await p.locator('#tp-panel.abierto [data-tp-cuerpo]').waitFor({ timeout: 10000 });
  await p.waitForFunction(() => document.querySelectorAll('#tp-panel [data-tp-dia]').length === 7, null, { timeout: 15000 });
  await p.waitForTimeout(500);
  const cuerpoC = (await p.locator('#tp-panel [data-tp-cuerpo]').innerText()).replace(/\s+/g, ' ');
  ok('Alimentación: calendario de 7 días, kcal vs meta y macros', /Prote/.test(cuerpoC) && /kcal/i.test(cuerpoC), cuerpoC.slice(0, 300));
  ok('la celda queda marcada mientras está abierta', await com.getAttribute('data-tp-sel') !== null);
  await p.locator(`#tp-panel [data-tp-dia="${L(0)}"]`).click();
  await p.waitForTimeout(400);
  const det = (await p.locator('#tp-panel [data-tp-detalle-dia]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(`clic en el lunes → lo que comió ese día (${det.slice(0, 120)})`, /Arepa/.test(det) && /Pechuga de pollo/.test(det) && /arepa con huevo/.test(det), det);
  if (process.env.FOTO) await p.locator('#tp-panel .tp-hoja').screenshot({ path: path.join(CAPTURAS, 'toques-panel-comida.png') });

  await p.locator('#tp-panel [data-tp-tab="entreno"]').click();
  await p.waitForFunction(() => /Barbell Row|Remo con barra/.test(document.querySelector('#tp-panel [data-tp-cuerpo]')?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(500);
  const cuerpoE = (await p.locator('#tp-panel [data-tp-cuerpo]').innerText()).replace(/\s+/g, ' ');
  ok('Entrenamiento: ejercicios con antes → ahora (remo 50 → 55)', /Barbell Row|Remo con barra/.test(cuerpoE) && /50 kg × 8 → 55 kg/.test(cuerpoE), cuerpoE.slice(0, 400));
  ok('Entrenamiento: estancado (elevación lateral) y gráfica de esfuerzo', /Estancados: (Dumbbell Lateral Raise|Elevación lateral)/.test(cuerpoE) && /sfuerzo/i.test(cuerpoE) && await p.locator('#tp-panel svg').count() > 0, cuerpoE.slice(0, 400));
  if (process.env.FOTO) await p.locator('#tp-panel .tp-hoja').screenshot({ path: path.join(CAPTURAS, 'toques-panel-entreno.png') });
  const foto = p.locator('#tp-panel [data-tp-ej]').first();
  ok('cada ejercicio trae su botón de preview', await foto.count() > 0);

  await p.locator('#tp-panel [data-tp-tab="aprende"]').click();
  await p.waitForTimeout(600);
  const cuerpoA = (await p.locator('#tp-panel [data-tp-cuerpo]').innerText()).replace(/\s+/g, ' ');
  ok('Aprendizaje: lo leído y «Enviarle una lectura»', /Enviarle una lectura/.test(cuerpoA), cuerpoA.slice(0, 300));
  if (process.env.FOTO) await p.locator('#tp-panel .tp-hoja').screenshot({ path: path.join(CAPTURAS, 'toques-panel-aprende.png') });

  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  ok('Escape cierra la pestaña', await p.locator('#tp-panel.abierto').count() === 0);
  ok('sin errores', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
await b.close(); servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
