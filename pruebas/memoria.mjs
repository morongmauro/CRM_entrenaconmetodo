// La memoria de lecturas (memoria.js), con la red de mentira por dentro:
//  · lo ya leído sale al instante aunque hayan pasado 10 minutos;
//  · si algo cambió (tu cliente registró), la pantalla se pone al día sola,
//    y si estás escribiendo, espera;
//  · lo que guardas nunca se ve viejo; clientes y pagos, máximo 2 minutos;
//  · los cobros del mes van en un solo envío y sin duplicar;
//  · al recargar abre con lo guardado, y al cerrar sesión no queda nada.
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/memoria.mjs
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
let tablas = function () {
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
};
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
const LECT = [lect('capsula', 'cap:nut-07-cada-macro', '', 13), lect('avance', 'cap:nut-07-cada-macro#75', '', 13), lect('quiz', 'cap:nut-07-cada-macro#q1', 'acertó', 13), lect('capsula', 'cap:ent-04-subir-peso', '', 6), lect('capsula', 'cap:bie-27-semana-mala', '', 27), lect('hub', 'programa', '', 45), lect('hub', 'app', '', 45), lect('guia', '1', '', 20)];

const LAT=Number(process.env.LAT??60),CPU=Number(process.env.CPU??4);
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };
async function abrir(ancho, alto) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: Number(process.env.ESCALA || 1) });
  const p = await ctx.newPage(), errores = [];
  p.on('pageerror', e => errores.push(e.message)); p.on('console', m => { if (m.type() === 'error' && /TypeError|ReferenceError/.test(m.text())) errores.push(m.text()); });
  p.on('dialog', d => d.accept());
  await ctx.addInitScript(([t, l]) => { window.TABLAS_FALSAS = t; window.FALSO_RED = l; const d = Date.now; window.__mas = 0; Date.now = () => d() + window.__mas; }, [tablas(), 150]);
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



const { ctx, p, errores } = await abrir(1500, 950);
const lee = (q) => p.evaluate(async (q) => { const t0 = performance.now(), n0 = __red.length; const r = await (0, eval)(q); return { ms: Math.round(performance.now() - t0), n: __red.length - n0, data: r.data }; }, q);
const pasan = (min) => p.evaluate((m) => { __mas += m * 60000; }, min);
await p.waitForTimeout(4000);
const NOTAS = `sb.from('notas_cliente').select('id, texto').eq('cliente_id', 'c0').order('id')`;
let r = await lee(NOTAS); ok('La primera vez, espera a la base', r.ms >= 140 && r.data.length > 0, JSON.stringify(r.ms));
await pasan(10); r = await lee(NOTAS); ok('10 minutos después, sale al instante', r.ms < 60 && r.data.length > 0, r.ms + ' ms');
await p.waitForTimeout(400);
await p.evaluate(async () => { await sb.from('notas_cliente').update({ texto: 'CAMBIADA' }).eq('id', 'n1'); });
r = await lee(NOTAS); ok('Lo que acabas de guardar se lee de la base, nunca viejo', r.ms >= 140 && r.data.some(x => x.texto === 'CAMBIADA'), JSON.stringify(r));
const OTRA = `sb.from('mediciones_corporales').select('id').eq('cliente_id', 'c0')`; await lee(OTRA); await p.evaluate(async () => { await sb.from('notas_cliente').update({ texto: 'otra' }).eq('id', 'n1'); });
r = await lee(OTRA); ok('Guardar una nota no hace esperar a lo demás', r.ms < 60, r.ms + ' ms');
const CLI = `sb.from('clientes').select('id, estado').order('id')`; await lee(CLI); await pasan(1); r = await lee(CLI); ok('Clientes: hace 1 minuto, al instante', r.ms < 60, r.ms + ' ms');
await p.waitForTimeout(400); await pasan(5); r = await lee(CLI); ok('Clientes: más de 2 minutos, de la base', r.ms >= 140, r.ms + ' ms');

