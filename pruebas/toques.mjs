// Toques de la semana (toques.js): matriz por cliente, semáforo y acciones.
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


// Cinco clientes, cada uno con un caso:
//   Ana (c0): dejó una nota al terminar; hoy le mandaste el seguimiento y le
//     respondiste → verde, y es UN toque (un día), no dos.
//   Carlos (c1): te escribió ayer en la app y no le respondiste → rojo, le debes respuesta.
//   Lucía (c2): su último toque fue hace 20 días → rojo, frío.
//   Marta (c4): seguimiento hace 10 días → amarillo, enfriándose.
//   Sofía (c5): seguimiento 4 días seguidos → amarillo, mucho.
function tablas() {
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
function app(accion) {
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
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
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



for (const [tag, ancho] of [['ancho', 1440], ['telefono', 390]]) {
  console.log(`\n${tag}`);
  const { ctx, p, errores } = await abrir(ancho, 1000, false);
  ok(`${tag} · «Toques» en el menú`, await p.locator('.nav-item[data-view="toques"]').count() === 1);
  await p.evaluate(() => navigate('toques'));
  await p.locator('[data-tq-tabla]').waitFor({ timeout: 15000 });
  const est = await p.locator('tr[data-tq-cliente]').evaluateAll(els => els.map(e => `${e.dataset.tqCliente}:${e.dataset.tqGrupo}`));
  ok(`${tag} · por urgencia: responder, te toca (más días primero), al día (${est})`, JSON.stringify(est) === JSON.stringify(['c1:responder', 'c2:toca', 'c4:toca', 'c0:aldia', 'c5:aldia']), JSON.stringify(est));
  ok(`${tag} · la tabla completa: sus 9 columnas en 3 grupos y todo lo de cada cliente en su fila`, (await p.locator('[data-tq-tabla] thead tr:last-child th').count()) === 9 && (tag !== 'ancho' || (await p.locator('[data-tq-tabla] .tq-gr').innerText()).replace(/\s+/g, ' ').trim() === 'Contacto Su semana Lo que sigue') && await p.locator('tr[data-tq-det] [data-tq="seguimiento"]').count() === 5 && await p.locator('tr[data-tq-det] [data-tq="dicho"]').count() === 5);
  ok(`${tag} · sin el inactivo`, !/Pedro/.test(await p.locator('[data-tq-tabla]').innerText()));
  // Buscar por nombre: sin tildes ni mayúsculas, filtra al escribir y se borra con la ×.
  await p.locator('[data-tq-buscar]').fill('lucia');
  const vis = () => p.locator('tr[data-tq-cliente]').evaluateAll(els => els.filter(e => e.style.display !== 'none').map(e => e.dataset.tqCliente));
  if (process.env.FOTO && tag === 'ancho') await p.screenshot({ path: path.join(CAPTURAS, 'toques-buscar.png') });
  ok(`${tag} · buscar «lucia» deja solo a Lucía`, JSON.stringify(await vis()) === '["c2"]', JSON.stringify(await vis()));
  await p.locator('[data-tq-buscar]').fill('zzz');
  ok(`${tag} · sin coincidencias lo dice`, (await vis()).length === 0 && await p.locator('[data-tq-sin-coincidencia]').isVisible());
  await p.locator('[data-tq-buscar-borrar]').click();
  ok(`${tag} · la × borra la búsqueda y vuelven todos`, (await vis()).length > 3 && (await p.locator('[data-tq-buscar]').inputValue()) === '');
  // Todo lo de un cliente está en su fila.
  // En el teléfono cada cliente llega cerrado: el primer toque lo abre (y solo eso).
  const det = async (c) => { const tr = p.locator(`tr[data-tq-cliente="${c}"]`); if (tag === 'telefono' && await tr.count() && !(await tr.evaluate(e => e.classList.contains('ab')))) { await tr.locator('.tq-nom').first().click(); await p.waitForTimeout(150); if (await p.locator('.modal-content:visible').count()) ok(`${tag} · el primer toque solo abre la fila`, false); } return detalleDe(p, c); };
  const celda = async (c, k) => (await (await det(c)).locator(`[data-tq="${k}"]`).innerText()).trim();
  ok(`${tag} · Sofía: seguimiento semanal hecho`, /^Hecho/.test(await celda('c5', 'seguimiento')));
  ok(`${tag} · Marta: le falta el seguimiento semanal`, /^Falta/.test(await celda('c4', 'seguimiento')));
  ok(`${tag} · Ana: seguimiento y respuesta el mismo día = 1 día, 2 tipos`, (await (await det('c0')).locator('[data-tq-dias]').innerText()).trim() === '1 de 7 días · 2 tipos' && /Seguimiento/.test(await celda('c0', 'semana')) && /Respuesta/.test(await celda('c0', 'semana')), await celda('c0', 'semana'));
  ok(`${tag} · Ana: el día de hoy marcado en su semana`, await p.locator('tr[data-tq-cliente="c0"] .tq-dia.t').count() === 1);
  ok(`${tag} · Ana: te escribió y le respondiste`, /respondido/.test(await celda('c0', 'escribio-app')) && /1 entreno/.test(await celda('c0', 'entreno')));
  ok(`${tag} · Carlos: «Responder» en vez de «Seguimiento»`, await (await det('c1')).locator('[data-tq-responder]').count() === 1 && /sin responder/.test(await celda('c1', 'escribio-app')));
  await cerrarDetalle(p);
  const faltas = `${await p.locator('[data-tq-chips]').innerText()} ${await p.locator('[data-tq-resumen]').innerText()}`.replace(/\s+/g, ' ');
  ok(`${tag} · arriba: 1 por responder, 2 te toca, 2 al día (2 de 5 con seguimiento)`, /Responder ?1/.test(faltas) && /Te toca ?2/.test(faltas) && /Al día ?2/.test(faltas) && /2 de 5 con seguimiento esta semana/.test(faltas), faltas);
  await p.locator('[data-tq-filtro="g:toca"]').click(); await p.waitForTimeout(600);
  ok(`${tag} · pestaña «Te toca»: Lucía y Marta`, JSON.stringify((await p.locator('tr[data-tq-cliente]').evaluateAll(els => els.map(e => e.dataset.tqCliente))).sort()) === '["c2","c4"]');
  await p.locator('[data-tq-filtro="todos"]').first().click(); await p.waitForTimeout(600);
  ok(`${tag} · «Seguimiento» abre en otra pestaña (?seg=)`, await (await det('c4')).locator('[data-tq-seg-pestana]').evaluate(a => a.target === '_blank' && /\?seg=c4$/.test(a.getAttribute('href'))));
  await (await det('c4')).locator('[data-tq-seg-hecho]').click(); await p.waitForTimeout(1500);
  ok(`${tag} · «Marcar hecho»: Marta pasa a «Hecho» y queda guardado`, /^Hecho/.test(await celda('c4', 'seguimiento')) && (await p.evaluate(() => window.TABLAS_FALSAS.seguimiento_mensajes.filter(m => m.cliente_id === 'c4' && m.origen === 'manual').length)) === 1, await celda('c4', 'seguimiento'));
  await (await det('c2')).locator('[data-tq-nhf]').click(); await p.waitForTimeout(1500);
  ok(`${tag} · «Esta semana no»: Lucía sale como «Esta semana no»`, /^Esta semana no/.test(await celda('c2', 'seguimiento')) && /seguimiento/.test((await p.locator('[data-tq-resumen]').innerText()).replace(/\s+/g, ' ')) && (await p.evaluate(() => window.TABLAS_FALSAS.toques_semana.filter(x => x.cliente_id === 'c2').length)) === 1, (await p.locator('[data-tq-resumen]').innerText()).replace(/\s+/g, ' ') + ' · ' + JSON.stringify(await p.evaluate(() => window.TABLAS_FALSAS.toques_semana)));
  if (tag === 'ancho') await p.locator('[data-tq-tabla]').screenshot({ path: path.join(CAPTURAS, 'toques-no-hace-falta.png') }).catch(() => {});
  await (await det('c2')).locator('[data-tq-nhf-deshacer]').click(); await p.waitForTimeout(1500);
  ok(`${tag} · «deshacer» la vuelve a «Falta»`, /^Falta/.test(await celda('c2', 'seguimiento')));
  if (tag === 'ancho') { await p.locator('[data-tq-filtro="todos"]').first().click(); await p.waitForTimeout(600); await p.screenshot({ path: path.join(CAPTURAS, 'toques-semana.png'), fullPage: true }); }
  if (tag === 'ancho' && process.env.FOTO_1850) { await p.setViewportSize({ width: 1850, height: 1100 }); await p.waitForTimeout(800); await p.screenshot({ path: process.env.FOTO_1850 }); await p.setViewportSize({ width: 1440, height: 1000 }); await p.waitForTimeout(500); }
  if (tag === 'ancho' && process.env.FOTO_TODO) { await p.setViewportSize({ width: 3300, height: 1400 }); await p.addStyleTag({ content: '[data-tq-tabla]{overflow:visible!important;width:max-content!important;max-width:none!important} .lis-tabla-caja{overflow:visible!important}' }); await p.waitForTimeout(800); await p.locator('table.tq-tabla').screenshot({ path: process.env.FOTO_TODO }); await p.setViewportSize({ width: 1440, height: 1000 }); await p.waitForTimeout(500); }
  await cerrarDetalle(p); await p.locator('[data-tq-filtro="todos"]').first().click(); await p.waitForTimeout(600);
  const frio = (await (await det('c2')).innerText()).replace(/\s+/g, ' ');
  ok(`${tag} · Lucía: «Te toca, hace 20 días», último toque hace 20 días, próximo hoy`, /Te toca, hace 20 días/.test(frio) && /hace 20 días/.test(frio) && /Próximo hoy/.test(frio), frio);
  await p.screenshot({ path: path.join(CAPTURAS, `toques-matriz-${tag}.png`) });
  // Filtros por estado del toque.
  if (tag === 'ancho') { for (const w of [960, 700]) { await p.setViewportSize({ width: w, height: 1000 }); ok(`${tag} · ventana de ${w} px: sigue siendo tabla, no una lista`, await p.evaluate(() => { const f = document.querySelector('[data-tq-tabla] tbody tr'), c = [...f.children].map(x => x.getBoundingClientRect()); return getComputedStyle(document.querySelector('[data-tq-tabla] thead')).display !== 'none' && new Set(c.map(r => Math.round(r.top))).size === 1 && document.documentElement.scrollWidth <= innerWidth; })); } await p.setViewportSize({ width: ancho, height: 1000 }); await p.waitForTimeout(200); }
  await cerrarDetalle(p); await p.locator('[data-tq-chips] [data-tq-filtro="g:aldia"]').click(); await p.waitForFunction(() => document.querySelector('[data-tq-chips] [data-tq-filtro="g:aldia"].on'), null, { timeout: 10000 }).catch(() => {});
  // Marta ya quedó al día con «Marcar hecho» (arriba).
  ok(`${tag} · filtro «Al día»: Ana, Marta y Sofía`, JSON.stringify(await p.locator('tr[data-tq-cliente]').evaluateAll(els => els.map(e => e.dataset.tqCliente)).then(x => x.sort())) === '["c0","c4","c5"]');
  await p.locator('[data-tq-chips] [data-tq-filtro="g:responder"]').click(); await p.waitForFunction(() => document.querySelector('[data-tq-chips] [data-tq-filtro="g:responder"].on'), null, { timeout: 10000 }).catch(() => {});
  ok(`${tag} · filtro «Responder»: Carlos`, JSON.stringify(await p.locator('tr[data-tq-cliente]').evaluateAll(els => els.map(e => e.dataset.tqCliente))) === '["c1"]');
  await p.locator('[data-tq-filtro="todos"]').click(); await p.locator('tr[data-tq-cliente="c0"]').waitFor();
  // Sin botón de WhatsApp en la fila (el coach escribe desde su teléfono).
  ok(`${tag} · sin botón «WhatsApp»`, (await p.locator('[data-tq-vista] [data-tq-wa]').count()) === 0);
  // Abrir WhatsApp desde otra parte del CRM sigue contando como «Le escribí».
  await p.evaluate(() => tqWhatsApp('c2'));
  await p.waitForTimeout(1500);
  const abiertos = await p.evaluate(() => window.ABIERTOS);
  ok(`${tag} · abre su WhatsApp`, abiertos.some(u => u.includes('wa.me/573000000003')), JSON.stringify(abiertos));
  const toq = await p.evaluate(() => window.TABLAS_FALSAS.toques_cliente);
  ok(`${tag} · queda «Le escribí» para Lucía`, toq.length === 1 && toq[0].cliente_id === 'c2' && toq[0].tipo === 'le_escribi_wa', JSON.stringify(toq));
  await p.locator('tr[data-tq-cliente="c2"]').waitFor();
  ok(`${tag} · Lucía pasa a «Al día»`, await p.locator('tr[data-tq-cliente="c2"]').getAttribute('data-tq-grupo') === 'aldia');
  // Abrirlo otra vez el mismo día no suma.
  await p.evaluate(() => tqWhatsApp('c2')); await p.waitForTimeout(1200);
  ok(`${tag} · dos veces el mismo día cuenta una`, (await p.evaluate(() => window.TABLAS_FALSAS.toques_cliente.length)) === 1);
  // WhatsApp desde otra parte del CRM (un enlace wa.me) también cuenta.
  await p.evaluate(() => { const a = document.createElement('a'); a.href = 'https://wa.me/573000000004?text=hola'; a.id = 'wa-prueba'; a.target = '_blank'; a.addEventListener('click', e => e.preventDefault()); document.body.appendChild(a); a.textContent = 'x'; });
  await p.evaluate(() => document.getElementById('wa-prueba').click()); await p.waitForTimeout(1000);
  ok(`${tag} · un enlace de WhatsApp de otra parte cuenta para Marta`, (await p.evaluate(() => window.TABLAS_FALSAS.toques_cliente.filter(t => t.cliente_id === 'c4').length)) === 1);
  // «Me escribió» en Sofía → le debes respuesta.
  await p.evaluate(() => rerenderView()); await p.locator('tr[data-tq-cliente="c5"]').waitFor();
  await (await det('c5')).locator('[data-tq="escribio-wa"]').click(); await p.waitForTimeout(400); await p.locator('[data-tq-wa-ok]').click(); await p.waitForTimeout(1200);
  ok(`${tag} · la casilla «Te escribió por WhatsApp» lo registra`, (await p.evaluate(() => window.TABLAS_FALSAS.toques_cliente.filter(t => t.cliente_id === 'c5' && t.tipo === 'me_escribio').length)) === 1);
  ok(`${tag} · Sofía queda en rojo: le debes respuesta`, await p.locator('tr[data-tq-cliente="c5"]').getAttribute('data-tq-estado') === 'debe');
  if (tag === 'ancho') { await p.evaluate(() => rerenderView()); await p.locator('tr[data-tq-cliente="c5"]').waitFor(); await p.waitForTimeout(800); await p.locator('[data-tq-tabla]').screenshot({ path: path.join(CAPTURAS, 'toques-canales.png') }).catch(() => {}); }
  // «Ya lo toqué»: Marta (le escribiste desde tu teléfono) → toque de hoy.
  await p.evaluate(() => rerenderView()); await p.locator('tr[data-tq-cliente="c4"]').waitFor();
  const antesYa = await p.evaluate(() => window.TABLAS_FALSAS.toques_cliente.filter(t => t.cliente_id === 'c4').length);
  if (await (await det('c4')).locator('[data-tq-ya]').count()) { await (await det('c4')).locator('[data-tq-ya]').click(); await p.waitForTimeout(1200); }
  ok(`${tag} · «Ya lo toqué» está en su detalle`, (await (await det('c4')).locator('[data-tq-ya]').count()) === 1);
  // Pedir video abre el pedido para ese cliente.
  await (await det('c1')).locator('.tq-acc button', { hasText: 'Pedir video' }).click(); await p.waitForTimeout(800);
  ok(`${tag} · «Pedir video» abre el pedido`, await p.evaluate(() => _vt.clienteId === 'c1') && await p.evaluate(() => !modal.classList.contains('hidden') && modalContent.innerText.length > 0));
  await p.keyboard.press('Escape'); await p.evaluate(() => typeof closeModal === 'function' && closeModal());
  await p.screenshot({ path: path.join(CAPTURAS, `toques-${tag}.png`), fullPage: tag === 'telefono' });
  if (tag === 'telefono') ok(`${tag} · sin scroll de lado en la página`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ok(`${tag} · sin errores`, errores.length === 0, errores.join(' | '));
  await ctx.close();
}
{
  console.log('\nÚltimo toque en Equipo y Seguimiento');
  const { ctx, p, errores } = await abrir(1440, 900);
  await p.evaluate(() => navigate('cartera')); await p.locator('[data-cp-fila]').first().waitFor({ timeout: 20000 });
  await p.waitForTimeout(800);
  const th = await p.locator('[data-cp-tabla] th').allInnerTexts();
  const ana = (await p.locator('[data-cp-fila="c0"] [data-tq-ultimo-link]').innerText().catch(() => '')).trim();
  const lucia = (await p.locator('[data-cp-fila="c2"] [data-tq-ultimo-link]').innerText().catch(() => '')).trim();
  ok('Equipo · Estado: columna «Último toque» con lo mismo que Toques (Ana hoy, Lucía hace 20 días)', th.includes('Último toque') && ana === 'hoy' && lucia === 'hace 20 días', `${th} · ${ana} · ${lucia}`);
  await p.locator('[data-cp-fila="c2"] [data-tq-ultimo-link]').click(); await p.waitForTimeout(1200);
  ok('tocarlo lleva a Toques', await p.evaluate(() => _currentView === 'toques'));
  await p.evaluate(() => segIr('c0')); await p.locator('#seg-semana [data-es-ultimo] [data-tq-ultimo-link]').waitFor({ timeout: 15000 }).catch(() => {});
  const seg = (await p.locator('#seg-semana [data-es-ultimo]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok('Seguimiento: «Último toque: hoy» con enlace a Toques', /Último toque: hoy/.test(seg) && await p.locator('#seg-semana [data-es-ultimo] [data-tq-ultimo-link]').count() === 1, seg);
  ok('sin errores (último toque)', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
{
  console.log('\nenlace ?seg=');
  const { ctx, p, errores } = await abrir(1440, 900);
  await p.goto(BASE + '/?seg=c0'); await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
  await p.waitForTimeout(2500);
  ok('?seg=c0 abre el Seguimiento de Ana y limpia la dirección', await p.evaluate(() => _currentView === 'seguimiento' && String(_selectedClienteId) === 'c0' && !location.search), await p.evaluate(() => `${_currentView} ${_selectedClienteId} ${location.search}`));
  ok('sin errores (enlace)', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
{
  console.log('\nhistorial de semanas');
  const { ctx, p, errores } = await abrir(1440, 900);
  await p.evaluate(() => navigate('toques')); await p.locator('tr[data-tq-cliente="c0"]').waitFor({ timeout: 20000 });
  // «Últimas 3 semanas» ya no es columna: está en su historial (tocar el nombre).
  ok('sin la columna «Últimas 3 semanas»', (await p.locator('[data-tq="historial"]').count()) === 0);

  await p.locator('[data-tq-sem-ant]').click(); await p.waitForTimeout(900);
  const txt = await p.locator('#view').innerText();
  ok('«Semana pasada»: la tabla muestra esa semana, sin «Marcar hecho»', /Así quedó esa semana/.test(txt) && await p.locator('[data-tq-seg-hecho]').count() === 0 && /con seguimiento esa semana/.test(txt));
  await p.locator('[data-tq-semana="0"]').click(); await p.waitForTimeout(900);
  ok('«Esta semana» vuelve con «Marcar hecho»', await p.locator('[data-tq-seg-hecho]').count() > 0);
  // Más atrás: la flecha ‹ y la lista de semanas.
  await p.locator('[data-tq-sem-ant]').click(); await p.waitForTimeout(900);
  ok('la flecha ‹ va a la semana pasada', /Así quedó esa semana/.test(await p.locator('#view').innerText()) && await p.locator('[data-tq-sem-sel]').inputValue() === '1');
  const opciones = await p.locator('[data-tq-sem-sel] option').count();
  // La más vieja con historial (el primer seguimiento guardado: hace 20 días).
  const ultima = opciones - 1;
  await p.locator('[data-tq-sem-sel]').selectOption(String(ultima)); await p.waitForTimeout(1200);
  const lunISO = await p.evaluate((k) => evtSumarDias(tqLunes(fmt.hoy()), -7 * k), ultima), lunV = lunISO;
  ok(`la lista trae las semanas desde el primer historial (${opciones}) y salta a la más vieja (${lunV})`, opciones >= 3 && (await p.evaluate(() => _tq.vista.lunes)) === lunISO && await p.locator('[data-tq-sem-ant]').isDisabled());
  await p.locator('[data-tq-semana="0"]').click(); await p.waitForTimeout(900);
  // Ordenar: más días sin toque (Lucía, 20) primero; más toques (Sofía, 4) primero.
  await p.locator('[data-tq-orden]').selectOption('frio'); await p.waitForTimeout(900);
  let ord = await p.locator('tr[data-tq-cliente]').evaluateAll(els => els.map(e => e.dataset.tqCliente));
  ok(`ordenar «Más días sin toque»: primero Carlos (nunca lo tocaste) y luego Lucía (20 días) (${ord})`, ord[0] === 'c1' && ord[1] === 'c2', JSON.stringify(ord));
  await p.locator('[data-tq-orden]').selectOption('mas'); await p.waitForTimeout(900);
  ord = await p.locator('tr[data-tq-cliente]').evaluateAll(els => els.map(e => e.dataset.tqCliente));
  ok(`ordenar «Más toques en la semana»: Sofía primero (${ord})`, ord[0] === 'c5', JSON.stringify(ord));
  await p.locator('[data-tq-orden]').selectOption('alfa'); await p.waitForTimeout(900);
  ord = await p.locator('tr[data-tq-cliente]').evaluateAll(els => els.map(e => e.dataset.tqCliente));
  ok(`y «Alfabético» de vuelta (${ord})`, JSON.stringify(ord) === '["c0","c1","c2","c4","c5"]', JSON.stringify(ord));
  await (await detalleDe(p, 'c4')).locator('[data-tq-ver-hist]').click(); await p.waitForTimeout(700);
  const h = await p.locator('[data-tq-historial]').innerText().catch(() => '');
  ok('historial de Marta: 6 semanas, con el seguimiento de hace 10 días', await p.locator('[data-tq-historial] .tq-hi-sem').count() === 6 && /Seguimiento semanal enviado/.test(h), h.slice(0, 300));
  await p.locator('[data-tq-historial]').screenshot({ path: path.join(CAPTURAS, 'toques-historial.png') }).catch(() => {});
  await p.evaluate(() => closeModal());
  await p.locator('[data-tq-tabla]').screenshot({ path: path.join(CAPTURAS, 'toques-semanas.png') }).catch(() => {});
  ok('sin errores (historial)', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
{
  console.log('\nAnotar');
  const { ctx, p, errores } = await abrir(1440, 900);
  await p.evaluate(() => navigate('toques')); await p.locator('tr[data-tq-cliente="c1"]').waitFor({ timeout: 20000 });
  ok('botón «+ Anotar» a la vista', await p.locator('[data-an-fab]').isVisible());
  await p.evaluate(() => anAbrir('c1')); await p.locator('#an-texto').waitFor();
  await p.locator('#an-texto').fill('Me dijo que se va de viaje del 12 al 20 y que la rodilla sigue molestando'); await p.waitForTimeout(500);
  const tipos = await p.locator('[data-an-parte]').evaluateAll(xs => xs.map(x => x.dataset.anTipo));
  ok('separa en viaje y salud', JSON.stringify(tipos) === '["viaje","salud"]', JSON.stringify(tipos));
  await p.locator('.modal-content, #modal').first().screenshot({ path: path.join(CAPTURAS, 'anotar-cajita.png') }).catch(() => {});
  await p.locator('[data-an-guardar]').click(); await p.waitForTimeout(1500);
  const T = await p.evaluate(() => ({ n: TABLAS_FALSAS.notas_cliente.filter(x => x.cliente_id === 'c1'), a: TABLAS_FALSAS.ausencias.filter(x => x.cliente_id === 'c1'), t: (TABLAS_FALSAS.pendientes || []).filter(x => x.cliente_id === 'c1'), q: TABLAS_FALSAS.toques_cliente.filter(x => x.cliente_id === 'c1').map(x => x.tipo) }));
  ok('guarda las 2 notas, la ausencia (12 al 20) y la tarea de revisar', T.n.length === 2 && T.a.length === 1 && /-12$/.test(T.a[0].desde) && /-20$/.test(T.a[0].hasta) && T.t.length === 1 && /Revisar cómo sigue/.test(T.t[0].descripcion), JSON.stringify(T).slice(0, 400));
  ok('cuenta como «hablamos» (te escribió y le respondiste)', JSON.stringify(T.q) === '["me_escribio","le_escribi_wa"]', JSON.stringify(T.q));
  await p.evaluate(() => segIr('c1')); await p.locator('[data-an-seg]').waitFor({ timeout: 15000 }).catch(() => {});
  const seg = (await p.locator('[data-an-seg]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok('en su Seguimiento: «Sigue abierto» con la rodilla y el viaje', /Sigue abierto/.test(seg) && /rodilla/i.test(seg) && /viaje/i.test(seg), seg.slice(0, 300));
  await p.locator('[data-an-seg]').screenshot({ path: path.join(CAPTURAS, 'anotar-seguimiento.png') }).catch(() => {});
  await p.evaluate(() => stTab('resumen')); await p.waitForTimeout(300);
  await p.locator('[data-an-cerrar]').first().click(); await p.waitForTimeout(1000);
  ok('«Ya está bien» cierra lo de salud y su tarea', await p.evaluate(() => TABLAS_FALSAS.notas_cliente.some(x => x.tipo === 'salud' && x.estado === 'cerrado') && TABLAS_FALSAS.pendientes.every(x => x.cliente_id !== 'c1' || x.estado === 'completado')));
  await p.evaluate(() => tqHistorial('c1')); await p.waitForTimeout(600);
  ok('el historial de Toques muestra lo anotado', /Anotaste \(salud\)/.test(await p.locator('[data-tq-historial]').innerText().catch(() => '')));
  ok('sin errores (anotar)', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
{
  console.log('\nteléfono del coach');
  const { ctx, p, errores } = await abrir(390, 844);
  await p.evaluate(() => navigate('hoy')); await p.waitForTimeout(2500);
  const tabs = await p.locator('[data-mv-tab]').evaluateAll(xs => xs.map(x => x.dataset.mvTab));
  ok('barra de abajo: Hoy, Bandeja, Toques, Equipo y Más', JSON.stringify(tabs) === '["hoy","bandeja","toques","equipo"]' && await p.locator('[data-mv-mas]').count() === 1, JSON.stringify(tabs));
  ok('«+ Anotar» a la vista, sin tapar la barra', await p.evaluate(() => { const f = document.querySelector('[data-an-fab]').getBoundingClientRect(), b = document.querySelector('[data-mv-barra]').getBoundingClientRect(); return f.bottom <= b.top + 1; }));
  await p.screenshot({ path: path.join(CAPTURAS, 'coach-telefono-hoy.png') });
  await p.locator('[data-mv-mas]').click(); await p.waitForTimeout(400);
  ok('«Más» sin «Mi app» ni avisos del CRM (una sola app: la vista coach va dentro de la app)', await p.locator('[data-mv-mi-app]').count() === 0 && await p.locator('[data-ca-fila]').count() === 0);
  await p.screenshot({ path: path.join(CAPTURAS, 'coach-telefono-mas.png') });
  await p.evaluate(() => mvCerrarMas());
  await p.goto(BASE + '/?ver=bandeja'); await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 }); await p.waitForTimeout(2500);
  ok('?ver=bandeja (el aviso de un mensaje) abre la Bandeja', await p.evaluate(() => _currentView === 'bandeja' && !location.search));
  ok('sin errores (teléfono del coach)', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
{
  // Cliente nuevo que lleva 4 días o más sin entrar a su app: avisa, solo con dato.
  console.log('\nCliente nuevo sin entrar');
  const { ctx, p, errores } = await abrir(1440, 1000, false);
  await p.evaluate(() => navigate('toques')); await p.locator('[data-tq-tabla]').waitFor({ timeout: 15000 });
  const puro = await p.evaluate(() => {
    const hoy = '2026-12-27', c = (f) => ({ fecha_inicio: f }), e = (s, conApp = true) => ({ sinActividad: s, conApp });
    const n = (r) => (r ? `${r.dias}${r.nunca ? 'n' : ''}` : '-');
    return [tqNuevoSin(c('2026-12-15'), e(4), hoy), tqNuevoSin(c('2026-12-15'), e(3), hoy), tqNuevoSin(c('2026-12-22'), e(null), hoy), tqNuevoSin(c('2026-12-22'), e(null, false), hoy), tqNuevoSin(c('2026-12-25'), e(null), hoy), tqNuevoSin(c('2026-11-20'), e(10), hoy), tqNuevoSin(c('2026-12-15'), undefined, hoy), tqNuevoSin(c(null), e(9), hoy), tqNuevoSin(c('2026-12-22'), e(12), hoy)].map(n).join(' ');
  });
  ok('avisa con 4 días o más, solo las primeras 4 semanas y solo si hay dato de su app', puro === '4 - 5n - - - - - 5', puro);
  ok('sin clientes así, la pestaña «Nuevos sin entrar» no sale', await p.locator('[data-tq-filtro="nuevos"]').count() === 0);
  await p.evaluate(async () => {
    const R = _tq.crudo, c = R.clientes.find(x => x.id === 'c5'); c.fecha_inicio = evtSumarDias(fmt.hoy(), -9);
    R.eng = { filas: [{ c, sinActividad: 6, conApp: true }] }; _tq.leido = Date.now(); await routes.toques();
  });
  const fila = (await p.locator('tr[data-tq-cliente="c5"]').innerText()).replace(/\s+/g, ' ');
  ok(`la fila lo dice (${fila.slice(0, 60)})`, /Cliente nuevo: 6 días sin entrar/.test(fila), fila);
  ok('la frase de arriba también, y sale antes que los que están al día', /Sofía acaba de empezar y lleva 6 días sin entrar/.test(await p.locator('[data-hj-frase]').innerText()) && await p.evaluate(() => { const o = [...document.querySelectorAll('tr[data-tq-cliente]')].map(x => x.dataset.tqCliente); return o.indexOf('c5') < o.indexOf('c0'); }));
  await p.locator('[data-tq-filtro="nuevos"]').click(); await p.waitForTimeout(400);
  ok('la pestaña deja solo a quien no entra, y su fila lo dice', (await p.locator('tr[data-tq-cliente]').count()) === 1 && /6 días sin entrar a su app/.test(await p.locator('[data-tq-det="c5"]').innerText()));
  ok('sin errores (cliente nuevo)', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
{
  // «Listo» en la Bandeja: el mensaje ya no se debe (Carlos dejó una nota ayer).
  console.log('\nListo en la Bandeja');
  const { ctx, p, errores } = await abrir(1440, 1000, false);
  await p.evaluate(() => navigate('toques'));
  await p.locator('[data-tq-tabla]').waitFor({ timeout: 15000 });
  ok('Carlos con su nota sin marcar → «Le debes respuesta»', await p.locator('tr[data-tq-cliente="c1"]').getAttribute('data-tq-estado') === 'debe');
  await p.evaluate(() => { window.TABLAS_FALSAS.notas_entreno.find(n => n.id === 'n1').leida_en = new Date().toISOString(); _tq.datos = null; _tq.leido = 0; return rerenderView(); });
  await p.waitForTimeout(1200);
  const est = await p.locator('tr[data-tq-cliente="c1"]').getAttribute('data-tq-estado');
  ok(`la nota marcada «Listo» → ya no «Le debes respuesta» (${est})`, est !== 'debe', est);
  ok('…y sigue contando que te escribió en la app (sin «sin responder»)', !/sin responder/.test(await (await detalleDe(p, 'c1')).locator('[data-tq="escribio-app"]').innerText()));
  ok('sin errores', !errores.length, errores.join(' | '));
  await ctx.close();
}
await b.close(); servidor.close();
console.log(mal ? `\n${mal} falla(s)` : '\ntodo bien');
process.exit(mal ? 1 : 0);
