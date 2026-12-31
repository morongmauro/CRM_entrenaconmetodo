// ── «‹ Atrás»: volver a donde estabas ──────────────────────────────────────
// Cada vez que cambias de sección, o entras a algo dentro de ella (un cliente
// en Entrenamiento, su rutina, una pestaña de Composición, Seguimiento de un
// cliente), se guarda dónde estabas. El botón «‹ Volver a…» (arriba, al
// lado de la marca) te devuelve ahí, con el scroll donde lo dejaste, y dice a
// dónde vuelves. También funciona el «atrás» del navegador o del teléfono.
// Va al final de todos los scripts: envuelve rerenderView (app.js) y lee el
// estado de cada sección.
(function () {
  const pila = [];
  let ult = null, volviendo = false;
  const leer = (f) => { try { return f(); } catch (e) { return undefined; } };
  // Lo que define «dónde estás»: la sección y, dentro, lo que elegiste.
  const foto = () => ({
    vista: leer(() => _currentView),
    ent: leer(() => ({ tab: _ent.tab, clienteId: _ent.clienteId, rutinaId: _ent.rutinaId, subtab: _ent.subtab, faseId: _ent.faseId })),
    comp: leer(() => ({ tab: _comp.tab, clienteId: _comp.clienteId })),
    sel: leer(() => _selectedClienteId),
    segIrA: leer(() => _segIrA),
    segMovil: leer(() => _segMovil),
    y: window.scrollY,
  });
  const clave = (s) => JSON.stringify({ ...s, y: 0 });
  const poner = (s) => {
    leer(() => { if (s.ent) Object.assign(_ent, s.ent); });
    leer(() => { if (s.comp) Object.assign(_comp, s.comp); });
    leer(() => { _selectedClienteId = s.sel ?? null; });
    leer(() => { _segIrA = s.segIrA ?? null; });
    leer(() => { if (s.segMovil) _segMovil = s.segMovil; });
  };
  const nombreDe = (v) => {
    const b = document.querySelector(`.nav-item[data-view="${v}"]`);
    return b ? b.textContent.replace(/\(\d+\)/, '').trim() : '';
  };

  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'crm-atras'; btn.dataset.crmAtras = ''; btn.hidden = true;
  btn.setAttribute('aria-label', 'Volver atrás');
  btn.onclick = () => { if (pila.length) history.back(); };
  const pintar = () => {
    const s = pila[pila.length - 1];
    btn.hidden = !s;
    if (!s) return;
    const n = nombreDe(s.vista);
    const dentro = s.vista === ult?.vista;
    btn.innerHTML = `<span aria-hidden="true">‹</span> <span class="at-t">${dentro || !n ? 'Atrás' : `Volver a ${n}`}</span>`;
  };
  const montar = () => { if (!document.querySelector('[data-crm-atras]')) { const m = document.querySelector('.em-topbar > .em-brand'); if (m) m.after(btn); else document.body.appendChild(btn); } pintar(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();

  const orig = window.rerenderView;
  if (typeof orig !== 'function') return;
  window.rerenderView = function (op = {}) {
    const ahora = foto();
    if (!volviendo && ult && ult.vista && clave(ahora) !== clave(ult)) {
      pila.push(ult);
      if (pila.length > 40) pila.shift();
      try { history.pushState({ crmAtras: pila.length }, ''); } catch (e) {}
    }
    ult = ahora;
    pintar();
    return orig.call(this, op);
  };
  // El scroll de donde estás, para volver al mismo punto.
  let t = null;
  window.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => { if (ult) ult.y = window.scrollY; }, 120); }, { passive: true });

  const volver = async () => {
    const s = pila.pop();
    if (!s) return;
    volviendo = true;
    try {
      if (typeof closeModal === 'function' && !document.getElementById('modal')?.classList.contains('hidden')) closeModal();
      poner(s);
      if (s.vista !== _currentView) await navigate(s.vista); else await window.rerenderView({ nueva: true });
    } finally { volviendo = false; }
    ult = foto();
    pintar();
    setTimeout(() => window.scrollTo({ top: s.y || 0, behavior: 'instant' }), 60);
  };
  window.crmAtras = volver;
  window.addEventListener('popstate', () => { if (pila.length) volver(); });

  // Deslizar de lado con dos dedos (o empujar una tabla más allá de su borde)
  // disparaba el «atrás» del navegador y cambiaba de página sin querer. Solo se
  // vuelve con el botón o con el «atrás» de verdad.
  if (/^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent)) {
    // Safari no siempre respeta overscroll-behavior: se frena el gesto, salvo
    // que haya algo que de verdad se pueda mover de lado.
    const seMueve = (el, dx) => {
      for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        if (el.scrollWidth <= el.clientWidth + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowX)) continue;
        if (dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return true;
      }
      return false;
    };
    document.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && e.cancelable && !seMueve(e.target, e.deltaX)) e.preventDefault();
    }, { passive: false });
  }

  const css = document.createElement('style');
  css.textContent = `
  html,body{overscroll-behavior-x:none}
.crm-atras{border:0;background:none;padding:6px 8px;margin:0 auto 0 14px;font:inherit;font-size:15px;font-weight:700;color:#2F6CC4;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
  .crm-atras[hidden]{display:none}
  .crm-atras>span[aria-hidden]{font-size:22px;line-height:1;margin-top:-3px}
  .crm-atras:hover{text-decoration:underline;text-underline-offset:4px}
  .em-der{display:flex;align-items:center;gap:8px;margin-left:auto}
  .crm-atras:not([hidden])~.em-der{margin-left:0}
  /* En el teléfono: solo la flecha y el símbolo; la barra se queda arriba. */
  @media (max-width:760px){.crm-atras{order:-1;margin:0;padding:4px 10px 4px 2px;min-height:40px;min-width:32px}.crm-atras>span[aria-hidden]{font-size:30px}.at-t{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.em-topbar{gap:8px}}
  body.modo-movil #app-screen>header{position:sticky;top:0;z-index:30}
  body.modo-movil .em-brand-text{display:none}
  body.modo-movil .em-der>button{padding:0 14px;min-height:40px}
  /* Tableta: la barra y, pegadas debajo, las secciones. */
  @media (max-width:1023px){body:not(.modo-movil) #app-screen>header{position:sticky;top:0;z-index:30}body:not(.modo-movil) .em-side{top:var(--alto-barra,60px)}}
  /* En las mesas de trabajo, los dos botones se quedan arriba a la derecha. */
  body:is(.seg-mesa-on,.ent-mesa-on) #app-screen>header{position:fixed!important;left:auto;right:0;top:0;width:auto;z-index:36!important;background:none!important;border:0!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
  body:is(.seg-mesa-on,.ent-mesa-on) :is(.em-brand,#logout-btn,.crm-atras){display:none!important}
  body.seg-mesa-on .seg-mesa-bar{padding-right:250px}
  body:is(.seg-mesa-on,.ent-mesa-on) #app-screen>header{pointer-events:none}body:is(.seg-mesa-on,.ent-mesa-on) .em-der{pointer-events:auto}
  @media (min-width:761px){body.ent-mesa-on .ent-mesa #cons-cab{padding-right:236px}}`;
  document.head.appendChild(css);
})();
