// «Pedir de nuevo» (y las demás acciones de la ventana de videos) con internet
// lento, con una lectura que nunca contesta y con un error de la base: el botón
// avisa al instante, no se guarda dos veces, y la ventana nunca queda congelada.
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/pedir-de-nuevo.mjs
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
    comentarios_coach: [], videos_tecnica: [], toques_cliente: [], toques_semana: [], notas_cliente: [],
    seguimiento_mensajes: [msj('m1', 'c2', mas(HOY, -20)), msj('m2', 'c4', mas(HOY, -10)), msj('m3', 'c0', HOY), ...[0, 1, 2, 3].map(k => msj('ms' + k, 'c5', mas(HOY, -k)))],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro', mealtracker_app_url: 'https://mt.prueba', mealtracker_coach_password: 'x' }],
    seguimientos: [], seguimiento_pedidos: [], pagos: [], pendientes: [], mediciones_corporales: [],
    encuesta_app: [], metas_historial: [], ia_uso: [], push_pago_log: [], ausencias: [],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}
const LUNES = (() => { const [y, m, d] = HOY.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return iso(x); })();
// Los casos (fotos, peso y medidas: SOLO si su app ya le mostró el
// recordatorio y lleva 1 semana o más sin hacerlo):
//   Ana (c0): recordatorio de fotos hace 12 días, no las subió → toca pedir;
//     medición recordada el lunes y hecha → entregada por la app.
//   Carlos (c1): videos de Press banca y Remo pedidos hace 9 días → «Recordar»;
//     cada uno con su «Ya lo entregó»; con los dos entregados → «Todos enviados»;
//     recordatorio de fotos hace 3 días (aún dentro de la semana) → nada;
//     medidas recordadas hace 8 días sin hacer → toca pedir.
//   Lucía (c2): ciclo nuevo sin video → toca; peso de los lunes sin registrar
//     3 semanas → toca; fotos recordadas hace 10 días que ya le pediste hace 3 → pedido;
//     medidas recordadas hace 9 días que marcaste tú esta semana → entregado.
//   Sofía (c5): sin recordatorios y con video reciente → «Nada pendiente».
//   Marta (c4): peso de los lunes registrado → entregado; fotos del lunes subidas → entregado.
function tablas() {
  const T = tablasBase();
  const ev = (id, c, tipo, extra) => ({ id, cliente_id: c, fase_id: null, tipo, titulo: tipo, visible_cliente: true, ...extra });
  T.fotos_progreso = [
    { id: 'f0', cliente_id: 'c0', fecha: mas(HOY, -40), pose: 'frente' },
    { id: 'f4', cliente_id: 'c4', fecha: LUNES, pose: 'frente' },
  ];
  T.mediciones_corporales = [
    { id: 'm0', cliente_id: 'c0', fecha: LUNES, peso: 60 },
    { id: 'm2', cliente_id: 'c2', fecha: mas(HOY, -50), peso: 70 },
    { id: 'm5b', cliente_id: 'c5', fecha: HOY, peso: 68.4, grasa_pct: 24.1, origen: 'cliente' },
  ];
  T.notas_entreno = [...(T.notas_entreno || []), { id: 'n2', cliente_id: 'c2', fecha: HOY, created_at: HOY + 'T09:00:00Z', texto: 'Hoy no pude dormir bien, ¿bajo la carga?', leida_en: null }];
  T.fases = [
    { id: 'fa2', cliente_id: 'c2', nombre: 'Ciclo 2', fecha_inicio: mas(LUNES, -14), semanas: 5, estado: 'activa', visible_cliente: true, orden: 2 },
    { id: 'fa4', cliente_id: 'c4', nombre: 'Ciclo 4', fecha_inicio: mas(LUNES, -56), semanas: 12, estado: 'activa', visible_cliente: true, orden: 1 },
    // Ana y Sofía, en la última semana de su ciclo (Ana ya vio el aviso; Sofía no).
    // Marta: su ciclo anterior traía medirse los lunes y no lo hizo nunca.
    { id: 'fa4v', cliente_id: 'c4', nombre: 'Ciclo 3', fecha_inicio: mas(LUNES, -100), semanas: 6, estado: 'finalizada', visible_cliente: false, orden: 0 },
    { id: 'fa0', cliente_id: 'c0', nombre: 'Ciclo 6', fecha_inicio: mas(LUNES, -28), semanas: 5, estado: 'activa', visible_cliente: true, orden: 1 },
    { id: 'fa5', cliente_id: 'c5', nombre: 'Ciclo 3', fecha_inicio: mas(LUNES, -28), semanas: 5, estado: 'activa', visible_cliente: true, orden: 1 },
  ];
  T.eventos = [
    ev('e0f', 'c0', 'fotos', { fecha: mas(HOY, -12) }),
    ev('e0m', 'c0', 'medidas', { fecha: LUNES }),
    ev('e4m', 'c4', 'medidas', { fase_id: 'fa4v', dias_semana: ['L'], visible_cliente: null }),
    ev('e1f', 'c1', 'fotos', { fecha: mas(HOY, -3) }),
    ev('e1m', 'c1', 'medidas', { fecha: mas(HOY, -8) }),
    ev('e2p', 'c2', 'peso', { fase_id: 'fa2', dias_semana: ['L'] }),
    ev('e2f', 'c2', 'fotos', { fecha: mas(HOY, -10) }),
    ev('e2m', 'c2', 'medidas', { fecha: mas(HOY, -9) }),
    ev('e4p', 'c4', 'peso', { fase_id: 'fa4', dias_semana: ['L'] }),
    ev('e4f', 'c4', 'fotos', { fecha: LUNES }),
  ];
  T.evento_registros = [mas(LUNES, -14), mas(LUNES, -7), LUNES].map((f, i) => ({ id: 'g' + i, cliente_id: 'c4', evento_id: 'e4p', fecha: f, estado: 'hecho' }));
  // Press banca con su video de YouTube (para la vista previa que se abre en grande).
  T.ejercicios = [...(T.ejercicios || []).filter(e => e.id !== 'x1'), { id: 'x1', user_id: 'coach-1', nombre: 'Press banca', tipo: 'fuerza', segmento: 'tren_superior', video_fuente: 'youtube', video_ref: 'dQw4w9WgXcQ', archivado: false, musculos_primarios: [], musculos_secundarios: [] }];
  T.videos_tecnica = [
    { id: 'v1', cliente_id: 'c1', ejercicio_id: 'x1', ejercicio_nombre: 'Press banca', estado: 'pedido', pedido_en: mas(HOY, -9), revisado_en: null, created_at: mas(HOY, -9) + 'T10:00:00Z' },
    { id: 'v1b', cliente_id: 'c1', ejercicio_id: 'x3', ejercicio_nombre: 'Remo con barra', estado: 'pedido', pedido_en: mas(HOY, -9), revisado_en: null, created_at: mas(HOY, -9) + 'T10:05:00Z' },
    { id: 'v0', cliente_id: 'c0', ejercicio_id: 'x2', ejercicio_nombre: 'Sentadilla', estado: 'bien', pedido_en: mas(HOY, -10), revisado_en: mas(HOY, -8) + 'T10:00:00Z', created_at: mas(HOY, -10) + 'T10:00:00Z' },
    { id: 'v4', cliente_id: 'c4', ejercicio_id: 'x2', ejercicio_nombre: 'Sentadilla', estado: 'bien', pedido_en: mas(HOY, -20), revisado_en: mas(HOY, -19) + 'T10:00:00Z', created_at: mas(HOY, -20) + 'T10:00:00Z' },
    { id: 'v5', cliente_id: 'c5', ejercicio_id: 'x2', ejercicio_nombre: 'Sentadilla', estado: 'bien', pedido_en: mas(HOY, -20), revisado_en: mas(HOY, -19) + 'T10:00:00Z', created_at: mas(HOY, -20) + 'T10:00:00Z' },
  ];
  // Marta: su ciclo trae Sentadilla (x2); le pediste Hip thrust (x9), que ya
  // no está en su ciclo → en pausa (no cuenta como pendiente).
  T.rutinas = [...(T.rutinas || []), { id: 'r4', nombre: 'Pierna', fase_id: 'fa4', archivada: false }];
  T.rutina_ejercicios = [{ id: 're4', rutina_id: 'r4', ejercicio_id: 'x2', orden: 1 }, { id: 're5', rutina_id: 'r4', ejercicio_id: 'x1', orden: 2, ejercicios: { id: 'x1', nombre: 'Press banca', tipo: 'fuerza' } }];
  T.videos_tecnica.push({ id: 'v4p', cliente_id: 'c4', ejercicio_id: 'x9', ejercicio_nombre: 'Hip thrust', estado: 'pedido', pedido_en: mas(HOY, -10), revisado_en: null, created_at: mas(HOY, -10) + 'T10:00:00Z' });
  T.pedidos_cliente = [
    { id: 'p0', user_id: 'coach-1', cliente_id: 'c4', tipo: 'medidas', pedido_en: mas(HOY, -9) + 'T10:00:00Z', entregado_en: null },
    { id: 'p1', user_id: 'coach-1', cliente_id: 'c2', tipo: 'fotos', pedido_en: mas(HOY, -3) + 'T10:00:00Z', entregado_en: null },
    { id: 'p2', user_id: 'coach-1', cliente_id: 'c2', tipo: 'medidas', pedido_en: LUNES + 'T09:00:00Z', entregado_en: LUNES + 'T18:00:00Z', entregado_por: 'coach' },
  ];
  return T;
}
function app(accion) {
  if (accion === 'uso') return { ok: true, uso: [{ clave: '11111111-1111-1111-1111-111111111111', user_id: '11111111-1111-1111-1111-111111111111', name: 'Ana Pérez', fecha: LUNES, secciones: { dash: 1, aviso_ciclo: 'fa0' } }] };
  const dias = (n, salto = 0) => Object.fromEntries(Array.from({ length: n }, (_, k) => [mas(HOY, -k - salto), 0.9]));
  const rd = (n) => Object.fromEntries(Array.from({ length: n }, (_, k) => [mas(HOY, -k), { kcal: 1900, protein: 130 }]));
  if (accion === 'list') return { clients: [
    { user_id: '11111111-1111-1111-1111-111111111111', name: 'Ana Pérez', last_active: HOY, day_scores: dias(26), recent_days: rd(7), recetas_registradas: [], menus_creados: 0, favoritos: 0 },
    { user_id: '22222222-2222-2222-2222-222222222222', name: 'Lucía Gómez', last_active: HOY, day_scores: dias(20), recent_days: rd(7), recetas_registradas: [], menus_creados: 0, favoritos: 0 },
    { user_id: '44444444-4444-4444-4444-444444444444', name: 'Marta Díaz', last_active: HOY, day_scores: dias(26), recent_days: rd(7), recetas_registradas: [], menus_creados: 0, favoritos: 0 },
    { user_id: '33333333-3333-3333-3333-333333333333', name: 'Carlos Ruiz', last_active: mas(HOY, -6), day_scores: {}, recent_days: {}, recetas_registradas: [], menus_creados: 0, favoritos: 0 },
  ] };
  return { ok: true, uso: [] };
}
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const enviados = [];
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };

