// VENTANA DE DETALLE (dic 2026) ─ al pararse sobre una celda de una tabla
// La celda lleva data-vi="tipo:id"; cada tabla dice qué mostrar con
// viRegistrar(tipo, (id) => html). Sale a los 160 ms, se queda si el mouse
// entra en ella (tiene enlaces y botones) y se va al salir, con Esc o al
// deslizar la página. Con teclado sale al llegar a la celda.
(() => {
  const tipos = {}; let caja = null, celda = null, abre = null, cierra = null, vigila = null;
  window.viRegistrar = (tipo, f) => { tipos[tipo] = f; };
  // Una celda con ventana. `dentro` es el html de la celda.
  window.viCelda = (tipo, id, dentro, clase = '') => `<div class="vi-celda ${clase}" data-vi="${tipo}:${id}" tabindex="0">${dentro}</div>`;
  // Un dato por línea; los vacíos no salen.
  window.viDatos = (xs) => `<dl class="vi-dl">${xs.filter(x => x && x[1] != null && x[1] !== '').map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  const quitar = () => { clearInterval(vigila); clearTimeout(abre); clearTimeout(cierra); if (caja) caja.hidden = true; if (celda) celda.classList.remove('vi-on'); celda = null; };
  window.viCerrar = quitar;
  const mostrar = (el) => {
    const [tipo, ...r] = el.dataset.vi.split(':'), html = tipos[tipo] && tipos[tipo](r.join(':'));
    quitar(); if (!html || !el.isConnected) return;
    if (!caja) {
      caja = document.createElement('div'); caja.className = 'vi-caja'; caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-label', 'Detalle');
      caja.addEventListener('mouseenter', () => clearTimeout(cierra));
      caja.addEventListener('mouseleave', () => { cierra = setTimeout(quitar, 180); });
      caja.addEventListener('click', (e) => { if (e.target.closest('button')) setTimeout(quitar, 0); });
      document.body.appendChild(caja);
    }
    caja.innerHTML = html; caja.hidden = false; caja.scrollTop = 0; celda = el; el.classList.add('vi-on');
    // Debajo de la celda; arriba si no cabe. Nunca se sale de la pantalla.
    const a = el.getBoundingClientRect(), b = caja.getBoundingClientRect(), M = 10;
    const abajo = innerHeight - a.bottom - M, arriba = a.top - M;
    const debajo = abajo >= Math.min(b.height, 260) || abajo >= arriba;
    caja.style.maxHeight = `${Math.max(160, Math.min(440, (debajo ? abajo : arriba) - 8))}px`;
    const h = caja.getBoundingClientRect().height;
    caja.style.left = `${Math.max(M, Math.min(a.left, innerWidth - b.width - M))}px`;
    caja.style.top = `${debajo ? a.bottom + 6 : a.top - h - 6}px`;
    // Si la pantalla cambia debajo (otra sección, la tabla se repinta), se va sola.
    clearInterval(vigila); vigila = setInterval(() => { if (!celda || !celda.isConnected) quitar(); }, 250);
  };
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest && e.target.closest('[data-vi]');
    if (!el) return;
    clearTimeout(cierra); if (el === celda) return;
    clearTimeout(abre); abre = setTimeout(() => mostrar(el), Number(el.dataset.viEspera) || 160);
  });
  document.addEventListener('mouseout', (e) => {
    const el = e.target.closest && e.target.closest('[data-vi]');
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    clearTimeout(abre); clearTimeout(cierra); cierra = setTimeout(quitar, 180);
  });
  document.addEventListener('focusin', (e) => { if (e.target.matches && e.target.matches('[data-vi]') && e.target.matches(':focus-visible')) mostrar(e.target); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') quitar(); });
  document.addEventListener('mousedown', (e) => { if (caja && !caja.hidden && !caja.contains(e.target)) quitar(); });
  document.addEventListener('scroll', (e) => { if (caja && !caja.hidden && !caja.contains(e.target)) quitar(); }, true);
})();
