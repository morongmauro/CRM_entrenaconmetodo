// El borrador del agente (agente-plan.js): mover es UN cambio, una sola
// confirmación, gris en la página antes y amarillo después (se quita al hacer
// clic), una segunda idea se cruza con la primera, deshacer, y nada a medias.
//
//   TAILWIND_CSS=estilos-tailwind.css node pruebas/agente-plan.mjs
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
    _x: 0, rutina_ejercicios: [{ id: 're1', rutina_id: 'r3', ejercicio_id: 'e1', reps: '6-8', orden: 1 }, { id: 're2', rutina_id: 'r1', ejercicio_id: 'e3', reps: '10-12', orden: 2 }, { id: 're3', rutina_id: 'r2', ejercicio_id: 'e4', reps: '6-8', orden: 1 }],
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
    if (u.startsWith(BASE + '/api/coach-ask')) {
      const cuerpo = JSON.parse(ruta.request().postData() || '{}');
      (globalThis.__pedidos ||= []).push(cuerpo);
      const ultimo = cuerpo.messages[cuerpo.messages.length - 1];
      const conResultado = Array.isArray(ultimo.content) && ultimo.content.some(b => b.type === 'tool_result');
      const r = conResultado
        ? { content: [{ type: 'text', text: 'Te dejé propuesta la meta nueva: 2.150 kcal con 150 g de proteína. ' }], stop_reason: 'end_turn' }
        : { content: [{ type: 'tool_use', id: 'tu1', name: 'proponer_meta_nutricional', input: { kcal: 2140, proteina_g: 150, carbos_g: 220, grasas_g: 65, motivo: 'Subir la proteína a 150 g' } }], stop_reason: 'tool_use' };
      return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...r, usage: { input_tokens: 3000, output_tokens: 120, cache_read_input_tokens: 2500 }, model: 'claude-sonnet-5-5' }) });
    }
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




const { ctx, p, errores } = await abrir(1600, 1000);
const T = (f, x) => p.evaluate(f, x);
const dias = () => T(() => Object.fromEntries(TABLAS_FALSAS.rutinas.filter(r => r.fase_id === 'f1').map(r => [r.nombre, (r.dias_semana || []).join('')])));
const H = (n, a) => T(async ([n, a]) => RUT_HERRAMIENTAS[n](a), [n, a]);
const lineas = () => T(() => _agp.lineas.map(l => [l.descripcion, l.detalle]));
await T(() => { TABLAS_FALSAS.ejercicios.forEach(e => { e.archivado = false; }); TABLAS_FALSAS.eventos.push({ id: 'ev1', cliente_id: 'c0', fase_id: 'f1', tipo: 'actividad', titulo: 'Caminadora', detalle: 'Después de entrenar', dias_semana: ['X'], fecha: null, semanas: null }, { id: 'ev2', cliente_id: 'c0', fase_id: 'f1', tipo: 'actividad', titulo: 'Natación', dias_semana: ['M'], fecha: null, semanas: null });
  _ent.tab = 'clientes'; _ent.clienteId = 'c0'; _ent.subtab = 'calendario'; _ent.rutinaId = null; navigate('entrenamiento'); });
await p.waitForSelector('.ent-celda[data-fecha] [data-rutina]', { timeout: 15000 });
await T(() => agAbrir(true)); await p.waitForTimeout(500);

// ── «Mueve el Lower del miércoles al jueves»
let r = await H('mover_en_calendario', { que: 'Lower', desde: 'miércoles', hasta: 'jueves' });
let l = await lineas();
ok('mover es UN solo cambio, dicho como mover', l.length === 1 && l[0][0] === 'Mover Lower: miércoles → jueves', JSON.stringify({ r, l }));
ok('dice que es todas las semanas y que va con su cardio', /Todas las semanas de «Ciclo 19»/.test(l[0][1]) && /caminadora/.test(l[0][1]), l[0][1]);
ok('nada guardado todavía', (await dias()).Lower === 'X');
await p.waitForTimeout(500);
const gris = await T(() => ({ entra: [...document.querySelectorAll('.ent-celda .agp-gris')].map(e => [evtCodigoDe(e.closest('[data-fecha]').dataset.fecha), e.textContent]), sale: [...document.querySelectorAll('.ent-celda .agp-sale')].map(e => evtCodigoDe(e.closest('[data-fecha]').dataset.fecha)) }));
ok(`en el calendario se ve en gris a dónde va y tachado de dónde sale (${gris.entra.length} y ${gris.sale.length})`, gris.entra.length >= 2 && gris.entra.every(x => x[0] === 'J' && /Lower|Caminadora/.test(x[1])) && gris.sale.length >= 1 && gris.sale.every(x => x === 'X'), JSON.stringify(gris));
ok('la tarjeta explica y tiene un solo botón de confirmar', /Esto voy a hacer/.test(await p.locator('#ag-panel [data-agp-plan]').innerText()) && await p.locator('#ag-panel [data-agp-confirmar]').count() === 1 && await p.locator('#ag-panel [data-agp-semana]').count() === 1);
await p.screenshot({ path: path.join(CAPTURAS, 'agente-plan-gris.png') });

