// El agente (agente.js): botón al lado de «+ Anotar», alcance Aquí / Todo el CRM,
// responde y propone cambios con «Aplicar». Basado en seguimiento-areas.mjs.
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
    if (u.startsWith(BASE + '/api/coach-ask')) {
      const cuerpo = JSON.parse(ruta.request().postData() || '{}');
      (globalThis.__pedidos ||= []).push(cuerpo);
      const ultimo = cuerpo.messages[cuerpo.messages.length - 1];
      const conResultado = Array.isArray(ultimo.content) && ultimo.content.some(b => b.type === 'tool_result');
      const r = conResultado
        ? { content: [{ type: 'text', text: 'Te dejé propuesta la meta nueva: 2.150 kcal con 150 g de proteína. Aplícala con «Aplicar todo».' }], stop_reason: 'end_turn' }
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



const { ctx, p, errores } = await abrir(1440, 1000);
await p.evaluate(() => segIr('c0'));
await p.locator('[data-st-tabs]').waitFor({ timeout: 15000 });
ok('el botón «Agente» está al lado de «+ Anotar»', await p.evaluate(() => { const a = document.querySelector('[data-ag-fab]').getBoundingClientRect(), b = document.querySelector('[data-an-fab]').getBoundingClientRect(); return Math.abs(a.bottom - b.bottom) < 4 && a.right < b.left && b.left - a.right < 30; }));
ok('«Asistente» ya no está en el menú', !(await p.locator('#main-nav .nav-item[data-view="asistente"]').isVisible().catch(() => false)));
await p.locator('[data-ag-fab]').click();
await p.locator('[data-ag-panel]').waitFor({ timeout: 5000 });
ok('se abre con alcance «Aquí: Ana Pérez · Seguimiento»', /Aquí: Ana Pérez · Seguimiento/.test(await p.locator('[data-ag-alcance="aqui"]').innerText()) && await p.locator('[data-ag-alcance="aqui"].on').count() === 1);
await p.screenshot({ path: path.join(CAPTURAS, 'agente-vacio.png') });
await p.locator('#ag-input').fill('Súbele la proteína a 150 g');
await p.locator('[data-ag-enviar]').click();
await p.locator('.rut-propuesta').first().waitFor({ timeout: 10000 }).catch(() => {});
const ped = globalThis.__pedidos || [];
const prop = (await p.locator('[data-ag-panel]').innerText()).replace(/\s+/g, ' ');
ok('pregunta con el perfil «agente» y el alcance Aquí con Ana', ped.length >= 1 && ped[0].perfil === 'agente' && /Alcance AQUÍ/.test(ped[0].contexto.pantalla || '') && /Ana Pérez/.test(ped[0].contexto.pantalla || ''), JSON.stringify(ped[0] && ped[0].contexto));
ok('deja la meta PROPUESTA (2.150 kcal · P150), sin guardar todavía', /Meta nutricional/.test(prop) && /2150 kcal · P150 C220 G65/.test(prop) && await p.evaluate(() => TABLAS_FALSAS.clientes.find(c => c.id === 'c0').meta_calorias !== 2150), prop.slice(0, 400));
await p.screenshot({ path: path.join(CAPTURAS, 'agente-propuesta.png') });
await p.locator('[data-ag-panel] button', { hasText: 'Aplicar todo' }).click();
await p.waitForTimeout(1500);
ok('«Aplicar todo» guarda la meta y la deja en su historial', await p.evaluate(() => { const c = TABLAS_FALSAS.clientes.find(x => x.id === 'c0'); return c.meta_calorias === 2150 && c.meta_proteina_g === 150 && (TABLAS_FALSAS.metas_historial || []).some(m => m.kcal === 2150); }));
await p.waitForTimeout(1800);
const marcas = await p.evaluate(() => [...document.querySelectorAll('#view .ag-marca')].map(e => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)));
ok(`al aplicar, señala en la página lo que cambió (o, si aquí no se ve, al cliente) (${marcas.length}: ${JSON.stringify(marcas.slice(0, 3))})`, marcas.length >= 1 && marcas.some(t => /2150|2\.150|Ana Pérez/.test(t)), JSON.stringify(marcas));
if (process.env.FOTO) await p.screenshot({ path: path.join(CAPTURAS, 'agente-marca.png') });
const dif = await p.evaluate(() => { const antes = agmFoto(); const td = [...document.querySelectorAll('#view td, #view li, #view .card')].find(e => e.offsetParent !== null && (e.textContent || '').trim()); if (!td) return 'sin celda'; td.insertAdjacentHTML('beforeend', '<span> cambio 777</span>'); const c = agmCambios(antes); return c.length >= 1 && c.every(e => /777/.test(e.textContent)) ? 'ok' : JSON.stringify(c.map(e => e.textContent.slice(0, 40))); });
ok(`compara la pantalla antes y después y señala solo lo que cambió (${dif})`, dif === 'ok', dif);
await p.locator('[data-ag-alcance="todo"]').click(); await p.waitForTimeout(300);
ok('«Todo el CRM» empieza otra conversación', await p.locator('[data-ag-alcance="todo"].on').count() === 1 && await p.locator('.ag-yo').count() === 0);
await p.keyboard.press('Escape'); await p.waitForTimeout(200);
ok('Esc lo cierra', await p.locator('[data-ag-panel]').count() === 0);
ok('sin errores', errores.length === 0, errores.join(' | '));
await ctx.close();
await b.close(); servidor.close();
console.log(mal ? `\n${mal} falla(s)` : '\ntodo bien');
process.exit(mal ? 1 : 0);
