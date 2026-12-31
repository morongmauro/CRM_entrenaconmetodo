// =====================================================
// MENSAJES PROGRAMADOS · Bandeja y Comunidad
// =====================================================
// «Cuándo: Ahora | Programar» en «Escribir mensaje» (uno o todos los activos),
// en «Nueva publicación» y en cada mensaje del calendario de la Comunidad.
// Lo programado queda en mensajes_programados (migraciones/
// mensajes-programados.sql). A su hora lo entrega el servidor de la app
// (mealtracker/api/_programados.js); aquí se guarda, se cambia y se cancela.
// Carga DESPUÉS de bandeja.js, comunidad.js, comunidad-calendario.js y nota-semana.js.

const _pr = { filas: [], sinTabla: false };
const PR_SQL = 'Falta correr migraciones/mensajes-programados.sql en Supabase';
const prDosC = (n) => String(n).padStart(2, '0');
const prYmd = (d) => `${d.getFullYear()}-${prDosC(d.getMonth() + 1)}-${prDosC(d.getDate())}`;
const prHora = (h) => `${h % 12 || 12} ${h < 12 ? 'a. m.' : 'p. m.'}`;
const prCuando = (iso, largo = false) => { const d = new Date(iso); return `${d.toLocaleDateString('es-CO', largo ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')}${largo ? ' a las' : ','} ${d.getMinutes() ? d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) : prHora(d.getHours())}`; };

