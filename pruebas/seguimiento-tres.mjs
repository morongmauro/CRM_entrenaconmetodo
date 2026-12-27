// Seguimiento › Alimentación, Composición y Aprendizaje: sus tableros
// (seguimiento-tres.js). Cómo viene, cómo come / cambia / aprende y novedades.
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/seguimiento-tres.mjs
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
const HOY = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.toISOString().slice(0, 10); })();
const hace = (n) => { const d = new Date(HOY + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const nota = (id, tipo, estado, texto, dias, extra = {}) => ({ id, user_id: 'coach-1', cliente_id: 'c0', tipo, estado, texto, fecha: hace(dias), created_at: hace(dias) + 'T15:30:00Z', ...extra });
function tablas() {
  const cap = (id, capsula_id, capsula_titulo, d, x = {}) => ({ id, user_id: 'coach-1', cliente_id: 'c0', capsula_id, capsula_titulo, enviada_en: hace(d) + 'T14:00:00Z', created_at: hace(d) + 'T14:00:00Z', ...x });
  const sesiones = [], series_log = [];
  [50, 43, 36, 29, 22, 15, 8].forEach((d, w) => { const f = hace(d); sesiones.push({ id: 's' + w, cliente_id: 'c0', fecha: f, estado: 'completada', rutina_id: d > 28 ? 'r0' : 'r1', fase_id: d > 28 ? 'f0' : 'f1', rpe: 7, rutinas: { nombre: 'Push' } }); ['e1', 'e2', 'e3'].forEach((e, k) => series_log.push({ id: e + w, sesion_id: 's' + w, ejercicio_id: e, serie_num: 1, peso: k === 2 ? 30 : 40 + k * 10 + w * 2.5, reps: 10, unidad: 'kg', completada: true, ejercicios: { nombre: 'Ejercicio ' + e } })); });
  return {
    clientes: [{ id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', sexo: 'F', objetivo: 'Bajar grasa', fecha_nacimiento: '1994-01-01', estatura_cm: 165, mealtracker_id: 'u-ana', monto: 280000, moneda: 'COP', dia_pago: 5, fecha_inicio: hace(120), created_at: hace(120) },
      { id: 'c1', user_id: 'coach-1', nombre: 'Bruno Díaz', estado: 'activo', fecha_inicio: hace(20), created_at: hace(20) }],
    seguimientos: [], pagos: [], pendientes: [], settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro', mealtracker_app_url: 'https://mt.prueba', mealtracker_coach_password: 'x' }],
    fases: [['f0', 'Ciclo 18', -56, 4], ['f1', 'Ciclo 19', -28, 6]].map(([id, nombre, d, semanas], orden) => ({ id, user_id: 'coach-1', cliente_id: 'c0', nombre, fecha_inicio: iso(d), semanas, orden, estado: id === 'f1' ? 'activa' : 'finalizada', visible_cliente: true })),
    rutinas: ['0', '1'].map(k => ({ id: 'r' + k, fase_id: 'f' + k, cliente_id: 'c0', user_id: 'coach-1', nombre: 'Push', dia_orden: 1, dias_semana: ['L'], archivada: false })),
    rutina_ejercicios: [], rutina_bloques: [], sesiones, series_log, ejercicios: [], eventos: [], evento_registros: [], actividades: [], actividades_catalogo: [], notas_entreno: [], comentarios_coach: [], videos_tecnica: [], cambios_ejercicio: [], rutina_movimientos: [], rutina_extras: [], rutina_dias_quitados: [], trainerize_resumen: [],
    ausencias: [{ id: 'a1', cliente_id: 'c0', desde: iso(-27), hasta: iso(-26), motivo: 'vacaciones', origen: 'cliente', anulada_en: null }],
    mediciones_corporales: [[100, 88, 24, 92, 104], [70, 86, 23, 90.5, 102], [40, 84, 21.5, null, null]].map(([d, peso, grasa_pct, cintura, cadera], i) => ({ id: 'm' + i, cliente_id: 'c0', fecha: hace(d), peso, grasa_pct, cintura, cadera, notas: i ? '' : 'Medición de inicio' })),
    fotos_progreso: [[100, 'frente'], [100, 'lado'], [40, 'frente']].map(([d, pose], i) => ({ id: 'ft' + i, cliente_id: 'c0', fecha: hace(d), pose, ruta: `c0/${i}.jpg` })),
    metas_historial: [{ id: 'mh1', user_id: 'coach-1', cliente_id: 'c0', fecha: hace(100), kcal: 2100, proteina_g: 140, carbos_g: 220, grasas_g: 65, peso_kg: 88, grasa_pct: 24, origen: 'calculo', created_at: hace(100) + 'T10:00:00Z' }],
    notas_cliente: [nota('n1', 'pendiente', 'abierto', 'Mandarle ideas de desayuno sin huevo.', 10), nota('n2', 'fijo', 'abierto', 'No le gusta el pescado.', 60), nota('n3', 'viaje', 'abierto', 'Se va a la playa el puente.', 6, { desde: hace(-3), hasta: hace(-7) }), nota('n4', 'conversacion', 'cerrado', 'Se ve mejor en las fotos y la ropa le queda más floja.', 38), nota('n5', 'conversacion', 'cerrado', 'La rodilla le molesta en la sentadilla.', 4)],
    seguimiento_mensajes: [], seguimiento_pedidos: [{ id: 'sp1', cliente_id: 'c0', fecha: hace(8), tipo: 'comida', texto: 'Registrar los sábados', objetivo: {}, estado: 'pendiente', created_at: hace(8) }],
    capsulas_pedidas: [cap('k1', 'nut-07-cada-macro', 'Cuánto de cada macro', 14, { motivo: 'proteina', compromiso: 'Sumar un yogur al desayuno', compromiso_en: hace(12) + 'T10:00:00Z' }), cap('k2', 'ent-04-subir-peso', 'Cuándo subir el peso', 9, { duda: 'No me quedó claro: cuánto subir', duda_en: hace(5) + 'T10:00:00Z' }), cap('k3', 'nut-22-comer-fuera', 'Comer fuera de casa', 6), cap('k4', 'bie-27-semana-mala', 'Una semana mala', 30, { mensaje: 'Para cuando se complique la semana' })],
    toques_marcas: [], toques_cliente: [], comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
  };
}
// La comida de los dos ciclos: entre semana en su meta y corta de proteína; los
// fines de semana casi no registra y, cuando lo hace, se pasa.
function app(accion) {
  const history = {}, historyDetail = {}, month_days = {};
  for (let n = -56; n <= 6; n++) {
    const f = iso(n), d = ((n % 7) + 7) % 7; if (f > HOY || f === HOY) continue;
    if (n === -27 || n === -26) continue;
    if (d >= 5 && ![-23, -9].includes(n)) continue;
    if (n < -28 && d === 2) continue;
    const alto = d >= 5, p = alto ? 88 : n >= -7 ? 125 : 104, kcal = alto ? 2710 : n === -20 ? 1690 : 2090, c = alto ? 340 : 270, g = 68;
    history[f] = { kcal, p, c, g };
    historyDetail[f] = [
      { id: f + 'a', meal: 'desayuno', kcal: 450, p: 14, c: 60, g: 18, rawInput: 'arepa con café', items: [{ name: 'Arepa', kcal: 300, p: 8, c: 50, g: 8, fiber: 3, sugar: 0 }, { name: 'Café con leche', kcal: 150, p: 6, c: 10, g: 10, fiber: 0, sugar: 0 }] },
      { id: f + 'b', meal: 'almuerzo', kcal: 900, p: 50, c: 110, g: 25, rawInput: d === 0 ? 'receta: Bowl burrito de pollo' : 'pollo con arroz', items: [{ name: 'Pechuga de pollo', kcal: 300, p: 45, c: 0, g: 6, fiber: 0, sugar: 0 }, { name: 'Arroz blanco', kcal: 600, p: 5, c: 110, g: 2, fiber: 1, sugar: 0 }] },
      { id: f + 'c', meal: 'cena', kcal: kcal - 1350, p: p - 64, c: c - 170, g: g - 43, rawInput: 'pasta', items: [{ name: 'Pasta', kcal: kcal - 1550, p: p - 64, c: c - 200, g: g - 43, fiber: 3, sugar: 0 }, ...(alto || d >= 2 ? [{ name: 'Gaseosa', kcal: 200, p: 0, c: 50, g: 0, fiber: 0, sugar: 50 }] : [])] }];
    month_days[f] = { kcal, goal_kcal: 2100, s: 90, p, c, g, gp: 140, gc: 220, gg: 65, az: 0, fib: 7 };
  }
  if (accion === 'detail') return { client: { user_id: 'u-ana', name: 'Ana Pérez', data: { history, historyDetail, goals: { kcal: 2100, p: 140, c: 220, g: 65 }, favorites: [] } } };
  return { clients: [{ user_id: 'u-ana', name: 'Ana Pérez', updated_at: HOY, last_active: HOY, recent_days: Object.fromEntries(Object.entries(month_days).slice(-14).map(([f, d]) => [f, { ...d, goal_p: 140, goal_c: 220, goal_g: 65 }])), month_days }] };
}
const lect = (source, section_key, section_label, d) => ({ client_name: 'Ana Pérez', source, section_key, section_label, last_at: hace(d) + 'T20:00:00Z' });
const LECT = [lect('capsula', 'cap:nut-07-cada-macro', '', 13), lect('avance', 'cap:nut-07-cada-macro#75', '', 13), lect('quiz', 'cap:nut-07-cada-macro#q1', 'acertó', 13), lect('capsula', 'cap:ent-04-subir-peso', '', 6), lect('capsula', 'cap:bie-27-semana-mala', '', 27), lect('hub', 'programa', '', 45), lect('hub', 'app', '', 45), lect('guia', 'como-leer-esta-guia', '', 20)];

const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };
async function abrir(ancho, alto) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: Number(process.env.ESCALA || 1) });
  const p = await ctx.newPage(), errores = [];
  p.on('pageerror', e => errores.push(e.message)); p.on('console', m => { if (m.type() === 'error' && /TypeError|ReferenceError/.test(m.text())) errores.push(m.text()); });
  p.on('dialog', d => d.accept());
  await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; }, tablas());
  const J = (x) => ({ contentType: 'application/json', body: JSON.stringify(x) });
  await p.route('**/*', (ruta) => {
    const u = ruta.request().url();
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
    if (u.startsWith('https://mt.prueba/api/coach-auth')) return ruta.fulfill(J({ token: 't', expiresAt: Date.now() + 3600e3 }));
    if (u.startsWith('https://mt.prueba/api/coach-data')) { const a = new URL(u).searchParams.get('action'); return ruta.fulfill(J(a === 'reminders' ? { reminders: [{ id: 'r1', text: 'Toca tu medición del mes: peso, % de grasa y fotos.', created_at: hace(12) + 'T10:00:00Z', done_at: null }] } : app(a))); }
    if (u.includes('/rest/v1/reading_state')) return ruta.fulfill(J(LECT));
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 }); await p.waitForTimeout(800);
  return { ctx, p, errores };
}

