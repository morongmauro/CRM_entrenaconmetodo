// =====================================================
// PAGOS · CAMBIAR LA FECHA DE CORTE TOCÁNDOLA
// =====================================================
// En la columna «Día» de Pagos el día es un botón: eliges su próximo corte y
// de ahí en adelante ese es su día de pago. Mueve lo mismo que una pausa
// aprobada (ausPagoMover, ausencias-crm.js): si el corte nuevo cae en otro mes,
// el cobro sin pagar pasa a ese mes y los meses que se salta quedan en $0.
// El corte viejo y el nuevo quedan en clientes.cortes_cambios
// (migraciones/corte-manual.sql); sin esa columna el corte cambia igual.
// Carga DESPUÉS de pagos-pausa.js.
// =====================================================

const _pc = { c: null, corte: null, nuevo: null, mov: null, pagos: [], turno: 0 };
const pcEsDia = (d) => Number(d) >= 1 && Number(d) <= 31;

// Puro: el corte que está en juego. Si el mes en curso está sin pagar, el de
// este mes (aunque ya haya pasado); si no, el primero que viene sin pagar.
function pcCorteActual(dia, pagos, hoy) {
  if (!pcEsDia(dia)) return null;
  const debe = (m) => pagos.some(p => p.mes === m && !p.pagado && Number(p.monto) > 0) && !pagos.some(p => p.mes === m && p.pagado);
  const pago = (m) => pagos.some(p => p.mes === m && p.pagado);
  let m = ausMesDe(hoy);
  if (debe(m)) return ausCorte(m, dia);
  for (let i = 0; i < 14; i++, m = ausMasMes(m, 1)) if (!pago(m) && ausCorte(m, dia) >= hoy) return ausCorte(m, dia);
  return ausCorte(m, dia);
}

function pcTexto() {
  const { c, corte, nuevo, mov, pagos } = _pc;
  const f = pzCorta, hoy = fmt.hoy();
  if (!nuevo) return 'Elige una fecha.';
  if (corte && nuevo === corte) return `Su corte ya es el <b>${f(corte)}</b>.`;
  const dia = Number(nuevo.slice(8, 10));
  const li = [];
  li.push(corte ? `Su corte pasa del <s>${f(corte)}</s> al <b>${f(nuevo)}</b>.` : `Su primer corte será el <b>${f(nuevo)}</b>.`);
  li.push(`Desde ahí, su día de pago es el <b>${dia}</b> de cada mes${dia > 28 ? ' (o el último día, si el mes es más corto)' : ''}.`);
  if (mov && mov.mover) li.push(`El cobro de ${ausMesNombre(mov.mover.de)} pasa a ${ausMesNombre(mov.mover.a)}.`);
  const vacios = mov ? mov.ceros.filter(m => !(mov.mover && mov.mover.de === m)) : [];
  if (vacios.length) li.push(`Sin cobro en ${vacios.map(ausMesNombre).join(' y ')}.`);
  const av = mov ? mov.avisos.slice() : [];
  const mes = ausMesDe(nuevo);
  const pagado = pagos.some(p => p.mes === mes && p.pagado);
  const van = pzDiasEntre(nuevo, hoy);
  if (van > 0 && !pagado && !c.sin_cobro) av.push(van > 8 ? `Esa fecha pasó hace ${van} días: si no ha pagado, su app se bloquea.` : `Esa fecha ya pasó: si no ha pagado, le sale el aviso de pago hoy.`);
  const debe = [...new Set(pagos.filter(p => p.mes < ausMesDe(hoy) && !p.pagado && Number(p.monto) > 0 && !pagos.some(q => q.mes === p.mes && q.pagado)).map(p => p.mes))].filter(m => !(mov && mov.mover && mov.mover.de === m));
  if (debe.length) av.push(`Todavía debe ${debe.map(ausMesNombre).join(' y ')}: ese aviso le sigue saliendo.`);
  if (c.estado === 'pausa') av.push('Está en pausa: no se le cobra hasta que lo pongas «Activo». Al reactivarlo se respeta esta fecha.');
  return li.map(t => `<div>${t}</div>`).join('') + av.map(t => `<div class="pc-av" data-pc-aviso>${escapeHtml(t)}</div>`).join('');
}
// Sin fecha previa: si su primer corte es en otro mes, el cobro de este mes
// (que se crea solo) se va con él; si no, saldría como vencido.
const pcMover = () => {
  const { c, corte, nuevo } = _pc;
  if (corte) return ausPagoMover(c.id, Number(c.dia_pago), corte, nuevo);
  const mes = ausMesDe(fmt.hoy());
  return ausMesDe(nuevo) > mes ? ausPagoMover(c.id, null, `${mes}-01`, nuevo) : null;
};
async function pcCalcular() {
  const t = ++_pc.turno;
  _pc.mov = _pc.nuevo && _pc.nuevo !== _pc.corte ? await pcMover() : null;
  if (t !== _pc.turno) return;
  const caja = document.querySelector('[data-pc-res]'); if (caja) caja.innerHTML = pcTexto();
  const b = document.querySelector('[data-pc-guardar]'); if (b) b.disabled = !_pc.nuevo || _pc.nuevo === _pc.corte;
}
window.pcFecha = (v) => {
  const i = document.getElementById('pc-fecha');
  _pc.nuevo = /^\d{4}-\d{2}-\d{2}$/.test(v || '') && (!i || i.validity.valid) ? v : null;
  const b = document.querySelector('[data-pc-guardar]'); if (b) b.disabled = true;
  pcCalcular();
};

