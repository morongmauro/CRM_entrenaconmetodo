// =====================================================
// PAGOS · PAUSAR Y REACTIVAR DESDE LA ETIQUETA DE ESTADO
// =====================================================
// Al poner «En pausa» en la tabla de Pagos se pregunta qué pausa es:
//   · Vacaciones (con fechas): desde cuándo y cuántos días. Se guarda como
//     una pausa aprobada (la misma de la Bandeja, ausencias-crm.js): su
//     fecha de corte se corre esos días (los días que le faltaban para el
//     corte se cuentan desde que vuelve) y su ciclo se alarga. El cliente
//     sigue «Activo»: la pausa ya tiene sus fechas.
//   · Sin fecha (no sabe cuándo vuelve): queda «En pausa» y se guardan los
//     días que le faltaban para su corte (clientes.pausa_info). Al ponerlo
//     «Activo» otra vez: nuevo corte = el día que vuelve + esos días; su día
//     de pago cambia a ese, y su ciclo se alarga las semanas que estuvo fuera.
// Tabla: clientes.pausa_info (jsonb) · migraciones/pausa-sin-fecha.sql.
// Carga DESPUÉS de app.js y ausencias-crm.js.
// =====================================================

const _pz = { cliente: null, tipo: 'vacaciones', dias: 7 };
const pzDiasEntre = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const pzCorta = (f) => (typeof fmt !== 'undefined' && fmt.fechaCorta ? fmt.fechaCorta(f) : f);

// El próximo corte desde una fecha (si el día ya pasó este mes, el del mes que viene).
function pzProximoCorte(desde, dia) {
  let corte = ausCorte(ausMesDe(desde), dia);
  if (corte < desde) corte = ausCorte(ausMasMes(ausMesDe(desde), 1), dia);
  return corte;
}

// Puro (con prueba): lo que queda guardado al pausar sin fecha.
function pzPausaSinFecha(c, hoy) {
  const dia = Number(c.dia_pago);
  if (!(dia >= 1 && dia <= 31)) return { tipo: 'sin_fecha', desde: hoy, remanentes: null, corte_antes: null, dia_antes: null };
  const corte = pzProximoCorte(hoy, dia);
  return { tipo: 'sin_fecha', desde: hoy, remanentes: pzDiasEntre(hoy, corte), corte_antes: corte, dia_antes: dia };
}
// Puro: al reactivar, el nuevo corte y cuántas semanas se alarga su ciclo.
function pzReactivar(info, hoy) {
  const fuera = Math.max(0, pzDiasEntre(info.desde, hoy));
  const corte = info.remanentes != null ? AUS_SUMAR(hoy, info.remanentes) : null;
  return { fuera, semanas: Math.ceil(fuera / 7), corte_nuevo: corte, dia_nuevo: corte ? Number(corte.slice(8, 10)) : null };
}

// ── La ventana: ¿qué pausa es? ──
function pzVentana(c) {
  const hoy = fmt.hoy();
  const sf = pzPausaSinFecha(c, hoy);
  const hasta = AUS_SUMAR(_pz.desde, _pz.dias - 1);
  const t = _pz.tipo;
  const opcion = (k, titulo, sub) => `<button type="button" class="pp-op ${t === k ? 'on' : ''}" data-pp-tipo="${k}" onclick="pzTipo('${k}')"><b>${titulo}</b><span>${sub}</span></button>`;
  return `
    <div class="pp-ops">
      ${opcion('vacaciones', 'Vacaciones (con fechas)', 'Sabes desde cuándo y cuántos días')}
      ${opcion('sin_fecha', 'Pausa sin fecha', 'No sabe cuándo vuelve')}
    </div>
    ${t === 'vacaciones' ? `
      <div class="pp-campos">
        <label>Desde<input type="date" id="pp-desde" value="${_pz.desde}" onchange="pzDesde(this.value)"></label>
        <div class="pp-dias"><span>Días</span><div><button type="button" onclick="pzDias(-1)" aria-label="Un día menos">−</button><b data-pp-dias>${_pz.dias}</b><button type="button" onclick="pzDias(1)" aria-label="Un día más">+</button></div></div>
      </div>
      <div class="pp-res" data-pp-res>Fuera del <b>${pzCorta(_pz.desde)}</b> al <b>${pzCorta(hasta)}</b> · retoma el <b>${pzCorta(AUS_SUMAR(hasta, 1))}</b>.<br>
        Se corren su fecha de corte y su ciclo esos días (los días que le faltaban para el corte se cuentan desde que vuelve). Sigue «Activo» en Pagos.</div>`
    : `
      <div class="pp-res" data-pp-res>${sf.remanentes != null
        ? `Le faltan <b>${sf.remanentes} día${sf.remanentes === 1 ? '' : 's'}</b> para su corte (${pzCorta(sf.corte_antes)}). Quedan guardados.<br>Cuando lo vuelvas a poner «Activo», su corte será <b>ese día + ${sf.remanentes} días</b>, y su ciclo se alarga las semanas que estuvo fuera.`
        : 'No tiene día de pago en su ficha: solo queda en pausa.'}
        <br>Mientras tanto no se le cobra.</div>`}`;
}
function pzPintar() {
  const caja = document.getElementById('pp-cuerpo');
  if (caja && _pz.cliente) caja.innerHTML = pzVentana(_pz.cliente);
}
window.pzTipo = (k) => { _pz.tipo = k; pzPintar(); };
window.pzDias = (d) => { _pz.dias = Math.max(1, Math.min(120, _pz.dias + d)); pzPintar(); };
window.pzDesde = (v) => { if (v) { _pz.desde = v; pzPintar(); } };

