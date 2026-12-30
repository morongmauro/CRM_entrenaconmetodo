// Seguimiento › Entrenamiento: el tablero (seguimiento-entreno.js). Cómo viene
// (calendario chico + cumplimiento), cómo progresa y novedades.
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/seguimiento-entreno.mjs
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
const EJ = [['e1', 'Barbell Bench Press', 'Press banca con barra', 'empuje_horizontal'], ['e2', 'Cable Fly', 'Aperturas en polea', 'empuje_horizontal'], ['e3', 'Barbell Back Squat', 'Sentadilla con barra', 'rodilla'], ['e4', 'Romanian Deadlift', 'Peso muerto rumano', 'cadera'], ['e5', 'Lat Pulldown', 'Jalón al pecho', 'traccion_vertical'], ['e6', 'Seated Cable Row', 'Remo sentado en polea', 'traccion_horizontal'], ['e7', 'Bulgarian Split Squat', 'Sentadilla búlgara', 'rodilla'], ['e8', 'Cat Cow', 'Gato camello', 'movilidad']]
  .map(([id, nombre, alias, patron]) => ({ id, user_id: 'coach-1', nombre, alias, patron, tipo: 'fuerza', segmento: 'tren_superior', musculos: [], archivado: false, video_fuente: id === 'e8' ? 'ninguno' : 'youtube', video_ref: id === 'e8' ? null : `yt${id}` }));