await Promise.all([['ancho', 1720, 1050], ['telefono', 390, 844]].filter(x => !process.env.SOLO || x[0] === process.env.SOLO).map(async ([tag, w, h]) => {
  const { ctx, p, errores } = await abrir(w, h);
  const T = async (q) => (await p.locator(q).innerText()).replace(/\s+/g, ' ');
  const comun = async (k) => {
    const chicas = await p.evaluate((k) => [...document.querySelectorAll(`[data-s3="${k}"] *`)].filter(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13.9).map(e => `${e.className}:${getComputedStyle(e).fontSize}` + (e.className ? '' : `<${e.tagName} ${e.parentNode.className} ${e.textContent.slice(0, 20)}>`)), k);
    ok(`${tag} · ${k}: letra de 14 px o más`, !chicas.filter(x => tag === 'ancho' || !/^(se-(n|rt|x|a)|s3-(p|q)|):?/.test(x)).length, JSON.stringify([...new Set(chicas)]));
    ok(`${tag} · ${k}: sin scroll de lado`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const fuera = await p.evaluate((k) => [...document.querySelectorAll('[data-st-col] #seg-semana > *, [data-st-col] > [data-st-de]')].filter(e => e.dataset.s3 !== k && e.offsetHeight > 0 && e.offsetParent).map(e => e.className || e.id), k);
    ok(`${tag} · ${k}: lo de antes no estorba`, !fuera.length, fuera.join('|'));
    ok(`${tag} · ${k}: nada roto (undefined, NaN)`, !/undefined|NaN|null|\[object/.test(await T(`[data-s3="${k}"]`)), (await T(`[data-s3="${k}"]`)).match(/.{30}(undefined|NaN|null|\[object).{20}/)?.[0]);
    await p.mouse.move(5, 5); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
    if (process.env.ESCALA) await p.addStyleTag({ content: '#an-fab,#ag-fab,[id$="-fab"],[class*="fab"],.vt-volver{visibility:hidden!important}' });
    await p.screenshot({ path: path.join(CAPTURAS, `seg-${k}-${tag}.png`), fullPage: true });
  };
  await p.evaluate(() => segIr('c0'));
  await p.locator('[data-st-tabs]').waitFor({ timeout: 15000 });

  // ── Alimentación ──
  await p.locator('[data-st-tab-btn="comida"]').click();
  await p.locator('[data-s3="comida"] [data-s3-cum]').waitFor({ timeout: 15000 }); await p.locator('[data-s3="comida"] [data-s3-his]').first().waitFor({ timeout: 15000 }); await p.waitForTimeout(500);
  let t = await T('[data-s3="comida"] [data-s3-1]');
  ok(`${tag} · comida: % registrado, en su meta y contra el ciclo anterior`, /\d+ % \d+ de \d+ días registrados \d+ en su meta/.test(t) && /contra Ciclo 18/.test(t), t);
  ok(`${tag} · comida: qué falla (proteína y fines de semana) y meta por recalcular`, /proteína \(\d+ de 140 g\)/.test(t) && /fines de semana: registró 2 de \d días/.test(t) && /Conviene recalcular su meta/.test(t), t);
  ok(`${tag} · comida: vacaciones no cuentan`, /vacaciones, .* no le cuentan/.test(t) && /Vacaciones/.test(t), t);
  ok(`${tag} · comida: receta y lo que repite`, /cocinó 1 receta de la app \(Bowl burrito de pollo\)/.test(t) && /repite .* casi a diario/.test(t), t);
  const K = await p.evaluate(async () => { const C = _s3T.comida, M = await smLeer(C.c, C.ciclos[C.ciclos.length - 1]); return [C.C.base.length, C.C.reg.length, C.C.enMeta, M.K.base, M.K.dias, M.K.enMeta]; });
  ok(`${tag} · comida: los mismos números que el cumplimiento del ciclo`, K[0] === K[3] && K[1] === K[4] && K[2] === K[5], K.join());
  await p.locator('[data-s3="comida"] [data-s3-dia]').first().click();
  ok(`${tag} · comida: al tocar un día, qué comió`, /2\.090 kcal de 2\.100 · proteína 104 de 140 g .*Pechuga de pollo/.test(await T('[data-s3="comida"] [data-s3-det-dia]')), await T('[data-s3="comida"] [data-s3-det-dia]'));
  t = await T('[data-s3="comida"] [data-s3-2]');
  ok(`${tag} · cómo come: los 6, con su estado`, ['Proteína', 'Calorías', 'Carbos', 'Grasa', 'Fibra', 'Azúcar añadida'].every(x => t.includes(x)) && /Le falta/.test(t) && /En su meta/.test(t) && /Se pasa/.test(t), t);
  ok(`${tag} · proteína: qué hacer, por comida, de dónde sale y por semana`, /Súmale .* en el desayuno, donde menos le entra \(14 g\)/.test(t) && /14 g Desayuno/.test(t) && /pechuga de pollo \(\d+ veces\)/.test(t) && /Semana 1/.test(t) && /Registró/.test(t), t);
  await p.locator('[data-s3-item="az"]').click();
  ok(`${tag} · azúcar: lo que más suma`, /Lo que más le suma: gaseosa/.test(await T('[data-s3="comida"] [data-s3-det]')), await T('[data-s3="comida"] [data-s3-det]'));
  await p.locator('[data-s3-item="p"]').click();
  t = await T('[data-s3="comida"] [data-s3-3]');
  ok(`${tag} · novedades de comida: solo lo de comida`, /ideas de desayuno/.test(t) && /Registrar los sábados/.test(t) && /Viaje/.test(t) && /No le gusta el pescado/.test(t) && /Cambio de meta 2\.100|Cambio de meta calculada/.test(t) && !/rodilla/.test(t), t);
  await comun('comida');
  await p.locator('[data-s3-ciclo="anterior"]').click();
  ok(`${tag} · comida: ciclo anterior`, /Ciclo 18/.test(await T('[data-s3="comida"] [data-s3-1]')));
  for (const [m, q] of [['literal', '[data-st-embed="nut"]'], ['metas', '#sa-meta'], ['semana', '.sr-top']]) { await p.locator(`[data-s3="comida"] [data-s3-mas="${m}"]`).click(); await p.waitForTimeout(900); ok(`${tag} · comida: «${m}» abre lo de antes`, await p.locator(q).first().isVisible() && (m !== 'literal' || /pollo con arroz|literal/i.test(await T(q))), (await T(q)).slice(0, 200)); await p.locator(`[data-s3="comida"] [data-s3-mas="${m}"]`).click(); }

  // ── Composición ──
  await p.locator('[data-st-tab-btn="composicion"]').click();
  await p.locator('[data-s3="composicion"] [data-s3-meses]').waitFor({ timeout: 15000 }); await p.locator('[data-s3="composicion"] [data-s3-his]').first().waitFor({ timeout: 15000 }); await p.waitForTimeout(900);
  t = await T('[data-s3="composicion"] [data-s3-1]');
  ok(`${tag} · composición: cuánto bajó, de qué y que toca medirse`, /ha bajado 4 kg, la mayor parte grasa/.test(t) && /40 días sin medirse/.test(t) && /−4 kg de 88 a 84 kg/.test(t) && /24 → 21,5/.test(t), t);
  ok(`${tag} · composición: mes a mes, ritmo, meta y fuerza`, /No mandó/.test(t) && /Toca/.test(t) && /ritmo sano/.test(t) && /Recalcúlala/.test(t) && /mejora en 2 de 3 ejercicios/.test(t), t);
  t = await T('[data-s3="composicion"] [data-s3-2]');
  ok(`${tag} · cómo cambia: cada medida con su estado y la tabla`, /Peso 84 kg/.test(t) && /Cintura 90,5 cm/.test(t) && /Mejora/.test(t) && /Cambio/.test(t) && /Inicio/.test(t) && /Última/.test(t), t);
  t = await T('[data-s3="composicion"] [data-s3-3]');
  ok(`${tag} · novedades del cuerpo: lo pedido sin llegar y lo hablado`, /Sin llegar/.test(t) && /ropa le queda más floja/.test(t) && !/desayuno/.test(t), t);
  await comun('composicion');
  for (const [m, re] of [['graficas', /Cintura|Peso/], ['calculadora', /Calculadora|kcal/i], ['historial', /Toca medición/]]) { await p.locator(`[data-s3="composicion"] [data-s3-mas="${m}"]`).click(); await p.waitForTimeout(900); const q = m === 'historial' ? '#sa-composicion' : '[data-st-embed="comp"]'; ok(`${tag} · composición: «${m}» abre lo de antes`, await p.locator(q).isVisible() && re.test(await T(q)), (await T(q)).slice(0, 200)); await p.locator(`[data-s3="composicion"] [data-s3-mas="${m}"]`).click(); }

  // ── Aprendizaje ──
  await p.locator('[data-st-tab-btn="aprendizaje"]').click();
  await p.locator('[data-s3="aprendizaje"] [data-s3-cum]').waitFor({ timeout: 15000 }); await p.locator('[data-s3="aprendizaje"] [data-s3-his]').first().waitFor({ timeout: 15000 }); await p.waitForTimeout(400);
  t = await T('[data-s3="aprendizaje"] [data-s3-1]');
  ok(`${tag} · aprendizaje: cuánto ha visto, por bloque y de lo que le dejaste`, /\d+ % \d+ de \d+ vistas/.test(t) && /abrió 3 de 4/.test(t) && /Cápsulas/.test(t) && /Onboarding/.test(t), t);
  ok(`${tag} · aprendizaje: duda, sin abrir y compromiso`, /no le quedó claro Cuándo subir el peso/.test(t) && /1 sin abrir/.test(t) && /se comprometió con «Sumar un yogur al desayuno»/.test(t), t);
  t = await T('[data-s3="aprendizaje"] [data-s3-2]');
  ok(`${tag} · cómo aprende: duda primero, con su botón`, /No le quedó claro/.test(t) && await p.locator('[data-s3="aprendizaje"] [data-s3-acc]').innerText() === 'Responder su duda', t);
  await p.locator('[data-s3-item="nut-07-cada-macro"]').click();
  ok(`${tag} · si sirvió: su proteína antes y después`, /Su proteína pasó de \d+ a \d+ g/.test(await T('[data-s3="aprendizaje"] [data-s3-det]')) && /1 de 1 preguntas bien/.test(await T('[data-s3="aprendizaje"] [data-s3-det]')), await T('[data-s3="aprendizaje"] [data-s3-det]'));
  await p.locator('[data-s3-item="ent-04-subir-peso"]').click();
  { const v = await T('[data-s3-todo]'); ok(`${tag} · aprendizaje: lo que ha visto, con fecha y detalle`, await p.locator('[data-s3-visto]').count() >= 3 && /Cuánto de cada macro .*leyó hasta el 75 %/.test(v) && /Le faltan \d+ ›/.test(v), v.slice(0, 400));
    if (tag === 'ancho') ok(`${tag} · aprendizaje: el calendario dice qué abrió`, /Cuánto de cada macro|Cuándo subir el peso/.test(await T('[data-s3="aprendizaje"] .s3-ap'))); }
  await comun('aprendizaje');
  await p.locator('[data-s3="aprendizaje"] [data-s3-acc]').click(); await p.locator('[data-cp-duda-ok]').click(); await p.waitForTimeout(900);
  ok(`${tag} · al responder la duda, se quita sola`, !/No le quedó claro/.test(await T('[data-s3="aprendizaje"] .se-fil')), await T('[data-s3="aprendizaje"] .se-fil'));
  await p.locator('[data-s3="aprendizaje"] [data-s3-pri]').click(); await p.locator('[data-cp-modal]').waitFor(); await p.evaluate(() => closeModal());
  await p.locator('[data-s3="aprendizaje"] [data-s3-mas="todo"]').click();
  ok(`${tag} · aprendizaje: lo que le falta sigue ahí`, /Le falta/.test(await T('[data-st-aprendizaje]')));

  // En cualquier ancho de pantalla, nada se sale de su tarjeta (las cuatro pestañas).
  if (tag === 'ancho') {
    const mal = [];
    for (const k of ['entreno', 'comida', 'composicion', 'aprendizaje']) {
      await p.locator(`[data-st-tab-btn="${k}"]`).click(); await p.waitForTimeout(k === 'entreno' ? 1800 : 300);
      for (const ancho of [820, 1024, 1180, 1280, 1366, 1440, 1500, 1600, 1720, 1920]) {
        await p.setViewportSize({ width: ancho, height: 1000 }); await p.waitForTimeout(120);
        const x = await p.evaluate((k) => { const s = document.querySelector(k === 'entreno' ? '[data-se]' : `[data-s3="${k}"]`), R = s.getBoundingClientRect().right; const e = [...s.querySelectorAll('*')].find(e => e.offsetParent && !e.closest('.s3-tw,.se-tw,[style*="overflow"],.se-t,table') && e.getBoundingClientRect().right > R + 1); return (e ? `${e.className}` : '') + (document.documentElement.scrollWidth > innerWidth + 1 ? ' página por ' + [...document.querySelectorAll('body *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(e => e.className + '/' + e.id + JSON.stringify(e.dataset)).join(' ; ') : ''); }, k);
        if (x) mal.push(`${k} ${ancho}: ${x}`);
      }
    }
    ok('nada se sale de su tarjeta, de 820 a 1920 px', !mal.length, mal.join(' | '));
    await p.setViewportSize({ width: w, height: h });
  }

  // Un cliente sin nada, y volver a las otras pestañas
  await p.evaluate(() => segIr('c1')); await p.waitForTimeout(1500);
  for (const [k, re] of [['comida', /No pude leer su registro/], ['composicion', /todavía no tiene mediciones/], ['aprendizaje', /todavía no ha abierto nada/]]) { await p.locator(`[data-st-tab-btn="${k}"]`).click(); await p.waitForTimeout(1300); ok(`${tag} · ${k} sin datos: lo dice y no falla`, re.test(await T(`[data-s3="${k}"]`)) && !/Leyendo sus datos/.test(await T(`[data-s3="${k}"]`)), (await T(`[data-s3="${k}"]`)).slice(0, 300)); }
  await p.locator('[data-st-tab-btn="resumen"]').click(); await p.waitForTimeout(300);
  ok(`${tag} · Resumen sigue igual`, await p.locator('#sa-hoy').isVisible() && !(await p.locator('.s3-no').count()));
  await p.locator('[data-st-tab-btn="entreno"]').click(); await p.waitForTimeout(600);
  ok(`${tag} · Entrenamiento sigue con su tablero`, await p.locator('[data-se]').isVisible() && !(await p.locator('[data-s3]:visible').count()));
  ok(`${tag} · sin errores`, errores.length === 0, errores.join(' | '));
  await ctx.close();
}));
console.log(mal ? `\n${mal} mal` : '\ntodo bien');
await b.close(); servidor.close(); process.exit(mal ? 1 : 0);