window.pzAbrirPausa = (c, sel) => {
  Object.assign(_pz, { cliente: c, tipo: 'vacaciones', dias: 7, desde: fmt.hoy(), sel });
  openModal(modalShell(`Pausar a ${escapeHtml(String(c.nombre || '').split(' ')[0])}`, `<div id="pp-cuerpo" data-pp>${pzVentana(c)}</div>`,
    `<button class="btn btn-secondary" onclick="pzCancelar()">Cancelar</button>
     <button class="btn btn-primary" data-pp-confirmar onclick="pzConfirmar()">Pausar</button>`));
};
window.pzCancelar = () => { if (_pz.sel && _pz.cliente) _pz.sel.value = _pz.cliente.estado; closeModal(); };

window.pzConfirmar = async () => {
  const c = _pz.cliente; if (!c) return;
  const hoy = fmt.hoy();
  const btn = document.querySelector('[data-pp-confirmar]'); if (btn) btn.disabled = true;
  try {
    if (_pz.tipo === 'vacaciones') {
      const desde = _pz.desde, hasta = AUS_SUMAR(desde, _pz.dias - 1), ahora = new Date().toISOString();
      const r = await sb.from('ausencias').insert({ cliente_id: c.id, desde, hasta, motivo: 'vacaciones', nota: 'Pausa por vacaciones (desde Pagos)', origen: 'coach', pausa: 'pendiente', pausa_dias: _pz.dias, vista_en: ahora }).select().single();
      if (r.error) throw r.error;
      await ausCargar(true);
      if (!_aus.lista.find(x => x.id === r.data.id)) _aus.lista.push(r.data);
      closeModal();
      await ausPausaAprobar(r.data.id);
    } else {
      const info = pzPausaSinFecha(c, hoy);
      const r = await sb.from('clientes').update({ estado: 'pausa', pausa_info: info }).eq('id', c.id);
      if (r.error) {
        if (/pausa_info|schema cache|column/i.test(r.error.message || '')) { toast('Falta correr migraciones/pausa-sin-fecha.sql en Supabase'); if (btn) btn.disabled = false; return; }
        throw r.error;
      }
      closeModal();
      toast(info.remanentes != null ? `${c.nombre}: en pausa · le quedan ${info.remanentes} días para su corte` : `${c.nombre}: en pausa`);
    }
    if (typeof invalidarCache === 'function') invalidarCache('clientes', 'pagos', 'fases');
    if (typeof routes !== 'undefined' && routes.pagos && _currentView === 'pagos') routes.pagos();
  } catch (e) {
    if (btn) btn.disabled = false;
    toast('No se pudo pausar: ' + String((e && e.message) || e).slice(0, 120));
  }
};

