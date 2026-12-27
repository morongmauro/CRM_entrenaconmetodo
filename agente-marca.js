// =====================================================
// EL AGENTE SEÑALA EN LA PÁGINA
// =====================================================
// · Al aplicar sus cambios («Aplicar todo»): mira la pantalla antes y después
//   y marca con borde y fondo amarillo lo que cambió. Si son varias cosas, la
//   página se va moviendo a cada una. Si en esta pantalla no se ve el cambio,
//   marca la fila o la tarjeta del cliente.
// · Al responder: marca en la pantalla los clientes que nombra.
// La marca dura unos segundos y se va sola.
// Va DESPUÉS de agente.js y asistente-rutinas.js.
// =====================================================

const AGM_SEL = '[data-fecha], [data-tq-cliente], tr, li, [data-cp], [data-pp], [data-tm-barra], .card, [data-ent-rutina], [data-rutina-id]';
const AGM_PASO = 1500, AGM_DURA = 6000, AGM_MAX = 10;
const agmTexto = (el) => String(el.textContent || '').replace(/\s+/g, ' ').trim();
function agmClave(el) {
  for (const a of el.attributes) if (a.name.startsWith('data-') && a.value && a.value.length < 80) return `${el.tagName}|${a.name}=${a.value}`;
  return `${el.tagName}|${agmTexto(el).slice(0, 40)}`;
}
function agmFoto() {
  const m = new Map(), vista = document.getElementById('view');
  if (vista) vista.querySelectorAll(AGM_SEL).forEach(el => { const k = agmClave(el); if (!m.has(k)) m.set(k, new Set()); m.get(k).add(agmTexto(el)); });
  return m;
}
// Lo que cambió entre dos fotos: lo más chico (si cambió una celda, la celda;
// no la tabla entera).
function agmCambios(antes) {
  const vista = document.getElementById('view');
  if (!vista) return [];
  const cand = [...vista.querySelectorAll(AGM_SEL)].filter(el => { const k = agmClave(el); return !antes.has(k) || !antes.get(k).has(agmTexto(el)); })
    .filter(el => el.offsetParent !== null && agmTexto(el));
  return cand.filter(el => !cand.some(o => o !== el && el.contains(o))).slice(0, AGM_MAX);
}
// Marca y recorre, uno por uno.
function agmMarcar(els) {
  const lista = [...new Set(els.filter(Boolean))].slice(0, AGM_MAX);
  if (!lista.length) return 0;
  document.querySelectorAll('.ag-marca').forEach(x => x.classList.remove('ag-marca', 'ag-marca-ahora'));
  lista.forEach(el => el.classList.add('ag-marca'));
  lista.forEach((el, k) => setTimeout(() => {
    try { el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' }); } catch (e) { /* nada */ }
    el.classList.add('ag-marca-ahora');
    setTimeout(() => el.classList.remove('ag-marca-ahora'), AGM_PASO - 200);
  }, k * AGM_PASO));
  setTimeout(() => lista.forEach(el => el.classList.remove('ag-marca', 'ag-marca-ahora')), lista.length * AGM_PASO + AGM_DURA);
  return lista.length;
}
// Dónde está un cliente en esta pantalla: su fila o lo más chico que lo nombra.
function agmDeCliente(c) {
  const vista = document.getElementById('view');
  if (!vista || !c) return null;
  const fila = vista.querySelector(`[data-tq-cliente="${c.id}"]`);
  if (fila) return fila;
  const nom = String(c.nombre || '').trim();
  if (nom.length < 3) return null;
  const n = nom.toLowerCase();
  const hojas = [...vista.querySelectorAll('a, b, strong, span, td, h2, h3, h4, p, div')]
    .filter(el => el.offsetParent !== null && agmTexto(el).toLowerCase().startsWith(n) && agmTexto(el).length <= nom.length + 60);
  hojas.sort((a, b) => agmTexto(a).length - agmTexto(b).length);
  const h = hojas[0];
  return h ? (h.closest('tr, li, .card, [data-tq-cliente]') || h) : null;
}
async function agmClientesEn(texto) {
  let lista = [];
  try { lista = await db.clientes.list(); } catch (e) { return []; }
  const t = String(texto || '').toLowerCase();
  return lista.filter(c => c.nombre && t.includes(String(c.nombre).trim().toLowerCase()));
}
const agmEspera = (ms) => new Promise(r => setTimeout(r, ms));
// Espera a que la pantalla termine de cargar: si no, marcaba como «cambio» lo
// que apenas se estaba pintando.
const agmQuieta = (ms = 700, max = 8000) => new Promise(r => {
  const v = document.getElementById('view'); if (!v) return r();
  let t = setTimeout(fin, ms); const tope = setTimeout(fin, max);
  const o = new MutationObserver(() => { clearTimeout(t); t = setTimeout(fin, ms); });
  o.observe(v, { childList: true, subtree: true, characterData: true });
  function fin() { clearTimeout(t); clearTimeout(tope); o.disconnect(); r(); }
});

// Al aplicar: foto antes, aplicar, refrescar la pantalla, foto después.
if (typeof window.rutAplicar === 'function') {
  const aplicarBase = window.rutAplicar;
  window.rutAplicar = async function () {
    const antes = agmFoto();
    const nombres = (typeof _rut !== 'undefined' ? _rut.propuestas : []).map(p => String(p.descripcion || '').split(' · ')[0]).filter(Boolean);
    const vista = typeof _currentView !== 'undefined' ? _currentView : '';
    const r = await aplicarBase.apply(this, arguments);
    try {
      // Fuera de Rutinas la pantalla no se repinta sola: se refresca.
      if (vista && vista !== 'entrenamiento' && typeof rerenderView === 'function') {
        if (vista === 'toques' && typeof _tq !== 'undefined') { _tq.datos = null; _tq.leido = 0; }
        await rerenderView();
      }
      await agmQuieta();
      let marcados = agmMarcar(agmCambios(antes));
      if (!marcados && nombres.length) {
        const cli = await agmClientesEn(nombres.join(' | '));
        marcados = agmMarcar(cli.map(agmDeCliente));
      }
    } catch (e) { console.warn('marcar cambios', e); }
    return r;
  };
}

// Al responder: marca los clientes que nombra (si están en esta pantalla).
if (typeof window.agPreguntar === 'function') {
  const preguntarBase = window.agPreguntar;
  window.agPreguntar = async function () {
    const r = await preguntarBase.apply(this, arguments);
    try {
      const ch = typeof _ag !== 'undefined' ? _ag.chat : null;
      const ult = ch && ch.visible ? [...ch.visible].reverse().find(m => m.rol === 'asistente') : null;
      if (ult && ult.texto) {
        const cli = await agmClientesEn(ult.texto);
        agmMarcar(cli.slice(0, 6).map(agmDeCliente));
      }
    } catch (e) { console.warn('marcar clientes', e); }
    return r;
  };
}
window.agmMarcar = agmMarcar;
