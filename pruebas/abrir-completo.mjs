// Abrir con mala conexión: si un archivo del CRM no llega, se carga de nuevo solo;
// si sigue sin llegar, lo dice con su botón. Nunca abre otra sección en silencio
// (así salió «Hoy» en vez de Toques). Y la rutina empezada sin terminar se ve.
//   TAILWIND_CSS=/ruta/tailwind.css node pruebas/abrir-completo.mjs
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
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let mal = 0; const ok = (n, c, x = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${n}${c ? '' : '  ' + (typeof x === 'string' ? x : JSON.stringify(x))}`); };
async function abrir(ancho, veces = 0, archivo = '/toques.js', antes = '') {
  const alto = 900; let van = 0;
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: Number(process.env.ESCALA || 1) }), p = await ctx.newPage(), errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await ctx.addInitScript(([t, a]) => { window.TABLAS_FALSAS = t; if (a) eval(a); }, [tablas(), antes]);
  const J = (x) => ({ contentType: 'application/json', body: JSON.stringify(x) });
  await p.route('**/*', (ruta) => {
    const u = ruta.request().url();
    if (u.startsWith(BASE + archivo + '?') && van < veces) { van++; return ruta.abort(); }
    if (u.startsWith(BASE)) return ruta.continue();
    if (u.includes('cdn.tailwindcss.com')) return ruta.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tailwind)};document.head.prepend(s);window.tailwind={config:{}};})();` });
    if (u.includes('supabase-js')) return ruta.fulfill({ contentType: 'text/javascript', body: falso });
    if (u.startsWith('https://mt.prueba/api/coach-auth')) return ruta.fulfill(J({ token: 't', expiresAt: Date.now() + 3600e3 }));
    if (u.startsWith('https://mt.prueba/api/coach-data')) return ruta.fulfill(J({ clients: [] }));
    if (u.includes('fonts.')) return ruta.abort();
    return ruta.fulfill(J(u.includes('/rest/v1/') ? [] : {}));
  });
  await p.goto(BASE + '/'); await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 }); if (letra) await p.addStyleTag({ content: letra }); await p.waitForTimeout(1500);
  return { ctx, p, errores, van: () => van };
}

const lista = (p) => p.waitForFunction(() => { const v = (document.querySelector('.nav-item.active') || { dataset: {} }).dataset.view; return v && v !== 'dashboard' && (document.querySelector('[data-tq-tabla], [data-falta-seccion]')); }, null, { timeout: 25000 }).catch(() => {});
const seccion = (p) => p.evaluate(() => ({ activa: (document.querySelector('.nav-item.active') || { dataset: {} }).dataset.view, tabla: !!document.querySelector('[data-tq-tabla]'), falta: !!document.querySelector('[data-falta-seccion]') }));
const uno = async (nom, veces, f, ...x) => { const a = await abrir(1300, veces, ...x); await f(a, nom); await a.ctx.close(); };
await Promise.all([
  uno('todo llega', 0, async ({ p, errores }) => { await lista(p); const s = await seccion(p); ok('abre en Toques', s.activa === 'toques' && s.tabla, s); ok('sin errores', !errores.length, errores); }),
  uno('un corte', 1, async ({ p, van }) => { await lista(p); const s = await seccion(p); ok('un archivo se cortó: se recarga solo y abre Toques', van() === 1 && s.activa === 'toques' && s.tabla && !s.falta, { ...s, van: van() }); }),
  uno('no llega nunca', 99, async ({ p, van }) => { await lista(p); const s = await seccion(p); ok('si no llega nunca, lo dice; no abre otra sección', van() === 3 && s.activa === 'toques' && s.falta && !s.tabla, { ...s, van: van() });
    await p.evaluate(() => rerenderView()); await p.waitForTimeout(500); ok('…y al repintar sigue diciéndolo', (await seccion(p)).falta); await p.evaluate(() => navigate('clientes')); await p.waitForTimeout(600); ok('…las demás abren bien', await p.evaluate(() => !!document.querySelector('#cli-matriz'))); }),
  uno('venía de Hoy', 0, async ({ p }) => { await lista(p); const s = await seccion(p); ok('aunque el navegador recordara «Hoy», abre Toques', s.activa === 'toques' && s.tabla, s); }, '/x', "sessionStorage.setItem('crm:vista', JSON.stringify({ vista: 'hoy', y: 0 }))"),
  uno('a medias', 0, async ({ p, errores }) => {
    const t = await p.evaluate(() => { const h = fmt.hoy(); TABLAS_FALSAS.rutinas.push({ id: 'r1', cliente_id: 'c0', fase_id: 'f1', nombre: 'Pull', dias_semana: ['L', 'M', 'X', 'J', 'V', 'S', 'D'], orden: 0, archivada: false }); TABLAS_FALSAS.fases.push({ id: 'f1', cliente_id: 'c0', nombre: 'Ciclo 1', fecha_inicio: evtSumarDias(h, -14), semanas: 4, estado: 'activa', visible_cliente: true, orden: 1 });
      TABLAS_FALSAS.sesiones.push({ id: 's1', cliente_id: 'c0', rutina_id: 'r1', fase_id: 'f1', fecha: h, estado: 'en_curso', created_at: h + 'T15:00:00Z', iniciada_en: h + 'T15:00:00Z' }); olvidarLecturas(); segIr('c0'); navigate('seguimiento'); });
    await p.locator('.se-medias').first().waitFor({ timeout: 12000 }).catch(() => {});
    const x = await p.locator('#view').innerText(); ok('la rutina empezada sin «Terminar» se ve en Seguimiento', await p.locator('.se-medias').count() > 0 && /empezó Pull/.test(x), x.slice(0, 500)); ok('sin errores', !errores.length, errores); }),
]);
await b.close(); servidor.close(); console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0);
