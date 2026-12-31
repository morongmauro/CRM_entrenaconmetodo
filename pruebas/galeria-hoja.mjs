// Galería con la hoja: una sola cuenta de videos, el estado en cada tarjeta,
// «Está bien» con «Deshacer», y «Por agregar» (lo de Functional Bodybuilding que no tienes).
//   NODE_PATH=… node pruebas/galeria-hoja.mjs      FOTOS_YT=carpeta con .webp/.jpg para las vistas previas
import fs from 'node:fs'; import path from 'node:path';
const src = fs.readFileSync(path.join(import.meta.dirname, 'seleccion-videos.mjs'), 'utf8');
let base = src.slice(0, src.indexOf('const ctx = await b.newContext'));
const tmp = path.join(import.meta.dirname, '_galeria-hoja-tmp.mjs');
fs.writeFileSync(tmp, base + `
fs.rmSync(import.meta.filename, { force: true });
const fotos = process.env.FOTOS_YT ? fs.readdirSync(process.env.FOTOS_YT).filter(f => /\\.(webp|jpg)$/.test(f)).map(f => path.join(process.env.FOTOS_YT, f)) : [];
const T0 = tablas();
const mus = ['cuadriceps:Cuádriceps', 'gluteo:Glúteo', 'gemelos:Gemelos', 'psoas:Psoas', 'pectoral:Pecho', 'dorsal:Dorsal', 'manguito:Manguito rotador', 'core:Abdomen'].map((x, i) => ({ slug: x.split(':')[0], corto: x.split(':')[1], nombre: x.split(':')[1], orden: i }));
const real = [['1/2 Kneel to High Knee Hop','Salto de rodilla alta desde media rodilla','pliometrico','tren_inferior',['cuadriceps','gluteo'],['gemelos','psoas']],['1/2 Kneel to Lateral Bound','Salto lateral desde media rodilla','pliometrico','tren_inferior',['gluteo','cuadriceps'],['gemelos']],['180 Degree Jump','Salto con giro de 180','pliometrico','tren_inferior',['cuadriceps'],['gluteo']],['90-90 Hip Switch','Cambio de cadera 90-90','movilidad','core',['gluteo'],['core']],['Ab Roller Wheel Abdominal Roll Out','Rueda abdominal','core','core',['core'],['dorsal']],['Barbell Bench Press','Press de banca con barra','fuerza','tren_superior',['pectoral'],[]],['Cable External Rotation','Rotación externa en polea','fuerza','tren_superior',['manguito'],[]],['Pull Up','Dominada','fuerza','tren_superior',['dorsal'],['core']],['Push Up','Flexión','fuerza','tren_superior',['pectoral'],['core']],['Goblet Squat','Sentadilla goblet','fuerza','tren_inferior',['cuadriceps'],['gluteo']],['Barbell Hip Thrust','Hip thrust con barra','fuerza','tren_inferior',['gluteo'],[]],['Hollow Hold','Hollow sostenido','core','core',['core'],['psoas']]];
real.forEach(([a, n, tipo, segmento, pr, se], i) => { T0.ejercicios.push({ id: 'r' + i, user_id: 'coach-1', nombre: n, alias: a, tipo, segmento, patron: 'push', busqueda: null, equipo: [], video_fuente: 'youtube', video_ref: 'real' + i + 'xxxxxx', archivado: false, musculos_primarios: pr, musculos_secundarios: se, claves_tecnicas: ['x'], errores_tecnicos: ['x'], video_elegido_at: i % 3 === 1 ? '2026-11-10T10:00:00Z' : null }); if (i % 3 === 0) T0.rutina_ejercicios.push({ id: 'xr' + i, rutina_id: 'r1', ejercicio_id: 'r' + i, orden: 10 + i }); });
T0.musculos = mus; T0.ejercicio_video_estado = [{ video_ref: 'real4xxxxxx', estado: 'problema', codigo: 150 }];
T0.ejercicios.push({ id: 'arch1', user_id: 'coach-1', nombre: 'Parada de manos', alias: 'Handstand Hold', tipo: 'core', archivado: true, video_fuente: 'ninguno', musculos_primarios: ['core'], musculos_secundarios: [] });
for (const [ancho, alto] of [[1600, 950], [390, 844]]) {
  console.log('\\n' + ancho);
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); const errores = []; p.on('pageerror', e => errores.push(e.message)); p.on('dialog', d => d.accept());
  await ctx.addInitScript((t) => { window.TABLAS_FALSAS = t; }, JSON.parse(JSON.stringify(T0)));
  const FIG = process.env.FIGTREE, tw = fs.existsSync(process.env.TAILWIND_CSS || '') ? process.env.TAILWIND_CSS : '';
  await p.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(BASE)) return tw && /tailwind\\.css/.test(u) ? r.fulfill({ contentType: 'text/css', body: fs.readFileSync(tw) }) : r.continue();
    if (u.includes('supabase-js')) return r.fulfill({ contentType: 'text/javascript', body: falso });
    if (u.includes('fonts.googleapis')) return FIG ? r.fulfill({ contentType: 'text/css', body: '@font-face{font-family:Figtree;src:url(https://fonts.gstatic.com/f.woff2);font-weight:300 900}' }) : r.abort();
    if (u.includes('fonts.gstatic')) return FIG ? r.fulfill({ contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(FIG) }) : r.abort();
    if (/ytimg/.test(u)) { if (!fotos.length) return r.abort(); let h = 0; for (const c of u.split('/')[4]) h = (h * 31 + c.charCodeAt(0)) >>> 0; const f = fotos[h % fotos.length]; return r.fulfill({ contentType: f.endsWith('webp') ? 'image/webp' : 'image/jpeg', body: fs.readFileSync(f) }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  await p.goto(BASE + '/'); await p.locator('#app-screen').waitFor({ state: 'visible', timeout: 20000 }); await p.waitForTimeout(600);
  await p.evaluate(() => navigate('entrenamiento')); await p.waitForTimeout(700); await p.evaluate(() => entTab('ejercicios'));
  await p.locator('[data-seleccion]').waitFor({ timeout: 15000 }); await p.waitForTimeout(1800);
  const cuenta = () => p.evaluate(() => { const c = entNivelesCuenta(); return [c[''].n, c.decidir.n, c.clientes.n, c.elegidos.n]; });
  const [todos, faltan, uso, eleg] = await cuenta(); const r1 = (await p.locator('[data-seleccion]').innerText()).replace(/\\s+/g, ' ');
  ok('una sola cuenta: faltan, listos, en uso y elegidos cuadran', todos === faltan + uso + eleg && r1.includes('faltan ' + faltan + ' por revisar') && r1.includes((uso + eleg) + ' de ' + todos), r1);
  const tabs = (await p.locator('[data-niveles] button').allInnerTexts()).map(x => x.replace(/\\s+/g, ' '));
  ok('las pestañas en una línea, cada una con su número', tabs[0] === 'Todos ' + todos && tabs[1] === 'Falta revisar ' + faltan && tabs[2] === 'Listos ' + (uso + eleg) && (ancho < 800 || await p.evaluate(() => new Set([...document.querySelectorAll('[data-niveles] button')].map(x => Math.round(x.getBoundingClientRect().top))).size === 1)), tabs.join(' | '));
  const est = await p.evaluate(() => [...document.querySelectorAll('[data-gh-ej]')].map(t => [t.dataset.ghEj, t.dataset.ghEstado, t.querySelector('[data-gh-txt]').innerText]));
  ok('cada tarjeta dice en qué va su video', est.length === todos && est.every(x => x[2]) && est.find(x => x[0] === 'e1')[1] === 'elegido' && est.find(x => x[0] === 'h1')[1] === 'uso' && est.find(x => x[0] === 'r4')[1] === 'elegido' | est.find(x => x[0] === 'r4')[1] === 'roto' && est.find(x => x[0] === 'h3')[1] === 'sin' && est.find(x => x[0] === 'd1')[1] === 'falta', JSON.stringify(est));
  ok('sin desbordarse de lado', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.screenshot({ path: path.join(CAPTURAS, 'galeria-hoja-1-' + ancho + '.png') });
  await p.locator('[data-niveles] [data-nivel="decidir"]').click(); await p.waitForTimeout(500);
  ok('«Falta revisar» deja solo esos', (await p.locator('[data-gh-ej]').count()) === faltan);
  await p.locator('[data-gh-ej="d1"] [data-gh-bien]').click(); await p.locator('[data-gh-ej="d1"] [data-gh-deshacer]').waitFor();
  ok('«Está bien» lo confirma sin mover la lista, y baja la cuenta', (await cuenta())[1] === faltan - 1 && (await p.locator('[data-gh-ej]').count()) === faltan && /revisado/.test(await p.locator('[data-gh-ej="d1"]').innerText()) && !!(await p.evaluate(() => TABLAS_FALSAS.ejercicios.find(e => e.id === 'd1').video_elegido_at)));
  await p.locator('[data-gh-ej="d1"] [data-gh-deshacer]').click(); await p.locator('[data-gh-ej="d1"] [data-gh-bien]').waitFor();
  ok('«Deshacer» lo deja como estaba', (await cuenta())[1] === faltan && (await p.evaluate(() => TABLAS_FALSAS.ejercicios.find(e => e.id === 'd1').video_elegido_at)) === null);
  await p.locator('[data-niveles] [data-nivel="listos"]').click(); await p.waitForTimeout(400);
  ok('«Listos» son los en uso y los elegidos', (await p.locator('[data-gh-ej]').count()) === uso + eleg);
  await p.locator('[data-niveles] [data-nivel="faltan"]').click(); await p.locator('[data-gh-nuevo]').first().waitFor();
  const n0 = await p.locator('[data-gh-nuevo]').count(), nom = await p.locator('[data-gh-nuevo] h5').allInnerTexts();
  ok('«Por agregar»: ninguno que ya tengas, y dice nuevo o variante', n0 > 90 && !nom.some(x => ['Goblet Cossack Squat', 'Cossack Squat'].includes(x)) && (await p.locator('[data-gh-nuevo]').filter({ hasText: 'que ya tienes' }).count()) > 0 && (await p.locator('[data-gh-nuevo]').filter({ hasText: 'Nuevo en tu galería' }).count()) > 0, n0 + '');
  ok('sin desbordarse de lado', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.waitForTimeout(500); await p.screenshot({ path: path.join(CAPTURAS, 'galeria-hoja-2-' + ancho + '.png') });
  await p.locator('[data-gh-grupo]').selectOption({ index: 2 }); const g2 = await p.locator('[data-gh-res] .gh-g').allInnerTexts();
  ok('el grupo filtra', g2.length === 1 && /Rotadores/.test(g2[0]), g2.join());
  await p.locator('[data-gh-grupo]').scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await p.screenshot({ path: path.join(CAPTURAS, 'galeria-hoja-3-' + ancho + '.png') });
  await p.locator('[data-gh-grupo]').selectOption(''); await p.locator('[data-gh-q]').click(); await p.keyboard.type('handstand', { delay: 25 }); await p.waitForTimeout(700);
  const q = await p.locator('[data-gh-nuevo] h5').allInnerTexts();
  ok('buscar en todo el canal, sin perder el cursor', q.length > 15 && q.every(x => /hand ?stand/i.test(x)) && (await p.locator('[data-gh-q]').inputValue()) === 'handstand' && await p.evaluate(() => document.activeElement.matches('[data-gh-q]')), q.length + ' ' + q.slice(0, 4).join());
  await p.locator('[data-gh-q]').fill(''); await p.waitForTimeout(500);
  await p.locator('[data-gh-nuevo]').filter({ has: p.locator('h5', { hasText: /^Handstand Hold$/ }) }).locator('[data-gh-agregar]').click(); await p.waitForTimeout(1200);
  const a = await p.evaluate(() => TABLAS_FALSAS.ejercicios.filter(e => e.alias === 'Handstand Hold'));
  ok('si estaba archivado, vuelve con su ficha y el video; no se crea otro', a.length === 1 && a[0].archivado === false && a[0].video_fuente === 'youtube' && a[0].musculos_primarios[0] === 'core' && (await p.locator('[data-gh-nuevo]').count()) === n0 - 1, JSON.stringify(a));
  ok('las variantes se reconocen: la rotación externa boca abajo sale de la de polea; la parada de manos es nueva', await p.evaluate(() => ghParecido('Prone Shoulder External Rotation') === 'Cable External Rotation' && ghParecido('Strict Handstand Push Ups') === '' && ghParecido('Archer Push Up') === 'Push Up'), await p.evaluate(() => [ghParecido('Prone Shoulder External Rotation'), ghParecido('Strict Handstand Push Ups'), ghParecido('Archer Push Up')].join('|')));
  await p.locator('[data-gh-nuevo]').filter({ has: p.locator('h5', { hasText: /^Wall Walks$/ }) }).locator('[data-gh-agregar]').click(); await p.locator('[data-ejercicio-nuevo]').waitFor();
  ok('si no existe, abre «Crear ejercicio» con el nombre y el video puestos, sin crear nada', (await p.locator('#en-nombre').inputValue()) === 'Wall Walks' && (await p.locator('.en-video.on').count()) === 1 && (await p.evaluate(() => TABLAS_FALSAS.ejercicios.filter(e => e.alias === 'Wall Walks').length)) === 0);
  ok('sin errores', !errores.length, errores.join(' | '));
  await ctx.close();
}
await b.close(); servidor.close(); console.log(mal ? mal + ' MAL' : 'todo bien'); process.exit(mal ? 1 : 0);
`);
try { await import(tmp); } finally { fs.rmSync(tmp, { force: true }); }
