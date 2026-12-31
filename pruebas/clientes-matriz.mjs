// Clientes en tabla y Aprendizaje en tabla: qué dice cada celda, la ventana al
// pararse encima, los filtros, y que nada de lo de antes se perdió.
//   TAILWIND_CSS=/ruta/tailwind.css node pruebas/clientes-matriz.mjs   (OUT=carpeta para capturas)
import { createRequire } from 'module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const RAIZ = path.join(import.meta.dirname, '..'), TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };
const servidor = http.createServer((req, res) => {
  let f = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (f === '/') f = '/index.html';
  const p = path.join(RAIZ, f); if (!p.startsWith(RAIZ) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise(r => servidor.listen(0, r));
const BASE = `http://127.0.0.1:${servidor.address().port}`;
const tailwind = process.env.TAILWIND_CSS && fs.existsSync(process.env.TAILWIND_CSS) ? fs.readFileSync(process.env.TAILWIND_CSS, 'utf8') : '';
const falso = fs.readFileSync(path.join(import.meta.dirname, 'arnes', 'supabase-falso.js'), 'utf8');
const letra = process.env.FIGTREE ? `@font-face{font-family:Figtree;src:url(data:font/woff2;base64,${fs.readFileSync(process.env.FIGTREE).toString('base64')});font-weight:300 900}` : '';
const hoy = new Date(), iso = (n) => new Date(hoy.getTime() - n * 864e5).toISOString().slice(0, 10);
const N = ['Ana Ejemplo', 'Bruno Ejemplo', 'Carla Ejemplo', 'Diego Ejemplo', 'Elena Ejemplo', 'Fabio Ejemplo', 'Gloria Ejemplo'];
const kc = { meta_calorias: 2100, meta_proteina_g: 140, meta_carbos_g: 220, meta_grasas_g: 65 };
const mas = [{ patologias: 'Hipertensión controlada', restricciones_lesiones: 'Sin saltos', relojes: ['garmin'], ciudad: 'Bogotá', ...kc }, { lesion_actual: 'Tendinitis hombro derecho', lesion_estado: 'en_mejora', relojes: ['apple'], ...kc }, { patologias: 'Ninguna', relojes: null, ...kc },
  { relojes: ['samsung', 'oura'] }, { restricciones_lesiones: 'Rodilla derecha <b>x</b>', relojes: ['ninguno'], ...kc }, { relojes: null, email: '' }, { relojes: null, ...kc }];
const tablas = () => ({
  clientes: N.map((nombre, i) => ({ id: 'c' + i, user_id: 'coach-1', nombre, estado: i === 6 ? 'pausa' : 'activo', email: `c${i}@ejemplo.com`, objetivo: i % 2 ? 'Ganar masa' : 'Bajar grasa', monto: 300000, moneda: 'COP', dia_pago: 5, fecha_inicio: [iso(400), iso(95), iso(30), iso(9), iso(210), null, iso(300)][i], created_at: iso(400), ...mas[i] })),
  settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro', mealtracker_app_url: 'https://mt.prueba', mealtracker_coach_password: 'x' }],
  mediciones_corporales: [0, 1, 2, 4].map(i => ({ id: 'm' + i, cliente_id: 'c' + i, fecha: iso(i === 2 ? 120 : 10), peso: 80, grasa_pct: 20 })), metas_historial: [], notas_cliente: [], seguimientos: [], pagos: [], pendientes: [], fases: [], sesiones: [], rutinas: [], notas_entreno: [], seguimiento_mensajes: [], seguimiento_pedidos: [], encuesta_app: [], ia_uso: [], push_pago_log: [], comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
});
const eq = (marca, navegador, oscuro = false) => ({ equipo: { marca, navegador, oscuro, version: Date.now() } });
const L = (i, x) => ({ user_id: 'u' + i, name: N[i], last_active: iso(0), recent_days: {}, ...x }), F = iso(6) + 'T10:00:00Z';
const lista = { clients: [L(0, { app_nueva_at: F, pwa_nueva_at: F, push_enabled_at: F, abre_en: 'app', abre_en_at: F, recorrido_at: F, ...eq('iPhone', 'Safari', true) }), L(1, { app_nueva_at: F, pwa_nueva_at: F, abre_en: 'app', abre_en_at: F, ...eq('Samsung', 'Samsung', true) }), L(2, { app_nueva_at: F, pwa_nueva_at: F, push_enabled_at: F, abre_en: 'app', abre_en_at: F, ...eq('Samsung', 'Chrome') }), L(3, { app_nueva_at: F, abre_en: 'navegador', abre_en_at: F, ...eq('Xiaomi', 'Xiaomi') }), L(4, { pwa_installed_at: F })] };
const lect = (i, source, section_key, d) => ({ client_name: N[i], source, section_key, last_at: iso(d) + 'T20:00:00Z' });
const LECT = [lect(0, 'hub', 'programa', 40), lect(0, 'capsula', 'cap:nut-07-cada-macro', 12), lect(0, 'capsula', 'cap:ent-04-subir-peso', 2), lect(0, 'capsula', 'cap:ent-02-crece-musculo', 5), lect(0, 'capsula', 'cap:ent-01-capacidades', 30), lect(1, 'capsula', 'cap:nut-08-grasa-y-musculo', 20), lect(2, 'hub', 'faq', 60)];

const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0; const ok = (n, c, x = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${n}${c ? '' : '  ' + (typeof x === 'string' ? x : JSON.stringify(x))}`); };
async function abrir(ancho, alto = 960, antes = '', centro = {}) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: Number(process.env.ESCALA || 1), ...(centro.zona ? { timezoneId: centro.zona } : {}) }), p = await ctx.newPage(), errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await ctx.addInitScript(([t, a]) => { window.TABLAS_FALSAS = t; if (a) eval(a); }, [tablas(), antes]);
  const J = (x) => ({ contentType: 'application/json', body: JSON.stringify(x) });
  await p.route('**/*', (ruta) => {
    const u = ruta.request().url();
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
    if (u.startsWith('https://mt.prueba/api/coach-auth')) return ruta.fulfill(J({ token: 't', expiresAt: Date.now() + 3600e3 }));
    if (u.startsWith('https://mt.prueba/api/coach-data')) return ruta.fulfill(J(u.includes('action=list') ? lista : {}));
    if (u.includes('/rest/v1/reading_state')) return ruta.fulfill(J(centro.resumen || LECT));
    if (u.includes('/rest/v1/reading_events') && centro.eventos) {
      const q = new URL(u).searchParams, f = q.get('source').slice(4, -1).split(','), des = Number(q.get('offset') || 0); centro.pedidos.push(des);
      const l = centro.eventos.filter(e => f.includes(e.source)).sort((a, b) => (a.created_at < b.created_at ? -1 : 1)); if (/desc/.test(q.get('order'))) l.reverse();
      return ruta.fulfill({ ...J(l.slice(des, des + 1000)), headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Range', 'content-range': `${des}-${des + 999}/${l.length}` } });
    }
    if (u.includes('fonts.')) return ruta.abort();
    return ruta.fulfill(J(u.includes('/rest/v1/') ? [] : {}));
  });
  await p.goto(BASE + '/'); await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 }); if (letra) await p.addStyleTag({ content: letra }); await p.waitForTimeout(900);
  return { ctx, p, errores };
}
const { ctx, p, errores } = await abrir(1600), foto = (n) => (process.env.OUT ? p.screenshot({ path: `${process.env.OUT}/${n}.png` }) : null);
const f = (i, t = 'cli') => p.locator(`[data-tb-tabla="${t}"] tr[data-tb-fila="c${i}"]`), cel = (i, k) => f(i).locator(`[data-vi^="${k}:"]`), caja = p.locator('.vi-caja');
const quieto = async () => { await p.mouse.move(5, 5); await p.waitForTimeout(260); };
const sobre = async (l) => { await quieto(); await l.hover(); await p.waitForTimeout(320); return (await caja.isVisible().catch(() => false)) ? caja.innerText() : ''; };

console.log('Clientes');
await p.evaluate(() => navigate('clientes')); await cel(0, 'app').waitFor({ timeout: 15000 }); await p.waitForTimeout(500); await foto('cli-1');
ok('una fila por activo, por nombre', JSON.stringify(await p.locator('[data-tb-tabla="cli"] tr[data-tb-fila]').evaluateAll(x => x.map(e => e.dataset.tbFila))) === '["c0","c1","c2","c3","c4","c5"]');
const app = await Promise.all([0, 1, 2, 3, 4, 5].map(i => cel(i, 'app').innerText()));
ok('su app: instalada, sin instalar, vieja o sin ella', /Instalada\s*con avisos/.test(app[0]) && /Instalada\s*sin avisos/.test(app[1]) && /Sin instalar/.test(app[3]) && /App vieja/.test(app[4]) && /Sin la app\s*le falta el correo/.test(app[5]), app);
const nav = async (i) => (await cel(i, 'cel').allInnerTexts()).join(' | ');
ok('navegador: Samsung y Xiaomi se piden reinstalar; Chrome y iPhone no', /Samsung\s*reinstalar en Chrome/.test(await nav(1)) && /Xiaomi\s*reinstalar en Chrome/.test(await nav(3)) && /Samsung\s*en Chrome$/.test(await nav(2)) && /iPhone\s*en Safari$/.test(await nav(0)), [await nav(0), await nav(1), await nav(2), await nav(3)]);
ok('sin saber el celular, dice cuándo sale', /sale al abrir su app/.test(await nav(5)));
const pro = await Promise.all([0, 1, 2, 3, 5].map(i => cel(i, 'prog').innerText()));
ok('tiempo en el programa', /^1 año y 1 mes/.test(pro[0]) && /^3 meses/.test(pro[1]) && /^4 semanas/.test(pro[2]) && /^9 días/.test(pro[3]) && /falta la fecha/.test(pro[4]), pro);
const sal = await Promise.all([0, 1, 2, 3, 4].map(i => cel(i, 'salud').innerText()));
ok('salud: condición, lesión, ninguna, sin anotar y restricción', /Hipertensión/.test(sal[0]) && /Tendinitis[\s\S]*en mejora/.test(sal[1]) && /^Ninguna/.test(sal[2]) && /sin anotar/.test(sal[3]) && /Rodilla[\s\S]*restricción/.test(sal[4]), sal);
ok('meta: sus kcal, o que no tiene', /2\.100 kcal/.test(await cel(0, 'meta').innerText()) && /Sin meta/.test(await cel(3, 'meta').innerText()) && /falta medirse/.test(await cel(2, 'meta').innerText()), await cel(2, 'meta').innerText());
let t = await sobre(cel(1, 'cel').last()); await foto('cli-2');
ok('ventana del navegador: qué pedirle, en claro', /Bruno/.test(t) && /abrir el link en Chrome/.test(t), t);
ok('la ventana cabe en la pantalla', await caja.evaluate(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }));
await caja.hover(); await p.waitForTimeout(350); ok('entrar a la ventana no la cierra', await caja.isVisible()); await quieto(); ok('salir la cierra', !await caja.isVisible());
t = await sobre(cel(0, 'cli')); await foto('cli-3'); ok('ventana del nombre: lo que decía la tarjeta', ['Bogotá', 'c0@ejemplo.com', 'Mensualidad', 'Día de pago', 'Journey'].every(x => t.includes(x)), t);
t = await sobre(cel(0, 'salud')); ok('ventana de salud completa', /Hipertensión controlada/.test(t) && /Sin saltos/.test(t), t);
t = await sobre(cel(4, 'salud')); ok('lo que escribió no se vuelve código', t.includes('<b>x</b>'), t);
t = await sobre(cel(0, 'meta')); ok('ventana de la meta: sus macros', /140 g/.test(t) && /220 g/.test(t) && /65 g/.test(t), t);
await quieto(); await cel(2, 'reloj').locator('select').selectOption('garmin'); await p.waitForTimeout(400);
ok('el reloj se marca ahí mismo y no abre la ficha', /Garmin/.test(await cel(2, 'reloj').innerText()) && !await p.locator('[data-ficha]').count() && await p.evaluate(() => TABLAS_FALSAS.clientes.find(c => c.id === 'c2').relojes.join() === 'garmin'));
t = await sobre(cel(3, 'reloj').locator('b')); ok('desde su ventana se quita uno', /Quitar Oura/.test(t), t); await caja.getByText('Quitar Oura').click(); await p.waitForTimeout(300); ok('…y queda el otro', (await cel(3, 'reloj').locator('b').innerText()) === 'Samsung');
await quieto(); await p.locator('[data-cmz-filtro="reinstalar"]').click(); ok('filtro «Pedir que reinstalen»', JSON.stringify(await p.locator('[data-tb-tabla="cli"] tr[data-tb-fila]').evaluateAll(x => x.map(e => e.dataset.tbFila))) === '["c1","c3"]'); await p.locator('[data-cmz-filtro="activo"]').click();
ok('el panel de la app y el de relojes siguen', await p.locator('[data-cli-app] #cli-pwa-panel .ca-f').count() === 4 && await p.locator('[data-cli-relojes] [data-reloj-filtro]').count() > 2);
for (const w of [1600, 1440]) { await p.setViewportSize({ width: w, height: 960 }); await p.waitForTimeout(150); ok(`a ${w} px se ven todas las columnas sin deslizar`, await p.locator('#cli-matriz .tb-wrap').evaluate(e => e.scrollWidth <= e.clientWidth + 1), await p.locator('#cli-matriz .tb-wrap').evaluate(e => [e.scrollWidth, e.clientWidth])); }
await foto('cli-1440');
ok('la página no se sale de lado', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
await p.locator('[data-cli-vista="tarjetas"]').click(); await p.waitForTimeout(700); await p.locator('[data-cmz-filtro="reinstalar"]').click(); await p.waitForTimeout(200); ok('en «Tarjetas» el mismo filtro deja solo a esos', JSON.stringify(await p.locator('[data-cli-card]:visible').evaluateAll(x => x.map(e => e.dataset.cliCard))) === '["c1","c3"]'); await p.locator('[data-cmz-filtro="activo"]').click(); await p.waitForTimeout(200);
ok('«Tarjetas» muestra las de antes', await p.locator('#view .card-hover').count() === 6); await foto('cli-4'); await p.locator('[data-cli-vista="matriz"]').click(); await cel(0, 'app').waitFor();
await p.evaluate(() => cmzFiltro('pausa')); await p.waitForTimeout(600); ok('«En pausa»', await p.locator('[data-tb-tabla="cli"] tr[data-tb-fila]').count() === 1); await p.evaluate(() => cmzFiltro('activo')); await p.waitForTimeout(600);
await f(0).locator('[data-vi^="prog"]').click(); await p.locator('[data-ficha]').waitFor(); await p.waitForTimeout(700); await foto('fic-1'); ok('tocar la fila abre su ficha', /Ana Ejemplo/.test(await p.locator('[data-ficha]').innerText()));
await p.evaluate(() => fichaVerPestana('perfil')); await p.waitForTimeout(200); await foto('fic-2');
await p.evaluate(() => editarCliente('c0')); await p.locator('[data-cliente-form]').waitFor(); await p.waitForTimeout(700); await foto('fic-3');
ok('editar: las 9 partes, cada una con su salto', await p.locator('.cf-indice button').count() === 9 && await p.locator('[data-cliente-form] > .sec').count() === 9);
await p.locator('.cf-indice button', { hasText: 'Salud' }).click(); await p.waitForTimeout(800); await foto('fic-4'); ok('el salto lleva a esa parte', await p.locator('#cl-pat').evaluate(e => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }));
await p.locator('#cl-pat').fill('Hipertensión, y asma'); await p.evaluate(() => guardarCliente('c0')); await p.waitForTimeout(1200); ok('guarda lo editado y la tabla lo muestra', /asma/.test(await p.evaluate(() => TABLAS_FALSAS.clientes.find(c => c.id === 'c0').patologias)) && /asma/.test(await cel(0, 'salud').innerText()), await cel(0, 'salud').innerText().catch(() => ''));

console.log('Aprendizaje');
await p.evaluate(() => { closeModal(); navigate('aprendizaje'); }); await f(0, 'ap').waitFor({ timeout: 15000 }); await p.waitForTimeout(500); await foto('apr-1');
const A = (i, k) => f(i, 'ap').locator(`[data-vi="ap:c${i}|${k}"]`);
ok('cada quien con cuántas ha visto', /^4\s/.test(await A(0, 'capsula').innerText()) && /^1\s/.test(await A(0, 'hub').innerText()) && /nada aún/.test(await A(3, 'capsula').innerText()), await A(0, 'capsula').innerText());
ok('lo que más lee y lo último que vio', /Entrenamiento\s*3 vistas/.test(await f(0, 'ap').innerText()) && /Cuándo subir el peso/.test(await f(0, 'ap').innerText()), await f(0, 'ap').innerText());
t = await sobre(A(0, 'capsula')); await foto('apr-2');
const orden = await caja.locator('[data-ap-leidas] b').allInnerTexts();
ok('al pararse: cuáles leyó, su tema y su fecha, la más reciente primero', orden[0] === 'Cuándo subir el peso' && orden.length === 4 && /Nutrición/.test(t) && (t.match(/\d+ (de )?[a-z]{3}/g) || []).length >= 4, t);
t = await sobre(A(3, 'capsula')); ok('sin lecturas lo dice', /Todavía no ha visto nada/.test(t), t);
await quieto(); await f(0, 'ap').locator('.ap-ult').click(); await p.locator('[data-ap-detalle="c0"]').waitFor(); await foto('apr-3'); ok('tocar la fila: pieza por pieza, con fecha', await p.locator('.ap-pz.si').count() === 5 && await p.locator('.ap-pz.si time').evaluateAll(x => x.every(e => e.innerText.trim())));
for (const [k, s] of [['contenido', 'No la'], ['matriz', 'Exportar']]) { await p.locator(`[data-ap-tab="${k}"]`).click(); await p.waitForTimeout(400); await foto('apr-' + k); ok(`«${k}» sigue`, (await p.locator('#view').innerText()).includes(s)); }

console.log('Una sola línea de filtros en todas las tablas, y el texto al pie');
await p.setViewportSize({ width: 1440, height: 900 });
for (const [v, f] of [['clientes', '#cli-filtros'], ['aprendizaje', '.tb-linea'], ['nutricion', '.tb-filtros'], ['tablero-entreno', '.tb-filtros'], ['composicion', '.tb-filtros'], ['equipo', '.tb-filtros']]) {
  await p.evaluate((v) => { if (v === 'aprendizaje') { _ap.tab = 'clientes'; _ap.abierto = null; } navigate(v); }, v); await p.locator('#view table').first().waitFor({ timeout: 15000 }); await p.waitForTimeout(500);
  const d = await p.evaluate((f) => { const V = document.querySelector('#view'), l = V.querySelector(f), t = V.querySelector('table').getBoundingClientRect(), pie = V.querySelector('.tb-pie'); const vis = (e) => e.offsetParent; return { cuadros: V.querySelectorAll('.tb-kpi').length, filas: new Set([...l.querySelectorAll('.chip')].filter(vis).map(e => Math.round(e.getBoundingClientRect().top))).size, tabla: Math.round(t.top), pie: pie ? pie.getBoundingClientRect().top >= t.bottom - 1 : false }; }, f);
  ok(`${v}: sin cuadritos, filtros en una línea, la tabla arriba y el texto debajo`, !d.cuadros && d.filas === 1 && d.tabla < 230 && d.pie, JSON.stringify(d)); await foto('l-' + v);
}
for (const k of ['angulos', 'app']) { await p.evaluate((k) => eqVer(k), k); await p.waitForTimeout(700); await foto('l-equipo-' + k); ok(`equipo, ${k}: filtros en una línea`, await p.evaluate(() => new Set([...document.querySelectorAll('#view .tb-filtros .chip')].map(e => Math.round(e.getBoundingClientRect().top))).size === 1 && document.querySelector('#view table').getBoundingClientRect().top < 230)); }
await p.evaluate(() => eqVer('angulos')); await p.waitForTimeout(500); await p.locator('[data-lis-angulo="pago"]').click(); await p.waitForTimeout(300); ok('ángulos: con el orden, sigue en una línea', await p.evaluate(() => new Set([...document.querySelectorAll('#view .tb-filtros .chip')].map(e => Math.round(e.getBoundingClientRect().top))).size === 1)); await p.evaluate(() => { lisAngulo('todo'); eqVer('estado'); }); await p.waitForTimeout(400);
await p.setViewportSize({ width: 1600, height: 960 });
console.log('El menú marca dónde estás');
for (const v of await p.evaluate(() => [...document.querySelectorAll('.nav-item[data-view]')].filter(e => e.offsetParent).map(e => e.dataset.view))) {
  await p.evaluate((v) => document.querySelector(`.nav-item[data-view="${v}"]`).click(), v); await p.waitForTimeout(350);
  const on = await p.evaluate(() => [...document.querySelectorAll('.nav-item.active')].filter(e => e.offsetParent).map(e => e.dataset.view)); ok(v, on.length === 1 && on[0] === v, on);
}
ok('sin errores', !errores.length, errores); await ctx.close();
{ const { p, errores } = await abrir(390, 800); await p.evaluate(() => navigate('clientes')); await p.locator('[data-tb-tabla="cli"]').waitFor(); await p.waitForTimeout(500); ok('teléfono: la tabla se desliza dentro, la página no', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/cli-tel.png` }); ok('sin errores en teléfono', !errores.length, errores); }
console.log('Cuándo leyó cada cosa');
{
  const ev = (i, source, section_key, created_at) => ({ client_name: N[i], source, section_key, created_at });
  // El resumen del centro, sin ninguna fecha. En los registros: la misma pieza
  // dos veces (estrenó celular), una de noche, y varias subidas en el mismo minuto.
  const resumen = [[0, 'capsula', 'cap:ent-04-subir-peso'], [0, 'hub', 'programa'], [0, 'guia', 'como-leer-esta-guia'], [2, 'capsula', 'cap:ent-01-capacidades'], ...['programa', 'app', 'journey', 'faq'].map(k => [1, 'hub', k])].map(([i, source, section_key]) => ({ client_name: N[i], source, section_key }));
  const relleno = Array.from({ length: 2300 }, (_, n) => ev(5, 'podcast', 'pod:relleno-' + n, `2026-01-${String(1 + n % 28).padStart(2, '0')}T${String(n % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}:00+00:00`));
  const eventos = [...relleno, ev(0, 'capsula', 'cap:ent-04-subir-peso', '2026-11-11T02:10:00+00:00'), ev(0, 'capsula', 'cap:ent-04-subir-peso', '2026-12-20T15:00:00+00:00'), ev(0, 'hub', 'programa', '2025-12-03T18:05:00+00:00'),
    ...['programa', 'app', 'journey', 'faq'].map((k, n) => ev(1, 'hub', k, `2026-10-05T14:30:0${n}+00:00`)), ev(0, 'entrada', 'entrada', iso(1) + 'T15:00:00+00:00')];
  const centro = { zona: 'America/Bogota', resumen, eventos, pedidos: [] }, { p, errores } = await abrir(1440, 900, '', centro);
  await p.evaluate(() => navigate('aprendizaje')); await p.locator('[data-tb-tabla="ap"]').waitFor({ timeout: 15000 });
  const lee = (n) => p.evaluate(async (n) => { const l = await fetchLecturasCentro(n); return { todo: apLeidas(l).map(x => `${x.id}: ${apCuando(x).replace(/<[^>]+>/g, ' ').trim()}`), ultima: l.ultimaLectura }; }, n);
  const a = await lee(N[0]), b1 = await lee(N[1]), c = await lee(N[2]);
  ok('la primera vez, no la última que lo reenvió; lo de la noche, con el día de aquí y su hora', a.todo.some(x => /^ent-04-subir-peso: 10 de nov\s+9:10 p\. m\.$/.test(x)), a.todo);
  ok('de otro año, lo dice', a.todo.some(x => /^programa: 3 de dic de 2025\s+1:05 p\. m\.$/.test(x)), a.todo);
  ok('subidas juntas: «ese día o antes», sin una hora falsa', b1.todo.length === 4 && b1.todo.every(x => / 5 de oct o antes$/.test(x)), b1.todo);
  ok('si el centro de verdad no la tiene, «sin fecha»', a.todo.some(x => /: sin fecha$/.test(x)) && c.todo.every(x => /sin fecha$/.test(x)), [a.todo, c.todo]);
  ok('entrar al centro no cuenta como leer esta semana', a.ultima === '2026-11-10', a.ultima);
  ok('trae todas las páginas del registro', [0, 1000, 2000].every(n => centro.pedidos.includes(n)), centro.pedidos);
  await p.locator('[data-vi="ap:c0|capsula"]').hover(); await p.waitForTimeout(350); if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/fecha-1.png` });
  ok('en la ventana: día y hora', /10 de nov\s*9:10 p\. m\./.test(await p.locator('.vi').innerText().catch(() => '')) || /9:10 p\. m\./.test(await p.evaluate(() => document.body.innerText)), '');
  await p.mouse.move(5, 5); await p.evaluate(() => apAbrir('c0')); await p.waitForTimeout(400); if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/fecha-2.png` });
  ok('pieza por pieza, también', /10 de nov/.test(await p.locator('[data-ap-detalle="c0"]').innerText()));
  ok('sin errores (fechas)', !errores.length, errores);
}
await b.close(); servidor.close(); console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0);
