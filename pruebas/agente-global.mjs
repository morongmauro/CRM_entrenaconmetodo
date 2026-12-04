// Asistente → «Hacer cambios»: el agente para VARIOS clientes a la vez.
// «A Juan y a Ale déjales Rodilla Recovery como Plan B»: propone un cambio por
// cliente (con su nombre), nada se guarda hasta «Aplicar», y al aplicar queda
// en cada uno. El modelo se simula (la prueba no gasta).
//   TAILWIND_CSS=/ruta/tailwind.css node pruebas/agente-global.mjs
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

const HOY = new Date().toISOString().slice(0, 10);
function tablas() {
  const cli = (id, nombre) => ({ id, user_id: 'coach-1', nombre, estado: 'activo', fecha_inicio: '2026-01-05', created_at: '2026-01-01T00:00:00Z', lugar_entreno: 'gym' });
  const fase = (id, c) => ({ id, user_id: 'coach-1', cliente_id: c, nombre: 'Ciclo 5', semanas: 8, fecha_inicio: HOY, dias_semana: ['L', 'X', 'V'], orden: 1, estado: 'activa', visible_cliente: true });
  const rut = (id, f, c, nombre, dias, orden) => ({ id, user_id: 'coach-1', cliente_id: c, fase_id: f, nombre, dias_semana: dias, dia_orden: orden, archivada: false, respaldo: false, complementaria: false });
  return {
    clientes: [cli('c1', 'Juan Gómez'), cli('c2', 'Alejandra Ruiz'), cli('c3', 'Mauro Morón')],
    fases: [fase('f1', 'c1'), fase('f2', 'c2'), fase('f3', 'c3')],
    rutinas: [rut('r1', 'f1', 'c1', 'Full Body', ['L', 'X'], 1), rut('r2', 'f1', 'c1', 'Rodilla Recovery', ['V'], 2),
              rut('r3', 'f2', 'c2', 'Upper', ['L'], 1), rut('r4', 'f2', 'c2', 'Rodilla Recovery', ['X'], 2),
              rut('r5', 'f3', 'c3', 'Rodilla Recovery', ['V'], 1)],
    rutina_ejercicios: [], rutina_bloques: [], sesiones: [], series_log: [], ejercicios: [],
    seguimientos: [], pagos: [], pendientes: [], mediciones_corporales: [], metas_historial: [], nutricion_insights: [], ia_uso: [], push_pago_log: [],
    settings: [{ user_id: 'coach-1', usd_cop_rate: 4000, nombre_coach: 'Mauro' }],
    eventos: [], evento_registros: [], rutina_movimientos: [], rutina_extras: [], rutina_dias_quitados: [], actividades_catalogo: [],
    comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [],
  };
}

const PEDIDOS = [];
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
    if (u.includes('/api/coach-ask')) {
      const cuerpo = JSON.parse(ruta.request().postData() || '{}');
      PEDIDOS.push(cuerpo);
      const ult = cuerpo.messages[cuerpo.messages.length - 1];
      const yaHerramientas = Array.isArray(ult.content) && ult.content.some(x => x.type === 'tool_result');
      const r = yaHerramientas
        ? { content: [{ type: 'text', text: 'Listo, te dejé propuesto:\n- **Juan Gómez**: Rodilla Recovery como Plan B (sin días).\n- **Alejandra Ruiz**: Rodilla Recovery como Plan B (sin días).\nToca «Aplicar» para guardarlo.' }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 80 } }
        : { content: [
            { type: 'tool_use', id: 't1', name: 'editar_rutina', input: { nombre: 'Juan', rutina: 'Rodilla Recovery', respaldo: true } },
            { type: 'tool_use', id: 't2', name: 'editar_rutina', input: { nombre: 'Ale', rutina: 'Rodilla Recovery', respaldo: true } },
          ], stop_reason: 'tool_use', usage: { input_tokens: 1200, output_tokens: 90 } };
      return ruta.fulfill({ contentType: 'application/json', body: JSON.stringify(r) });
    }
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

{
  console.log('\nasistente · hacer cambios a varios clientes');
  const { ctx, p, errores } = await abrir(1440, 1000);
  await p.evaluate(() => document.querySelector('[data-pantalla-resumen]')?.remove());
  await p.evaluate(() => navigate('asistente'));
  await p.locator('[data-asis-modo="cambios"]').click();
  await p.locator('#rut-input').waitFor({ timeout: 10000 });
  ok('el Asistente tiene «Preguntar» y «Hacer cambios»', await p.locator('[data-asis-modo]').count() === 2 && await p.locator('[data-rut-global]').count() === 1);
  await p.fill('#rut-input', 'A Juan y a Ale déjales Rodilla Recovery como Plan B');
  await p.locator('#rut-panel button:has-text("Preguntar")').click();
  await p.waitForFunction(() => /Toca «Aplicar»/.test(document.querySelector('#rut-panel')?.innerText || ''), null, { timeout: 15000 });
  await p.waitForTimeout(400);
  const txt = (await p.locator('#rut-panel').innerText()).replace(/\s+/g, ' ');
  ok('le cuenta al modelo que está en el Asistente con varios clientes', /ASISTENTE GENERAL/.test(PEDIDOS[0].contexto.pantalla || ''), JSON.stringify(PEDIDOS[0].contexto));
  ok(`propone un cambio por cliente, cada uno con su nombre (${txt.slice(0, 200)})`, /Juan Gómez/.test(txt) && /Alejandra Ruiz/.test(txt) && !/Alejandra Ruiz · [^«]*de Juan Gómez/.test(txt) && (txt.match(/Rodilla Recovery/g) || []).length >= 2, txt);
  const antes = await p.evaluate(() => TABLAS_FALSAS.rutinas.filter(r => r.respaldo).length);
  ok('nada se guarda antes de «Aplicar»', antes === 0);
  if (process.env.FOTO) await p.screenshot({ path: path.join(CAPTURAS, 'agente-global.png'), fullPage: true });
  await p.locator('#rut-panel button:has-text("Aplicar")').first().click();
  await p.waitForTimeout(1500);
  const R = await p.evaluate(() => TABLAS_FALSAS.rutinas.map(r => ({ id: r.id, respaldo: r.respaldo, dias: r.dias_semana })));
  const de = (id) => R.find(x => x.id === id);
  ok('al aplicar: Juan y Ale quedan con Rodilla Recovery de Plan B, sin días', de('r2').respaldo === true && de('r4').respaldo === true && de('r2').dias.length === 0 && de('r4').dias.length === 0, JSON.stringify(R));
  ok('…y no toca a nadie más (Mauro sigue igual)', de('r5').respaldo === false);
  // Sin nombre, en el Asistente no adivina el cliente.
  const sinNombre = await p.evaluate(async () => (await RUT_HERRAMIENTAS.editar_rutina({ rutina: 'Upper', respaldo: true })).error || '');
  ok('sin nombre de cliente no adivina: pide el nombre', /pon el nombre del cliente/.test(sinNombre), sinNombre);
  ok('sin errores', errores.length === 0, errores.join(' | '));
  await ctx.close();
}
await b.close(); servidor.close();
console.log(mal ? `\n${mal} MAL` : '\ntodo bien');
process.exit(mal ? 1 : 0);
