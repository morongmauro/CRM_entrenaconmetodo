// Mensajes programados en el CRM: Bandeja (uno y todos los activos), Comunidad
// y el calendario de publicaciones. Programar no envía nada en el momento.
//   NODE_PATH=… node pruebas/programados.mjs
import fs from 'node:fs'; import path from 'node:path';
const src = fs.readFileSync(path.join(import.meta.dirname, 'seguimiento-pestanas.mjs'), 'utf8');
const corte = src.search(/\n(for \(const|\{\n|const \{ ctx)/), base = src.slice(0, corte < 0 ? undefined : corte);
const tmp = path.join(import.meta.dirname, '_programados-tmp.mjs');
fs.writeFileSync(tmp, base + `
fs.rmSync(import.meta.filename, { force: true });
await Promise.all([[1440, 900], [390, 844]].map(async ([ancho, alto]) => {
  const N = (t) => ancho + ': ' + t;
  const { ctx, p, errores = [] } = await abrir(ancho, alto);
  p.on('dialog', d => d.accept().catch(() => {}));
  const T = (t) => p.evaluate(x => TABLAS_FALSAS[x], t);
  const cerrada = () => p.evaluate(() => document.getElementById('modal').classList.contains('hidden'));
  const cabe = () => p.evaluate(() => { const m = document.getElementById('modal-box'); return m.scrollWidth <= m.clientWidth + 1; });
  const foto = (n) => p.screenshot({ path: path.join(CAPTURAS, 'prog-' + n + '-' + ancho + '.png') });
  await p.evaluate(() => { window.PUSH = []; window.mtApiPost = mtApiPost = async (u, b) => { window.PUSH.push(b); return { ok: true }; };
    Object.assign(TABLAS_FALSAS, { respuestas_coach: [], mensajes_programados: [], comunidad_posts: [], comunidad_reacciones: [], comunidad_comentarios: [], comunidad_vistas: [], comunidad_bienvenida: [], comunidad_borradores: [{ id: 'b1', orden: 10, fecha: '2030-01-09', texto: 'Empieza por lo que puedes repetir.\\n\\nUna semana buena vale más que un día perfecto.' }] });
    return navigate('bandeja'); });
  await p.locator('[data-bdj-nuevo]').click(); await p.locator('#mj-texto').waitFor();
  ok(N('abre en «Ahora», sin pedir fecha'), await p.locator('[data-pr="mj"] [data-pr-modo="0"]').getAttribute('aria-checked') === 'true' && !(await p.locator('[data-pr="mj"] [data-pr-f]').isVisible()));
  await p.locator('#mj-cliente').selectOption('todos'); await p.locator('[data-td-fila]').first().waitFor();
  await p.locator('#mj-texto').fill('Hola {nombre}, ¡feliz año!');
  await p.locator('[data-pr="mj"] [data-pr-modo="1"]').click();
  await p.locator('[data-pr="mj"] [data-pr-dia]').fill('2020-01-01');
  ok(N('una hora que ya pasó: lo dice'), /ya pasó/.test(await p.locator('[data-pr="mj"] [data-pr-dice]').innerText()));
  await p.locator('[data-mj-enviar]').click();
  ok(N('y no deja seguir'), !(await p.locator('[data-td-seguro]').count()));
  await p.locator('[data-pr="mj"] [data-pr-dia]').fill('2030-01-01'); await p.locator('[data-pr="mj"] [data-pr-hora]').selectOption('8');
  const n = await p.locator('[data-td-fila]').count();
  ok(N('dice el día y la hora en que sale, y el botón cambia'), /1 de enero a las 8 a. m./.test(await p.locator('[data-pr="mj"] [data-pr-dice]').innerText()) && (await p.locator('[data-mj-enviar]').innerText()) === 'Programar para ' + n, await p.locator('[data-mj-enviar]').innerText());
  ok(N('cabe'), await cabe()); await p.locator('[data-pr="mj"]').scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await foto('mensaje');
  await p.locator('[data-mj-enviar]').click();
  ok(N('confirma con la fecha'), /Les llega el .*1 de enero/.test(await p.locator('[data-td-seguro]').innerText()));
  await p.locator('[data-td-si]').dblclick(); await p.waitForTimeout(900);
  let f = await T('mensajes_programados');
  ok(N('queda programado una vez, cada quien con su texto'), f.length === 1 && f[0].tipo === 'inicio' && f[0].contenido.para.length === n && f[0].contenido.para.every(x => !/nombre}/.test(x.texto)) && new Date(f[0].sale_en).getFullYear() === 2030, JSON.stringify(f).slice(0, 300));
  ok(N('y no se envió nada todavía'), !(await T('respuestas_coach')).length && !(await p.evaluate(() => PUSH.length)) && await cerrada());
  // A uno
  await p.evaluate(() => msjAbrir('c0')); await p.locator('#mj-texto').fill('Mañana te cambio la rutina.');
  await p.locator('[data-mj-donde="ejercicio"]').click();
  ok(N('en un ejercicio no se programa'), !(await p.locator('[data-pr="mj"]').isVisible()));
  await p.locator('[data-mj-donde="inicio"]').click(); await p.locator('[data-pr="mj"] [data-pr-modo="1"]').click(); await p.locator('[data-pr="mj"] [data-pr-dia]').fill('2030-02-03');
  ok(N('el botón dice «Programar»'), (await p.locator('[data-mj-enviar]').innerText()) === 'Programar'); await p.locator('[data-mj-enviar]').click(); await p.waitForTimeout(800);
  ok(N('la Bandeja los muestra'), (await p.locator('[data-pr-lista="inicio"] [data-pr-fila]').count()) === 2); await foto('bandeja');
  // Cambiar y cancelar
  await p.locator('[data-pr-fila]').nth(1).getByRole('button', { name: 'Cambiar' }).click(); await p.locator('#pr-texto').fill('El lunes te cambio la rutina.'); await p.locator('[data-pr="edit"] [data-pr-dia]').fill('2030-02-04'); await p.locator('[data-pr-guardar]').click(); await p.waitForTimeout(700);
  f = (await T('mensajes_programados'))[1];
  ok(N('cambiar: queda el texto y el día nuevos'), f.contenido.para[0].texto === 'El lunes te cambio la rutina.' && new Date(f.sale_en).getDate() === 4 && await cerrada(), JSON.stringify(f));
  await p.locator('[data-pr-fila]').nth(1).getByRole('button', { name: 'Cancelar' }).click(); await p.waitForTimeout(700);
  ok(N('cancelar: sale de la lista y no se borra'), (await p.locator('[data-pr-fila]').count()) === 1 && !!(await T('mensajes_programados'))[1].cancelado_en);
  await p.evaluate(() => { TABLAS_FALSAS.mensajes_programados[0].entregado_en = new Date().toISOString(); }); await p.locator('[data-pr-fila]').first().getByRole('button', { name: 'Cancelar' }).click(); await p.waitForTimeout(700);
  ok(N('si ya salió, no lo cancela'), !(await T('mensajes_programados'))[0].cancelado_en);
  // Comunidad
  await p.evaluate(() => navigate('comunidad')); await p.locator('#com-texto').waitFor(); await p.locator('[data-ccal-programar]').waitFor();
  await p.locator('#com-texto').fill('¡Feliz año, equipo!'); await p.locator('[data-pr="com"] [data-pr-modo="1"]').click(); await p.locator('[data-pr="com"] [data-pr-dia]').fill('2030-01-01'); await foto('comunidad');
  ok(N('Comunidad: el botón dice «Programar»'), (await p.locator('#com-publicar').innerText()) === 'Programar');
  await p.locator('#com-publicar').click(); await p.waitForTimeout(1200);
  ok(N('Comunidad: queda programado y no publicado'), (await T('mensajes_programados')).some(x => x.tipo === 'comunidad' && x.contenido.texto === '¡Feliz año, equipo!') && !(await T('comunidad_posts')).length && (await p.locator('[data-pr-lista="comunidad"] [data-pr-fila]').count()) === 1);
  // Calendario
  await p.locator('[data-ccal-programar]').click();
  ok(N('Calendario: abre en la fecha de ese mensaje'), (await p.locator('[data-pr="bor"] [data-pr-dia]').inputValue()) === '2030-01-09');
  await p.locator('[data-pr-bor]').click(); await p.locator('[data-ccal-programado]').waitFor({ timeout: 6000 }).catch(() => {});
  ok(N('Calendario: dice cuándo sale solo'), /Sale solo el/.test(await p.locator('[data-ccal-fila="b1"]').innerText()) && !(await p.locator('[data-ccal-publicar]').count())); await p.locator('#com-calendario').scrollIntoViewIfNeeded(); await foto('calendario');
  await p.locator('[data-ccal-fila="b1"]').getByRole('button', { name: 'No programar' }).click(); await p.locator('[data-ccal-publicar]').waitFor({ timeout: 6000 }).catch(() => {});
  ok(N('Calendario: «No programar» lo deja como estaba'), (await p.locator('[data-ccal-publicar]').count()) === 1);
  ok(N('la página no se desborda'), await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  // Sin el SQL
  await p.evaluate(() => { const de = sb.from.bind(sb); sb.from = (t) => { const q = de(t); if (t === 'mensajes_programados') q.then = (a) => Promise.resolve({ data: null, error: { message: 'relation "mensajes_programados" does not exist' } }).then(a); return q; }; return msjAbrir('c0'); });
  await p.locator('#mj-texto').fill('Hola'); await p.locator('[data-pr="mj"] [data-pr-modo="1"]').click(); await p.locator('[data-mj-enviar]').click(); await p.waitForTimeout(500);
  ok(N('sin el SQL: lo dice y no pierde lo escrito'), /mensajes-programados\\.sql/.test(await p.locator('body').innerText()) && (await p.locator('#mj-texto').inputValue()) === 'Hola');
  ok(N('sin errores'), !errores.length, errores.join(' | '));
  await ctx.close();
}));
await b.close(); servidor.close(); console.log(mal ? mal + ' MAL' : 'todo bien'); process.exit(mal ? 1 : 0);
`);
try { await import(tmp); } finally { fs.rmSync(tmp, { force: true }); }
