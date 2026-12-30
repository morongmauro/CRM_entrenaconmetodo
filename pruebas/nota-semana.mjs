// Escribir y responder desde la Bandeja (en su inicio o en el ejercicio), nota
// de la semana (Seguimiento → su app) y quién apagó avisos (Seguimiento y
// Toques).   TAILWIND_CSS=… NODE_PATH=… node pruebas/nota-semana.mjs
import { createRequire } from 'module'; import fs from 'node:fs'; import path from 'node:path';
const src = fs.readFileSync(path.join(import.meta.dirname, 'seguimiento-pestanas.mjs'), 'utf8');
// Misma base (servidor, tablas y sesión) de seguimiento-pestanas.mjs.
const corte = src.search(/\n(for \(const|\{\n|const \{ ctx)/), base = src.slice(0, corte < 0 ? undefined : corte).replace('JSON.stringify(conComida ? comida() : { clients: [] })', 'JSON.stringify(conAvisos(comida()))');
const tmp = path.join(import.meta.dirname, '_nota-semana-tmp.mjs');
fs.writeFileSync(tmp, `const APP = [{ name: 'Ana Pérez', avisos_apagados: ['coach', 'descanso'], push_enabled_at: '2026-01-02' }, { name: 'Beto Ruiz', avisos_apagados: [], push_enabled_at: null }, { name: 'Carla Gómez', avisos_apagados: ['descanso'], push_enabled_at: '2026-01-02' }];
const conAvisos = (x) => ({ ...x, clients: APP.map(a => ({ ...((x.clients || []).find(c => c.name === a.name) || {}), ...a })) });
${base}
fs.rmSync(import.meta.filename, { force: true });   // no deja nada en la carpeta
const { ctx, p, errores = [] } = await abrir(1440, 900);
await p.evaluate(() => { window.PUSH = []; window.mtApiPost = mtApiPost = async (u, b) => { window.PUSH.push([u, b]); return { ok: true }; }; });
await p.evaluate(() => segIr('c0')); await p.locator('[data-nota-sem-btn]').waitFor({ timeout: 20000 }); await p.locator('[data-av-cliente]').waitFor({ timeout: 8000 }).catch(() => {});
ok('Seguimiento: dice qué avisos apagó (el del descanso no cuenta)', /Apagó avisos en su app: tus comentarios\\./.test(await p.locator('[data-av-cliente]').innerText().catch(() => '')), await p.locator('[data-av-cliente]').innerText().catch(() => 'no está'));
ok('Seguimiento: un solo botón «Nota de la semana»', (await p.locator('[data-nota-sem-btn]').count()) === 1);
await p.screenshot({ path: path.join(CAPTURAS, 'nota-seguimiento.png') });
await p.locator('[data-nota-sem-btn]').click(); await p.locator('#ns-texto').fill('Tu cadera ya está más estable. Esta semana sube 2,5 kg en hip thrust.');
ok('cuenta las letras', (await p.locator('#ns-n').innerText()) === '69', await p.locator('#ns-n').innerText());
ok('«Así le llega»: lo mismo que escribí, sin agregar nada', (await p.locator('#ns-asi').innerText()) === 'Tu cadera ya está más estable. Esta semana sube 2,5 kg en hip thrust.');
await p.waitForTimeout(200); await p.screenshot({ path: path.join(CAPTURAS, 'nota-ventana.png') });
await p.locator('[data-ns-enviar]').click(); await p.waitForTimeout(900);
const r = await p.evaluate(() => [window.TABLAS_FALSAS.respuestas_coach || [], window.PUSH, (window.TABLAS_FALSAS.seguimiento_mensajes || [])]);
ok('queda en su app, una sola vez', r[0].length === 1 && r[0][0].contexto === 'Nota de la semana' && /^semana:\\d{4}-\\d\\d-\\d\\d$/.test(r[0][0].nota_clave) && r[0][0].nota === null, JSON.stringify(r[0]));
ok('le llega el aviso, como comentario del coach', r[1].length === 1 && r[1][0][1].tipo === 'coach' && r[1][0][1].title === 'Tu nota de la semana', JSON.stringify(r[1]));
ok('queda en su historial', r[2].some(x => x.titulo === 'Nota de la semana en su app'), JSON.stringify(r[2]));
await p.locator('[data-nota-sem-btn]').click(); await p.waitForTimeout(500);
ok('la siguiente vez enseña la de esta semana', await p.locator('[data-ns-ya]').isVisible() && /Tu cadera/.test(await p.locator('[data-ns-antes]').innerText()));
await p.locator('[data-ns-quitar]').click(); await p.waitForTimeout(500);
ok('«Quitar de su app» la retira', (await p.evaluate(() => !!window.TABLAS_FALSAS.respuestas_coach[0].retirado_en)) && !(await p.locator('[data-ns-ya]').count()));
await p.evaluate(() => closeModal());
await p.evaluate(() => navigate('toques')); await p.locator('[data-av-btn]').waitFor({ timeout: 15000 }).catch(() => {});
ok('Toques: «Avisos apagados: 2»', /Avisos apagados: 2/.test(await p.locator('[data-av-btn]').innerText().catch(() => '')), await p.locator('[data-av-btn]').innerText().catch(() => 'no está'));
await p.locator('[data-av-btn]').click(); await p.waitForTimeout(500);
ok('la lista: quién apagó qué y quién nunca los activó', /Ana Pérez\\s*Tus comentarios, Fin del descanso/.test(await p.locator('[data-av-apagados]').innerText()) && /Beto Ruiz/.test(await p.locator('[data-av-nunca]').innerText()) && !/Carla/.test(await p.locator('[data-av-apagados]').innerText()), await p.locator('[data-av-apagados]').innerText());
await p.screenshot({ path: path.join(CAPTURAS, 'nota-avisos.png') });
await p.evaluate(() => { closeModal(); TABLAS_FALSAS.respuestas_coach.length = 0; window.PUSH.length = 0; navigate('bandeja'); }); await p.locator('[data-bdj-nuevo]').waitFor({ timeout: 15000 });
await p.locator('[data-bdj-nuevo]').click(); await p.locator('#mj-cliente').selectOption({ label: 'Beto Ruiz' }); await p.locator('#mj-texto').fill('¿Cómo vas con el sueño esta semana?');
ok('Bandeja, mensaje nuevo: enseña cómo le llega', (await p.locator('#ns-asi').innerText()) === '¿Cómo vas con el sueño esta semana?');
await p.waitForTimeout(200); await p.screenshot({ path: path.join(CAPTURAS, 'mensaje-inicio.png') });
await p.locator('[data-mj-enviar]').click(); await p.waitForTimeout(900);
let q = await p.evaluate(() => [TABLAS_FALSAS.respuestas_coach, window.PUSH]);
ok('…a su inicio: se guarda para ese cliente y le avisa', q[0].length === 1 && q[0][0].cliente_id === 'c1' && q[0][0].contexto === 'Mensaje' && q[0][0].nota === null && q[1].length === 1 && q[1][0][1].title === 'Tu coach te escribió', JSON.stringify(q));
await p.locator('[data-bdj-nuevo]').click(); await p.locator('[data-mj-donde="ejercicio"]').click();
ok('…en un ejercicio: primero pide el cliente', /Elige primero el cliente/.test(await p.locator('[data-mj-ej]').innerText()));
await p.locator('#mj-cliente').selectOption({ label: 'Ana Pérez' }); await p.locator('#mj-ejercicio').waitFor({ timeout: 5000 }); await p.locator('#mj-ejercicio').selectOption('0'); await p.locator('#mj-texto').fill('Hoy sube 2,5 kg.');
await p.waitForTimeout(200); await p.screenshot({ path: path.join(CAPTURAS, 'mensaje-ejercicio.png') });
const n0 = await p.evaluate(() => TABLAS_FALSAS.comentarios_coach.length); await p.locator('[data-mj-enviar]').click(); await p.waitForTimeout(900);
q = await p.evaluate(() => TABLAS_FALSAS.comentarios_coach); const u = q.find(x => x.texto === 'Hoy sube 2,5 kg.');
ok('…queda en ese ejercicio de su rutina, no en su inicio', q.length === n0 + 1 && !!u && u.cliente_id === 'c0' && u.ejercicio_id === 'e1' && u.rutina_id === 'r3' && u.rutina_ejercicio_id === 're1' && u.tipo === 'puntual' && (await p.evaluate(() => TABLAS_FALSAS.respuestas_coach.length)) === 1, JSON.stringify(u));
await p.evaluate(() => bdjRecargar()); await p.waitForTimeout(700); await p.evaluate(() => bdjElegir('nota:n1')); await p.waitForTimeout(500);
ok('responder una nota de ejercicio: por defecto, en ese ejercicio', (await p.locator('[data-bdj-donde-op="ejercicio"]').getAttribute('aria-checked')) === 'true');
await p.locator('[data-bdj-caja]').fill('Usa la mancuerna.'); await p.locator('[data-bdj-donde-op="inicio"]').click();
ok('…y si elijo su inicio no pierdo lo escrito', (await p.locator('[data-bdj-caja]').inputValue()) === 'Usa la mancuerna.' && (await p.locator('[data-bdj-donde-op="inicio"]').getAttribute('aria-checked')) === 'true');
await p.screenshot({ path: path.join(CAPTURAS, 'mensaje-responder.png') });
await p.locator('[data-nota-responder]').click(); await p.waitForTimeout(1200);
q = await p.evaluate(() => [TABLAS_FALSAS.respuestas_coach.find(x => x.texto === 'Usa la mancuerna.'), TABLAS_FALSAS.comentarios_coach.some(x => x.texto === 'Usa la mancuerna.'), !!TABLAS_FALSAS.notas_entreno[0].leida_en]);
ok('…le llega a su inicio, con su nota y el ejercicio, y queda lista', !!q[0] && /^Sobre /.test(q[0].contexto) && /máquina/.test(q[0].nota) && !q[1] && q[2], JSON.stringify(q));
await p.evaluate(() => { TABLAS_FALSAS.comentarios_coach.forEach(x => { x.creado_en = x.creado_en || new Date().toISOString(); }); return bdjFiltro('historial'); }); await p.waitForTimeout(900); const hi = await p.locator('[data-bdh]').innerText();
ok('Historial: también sale lo que escribiste sin que te escribieran', /Le escribiste/.test(hi) && /cómo vas con el sueño/i.test(hi) && /Hoy sube 2,5 kg/.test(hi), hi.slice(0, 500));
ok('sin errores', !errores.length, errores.join(' | '));
await b.close(); servidor.close(); console.log(mal ? mal + ' MAL' : 'todo bien'); process.exit(mal ? 1 : 0);
`);
try { await import(tmp); } finally { fs.rmSync(tmp, { force: true }); }
