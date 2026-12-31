// =====================================================
// HOJA · piezas que comparten Toques, Bandeja, Journey, Rutinas y Pagos
// =====================================================
// Los estilos están en hoja.css. Aquí van las piezas que se repiten:
//   hjTabs   pestañas con línea amarilla y su cantidad
//   hjCab    el título de una parte de la hoja, con su frase que orienta
//   hjDato   una fila «nombre · dato» del detalle
//   hjAro    un aro con su dato adentro
//   hjDos    la lista a la izquierda y el detalle a la derecha
// En el teléfono el detalle abre encima de la lista (hjAbrir / hjCerrar).
// =====================================================

const _hj = { abierto: null };
const hjTabs = (items, attrs = '') => `<div class="hj-tb" role="tablist" ${attrs}>${items.filter(Boolean).map(x => `<button type="button" role="tab" aria-selected="${!!x.on}" class="${x.on ? 'on' : ''}" ${x.attrs || ''} onclick="${x.fn}">${x.t}${x.n == null ? '' : ` <i>${x.n}</i>`}</button>`).join('')}</div>`;
const hjCab = (titulo, sub = '', frase = '', der = '') => `<div class="se-cab"><h4>${titulo}</h4>${sub ? `<span class="se-g">${sub}</span>` : ''}${der ? `<span class="se-cab-d">${der}</span>` : ''}</div>${frase ? `<p class="se-frase" data-hj-frase>${frase}</p>` : ''}`;
const hjDato = (nombre, html, attrs = '') => (html ? `<div class="se-dato" ${attrs}><b>${nombre}</b><div>${html}</div></div>` : '');
// UN MENSAJE del CRM: raya amarilla, lo que pasa en negrita y qué hacer en gris.
// Se lee, no se toca; si lleva botón, va en su línea. `lineas`: [pasa, qué hacer, botón].
const hjMsj = (lineas, attrs = '', titulo = 'Para tener en cuenta') => { const l = lineas.filter(x => x && x[0]); return l.length ? `<div class="hj-msj" data-hj-msj ${attrs}>${titulo ? `<small>${titulo}</small>` : ''}${l.map(([p, h, b]) => `<p><b>${p}</b>${h ? ` <span>${h}</span>` : ''}${b || ''}</p>`).join('')}</div>` : ''; };
const hjTag = (t, tono, attrs = '') => `<span class="se-tag se-t-${tono}" ${attrs}>${t}</span>`;
const hjBarra = (nombre, pct, valor, color = '#1F1F1F') => `<div class="se-rut"><span>${nombre}</span><span class="se-bar"><i style="width:${Math.max(0, Math.min(100, Math.round(pct || 0)))}%;background:${color}"></i></span><b>${valor}</b></div>`;
// Un aro que se llena, con el dato en el centro. `p` de 0 a 1.
const hjAro = (p, color, texto, lado = 68, grueso = 7, letra = 16) => {
  const r = (lado - grueso) / 2, L = 2 * Math.PI * r, m = lado / 2, x = Math.max(0, Math.min(1, p || 0));
  return `<svg class="hj-aro" width="${lado}" height="${lado}" viewBox="0 0 ${lado} ${lado}"><circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="#E9E6DF" stroke-width="${grueso}"/>${x > 0 ? `<circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="${color}" stroke-width="${grueso}" stroke-linecap="round" stroke-dasharray="${(L * x).toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 ${m} ${m})"/>` : ''}<text x="50%" y="50%" dy=".36em" text-anchor="middle" style="font-size:${letra}px" font-weight="800" fill="#1F1F1F">${texto}</text></svg>`;
};
// `clave` es la sección: en el teléfono recuerda si el detalle está abierto.
const hjDos = (clave, lista, detalle, clase = '') => `<div class="hj-dos ${clase}${_hj.abierto === clave ? ' hj-abierto' : ''}" data-hj-dos="${clave}"><div class="hj-lista">${lista}</div><div class="hj-det" data-hj-det><button type="button" class="hj-b c hj-volver" data-hj-volver onclick="hjCerrar()">‹ Volver a la lista</button><div data-hj-cuerpo>${detalle}</div></div></div>`;
window.hjAbrir = (clave) => { _hj.abierto = clave; const d = document.querySelector(`[data-hj-dos="${clave}"]`); if (d) { d.classList.add('hj-abierto'); d.querySelector('.hj-det').scrollTop = 0; } };
window.hjCerrar = () => { _hj.abierto = null; document.querySelectorAll('.hj-abierto').forEach(d => d.classList.remove('hj-abierto')); };
// Cambia solo el detalle (sin volver a pintar la lista ni leer nada).
function hjPintarDetalle(clave, html) {
  const d = document.querySelector(`[data-hj-dos="${clave}"] [data-hj-cuerpo]`);
  if (d) d.innerHTML = html;
  return !!d;
}
// Al cambiar de sección, el detalle no queda abierto encima.
if (typeof navigate === 'function') {
  const antes = navigate;
  // eslint-disable-next-line no-global-assign
  navigate = function (v) { if (v !== _currentView) _hj.abierto = null; return antes.apply(this, arguments); };
}
