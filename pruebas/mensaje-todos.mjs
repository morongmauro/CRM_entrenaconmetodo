// Bandeja › Escribir mensaje › «Todos los activos»: el nombre de cada quien, la
// línea personal, confirmar antes de enviar, y no repetirle a quien ya le llegó.
//   TAILWIND_CSS=… NODE_PATH=… node pruebas/mensaje-todos.mjs
import fs from 'node:fs'; import path from 'node:path';
const src = fs.readFileSync(path.join(import.meta.dirname, 'seguimiento-pestanas.mjs'), 'utf8');
const corte = src.search(/\n(for \(const|\{\n|const \{ ctx)/), base = src.slice(0, corte < 0 ? undefined : corte);
const tmp = path.join(import.meta.dirname, '_mensaje-todos-tmp.mjs');
fs.writeFileSync(tmp, base + `
fs.rmSync(import.meta.filename, { force: true });
const MSJ = '{nombre}, gracias por este año.\\n\\nCada día que cumpliste sin tener ganas cuenta más que cualquier récord.\\n\\nEn 2027 seguimos. Disfruta con los tuyos. ¡Feliz año!';
for (const [ancho, alto] of [[1440, 900], [390, 844]]) {
  console.log('\\n' + ancho);
  const { ctx, p, errores = [] } = await abrir(ancho, alto);
  await p.evaluate(() => { window.PUSH = []; window.mtApiPost = mtApiPost = async (u, b) => { window.PUSH.push(b); return { ok: true }; };
    const c = TABLAS_FALSAS.clientes; c.push({ ...c[0], id: 'cx', nombre: 'Juan Sebastián Ejemplo', estado: 'activo', mealtracker_id: null }, { ...c[0], id: 'cy', nombre: 'Zoe Inactiva', estado: 'inactivo', mealtracker_id: null });
    if (typeof invalidarCache === 'function') invalidarCache('clientes'); TABLAS_FALSAS.respuestas_coach = []; return msjAbrir(); });
  await p.locator('#mj-cliente').selectOption('todos'); await p.locator('[data-td-fila]').first().waitFor();
  const act = await p.evaluate(() => TABLAS_FALSAS.clientes.filter(c => c.estado === 'activo').length);
  ok('salen todos los activos y ningún inactivo', (await p.locator('[data-td-fila]').count()) === act && !(await p.locator('[data-td-fila="cy"]').count()), String(act));
  await p.locator('#mj-texto').fill(MSJ);
  await p.locator('[data-td-fila="cx"] [data-td-como]').fill('Juan Sebas');
  await p.locator('[data-td-fila="cx"] [data-td-suyo]').fill('Tu primera dominada fue de lo mejor de este año.');
  const v = await p.locator('#ns-asi').innerText();
  ok('«Así le llega» cambia con la persona: su nombre y su línea, antes de la despedida', v.startsWith('Juan Sebas, gracias por este año.') && v.indexOf('dominada') > v.indexOf('récord') && v.indexOf('dominada') < v.indexOf('2027'), v);
  await p.locator('[data-td-fila="c1"] input[type=checkbox]').uncheck();
  ok('quitar a alguien cambia la cuenta', (await p.locator('[data-mj-enviar]').innerText()) === 'Enviar a ' + (act - 1));
  await p.locator('[data-td-fila="cx"] [data-td-suyo]').focus();
  await p.screenshot({ path: path.join(CAPTURAS, 'todos-1-' + ancho + '.png') });
  ok('sin desbordarse de lado', await p.evaluate(() => { const m = document.getElementById('modal-box'); return m.scrollWidth <= m.clientWidth + 1; }));
  await p.locator('[data-mj-enviar]').click();
  ok('antes de enviar pide confirmar a cuántos', (await p.evaluate(() => TABLAS_FALSAS.respuestas_coach.length)) === 0 && /Les llega ahora a/.test(await p.locator('[data-td-seguro]').innerText()));
  await p.screenshot({ path: path.join(CAPTURAS, 'todos-2-' + ancho + '.png') });
  await p.getByRole('button', { name: 'Volver', exact: true }).click();
  ok('«Volver» no envía y conserva todo', (await p.locator('#mj-texto').inputValue()) === MSJ && (await p.locator('[data-td-fila="cx"] [data-td-suyo]').inputValue()).startsWith('Tu primera') && (await p.locator('[data-mj-enviar]').innerText()) === 'Enviar a ' + (act - 1));
  // A uno no se le puede guardar.
  await p.evaluate(() => { const de = sb.from.bind(sb); window.__de = de; sb.from = (t) => { const q = de(t); if (t === 'respuestas_coach') { const i = q.insert; q.insert = (f) => (f.cliente_id === 'cx' ? Promise.resolve({ data: null, error: { message: 'red' } }) : i(f)); } return q; }; });
  await p.locator('[data-mj-enviar]').click(); await p.locator('[data-td-si]').click(); await p.locator('[data-td-aviso]:not([hidden])').waitFor({ timeout: 8000 });
  ok('si a alguien no le llegó, dice a quién y la ventana sigue abierta', /Juan Sebastián Ejemplo/.test(await p.locator('[data-td-aviso]').innerText()) && (await p.evaluate(() => TABLAS_FALSAS.respuestas_coach.length)) === act - 2);
  await p.evaluate(() => { sb.from = window.__de; });
  await p.locator('[data-mj-enviar]').click(); await p.locator('[data-td-si]').dblclick(); await p.waitForTimeout(1200);
  const q = await p.evaluate(() => [TABLAS_FALSAS.respuestas_coach, window.PUSH]);
  ok('al repetir, solo a quien le faltaba: uno por persona', q[0].length === act - 1 && new Set(q[0].map(x => x.cliente_id)).size === act - 1 && !q[0].some(x => x.cliente_id === 'c1'), JSON.stringify(q[0].map(x => x.cliente_id)));
  ok('cada quien con su nombre, como mensaje tuyo, y con aviso', q[0].every(x => x.contexto === 'Mensaje' && !/nombre\\}/.test(x.texto)) && q[0].find(x => x.cliente_id === 'c0').texto.startsWith('Ana, gracias') && q[1].length === act - 1, JSON.stringify(q[0][0]));
  ok('la ventana se cierra sola', await p.evaluate(() => document.getElementById('modal').classList.contains('hidden')));
  ok('sin errores', !errores.length, errores.join(' | '));
  await ctx.close();
}
await b.close(); servidor.close(); console.log(mal ? mal + ' MAL' : 'todo bien'); process.exit(mal ? 1 : 0);
`);
try { await import(tmp); } finally { fs.rmSync(tmp, { force: true }); }