// ── Reactivar una pausa sin fecha ──
window.pzAbrirReactivar = (c, sel) => {
  const hoy = fmt.hoy();
  const info = c.pausa_info || {};
  const r = pzReactivar(info, hoy);
  Object.assign(_pz, { cliente: c, sel });
  openModal(modalShell(`Reactivar a ${escapeHtml(String(c.nombre || '').split(' ')[0])}`, `<div data-pp-reactivar class="pp-res" style="margin:0">
      En pausa desde el <b>${pzCorta(info.desde)}</b> (${r.fuera} día${r.fuera === 1 ? '' : 's'}).<br>
      ${r.corte_nuevo ? `Le faltaban <b>${info.remanentes} días</b> para su corte: su nuevo corte es el <b>${pzCorta(r.corte_nuevo)}</b> (día de pago ${info.dia_antes} → <b>${r.dia_nuevo}</b>).<br>` : ''}
      ${r.semanas ? `Su ciclo se alarga <b>${r.semanas} semana${r.semanas === 1 ? '' : 's'}</b> (los que vienen después se corren igual).` : ''}
    </div>`,
    `<button class="btn btn-secondary" onclick="pzCancelar()">Cancelar</button>
     <button class="btn btn-primary" data-pp-reactivar-ok onclick="pzConfirmarReactivar()">Reactivar</button>`));
};
window.pzConfirmarReactivar = async () => {
  const c = _pz.cliente; if (!c) return;
  const hoy = fmt.hoy();
  const info = c.pausa_info || {};
  const r = pzReactivar(info, hoy);
  const btn = document.querySelector('[data-pp-reactivar-ok]'); if (btn) btn.disabled = true;
  try {
    const err = (x) => { if (x && x.error) throw x.error; return x; };
    // Su ciclo: el que tenía el día en que se pausó se alarga; los siguientes se corren.
    if (r.semanas > 0 && info.desde) {
      if (window.lecturasFrescas) window.lecturasFrescas('fases');
      const { data: fases } = await sb.from('fases').select('id,nombre,fecha_inicio,semanas,estado').eq('cliente_id', c.id);
      const fs = (fases || []).filter(f => f.fecha_inicio && f.semanas);
      const fase = fs.find(f => f.fecha_inicio <= info.desde && ausFin(f) >= info.desde);
      if (fase) {
        const fin = ausFin(fase);
        const despues = fs.filter(f => f.id !== fase.id && f.fecha_inicio > fin).sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio));
        for (const f of despues) err(await sb.from('fases').update({ fecha_inicio: AUS_SUMAR(f.fecha_inicio, r.semanas * 7) }).eq('id', f.id));
        err(await sb.from('fases').update({ semanas: fase.semanas + r.semanas }).eq('id', fase.id));
      }
    }
    const fila = { estado: 'activo', pausa_info: null };
    if (r.dia_nuevo) fila.dia_pago = r.dia_nuevo;
    err(await sb.from('clientes').update(fila).eq('id', c.id));
    // Queda la pausa en su historial (y en su calendario): días fuera y su
    // corte viejo → nuevo. Si la tabla no tiene esas columnas, no frena nada.
    if (info.desde && r.fuera > 0) {
      const ahora = new Date().toISOString();
      const pago = r.corte_nuevo && info.corte_antes ? { corte_antes: info.corte_antes, corte_nuevo: r.corte_nuevo, dia_antes: info.dia_antes, dia_nuevo: r.dia_nuevo } : null;
      try {
        await sb.from('ausencias').insert({ cliente_id: c.id, desde: info.desde, hasta: AUS_SUMAR(hoy, -1), motivo: 'otro', nota: 'Pausa sin fecha (desde Pagos)',
          origen: 'coach', vista_en: ahora, pausa: 'aprobada', pausa_dias: r.fuera, pausa_resuelta_en: ahora,
          pausa_cambios: { sin_fecha: true, aprobada_en: ahora, dias: r.fuera, pago } });
      } catch (e) { /* sin columnas de pausa: sigue igual */ }
    }
    closeModal();
    toast(r.corte_nuevo ? `${c.nombre}: activo · su corte pasa al ${pzCorta(r.corte_nuevo)}` : `${c.nombre}: activo`);
    if (typeof invalidarCache === 'function') invalidarCache('clientes', 'pagos', 'fases');
    if (routes.pagos && _currentView === 'pagos') routes.pagos();
  } catch (e) {
    if (btn) btn.disabled = false;
    toast('No se pudo reactivar: ' + String((e && e.message) || e).slice(0, 120));
  }
};

