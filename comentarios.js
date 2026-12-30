// =====================================================
// COMENTARIOS · lo que quieres recordar de cada cliente, en cada tabla
// =====================================================
// En Toques, Pagos, Alimentación, Entrenamiento, Composición, Aprendizaje y
// Equipo hay una columna «Comentario»: muestra el último que dejaste ahí y su
// fecha. Al tocarla salen los anteriores (para tenerlos a la vista) y la caja
// para escribir el de hoy. Son solo tuyos: tu cliente no los ve y no cuentan
// como toque.
//
// Tabla: notas_cliente (la misma de «Anotar»), con tipo 'c:<sección>'. Quien
// lee las notas de conversación los deja por fuera (cmEs).
// =====================================================

const CM_SEC = { toques: 'Toques', pagos: 'Pagos', comida: 'Alimentación', entreno: 'Entrenamiento', composicion: 'Composición', aprendizaje: 'Aprendizaje', equipo: 'Equipo', clientes: 'Clientes' };
const cmEs = (n) => /^c:/.test(String((n && n.tipo) || ''));
const cmSec = (n) => String(n.tipo).slice(2);
const _cm = { por: null, en: 0, error: false, id: null, sec: null, todos: false, t: null };
const CM_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const cmFecha = (f) => { const [y, m, d] = String(f || '').slice(0, 10).split('-').map(Number); return m ? `${d} ${CM_MES[m - 1]}${y !== Number(fmt.hoy().slice(0, 4)) ? ` ${y}` : ''}` : ''; };

async function cmCargar() {
  const { data, error } = await sb.from('notas_cliente').select('id, cliente_id, fecha, texto, tipo, created_at').like('tipo', 'c:%').order('created_at', { ascending: false }).limit(1000);
  _cm.error = !!error;
  if (error) return _cm.por;
  _cm.por = {}; _cm.en = Date.now();
  (data || []).filter(cmEs).forEach(n => { (_cm.por[n.cliente_id] = _cm.por[n.cliente_id] || []).push(n); });
  return _cm.por;
}
const cmDe = (id, sec = null) => ((_cm.por || {})[id] || []).filter(n => !sec || cmSec(n) === sec);

// ── La celda ─────────────────────────────────────────────────────────────
function cmDentro(id, sec) {
  if (!_cm.por) return '';
  const xs = cmDe(id, sec), u = xs[0];
  return u ? `<span class="cm-t">${escapeHtml(u.texto)}</span><small>${cmFecha(u.fecha || u.created_at)}${xs.length > 1 ? ` · ${xs.length} en total` : ''}</small>` : '<span class="cm-mas">+ Comentar</span>';
}
window.cmCelda = (id, sec) => {
  clearTimeout(_cm.t); _cm.t = setTimeout(() => cmPintar(true), 30);
  const u = cmDe(id, sec)[0];
  return `<button type="button" class="cm-cel" data-cm="${id}" data-cm-sec="${sec}" onclick="event.stopPropagation();cmAbrir('${id}','${sec}')" title="${u ? escapeHtml(u.texto) : 'Dejar un comentario con la fecha de hoy'}">${cmDentro(id, sec)}</button>`;
};
async function cmPintar(sirveLoLeido = false) {
  // Filtrar u ordenar una tabla no vuelve a leer lo de hace un momento.
  if (!(sirveLoLeido && _cm.por && Date.now() - _cm.en < 15000)) await cmCargar().catch(() => {});
  document.querySelectorAll('[data-cm]').forEach(b => {
    const h = _cm.por ? cmDentro(b.dataset.cm, b.dataset.cmSec) : '<span class="cm-mas">+ Comentar</span>';
    if (b.innerHTML !== h) b.innerHTML = h;
    const u = cmDe(b.dataset.cm, b.dataset.cmSec)[0]; if (u) b.title = u.texto;
  });
}

