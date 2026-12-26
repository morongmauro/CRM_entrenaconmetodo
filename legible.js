// ── Legible: una sola regla para todo el CRM ────────────────────────────
// Cada pantalla trae sus propios tamaños y alineaciones; en vez de corregirlas
// una por una, esto revisa lo que se pinta en #view y en las ventanas:
//
//  1. Letra: todo el texto de trabajo sube un escalón, con mínimo 14,5 px
//     (12 → 14,5 · 13 → 15 · 14 → 15,5 · 15 → 16). Los títulos no cambian.
//  2. Botones junto a su título: en filas anchas (≥ 760 px) los botones no se
//     van al otro extremo de la pantalla; quedan a 24 px de su título.
//  3. Qué se toca y qué no:
//     · texto que se toca (sin borde ni fondo) → azul, con › y subrayado al pasar;
//     · zonas grandes que se tocan → fondo suave al pasar el mouse;
//     · texto que NO se toca nunca va en azul (los datos van en negro).
//
// Marca lo que ya revisó (data-lg) para no tocarlo dos veces.
(function () {
  const ANCHA = 760;
  const ESCALA = [[12.1, 14.5], [13.4, 15], [14.6, 15.5], [15.6, 16]];   // hasta → queda
  const SALTA = 'svg, svg *, .tq-dia, .em-side, .em-side *, input, select, textarea, option, canvas, [data-lg-no], [data-lg-no] *';
  const esClic = (el) => el.hasAttribute('onclick') || el.getAttribute('role') === 'button';
  const azul = (c) => { const m = c.match(/\d+(\.\d+)?/g); if (!m) return false; const [r, g, b] = m.map(Number); return b > 150 && b - r > 70 && b - g > 30; };

  function letra(el, cs) {
    const fs = parseFloat(cs.fontSize);
    if (!(fs > 0) || fs > 15.6) return;
    // Ya subido (vuelve a mirarse cuando cambia de clase): no se sube dos veces.
    if (el.dataset.lgFs && Math.abs(parseFloat(el.dataset.lgFs) - fs) < 0.2) return;
    // El tablero de Entrenamiento ya trae sus tamaños.
    if (el.closest('[data-se]') && fs >= 13.9) return;
    // Solo lo que tiene texto propio (no contenedores vacíos).
    let propio = false;
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { propio = true; break; }
    if (!propio) return;
    // En la tabla de Toques y en la nota de la mesa hay poco ancho: sube menos.
    if (el.closest('.prg-t:not(.prg-c)') && fs >= 13.4) return;
    if (el.closest('.prg-c') && fs >= 12) { el.dataset.lgFs = 13.5; el.style.setProperty('font-size', '13.5px', 'important'); return; }
    const nuevo = el.closest('.tq-tabla') ? Math.max(14, fs) : ESCALA.find(x => fs <= x[0])[1];
    el.dataset.lgFs = nuevo;
    el.style.setProperty('font-size', nuevo + 'px', 'important');
  }

  function juntar(el, cs) {
    if (cs.display !== 'flex' || cs.flexDirection.startsWith('column')) return;
    if (el.closest('table, .tq-tabla, header, nav, #modal-box [data-lg-no]')) return;
    const w = el.getBoundingClientRect().width;
    if (w < ANCHA) return;
    const hijos = [...el.children].filter(h => getComputedStyle(h).display !== 'none');
    if (hijos.length < 2 || hijos.length > 4) return;
    // Hay al menos un botón: si no, es contenido que se reparte (columnas, etc.).
    if (!el.querySelector(':scope > button, :scope > a, :scope > div button, :scope > span button, :scope > .btn')) return;
    if (cs.justifyContent === 'space-between' || cs.justifyContent === 'flex-end') {
      el.style.setProperty('justify-content', 'flex-start', 'important');
      el.style.setProperty('column-gap', '24px', 'important');
    }
    for (const h of hijos) {
      const hs = getComputedStyle(h);
      if (hs.marginLeft === 'auto' || (parseFloat(hs.marginLeft) > 200)) h.style.setProperty('margin-left', '16px', 'important');
      // Un título que crece y empuja los botones al borde: que mida lo que su texto.
      if (parseFloat(hs.flexGrow) > 0 && !h.querySelector('input, textarea, select, table, canvas, .grid') && (h.textContent || '').trim().length < 220) {
        h.style.setProperty('flex-grow', '0', 'important');
        // `flex-1` parte de 0 px: sin crecer quedaba en 0 y el nombre no se veía.
        h.style.setProperty('flex-basis', 'auto', 'important');
      }
    }
  }

  function clic(el, cs) {
    const tag = el.tagName;
    if (tag === 'BUTTON' || tag === 'A' || tag === 'LABEL') return;
    if (!esClic(el)) {
      // Texto en azul que no se toca (ni está dentro de algo que se toca) → negro.
      if (azul(cs.color) && !el.closest('[onclick], a, button, [role="button"]')) {
        let propio = false;
        for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { propio = true; break; }
        if (propio) el.style.setProperty('color', '#1F1F1F', 'important');
      }
      return;
    }
    if (el.querySelector('button, a, input, select, textarea')) { el.classList.add('lg-zona'); return; }
    const r = el.getBoundingClientRect();
    const plano = (cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent') && parseFloat(cs.borderTopWidth) === 0;
    if (plano && r.width < 420 && r.height < 60) el.classList.add('lg-enlace');
    else el.classList.add('lg-zona');
  }

  function revisar(raiz) {
    if (!raiz || !document.body.classList.contains('estilo-p')) return;
    const todos = raiz.querySelectorAll ? [raiz, ...raiz.querySelectorAll('*')] : [];
    for (const el of todos) {
      if (el.nodeType !== 1 || el.dataset.lg === '1' || el.matches(SALTA)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none') continue;
      el.dataset.lg = '1';
      try { letra(el, cs); juntar(el, cs); clic(el, cs); } catch (e) {}
    }
  }

  let cola = new Set(), reloj = null;
  const vaciar = () => { reloj = null; const l = [...cola]; cola = new Set(); l.forEach(revisar); };
  const encolar = (n) => { if (n && n.nodeType === 1) cola.add(n); if (!reloj) reloj = setTimeout(vaciar, 60); };

  function arrancar() {
    const css = document.createElement('style');
    css.textContent = `
      body.estilo-p .lg-enlace { color: #2752A8 !important; cursor: pointer; font-weight: 600; }
      body.estilo-p .lg-enlace:hover { text-decoration: underline; text-underline-offset: 3px; }
      body.estilo-p .lg-zona { cursor: pointer; transition: background-color .12s; }
      body.estilo-p .lg-zona:hover { background-color: rgba(31,31,31,.035) !important; }`;
    document.head.appendChild(css);
    ['view', 'modal-content'].forEach(id => {
      const raiz = document.getElementById(id);
      if (!raiz) return;
      new MutationObserver(ms => ms.forEach(m => {
        m.addedNodes.forEach(encolar);
        if (m.type === 'attributes' && m.target.dataset) { m.target.dataset.lg = ''; encolar(m.target); }
      })).observe(raiz, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      encolar(raiz);
    });
    // Al cambiar el ancho (menú lateral, ventana), se vuelve a mirar.
    let rz = null;
    window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { document.querySelectorAll('#view [data-lg]').forEach(e => { e.dataset.lg = ''; }); encolar(document.getElementById('view')); }, 200); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar); else arrancar();
  window.lgRevisar = () => { document.querySelectorAll('[data-lg]').forEach(e => { e.dataset.lg = ''; }); encolar(document.getElementById('view')); };
})();
