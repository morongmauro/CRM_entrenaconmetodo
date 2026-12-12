// =====================================================
// PAGOS · CLIENTES QUE NO GENERAN PAGOS
// =====================================================
// Familia, cuentas de prueba…: se marcan con «No genera pagos»
// (clientes.sin_cobro). No salen en la tabla ni en los totales, el cobro del
// mes no se les crea y su app no les muestra avisos de pago. Debajo de la
// tabla se ven aparte, con «Elegir quiénes» para marcar o quitar.
// SQL: migraciones/sin-cobro.sql. Carga DESPUÉS de app.js.
// =====================================================

const _sc = { lista: [] };

async function scPintar() {
  const caja = document.getElementById('pagos-content');
  if (!caja) return;
  let clientes = [];
  try { clientes = await db.clientes.list(); } catch (e) { return; }
  _sc.lista = (clientes || []).filter(c => c.estado !== 'finalizado');
  const sin = _sc.lista.filter(c => c.sin_cobro).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
  document.getElementById('pagos-sin-cobro')?.remove();
  caja.insertAdjacentHTML('afterend', `
    <div id="pagos-sin-cobro" class="card mt-4" data-sin-cobro>
      <div class="flex items-center justify-between gap-3 flex-wrap">
        <div class="min-w-0">
          <div class="font-semibold text-slate-900">No generan pagos <span class="text-slate-400 font-normal">· ${sin.length}</span></div>
          <div class="text-sm text-slate-500 mt-0.5">${sin.length
            ? sin.map(c => `<a class="cursor-pointer hover:underline" onclick="verCliente('${c.id}')">${escapeHtml(c.nombre)}</a>`).join(' · ')
            : 'Nadie. Marca aquí a familia o cuentas de prueba: salen en la tabla con una raya, no cuentan en los totales y su app no les cobra.'}</div>
        </div>
        <button class="btn btn-secondary btn-sm" data-sin-cobro-elegir onclick="scAbrir()">Elegir quiénes</button>
      </div>
    </div>`);
}

window.scAbrir = () => {
  const filas = _sc.lista.slice().sort((a, b) => (b.sin_cobro ? 1 : 0) - (a.sin_cobro ? 1 : 0) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  openModal(modalShell('¿Quiénes no generan pagos?', `
    <p class="text-sm text-slate-500 mb-3">Los marcados salen en la tabla con una raya y «No paga»: no cuentan en los totales, no se les crea el cobro del mes y su app no les muestra avisos de pago.</p>
    <input class="mb-2" placeholder="Buscar cliente" oninput="scFiltrar(this.value)" data-sc-buscar>
    <div data-sc-lista style="max-height:52vh;overflow:auto;border:1px solid #ECEAE4;border-radius:12px">
      ${filas.map(c => `<label class="flex items-center gap-3 px-3 py-2.5 cursor-pointer" style="border-bottom:1px solid #F1EFEA;text-transform:none;letter-spacing:0;font-size:14px;margin:0;color:inherit" data-sc-fila="${escapeHtml(String(c.nombre).toLowerCase())}">
        <input type="checkbox" data-sc-id="${c.id}" ${c.sin_cobro ? 'checked' : ''} style="width:18px;height:18px">
        <span class="flex-1 min-w-0"><span class="font-semibold text-slate-900">${escapeHtml(c.nombre)}</span>
          <span class="block text-xs text-slate-500">${c.estado === 'pausa' ? 'En pausa · ' : ''}${Number(c.monto) > 0 ? fmt.money(c.monto, c.moneda) + '/mes' : 'sin monto'}${c.dia_pago ? ' · día ' + c.dia_pago : ''}</span></span>
      </label>`).join('')}
    </div>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
     <button class="btn btn-primary" data-sc-guardar onclick="scGuardar()">Guardar</button>`));
};
window.scFiltrar = (q) => {
  q = String(q || '').toLowerCase().trim();
  document.querySelectorAll('[data-sc-fila]').forEach(el => { el.style.display = !q || el.dataset.scFila.includes(q) ? '' : 'none'; });
};
window.scGuardar = async () => {
  const btn = document.querySelector('[data-sc-guardar]'); if (btn) btn.disabled = true;
  const cambios = [...document.querySelectorAll('[data-sc-id]')]
    .map(i => ({ id: i.dataset.scId, sin: i.checked }))
    .filter(x => !!(_sc.lista.find(c => c.id === x.id) || {}).sin_cobro !== x.sin);
  try {
    for (const x of cambios) {
      const { error } = await sb.from('clientes').update({ sin_cobro: x.sin }).eq('id', x.id);
      if (error) {
        if (/sin_cobro|schema cache|column/i.test(error.message || '')) { toast('Falta correr migraciones/sin-cobro.sql en Supabase'); if (btn) btn.disabled = false; return; }
        throw error;
      }
    }
    closeModal();
    toast(cambios.length ? `Listo: ${cambios.length} cambio${cambios.length === 1 ? '' : 's'}` : 'Sin cambios');
    if (typeof invalidarCache === 'function') invalidarCache('clientes', 'pagos');
    if (routes.pagos && _currentView === 'pagos') routes.pagos();
  } catch (e) {
    if (btn) btn.disabled = false;
    toast('No se pudo guardar: ' + String((e && e.message) || e).slice(0, 120));
  }
};

(() => {
  if (typeof routes === 'undefined' || typeof routes.pagos !== 'function') return;
  const original = routes.pagos;
  routes.pagos = async (...args) => { const r = await original(...args); scPintar().catch(() => {}); return r; };
})();