window.pagCambiarCorte = async (id) => {
  const c = (await db.clientes.list()).find(x => String(x.id) === String(id));
  if (!c) return;
  const hoy = fmt.hoy();
  const { data, error } = await sb.from('pagos').select('id,mes,pagado,monto').eq('cliente_id', c.id);
  if (error) { toast('No pude leer sus cobros. Inténtalo de nuevo.'); return; }
  const pagos = data || [];
  const corte = pcCorteActual(c.dia_pago, pagos, hoy);
  Object.assign(_pc, { c, corte, nuevo: corte || null, mov: null, pagos });
  const min = corte ? `${ausMesDe(corte)}-01` : hoy;
  const max = ausCorte(ausMasMes(ausMesDe(corte || hoy), 6), 31);
  openModal(modalShell(`Fecha de corte de ${escapeHtml(String(c.nombre || '').split(' ')[0])}`, `
    <div data-pc>
      <div class="pc-hoy">${corte ? `Hoy: <b>${pzCorta(corte)}</b> · día ${c.dia_pago} de cada mes` : 'Todavía no tiene fecha de corte.'}</div>
      <label class="pc-campo">Próximo corte<input type="date" id="pc-fecha" value="${corte || ''}" min="${min}" max="${max}" onchange="pcFecha(this.value)" oninput="pcFecha(this.value)"></label>
      <div class="pp-res" data-pc-res></div>
    </div>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
     <button class="btn btn-primary" data-pc-guardar disabled onclick="pcGuardar()">Guardar corte</button>`));
  pcCalcular();
};

window.pcGuardar = async () => {
  const { c, corte, nuevo } = _pc;
  if (!c || !nuevo || nuevo === corte) return;
  const btn = document.querySelector('[data-pc-guardar]'); if (btn) btn.disabled = true;
  try {
    const dia = Number(nuevo.slice(8, 10));
    const mov = await pcMover();
    if (mov) await ausPagoAplicar(mov, c, 'Cambio de fecha de corte: el cobro se corrió');
    const fila = { dia_pago: dia };
    // En pausa sin fecha: al reactivar ya no se recalcula, manda esta fecha.
    if (c.estado === 'pausa' && c.pausa_info) fila.pausa_info = { ...c.pausa_info, remanentes: null, corte_antes: null, dia_antes: null };
    const r = await sb.from('clientes').update(fila).eq('id', c.id);
    if (r.error) throw r.error;
    let sinRastro = false;
    if (corte) {
      const cambio = { corte_antes: corte, corte_nuevo: nuevo, dia_antes: Number(c.dia_pago), dia_nuevo: dia, en: new Date().toISOString() };
      const h = await sb.from('clientes').update({ cortes_cambios: [...(Array.isArray(c.cortes_cambios) ? c.cortes_cambios : []), cambio] }).eq('id', c.id);
      sinRastro = !!h.error;
    }
    closeModal();
    toast(`${c.nombre}: su corte es el ${pzCorta(nuevo)}${sinRastro ? ' · para ver el corte viejo, corre migraciones/corte-manual.sql' : ''}`);
    if (typeof invalidarCache === 'function') invalidarCache('clientes', 'pagos');
    if (routes.pagos && _currentView === 'pagos') routes.pagos();
  } catch (e) {
    if (btn) btn.disabled = false;
    toast('No se pudo cambiar el corte: ' + String((e && e.message) || e).slice(0, 120));
  }
};

(function () {
  const s = document.createElement('style');
  s.textContent = `
  .pc-dia{display:inline-flex;align-items:center;gap:5px;border:1px solid #D9D6CE !important;background:#fff !important;border-radius:999px !important;padding:4px 11px !important;font:inherit;font-weight:700;color:#1F1F1F;cursor:pointer;white-space:nowrap}
  td[data-pagos-dia]{padding:8px 10px !important}
  .pc-dia:hover{border-color:#1F1F1F !important;background:#F7F6F2 !important}
  .pc-dia svg{width:12px;height:12px;color:#8A8F98;flex:none}
  .pc-hoy{font-size:14.5px;color:#55534E;margin-bottom:12px}.pc-hoy b{color:#1F1F1F}
  .pc-campo{display:flex;flex-direction:column;gap:5px;font-size:13.5px;font-weight:600;color:#6E6E73}
  .pc-campo input{height:44px;border:1px solid #D9D6CE;border-radius:12px;padding:0 12px !important;font-size:16px;color:#1F1F1F;background:#fff}
  [data-pc] .pp-res>div+div{margin-top:4px}
  .pc-av{color:#A8480F}
  `;
  document.head.appendChild(s);
})();
