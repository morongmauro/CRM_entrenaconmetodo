// Deslizar de lado no devuelve de página; el botón «‹ Atrás» y el atrás del
// navegador sí.   NODE_PATH=… node pruebas/gesto-atras.mjs
import { createRequire } from 'module'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const js = fs.readFileSync(path.join(import.meta.dirname, '../atras.js'), 'utf8');
const html = `<!doctype html><body style="margin:0;height:2000px"><div id="modal" class="hidden"></div><button class="nav-item" data-view="a">Toques</button><button class="nav-item" data-view="b">Pagos</button>
<div id="t" style="width:300px;overflow-x:auto"><div style="width:900px;height:80px">tabla</div></div><p id="x">texto</p>
<script>var _currentView='a',_selectedClienteId=null;window.rerenderView=()=>{};var navigate=async v=>{_currentView=v;await window.rerenderView();};</script><script>${js}</script><script>rerenderView()</script>`;
let mal = 0; const ok = (n, c, x = '') => { if (!c) mal++; console.log(`  ${c ? 'ok ' : 'MAL'}  ${n}${c ? '' : '  ' + JSON.stringify(x)}`); };
const b = await chromium.launch(); const SAF = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
for (const [nom, ua] of [['Chrome'], ['Safari', SAF]]) {
  const p = await (await b.newContext(ua ? { userAgent: ua } : {})).newPage(); await p.route('**/*', r => r.fulfill({ contentType: 'text/html', body: html })); await p.goto('http://crm.test/');
  ok(`${nom}: la página no pasa el gesto al navegador`, await p.evaluate(() => [document.documentElement, document.body].every(e => getComputedStyle(e).overscrollBehaviorX === 'none')));
  const rueda = (sel, dx, dy) => p.evaluate(([s, dx, dy]) => { const e = new WheelEvent('wheel', { deltaX: dx, deltaY: dy, bubbles: true, cancelable: true }); document.querySelector(s).dispatchEvent(e); return e.defaultPrevented; }, [sel, dx, dy]);
  if (ua) {
    ok('Safari: deslizar a la izquierda sobre texto se frena', await rueda('#x', -60, 4)); ok('Safari: bajar y subir sigue normal', !(await rueda('#x', 3, 80)));
    ok('Safari: la tabla en su borde también se frena', await rueda('#t div', -60, 0)); ok('Safari: la tabla se mueve si tiene hacia dónde', !(await rueda('#t div', 60, 0)));
  }
  await p.evaluate(() => navigate('b')); ok(`${nom}: sale «Volver a Toques»`, /Volver a Toques/.test(await p.locator('.crm-atras').innerText()));
  await p.locator('.crm-atras').click(); await p.waitForTimeout(250); ok(`${nom}: el botón sí vuelve`, await p.evaluate(() => _currentView) === 'a');
  await p.evaluate(() => navigate('b')); await p.goBack(); await p.waitForTimeout(250); ok(`${nom}: y el atrás del navegador también`, await p.evaluate(() => _currentView) === 'a');
}
await b.close(); console.log(mal ? `${mal} MAL` : 'todo bien'); process.exit(mal ? 1 : 0);
