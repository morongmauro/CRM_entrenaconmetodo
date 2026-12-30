// CON QUÉ TELÉFONO Y NAVEGADOR ABREN LA APP (dic 2026) ─ Clientes
// Lo reporta la app al abrirse ({ marca, navegador, oscuro, repinta, version }).
// Sirve para una cosa: saber a quién le puede salir oscurecida. Pasa solo en
// Android: algunos navegadores repintan las páginas con el teléfono en modo
// oscuro. En iPhone no.
(() => {
  const NAV = { Samsung: 'Navegador de Samsung', Xiaomi: 'Navegador de Xiaomi', Huawei: 'Navegador de Huawei' };
  // Los navegadores de la marca del teléfono son los que repintan sin avisar.
  const riesgo = (e) => !/iPhone|Computador/.test(e.marca) && (!!NAV[e.navegador] || e.repinta);
  const nota = (e) => (!riesgo(e) ? '' : e.oscuro || e.repinta ? 'Teléfono en modo oscuro: revisa cómo la ve' : 'Le puede salir oscura');
  const dia = (v) => { const d = new Date(v < 1e12 ? v * 1000 : v); return v > 1e9 && !isNaN(d) ? `App del ${d.getDate()} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getMonth()]}` : ''; };
  // Para la matriz de Clientes. Reinstalar desde Chrome solo lo resuelve si hoy
  // la abre con el navegador de la marca.
  window.telefonoRiesgo = (e) => ({ riesgo: riesgo(e) && (e.oscuro || e.repinta || !!NAV[e.navegador]), reinstalar: riesgo(e) && !!NAV[e.navegador], nombre: NAV[e.navegador] ? `Navegador ${e.navegador}` : e.navegador || '—', version: dia(e.version) });
  const leer = (clientes, mapa) => { const con = clientes.map(c => ({ c, e: (mapa.get(normalizeName(c.nombre || '')) || {}).equipo })).filter(x => x.e && x.e.marca); return { con, faltan: clientes.filter(c => !con.some(x => x.c === c)) }; };
  window.telefonosDatos = (clientes, mapa) => ({ con: leer(clientes, mapa).con.length });
  // El detalle de la fila «Con qué teléfono la abren» (clientes-app.js).
  window.telefonosHTML = (clientes, mapa) => {
    const { con, faltan } = leer(clientes, mapa);
    const orden = ({ e }) => (riesgo(e) ? (e.oscuro || e.repinta ? 0 : 1) : e.marca === 'Samsung' ? 2 : 3);
    con.sort((a, b) => orden(a) - orden(b) || a.c.nombre.localeCompare(b.c.nombre, 'es'));
    const and = con.filter(x => !/iPhone|Computador/.test(x.e.marca)), sam = and.filter(x => x.e.marca === 'Samsung'), otros = con.filter(x => !and.includes(x)), enSam = sam.filter(x => x.e.navegador === 'Samsung').length;
    const fila = ({ c, e }) => `<div data-telefono="${escapeHtml(e.marca)}-${escapeHtml(e.navegador)}" style="display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1.5fr);gap:12px;align-items:center;padding:9px 0;border-top:1px solid #EFECE4;font-size:15px">
      <button type="button" onclick="verCliente('${c.id}')" style="text-align:left;background:none;border:0;padding:0;font:inherit;font-weight:600;color:#2F6CC4;cursor:pointer;overflow-wrap:anywhere">${escapeHtml(c.nombre)}</button>
      <span>${escapeHtml(e.marca)}${dia(e.version) ? `<span style="display:block;font-size:14px;color:#5F5F64">${dia(e.version)}</span>` : ''}</span><span>${escapeHtml(NAV[e.navegador] || e.navegador)}${nota(e) ? `<span style="display:block;font-size:14px;color:#A8460B">${nota(e)}</span>` : ''}</span></div>`;
    const avisar = and.filter(x => nota(x.e)), lk = ({ c }) => `<button type="button" class="ca-l" onclick="verCliente('${c.id}')">${escapeHtml(c.nombre)}</button>`;
    return `<div data-telefonos>
      <p data-telefonos-resumen>${!con.length ? '<span class="ca-g">Se llena solo: cada cliente aparece la próxima vez que abra su app.</span>' : `${and.length} con Android${sam.length ? `, ${sam.length} con Samsung (${enSam} en el navegador de Samsung y ${sam.length - enSam} en otro)` : ''}. En iPhone la app siempre sale clara.`}</p>
      ${avisar.length ? `<p data-telefonos-oscura><span class="ca-n">Les puede salir oscura:</span> ${avisar.map(lk).join(', ')}</p>` : ''}
      ${con.length && faltan.length ? `<p data-telefonos-faltan class="ca-g">${faltan.length === 1 ? 'Falta 1, sale cuando vuelva' : `Faltan ${faltan.length}, salen cuando vuelvan`} a abrir su app: ${faltan.map(c => escapeHtml(c.nombre)).join(', ')}.</p>` : ''}
      ${con.length ? `<details class="ca-ver"><summary><span class="ca-l" style="color:#2F6CC4 !important">Ver el teléfono de cada uno (${con.length})</span></summary>${and.map(fila).join('')}${otros.map(fila).join('')}</details>` : ''}
    </div>`;
  };
})();