// ── Otra idea encima, sin confirmar la primera
const lee = await H('revisar_calendario', {});
ok('lo que lee ya incluye lo que está por confirmar', JSON.stringify(lee.semana.find(d => /Jue/.test(d.dia)).fuerza) === '["Lower"]', JSON.stringify(lee.semana));
await H('mover_en_calendario', { que: 'Lower', hasta: 'martes' });
l = await lineas();
ok('corregir la idea no suma otro paso: queda miércoles → martes', l.length === 1 && l[0][0].replace(/ ·.*/, '') === 'Lower: miércoles → martes', JSON.stringify(l));
await H('mover_en_calendario', { que: 'Lower', desde: 'martes', hasta: 'miércoles' });
ok('si vuelve a donde estaba, no queda ningún cambio', (await lineas()).length === 0, JSON.stringify(await lineas()));
await H('mover_en_calendario', { que: 'Push', desde: 'lunes', hasta: 'miércoles' });
l = await lineas();
ok('si el día está ocupado se intercambian, en el mismo cambio', l.length === 1 && /Lower pasa al lunes/.test(l[0][1]), JSON.stringify(l));
await H('mover_en_calendario', { que: 'natación', desde: 'martes', hasta: 'domingo' });
await H('editar_ejercicio_de_rutina', { rutina: 'Pull', ejercicio: 'Remo con barra', series: 5 });
ok('tres ideas distintas: tres líneas, una confirmación', (await lineas()).length === 3 && await p.locator('#ag-panel [data-agp-confirmar]').innerText() === 'Confirmar los 3', JSON.stringify(await lineas()));
await p.locator('#ag-panel .rut-propuesta button').nth(1).click(); await p.waitForTimeout(500);
ok('se puede quitar una y las demás siguen', JSON.stringify((await lineas()).map(x => x[0])).indexOf('Natación') < 0 && (await lineas()).length === 2, JSON.stringify(await lineas()));

// ── Confirmar escribiendo «dale»
await p.locator('#ag-input').fill('dale'); await p.keyboard.press('Enter');
await p.waitForFunction(() => _agp.hecho, null, { timeout: 8000 });
await p.waitForTimeout(1600);
let d = await dias();
ok('«dale» confirma todo junto', d.Push === 'X' && d.Lower === 'L' && await T(() => TABLAS_FALSAS.rutina_ejercicios.find(x => x.id === 're1').series === 5), JSON.stringify(d));
ok('el cardio de después de entrenar se fue con su rutina', await T(() => TABLAS_FALSAS.eventos.find(e => e.id === 'ev1').dias_semana.join('') === 'L'));
const am = await T(() => [...document.querySelectorAll('.ent-celda .agp-listo')].map(e => [e.closest('[data-fecha]').dataset.fecha, getComputedStyle(e).backgroundColor]));
ok(`lo que cambió queda en amarillo (${am.length})`, am.length >= 2 && am.every(x => x[1] === 'rgb(242, 201, 76)') && await p.locator('.agp-gris').count() === 0, JSON.stringify(am));
await p.screenshot({ path: path.join(CAPTURAS, 'agente-plan-amarillo.png') });
await p.waitForTimeout(3000);
ok('el amarillo no se va solo', await p.locator('.ent-celda .agp-listo').count() === am.length);
await p.locator(`.ent-celda[data-fecha="${am[0][0]}"] .agp-listo`).first().click(); await p.waitForTimeout(700);
ok('al hacer clic encima se quita ese', await p.locator(`.ent-celda[data-fecha="${am[0][0]}"] .agp-listo`).count() === 0);
await T(() => { if (typeof closeModal === 'function') closeModal(); if (_ent.rutinaId) { _ent.rutinaId = null; } _ent.subtab = 'calendario'; navigate('entrenamiento'); }); await p.waitForTimeout(1500);
await T(() => agpDeshacer()); await p.waitForTimeout(900);
d = await dias();
ok('«Deshacer» deja todo como estaba', d.Push === 'L' && d.Lower === 'X' && await T(() => TABLAS_FALSAS.rutina_ejercicios.find(x => x.id === 're1').series == null && TABLAS_FALSAS.eventos.find(e => e.id === 'ev1').dias_semana.join('') === 'X' && TABLAS_FALSAS.fases.find(f => f.id === 'f1').dias_semana.join('') === 'LXVS'), JSON.stringify(d));

