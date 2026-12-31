// Toques → «Cápsulas»: sugerida → enviada (con pregunta) → leída (sola, del centro) → respondió.
// medidas cada 30 días, el peso de su recordatorio de la semana, un video si
// empezó ciclo nuevo o lleva 6 semanas sin mandar) y en qué va cada cosa:
// Toca pedir → Pedido → Entregado. «Ya lo pedí» y «Ya lo entregó» se guardan
// en pedidos_cliente; lo que llega por la app se marca solo.
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/pendientes-pedir.mjs
//
//   TAILWIND_CSS=/ruta/tailwind.css node pruebas/toques.mjs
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

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const HOY = iso(new Date());
const mas = (f, n) => { const [y, m, d] = f.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() + n); return iso(x); };
const LETRA = (f) => ['L', 'M', 'X', 'J', 'V', 'S', 'D'][(new Date(f + 'T12:00:00').getDay() + 6) % 7];


// (Base: la de toques.mjs.) Cinco clientes, cada uno con un caso:
//   Ana (c0): dejó una nota al terminar; hoy le mandaste el seguimiento y le
//     respondiste → verde, y es UN toque (un día), no dos.
//   Carlos (c1): te escribió ayer en la app y no le respondiste → rojo, le debes respuesta.
//   Lucía (c2): su último toque fue hace 20 días → rojo, frío.
//   Sofía (c5): todo al día → «Nada pendiente».
//   Marta (c4): seguimiento hace 10 días → amarillo, enfriándose.
//   Sofía (c5): seguimiento 4 días seguidos → amarillo, mucho.
function tablasBase() {
  const cli = (id, nombre, tel, extra = {}) => ({ id, user_id: 'coach-1', nombre, estado: 'activo', fecha_inicio: mas(HOY, -100), telefono: tel, created_at: '2026-01-01T00:00:00Z', ...extra });
  const clientes = [
    cli('c0', 'Ana Pérez', '+57 300 000 0001', { mealtracker_id: '11111111-1111-1111-1111-111111111111' }),
    cli('c1', 'Carlos Ruiz', '+57 300 000 0002'),
    cli('c2', 'Lucía Gómez', '+57 300 000 0003'),
    cli('c4', 'Marta Díaz', '+57 300 000 0004'),
    cli('c5', 'Sofía Mora', '+57 300 000 0005'),
    cli('c3', 'Pedro Viejo', '+57 300 000 0006', { estado: 'inactivo' }),
  ];
  const msj = (id, c, f) => ({ id, user_id: 'coach-1', cliente_id: c, fecha: f, created_at: f + 'T00:01:00Z', origen: 'seguimiento', titulo: 'Seguimiento', texto: 'Hola' });
  return {
    clientes,
    sesiones: [
      { id: 's0', cliente_id: 'c0', rutina_id: 'r1', fecha: HOY, estado: 'completada', origen: 'cliente', notas_cliente: 'Hoy me sentí con mucha energía' },
      { id: 's1', cliente_id: 'c4', rutina_id: 'r1', fecha: HOY, estado: 'completada', origen: 'cliente' },
    ],
    rutinas: [{ id: 'r1', nombre: 'Tren superior' }], fases: [],
    notas_entreno: [{ id: 'n1', cliente_id: 'c1', fecha: mas(HOY, -1), created_at: mas(HOY, -1) + 'T10:00:00Z', texto: 'Me duele la rodilla', leida_en: null }],
    respuestas_coach: [{ id: 'r0', cliente_id: 'c0', created_at: HOY + 'T12:00:00Z', texto: 'Bien' }],
    comentarios_coach: [], videos_tecnica: [], toques_cliente: [], toques_semana: [], notas_cliente: [], toques_marcas: [],
    seguimiento_mensajes: [msj('m1', 'c2', mas(HOY, -20)), msj('m2', 'c4', mas(HOY, -10)), msj('m3', 'c0', HOY), ...[0, 1, 2, 3].map(k => msj('ms' + k, 'c5', mas(HOY, -k)))],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro', mealtracker_app_url: 'https://mt.prueba', mealtracker_coach_password: 'x' }],
    seguimientos: [], seguimiento_pedidos: [], pagos: [], pendientes: [], mediciones_corporales: [],
    encuesta_app: [], metas_historial: [], ia_uso: [], push_pago_log: [], ausencias: [],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}
// Ana (c0): leyó «Las cinco capacidades» → sugerida la primera de Nutrición («Cuánto de cada macro»; antes «Cómo crece el músculo»).
// Carlos (c1): le enviaste «Cuándo subir el peso» hace 4 días y no la abre → Recordar.
// Lucía (c2): le enviaste «Dormir mejor» hace 2 días y la leyó ayer → esperando respuesta.
function tablas() {
  const T = tablasBase();
  T.capsulas_pedidas = [
    // Sofía (c5): al terminar «Cuándo subir el peso» tocó «Lo voy a hacer» ayer y hoy dejó una duda.
    { id: 'k5', user_id: 'coach-1', cliente_id: 'c5', capsula_id: 'ent-04-subir-peso', capsula_titulo: 'Cuándo subir el peso', enviada_en: mas(HOY, -3) + 'T10:00:00Z', recordada_en: null, respondio_en: null,
      compromiso: 'En Press banca: probar 62,5 kg el próximo entreno', compromiso_en: mas(HOY, -1) + 'T10:00:00Z', duda: '¿Y si no llego a 8 repeticiones?', duda_en: HOY + 'T09:00:00Z' },
    { id: 'k1', user_id: 'coach-1', cliente_id: 'c1', capsula_id: 'ent-04-subir-peso', capsula_titulo: 'Cuándo subir el peso', pregunta: '¿en qué ejercicio?', enviada_en: mas(HOY, -4) + 'T10:00:00Z', recordada_en: null, respondio_en: null, respuesta: null },
    { id: 'k2', user_id: 'coach-1', cliente_id: 'c2', capsula_id: 'bie-10-dormir-mejor', capsula_titulo: 'Dormir mejor con lo que tienes', pregunta: '¿qué hábito?', enviada_en: mas(HOY, -2) + 'T10:00:00Z', recordada_en: null, respondio_en: null, respuesta: null },
  ];
  return T;
}
const LECTURAS = [
  { client_name: 'Ana Pérez', source: 'capsula', section_key: 'cap:ent-01-capacidades', last_at: `${mas(HOY, -3)}T10:00:00Z` },
  { client_name: 'lucia gomez', source: 'capsula', section_key: 'cap:bie-10-dormir-mejor', last_at: `${mas(HOY, -1)}T10:00:00Z` },
  // Carlos abrió la que le enviaste y llegó a la mitad (el centro guarda los hitos).
  { client_name: 'Carlos Ruiz', source: 'avance', section_key: 'cap:ent-04-subir-peso#0', last_at: `${mas(HOY, -2)}T10:00:00Z` },
  { client_name: 'Carlos Ruiz', source: 'avance', section_key: 'cap:ent-04-subir-peso#25', last_at: `${mas(HOY, -2)}T10:01:00Z` },
  { client_name: 'Carlos Ruiz', source: 'avance', section_key: 'cap:ent-04-subir-peso#50', last_at: `${mas(HOY, -2)}T10:02:00Z` },
  // Lucía falló la pregunta de la mitad de «Dormir mejor».
  { client_name: 'lucia gomez', source: 'quiz', section_key: 'cap:bie-10-dormir-mejor#q2', section_label: 'falló · Cancela el entreno por una mala noche', last_at: `${mas(HOY, -1)}T10:05:00Z` },
];
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const PUSH = [];
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };
async function abrir(ancho, alto) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await ctx.addInitScript((t) => { try { localStorage.setItem('crm:toques-completas', '1'); } catch (e) { /* nada */ } window.ABIERTOS = []; window.open = (u) => { window.ABIERTOS.push(String(u)); return null; }; window.TABLAS_FALSAS = t; }, tablas());
  await p.route('**/*', (ruta) => {
    const u = ruta.request().url();
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
    if (u.includes('/rest/v1/reading_state')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify(LECTURAS) });
    if (u.startsWith('https://mt.prueba/api/push-send')) { try { PUSH.push(JSON.parse(ruta.request().postData() || '{}')); } catch (e) { /* nada */ } return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, sent: 1 }) }); }
    if (u.startsWith('https://mt.prueba/api/coach-auth')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ token: 't', expiresAt: Date.now() + 3600e3 }) });
    if (u.startsWith('https://mt.prueba/api/coach-data')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, uso: [], clients: [], reminders: [] }) });
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(800);
  return { ctx, p, errores };
}
const foco = async (p, nombre) => { if (!process.env.FOTO) return; await p.addStyleTag({ content: '[data-tq-tabla] tr > :nth-child(3), [data-tq-tabla] tr > :nth-child(4), [data-tq-tabla] tr > :nth-child(6), [data-tq-tabla] tr > :nth-child(7), [data-tq-tabla] tr > :nth-child(8), [data-tq-tabla] tr > :nth-child(n+10) { display:none }' }); await p.waitForTimeout(300); await p.locator('[data-tq-tabla] table').screenshot({ path: path.join(CAPTURAS, nombre) }); await p.evaluate(() => { const st = [...document.querySelectorAll('style')].pop(); if (st && /display:none/.test(st.textContent)) st.remove(); }); };
const cel = async (p, id) => (await detalleDe(p, id)).locator('[data-tq="capsulas"]');
const est = async (p, id) => (await cel(p, id)).locator('[data-cp-estado]').getAttribute('data-cp-estado');
{
  console.log('\ncápsulas en toques');
  const { ctx, p, errores } = await abrir(1700, 1000);
  await p.evaluate(() => navigate('toques'));
  await p.locator('[data-tq-tabla]').waitFor({ timeout: 15000 });
  await p.waitForTimeout(800);
  ok('la tabla trae la columna «Aprendizaje» (cápsulas)', /Aprendizaje/.test(await p.locator('[data-tq-tabla] thead').innerText()));
  let t = (await (await cel(p, 'c0')).innerText()).replace(/\s+/g, ' ');
  ok(`Ana: sugerida la primera que no ha leído, Nutrición primero (${t})`, await est(p, 'c0') === 'sugerida' && /Cuánto de cada macro/.test(t) && /1 de 27 leídas/.test((await (await detalleDe(p, 'c0')).locator('[data-cp-total]').innerText())) && /Dejar en su app/.test(t), t);
  t = (await (await cel(p, 'c1')).innerText()).replace(/\s+/g, ' ');
  ok(`Carlos: enviada hace 4 días, la abrió y leyó la mitad → Recordar, pendiente en su app (${t})`, await est(p, 'c1') === 'recordar' && /Enviada hace 4 días · leyó 50 %/.test(t) && /Pendiente en su app/.test(t) && /Recordar/.test(t) && /Me respondió/.test(t), t);
  t = (await (await cel(p, 'c2')).innerText()).replace(/\s+/g, ' ');
  ok(`Lucía: la leyó ayer (detectado solo, aunque escribió su nombre en minúsculas y sin tilde) → esperando respuesta (${t})`, await est(p, 'c2') === 'leida' && /Leída completa · ayer/.test(t) && /Esperando su respuesta/.test(t) && /Para hablar: Cancela el entreno por una mala noche/.test(t), t);
  await foco(p, 'toques-capsulas.png');

  // Dejar en su app (Ana): sin WhatsApp; queda en su app y le llega el aviso.
  await (await cel(p, 'c0')).locator('[data-cp-enviar]').click();
  await p.locator('[data-cp-modal]').waitFor();
  const msj0 = await p.locator('#cp-msj').inputValue();
  ok('el mensaje arranca vacío: nada sale en tu nombre sin que lo escribas', msj0 === '', msj0);
  await p.locator('[data-cp-idea]').click(); const msj1 = await p.locator('#cp-msj').inputValue();
  ok('…y la idea, si la tocas, es corta y sin enlace', /cortita y te va a servir/.test(msj1) && !/https?:/.test(msj1), msj1);
  ok('la sugerida va arriba en la lista', /Cuánto de cada macro/.test(await p.locator('#cp-lista [data-cp-op].on').innerText()));
  ok('no le pide al cliente responder nada por escrito', await p.locator('[data-cp-con-preg], #cp-preg').count() === 0);
  if (process.env.FOTO) await p.locator('#modal-box, [id*=modal] > div').first().screenshot({ path: path.join(CAPTURAS, 'toques-capsulas-enviar.png') }).catch(() => {});
  await p.locator('[data-cp-confirmar]').click();
  await p.waitForTimeout(1500);
  const ab = await p.evaluate(() => window.ABIERTOS);
  ok('no abre WhatsApp', !ab.some(u => /wa\.me/.test(u)), JSON.stringify(ab));
  ok('le llega el aviso «Tu coach te dejó una lectura»', PUSH.some(x => x.title === 'Tu coach te dejó una lectura' && /Cuánto de cada macro/.test(x.body) && x.tipo === 'coach'), JSON.stringify(PUSH));
  const fila = await p.evaluate(() => window.TABLAS_FALSAS.capsulas_pedidas.find(x => x.cliente_id === 'c0'));
  ok('queda guardada (cápsula y mensaje, sin pregunta)', fila && fila.capsula_id === 'nut-07-cada-macro' && !fila.pregunta && /cortita/.test(fila.mensaje || '') && !fila.fuera_app, JSON.stringify(fila));
  t = (await (await cel(p, 'c0')).innerText()).replace(/\s+/g, ' ');
  ok(`Ana queda «Enviada hoy · sin abrir» y aun así puedes dejarle otra (${t})`, await est(p, 'c0') === 'enviada' && /Enviada hoy · sin abrir/.test(t) && /Dejar otra/.test(t), t);
  ok('la que le dejaste no se vuelve a sugerir', !/Sugerida: Cuánto de cada macro/.test(t), t);
  const tipos = (await (await detalleDe(p, 'c0')).locator('[data-tq-tipos]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(`suma un toque del tipo «Cápsula» (${tipos})`, /Cápsula/.test(tipos), tipos);
  const barraAp = (await (await detalleDe(p, 'c0')).locator('[data-tm-barra="aprende"]').innerText()).replace(/\s+/g, ' ');
  ok(`Aprendizaje de Ana queda marcado solo («Auto») (${barraAp})`, /Cápsula · Cuánto de cada macro/.test(barraAp) && /Auto/i.test(barraAp), barraAp);

  // Recordar (Carlos): aviso a su app, sin WhatsApp.
  const antes = PUSH.length;
  await (await cel(p, 'c1')).locator('[data-cp-recordar]').click();
  await p.waitForTimeout(1500);
  ok('Recordar: le llega el aviso a su app y no abre WhatsApp', PUSH.length === antes + 1 && /Cuándo subir el peso/.test(PUSH[PUSH.length - 1].body) && !(await p.evaluate(() => window.ABIERTOS)).some(u => /wa\.me/.test(u)), JSON.stringify(PUSH.slice(antes)));
  ok('…y queda «Recordada hoy · leyó 50 %»', await est(p, 'c1') === 'enviada' && /Recordada hoy · leyó 50 %/.test(await (await cel(p, 'c1')).innerText()));

  // Marcar el toque en una celda (Marta, Alimentación): «Recomendé una cápsula» por tu WhatsApp.
  await p.locator('tr[data-tq-cliente="c4"] [data-tm-barra="comida"] button').click();
  await p.locator('[data-tm-modal="comida"]').waitFor();
  await p.locator('[data-tm-op="Ajuste de comida"]').click();
  await p.locator('[data-tm-op="Recomendé una cápsula"]').click();
  await p.waitForTimeout(200);
  const capMarta = await p.locator('#tm-cap-sel').inputValue();
  await p.locator('#tm-cap-app').uncheck();
  if (process.env.FOTO) await p.locator('#modal-box, [id*=modal] > div').first().screenshot({ path: path.join(CAPTURAS, 'toques-marca-modal.png') }).catch(() => {});
  const antes2 = PUSH.length;
  await p.locator('[data-tm-guardar]').click();
  await p.waitForTimeout(1800);
  const mk = await p.evaluate(() => window.TABLAS_FALSAS.toques_marcas);
  ok('la marca queda guardada con el área, lo que le dijiste y la cápsula', mk.length === 1 && mk[0].area === 'comida' && mk[0].motivos.join('|') === 'Ajuste de comida|Recomendé una cápsula' && mk[0].capsula_id === capMarta, JSON.stringify(mk));
  const capM = await p.evaluate(() => window.TABLAS_FALSAS.capsulas_pedidas.find(x => x.cliente_id === 'c4'));
  ok('la cápsula queda registrada fuera de su app y sin aviso', capM && capM.capsula_id === capMarta && capM.fuera_app === true && PUSH.length === antes2, JSON.stringify(capM));
  const barra = (await (await detalleDe(p, 'c4')).locator('[data-tm-barra="comida"]').innerText()).replace(/\s+/g, ' ');
  ok(`la celda de Alimentación de Marta dice lo que marcaste («Tú») (${barra})`, /Ajuste de comida/.test(barra) && /Tú/i.test(barra), barra);
  const hoyM = (await (await detalleDe(p, 'c4')).locator('[data-tm-hoy="c4"]').innerText()).replace(/\s+/g, ' ');
  ok(`el resumen de hoy de Marta: Alimentación ✓ tú (${hoyM})`, /Alimentación ✓ tú/i.test(hoyM), hoyM);
  const tM = (await (await cel(p, 'c4')).innerText()).replace(/\s+/g, ' ');
  ok('la cápsula que le recomendaste ya no se le sugiere', !new RegExp(`Sugerida: ${(await p.evaluate((id) => capTitulo(id), capMarta)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(tM), tM);
  if (process.env.FOTO) { await p.addStyleTag({ content: '[data-tq-tabla] tr > :nth-child(2), [data-tq-tabla] tr > :nth-child(3), [data-tq-tabla] tr > :nth-child(9) { display:none } header, .app-top, #topbar { visibility:hidden }' }); await p.setViewportSize({ width: 2000, height: 1100 }); await p.waitForTimeout(600); await p.locator('[data-tq-tabla] table').screenshot({ path: path.join(CAPTURAS, 'toques-marcas.png') }); await p.evaluate(() => { const st = [...document.querySelectorAll('style')].pop(); if (st && /display:none/.test(st.textContent)) st.remove(); }); await p.setViewportSize({ width: 1700, height: 1000 }); }

  // Quitar tu marca.
  await p.locator('tr[data-tq-cliente="c4"] [data-tm-barra="comida"] button').click();
  await p.locator('[data-tm-quitar]').first().click();
  await p.waitForTimeout(1500);
  ok('«quitar» borra tu marca', (await p.evaluate(() => window.TABLAS_FALSAS.toques_marcas.length)) === 0);

  // Me respondió (Lucía).
  await (await cel(p, 'c2')).locator('[data-cp-respondio]').click();
  await p.locator('[data-cp-resp-modal]').waitFor();
  await p.fill('#cp-respuesta', 'Voy a dejar el celular antes de las 10');
  await p.locator('[data-cp-guardar-resp]').click();
  await p.waitForTimeout(1500);
  t = (await (await cel(p, 'c2')).innerText()).replace(/\s+/g, ' ');
  ok(`Lucía: «Respondió hoy» con lo que dijo y «Dejar otra» (${t})`, await est(p, 'c2') === 'respondio' && /Respondió · hoy/.test(t) && /Voy a dejar el celular/.test(t) && /Dejar otra/.test(t), t);

  await foco(p, 'toques-capsulas-despues.png');
  // Historial.
  await p.evaluate(() => tqHistorial('c2'));
  await p.locator('[data-tq-historial]').waitFor({ timeout: 8000 });
  const h = await p.locator('[data-tq-historial]').innerText();
  ok('el historial dice que se la enviaste y lo que te respondió', /Le enviaste la cápsula «Dormir mejor con lo que tienes»/.test(h) && /Te respondió sobre «Dormir mejor con lo que tienes»: «Voy a dejar el celular/.test(h), h.slice(0, 300));
  await p.evaluate(() => closeModal());

  // Respuesta desde su app, de una que leyó por su cuenta (la fila la crea la app).
  await p.evaluate((d) => { window.TABLAS_FALSAS.capsulas_pedidas.push({ id: 'k9', user_id: 'coach-1', cliente_id: 'c1', capsula_id: 'nut-07-cada-macro', capsula_titulo: 'Cuánto de cada macro',
    pregunta: '¿qué?', enviada_en: d, recordada_en: null, respondio_en: d, respuesta: 'Huevos en el desayuno', respondio_app: true, por_su_cuenta: true }); }, new Date().toISOString());
  await p.evaluate(() => { _tq.datos = null; routes.toques(); }); await p.waitForTimeout(2000); // lo que llega de su app se ve al releer
  t = (await (await cel(p, 'c1')).innerText()).replace(/\s+/g, ' ');
  ok(`respuesta desde su app: «Respondió en su app» y «La leyó por su cuenta» (${t})`, /Respondió en su app · hoy/.test(t) && /La leyó por su cuenta/.test(t) && /Huevos en el desayuno/.test(t), t);
  await p.evaluate(() => tqHistorial('c1'));
  await p.locator('[data-tq-historial]').waitFor({ timeout: 8000 });
  const h2 = await p.locator('[data-tq-historial]').innerText();
  ok('historial: lo cuenta como mensaje suyo, no como cápsula enviada por ti', /Leyó «Cuánto de cada macro» por su cuenta y te respondió en su app: «Huevos/.test(h2) && !/Le enviaste la cápsula «Cuánto de cada macro»/.test(h2), h2.slice(0, 400));
  await p.evaluate(() => closeModal());
  // Lo que hizo al terminar la cápsula (Sofía): compromiso y duda.
  await p.evaluate(() => routes.toques()); await p.waitForTimeout(2000);
  let tS = (await (await cel(p, 'c5')).innerText()).replace(/\s+/g, ' ');
  ok(`Sofía: «Se comprometió» con su paso y «No le quedó claro» (${tS.slice(0, 200)})`, /Se comprometió \S.{0,14}«En Press banca: probar 62,5 kg/.test(tS) && /No le quedó claro \S.{0,14}«¿Y si no llego a 8 repeticiones\?»/.test(tS), tS);
  ok('la duda la pone en «Responder»', (await p.locator('tr[data-tq-cliente="c5"]').getAttribute('data-tq-grupo')) === 'responder');
  await (await cel(p, 'c5')).locator('[data-cp-resp-duda]').click();
  await p.locator('[data-cp-duda-modal]').waitFor();
  await p.fill('#cp-duda-resp', 'Si no llegas a 8, mantén 60 kg y vuelve a intentarlo.');
  const antes3 = PUSH.length;
  await p.locator('[data-cp-duda-ok]').click(); await p.waitForTimeout(1800);
  ok('responderle le llega a su app y queda «Resolví su duda»', PUSH.length === antes3 + 1 && /Tu coach respondió tu duda/.test(PUSH[PUSH.length - 1].title) && (await p.evaluate(() => window.TABLAS_FALSAS.toques_marcas.some(x => x.cliente_id === 'c5' && x.motivos.includes('Resolví su duda')))), JSON.stringify(PUSH.slice(antes3)));
  tS = (await (await cel(p, 'c5')).innerText()).replace(/\s+/g, ' ');
  ok(`…y la celda dice «Duda respondida» (${tS.slice(0, 160)})`, /Duda respondida/.test(tS) && !/No le quedó claro/.test(tS), tS);
  // Tablero de Aprendizaje: qué cápsulas cambian conductas.
  await p.evaluate(() => navigate('aprendizaje')); await p.waitForTimeout(2500);
  const ef = (await p.locator('[data-cp-efectividad]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(`Aprendizaje: «Qué cápsulas cambian conductas» con leídas, compromisos y dudas (${ef.slice(0, 200)})`, /Qué cápsulas cambian conductas/.test(ef) && /Cuándo subir el peso/.test(ef), ef);
  await p.evaluate(() => navigate('toques')); await p.waitForTimeout(1500);

  // Sugerencia según su semana (Sofía): proteína baja → «Cuánto de cada macro», con el porqué.
  const sug = await p.evaluate(() => {
    const lunes = tqLunes(fmt.hoy());
    _tp.S[`c5|${lunes}`] = { K: { dias: 6, base: 7, macros: { p: { reg: 0.62 }, kcal: { reg: 1 } } }, F: { plan: 3, hechas: 1, faltaron: [{ f: lunes }] }, sobre: [] };
    const a = capSugerencias('c5').slice(0, 3).map(x => [x.cap.id, x.porque]);
    // Ya se la recomendaste hace 25 días por lo mismo y sigue igual: vuelve, con el porqué.
    _capt.pedidos.push({ id: 'k7', cliente_id: 'c5', capsula_id: 'nut-07-cada-macro', capsula_titulo: 'Cuánto de cada macro', motivo: 'proteina', enviada_en: evtSumarDias(fmt.hoy(), -25) + 'T10:00:00Z' });
    const b = capSugerencias('c5').slice(0, 1).map(x => [x.cap.id, x.porque, !!x.volver]);
    // Hace 5 días: todavía no se repite.
    _capt.pedidos.find(x => x.id === 'k7').enviada_en = evtSumarDias(fmt.hoy(), -5) + 'T10:00:00Z';
    const c = capSugerencias('c5').map(x => x.cap.id);
    return { a, b, c };
  });
  ok(`según su semana: proteína 62 % → «Cuánto de cada macro» primero, con el porqué (${JSON.stringify(sug.a)})`, sug.a[0][0] === 'nut-07-cada-macro' && /Proteína 62 %/.test(sug.a[0][1]) && sug.a[1][0] === 'ent-21-poco-tiempo' && /Faltó a 1 entreno/.test(sug.a[1][1]));
  ok(`ya recomendada hace 25 días por lo mismo y sigue igual: «Volver a recomendar» (${JSON.stringify(sug.b)})`, sug.b[0][0] === 'nut-07-cada-macro' && sug.b[0][2] && /Volver a recomendar · sigue: proteína 62 %/.test(sug.b[0][1]));
  ok('recomendada hace 5 días: no se vuelve a sugerir', !sug.c.includes('nut-07-cada-macro'));

  ok('sin errores', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
await b.close();
servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