// ── El control ───────────────────────────────────────────────────────────
// `solo`: sin «Ahora» (en «Cambiar»). `en`: la fecha con la que abre.
function prCuandoHTML(id, { solo = false, en = null, fecha = null } = {}) {
  const m = en ? new Date(en) : (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); if (fecha) { const f = new Date(fecha + 'T08:00:00'); if (f > new Date()) return f; } return d; })();
  return `<div class="pr" data-pr="${id}" data-pr-on="${solo ? 1 : 0}">
    ${solo ? '' : `<b class="pr-t">Cuándo</b><div role="radiogroup" aria-label="Cuándo" class="pr-op">${[['0', 'Ahora'], ['1', 'Programar']].map(([k, t]) => `<button type="button" role="radio" aria-checked="${k === '0'}" data-pr-modo="${k}" onclick="prModo('${id}', ${k})">${t}</button>`).join('')}</div>`}
    <div class="pr-f" data-pr-f ${solo ? '' : 'hidden'}><input type="date" data-pr-dia aria-label="Día" min="${prYmd(new Date())}" value="${prYmd(m)}" onchange="prCambio('${id}')">
      <select data-pr-hora aria-label="Hora" onchange="prCambio('${id}')">${Array.from({ length: 16 }, (_, i) => i + 6).map(h => `<option value="${h}" ${h === m.getHours() ? 'selected' : ''}>${prHora(h)}</option>`).join('')}</select>
      <p data-pr-dice></p></div></div>`;
}
// { on, iso, error }: `on` falso = ahora.
function prLeer(id) {
  const c = document.querySelector(`[data-pr="${id}"]`);
  if (!c || c.hidden || c.dataset.prOn !== '1') return { on: false };
  const f = c.querySelector('[data-pr-dia]').value, h = Number(c.querySelector('[data-pr-hora]').value);
  if (!f) return { on: true, error: 'Elige el día' };
  const [y, m, d] = f.split('-').map(Number), t = new Date(y, m - 1, d, h);
  return t <= new Date() ? { on: true, error: 'Esa hora ya pasó: elige otra' } : { on: true, iso: t.toISOString() };
}
window.prModo = (id, on) => { const c = document.querySelector(`[data-pr="${id}"]`); c.dataset.prOn = on ? '1' : '0'; c.querySelectorAll('[data-pr-modo]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.prModo === String(on)))); c.querySelector('[data-pr-f]').hidden = !on; prCambio(id); };
window.prCambio = (id) => {
  const c = document.querySelector(`[data-pr="${id}"]`), r = prLeer(id), p = c && c.querySelector('[data-pr-dice]'); if (!c) return;
  p.textContent = !r.on ? '' : r.error ? `${r.error}.` : `Sale solo el ${prCuando(r.iso, true)}`; p.classList.toggle('mal', !!r.error);
  if (id === 'mj' && window.msjCuenta) msjCuenta();
  if (id === 'com') document.getElementById('com-publicar').textContent = r.on ? 'Programar' : 'Publicar';
};
// Devuelve true si quedó guardado.
async function prGuardar(tipo, iso, contenido) {
  const { error } = await sb.from('mensajes_programados').insert({ tipo, sale_en: iso, contenido });
  if (error) { toastError(/mensajes_programados|relation|schema cache/i.test(error.message || '') ? PR_SQL : 'No se pudo programar: ' + (error.message || 'error')); return false; }
  toast(`Programado: sale el ${prCuando(iso, true)}`, 5000);
  prPintar();
  return true;
}
// Para uno o varios, en su inicio. para: [{ c, texto }]
async function prGuardarInicio(iso, para, { clave, todos = false, base = '' }) {
  const lista = await Promise.all(para.map(async ({ c, texto }) => ({ cliente_id: c.id, nombre: c.nombre, texto, mt_id: (typeof resolverMealtrackerId === 'function' ? await resolverMealtrackerId(c).catch(() => null) : null) || undefined })));
  return prGuardar('inicio', iso, { clave, contexto: 'Mensaje', todos, base, para: lista });
}

// ── Lo que está por salir ────────────────────────────────────────────────
async function prCargar() {
  const { data, error } = await sb.from('mensajes_programados').select('*').is('entregado_en', null).is('cancelado_en', null).order('sale_en', { ascending: true });
  _pr.sinTabla = !!error; _pr.filas = error ? [] : (data || []);
  return _pr.filas;
}
const prTexto = (f) => { const c = f.contenido || {}; return String(f.tipo === 'comunidad' ? c.texto : c.base || ((c.para || [])[0] || {}).texto || ''); };
const prPara = (f) => { const p = (f.contenido || {}).para || []; return f.tipo === 'comunidad' ? 'Comunidad' : p.length === 1 ? p[0].nombre : `${p.length} clientes`; };
function prListaHTML(tipo) {
  const l = _pr.filas.filter(f => f.tipo === tipo && !(f.contenido || {}).borrador_id);
  if (!l.length) return '';
  return `<section class="pr-l" data-pr-caja><h4>Programados <i>${l.length}</i></h4>${l.map(f => {
    const tarde = Date.now() - Date.parse(f.sale_en) > 2 * 3600000;
    return `<div class="pr-i" data-pr-fila="${f.id}"><div class="pr-c"><b>${escapeHtml(prCuando(f.sale_en))}</b><span>${escapeHtml(prPara(f))}</span></div>
      <p title="${escapeHtml(prTexto(f))}">${escapeHtml(prTexto(f).replace(/\s+/g, ' '))}${tarde ? ' <b class="pr-mal">Todavía no sale: se entrega en la próxima pasada.</b>' : ''}</p>
      <div class="pr-a"><button type="button" onclick="prEditar('${f.id}')">Cambiar</button><button type="button" onclick="prCancelar('${f.id}')">Cancelar</button></div></div>`; }).join('')}</section>`;
}
async function prPintar() {
  const cajas = () => document.querySelectorAll('[data-pr-lista]');
  if (!cajas().length) return;
  await prCargar().catch(() => {});
  cajas().forEach(x => { x.innerHTML = prListaHTML(x.dataset.prLista); });
}
window.prCancelar = async (id) => {
  const f = _pr.filas.find(x => x.id === id); if (!f) return;
  if (!confirm(`¿Cancelar el mensaje del ${prCuando(f.sale_en, true)}?\n\nYa no va a salir.`)) return;
  if (await prCambiar(id, { cancelado_en: new Date().toISOString() })) { toast('Cancelado: ya no sale.'); prPintar(); if (typeof ccalPintar === 'function') ccalPintar(); }
};
// Solo si todavía no salió.
async function prCambiar(id, cambios) {
  const { data, error } = await sb.from('mensajes_programados').update(cambios).eq('id', id).is('entregado_en', null).select('id');
  if (error) { toastError('No se pudo guardar: ' + (error.message || 'error')); return false; }
  if (Array.isArray(data) && !data.length) { toastError('Ese mensaje ya salió.'); prPintar(); return false; }
  return true;
}
window.prEditar = (id) => {
  const f = _pr.filas.find(x => x.id === id); if (!f) return;
  const varios = f.tipo === 'inicio' && ((f.contenido || {}).para || []).length > 1;
  openModal(modalShell('Cambiar el mensaje programado', `<p class="pr-g">Para: <b>${escapeHtml(prPara(f))}</b></p>
    ${varios ? `<p class="pr-g">${escapeHtml(prTexto(f)).replace(/\n/g, '<br>')}</p><p class="pr-g">Cada quien tiene su texto. Para cambiarlo, cancélalo y escríbelo de nuevo.</p>` : `<textarea id="pr-texto" class="mj-c" rows="6" maxlength="${f.tipo === 'inicio' ? 600 : 4000}" aria-label="Mensaje">${escapeHtml(prTexto(f))}</textarea>`}
    ${prCuandoHTML('edit', { solo: true, en: f.sale_en })}`,
  `<button class="btn btn-secondary" onclick="closeModal()">Volver</button><button class="btn btn-primary" data-pr-guardar onclick="prGuardarCambio('${id}')">Guardar</button>`));
  prCambio('edit');
};
window.prGuardarCambio = async (id) => {
  const f = _pr.filas.find(x => x.id === id), r = prLeer('edit'), t = document.getElementById('pr-texto'); if (!f) return;
  if (r.error) return toast(r.error);
  const c = { ...f.contenido };
  if (t) { const v = t.value.trim(); if (!v) return toast('Escribe el mensaje'); if (f.tipo === 'comunidad') c.texto = v; else { c.base = v; c.para = [{ ...c.para[0], texto: v }]; } }
  if (await prCambiar(id, { sale_en: r.iso, contenido: c })) { closeModal(); toast(`Guardado: sale el ${prCuando(r.iso, true)}`); prPintar(); if (typeof ccalPintar === 'function') ccalPintar(); }
};

// ── Un mensaje del calendario de la Comunidad ────────────────────────────
window.prBorrador = async (id) => {
  const d = await ccalCargar(), f = (d.filas || []).find(x => x.id === id); if (!f || f.publicado_en) return;
  openModal(modalShell('Programar en la Comunidad', `<p class="pr-g"><b>${escapeHtml(ccalPrimeraLinea(f.texto))}</b></p>${prCuandoHTML('bor', { solo: true, fecha: f.fecha })}
    <label class="pr-ch"><input type="checkbox" id="pr-avisar"> Avisar al teléfono cuando salga</label>`,
  `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button><button class="btn btn-primary" data-pr-bor onclick="prBorradorOk('${id}', this)">Programar</button>`));
  prCambio('bor');
};
window.prBorradorOk = async (id, b) => {
  const r = prLeer('bor'); if (r.error) return toast(r.error);
  b.disabled = true;
  const d = await ccalCargar(), f = (d.filas || []).find(x => x.id === id), avisar = document.getElementById('pr-avisar').checked;
  if (f && await prGuardar('comunidad', r.iso, { texto: f.texto, fijado: false, avisar, borrador_id: id })) { closeModal(); ccalPintar(); } else b.disabled = false;
};
const prDeBorrador = (id) => _pr.filas.find(f => (f.contenido || {}).borrador_id === id);

(() => {
  // La lista va debajo del título de la Bandeja y de «Nueva publicación».
  const con = (r, poner) => { const o = routes[r]; if (typeof o !== 'function') return; routes[r] = async (...a) => { const x = await o(...a); try { poner(); prPintar(); } catch (e) { /* la página sigue */ } return x; }; };
  const lista = (t) => { const d = document.createElement('div'); d.dataset.prLista = t; return d; };
  con('bandeja', () => { const h = document.querySelector('[data-bdj-vista] .hj-h'); if (h && !document.querySelector('[data-pr-lista]')) h.after(lista('inicio')); });
  con('comunidad', () => { const h = document.getElementById('com-nuevo'); if (h && !document.querySelector('[data-pr-lista]')) h.after(lista('comunidad')); });
  const s = document.createElement('style');
  s.textContent = `.pr{margin-top:14px}.pr-t{display:block;font-size:15px;font-weight:700;margin:0 0 6px}.pr-op{display:flex;gap:8px;flex-wrap:wrap}
.pr-op button{font:inherit;font-size:15px!important;font-weight:650;min-height:42px;padding:0 18px;border:1px solid #D9D5CB!important;border-radius:999px;background:#fff;color:#1F1F1F;cursor:pointer}.pr-op button[aria-checked=true]{background:#1F1F1F;border-color:#1F1F1F!important;color:#fff}
.pr-f{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}.pr-f[hidden]{display:none}.pr-f input,.pr-f select{font:inherit;font-size:16px!important;height:46px;padding:0 14px!important;border:1px solid #D9D5CB!important;border-radius:14px!important;background-color:#fff!important;color:#1F1F1F;width:auto}
.pr-f p{flex-basis:100%;margin:2px 0 0;font-size:15px;color:#55534E}.pr-f p.mal{color:#B2402B;font-weight:600}.pr-g{font-size:15.5px;color:#55534E;margin:0 0 10px}.pr-g b{color:#1F1F1F}.pr-ch{display:flex;align-items:center;gap:9px;margin-top:14px;font-size:15.5px}
.pr-l{background:#fff;border-radius:20px;padding:16px 20px;margin:0 0 16px;box-shadow:0 1px 2px rgba(40,40,30,.04),0 6px 16px rgba(60,60,40,.05)}.pr-l h4{font-size:17px!important;font-weight:800;margin:0 0 2px;color:#1F1F1F}.pr-l h4 i{font-style:normal;font-weight:600;color:#6E6A63}
.pr-i{display:grid;grid-template-columns:190px minmax(0,1fr) auto;gap:4px 20px;align-items:start;padding:10px 0;font-size:15px}.pr-i+.pr-i{border-top:1px solid rgba(31,31,31,.09)}.pr-c b{display:block;color:#1F1F1F}.pr-c b::first-letter{text-transform:uppercase}.pr-c span{color:#55534E}.pr-i p{margin:0;color:#3A3A38;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pr-a{display:flex;gap:16px}.pr-a button{border:0;background:none;padding:4px 0;font:inherit;font-size:15px;font-weight:600;color:#2F6CC4;cursor:pointer}.pr-a button:hover{text-decoration:underline;text-underline-offset:3px}.pr-mal{color:#A24F0E}#com-izq .pr-i{grid-template-columns:minmax(0,1fr) auto}#com-izq .pr-i p{grid-column:1/-1;order:3}
@media(max-width:700px){.pr-i{grid-template-columns:minmax(0,1fr) auto}.pr-i p{grid-column:1/-1;order:3}}`;
  document.head.append(s);
})();