// ── «Agrega este calendario»
r = await H('organizar_semana', { dias: [{ dia: 'lunes', rutina: 'Lower' }, { dia: 'martes', rutina: 'Push', actividades: ['Natación'] }, { dia: 'miércoles', rutina: 'descanso' }, { dia: 'jueves', rutina: 'Pull', actividades: ['Yoga'] }, { dia: 'viernes', rutina: 'Legs' }, { dia: 'sábado', rutina: 'descanso' }] });
l = await lineas();
ok('la tarjeta muestra una semana entera, de lunes a domingo', await T(() => _agp.mapa.c0.semana.every(d => !d.pasado) && _agp.mapa.c0.semana.filter(d => d.items.length).length >= 5));
ok('un calendario entero es un solo cambio', l.length === 1 && /Push: lunes → martes/.test(l[0][1]) && /Yoga: jueves/.test(l[0][1]) && /Caminadora: miércoles → lunes/.test(l[0][1]) && !/Natación/.test(l[0][1]), JSON.stringify({ r, l }));
await p.waitForTimeout(400); await p.screenshot({ path: path.join(CAPTURAS, 'agente-plan-semana.png') });
await p.locator('#ag-panel [data-agp-confirmar]').click(); await p.waitForFunction(() => _agp.hecho, null, { timeout: 8000 });
d = await dias();
ok('queda la semana como se pidió', d.Lower === 'L' && d.Push === 'M' && d.Pull === 'J' && d.Legs === 'V' && await T(() => TABLAS_FALSAS.eventos.some(e => e.titulo === 'Yoga') && TABLAS_FALSAS.fases.find(f => f.id === 'f1').dias_semana.join('') === 'LMJV'), JSON.stringify(d));
await p.locator('#ag-panel [data-agp-deshacer]').click(); await p.waitForFunction(() => !_agp.hecho, null, { timeout: 8000 });
ok('y se deshace con un botón', (await dias()).Push === 'L' && await T(() => !TABLAS_FALSAS.eventos.some(e => e.titulo === 'Yoga')));

// ── Solo una fecha
const sigLunes = mas(LUNES, 7);
await H('mover_en_calendario', { que: 'Push', desde: sigLunes, hasta: mas(sigLunes, 1) });
l = await lineas();
ok('con fecha, solo esa semana', l.length === 1 && /Solo esa semana/.test(l[0][1]) && (await T(() => Object.keys(_agp.mapa.c0.fechas))).join() === [sigLunes, mas(sigLunes, 1)].join(), JSON.stringify(l));
await T(() => rutAplicar()); await p.waitForTimeout(600);
ok('guarda un movimiento de ese día y no toca el plan', (await dias()).Push === 'L' && await T(() => TABLAS_FALSAS.rutina_movimientos.length) === 1);
r = await H('mover_en_calendario', { que: 'Push', desde: L(0), hasta: L(1) });
ok('lo que ya entrenó no se mueve, y lo explica', /ya entrenó/.test(r.error || ''), JSON.stringify(r));
r = await H('quitar_evento', { titulo: 'Natación', fecha: mas(sigLunes, 1) });
l = await lineas();
ok('quitar algo de UN día no borra toda la serie', l.length === 1 && /Solo ese día/.test(l[0][1]), JSON.stringify({ r, l }));
await T(() => rutDescartar());
ok('cancelar no deja nada', (await lineas()).length === 0 && await T(() => !(TABLAS_FALSAS.eventos.find(e => e.id === 'ev2').fechas_excluidas || []).length));