// Ciclo 18: 4 semanas; Ciclo 19: va en la semana 5 de 6. L Push · X Lower · V Pull
const INI = -28, S0 = -56;
const RUT = { L: ['Push', ['e1', 'e2', 'e8']], X: ['Lower', ['e3', 'e4', 'e7']], V: ['Pull', ['e5', 'e6']] }, OFF = { L: 0, X: 2, V: 4 };
const FALTA = new Set(['1V', '2V', '3V', '4X', '6V', '7V']);   // semana+día que no hizo
const PESO = { e1: [55, 55, 57.5, 57.5, 60, 60, 62.5, 62.5, 65], e2: [10, 10, 10, 12, 12, 12, 12, 12, 12], e3: [70, 72.5, 75, 75, 80, 80, 80, 80, 80], e4: [60, 60, 60, 60, 60, 60, 60, 60, 60], e5: [45, 45, 45, 45, 45, 45, 45, 45, 45], e6: [40, 40, 42.5, 42.5, 45, 45, 45, 45, 47.5], e8: Array(9).fill(null) };
const REPS = { e1: [12, 11, 10, 9], e2: [12, 12, 12], e3: [10, 9, 8], e4: [12, 12, 12], e5: [12, 11, 10], e6: [12, 11, 10], e8: [10] };
function tablas() {
  const ej = new Map(EJ.map(e => [e.id, e])), sesiones = [], series_log = [];
  for (let w = 0; w < 9; w++) for (const d of ['L', 'X', 'V']) {
    // Semana 5: el Lower del miércoles lo movió al jueves en su app. Semana 4: el Pull lo hizo el sábado.
    const fecha = iso(S0 + w * 7 + OFF[d] + (`${w}${d}` === '5X' || `${w}${d}` === '4V' ? 1 : 0));
    if (fecha > HOY || (fecha === HOY && d === 'L') || FALTA.has(`${w}${d}`)) continue;
    const f = w < 4 ? 'f0' : 'f1', id = `s${w}${d}`;
    sesiones.push({ id, user_id: 'coach-1', cliente_id: 'c0', fecha, estado: 'completada', rutina_id: f + d, fase_id: f, origen: 'cliente', rpe: 7 + ((w + OFF[d]) % 3), created_at: fecha + 'T14:00:00Z', rutinas: { nombre: RUT[d][0] } });
    RUT[d][1].filter(e => PESO[e]).forEach(e => REPS[e].forEach((r, k) => series_log.push({ id: id + e + k, sesion_id: id, ejercicio_id: e, serie_num: k + 1, peso: PESO[e][w], reps: Math.max(5, r - (e === 'e3' && w > 5 ? 1 : 0)), unidad: 'kg', completada: true, lado: 'ambos', ejercicios: ej.get(e) })));
  }
  const rutinas = ['f0', 'f1'].flatMap(f => Object.entries(RUT).map(([d, [nombre]], i) => ({ id: f + d, fase_id: f, cliente_id: 'c0', user_id: 'coach-1', nombre, dia_orden: i + 1, dias_semana: [d], archivada: false, duracion_estimada_min: 55 })));
  const rutina_ejercicios = rutinas.flatMap(r => RUT[r.dias_semana[0]][1].map((e, i) => ({ id: r.id + e, rutina_id: r.id, ejercicio_id: e, orden: i + 1, series: e === 'e8' ? 1 : e === 'e1' ? 4 : 3, reps: e === 'e3' ? '8-10' : '8-12', descanso_seg: 90, ejercicios: ej.get(e) })));
  const nota = (id, tipo, estado, texto, dias, extra = {}) => ({ id, user_id: 'coach-1', cliente_id: 'c0', tipo, estado, texto, fecha: iso(dias), created_at: iso(dias) + 'T15:30:00Z', ...extra });
  return {
    clientes: [{ id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', dias_entreno: ['L', 'X', 'V'], dias_entreno_cantidad: 3, objetivo: 'Ganar músculo', lugar_entreno: 'gym', monto: 280000, moneda: 'COP', dia_pago: 5, fecha_inicio: iso(-200), created_at: '2026-01-01T00:00:00Z' }, { id: 'c1', user_id: 'coach-1', nombre: 'Nuevo Sin Ciclo', estado: 'activo', fecha_inicio: iso(-2), created_at: '2026-01-01T00:00:00Z' }],
    seguimientos: [], pagos: [], pendientes: [], mediciones_corporales: [], settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    fases: [['f0', 'Ciclo 18', S0, 4], ['f1', 'Ciclo 19', INI, 6]].map(([id, nombre, d, semanas], orden) => ({ id, user_id: 'coach-1', cliente_id: 'c0', nombre, fecha_inicio: iso(d), semanas, orden, estado: id === 'f1' ? 'activa' : 'finalizada', visible_cliente: true, created_at: '2026-01-01T00:00:00Z' })),
    rutinas, rutina_ejercicios, rutina_bloques: [], sesiones, series_log, ejercicios: EJ, trainerize_resumen: [],
    notas_cliente: [nota('n1', 'salud', 'abierto', 'Le molesta la rodilla derecha al bajar en sentadilla.', -5), nota('n2', 'viaje', 'abierto', 'Se va a la playa el puente.', -6, { desde: iso(9), hasta: iso(13) }), nota('n3', 'conversacion', 'cerrado', 'Dice que los viernes sale tarde del trabajo y llega sin energía al gimnasio.', -13), nota('n4', 'fijo', 'abierto', 'Prefiere entrenar en la mañana.', -90), nota('n5', 'conversacion', 'cerrado', 'Está contenta con el ciclo, siente que tiene más fuerza en banca.', -20), nota('n6', 'pendiente', 'abierto', 'Mandarle ideas de desayuno sin huevo.', -5)],
    notas_entreno: [{ id: 'ne1', user_id: 'coach-1', cliente_id: 'c0', texto: '¿El búlgaro lo puedo cambiar? Me cuesta el equilibrio.', ejercicio_id: 'e7', ejercicios: ej.get('e7'), leida_en: null, created_at: iso(-5) + 'T18:00:00Z' }, { id: 'ne2', user_id: 'coach-1', cliente_id: 'c0', texto: 'Hoy subí a 65 y salió bien.', ejercicio_id: 'e1', ejercicios: ej.get('e1'), leida_en: iso(-6), created_at: iso(-7) + 'T18:00:00Z' }],
    comentarios_coach: [{ id: 'cc1', user_id: 'coach-1', cliente_id: 'c0', texto: 'Baja más lento la barra, cuenta 3 segundos.', ejercicio_id: 'e1', tipo: 'una_vez', creado_en: iso(-14) + 'T13:00:00Z', leido_en: iso(-13) }],
    rutina_movimientos: [{ id: 'm1', cliente_id: 'c0', fase_id: 'f1', rutina_id: 'f1X', desde: iso(-19), hasta: iso(-18), origen: 'cliente', created_at: iso(-19) + 'T10:00:00Z' }], rutina_extras: [], rutina_dias_quitados: [], eventos: [], evento_registros: [],
    // De vacaciones martes y miércoles de la semana 1 del ciclo; viaje en la última.
    ausencias: [{ id: 'a1', cliente_id: 'c0', desde: iso(-27), hasta: iso(-26), motivo: 'vacaciones', origen: 'cliente', anulada_en: null }, { id: 'a2', cliente_id: 'c0', desde: iso(9), hasta: iso(13), motivo: 'viaje', origen: 'cliente', anulada_en: null }], bienestar: [],
    actividades_catalogo: [{ slug: 'cinta', nombre: 'Caminadora', categoria: 'cardio', activo: true, orden: 1 }, { slug: 'caminata', nombre: 'Caminata', categoria: 'cardio', activo: true, orden: 2 }, { slug: 'otro', nombre: 'Otra', categoria: 'otro', activo: true, orden: 9 }],
    actividades: [['caminata', null, 40, -20], ['cinta', null, 20, -14], ['otro', 'Fútbol', 60, -9], ['caminata', null, 35, -4]].map(([tipo, titulo, duracion_min, d], i) => ({ id: 'ac' + i, cliente_id: 'c0', tipo, titulo, duracion_min, fecha: iso(d), evento_id: null, created_at: iso(d) + 'T20:00:00Z' })),
    videos_tecnica: [{ id: 'v1', cliente_id: 'c0', ejercicio_id: 'e6', ejercicio_nombre: 'Remo sentado en polea', estado: 'recibido', pedido_en: iso(-9), created_at: iso(-9) + 'T10:00:00Z' }, { id: 'v2', cliente_id: 'c0', ejercicio_id: 'e3', ejercicio_nombre: 'Sentadilla con barra', estado: 'pedido', pedido_en: iso(-4), created_at: iso(-4) + 'T10:00:00Z' }, { id: 'v3', cliente_id: 'c0', ejercicio_id: 'e1', ejercicio_nombre: 'Press banca con barra', estado: 'mejorar', nota: 'Baja más controlado', pedido_en: iso(-20), revisado_en: iso(-15), created_at: iso(-20) + 'T10:00:00Z' }],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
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
    if (u.includes('img.youtube.com') || u.includes('i.ytimg.com')) return ruta.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#5F6670"/></svg>' });
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(800);
  return { ctx, p, errores };
}


for (const [tag, w, h] of [['ancho', 1720, 1050], ['telefono', 390, 844]].filter(x => !process.env.SOLO || x[0] === process.env.SOLO)) {
  console.log(`\n${tag} (${w}px)`);
  const { ctx, p, errores } = await abrir(w, h);
  const limpio = async (l) => (await l.innerText()).replace(/\s+/g, ' ');
  const t0 = Date.now();
  await p.evaluate(() => segIr('c0'));
  await p.locator('[data-st-tabs]').waitFor({ timeout: 15000 });
  await p.locator('[data-st-tab-btn="entreno"]').click();
  await p.locator('[data-se-ejd] [data-prg-tabla]').waitFor({ timeout: 15000 });
  await p.locator('[data-se-cum]').waitFor({ timeout: 15000 });
  await p.locator('.se-cmp').first().waitFor({ timeout: 15000 });
  await p.locator('[data-se-his]').first().waitFor({ timeout: 15000 });
  await p.waitForTimeout(900);
  const orden = await p.evaluate(() => ['[data-se-1]', '[data-se-2]', '[data-se-3]'].map(q => document.querySelector(q).getBoundingClientRect().top));
  ok(`${tag} · el orden: cómo viene, cómo progresa, novedades`, orden[0] < orden[1] && orden[1] < orden[2], orden.join());
  let t = await limpio(p.locator('[data-se-1]'));
  ok(`${tag} · cumplimiento: %, rutinas, por rutina y contra el ciclo anterior`, /\d+ % \d+ de \d+ rutinas/.test(t) && /contra Ciclo 18/.test(t) && /Push/.test(t) && /Pull/.test(t), t);
  ok(`${tag} · lectura: el día que falla y qué proponerle`, /falla los viernes \(\d de \d\)\. Propónle/.test(t) || /Pull es la que más se salta/.test(t), t);
  ok(`${tag} · primero la conclusión, en grande, y lo que hay que mirar`, await p.evaluate(() => { const [a, b] = document.querySelectorAll('[data-se-1] .se-tit'); return !!a && !!b && parseFloat(getComputedStyle(a).fontSize) >= 25 && /^Se le caen|^Lleva|^La que más/.test(b.textContent); }));
  ok(`${tag} · el cumplimiento va en un aro, con su número`, await p.evaluate(() => { const a = document.querySelector('[data-se-1] .se-aro'); return !!a && Number(a.style.getPropertyValue('--p')) === parseInt(a.innerText, 10); }));
  ok(`${tag} · lo que hay que hacer trae su botón (máximo 3)`, await p.locator('[data-se-puntos] [data-se-hacer]').count() >= 1 && await p.locator('[data-se-puntos] [data-se-hacer]').count() <= 3);
  const cel = await p.locator('[data-se-dia]').first().boundingBox();
  ok(`${tag} · cada día es compacto (≤ 88 × 84 px)`, cel.width <= 88 && cel.height <= 84, JSON.stringify(cel));
  const dd = async () => limpio(p.locator('[data-se-dia-det]'));
  ok(`${tag} · sin tocar nada: su último entreno, con sus ejercicios`, /Su último entreno: /.test(await dd()) && await p.locator('[data-se-hizo]').count() > 0, await dd());
  await p.locator('[data-se-dia]').first().click();
  ok(`${tag} · al tocar un día: qué hizo, con peso y reps de cada ejercicio`, /Lo que hizo el lunes .*hizo Push · esfuerzo/.test(await dd()) && /\d+ con [\d,]+ kg/.test(await dd()) && await p.locator('[data-se-dia-det] .se-mini').count() > 0, await dd());
  { const de = async (n) => { const f = await p.evaluate((x) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + x); return d.toISOString().slice(0, 10); }, n); const c = p.locator(`[data-se-dia="${f}"]`); return `${await limpio(c)} | ${await c.getAttribute('title')}`; };
    const D = { hecho: await de(-28), vac: await de(-26), de: await de(-19), a: await de(-18), otro: await de(-24), sab: await de(-23), dos: await de(-14), solo: await de(-20), falto: await de(-3 - 7), viaje: await de(9) };
    ok(`${tag} · calendario: dice la rutina`, /Push/.test(D.hecho) && /Pull/.test(D.falto) && /sin hacer/.test(D.falto), JSON.stringify(D));
    ok(`${tag} · calendario: vacaciones y viaje, sin contar como falta`, /Vacaciones/.test(D.vac) && /Lower no le cuenta como falta/.test(D.vac) && /Viaje/.test(D.viaje), JSON.stringify(D));
    ok(`${tag} · calendario: la que movió, de dónde a dónde`, /Lower → jue/.test(D.de) && /la movió al/.test(D.de) && /Lower del mié/.test(D.a) && /Pull → sáb/.test(D.otro) && /Pull del vie/.test(D.sab), JSON.stringify(D));
    ok(`${tag} · calendario: cardio y deporte`, /Push Caminadora/.test(D.dos) && /además: Caminadora 20 min/.test(D.dos) && /Caminata 40 min/.test(D.solo), JSON.stringify(D));
    const l = await limpio(p.locator('[data-se-puntos]'));
    ok(`${tag} · lectura: fuera, lo que movió y lo que hizo además`, /vacaciones, .* no le cuenta como falta/.test(l) && /2 rutinas de día y las hizo todas/.test(l) && /hizo 4 actividades: Caminata ×2/.test(l), l); }
  t = await limpio(p.locator('[data-se-2]'));
  ok(`${tag} · progreso: cuántos mejoran, récord, estancado y el que se salta`, /Está \d+ % más fuerte que cuando empezó, hace \d semanas\. Lo que más subió: /.test(t) && /Récord/.test(t) && /Se salta Sentadilla búlgara/.test(t), t.slice(0, 500));
  ok(`${tag} · panorama de todos: desde que empezó, últimas 4 semanas y la última vez`, /Fuerza desde que empezó ▲ \+\d+ % subió en \d de \d/.test(t) && /Últimas 4 semanas/.test(t) && /La última vez/.test(t) && !/Lo que más subió: Aperturas/.test(t), t.slice(0, 500));
  { const e = await limpio(p.locator('[data-se-ejd] [data-prg-panorama]'));
    ok(`${tag} · panorama del ejercicio: de dónde salió, hace 4 semanas y la última vez`, /Va subiendo: \+7,5 kg desde que empezó y \+2,5 kg en las últimas 4 semanas/.test(e) && /Desde que empezó \(8 semanas\) ▲ \+7,5 kg 40 × 12 → 47,5 × 12 \(\+19 %\)/.test(e) && await p.locator('[data-prg-panorama] svg.prg-ln circle').count() >= 4, e + await p.locator('[data-prg-panorama] svg.prg-ln circle').count());
    ok(`${tag} · mantenerse unas semanas no es «bajó»: una rep menos no cuenta`, await p.locator('[data-se-filtro="bajo"]').count() === 0); }
  ok(`${tag} · movilidad aparte`, /Movilidad y calentamiento 1/.test(t) && !/Gato camello/.test(t));
  t = await limpio(p.locator('[data-se-ejd]'));
  ok(`${tag} · el ejercicio: lo mandado, su marca, qué hacer y sus últimas 4 veces`, /Le mandaste \d × 8-12/.test(t) && /Su mejor marca/.test(t) && /Qué hacer/.test(t) && await p.locator('[data-se-ejd] thead th').count() === 5, t.slice(0, 400));
  ok(`${tag} · el ejercicio: veces en el ciclo y por qué faltó`, /En este ciclo Lo ha hecho 3 de 5 veces\. 2 veces no hizo la rutina/.test(t), t);
  ok(`${tag} · el ejercicio: su video, por revisar`, /Su video por revisar Ya te lo mandó/.test(t), t);
  await p.locator('[data-se-ejd] [data-se-ver]').click();
  ok(`${tag} · tocar la foto abre el video`, /embed\/yte6/.test(await p.locator('[data-video-grande] iframe').getAttribute('src')));
  await p.locator('[data-vg-cerrar]').click();
  await p.locator('[data-se-ej="e5"]').click();
  ok(`${tag} · si nunca lo pediste, lo dice y se pide ahí`, /Nunca le has pedido video/.test(await limpio(p.locator('[data-se-vid]'))));
  await p.locator('[data-se-vid] button').click(); await p.locator('[data-vt-menu-pedir]').click(); await p.waitForTimeout(900);
  ok(`${tag} · al pedirlo queda «por llegar» sin recargar`, /por llegar Se lo pediste/.test(await limpio(p.locator('[data-se-vid]'))), await limpio(p.locator('[data-se-vid]')));
  if (await p.locator('#modal-box').isVisible().catch(() => false)) await p.evaluate(() => closeModal());
  await p.locator('[data-se-ej="e6"]').click();
  await p.locator('[data-se-mas-his]').click();
  t = await limpio(p.locator('[data-se-3]'));
  ok(`${tag} · novedades: salud con qué hacer, sin responder, viaje y el historial mezclado`, /Pregúntale cómo sigue antes de subir carga en los ejercicios de pierna/.test(t) && /Sin responder/.test(t) && /Viaje/.test(t) && /Hablaron/.test(t) && /Te escribió/.test(t) && /Le dijiste/.test(t), t.slice(0, 900));
  const chicas = await p.evaluate(() => [...document.querySelectorAll('[data-se] *')].filter(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13.9).map(e => e.className + ':' + e.textContent.slice(0, 20) + ':' + getComputedStyle(e).fontSize).slice(0, 8));
  ok(`${tag} · ninguna letra de menos de 14 px`, !chicas.filter(x => tag !== 'telefono' || !/^se-(n|rt|x|a):/.test(x)).length, JSON.stringify(chicas));
  ok(`${tag} · sin scroll de lado`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ok(`${tag} · lo de antes no estorba, sigue en «Ver también»`, await p.evaluate(() => ['[data-st-entcal]', '#sa-pedi', '#sa-fuerza', '.sr-top', '[data-st-rutinas]'].every(q => { const e = document.querySelector(q); return !e || !e.offsetParent; })));
  await p.locator('[data-se-dia]').first().click(); await p.mouse.move(5, 5);
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(3200);
  await p.screenshot({ path: path.join(CAPTURAS, `seg-entreno-${tag}.png`), fullPage: true });
  await p.locator('[data-se-filtro="estancado"], [data-se-filtro="salta"]').first().click(); await p.waitForTimeout(150);
  ok(`${tag} · el filtro deja solo esos`, await p.locator('[data-se-ej]').count() >= 1 && await p.locator('[data-se-ej]').count() < 7);
  await p.locator('[data-se-ciclo="anterior"]').click(); await p.waitForTimeout(700);
  ok(`${tag} · ciclo anterior`, /Ciclo 18/.test(await limpio(p.locator('[data-se-1]'))));
  await p.locator('[data-se-mas="mover"]').click(); await p.locator('[data-st-entcal] #ent-cal').waitFor({ timeout: 8000 });
  ok(`${tag} · «Mover días» abre el calendario de siempre`, await p.locator('[data-st-entcal]').isVisible());
  await p.locator('[data-se-mas="mover"]').click();
  await p.locator('[data-st-tab-btn="comida"]').click(); await p.waitForTimeout(400);
  ok(`${tag} · en Alimentación no sale el tablero`, !(await p.locator('[data-se]').isVisible()) && await p.locator('[data-s3="comida"]').isVisible());
  await p.locator('[data-st-tab-btn="entreno"]').click();
  await p.evaluate(() => segIr('c1')); await p.waitForTimeout(2500);
  t = await limpio(p.locator('[data-se]'));
  ok(`${tag} · cliente sin ciclo: lo dice y no falla`, /no tiene un ciclo activo/i.test(t) && /Todavía no tiene ejercicios/.test(t) && /Todavía no has anotado/.test(t), t.slice(0, 400));
  // El calendario no depende del ciclo: sin ciclo, con el que viene y con todo lo suyo.
  ok(`${tag} · sin ciclo también hay calendario, con hoy marcado`, await p.locator('[data-se-cal] [data-se-dia]').count() >= 14 && await p.locator('[data-se-cal] .se-hoy').count() === 1);
  await p.evaluate(({ HOY }) => {
    const T = TABLAS_FALSAS, mas = (n) => evtSumarDias(HOY, n), base = { user_id: 'coach-1', cliente_id: 'c1' };
    T.fases.push({ id: 'fx', ...base, nombre: 'Ciclo 1', fecha_inicio: mas(1), semanas: 4, orden: 1, estado: 'activa', visible_cliente: true });
    const DD = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
    T.rutinas.push({ id: 'rx', ...base, fase_id: 'fx', nombre: 'Full Body', dia_orden: 1, dias_semana: [evtCodigoDe(mas(1))], archivada: false }, { id: 'rb', ...base, fase_id: 'fx', nombre: 'Recovery', dia_orden: 2, dias_semana: [evtCodigoDe(mas(2))], complementaria: true, archivada: false });
    T.eventos.push({ id: 'ev1', ...base, tipo: 'actividad', titulo: 'Caminadora', duracion_min: 20, fecha: mas(3), visible_cliente: true }, { id: 'ev2', ...base, tipo: 'fotos', titulo: 'Fotos de progreso', fecha: mas(4), visible_cliente: true });
    T.mediciones_corporales.push({ id: 'mx', ...base, fecha: HOY, peso: 68.4, grasa_pct: 24 });
    const c = T.clientes.find(x => x.id === 'c1'); c.dia_pago = Number(mas(2).slice(8)); c.estado = 'activo';
    olvidarLecturas(); _clientesCache = null; segIr('c0');
  }, { HOY });
  await p.waitForTimeout(900); await p.evaluate(() => segIr('c1')); await p.locator('[data-se="c1"] [data-se-cal]').waitFor({ timeout: 9000 }); await p.waitForTimeout(1500);
  { const x = await p.evaluate(({ HOY }) => Object.fromEntries([0, 1, 2, 3, 4].map(n => { const e = document.querySelector(`[data-se-dia="${evtSumarDias(HOY, n)}"]`); return [n, e ? `${e.innerText.replace(/\s+/g, ' ')} | ${e.title}` : '']; })), { HOY }), t1 = await limpio(p.locator('[data-se-1]'));
    ok(`${tag} · el ciclo que viene: dice que empieza mañana y ya se ve en el calendario`, /Ciclo 1 empieza mañana/.test(t1) && /Full Body/.test(x[1]), t1.slice(0, 200) + JSON.stringify(x));
    ok(`${tag} · su fecha de pago, en el calendario y en la lectura`, /\$ Pago/.test(x[2]) && /corte de su mensualidad: por pagar/.test(x[2]) && /Pago su corte es el/.test(t1), JSON.stringify(x));
    ok(`${tag} · complementarias, cardio y fotos por hacer`, /Recovery/.test(x[2]) && /Caminadora/.test(x[3]) && /Fotos/.test(x[4]) && /por registrar/.test(x[4]), JSON.stringify(x));
    ok(`${tag} · y lo que ya registró`, /68,4 kg/.test(x[0]) && /24 % de grasa/.test(x[0]) && /Registró 68,4 kg/.test(t1), JSON.stringify(x)); }
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(CAPTURAS, `seg-entreno-mes-${tag}.png`) });
  ok(`${tag} · sin errores`, errores.length === 0, errores.join(' | '));
  await ctx.close();
}
console.log(mal ? `\n${mal} mal` : '\ntodo bien');
await b.close(); servidor.close(); process.exit(mal ? 1 : 0);