// La etiqueta de Pagos: «En pausa» pregunta qué pausa; «Activo» desde una
// pausa sin fecha reactiva corriendo su corte. Lo demás, como antes.
(function () {
  const base = window.pagCambiarEstado;
  window.pagCambiarEstado = async (id, estado, sel) => {
    const c = (await db.clientes.list()).find(x => String(x.id) === String(id));
    if (c && c.estado !== estado && estado === 'pausa') return pzAbrirPausa(c, sel);
    if (c && c.estado === 'pausa' && estado === 'activo' && c.pausa_info && c.pausa_info.desde) return pzAbrirReactivar(c, sel);
    return base(id, estado, sel);
  };
})();

(function () {
  const s = document.createElement('style');
  s.textContent = `
  .pp-ops{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .pp-op{display:flex;flex-direction:column;gap:2px;text-align:left;border:1.5px solid #E2E2E5 !important;background:#fff !important;border-radius:14px !important;padding:12px 14px !important;cursor:pointer;font:inherit;height:auto !important}
  .pp-op b{font-size:14.5px;color:#1F1F1F}
  .pp-op span{font-size:12.5px;color:#6E6E73}
  .pp-op.on{border-color:#1F1F1F !important;background:#F6F6F4 !important;box-shadow:inset 0 0 0 1px #1F1F1F}
  .pp-campos{display:flex;gap:10px;margin-top:12px;flex-wrap:wrap}
  .pp-campos label{flex:1 1 160px;display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;color:#6E6E73}
  .pp-dias{flex:1 1 140px;display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;color:#6E6E73}
  .pp-dias div{display:flex;align-items:center;justify-content:space-between;border:1px solid #E2E2E5;border-radius:10px;height:40px;padding:0 6px}
  .pp-dias button{width:30px;height:30px;border:0;border-radius:99px;background:#F1F1F2;font-size:18px;font-weight:700;cursor:pointer}
  .pp-dias b{font-size:17px;color:#1F1F1F}
  .pp-res{margin-top:12px;background:#F2F7FE;border:1px solid #CFE0F7;border-radius:12px;padding:12px 14px;font-size:14px;line-height:1.5;color:#24456F}
  .pp-res b{color:#1F1F1F}
  @media (max-width:520px){ .pp-ops{grid-template-columns:1fr} }
  `;
  document.head.appendChild(s);
})();


// ── En la tabla de Pagos: si una pausa movió su corte, el viejo y el nuevo ──
// Debajo del día de pago: «27 dic → 12 ene». Lee las pausas aprobadas.
async function pzLeerPausas() {
  try {
    const { data, error } = await sb.from('ausencias').select('id,cliente_id,desde,hasta,motivo,pausa,pausa_cambios,anulada_en').is('anulada_en', null);
    return error ? [] : (data || []).filter(a => a.pausa === 'aprobada' || a.pausa === 'pendiente');
  } catch (e) { return []; }
}

