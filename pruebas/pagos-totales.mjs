// Pagos: totales del mes en pesos (USD × tasa), también cuando el cobro no trae moneda.
// cliente, la gráfica por ejercicio (peso y reps de la mejor serie de cada
// sesión) y por patrón (Empuje, Tracción, Pierna: % de fuerza frente al
// inicio, semana a semana).
//
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tailwind.css node pruebas/progreso-fuerza.mjs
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

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const MES = iso(new Date());
function tablas() {
  const cli = (id, nombre, monto, moneda) => ({ id, user_id: 'coach-1', nombre, estado: 'activo', monto, moneda, dia_pago: 28, fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z' });
  return {
    clientes: [cli('a', 'Ana COP', 280000, 'COP'), cli('b', 'Beto USD', 100, 'USD'), cli('c', 'Carla USD', 50, 'USD')],
    pagos: [
      { id: 'p1', user_id: 'coach-1', cliente_id: 'a', mes: MES, monto: 280000, moneda: 'COP', pagado: true },
      // El cobro que genera el mes automático: sin moneda. Beto paga en USD.
      { id: 'p2', user_id: 'coach-1', cliente_id: 'b', mes: MES, monto: 100, moneda: null, pagado: false },
    ],
    seguimientos: [], pendientes: [], mediciones_corporales: [], metas_historial: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0;
const ok = (nombre, c, extra = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${nombre}${c ? '' : '  ' + extra}`); };
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
const errores = [];
p.on('pageerror', e => errores.push(e.message));
await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; }, tablas());
await p.route('**/*', (ruta) => {
  const u = ruta.request().url();
  if (u.startsWith(BASE)) return ruta.continue();
  if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
  if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
  if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) return ruta.continue().catch(() => ruta.abort());
  return ruta.fulfill({ status: 200, contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' });
});
await p.goto(BASE + '/');
await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 });
await p.waitForTimeout(600);
await p.evaluate(() => navigate('pagos'));
await p.locator('[data-pagos-fila="total"]').waitFor({ timeout: 15000 });
ok('Pagos abre en la tabla, y es la primera pestaña', (await p.locator('[data-pagos-totales]').count()) === 0 && /^Tabla 12 meses/.test(await p.locator('[data-pagos-vistas] button').first().innerText()) && await p.evaluate(() => _pagosView) === 'tabla');
// El orden, con la fecha de HOY en cualquier día del mes: quien debe primero
// (el más atrasado arriba), luego el que paga más pronto; en pausa y «no paga» al final.
const orden = await p.evaluate(async () => {
  const dias = {}, Real = Date, D0 = _pg.d, mes0 = fmt.mesActual;
  for (const f of ['2026-12-31', '2027-01-03', '2027-02-14']) {
    const mes = f.slice(0, 7), ant = pagSumarMes(mes, -1), hoy = +f.slice(8);
    window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [f + 'T10:00:00'])); } };
    const c = (id, dia_pago, extra = {}) => ({ id, nombre: id, estado: 'activo', dia_pago, dias_gracia: 0, moneda: 'COP', ...extra });
    const todos = [c('noPaga', 1, { sin_cobro: true }), c('pausa', 1, { estado: 'pausa' }), c('sinFecha', null), c('alDia', hoy), c('hoy', hoy), c('atrasado', 31), c('vencido', Math.max(1, hoy - 2)), c('manana', hoy === 31 ? 1 : hoy + 1)];
    const map = { atrasado: { [ant]: { monto: 5, pagado: false } }, alDia: { [mes]: { monto: 5, pagado: true } } }; if (hoy === 31) map.manana = { [mes]: { monto: 5, pagado: true } };
    _pg.d = { ...D0, map, mesActual: mes, meses: [ant] }; _pg.debe = {};
    dias[f] = todos.sort(pgOrdenFecha).map(x => x.id).join(' '); dias[f + ' texto'] = pgTocaHTML(todos.find(x => x.id === 'manana')).replace(/<[^>]+>/g, '');
  }
  window.Date = Real; _pg.d = D0; _pg.debe = {}; return dias;
});
ok('ordena por la fecha de hoy: atrasados, hoy, mañana…, y al final sin fecha, pausa y no paga', ['2026-12-31', '2027-01-03', '2027-02-14'].every(f => orden[f] === 'atrasado vencido hoy manana alDia sinFecha pausa noPaga') && /paga mañana$/i.test(orden['2026-12-31 texto']), JSON.stringify(orden));
await p.evaluate(() => switchPagView('cobrar'));
await p.locator('[data-pagos-totales]').waitFor({ timeout: 15000 });
await p.locator('[data-pagos-fila="total"]').waitFor({ timeout: 15000 });
// Carla no tenía cobro del mes: Pagos lo crea solo (sin preguntar) y se refresca.
await p.waitForFunction(() => TABLAS_FALSAS.pagos.some(x => x.cliente_id === 'c'), null, { timeout: 8000 }).catch(() => {});
await p.waitForTimeout(1500);
await p.locator('[data-pagos-fila="total"]').waitFor({ timeout: 15000 });
ok('cobros automáticos: el de Carla se creó solo (50 USD, sin pagar) y el pagado de Ana no se tocó',
  await p.evaluate(() => { const c = TABLAS_FALSAS.pagos.find(x => x.cliente_id === 'c'); const a = TABLAS_FALSAS.pagos.find(x => x.cliente_id === 'a'); return !!c && c.pagado === false && Number(c.monto) === 50 && a.pagado === true; }));
ok('la tira suma a todos los clientes que pagan, y el aro dice el mismo % que el dinero', await p.evaluate(() => { const t = [...document.querySelectorAll('[data-pagos-totales] [data-tira] b')].reduce((x, b) => x + Number(b.textContent), 0), de = Number(document.querySelector('[data-tira="pagaron"]').textContent.match(/de (\d+)/)[1]), D = _pg.d; return t === de && de > 0 && document.querySelector('[data-pagos-totales] .hj-aro text').textContent === `${Math.round(D.cobradoMes / D.totalMes * 100)} %`; }));
ok('cobros automáticos: ya no sale la tarjeta «Faltan los cobros»', (await p.locator('.card', { hasText: 'Faltan los cobros' }).count()) === 0 && (await p.locator('[data-pagos-sin-generar]').count()) === 0);
const num = (t) => Number(String(t).replace(/[^\d]/g, ''));
const r = await p.evaluate(() => ({
  total: document.querySelector('[data-pagos-total-mes]').textContent,
  cobrado: document.querySelector('[data-pagos-cobrado]').textContent,
  falta: document.querySelector('[data-pagos-falta]').textContent,
  filas: Object.fromEntries([...document.querySelectorAll('[data-pagos-fila]')].map(f => [f.dataset.pagosFila, [...f.querySelectorAll('td')].map(td => td.title || td.textContent.trim())])),
}));
// La tabla muestra 12 meses seguidos desde 2 meses atrás: el mes en curso es
// la 3.ª columna de meses (después del título).
// Las cifras van completas, sin abreviar.
ok('la tabla muestra la cifra completa: 280.000', (await p.locator('.pay-table tbody tr', { hasText: 'Ana COP' }).locator('.pay-paid').first().innerText()).trim() === '280.000');
const col = await p.evaluate((mes) => [...document.querySelectorAll('.pay-table thead th[data-pagos-mes]')].findIndex(th => th.dataset.pagosMes === mes) + 1, MES);
ok('tabla: 12 meses seguidos, con el mes en curso en la 3.ª columna', col === 3 && (await p.locator('.pay-table thead th[data-pagos-mes]').count()) === 12, String(col));
ok('Ya pagaron: 280.000', num(r.cobrado) === 280000, r.cobrado);
ok('Falta por pagar: Beto 100 USD × 4.000 + Carla 50 USD (sin cobro generado) × 4.000 = 600.000', num(r.falta) === 600000, r.falta);
ok('Total a recibir del mes: 880.000', num(r.total) === 880000, r.total);
ok('tabla, fila «Ya pagaron» del mes: 280.000', num(r.filas.pagado[col]) === 280000, JSON.stringify(r.filas.pagado));
ok('tabla, fila «Falta por pagar» del mes: Beto (USD sin moneda) + Carla (creado solo) = 600.000', num(r.filas.falta[col]) === 600000, JSON.stringify(r.filas.falta));
ok('tabla, fila «Total mes»: 880.000', num(r.filas.total[col]) === 880000, JSON.stringify(r.filas.total));
const fila = await p.evaluate(() => [...document.querySelectorAll('.pay-table tbody tr')].find(tr => tr.textContent.includes('Beto USD'))?.querySelector('.total-cell')?.title);
ok('total año de Beto (USD) en pesos: 400.000', num(fila) === 400000, fila);
await p.screenshot({ path: path.join(CAPTURAS, 'pagos-totales.png') });
await p.locator('.pay-table').screenshot({ path: path.join(CAPTURAS, 'pagos-totales-tabla.png') });
// El estado se cambia desde su etiqueta.
const filaBeto = () => p.locator('.pay-table tbody tr', { hasText: 'Beto USD' });
ok('estado: la etiqueta es un selector (Activo · En pausa · Finalizado)', (await filaBeto().locator('select[data-pagos-estado]').count()) === 1
  && (await filaBeto().locator('select[data-pagos-estado] option').allTextContents()).join(',') === 'Activo,En pausa,Finalizado');
const hoyISO = MES + '-' + String(new Date().getDate()).padStart(2, '0');
const sumar = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const cli = (txt) => p.evaluate(async (t) => { invalidarCache('clientes'); return (await db.clientes.list()).find(c => c.nombre.includes(t)); }, txt);
// 1. Pausa sin fecha: guarda los días que le faltaban para su corte.
await filaBeto().locator('select[data-pagos-estado]').selectOption('pausa');
await p.locator('[data-pp]').waitFor({ timeout: 5000 });
ok('pausa: pregunta qué pausa es (vacaciones con fechas o sin fecha)', (await p.locator('[data-pp-tipo]').count()) === 2);
await p.locator('[data-pp-tipo="sin_fecha"]').click();
const beto0 = await cli('Beto');
const corte0 = (() => { const dia = Number(beto0.dia_pago); const [y, m] = MES.split('-').map(Number); const ult = (yy, mm) => new Date(yy, mm, 0).getDate(); let c = `${MES}-${String(Math.min(dia, ult(y, m))).padStart(2, '0')}`; if (c < hoyISO) { const d = new Date(y, m, 1); const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; c = `${ym}-${String(Math.min(dia, ult(d.getFullYear(), d.getMonth() + 1))).padStart(2, '0')}`; } return c; })();
const rem0 = Math.round((Date.parse(corte0 + 'T12:00:00Z') - Date.parse(hoyISO + 'T12:00:00Z')) / 864e5);
const txtSF = (await p.locator('[data-pp-res]').innerText()).replace(/\s+/g, ' ');
ok(`pausa sin fecha: le faltan ${rem0} días para su corte`, txtSF.includes(`${rem0} día`), txtSF);
if (process.env.FOTOS) await p.screenshot({ path: path.join(CAPTURAS, 'pagos-pausa-sinfecha.png') });
await p.locator('[data-pp-confirmar]').click(); await p.waitForTimeout(800);
const beto1 = await cli('Beto');
ok('pausa sin fecha: queda «En pausa» con sus días guardados', beto1.estado === 'pausa' && beto1.pausa_info && beto1.pausa_info.remanentes === rem0 && beto1.pausa_info.desde === hoyISO, JSON.stringify(beto1.pausa_info));
// 2. Reactivar: corte = hoy + días que le faltaban.
await filaBeto().locator('select[data-pagos-estado]').selectOption('activo');
await p.locator('[data-pp-reactivar]').waitFor({ timeout: 5000 });
const txtR = (await p.locator('[data-pp-reactivar]').innerText()).replace(/\s+/g, ' ');
ok('reactivar: dice su nuevo corte (hoy + los días que le faltaban)', /nuevo corte/.test(txtR) && txtR.includes(`${rem0} días`), txtR);
await p.locator('[data-pp-reactivar-ok]').click(); await p.waitForTimeout(800);
const beto2 = await cli('Beto');
ok('reactivar: activo, sin pausa guardada y con su día de pago', beto2.estado === 'activo' && !beto2.pausa_info && Number(beto2.dia_pago) === Number(sumar(hoyISO, rem0).slice(8, 10)), JSON.stringify({ e: beto2.estado, d: beto2.dia_pago, i: beto2.pausa_info }));
// 3. Vacaciones con fechas: queda como pausa aprobada (la de la Bandeja).
const filaCarla = () => p.locator('.pay-table tbody tr', { hasText: 'Carla USD' });
await filaCarla().locator('select[data-pagos-estado]').selectOption('pausa');
await p.locator('[data-pp]').waitFor({ timeout: 5000 });
for (let k = 0; k < 9; k++) await p.locator('[data-pp] .pp-dias button[aria-label="Un día más"]').click();
const txtV = (await p.locator('[data-pp-res]').innerText()).replace(/\s+/g, ' ');
ok('vacaciones: 16 días, dice cuándo retoma', (await p.locator('[data-pp-dias]').innerText()) === '16' && /retoma/.test(txtV), txtV);
if (process.env.FOTOS) await p.screenshot({ path: path.join(CAPTURAS, 'pagos-pausa-vacaciones.png') });
await p.locator('[data-pp-confirmar]').click(); await p.waitForTimeout(1500);
const aus = await p.evaluate(async () => { const { data } = await sb.from('ausencias').select('*'); return data; });
const av = (aus || []).find(a => a.motivo === 'vacaciones');
ok('vacaciones: queda como pausa aprobada de 16 días, y Carla sigue activa', av && av.pausa === 'aprobada' && av.origen === 'coach' && av.hasta === sumar(av.desde, 15) && (await cli('Carla')).estado === 'activo', JSON.stringify(av));
await p.waitForSelector('[data-pagos-corte-cambio]', { timeout: 6000 }).catch(() => {});
const diaCarla = await filaCarla().locator('[data-pagos-dia]').innerText();
ok('pagos: debajo del día sale su corte viejo → nuevo', (await filaCarla().locator('[data-pagos-corte-cambio] s').count()) === 1 && /antes[\s\S]*nuevo/.test(diaCarla), diaCarla);
const selCarla = filaCarla().locator('select[data-pagos-estado]');
const txtSelCarla = await selCarla.evaluate(s => s.options[s.selectedIndex].text);
ok('vacaciones hoy: su etiqueta dice «En pausa · vuelve …» (sin cambiar su estado)', /^En pausa · vuelve /.test(txtSelCarla) && (await selCarla.getAttribute('data-pausa-hoy')) === 'aprobada' && (await cli('Carla')).estado === 'activo', txtSelCarla);
// Una pausa pedida por el cliente que aún no apruebas: «Pausa por aprobar».
await p.evaluate(async (hoy) => {
  const ana = TABLAS_FALSAS.clientes.find(c => c.nombre === 'Ana COP');
  TABLAS_FALSAS.ausencias.push({ id: 'aus-ana', cliente_id: ana.id, motivo: 'viaje', desde: hoy, hasta: hoy, pausa: 'pendiente', origen: 'cliente', anulada_en: null });
  await routes.pagos();
}, hoyISO);
await p.waitForSelector('[data-pausa-ir]', { timeout: 6000 }).catch(() => {});
const filaAna = () => p.locator('.pay-table tbody tr', { hasText: 'Ana COP' });
ok('pausa pedida: dice «Pausa por aprobar» y lleva a la Bandeja', (await filaAna().locator('select[data-pagos-estado]').evaluate(s => s.options[s.selectedIndex].text)) === 'Pausa por aprobar' && (await filaAna().locator('[data-pausa-ir]').count()) === 1);
await p.locator('.pay-table').screenshot({ path: path.join(CAPTURAS, 'pagos-estado.png') });
// «No generan pagos»: se marcan abajo y salen de la tabla y de los totales.
ok('no generan pagos: la tarjeta sale debajo de la tabla', (await p.locator('[data-sin-cobro]').count()) === 1);
await p.locator('[data-sin-cobro-elegir]').click();
await p.locator('[data-sc-lista]').waitFor({ timeout: 5000 });
await p.locator('[data-sc-fila="beto usd"] input').check();
await p.locator('[data-sc-guardar]').click();
await p.waitForTimeout(1500);
await p.waitForSelector('[data-sin-cobro]', { timeout: 6000 }).catch(() => {});
const filaB = p.locator('.pay-table tbody tr[data-pagos-nopaga]', { hasText: 'Beto USD' });
ok('no generan pagos: Beto queda marcado y sigue en la tabla, al final, con la raya y «No paga»', (await cli('Beto')).sin_cobro === true && (await filaB.count()) === 1
  && (await filaB.locator('td.pay-nopaga').count()) >= 10 && /No paga/.test(await filaB.innerText())
  && (await p.locator('.pay-table tbody tr[data-pagos-nopaga]').evaluate(tr => !tr.nextElementSibling || !tr.nextElementSibling.querySelector('[data-pagos-estado]'))), await filaB.innerText().catch(() => ''));
await p.locator('.pay-table').screenshot({ path: path.join(CAPTURAS, 'pagos-sin-cobro.png') }).catch(() => {});
await p.locator('[data-sin-cobro-elegir]').click();
await p.locator('[data-sc-lista]').waitFor({ timeout: 5000 });
if (process.env.FOTOS) await p.screenshot({ path: path.join(CAPTURAS, 'pagos-sin-cobro-elegir.png') });
await p.locator('[data-sc-fila="beto usd"] input').uncheck();
await p.locator('[data-sc-guardar]').click();
await p.waitForTimeout(1500);
ok('no generan pagos: al quitarlo vuelve normal (sin raya)', (await cli('Beto')).sin_cobro === false && (await p.locator('.pay-table tbody tr[data-pagos-nopaga]').count()) === 0 && (await p.locator('.pay-table tbody tr', { hasText: 'Beto USD' }).count()) === 1);
// Correr los meses
const primero = () => p.locator('.pay-table thead th[data-pagos-mes]').first().getAttribute('data-pagos-mes');
const antes = await primero();
await p.locator('[data-pagos-rango] button[title="3 meses adelante"]').click(); await p.waitForTimeout(500);
const despues = await primero();
ok('meses: › corre la tabla 3 meses (y cruza de año)', despues > antes && (await p.locator('[data-pagos-rango] button', { hasText: 'Hoy' }).count()) === 1, `${antes} → ${despues}`);
// Historial del aviso de pago: se abre desde «En su app».
await p.evaluate((mes) => {
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  TABLAS_FALSAS.aviso_pago_vistas = [
    { cliente_id: 'b', que: 'aviso', donde: 'dash', visto_at: d(-9) + 'T12:40:00Z' },
    { cliente_id: 'b', que: 'aviso', donde: 'entreno', visto_at: d(-6) + 'T23:10:00Z' },
    { cliente_id: 'b', que: 'bloqueo', donde: 'app', visto_at: d(-1) + 'T11:30:00Z' },
  ];
  TABLAS_FALSAS.push_pago_log = [{ creado_en: d(-5) + 'T15:00:00Z', enviados: 1, destinatarios: ['Beto USD'] }];
  _avisosApp = _avisosApp || {};
  _avisosApp['Beto USD'] = { due: true, meses: [mes], monto: 100, monto_total: 100, aviso_desde: d(-10), bloqueo_desde: d(-2), bloqueo: true, dias_gracia: 8, dias_vencido: 10, visto: d(-1) + 'T11:30:00Z' };
  return verHistorialAviso('b');
}, MES);
await p.locator('[data-historial-aviso]').waitFor({ timeout: 8000 });
const hist = (await p.locator('[data-historial-aviso]').innerText()).replace(/\s+/g, ' ');
ok('historial: vio el aviso 2 veces antes del bloqueo y 1 vez el bloqueo', /2 veces vio el aviso antes del bloqueo/.test(hist) && /1 vez vio el bloqueo/.test(hist), hist.slice(0, 300));
ok('historial: dice dónde lo vio, el recordatorio enviado y el bloqueo', /en el Dash/.test(hist) && /en Entrenamiento/.test(hist) && /Le enviaste un recordatorio/.test(hist) && /Se bloqueó su app/.test(hist) && /Le empezó a salir el aviso/.test(hist), hist);
await p.locator('#modal-content, .modal-content, [role="dialog"]').first().screenshot({ path: path.join(path.dirname(new URL(import.meta.url).pathname), 'capturas', 'pagos-historial-aviso.png') }).catch(() => {});
await p.evaluate(() => closeModal());

ok('sin errores', errores.length === 0, errores.join(' | '));
await b.close(); servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
