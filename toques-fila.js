// TOQUES · LA FILA CORTA (dic 2026)
// En el computador cada celda muestra lo que manda, el dato que lo explica y la
// acción. Lo demás sigue en la misma celda (nada se quita): sale en la ventana
// al pararse encima, o en la fila con «Filas completas». En el teléfono, todo.
const TQF = { cliente: 'Contacto', escribio: 'Lo que escribió', toques: 'Tus toques', entreno: 'Entrenamiento', comida: 'Alimentación', aprende: 'Aprendizaje', pendientes: 'Pendientes', dicho: 'Qué le has dicho' };
const tqfCompletas = () => { try { return localStorage.getItem('crm:toques-completas') === '1'; } catch (e) { return false; } };
window.tqfAlternar = () => {
  const v = !tqfCompletas(); try { localStorage.setItem('crm:toques-completas', v ? '1' : '0'); } catch (e) { /* solo esta vez */ }
  document.querySelector('.tq-t')?.classList.toggle('corta', !v);
  const b = document.querySelector('[data-tq-completas]'); if (b) { b.textContent = v ? 'Filas cortas' : 'Filas completas'; b.setAttribute('aria-pressed', String(v)); }
};
const tqfVi = (id, col) => `data-tq-k="${col}" data-vi="tq:${id}|${col}" data-vi-espera="300"`;
viRegistrar('tq', (k) => {
  const [id, col] = k.split('|'), tr = document.querySelector(`#view tr[data-tq-cliente="${id}"]`), td = tr && tr.querySelector(`td[data-tq-k="${col}"]`);
  if (!td || !td.closest('.tq-t.corta') || innerWidth < 1100) return '';
  const c = td.cloneNode(true);
  c.querySelectorAll('.tq-i,.tm-barra,.tm-tag,.tq-res,.tq-acc,.qt-sug,.tq-solo').forEach(x => x.remove());
  if (!c.textContent.trim()) return '';
  const n = tr.querySelector('.tq-nom b')?.textContent.trim().split(/\s+/)[0] || '';
  return `<h4>${TQF[col] || ''}</h4><p class="tq-v-n">${escapeHtml(n)}</p><div class="tq-v">${c.innerHTML}</div>`;
});
// Pendientes, en tres líneas: qué, cuánto falta y la acción del primero.
function tqfPendientes(f, conPp) {
  if (f.estado === 'pausa') return '<div class="tq-res tq-i"><span class="tq-hs">En pausa</span></div>';
  const id = f.c.id, l = (conPp ? ppDe(id) : []).filter(x => x.estado === 'toca' || x.estado === 'recordar' || x.estado === 'pedido');
  const nom = (xs) => { const t = xs.map(x => PP_NOMBRE[x.tipo]).map((x, i) => (i ? x.toLowerCase() : x)); return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : t[0]; };
  const lk = (t, fn, a) => `<button type="button" class="tp-ver" ${a} onclick="event.stopPropagation();${fn}">${t}</button>`;
  let h, s, tono = '', b = '';
  if (f.videos && f.videos.porRevisar) {
    const n = f.videos.porRevisar; h = `${n} video${n === 1 ? '' : 's'} por revisar`; tono = ' na'; s = l.length ? `y ${nom(l).toLowerCase()} por pedir` : 'te llegó y falta revisarlo'; b = lk('Revisar', `vtAbrir('${id}')`, 'data-tqf="revisar"');
  } else if (l.length) {
    const pedir = l.filter(x => x.estado === 'toca'), rec = l.filter(x => x.estado === 'recordar'); h = nom(l);
    if (pedir.length) { s = l.length === 1 ? 'toca pedirlo' : `${pedir.length} por pedir`; tono = ' na'; b = lk('Pedir', `ppPedir('${id}','${pedir[0].tipo}')`, 'data-tqf="pedir"'); }
    else if (rec.length) { s = 'pedido, no ha llegado'; tono = ' na'; b = lk('Recordar', `ppRecordar('${id}','${rec[0].tipo}')`, 'data-tqf="recordar"'); }
    else s = l.length === 1 ? 'pedido, esperando' : 'pedidos, esperando';
  } else { h = 'Nada pendiente'; s = ''; }
  return `<div class="tq-res" data-tqf-pend><div class="tq-i"><div><b class="tq-h">${h}</b>${s ? `<span class="tq-hs${tono}">${s}</span>` : ''}</div></div>${b}</div>`;
}