// ── La ventana: los anteriores y el de hoy ───────────────────────────────
function cmListaHTML() {
  const aqui = cmDe(_cm.id, _cm.sec), todos = cmDe(_cm.id), otros = todos.length - aqui.length, xs = _cm.todos ? todos : aqui;
  const cab = `<div class="cm-cab"><b>${xs.length ? 'Lo que comentaste antes' : 'Todavía no hay comentarios aquí'}</b>${otros ? `<button type="button" class="se-lk" data-cm-todos onclick="cmTodos()">${_cm.todos ? `Solo los de ${CM_SEC[_cm.sec]}` : `Ver también ${otros === 1 ? 'el de otra sección' : `los ${otros} de otras secciones`}`}</button>` : ''}</div>`;
  return cab + xs.map(n => `<div class="cm-f" data-cm-nota="${n.id}"><time>${cmFecha(n.fecha || n.created_at)}</time><div><p>${escapeHtml(n.texto)}</p>${_cm.todos ? `<small>${CM_SEC[cmSec(n)] || ''}</small>` : ''}</div><button type="button" class="cm-x" onclick="cmBorrar('${n.id}')" aria-label="Borrar este comentario">Borrar</button></div>`).join('');
}
window.cmTodos = () => { _cm.todos = !_cm.todos; const l = document.querySelector('[data-cm-lista]'); if (l) l.innerHTML = cmListaHTML(); };
window.cmAbrir = async (id, sec) => {
  Object.assign(_cm, { id: String(id), sec, todos: false });
  if (!_cm.por) await cmCargar().catch(() => {});
  const c = (await db.clientes.list().catch(() => [])).find(x => String(x.id) === String(id));
  openModal(modalShell(`${c ? escapeHtml(c.nombre) : 'Cliente'} · ${CM_SEC[sec] || ''}`, `<div data-cm-caja>
      <div class="cm-l">Comentario de hoy, ${cmFecha(fmt.hoy())}</div>
      <textarea id="cm-texto" aria-label="Comentario de hoy" rows="3" style="width:100%;padding:10px 12px;font-size:16px" placeholder="Lo que quieres recordar la próxima vez" onkeydown="if((event.ctrlKey||event.metaKey)&&event.key==='Enter')cmGuardar()"></textarea>
      <p class="cm-ay">Solo lo ves tú. No cuenta como toque.</p>
      <div data-cm-lista>${cmListaHTML()}</div></div>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cerrar</button><button class="btn btn-primary" data-cm-guardar onclick="cmGuardar()">Guardar</button>`));
  setTimeout(() => document.getElementById('cm-texto')?.focus(), 60);
};
window.cmGuardar = async () => {
  const el = document.getElementById('cm-texto'), texto = (el?.value || '').trim(), b = document.querySelector('[data-cm-guardar]');
  if (!texto) { toast('Escribe el comentario'); el?.focus(); return; }
  if (b) { if (b.disabled) return; b.disabled = true; }
  const { error } = await sb.from('notas_cliente').insert({ cliente_id: _cm.id, fecha: fmt.hoy(), texto, tipo: `c:${_cm.sec}`, estado: 'cerrado' });
  if (b) b.disabled = false;
  if (error) { toast(/notas_cliente|relation|schema cache/i.test(error.message || '') ? 'Falta correr migraciones/notas-cliente.sql en Supabase' : 'No pude guardar el comentario. Intenta otra vez.'); return; }
  closeModal(); toast('Comentario guardado');
  cmCambio(_cm.id);
};
window.cmBorrar = async (id) => {
  if (!confirm('¿Borrar este comentario?')) return;
  const { error } = await sb.from('notas_cliente').delete().eq('id', id);
  if (error) { toast('No pude borrarlo'); return; }
  await cmCambio(_cm.id);
  const l = document.querySelector('[data-cm-lista]'); if (l) l.innerHTML = cmListaHTML();
};
async function cmCambio(id) { await cmPintar(); if (typeof window.seComentarios === 'function') window.seComentarios(id); }
// Para el historial de Seguimiento.
window.cmLeer = async (id) => { await cmCargar(); return cmDe(id).map(n => ({ ...n, seccion: CM_SEC[cmSec(n)] || '' })); };

(function () {
  const s = document.createElement('style');
  s.textContent = `
  html body #view button.cm-cel{display:block;width:100%;min-width:130px;max-width:210px;min-height:40px;padding:4px 6px;border:0;border-radius:10px;background:none;box-shadow:none;text-align:left;font:inherit;font-size:14.5px;font-weight:500;line-height:1.3;color:#1F1F1F;white-space:normal;cursor:pointer}
  @media (min-width:1001px){html body #view .tq-t button.cm-cel{min-width:92px;max-width:124px;padding:4px 2px}html body #view .tq-t .cm-t{white-space:normal}}
  html body #view button.cm-cel:hover{background:#F3F1EB}
  .cm-cel .cm-t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
  .cm-cel small{display:block;font-size:14px;color:#6E6A63;font-weight:500}
  .cm-cel .cm-mas{color:#2752A8;font-weight:600;white-space:nowrap}
  .cm-l{display:block;font-size:15px;font-weight:700;margin-bottom:6px;color:#1F1F1F}.cm-ay{font-size:14px;color:#6E6A63;margin:6px 0 0}
  .cm-cab{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:baseline;margin-top:18px;padding-bottom:8px;font-size:15.5px}
  .cm-f{display:grid;grid-template-columns:74px 1fr auto;gap:12px;padding:10px 0;border-top:1px solid rgba(31,31,31,.1);font-size:15.5px;line-height:1.4}
  .cm-f time{color:#6E6A63;font-size:14.5px;font-variant-numeric:tabular-nums}.cm-f p{margin:0;white-space:pre-line;overflow-wrap:anywhere}.cm-f small{color:#6E6A63;font-size:14px}
  .cm-x{border:0;background:none;font:inherit;font-size:14px;color:#6E6A63;cursor:pointer;align-self:start;padding:2px 4px}.cm-x:hover{color:#B2402B;text-decoration:underline}`;
  document.head.appendChild(s);
})();
