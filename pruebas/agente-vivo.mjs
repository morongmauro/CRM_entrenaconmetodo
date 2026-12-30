// El agente responde EN VIVO: lo que se va escribiendo se ve al momento, no da
// una vuelta de más para repetir lo que entendió y recibe la semana del cliente
// con la pregunta. Y la respuesta en vivo arma los mismos bloques que la normal.
//   NODE_PATH=/ruta/node_modules TAILWIND_CSS=/ruta/tw.css node pruebas/agente-vivo.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'module';
const RAIZ = path.join(import.meta.dirname, '..');
let mal = 0;
const ok = (n, c, x = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${n}${c ? '' : '  ' + x}`); };
const ev = (o) => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
const sse = (bloques, stop, corta = false) => ev({ type: 'message_start', message: { model: 'claude-sonnet-5-5', content: [], usage: { input_tokens: 1200, cache_read_input_tokens: 900, output_tokens: 1 } } }) + ev({ type: 'ping' })
  + bloques.map((b, i) => {
    const ini = b.type === 'text' ? { type: 'text', text: '' } : b.type === 'tool_use' ? { ...b, input: {} } : b.type === 'thinking' ? { type: 'thinking', thinking: '', signature: '' } : b;
    const d = b.type === 'text' ? b.text.match(/.{1,9}/gsu).map(t => ({ type: 'text_delta', text: t })) : b.type === 'tool_use' ? JSON.stringify(b.input).match(/.{1,6}/gsu).map(t => ({ type: 'input_json_delta', partial_json: t }))
      : b.type === 'thinking' ? [{ type: 'thinking_delta', thinking: b.thinking }, { type: 'signature_delta', signature: b.signature }] : [];
    return ev({ type: 'content_block_start', index: i, content_block: ini }) + d.map(x => ev({ type: 'content_block_delta', index: i, delta: x })).join('') + ev({ type: 'content_block_stop', index: i });
  }).join('') + (corta ? '' : ev({ type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 80 } }) + ev({ type: 'message_stop' }));

// ── 1. Armar la respuesta, partida en pedazos de 7 bytes (corta tildes y líneas)
const fuente = fs.readFileSync(path.join(RAIZ, 'asistente.js'), 'utf8');
const enVivo = vm.runInNewContext(`${fuente.slice(fuente.indexOf('async function asisEnVivo'), fuente.indexOf('async function asisLlamar'))};asisEnVivo`, { TextDecoder, JSON, Object, Error });
const enPedazos = (t, n = 7) => { const b = new TextEncoder().encode(t); let i = 0; return { body: new ReadableStream({ pull(c) { if (i >= b.length) return c.close(); c.enqueue(b.slice(i, i += n)); } }) }; };
const PEDIDO = [{ type: 'thinking', thinking: 'Mover el Lower…', signature: 'firma+/=' }, { type: 'text', text: 'Entendí: el Lower pasa del miércoles al jueves, todas las semanas.' }, { type: 'tool_use', id: 't1', name: 'mover_en_calendario', input: { que: 'Lower', desde: 'miércoles', hasta: 'jueves' } }];
const vuelos = [];
let m = await enVivo(enPedazos(sse(PEDIDO, 'tool_use')), (x) => vuelos.push(x));
ok('arma los mismos bloques: pensamiento con su firma, texto y herramienta', JSON.stringify(m.content) === JSON.stringify(PEDIDO), JSON.stringify(m.content));
ok('con el motivo, el modelo y lo que costó', m.stop_reason === 'tool_use' && m.model === 'claude-sonnet-5-5' && m.usage.input_tokens === 1200 && m.usage.cache_read_input_tokens === 900 && m.usage.output_tokens === 80, JSON.stringify(m));
ok(`el texto llega por partes y la herramienta se avisa al empezar (${vuelos.length})`, vuelos.length > 5 && vuelos.some(v => v.herramienta === 'mover_en_calendario') && vuelos[0].texto.length < 12);
let e = await enVivo(enPedazos(sse(PEDIDO, 'tool_use', true)), () => {}).catch(x => x);
ok('si se corta a mitad, lo dice y no ejecuta nada', e instanceof Object && /se cortó/.test(e.message || ''));
e = await enVivo(enPedazos(sse([], 'x', true) + ev({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })), () => {}).catch(x => x);
ok('si la API se interrumpe, sale su error', /Overloaded/.test(e.message || ''));
m = await enVivo(enPedazos(sse([{ type: 'text', text: 'Hola ' }, { type: 'tool_use', id: 'x', name: 'ver_rutina', input: { a: 1 } }, { type: 'fallback', from: { model: 'claude-sonnet-5-5' }, to: { model: 'otro' } }, { type: 'text', text: 'sigo' }], 'end_turn')), () => {});
ok('si otro modelo toma la pregunta, sigue solo el texto de antes', JSON.stringify(m.content) === '[{"type":"text","text":"Hola "},{"type":"text","text":"sigo"}]' && m.model === 'otro', JSON.stringify(m));

// ── 2. El servidor
process.env.ANTHROPIC_API_KEY = 'prueba';
const { default: handler } = await import('../api/coach-ask.js');
const real = globalThis.fetch; let mandado = null;
globalThis.fetch = async (u, i) => { mandado = JSON.parse(i.body); return { ok: true, status: 200, body: enPedazos(sse(PEDIDO, 'tool_use'), 40).body, json: async () => ({ content: [], usage: {} }) }; };
const pedir = async (messages, stream) => { const cab = {}, trozos = []; let salida = null; const res = { status() { return this; }, setHeader(k, v) { cab[k] = v; }, flushHeaders() {}, write(x) { trozos.push(Buffer.from(x)); }, end() { return this; }, json(o) { salida = o; return this; } };
  await handler({ method: 'POST', headers: { host: 'crm.test', origin: 'https://crm.test', 'x-forwarded-for': `9.${Math.random()}` }, body: { messages, perfil: 'agente', nivel: 'rapido', stream } }, res); return { cab, cuerpo: Buffer.concat(trozos).toString(), salida }; };
let r = await pedir([{ role: 'user', content: 'mueve el Lower al jueves' }], true);
ok('el servidor la pasa tal cual va llegando', mandado.stream === true && /event-stream/.test(r.cab['Content-Type']) && r.cuerpo === sse(PEDIDO, 'tool_use'));
ok('y deja en caché lo ya conversado', mandado.messages[0].content[0].cache_control?.type === 'ephemeral');
const previos = [{ role: 'user', content: 'a' }, { role: 'assistant', content: PEDIDO }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '{}' }] }];
await pedir(previos, false);
ok('sin tocar los mensajes de antes, y una pestaña vieja sigue recibiendo la respuesta normal', !('stream' in mandado) && JSON.stringify(mandado.messages[1].content) === JSON.stringify(PEDIDO) && mandado.messages[2].content[0].cache_control && !previos[2].content[0].cache_control);
globalThis.fetch = real;

// ── 3. En la pantalla
let chromium; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.error('Falta playwright'); process.exit(2); }
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const PEDIDOS = [];
const TARDA = 500;
const srv = http.createServer(async (q, s) => {
  if (q.url.startsWith('/api/coach-ask')) {
    let c = ''; for await (const x of q) c += x; c = JSON.parse(c); PEDIDOS.push(c);
    const n = PEDIDOS.length, resp = n === 1 ? sse(PEDIDO, 'tool_use') : sse([{ type: 'text', text: 'Quedan dos cambios por confirmar.' }], 'end_turn');
    s.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const corte = Math.round(resp.length * 0.45); s.write(resp.slice(0, corte)); setTimeout(() => s.end(resp.slice(corte)), n === 1 ? TARDA : 0); return;
  }
  const p = path.join(RAIZ, q.url === '/' ? '/index.html' : decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!p.startsWith(RAIZ) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'Content-Type': TIPOS[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(s);
});
await new Promise(z => srv.listen(0, z));
const BASE = `http://127.0.0.1:${srv.address().port}`, tw = process.env.TAILWIND_CSS && fs.existsSync(process.env.TAILWIND_CSS) ? fs.readFileSync(process.env.TAILWIND_CSS, 'utf8') : '';
const falso = fs.readFileSync(path.join(RAIZ, 'pruebas/arnes/supabase-falso.js'), 'utf8');
const iso = (n) => { const d = new Date(); d.setUTCHours(12, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + n); return d.toISOString().slice(0, 10); };
const tablas = { clientes: [{ id: 'c0', user_id: 'coach-1', nombre: 'Ana Pérez', estado: 'activo', lesion_actual: 'Rodilla derecha' }], settings: [{ user_id: 'coach-1', usd_cop_rate: 4000 }],
  fases: [{ id: 'f1', user_id: 'coach-1', cliente_id: 'c0', nombre: 'Ciclo 19', fecha_inicio: iso(0), semanas: 6, estado: 'activa', orden: 1, dias_semana: ['L', 'X'], visible_cliente: true }],
  rutinas: [['r1', 'Push', 'L'], ['r2', 'Lower', 'X']].map(([id, nombre, d], i) => ({ id, fase_id: 'f1', cliente_id: 'c0', user_id: 'coach-1', nombre, dia_orden: i + 1, dias_semana: [d], archivada: false })),
  eventos: [{ id: 'e1', cliente_id: 'c0', fase_id: 'f1', tipo: 'actividad', titulo: 'Natación', dias_semana: ['S'], fecha: null, semanas: null }] };
['seguimientos', 'pagos', 'pendientes', 'rutina_ejercicios', 'rutina_bloques', 'sesiones', 'series_log', 'ejercicios', 'evento_registros', 'rutina_movimientos', 'rutina_extras', 'rutina_dias_quitados', 'notas_entreno', 'musculos', 'ia_uso'].forEach(t => { tablas[t] = []; });
const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1500, height: 950 } }), p = await ctx.newPage(), errores = [];
p.on('pageerror', x => errores.push(x.message)); p.on('dialog', d => d.accept());
await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; }, tablas);
await p.route('**/*', (z) => { const u = z.request().url(); if (u.startsWith(BASE)) return z.continue();
  if (u.includes('cdn.tailwindcss.com')) return z.fulfill({ contentType: 'text/javascript', body: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(tw)};document.head.prepend(s);window.tailwind={config:{}};})();` });
  if (u.includes('supabase-js')) return z.fulfill({ contentType: 'text/javascript', body: falso });
  return z.fulfill({ contentType: 'application/json', body: u.includes('/rest/v1/') ? '[]' : '{}' }); });
await p.goto(BASE + '/'); await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 }); await p.waitForTimeout(700);
await p.evaluate(() => { _ent.tab = 'clientes'; _ent.clienteId = 'c0'; _ent.subtab = 'calendario'; navigate('entrenamiento'); });
await p.waitForSelector('.ent-celda[data-fecha] [data-rutina]', { timeout: 15000 });
await p.evaluate(() => agAbrir(true)); await p.locator('#ag-input').fill('mueve el Lower del miércoles al jueves'); await p.keyboard.press('Enter');
const antes = await p.waitForFunction(() => /Entendí: el Low/.test(document.querySelector('#ag-hilo')?.innerText || '') && _ag.chat.trabajando, null, { timeout: 5000, polling: 20 }).then(() => true, () => false);
ok('se lee lo que entendió ANTES de que termine', antes);
await p.waitForFunction(() => !_ag.chat.trabajando, null, { timeout: 8000 });
const t = await p.evaluate(() => ({ lineas: _agp.lineas.map(l => l.descripcion), txt: document.querySelector('#ag-hilo').innerText, boton: document.querySelectorAll('#ag-panel [data-agp-confirmar]').length }));
ok('una sola vuelta deja el cambio preparado, con su explicación y su botón', PEDIDOS.length === 1 && t.lineas.join() === 'Mover Lower: miércoles → jueves' && (t.txt.match(/Entendí:/g) || []).length === 1 && t.boton === 1, JSON.stringify([PEDIDOS.length, t]));
const q1 = PEDIDOS[0].messages[0].content;
ok('la semana del cliente ya va con el pedido (rutinas, actividades y lesión)', PEDIDOS[0].stream === true && /SU SEMANA/.test(q1) && /Lower/.test(q1) && /Natación/.test(q1) && /Rodilla derecha/.test(q1), String(q1).slice(0, 300));
await p.locator('#ag-input').fill('¿cuántos cambios van?'); await p.keyboard.press('Enter');
await p.waitForFunction(() => /por confirmar\./.test(document.querySelector('#ag-hilo')?.innerText || '') && !_ag.chat.trabajando, null, { timeout: 8000 });
const roles = PEDIDOS[1].messages.map(x => x.role).join(), fin = PEDIDOS[1].messages.at(-1).content;
ok('la siguiente pregunta sigue la conversación, bien armada', roles === 'user,assistant,user' && fin[0].type === 'tool_result' && /cuántos cambios/.test(fin.at(-1).text) && !/SU SEMANA/.test(fin.at(-1).text), JSON.stringify([roles, fin]).slice(0, 400));
ok('sin errores', !errores.length, errores.join(' | '));
await b.close(); srv.close();
console.log(mal ? `\n${mal} falla(s)` : '\ntodo bien'); process.exit(mal ? 1 : 0);
