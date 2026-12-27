// Pausa del plan: el cliente la pide en su app (7 días o más) y el coach la
// aprueba en la Bandeja; se corren su ciclo, los ciclos siguientes y su fecha
// de corte (si cruza de mes, el mes que queda vacío va en $0).
//
//   TAILWIND_CSS=estilos-tailwind.css node pruebas/pausa-plan.mjs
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

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const HOY = iso(new Date());
const mas = (f, n) => { const [y, m, d] = f.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() + n); return iso(x); };
const LETRA = (f) => ['L', 'M', 'X', 'J', 'V', 'S', 'D'][(new Date(f + 'T12:00:00').getDay() + 6) % 7];


// Cuatro clientes, cada uno con un caso:
//   Ana (c0): entrena bien, usa la app, medida hace 10 días y meta al día. Dejó una nota al terminar.
//   Carlos (c1): 6 días sin nada y una nota «me duele la rodilla» → Intervenir.
//   Lucía (c2): entrenaba sus 3 días y las 2 últimas semanas nada → Intervenir (2 semanas bajando).
//   Marta (c4): entrena bien, usa la app, al día → Va bien.
// Marta (c4) pide pausar su plan 14 días (de hoy+10 a hoy+23). Su día de pago
// es el del corte que cae dentro de la pausa, para que el corte se corra.
const DIA_PAGO = Number(mas(HOY, 15).slice(8, 10));
function tablas() {
  const cli = (id, nombre, inicio, extra = {}) => ({ id, user_id: 'coach-1', nombre, estado: 'activo', fecha_inicio: inicio, telefono: '+57 300 000 0000', created_at: '2026-01-01T00:00:00Z', meta_calorias: 2000, meta_calculada_en: mas(HOY, -5) + 'T10:00:00Z', ...extra });
  const clientes = [
    cli('c0', 'Ana Pérez', mas(HOY, -270), { mealtracker_id: '11111111-1111-1111-1111-111111111111' }),
    cli('c1', 'Carlos Ruiz', mas(HOY, -40)),
    cli('c2', 'Lucía Gómez', mas(HOY, -150)),
    cli('c4', 'Marta Díaz', mas(HOY, -120), { dia_pago: DIA_PAGO, moneda: 'COP' }),
    cli('c3', 'Pedro Viejo', mas(HOY, -200), { estado: 'inactivo' }),
    cli('c5', 'Pablo Ríos', mas(HOY, -150)),
  ];
  const fase = (id, c) => ({ id, user_id: 'coach-1', cliente_id: c, nombre: 'Ciclo', semanas: 16, fecha_inicio: mas(HOY, -60), dias_semana: ['L', 'X', 'V'], orden: 1, estado: 'activa', visible_cliente: true });
  const sesiones = [];
  const lunes = mas(HOY, -((new Date(HOY + 'T12:00:00').getDay() + 6) % 7));
  for (let k = 0; k < 56; k++) {
    const f = mas(HOY, -k);
    if (!['L', 'X', 'V'].includes(LETRA(f))) continue;
    sesiones.push({ id: `a${k}`, cliente_id: 'c0', rutina_id: 'r1', fecha: f, estado: 'completada', origen: 'cliente', notas_cliente: k === Math.min(...[0, 1, 2, 3, 4].filter(x => ['L', 'X', 'V'].includes(LETRA(mas(HOY, -x))))) ? 'Hoy me sentí con mucha energía' : null });
    sesiones.push({ id: `m${k}`, cliente_id: 'c4', rutina_id: 'r1', fecha: f, estado: 'completada', origen: 'cliente' });
    if (k >= 6) sesiones.push({ id: `b${k}`, cliente_id: 'c1', rutina_id: 'r1', fecha: f, estado: 'completada', origen: 'cliente' });
    if (f < mas(lunes, -14)) sesiones.push({ id: `l${k}`, cliente_id: 'c2', rutina_id: 'r1', fecha: f, estado: 'completada', origen: 'cliente' });
  }
  const med = (id, c) => ({ id, cliente_id: c, fecha: mas(HOY, -10), peso: 70, grasa_pct: 20 });
  // Pablo: entrenaba bien y hace 10 días no (está de viaje: lo marcó en su app).
  for (let k = 10; k < 56; k++) { const f = mas(HOY, -k); if (['L', 'X', 'V'].includes(LETRA(f))) sesiones.push({ id: `p${k}`, cliente_id: 'c5', rutina_id: 'r1', fecha: f, estado: 'completada', origen: 'cliente' }); }
  return {
    clientes, fases: [fase('f0', 'c0'), fase('f1', 'c1'), fase('f2', 'c2'), { ...fase('f4', 'c4'), nombre: 'Ciclo 7' }, { ...fase('f4b', 'c4'), nombre: 'Ciclo 8', fecha_inicio: mas(HOY, 52), orden: 2, estado: 'planeada' }, fase('f5', 'c5')], sesiones,
    ausencias: [
      { id: 'pz', user_id: 'coach-1', cliente_id: 'c4', desde: mas(HOY, 10), hasta: mas(HOY, 23), motivo: 'viaje', nota: 'Me voy de viaje con la familia', origen: 'cliente', vista_en: mas(HOY, -1) + 'T10:00:00Z', anulada_en: null, pausa: 'pendiente', pausa_dias: 14, created_at: HOY + 'T09:00:00Z', updated_at: HOY + 'T09:00:00Z' },
      { id: 'a1', user_id: 'coach-1', cliente_id: 'c5', desde: mas(HOY, -9), hasta: mas(HOY, 4), motivo: 'viaje', nota: 'Me voy a Cartagena con la familia', origen: 'cliente', vista_en: null, anulada_en: null, created_at: mas(HOY, -9) + 'T10:00:00Z', updated_at: mas(HOY, -9) + 'T10:00:00Z' }],
    bienestar: [[-42, 4, 4, 3], [-28, 5, 4, 3], [-14, 3, 4, 3], [-1, 2, 3, 3]].map(([d, s, e, t], i) => ({ id: `b${i}`, user_id: 'coach-1', cliente_id: 'c0', fecha: mas(HOY, d), sueno: s, energia: e, estres: t })),
    rutinas: [{ id: 'r1', nombre: 'Tren superior' }],
    notas_entreno: [{ id: 'n1', cliente_id: 'c1', fecha: mas(HOY, -1), created_at: mas(HOY, -1) + 'T10:00:00Z', texto: 'Me duele la rodilla al bajar en la sentadilla', leida_en: null }],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro', mealtracker_app_url: 'https://mt.prueba', mealtracker_coach_password: 'x' }],
    seguimientos: [], seguimiento_mensajes: [], seguimiento_pedidos: [], pagos: [], pendientes: [],
    mediciones_corporales: [med('md0', 'c0'), med('md1', 'c1'), med('md2', 'c2'), med('md4', 'c4'), med('md5', 'c5')],
    encuesta_app: [], metas_historial: [], ia_uso: [], push_pago_log: [],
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
    { user_id: '55555555-5555-5555-5555-555555555555', name: 'Pablo Ríos', last_active: mas(HOY, -9), day_scores: {}, recent_days: {}, recetas_registradas: [], menus_creados: 0, favoritos: 0 },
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
  await ctx.addInitScript(([t, on]) => { window.TABLAS_FALSAS = t; if (on) localStorage.setItem('crm:prueba', '1'); }, [tablas(), prueba]);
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


const fin = (f) => mas(f.fecha_inicio, f.semanas * 7 - 1);
{
  console.log('\npausa del plan');
  const { ctx, p, errores } = await abrir(1440, 1000, false);
  await p.evaluate(() => document.querySelector('[data-pantalla-resumen]')?.remove());
  await p.evaluate(() => navigate('bandeja'));
  // La pausa es una fila de «Lo que te espera»; al tocarla, su detalle dice qué cambiaría.
  await p.locator('[data-bdj-pausas] .hj-row').first().click({ timeout: 15000 });
  await p.locator('[data-pausa-impacto]').first().waitFor({ timeout: 15000 });
  await p.waitForFunction(() => document.querySelector('[data-pausa-aprobar]'), null, { timeout: 15000 });
  const t = (await p.locator('[data-bdj-det]', { has: p.locator('[data-pausa-impacto="pz"]') }).innerText()).replace(/\s+/g, ' ');
  ok(`la Bandeja muestra «Pide pausar su plan · Viaje · 14 días» (${t.slice(0, 90)})`, /Pide pausar su plan · Viaje · 14 días/.test(t), t);
  ok('…con lo que cambiaría: su ciclo +2 semanas, el siguiente se corre, y su fecha de corte', /Ciclo 7: termina el/.test(t) && /\+2 semanas/.test(t) && /Ciclo 8/.test(t) && /Su fecha de corte/i.test(t), t);
  ok('…sin el botón «Listo» (hay que decidir)', await p.locator('[data-bdj-det]', { has: p.locator('[data-pausa-impacto="pz"]') }).getByRole('button', { name: 'Listo' }).count() === 0);
  if (process.env.FOTO) await p.locator('[data-bdj-det]', { has: p.locator('[data-pausa-impacto="pz"]') }).screenshot({ path: path.join(import.meta.dirname, 'capturas', 'pausa-bandeja.png') });
  const antes = await p.evaluate(() => JSON.parse(JSON.stringify({ f: TABLAS_FALSAS.fases.filter(x => x.cliente_id === 'c4'), c: TABLAS_FALSAS.clientes.find(x => x.id === 'c4') })));
  await p.locator('[data-pausa-impacto="pz"] [data-pausa-aprobar]').click();
  await p.waitForTimeout(2500);
  const T = await p.evaluate(() => JSON.parse(JSON.stringify({ f: TABLAS_FALSAS.fases.filter(x => x.cliente_id === 'c4'), c: TABLAS_FALSAS.clientes.find(x => x.id === 'c4'), a: TABLAS_FALSAS.ausencias.find(x => x.id === 'pz'), pagos: TABLAS_FALSAS.pagos.filter(x => x.cliente_id === 'c4') })));
  const f4 = T.f.find(x => x.id === 'f4'), f4b = T.f.find(x => x.id === 'f4b'), f4a = antes.f.find(x => x.id === 'f4'), f4ba = antes.f.find(x => x.id === 'f4b');
  ok(`aprobar: su ciclo se alarga 2 semanas (${f4a.semanas} → ${f4.semanas})`, f4.semanas === f4a.semanas + 2);
  ok(`…y el ciclo siguiente se corre 14 días (${f4ba.fecha_inicio} → ${f4b.fecha_inicio})`, f4b.fecha_inicio === mas(f4ba.fecha_inicio, 14));
  const corte = mas(HOY, 15), nuevo = mas(corte, 14);
  ok(`…su fecha de corte se corre 14 días (día ${DIA_PAGO} → ${T.c.dia_pago}; ${corte} → ${nuevo})`, T.c.dia_pago === Number(nuevo.slice(8, 10)));
  const cruza = nuevo.slice(0, 7) !== corte.slice(0, 7);
  ok(cruza ? `…cruza de mes: ${corte.slice(0, 7)} queda en $0 por la pausa` : '…no cruza de mes: ningún cobro se toca',
    cruza ? T.pagos.some(x => x.mes === corte.slice(0, 7) && Number(x.monto) === 0 && x.pagado === true) : T.pagos.length === 0, JSON.stringify(T.pagos));
  ok('…la ausencia queda «aprobada» con lo que se movió', T.a.pausa === 'aprobada' && T.a.pausa_cambios && T.a.pausa_cambios.ciclo.fin_nuevo === mas(fin(f4a), 14) && T.a.pausa_cambios.pago.corte_nuevo === nuevo, JSON.stringify(T.a.pausa_cambios));
  ok('…y deja de salir en la Bandeja', await p.locator('[data-pausa-impacto="pz"]').count() === 0 && await p.locator('[data-bdj-pausas]').count() === 0);
  ok('sin errores', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
await b.close(); servidor.close();
console.log(mal ? `\n${mal} falla(s)` : '\ntodo bien');
process.exit(mal ? 1 : 0);
