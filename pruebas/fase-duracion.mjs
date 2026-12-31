// Duración de un ciclo: inicio, semanas (con decimales) y fin conectados; lo que
// se guarda, el calendario que corta el día exacto, las pausas y sin la columna.
//   TAILWIND_CSS=… NODE_PATH=… node pruebas/fase-duracion.mjs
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
const fixture = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'arnes', 'asistencia-datos.json'), 'utf8'));

function tablas() {
  // Algunos con video de YouTube, para ver su foto en la rutina.
  fixture.ejercicios.forEach((e, k) => { if (k % 2 === 0) { e.video_fuente = 'youtube'; e.video_ref = 'dQw4w9WgXcQ'; } });
  const ej = new Map(fixture.ejercicios.map(e => [e.id, e]));
  // El Supabase falso no resuelve los joins: se dejan puestos en la fila.
  const re = fixture.rutina_ejercicios.map(x => ({ ...x, ejercicios: ej.get(x.ejercicio_id) }));
  const sl = fixture.series_log.map(x => ({ ...x, ejercicios: ej.get(x.ejercicio_id) && { nombre: ej.get(x.ejercicio_id).nombre, alias: ej.get(x.ejercicio_id).alias } }));
  const cliente = {
    id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', dias_entreno: ['L', 'X'], dias_entreno_cantidad: 2,
    objetivo: 'Ganar músculo', lugar_entreno: 'gym', monto: 280000, moneda: 'COP', dia_pago: 5, fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z',
  };
  // Lo que anotaste a mano en esas semanas (para ponerlo al lado de Trainerize).
  const seguimientos = ['2026-W37', '2026-W38', '2026-W39', '2026-W40'].map((semana, k) => ({
    id: 's' + k, user_id: 'coach-1', cliente_id: 'c0', semana, fecha: '2026-09-1' + k, fuerza_planeados: 5, fuerza_ejecutados: [4, 3, 5, 4][k], estado: 'hecho',
  }));
  return {
    clientes: [cliente], seguimientos, pagos: [], pendientes: [], mediciones_corporales: [],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    metas_historial: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
    fases: fixture.fases, rutinas: fixture.rutinas, rutina_ejercicios: re, rutina_bloques: fixture.rutina_bloques,
    sesiones: fixture.sesiones, series_log: sl, ejercicios: fixture.ejercicios, trainerize_resumen: fixture.trainerize_resumen,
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




const { ctx, p, errores } = await abrir(1400, 900);
await p.evaluate(() => { _ent.tab = 'clientes'; _ent.clienteId = 'c0'; return navigate('entrenamiento'); }); await p.waitForTimeout(900);
// Un ciclo con otro después, para probar cruces.
const F = await p.evaluate(async () => {
  const T = window.TABLAS_FALSAS.fases; const base = T.find(f => f.cliente_id === 'c0' && f.fecha_inicio) || T[0];
  const { data: a } = await sb.from('fases').insert({ ...base, id: 'dur-a', nombre: 'Ciclo A', fecha_inicio: '2027-02-01', semanas: 7, dias_semana: ['L', 'X'], estado: 'activa', visible_cliente: true }).select().single();
  await sb.from('fases').insert({ ...base, id: 'dur-b', nombre: 'Ciclo B', fecha_inicio: '2027-03-22', semanas: 4, estado: 'borrador', visible_cliente: false }).select().single();
  _ent.fasesCliente = await entDb.fases('c0');
  return a && a.id;
});
const v = (id) => p.locator('#' + id).inputValue();
const nota = async () => (await p.locator('#fa-nota').innerText()).replace(/\s+/g, ' ');
const abre = async () => { await p.evaluate(() => entEditarFase('dur-a')); await p.locator('#fa-dur').waitFor(); };
await abre();
ok('abre con sus 7 semanas y su fecha de fin', await v('fa-semanas') === '7' && await v('fa-fin') === '2027-03-21', `${await v('fa-semanas')} ${await v('fa-fin')}`);
await p.locator('#modal-box').screenshot({ path: path.join(CAPTURAS, 'fase-duracion-1.png') });
await p.fill('#fa-fin', '2027-03-17');
ok('mover el fin calcula las semanas, con decimales', await v('fa-semanas') === '6.4', await v('fa-semanas'));
ok('dice cuánto dura, qué día termina y que quedan días sin ciclo', /6 semanas y 3 días.*miércoles, 17 de marzo.*Quedan 4 días sin ciclo hasta Ciclo B/.test(await nota()), await nota());
await p.locator('#modal-box').screenshot({ path: path.join(CAPTURAS, 'fase-duracion-2.png') });
await p.fill('#fa-inicio', '2027-02-02');
ok('mover el inicio conserva la duración y corre el fin', await v('fa-fin') === '2027-03-18' && await v('fa-semanas') === '6.4', `${await v('fa-fin')} ${await v('fa-semanas')}`);
await p.fill('#fa-inicio', '2027-02-01'); await p.fill('#fa-semanas', '6.5');
ok('mover las semanas calcula el fin (6,5 = 46 días)', await v('fa-fin') === '2027-03-18', await v('fa-fin'));
await p.fill('#fa-semanas', '8');
ok('avisa si se cruza con el siguiente', /Ciclo B empieza antes/.test(await nota()), await nota());
await p.evaluate(() => { const f = document.querySelector('#fa-fin'); f.value = '2027-01-20'; f.dispatchEvent(new Event('change')); });
ok('un fin anterior al inicio se avisa', /después de la de inicio/.test(await nota()));
await p.getByRole('button', { name: 'Guardar' }).click(); await p.waitForTimeout(300);
ok('…y no se guarda', await p.locator('#fa-dur').count() === 1);
await p.fill('#fa-fin', '2027-03-17'); await p.getByRole('button', { name: 'Guardar' }).click(); await p.waitForTimeout(700);
let g = await p.evaluate(async () => (await sb.from('fases').select('*').eq('id', 'dur-a').single()).data);
ok('guarda 45 días y 7 semanas de calendario', g.duracion_dias === 45 && g.semanas === 7 && g.fecha_inicio === '2027-02-01', JSON.stringify([g.duracion_dias, g.semanas, g.fecha_inicio]));
ok('el ciclo termina ese día', await p.evaluate((f) => faseFin(f) === '2027-03-17' && entFechaFin(f) === '2027-03-17' && cicFin(f) === '2027-03-17' && smFin(f) === '2027-03-17', g));
const c = await p.evaluate((f) => ({ ev: evtFechasDe({ dias_semana: ['L', 'X', 'V'] }, f).slice(-3), ent: evtFechasDe({ dias_semana: ['L', 'X', 'V'] }, { ...f, duracion_dias: null }).slice(-1) }), g);
ok('el cardio de la semana cortada llega hasta el último día y no más', c.ev.join() === '2027-03-12,2027-03-15,2027-03-17' && c.ent[0] === '2027-03-19', JSON.stringify(c));
const r = await p.evaluate((f) => ({ mas: faseMasSemanas(f, 2), viejo: faseDias({ semanas: 9, duracion_dias: 45 }), sin: faseMasSemanas({ semanas: 4 }, 1) }), g);
ok('una pausa lo alarga sin perder los días sueltos', r.mas.semanas === 9 && r.mas.duracion_dias === 59, JSON.stringify(r));
ok('si los días no cuadran con las semanas, mandan las semanas', r.viejo === 63 && !('duracion_dias' in r.sin));
await abre(); ok('al volver a abrir sigue igual', await v('fa-semanas') === '6.4' && await v('fa-fin') === '2027-03-17');
await p.evaluate(() => closeModal());
await p.evaluate(() => entDuplicarCiclo('dur-a')); await p.locator('#dc-dur').waitFor();
ok('duplicar arranca al día siguiente y con la misma duración', await v('dc-inicio') === '2027-03-18' && await v('dc-semanas') === '6.4' && await v('dc-fin') === '2027-05-01', `${await v('dc-inicio')} ${await v('dc-fin')}`);
await p.locator('#modal-box').screenshot({ path: path.join(CAPTURAS, 'fase-duracion-3.png') });
await p.evaluate(() => closeModal());
// Sin haber corrido el SQL.
const sin = await p.evaluate(async () => {
  const de = sb.from.bind(sb), avisos = []; const t0 = window.toast; window.toast = (m) => avisos.push(m);
  sb.from = (t) => { const q = de(t); if (t !== 'fases') return q; const u = q.update.bind(q); q.update = (row) => 'duracion_dias' in row ? { eq: async () => ({ error: { message: "Could not find the 'duracion_dias' column of 'fases'" } }) } : u(row); return q; };
  const a = await entDb.actualizarFase('dur-a', { semanas: 6, duracion_dias: 42 }), b = await entDb.actualizarFase('dur-a', { semanas: 7, duracion_dias: 45 });
  sb.from = de; window.toast = t0; return { a, b, avisos };
});
ok('sin la columna: semanas completas sí se guardan, días sueltos avisan', sin.a === true && sin.b === false && /falta correr el SQL/.test(sin.avisos.join()), JSON.stringify(sin));
await p.setViewportSize({ width: 390, height: 800 }); await abre();
ok('en el teléfono cabe', await p.evaluate(() => { const m = document.querySelector('#fa-dur'); return m.scrollWidth <= m.clientWidth + 1; }));
await p.screenshot({ path: path.join(CAPTURAS, 'fase-duracion-tel.png') });
ok('sin errores', !errores.length, errores.join(' | '));
await b.close(); servidor.close();
console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0);