// ── Crear y seguir ajustando antes de confirmar; si algo no entra, nada queda a medias
await H('crear_rutina', { nombre_rutina: 'Core', dias_semana: 'domingo', partes: [{ titulo: 'Core', bloque: { tipo: 'circuito', vueltas: 3 }, ejercicios: [{ ejercicio: 'Remo con barra' }] }] });
r = await H('agregar_ejercicio_a_rutina', { rutina: 'Core', ejercicio: 'Press banca', series: 4 });
l = await lineas();
ok('ajusta una rutina que aún no existe, en la misma línea', l.length === 1 && /Crear la rutina "Core"/.test(l[0][0]) && /Press banca/.test(l[0][1]), JSON.stringify({ r, l }));
const antes = await T(() => JSON.stringify([TABLAS_FALSAS.rutinas.length, TABLAS_FALSAS.rutina_ejercicios.length, TABLAS_FALSAS.rutina_bloques.length]));
await T(() => { const f = sb.from; window.__from = f; sb.from = (t) => { const q = f.call(sb, t); if (t === 'rutina_ejercicios' && ++window.__n === 2) q.insert = () => ({ select: () => ({ single: async () => ({ data: null, error: { message: 'sin red' } }) }) }); return q; }; window.__n = 0; });
await T(() => rutAplicar()); await T(() => { sb.from = window.__from; });
ok('si algo falla al guardar, no queda nada a medias y sigue por confirmar', await T(() => JSON.stringify([TABLAS_FALSAS.rutinas.length, TABLAS_FALSAS.rutina_ejercicios.length, TABLAS_FALSAS.rutina_bloques.length])) === antes && (await lineas()).length === 1);
await T(() => rutAplicar()); await p.waitForTimeout(900);
ok('al reintentar entra completa, con su circuito', await T(() => { const x = TABLAS_FALSAS.rutinas.find(z => z.nombre === 'Core'), e = x && TABLAS_FALSAS.rutina_ejercicios.filter(z => z.rutina_id === x.id); return !!x && e.length === 2 && !!TABLAS_FALSAS.rutina_bloques.find(b => b.rutina_id === x.id && b.id === e[0].bloque_id) && !String(x.id).startsWith('nuevo-'); }));

// ── La conversación sigue al cambiar de pantalla y se puede escribir mientras trabaja
await T(() => { window.__env = []; asisLlamar = async (m) => { window.__env.push(JSON.parse(JSON.stringify(m))); await new Promise(z => setTimeout(z, 500)); const n = window.__env.length;
  return { content: n === 1 ? [{ type: 'tool_use', id: 't1', name: 'mover_en_calendario', input: { que: 'Pull', desde: 'viernes', hasta: 'jueves' } }] : [{ type: 'text', text: 'Entendí: Pull pasa a los jueves.' }], stop_reason: n === 1 ? 'tool_use' : 'end_turn', usage: {} }; }; });
await T(() => { agLimpiar(); }); await p.waitForTimeout(300);
await p.locator('#ag-input').fill('mueve el Pull al jueves'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
await p.locator('#ag-input').fill('y la natación'); await p.keyboard.press('Enter');
await p.locator('#ag-input').fill('algo a medio escri');
await p.waitForFunction(() => !_ag.chat.trabajando, null, { timeout: 8000 });
ok('lo que escribo mientras trabaja entra en el mismo pedido', await T(() => window.__env.length === 2 && JSON.stringify(window.__env[1]).includes('El coach añade: y la natación')));
ok('y no se borra lo que tengo a medio escribir', await p.locator('#ag-input').inputValue() === 'algo a medio escri');
await T(() => rutAplicar()); await p.waitForTimeout(700);
await T(() => segIr('c0')); await p.waitForTimeout(1500);
await p.locator('#ag-input').fill('¿y ahora?'); await p.keyboard.press('Enter');
await p.waitForFunction(() => window.__env.length === 3 && !_ag.chat.trabajando, null, { timeout: 8000 });
const ult = await T(() => { const m = window.__env[2]; return [m.length, m[m.length - 1].content]; });
ok('al cambiar de pantalla sigue la conversación, y sabe qué confirmé', ult[0] === 5 && /CONFIRMÓ/.test(ult[1]) && /Seguimiento/.test(ult[1]) && await p.locator('.ag-yo').count() >= 3, JSON.stringify(ult));
ok('en Seguimiento también se ve en amarillo', await p.locator('[data-se-dia].agp-listo').count() >= 1);
ok('sin errores', errores.length === 0, errores.join(' | '));
await ctx.close(); await b.close(); servidor.close();
console.log(mal ? `\n${mal} falla(s)` : '\ntodo bien');
process.exit(mal ? 1 : 0);