// Tu cliente cambia algo mientras miras otra cosa.
await p.evaluate(() => { navigate('seguimiento'); }); await p.waitForTimeout(2500); await p.evaluate(() => { segIr('c0'); }); await p.waitForTimeout(3500);
await lee(NOTAS); await p.waitForTimeout(400);
await p.evaluate(() => { window.__rep = 0; const f = window.repintarSeccion; window.repintarSeccion = () => { __rep++; f(); }; TABLAS_FALSAS.notas_cliente.find(x => x.id === 'n2').texto = 'NUEVA DEL CLIENTE'; });
await pasan(10);
await p.evaluate(() => { const t = document.createElement('textarea'); t.id = 'escribo'; document.body.appendChild(t); t.focus(); }); await lee(NOTAS); await p.waitForTimeout(1600);
ok('Si estás escribiendo, no se repinta', await p.evaluate(() => __rep) === 0);
await p.evaluate(() => { document.getElementById('escribo').remove(); }); await p.waitForFunction(() => __rep > 0, null, { timeout: 9000 }).catch(() => {});
ok('Al terminar, la pantalla se pone al día sola', await p.evaluate(() => __rep) === 1, String(await p.evaluate(() => __rep)));
await p.waitForTimeout(2500); ok('Y una sola vez, sin ciclos', await p.evaluate(() => __rep) <= 2, String(await p.evaluate(() => __rep)));

// Cobros del mes: un envío; con uno ya creado por fuera, no lo duplica.
await p.evaluate(() => { const c = TABLAS_FALSAS.clientes; TABLAS_FALSAS.clientes = [...Array(6)].map((_, i) => ({ ...c[0], id: 'k' + i, nombre: 'Cliente ' + i, monto: 100, moneda: 'COP', estado: 'activo', sin_cobro: false })); TABLAS_FALSAS.pagos = [{ id: 'ya', cliente_id: 'k0', mes: fmt.mesActual(), monto: 100, pagado: true }]; __red.length = 0; });
await p.evaluate(() => generarMesActual({ silencioso: true })); 
let g = await p.evaluate(() => ({ env: __red.filter(x => x.startsWith('POST pagos')).length, filas: TABLAS_FALSAS.pagos.map(x => x.cliente_id).sort().join() }));
ok('Cobros del mes: un solo envío, sin repetir el que ya estaba', g.env === 1 && g.filas === 'k0,k1,k2,k3,k4,k5', JSON.stringify(g));

// Al recargar abre con lo guardado; al cerrar sesión se borra.
const guardadas = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('crm-memoria', 1); q.onsuccess = () => { const s = q.result.transaction('lecturas').objectStore('lecturas').getAll(); s.onsuccess = () => { ok(s.result.map(x => x.url)); q.result.close(); }; }; }));
await lee(NOTAS); await p.waitForTimeout(2200); let G = await guardadas();
ok('Se guarda en el navegador, sin clientes, pagos ni ajustes', G.length > 10 && !G.some(u => /\/v1\/(clientes|pagos|settings)\?/.test(u)), G.length + ' ' + G.filter(u => /\/v1\/(clientes|pagos|settings)\?/.test(u))[0]);
await p.reload(); await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 }); await p.waitForFunction(() => typeof sb !== 'undefined');
r = await lee(NOTAS); ok('Al recargar, lo ya leído sale al instante', r.ms < 90 && r.data.length > 0, r.ms + ' ms');
await p.evaluate(() => { olvidarLecturas(); }); await p.waitForTimeout(500); G = (await guardadas()).filter(u => /notas_cliente/.test(u)); ok('Al cerrar sesión no queda nada guardado', G.length === 0, G.length + '');
ok('sin errores', !errores.length, errores.slice(0, 3).join(' | '));
await b.close(); servidor.close(); console.log(mal ? `\n${mal} MAL` : '\ntodo bien'); process.exit(mal ? 1 : 0);