async function abrir(ancho, alto, prueba = true) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await ctx.addInitScript(() => { try { localStorage.setItem('crm:toques-completas', '1'); } catch (e) { /* nada */ } });
  await ctx.addInitScript(([t, on]) => { window.ABIERTOS = []; window.open = (u) => { window.ABIERTOS.push(String(u)); return null; }; window.TABLAS_FALSAS = t; if (on) localStorage.setItem('crm:prueba', '1'); }, [tablas(), prueba]);
  await p.route('**/*', (ruta) => {
    const u = ruta.request().url();
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso.replace('Promise.resolve().then(ejecutar)', '(window.__red ? window.__red(nombre, accion) : Promise.resolve()).then((r) => r || ejecutar())') });
    if (u.startsWith('https://mt.prueba/api/coach-auth')) return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ token: 't', expiresAt: Date.now() + 3600e3 }) });
    if (u.startsWith('https://mt.prueba/api/coach-data')) {
      const acc = new URL(u).searchParams.get('action');
      if (acc === 'reminders') {
        if (ruta.request().method() === 'PATCH') { enviados.push(JSON.parse(ruta.request().postData() || '{}')); return ruta.fulfill({ contentType: 'application/json', body: '{"ok":true}' }); }
        return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify({ reminders: [] }) });
      }
      return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify(app(acc)) });
    }
    if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
    return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
  });
  await p.goto(BASE + '/');
  await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(800);
  return { ctx, p, errores };
}