// Mientras está fuera (vacaciones, viaje…), su etiqueta dice «En pausa · vuelve …»
// sin cambiar su estado guardado: el día que vuelve, sola, otra vez «Activo».
function pzPausaHoyEn(filas, hoy = fmt.hoy()) {
  const out = {};
  filas.forEach(a => {
    const d = String(a.desde).slice(0, 10), h = String(a.hasta).slice(0, 10);
    if (d <= hoy && h >= hoy && (!out[a.cliente_id] || a.pausa === 'aprobada')) out[a.cliente_id] = a;
  });
  return out;
}
function pzEtiquetaPausa(a) {
  const vuelve = typeof ausCorta === 'function' ? ausCorta(AUS_SUMAR(String(a.hasta).slice(0, 10), 1)) : '';
  const motivo = a.pausa_cambios && a.pausa_cambios.sin_fecha ? 'Pausa' : typeof ausMotivo === 'function' ? ausMotivo(a.motivo) : 'Fuera';
  return a.pausa === 'aprobada'
    ? { texto: `En pausa · vuelve ${vuelve}`, title: `${motivo} del ${typeof ausRango === 'function' ? ausRango(a) : ''}. Vuelve el ${vuelve}: ese día pasa sola a «Activo».` }
    : { texto: 'Pausa por aprobar', title: `${motivo} del ${typeof ausRango === 'function' ? ausRango(a) : ''}. Pidió pausa: apruébala en la Bandeja.` };
}
function pzMarcarEstados(filas) {
  const hoyPausa = pzPausaHoyEn(filas);
  document.querySelectorAll('select[data-pagos-estado]').forEach(sel => {
    const a = hoyPausa[sel.dataset.pagosEstado];
    const op = sel.querySelector('option[value="activo"]');
    sel.parentElement.querySelector('.pz-pausa-ir')?.remove();
    if (!a || sel.value !== 'activo' || !op) return;
    const e = pzEtiquetaPausa(a);
    op.textContent = e.texto;
    sel.classList.remove('status-active'); sel.classList.add('status-hold');
    sel.dataset.pausaHoy = a.pausa; sel.title = e.title;
    if (a.pausa === 'pendiente') sel.insertAdjacentHTML('afterend', `<a class="pz-pausa-ir" data-pausa-ir onclick="navigate('bandeja')">Aprobar en Bandeja</a>`);
  });
  document.querySelectorAll('[data-estado-cliente]').forEach(pill => {
    const a = hoyPausa[pill.dataset.estadoCliente];
    if (!a || !pill.classList.contains('status-active')) return;
    const e = pzEtiquetaPausa(a);
    pill.classList.remove('status-active'); pill.classList.add('status-hold');
    pill.dataset.pausaHoy = a.pausa; pill.title = e.title;
    pill.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-orange-500"></span>${escapeHtml(e.texto)}`;
  });
}

// Devuelve lo que leyó: Pagos lo guarda para no volver a leer al tocar un cliente.
async function pzCortesPagos(dadas) {
  const celdas = document.querySelectorAll('[data-pagos-dia]');
  if (!celdas.length && !document.querySelector('[data-estado-cliente]') && !document.querySelector('[data-pagos-estado]')) return null;
  const todas = dadas || await pzLeerPausas();
  pzMarcarEstados(todas);
  const filas = todas.filter(a => a.pausa === 'aprobada');
  const ult = {};
  filas.forEach(a => {
    const p = a.pausa_cambios && a.pausa_cambios.pago;
    if (!p || !p.corte_antes || !p.corte_nuevo) return;
    if (!ult[a.cliente_id] || String(p.corte_nuevo) > String(ult[a.cliente_id].p.corte_nuevo)) ult[a.cliente_id] = { a, p };
  });
  // Los que cambiaste a mano desde su fecha (pagos-corte.js): manda el último.
  const cls = celdas.length ? await db.clientes.list() : [];
  cls.forEach(c => (Array.isArray(c.cortes_cambios) ? c.cortes_cambios : []).forEach(p => {
    const u = ult[c.id];
    if (!u || String(p.en) >= String(u.p.en || (u.a.pausa_cambios && u.a.pausa_cambios.aprobada_en) || '')) ult[c.id] = { a: null, p };
  }));
  const f = (x) => (typeof ausCorta === 'function' ? ausCorta(x) : x);
  celdas.forEach(td => {
    const u = ult[td.dataset.pagosDia];
    td.querySelector('.pz-corte')?.remove();
    if (!u) return;
    const por = !u.a ? 'un cambio tuyo' : u.a.pausa_cambios.sin_fecha ? 'pausa sin fecha' : `${typeof ausMotivo === 'function' ? ausMotivo(u.a.motivo).toLowerCase() : 'pausa'} (${typeof ausRango === 'function' ? ausRango(u.a) : ''})`;
    td.insertAdjacentHTML('beforeend', `<div class="pz-corte" data-pagos-corte-cambio title="Su corte se movió por ${escapeHtml(por)}: era el ${f(u.p.corte_antes)} (día ${u.p.dia_antes}) y pasó al ${f(u.p.corte_nuevo)} (día ${u.p.dia_nuevo})"><span>antes <s>${f(u.p.corte_antes)}</s></span><span>nuevo <b>${f(u.p.corte_nuevo)}</b></span></div>`);
  });
  return todas;
}
(() => {
  if (typeof routes === 'undefined') return; // en Pagos lo llama pagos-hoja.js al pintar
  if (typeof routes.clientes === 'function') {
    const orig2 = routes.clientes;
    routes.clientes = async (...args) => { const r = await orig2(...args); pzCortesPagos().catch(() => {}); return r; };
  }
})();
