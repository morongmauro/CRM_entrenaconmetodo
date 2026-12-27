// Seguimiento en 6 áreas (seguimiento-areas.js): la barra con semáforos, el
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
    md[f] = { kcal: o === 1 ? 2600 : 2050, goal_kcal: 2100, s: 90 };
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
  return { clients: [{ user_id: 'u-ana', name: 'Ana Pérez', last_active: HOY, recent_days: rd, month_days: MD }] };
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

for (const [tag, ancho, alto] of [['ancho', 1440, 1000], ['telefono', 390, 844]]) {
  if (process.env.SOLO && process.env.SOLO !== tag) continue;
  console.log(`\n${tag}`);
  const { ctx, p, errores } = await abrir(ancho, alto);
  await p.evaluate(({ hoy, h3, h9 }) => {
    TABLAS_FALSAS.notas_cliente = [
      { id: 'n1', cliente_id: 'c0', fecha: h3, texto: 'me dijo que la rodilla derecha le molesta al bajar escaleras', tipo: 'salud', estado: 'abierto', revisar_en: hoy, created_at: h3 + 'T15:00:00Z' },
      { id: 'n2', cliente_id: 'c0', fecha: h9, texto: 'quedé en mandarle una versión de 30 minutos del Upper', tipo: 'pendiente', estado: 'cerrado', cerrado_en: h3 + 'T10:00:00Z', tarea_id: 'tx', created_at: h9 + 'T15:00:00Z' },
      { id: 'n3', cliente_id: 'c0', fecha: h9, texto: 'Hola, buenos días, ¿cómo vas? Estuve revisando y veo que esta semana alcanzamos a entrenar tren superior. Ojalá esta semana podamos completar los cuatro días, y me cuentas cómo te sientes con los mareos para ajustar los saltos.', tipo: 'conversacion', estado: 'abierto', created_at: h9 + 'T13:00:00Z' },
    ];
    TABLAS_FALSAS.toques_cliente = [{ id: 't1', cliente_id: 'c0', tipo: 'le_escribi_wa', fecha: h3, created_at: h3 + 'T16:00:00Z' }, { id: 't2', cliente_id: 'c0', tipo: 'me_escribio', fecha: h3, created_at: h3 + 'T14:00:00Z' }];
    segIr('c0');
  }, { hoy: HOY, h3: mas(HOY, -3), h9: mas(HOY, -9) });
  await p.locator('[data-st-tabs]').waitFor({ timeout: 15000 });
  // Lo de antes de cada pestaña vive en «Ver también» (seguimiento-tres.js): se abre ahí.
  const MAS = { comida: 'semana', composicion: 'historial', aprendizaje: 'todo' };
  const abreMas = async (k, m) => { const b = p.locator(`[data-s3="${k}"] [data-s3-mas="${m}"]`); if (await b.getAttribute('aria-expanded') !== 'true') await b.click(); await p.waitForTimeout(150); };
  const tab = async (k) => { await p.locator(`[data-st-tab-btn="${k}"]`).click(); await p.waitForTimeout(250); if (MAS[k]) await abreMas(k, MAS[k]); };
  ok(`${tag} · pestañas: Entrenamiento, Alimentación, Composición, Aprendizaje y Resumen (+ Timeline)`, (await p.locator('[data-st-tab-btn]').allInnerTexts()).join() === 'Entrenamiento,Alimentación,Composición,Aprendizaje,Resumen' && await p.locator('[data-st-timeline]').count() === 1);
  ok(`${tag} · sin la caja «Escribirle hoy» ni los mensajes armados`, (await p.locator('#seg-semana [data-sa-caja]').count()) === 0 && (await p.locator('#seg-semana [data-es-mensajes]').count()) === 0);
  await p.locator(`[data-es-sem="${LUNES}"]`).click().catch(() => {});
  await p.locator('[data-sa-comp-card]').waitFor({ state: 'attached', timeout: 15000 });
  await p.locator('[data-sa-comida-card]').waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(1200);
  // ── Cumplimiento del ciclo ── (Resumen)
  await tab('resumen');
  {
    const pct = (a, b) => `${Math.round(a / b * 100)} %`;
    // Ciclo 19 (actual): del lunes de hace 3 semanas, 8 semanas. Le tocan L, X, V, S.
    const ini = mas(LUNES, -21);
    const fechas = []; for (let f = ini; f <= HOY; f = mas(f, 1)) fechas.push(f);
    const plan = fechas.filter(f => [0, 2, 4, 5].includes(offset(f)) && f < HOY);
    const ses = [mas(LUNES, -14), P(0), P(4), L(0), L(4)].filter(f => f >= ini && f <= HOY && plan.includes(f));
    const base = fechas.filter(f => f < HOY || MD[f]);
    const enMeta = base.filter(f => MD[f] && MD[f].kcal === 2050);
    // Ciclo 18 (anterior): 4 semanas, solo lunes; entrenó 3 de 4.
    const iniA = mas(LUNES, -49), finA = mas(LUNES, -22);
    const fA = []; for (let f = iniA; f <= finA; f = mas(f, 1)) fA.push(f);
    const pA = Math.round(fA.filter(f => MD[f] && MD[f].kcal === 2050).length / fA.length * 100);
    const card = p.locator('[data-es-mes]');
    await card.locator('[data-sm="entreno"]').waitFor({ timeout: 15000 });
    const cab = (await card.locator('.es-k').first().innerText()).replace(/\s+/g, ' ');
    const te = (await card.locator('[data-sm="entreno"]').innerText()).replace(/\s+/g, ' ');
    const tc = (await card.locator('[data-sm="comida"]').innerText()).replace(/\s+/g, ' ');
    ok(`${tag} · ciclo: el 100 % es su ciclo (Ciclo 19, semana 4 de 8)`, /Ciclo 19/i.test(cab) && /semana 4 de 8/i.test(cab), cab);
    ok(`${tag} · ciclo: entrenamiento ${pct(ses.length, plan.length)} (${ses.length} de ${plan.length} rutinas desde el inicio del ciclo)`, te.includes(pct(ses.length, plan.length)) && te.includes(`${ses.length} de ${plan.length} rutinas`), te);
    const quedan = []; for (let f = HOY; f <= mas(ini, 55); f = mas(f, 1)) if ([0, 2, 4, 5].includes(offset(f))) quedan.push(f);
    ok(`${tag} · ciclo: le quedan ${quedan.length} rutinas hasta el fin del ciclo`, te.includes(`le quedan ${quedan.length} en el ciclo`), te);
    ok(`${tag} · ciclo: alimentación ${pct(enMeta.length, base.length)} (${enMeta.length} de ${base.length} días)`, tc.includes(pct(enMeta.length, base.length)) && tc.includes(`${enMeta.length} de ${base.length} días en su meta`), tc);
    const dF = Math.round(ses.length / plan.length * 100) - 75;
    ok(`${tag} · ciclo: comparado con el ciclo anterior (entreno 75 %, comida ${pA} %)`, te.includes('vs Ciclo 18 (75 %)') && te.includes(dF > 0 ? `▲ +${dF}` : `▼ −${-dF}`) && tc.includes(`vs Ciclo 18 (${pA} %)`), te + ' | ' + tc);
    const msj = await card.locator('[data-sm-mensaje]').innerText();
    ok(`${tag} · ciclo: el mensaje «Ana, así vas en tu Ciclo 19 (semana 4 de 8)» con el ciclo anterior`, /^Ana, así vas en tu Ciclo 19 \(semana 4 de 8\)/m.test(msj) && msj.includes('ciclo anterior 75 %'), msj);
    if (tag === 'ancho') await card.screenshot({ path: path.join(CAPTURAS, 'seguimiento-ciclo.png') });
    // El ciclo anterior completo
    await card.locator('[data-sm-ciclo="anterior"]').click();
    await p.waitForFunction(() => { const c = document.querySelector('[data-es-mes]'); return c && !/Calculando/.test(c.textContent) && /resumen del/.test(c.textContent); }, null, { timeout: 15000 }).catch(() => {});
    const tp = (await card.innerText()).replace(/\s+/g, ' ');
    ok(`${tag} · ciclo anterior: «tu resumen del Ciclo 18», 75 % (3 de 4 rutinas)`, /resumen del Ciclo 18/.test(tp) && /75 %/.test(tp) && /3 de 4 rutinas/.test(tp), tp.slice(0, 300));
    if (tag === 'ancho') await card.screenshot({ path: path.join(CAPTURAS, 'seguimiento-ciclo-anterior.png') });
    await card.locator('[data-sm-ciclo="actual"]').click(); await p.waitForTimeout(400);
  }
  const areas = await p.locator('[data-sa-area]').evaluateAll(els => els.map(e => e.dataset.saArea));
  ok(`${tag} · las 6 áreas en orden (${areas})`, JSON.stringify(areas) === '["hoy","pedi","comida","fuerza","composicion","meta"]');
  const est = await p.evaluate(() => ({ ..._sa.estados }));
  ok(`${tag} · semáforos: hoy amarillo (faltó el miércoles), composición rojo (40 días), meta amarillo (desactualizada), fuerza amarillo (1 estancado), comida amarillo`, est.hoy === 'amarillo' && est.composicion === 'rojo' && est.meta === 'amarillo' && est.fuerza === 'amarillo' && est.comida === 'amarillo', JSON.stringify(est));
  await tab('entreno');
  const vez = (await p.locator('[data-sa-vezpasada]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(`${tag} · «La vez pasada le dijiste»: su mensaje, el remo cumplido y la medición sin dato`, /cumplió 1 de 2/i.test(vez) && /sube el remo a 55 kg/.test(vez) && /Subir el remo a 55 kg.*Cumplió/.test(vez) && /Mandar la medición del mes.*Sin dato aún/.test(vez), vez);
  if (tag === 'ancho' && process.env.FOTO_PEDI) await p.locator('#sa-pedi').screenshot({ path: process.env.FOTO_PEDI }).catch(() => {});
  const sin = (await p.locator('[data-sa-sinvideo-lista]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(`${tag} · sin la lista grande de ejercicios para pedir video (se pide con «+ Pedir videos»)`, sin === '' && await p.locator('#sa-pedi .sa-vid').count() === 0, sin);
  await tab('comida');
  const comida = (await p.locator('[data-sa-comida-card]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(`${tag} · comida: días, proteína, receta cocinada, gráfica y qué recomendarle`, /días registrados/.test(comida) && /100 g/.test(comida) && /recetas que cocinó/.test(comida) && /Qué recomendarle/i.test(comida) && await p.locator('[data-sa-comida-card] svg rect').count() >= 7, comida.slice(0, 400));
  await tab('entreno');
  const fuerza = (await p.locator('[data-sa-fuerza]').innerText()).replace(/\s+/g, ' ');
  ok(`${tag} · fuerza: subieron, estancado (elevación lateral 12,5 × 10) y pesos y repeticiones dentro del área`, /estancados/.test(fuerza) && /Lateral Raise/.test(fuerza) && /12,5 kg × 10/.test(fuerza) && await p.locator('#sa-fuerza [data-es-sobrecarga]').count() === 1, fuerza);
  await tab('composicion');
  const comp = (await p.locator('[data-sa-comp-card]').innerText()).replace(/\s+/g, ' ');
  ok(`${tag} · composición: último peso hace 40 días, «Toca medición» y gráfica`, /84 kg/.test(comp) && /hace 40 días/.test(comp) && /Toca medición/.test(comp) && await p.locator('[data-sa-comp-card] polyline').count() === 2, comp);
  await tab('comida');
  const meta = (await p.locator('[data-sa-meta-card]').innerText()).replace(/\s+/g, ' ');
  ok(`${tag} · meta: desactualizada (88 → 84 kg) con «Recalcular aquí»`, /Meta desactualizada/.test(meta) && /88/.test(meta) && await p.locator('[data-sa-recalcular]').count() === 1, meta);
  ok(`${tag} · meta: trae el agente «Revisar con el agente» (guarda directo desde aquí)`, await p.locator('[data-sa-meta-card] [data-meta-agente-modo="directo"] [data-meta-agente-revisar]').count() === 1);
  // Oportunidades de mejora: 4 categorías en orden y, dentro, Actuar primero.
  await tab('comida');
  await p.locator('[data-op-item]').first().waitFor({ timeout: 10000 }).catch(() => {});
  const cats = await p.locator('[data-op-cat]').evaluateAll(els => els.map(e => e.dataset.opCat));
  ok(`${tag} · oportunidades: 4 categorías en orden (${cats})`, JSON.stringify(cats) === '["entreno","actividad","comida","cuerpo"]');
  await tab('entreno');
  const opE = (await p.locator('[data-op-cat="entreno"]').innerText()).replace(/\s+/g, ' ');
  // Estancado en 12,5 × 10 con rango 10-12: reps primero (no sube peso todavía).
  ok(`${tag} · oportunidades · entreno: faltó al entreno y estancado en elevación lateral: suma reps hasta 12 antes de subir peso`, /Faltó a 1 entreno/.test(opE) && /Estancado en/.test(opE) && /su rango es 10-12/.test(opE) && /hasta llegar a 12/.test(opE) && !/13,5 kg/.test(opE), opE);
  await tab('comida');
  const opC = (await p.locator('[data-op-cat="comida"]').innerText()).replace(/\s+/g, ' ');
  ok(`${tag} · oportunidades · comida: le faltan 40 g de proteína, con equivalencia en comida real`, /No llega a su meta/.test(opC) && /−40 g/.test(opC) && /pechuga de pollo/.test(opC), opC);
  await tab('composicion');
  const opP = (await p.locator('[data-op-cat="cuerpo"]').innerText()).replace(/\s+/g, ' ');
  ok(`${tag} · oportunidades · composición: falta pesarse (hace 40 días), en Actuar`, /Falta registrar el peso/.test(opP) && /hace 40 días/.test(opP) && await p.locator('[data-op-cat="cuerpo"] [data-op-nivel="actuar"]').count() >= 1, opP);
  await tab('comida');
  const niveles = await p.locator('[data-op-cat="comida"] [data-op-nivel]').evaluateAll(els => els.map(e => e.dataset.opNivel));
  ok(`${tag} · oportunidades: dentro de cada categoría, Actuar antes que Revisar`, niveles.join() === niveles.slice().sort().join(), niveles.join());
  if (tag === 'ancho') await p.locator('[data-op-mejora]').screenshot({ path: path.join(CAPTURAS, 'oportunidades.png') }).catch(() => {});
  await p.locator('[data-op-cat="comida"] [data-op-usar]').first().click(); await p.waitForTimeout(800);
  const cop = await p.evaluate(async () => (await sb.from('seguimiento_mensajes').select('*').eq('cliente_id', 'c0')).data.filter(m => m.titulo === 'Mensaje copiado'));
  ok(`${tag} · «Usar en mi mensaje» lo copia para WhatsApp y queda en su historial`, cop.length === 1 && /40 g de proteína/.test(cop[0].texto), JSON.stringify(cop).slice(0, 200));
  // Lo clave de lo anotado + último y próximo toque.
  await tab('resumen');
  await p.locator('[data-st-clave-item]').first().waitFor({ timeout: 8000 }).catch(() => {});
  const clave = (await p.locator('[data-st-clave]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(`${tag} · lo clave: Hacer, Salud y Recordar de lo anotado`, /Hacer Mandarle la versión de 30 minutos/.test(clave) && /Salud Preguntar cómo sigue la rodilla/.test(clave) && /Recordar Viaja a Cartagena/.test(clave), clave);
  ok(`${tag} · último toque hace 3 días y cuándo toca el próximo`, /Último toque Hace 3 días/.test(clave) && /Próximo toque/.test(clave) && /Te escribió Hace 3 días/.test(clave), clave);
  if (tag === 'ancho') {
    const an = p.locator('[data-an-seg]');
    ok('ancho · el título dice «Lo que has hablado con…»', (await an.locator('.an-h b').textContent()).startsWith('Lo que has hablado con'));
    ok('ancho · el historial muestra las 3 notas', await an.locator('.an-tr').count() === 3);
    ok('ancho · el texto de la nota sale completo, sin cortar', (await an.locator('.an-tr-t').last().textContent()).includes('ajustar los saltos'));
    ok('ancho · cada nota dice qué pasó después', await an.getByText('Cerrado el').count() > 0 && await an.getByText('Creó una tarea').count() > 0);
    const t = await an.locator('.an-tr .an-tag').last().boundingBox();
    ok('ancho · la etiqueta del tipo queda en una sola línea', !!t && t.height < 24, JSON.stringify(t));
  }
  if (tag === 'ancho') await p.locator('[data-an-seg]').screenshot({ path: path.join(CAPTURAS, 'seguimiento-clave.png') }).catch(() => {});
  if (tag === 'ancho') { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); await p.screenshot({ path: path.join(CAPTURAS, 'seguimiento-resumen.png') }); }
  // Entrenamiento: sus rutinas y «Ver / editar rutinas» (se construyen en Rutinas).
  await tab('entreno');
  // El tablero nuevo trae lo principal; lo de antes sale con «Ver también».
  await p.locator('[data-se-rutinas]').waitFor({ timeout: 8000 }).catch(() => {});
  ok(`${tag} · entrenamiento: sus rutinas con «Ver / editar rutinas»`, await p.locator('[data-se-rutinas]').isVisible().catch(() => false));
  await p.locator('[data-se-mas="graficas"]').click();
  ok(`${tag} · entrenamiento: sin lo de comida en el cumplimiento`, !(await p.locator('[data-sr-macros]').isVisible()) && !(await p.locator('[data-es-comida]').isVisible()) && await p.locator('#sa-fuerza').isVisible());
  await p.locator('[data-se-mas="mover"]').click();
  await p.locator('[data-st-entcal] .ent-celda').first().waitFor({ timeout: 10000 }).catch(() => {});
  ok(`${tag} · entrenamiento: su calendario del ciclo (el mismo de Rutinas)`, (await p.locator('[data-st-entcal] .ent-celda').count()) >= 28 && await p.locator('[data-st-entcal] .ent-mes').isVisible().catch(() => false));
  if (tag === 'ancho') await p.locator('[data-st-entcal]').screenshot({ path: path.join(CAPTURAS, 'seguimiento-entreno-cal.png') }).catch(() => {});
  if (tag === 'ancho') { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); await p.screenshot({ path: path.join(CAPTURAS, 'seguimiento-entreno.png') }); }
  await tab('comida');
  ok(`${tag} · alimentación: comida contra su meta, sin fuerza`, await p.locator('[data-sr-macros]').isVisible() && !(await p.locator('#sa-fuerza').isVisible()) && !(await p.locator('[data-es-fuerza]').isVisible()));
  await p.locator('[data-st-comcal] .grid-cols-7 button').first().waitFor({ timeout: 10000 }).catch(() => {});
  ok(`${tag} · alimentación: el calendario del mes con cada día contra su meta`, (await p.locator('[data-st-comcal] .grid-cols-7 button').count()) >= 28, await p.locator('[data-st-comcal]').innerText().catch(() => ''));
  if (tag === 'ancho') await p.locator('[data-st-comcal]').screenshot({ path: path.join(CAPTURAS, 'seguimiento-comida-cal.png') }).catch(() => {});
  if (tag === 'ancho') { await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); await p.screenshot({ path: path.join(CAPTURAS, 'seguimiento-comida.png') }); }
  // Timeline: semana a semana, lo que hizo y lo que le dijiste.
  await p.locator('[data-st-timeline]').click();
  await p.locator('[data-st-tl-sem]').first().waitFor({ timeout: 8000 }).catch(() => {});
  const tl = (await p.locator('[data-st-tl]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(`${tag} · timeline: 16 semanas, con tus toques y lo que anotaste`, (await p.locator('[data-st-tl-sem]').count()) === 16 && /WhatsApp ×1/.test(tl) && /Te escribió ×1/.test(tl) && /Anotaste/.test(tl), tl.slice(0, 300));
  if (tag === 'ancho') await p.screenshot({ path: path.join(CAPTURAS, 'seguimiento-timeline.png') });
  await p.evaluate(() => closeModal());
  await tab('resumen');
  if (tag === 'telefono') ok(`${tag} · sin scroll de lado`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), await p.evaluate(() => document.documentElement.scrollWidth + ' ' + [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right >= document.documentElement.scrollWidth - 2).slice(0, 8).map(e => `${e.tagName}.${e.className}`.slice(0, 60) + ' ' + Math.round(e.getBoundingClientRect().right)).join(' | ')));
  // Lo primero al abrir: calendario + adherencia, comida contra su meta y qué decirle.
  await tab('comida');
  const orden0 = await p.evaluate(() => { const q = (s) => document.querySelector(s); const pos = (e) => (e ? e.getBoundingClientRect().top + window.scrollY : 1e9); return [pos(q('[data-sr-top]')), pos(q('[data-op-mejora]')), pos(q('[data-sa-barra]')), pos(q('#sa-hoy'))]; });

  ok(`${tag} · el calendario (fuerza, cardio, comida) y la adherencia van arriba, y no se repiten en «Hoy»`, (await p.locator('[data-sr-calendario] .es-fila').count()) >= 3 && (await p.locator('[data-sr-adh]').count()) >= 3 && (await p.locator('#sa-hoy [data-es-cumplimiento]').count()) === 0);
  const kc = await p.locator('[data-sr-macro="kcal"]').innerText();
  const pr = await p.locator('[data-sr-macro="p"]').innerText();
  ok(`${tag} · calorías: «Lo que registró» 98 % (2050 de 2100) y «Toda la semana» menor si faltan días`, /Lo que registró\s*98 %/.test(kc) && /Toda la semana/.test(kc), kc);
  ok(`${tag} · proteína 71 % de lo registrado; carbohidratos y grasa también`, /71 %/.test(pr) && (await p.locator('[data-sr-macro="c"] [data-sr-reg]').innerText()) === '105 %' && (await p.locator('[data-sr-macro="g"] [data-sr-reg]').innerText()) === '93 %', pr);
  if (tag === 'ancho') await p.locator('#seg-semana').screenshot({ path: path.join(CAPTURAS, 'seguimiento-arriba.png'), clip: undefined }).catch(() => {});
  await p.screenshot({ path: path.join(CAPTURAS, `seguimiento-areas-${tag}.png`), fullPage: true });
  await tab('resumen');
  if (tag === 'ancho') {
    // El cliente se elige en la página: botón «Cambiar cliente» con su pestaña.
    await p.locator('[data-st-sel-btn]').click();
    ok(`${tag} · selector: la lista se abre dentro de la página (no en la barra lateral)`, await p.locator('[data-st-sel-pan] #seg-list [data-seg-li]').first().isVisible() && (await p.locator('#main-nav #seg-list').count()) === 0);
    await p.screenshot({ path: path.join(CAPTURAS, 'seguimiento-selector.png') });
    await p.keyboard.press('Escape');
  }
  await p.locator('[data-sa-hecho]').click();
  await p.waitForTimeout(1500);
  ok(`${tag} · «Marcar hecho y pasar al siguiente» abre a Bruno`, await p.evaluate(() => _selectedClienteId) === 'c1');
  ok(`${tag} · sin errores`, errores.length === 0, errores.join(' | '));
  await ctx.close();
}
await b.close(); servidor.close();
console.log(mal ? `\n${mal} falla(s)` : '\ntodo bien');
process.exit(mal ? 1 : 0);