const abrirPedir = async () => {
  const x = await abrir(1600, 900, false), p = x.p;
  await p.evaluate(() => navigate('toques')); await p.locator('[data-tq-tabla]').waitFor({ timeout: 15000 }); await p.waitForTimeout(600);
  await p.evaluate(() => ppMejorar('c4', 'v4p')); await p.locator('[data-ppm-modal]').waitFor(); await p.fill('#ppm-nota', 'Movimientos fluidos');
  return x;
};
const pedidos = (p) => p.evaluate(() => TABLAS_FALSAS.videos_tecnica.filter(v => v.pedido_de === 'v4p').length);
const btn = (p) => p.locator('[data-ppm-confirmar]');
const casos = [
  async () => {
    const { p, errores } = await abrirPedir();
    if (process.env.FOTO) await p.locator('#modal-box').screenshot({ path: path.join(CAPTURAS, 'pedir-1.png') });
    await p.evaluate(() => { window.__red = () => new Promise(r => setTimeout(r, 300)); });
    await btn(p).click(); await btn(p).click({ force: true, timeout: 300 }).catch(() => {});
    ok('internet lento: el botón dice «Guardando…» apenas lo tocas', (await btn(p).innerText()) === 'Guardando…' && await btn(p).isDisabled());
    if (process.env.FOTO) await p.locator('#modal-box').screenshot({ path: path.join(CAPTURAS, 'pedir-2.png') });
    await p.waitForTimeout(1500);
    ok('…en segundo y medio ya no está la ventana de pedir', await p.locator('[data-ppm-modal]').count() === 0);
    await p.locator('[data-pp-videos="c4"]').waitFor({ timeout: 6000 }); await p.waitForTimeout(2500);
    ok('…sale la lista de sus videos con «Pedido de nuevo», y se guardó una sola vez', /Pedido de nuevo/.test(await p.locator('[data-ppv-fila="x9"]').innerText()) && await pedidos(p) === 1, String(await pedidos(p)));
    ok('…sin errores', !errores.length, errores.join(' | '));
  },
  async () => {
    const { p } = await abrirPedir();
    await p.evaluate(() => { window.__red = (t, a) => (t === 'rutinas' && a === 'select' ? new Promise(() => {}) : Promise.resolve()); });
    await btn(p).click(); await p.waitForTimeout(500);
    ok('las rutinas no contestan (lo que pasó): la ventana de pedir se va igual', await p.locator('[data-ppm-modal]').count() === 0 && await pedidos(p) === 1);
    await p.locator('[data-pp-videos="c4"]').waitFor({ timeout: 10000 });
    ok('…y la lista de videos sale sin esperar a las rutinas', /Pedido de nuevo/.test(await p.locator('[data-ppv-fila="x9"]').innerText()));
    await p.evaluate(() => { ppVideos('c4'); closeModal(); }); await p.waitForTimeout(9000);
    ok('…si la cierras mientras carga, no se vuelve a abrir sola', await p.evaluate(() => document.getElementById('modal').classList.contains('hidden')));
  },
  async () => {
    const { p } = await abrirPedir();
    await p.evaluate(() => { window.__red = (t, a) => (t === 'videos_tecnica' && a === 'insert' ? new Promise(() => {}) : Promise.resolve()); });
    await btn(p).click(); await p.locator('[data-ppm-aviso]:not([hidden])').waitFor({ timeout: 20000 });
    if (process.env.FOTO) await p.locator('#modal-box').screenshot({ path: path.join(CAPTURAS, 'pedir-3.png') });
    ok('guardar no contesta: a los 15 s lo dice, conserva lo escrito y el botón vuelve', /no contestó/.test(await p.locator('[data-ppm-aviso]').innerText()) && (await p.inputValue('#ppm-nota')) === 'Movimientos fluidos' && await btn(p).isEnabled());
    await p.evaluate(() => { window.__red = null; TABLAS_FALSAS.videos_tecnica.push({ id: 'yaesta', cliente_id: 'c4', ejercicio_id: 'x9', ejercicio_nombre: 'Hip thrust', estado: 'pedido', pedido_en: '2026-12-31', pedido_de: 'v4p', created_at: new Date().toISOString() }); });
    await btn(p).click(); await p.locator('[data-pp-videos="c4"]').waitFor({ timeout: 6000 });
    ok('…al repetir, si el primero sí había quedado, no lo pide dos veces', await pedidos(p) === 1, String(await pedidos(p)));
  },
  async () => {
    const { p } = await abrirPedir();
    await p.evaluate(() => { window.__red = (t, a) => Promise.resolve(t === 'videos_tecnica' && a === 'insert' ? { data: null, error: { message: 'no se pudo' } } : null); });
    await btn(p).click(); await p.locator('[data-ppm-aviso]:not([hidden])').waitFor({ timeout: 5000 });
    ok('la base lo rechaza: lo dice en la ventana y se puede repetir', /No se guardó/.test(await p.locator('[data-ppm-aviso]').innerText()) && await btn(p).isEnabled() && await pedidos(p) === 0);
    await p.evaluate(() => { window.__red = null; }); await p.locator('button:has-text("Volver")').click(); await p.locator('[data-pp-videos="c4"]').waitFor({ timeout: 6000 });
    await p.locator('.ppv-chk').first().check(); await p.evaluate(() => ppRefrescarVideos('c4')); await p.waitForTimeout(1500);
    ok('«Volver» abre sus videos, y lo que marcaste sigue marcado cuando se pone al día', await p.locator('.ppv-chk').first().isChecked());
    await p.evaluate(() => { window.__red = () => new Promise(r => setTimeout(r, 400)); }); const n = await p.evaluate(() => TABLAS_FALSAS.videos_tecnica.length);
    await p.locator('[data-ppv-pedir]').click(); const t = await p.locator('[data-ppv-pedir]').innerText(); await p.locator('[data-ppv-pedir]').click({ force: true, timeout: 300 }).catch(() => {}); await p.waitForTimeout(3000);
    ok('«Pedir los marcados» también dice «Guardando…» y no pide dos veces', t === 'Guardando…' && await p.evaluate(() => TABLAS_FALSAS.videos_tecnica.length) === n + 1, t);
  },
];
console.log('\npedir de nuevo');
await Promise.all(casos.map(f => f().catch(e => ok('caso completo', false, e.message.slice(0, 200)))));
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
await b.close(); servidor.close(); process.exit(mal ? 1 : 0);
