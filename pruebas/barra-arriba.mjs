// Los botones que flotaban (Volver, Agente, + Anotar) van en la barra de arriba
// y no tapan nada; Seguimiento en dos renglones; en el teléfono, Toques con un
// cliente por renglón; un solo color por cliente; celdas sin dato, sin caja.
//   NODE_PATH=… node pruebas/barra-arriba.mjs
import { createRequire } from 'module'; import fs from 'node:fs'; import path from 'node:path';
const src = fs.readFileSync(path.join(import.meta.dirname, 'seguimiento-pestanas.mjs'), 'utf8');
const corte = src.search(/\n(for \(const|\{\n|const \{ ctx)/), base = src.slice(0, corte < 0 ? undefined : corte);
const tmp = path.join(import.meta.dirname, '_barra-arriba-tmp.mjs');
fs.writeFileSync(tmp, `${base}
fs.rmSync(import.meta.filename, { force: true });
for (const [ancho, alto] of [[1440, 900], [1280, 800], [390, 844]]) {
  const { ctx, p, errores = [] } = await abrir(ancho, alto); const t = ancho + ' · ', movil = ancho < 760;
  await p.evaluate(() => navigate('toques')); await p.locator('tr[data-tq-cliente="c0"]').waitFor({ timeout: 20000 });
  ok(t + 'nada flota sobre la página: Agente y Anotar están en la barra de arriba', await p.evaluate(() => { const h = document.querySelector('#app-screen>header'), q = [...document.querySelectorAll('[data-ag-fab],[data-an-fab],[data-crm-atras]')]; return q.length === 3 && q.every(x => h.contains(x) && getComputedStyle(x).position !== 'fixed'); }));
  if (movil) {
    ok(t + 'Toques: cada cliente en un renglón', await p.evaluate(() => [...document.querySelectorAll('tr[data-tq-cliente]')].every(r => r.getBoundingClientRect().height < 110)));
    await p.locator('tr[data-tq-cliente="c0"] .tq-nom').click(); await p.waitForTimeout(300);
    ok(t + 'Toques: al tocarlo se abre todo lo suyo, sin abrir otra ventana', await p.locator('tr[data-tq-cliente="c0"] [data-tq="entreno"]').isVisible() && await p.evaluate(() => document.getElementById('modal').classList.contains('hidden')));
    await p.locator('tr[data-tq-cliente="c0"] [data-tq-ab]').click();
    ok(t + 'Toques: la flecha lo vuelve a cerrar', !(await p.locator('tr[data-tq-cliente="c0"] [data-tq="entreno"]').isVisible()));
  } else ok(t + 'Toques en el computador sigue siendo la tabla completa', await p.locator('tr[data-tq-cliente="c0"] [data-tq="entreno"]').isVisible() && !(await p.locator('tr[data-tq-cliente="c0"] [data-tq-ab]').isVisible()));
  const colA = await p.evaluate(() => getComputedStyle(document.querySelector('tr[data-tq-cliente="c0"] .tq-nom span')).backgroundColor);
  await p.evaluate(() => segIr('c0')); await p.locator('[data-nota-sem-btn]').waitFor({ timeout: 20000 }); await p.waitForTimeout(1200);
  const S = await p.evaluate(() => { const f = q => { const e = [...document.querySelectorAll(q)].find(x => x.offsetWidth); return e ? e.getBoundingClientRect() : null; }, r = q => { const e = f(q); return e ? Math.round(e.top + e.height / 2) : null; }; return { h2: r('#view h2'), aj: r('[data-seg-ir="entreno"]'), sig: r('.st-sig'), tabs: r('.st-tab'), nota: r('[data-nota-sem-btn]'), mesa: r('[data-seg-mesa-btn]'), ficha: r('[data-seg-ir="ficha"]'), ancho: document.documentElement.scrollWidth, der: Math.max(...[...document.querySelectorAll('.se-top *')].filter(x => x.offsetWidth).map(x => x.getBoundingClientRect().right)), txt: document.querySelector('.st-tabs-r').innerText, av: getComputedStyle(document.querySelector(innerWidth < 760 ? '.seg-cab .w-14' : '.st-sel-btn > div')).backgroundColor }; });
  ok(t + 'el mismo color del cliente en Toques y en Seguimiento', S.av === colA, S.av + ' ' + colA);
  ok(t + 'nada se sale de lado', S.ancho <= ancho, String(S.ancho));
  if (!movil) {
    ok(t + 'primer renglón: título, cliente, ajustar y Siguiente', [S.aj, S.sig].every(y => Math.abs(y - S.h2) < 14) && S.der <= ancho, JSON.stringify(S));
    ok(t + 'segundo renglón: pestañas y enlaces, sin perder ninguno', [S.nota, S.mesa, S.ficha].every(y => Math.abs(y - S.tabs) < 10) && /Nota de la semana[\\s\\S]*Timeline[\\s\\S]*Ficha[\\s\\S]*Diálogos[\\s\\S]*Mesa de trabajo/.test(S.txt), JSON.stringify(S));
    await p.locator('[data-seg-mesa-btn]').click(); await p.locator('[data-seg-mesa]').waitFor();
    ok(t + 'en la mesa de trabajo, Anotar y Agente siguen a mano y no tapan «Salir»', await p.evaluate(() => { const a = document.querySelector('[data-ag-fab]').getBoundingClientRect(), s = document.querySelector('[data-seg-mesa-salir]').getBoundingClientRect(), e = document.elementFromPoint(a.left + 20, a.top + 12); return !!e.closest('[data-ag-fab]') && s.right < a.left; }));
    await p.locator('[data-seg-mesa-salir]').click(); await p.waitForTimeout(500);
  } else {
    ok(t + '«‹ Clientes» al lado del título, y vuelve a la lista', Math.abs(await p.evaluate(() => { const a = document.querySelector('.seg-volver').getBoundingClientRect(), h = document.querySelector('#view h2').getBoundingClientRect(); return a.top + a.height / 2 - h.top - h.height / 2; })) < 16);
    await p.locator('.seg-volver').click(); await p.waitForTimeout(600);
    ok(t + 'la lista de clientes a la vista', await p.locator('#seg-list').isVisible() && await p.locator('#view h2').first().isVisible());
  }
  await p.evaluate(() => scrollTo(0, 500)); await p.waitForTimeout(200);
  ok(t + 'al bajar, la barra sigue arriba', await p.evaluate(() => Math.abs(document.querySelector('#app-screen>header').getBoundingClientRect().top) < 2));
  if (ancho === 1440) { await p.evaluate(() => navigate('clientes')); await p.locator('[data-tb-tabla="cli"] .tb-c').first().waitFor({ timeout: 15000 });
    ok(t + 'Clientes: las celdas sin dato van en texto, sin caja', await p.evaluate(() => { const c = [...document.querySelectorAll('.tb-c')].filter(x => /^—/.test(x.innerText)); return c.length > 0 && c.every(x => getComputedStyle(x).backgroundColor === 'rgba(0, 0, 0, 0)'); })); }
  ok(t + 'sin errores', !errores.length, errores.join(' | ')); await ctx.close();
}
await b.close(); servidor.close(); console.log(mal ? mal + ' MAL' : 'todo bien'); process.exit(mal ? 1 : 0);
`);
try { await import(tmp); } finally { fs.rmSync(tmp, { force: true }); }
