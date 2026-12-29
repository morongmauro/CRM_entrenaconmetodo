// CON QUÉ TELÉFONO Y NAVEGADOR ABREN LA APP (dic 2026) ─ Clientes
// Lo reporta la app al abrirse ({ marca, navegador, oscuro }). Sirve para una
// cosa: saber a quién le puede salir oscurecida (el navegador de Samsung pinta
// las páginas de oscuro cuando el teléfono está en modo oscuro).
(() => {
  const NAV = { Samsung: 'Navegador de Samsung' };
  window.telefonosHTML = (clientes, mapa) => {
    const con = clientes.map(c => ({ c, e: (mapa.get(normalizeName(c.nombre || '')) || {}).equipo })).filter(x => x.e && x.e.marca), faltan = clientes.filter(c => !con.some(x => x.c === c));
    const orden = (x) => (x.e.marca === 'Samsung' ? (x.e.navegador === 'Samsung' ? 0 : 1) : 2);
    con.sort((a, b) => orden(a) - orden(b) || a.c.nombre.localeCompare(b.c.nombre, 'es'));
    const sam = con.filter(x => x.e.marca === 'Samsung'), propio = sam.filter(x => x.e.navegador === 'Samsung'), otros = con.filter(x => x.e.marca !== 'Samsung');
    const fila = ({ c, e }) => `<div data-telefono="${e.marca}-${e.navegador}" style="display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1.4fr);gap:12px;align-items:center;padding:9px 0;border-top:1px solid #EFECE4;font-size:15px">
      <button type="button" onclick="verCliente('${c.id}')" style="text-align:left;background:none;border:0;padding:0;font:inherit;font-weight:600;color:#2F6CC4;cursor:pointer;overflow-wrap:anywhere">${escapeHtml(c.nombre)}</button>
      <span>${escapeHtml(e.marca)}</span><span>${escapeHtml(NAV[e.navegador] || e.navegador)}${e.marca === 'Samsung' && e.navegador === 'Samsung' ? `<span style="display:block;font-size:14px;color:#A8460B">${e.oscuro ? 'Teléfono en modo oscuro' : 'Le puede salir oscura'}</span>` : ''}</span></div>`;
    return `<div data-telefonos style="background:#fff;border-radius:18px;padding:16px 18px;margin-bottom:12px;color:#1F1F1F">
      <div style="font-size:17px;font-weight:800">Con qué teléfono abren la app</div>
      <div data-telefonos-resumen style="font-size:15px;color:#5F5F64;margin:3px 0 ${sam.length ? 10 : 0}px">${!con.length ? 'Se llena solo: cada cliente aparece la próxima vez que abra su app.' : sam.length ? `${sam.length} con Samsung: ${propio.length} en el navegador de Samsung y ${sam.length - propio.length} en otro.` : 'Ninguno con Samsung hasta ahora.'}</div>
      ${sam.map(fila).join('')}
      ${otros.length ? `<details style="border-top:1px solid #EFECE4;margin-top:${sam.length ? 0 : 10}px"><summary style="cursor:pointer;padding:11px 0;font-size:15px;font-weight:600">Los demás teléfonos (${otros.length})</summary>${otros.map(fila).join('')}</details>` : ''}
      ${con.length && faltan.length ? `<div data-telefonos-faltan style="font-size:14px;color:#5F5F64;border-top:1px solid #EFECE4;padding-top:10px">Faltan ${faltan.length}, salen cuando vuelvan a abrir su app: ${faltan.map(c => escapeHtml(c.nombre)).join(', ')}.</div>` : ''}
    </div>`;
  };
})();
