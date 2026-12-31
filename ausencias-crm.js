// =====================================================
// AUSENCIAS Y BIENESTAR (lo que el cliente marca en su app, y lo que marcas tú)
// =====================================================
// Tablas: migraciones/ausencias-bienestar.sql.
//
// Ausencias (viaje, enfermedad, lesión, trabajo…): el cliente la marca en su
// app («Voy a estar fuera») o tú aquí («Marcar ausencia», en Seguimiento).
// Esos días no cuentan en su adherencia, puntajes ni alertas. Lo que marca
// el cliente te llega a la Bandeja (y a «Hoy» en el CRM en prueba) para que
// le escribas tú: la app no le contesta nada automático. Quitar una ausencia
// no la borra (queda `anulada_en`).
//
// Bienestar: cada 15 días, sueño, energía y estrés de 1 a 5 (5 es lo mejor
// en los tres). En Seguimiento, con su gráfica; si uno baja dos veces
// seguidas, te avisa.
//
// Solo lee y escribe estas dos tablas. Sin ellas (SQL sin correr), no sale
// nada y el resto del CRM sigue igual.
// =====================================================

const _aus = { lista: [], bien: [], leido: 0, cargando: null, sinTabla: false };
const AUS_MOTIVOS = [['vacaciones', 'Vacaciones'], ['viaje', 'Viaje'], ['enfermedad', 'Enfermedad'], ['lesion', 'Lesión'], ['trabajo', 'Trabajo'], ['otro', 'Otro']];
const ausMotivo = (k) => ((AUS_MOTIVOS.find(m => m[0] === k) || [null, 'Fuera'])[1]).replace(/^Otro$/, 'Fuera');
const AUS_MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const ausCorta = (f) => `${Number(String(f).slice(8, 10))} ${AUS_MESES[Number(String(f).slice(5, 7)) - 1]}`;
const ausRango = (a) => (a.desde === a.hasta ? ausCorta(a.desde) : `${ausCorta(a.desde)} al ${ausCorta(a.hasta)}`);
const AUS_SUMAR = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const AUS_ICONO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3C7BD6" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 16l20-7-3-2-6 2-6-4-2 1 4 4-5 2-2-1-1 1z"/><path d="M3 21h18"/></svg>';
const BIEN_ICONO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#C98A1B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

async function ausCargar(forzar = false) {
  if (!forzar && _aus.leido && Date.now() - _aus.leido < 60000) return _aus;
  if (_aus.cargando) return _aus.cargando;
  _aus.cargando = (async () => {
    const hoy = fmt.hoy();
    try {
      const [a, b] = await Promise.all([
        sb.from('ausencias').select('*').is('anulada_en', null).gte('hasta', AUS_SUMAR(hoy, -120)).order('desde'),
        sb.from('bienestar').select('*').gte('fecha', AUS_SUMAR(hoy, -200)).order('fecha'),
      ]);
      _aus.sinTabla = !!(a.error || b.error);
      _aus.lista = a.error ? [] : (a.data || []);
      _aus.bien = b.error ? [] : (b.data || []);
    } catch (e) { _aus.lista = []; _aus.bien = []; _aus.sinTabla = true; }
    _aus.leido = Date.now();
    return _aus;
  })();
  try { return await _aus.cargando; } finally { _aus.cargando = null; }
}
const ausDeCliente = (id) => _aus.lista.filter(a => a.cliente_id === id && !a.anulada_en);
const ausHoy = (id, hoy = fmt.hoy()) => ausDeCliente(id).find(a => a.desde <= hoy && a.hasta >= hoy) || null;
// Los días que estuvo o estará fuera (para no contarlos en su adherencia).
function ausFueraDe(id) {
  const out = new Set();
  ausDeCliente(id).forEach(a => { for (let f = a.desde, i = 0; f <= a.hasta && i < 500; f = AUS_SUMAR(f, 1), i++) out.add(f); });
  return out;
}
// Las que marcó el cliente y aún no ves: te llegan como aviso.
const ausAvisos = () => _aus.lista.filter(a => a.origen === 'cliente' && !a.vista_en && !a.anulada_en);
const bienDeCliente = (id) => _aus.bien.filter(b => b.cliente_id === id).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
const BIEN_DIMS = [['sueno', 'Sueño', '#3C7BD6', 'Duerme peor'], ['energia', 'Energía', '#46965A', 'Con menos energía'], ['estres', 'Estrés', '#EE8434', 'Más estresado']];
// ¿Alguna bajó dos veces seguidas en sus últimos 3 check-ins?
function bienCaida(lista) {
  const ult = lista.slice(-3);
  if (ult.length < 3) return null;
  for (const [k, t, , frase] of BIEN_DIMS) {
    const v = ult.map(x => Number(x[k]));
    if (v.every(Number.isFinite) && v[0] > v[1] && v[1] > v[2]) return { k, t, frase, vals: v, fecha: ult[2].fecha };
  }
  return null;
}

window.ausVista = async (id) => {
  const a = _aus.lista.find(x => x.id === id);
  if (a) a.vista_en = new Date().toISOString();
  try { await sb.from('ausencias').update({ vista_en: new Date().toISOString() }).eq('id', id); } catch (e) { /* queda para la próxima */ }
};

// ── Marcar / editar / quitar una ausencia (desde el CRM) ─────────────────
window.ausMarcar = (clienteId, ausId = null) => {
  const c = (typeof _sa !== 'undefined' && _sa.cliente && _sa.cliente.id === clienteId) ? _sa.cliente
    : (typeof _cpr !== 'undefined' && _cpr.porId[clienteId]) || null;
  const nombre = c ? String(c.nombre || '').split(' ')[0] : 'tu cliente';
  const a = ausId ? _aus.lista.find(x => x.id === ausId) : null;
  const hoy = fmt.hoy();
  openModal(modalShell(`${a ? 'Editar' : 'Marcar'} ausencia de ${escapeHtml(nombre)}`, `
    <div data-aus-modal>
      <p class="text-sm text-slate-600" style="line-height:1.4">Esos días no cuentan en su adherencia, puntajes ni alertas, y le salen en el calendario de su app. Puede ser hacia adelante o algo que ya pasó.</p>
      <div class="flex flex-wrap gap-2 mt-3" data-aus-motivos>${AUS_MOTIVOS.map(([k, t]) => `<button type="button" class="chip ${(a ? a.motivo : 'viaje') === k ? 'active' : ''}" data-aus-motivo="${k}" onclick="document.querySelectorAll('[data-aus-motivo]').forEach(b => b.classList.toggle('active', b === this))">${t}</button>`).join('')}</div>
      <div class="grid grid-cols-2 gap-2 mt-3">
        <label class="text-xs font-semibold text-slate-500">Desde<input type="date" id="aus-desde" value="${a ? a.desde : hoy}" class="mt-1" style="width:100%"></label>
        <label class="text-xs font-semibold text-slate-500">Hasta<input type="date" id="aus-hasta" value="${a ? a.hasta : hoy}" class="mt-1" style="width:100%"></label>
      </div>
      <textarea id="aus-nota" rows="2" class="mt-3" style="width:100%" placeholder="Nota para ti (opcional): «gripe, me escribió por WhatsApp»">${a && a.nota ? escapeHtml(a.nota) : ''}</textarea>
      ${a && a.origen === 'cliente' ? '<p class="text-xs text-slate-500 mt-2">La marcó tu cliente en su app.</p>' : ''}
    </div>`,
    `${a ? `<button class="btn btn-ghost" data-aus-quitar onclick="ausQuitar('${a.id}')">Quitarla</button>` : ''}
     <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
     <button class="btn btn-primary" data-aus-guardar onclick="ausGuardar('${clienteId}', ${a ? `'${a.id}'` : 'null'})">Guardar ausencia</button>`));
};
window.ausGuardar = async (clienteId, id) => {
  const desde = document.getElementById('aus-desde')?.value || '', hasta = document.getElementById('aus-hasta')?.value || '';
  const motivo = (document.querySelector('[data-aus-motivo].active') || {}).dataset?.ausMotivo || 'otro';
  const nota = (document.getElementById('aus-nota')?.value || '').trim().slice(0, 400) || null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return toast('Revisa las fechas');
  if (hasta < desde) return toast('«Hasta» no puede ser antes de «Desde»');
  const ahora = new Date().toISOString();
  const r = id
    ? await sb.from('ausencias').update({ desde, hasta, motivo, nota, updated_at: ahora }).eq('id', id)
    : await sb.from('ausencias').insert({ cliente_id: clienteId, desde, hasta, motivo, nota, origen: 'coach', vista_en: ahora });
  if (r && r.error) return toast(/relation|does not exist|schema cache/i.test(r.error.message || '') ? 'Falta correr migraciones/ausencias-bienestar.sql en Supabase' : 'No se guardó. Inténtalo de nuevo.');
  closeModal();
  toast(`Guardada: ${ausMotivo(motivo)} · ${ausRango({ desde, hasta })}`);
  await ausDespues();
};
window.ausQuitar = async (id) => {
  if (!confirm('¿Quitar esta ausencia? Esos días vuelven a contar.')) return;
  const r = await sb.from('ausencias').update({ anulada_en: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', id);
  if (r && r.error) return toast('No se pudo quitar');
  closeModal();
  toast('Quitada: esos días vuelven a contar');
  await ausDespues();
};
async function ausDespues() {
  await ausCargar(true);
  if (typeof _cpr !== 'undefined') _cpr.datos = null;
  if (typeof _bdj !== 'undefined') _bdj.datos = null;
  if (typeof rerenderView === 'function') rerenderView();
}

// ── En Seguimiento: bienestar y ausencias de este cliente ────────────────
function bienLinea(t, col, vals) {
  const W = 170, H = 46, n = vals.length;
  const x = (i) => (n === 1 ? W / 2 : 8 + i * ((W - 16) / (n - 1))), y = (v) => H - 6 - ((v - 1) / 4) * (H - 14);
  return `<svg width="100%" viewBox="0 0 ${W} ${H}" style="display:block;margin-top:6px;max-width:260px" aria-label="${t}: ${vals.join(', ')}">
    ${n > 1 ? `<polyline fill="none" stroke="${col}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${vals.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>` : ''}
    ${vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.6" fill="${i === n - 1 ? col : '#fff'}" stroke="${col}" stroke-width="2"/>`).join('')}</svg>`;
}
function ausSegHTML(c) {
  const hoy = fmt.hoy();
  const lista = bienDeCliente(c.id).slice(-6);
  const caida = bienCaida(lista);
  const ult = lista[lista.length - 1];
  const hace = ult ? Math.round((new Date(hoy + 'T12:00:00') - new Date(String(ult.fecha) + 'T12:00:00')) / 86400000) : null;
  const tend = (k) => { const v = lista.map(x => Number(x[k])); if (v.length < 2) return ['Primer check-in', '#55565B'];
    if (caida && caida.k === k) return ['Bajó 2 veces seguidas', '#B2402B'];
    const d = v[v.length - 1] - v[v.length - 2]; return d > 0 ? ['Subió', '#2F7F45'] : d < 0 ? ['Bajó', '#9A5B12'] : ['Estable', '#55565B']; };
  const auses = ausDeCliente(c.id).filter(a => a.hasta >= AUS_SUMAR(hoy, -30)).sort((a, b) => a.desde.localeCompare(b.desde));
  return `<div class="cp-card" id="sa-bienestar" data-aus-seg style="background:#fff;border-radius:20px;padding:14px 16px;box-shadow:0 1px 2px rgba(40,40,30,.04),0 8px 22px rgba(60,60,40,.06);margin-bottom:10px">
    <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px">
      <b style="font-size:16px">Bienestar · cada 15 días</b>
      <span style="font-size:12.5px;color:#737373">${lista.length ? `Últimos ${lista.length} check-in${lista.length === 1 ? '' : 's'} · el último ${hace === 0 ? 'hoy' : hace === 1 ? 'ayer' : `hace ${hace} días`}` : 'Todavía no responde su primer check-in (le sale en su app desde su segunda semana)'}</span>
    </div>
    ${lista.length ? `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px" data-bien-graficas>${BIEN_DIMS.map(([k, t, col]) => { const v = lista.map(x => Number(x[k])); const [tt, tc] = tend(k);
      return `<div data-bien="${k}" style="flex:1 1 170px;background:#F7F6F2;border-radius:16px;padding:12px 14px"><div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:14.5px">${t}</b><b style="font-size:20px;color:${col}">${v[v.length - 1]}<span style="font-size:12px;color:#737373"> de 5</span></b></div>
        ${bienLinea(t, col, v)}<div style="font-size:12.5px;color:${tc};font-weight:700;margin-top:4px">${tt}${k === 'estres' ? ' (5 = tranquilo)' : ''}</div></div>`; }).join('')}</div>` : ''}
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;padding-top:10px;border-top:1px solid #F1EEE8" data-aus-lista>
      <b style="font-size:14px">Ausencias</b>
      ${auses.length ? auses.map(a => `<button type="button" class="chip" data-aus-chip="${a.id}" onclick="ausMarcar('${c.id}','${a.id}')" title="Editar">${ausMotivo(a.motivo)} · ${ausRango(a)}${a.origen === 'cliente' ? ' · desde su app' : ''}</button>`).join('') : '<span class="text-sm text-slate-500">Ninguna marcada</span>'}
      <button type="button" class="btn btn-secondary btn-sm" style="margin-left:auto" data-aus-marcar onclick="ausMarcar('${c.id}')">Marcar ausencia</button>
    </div>
  </div>`;
}
async function ausPintarSeguimiento(c) {
  const caja = document.getElementById('seg-semana');
  if (!caja || !c) return;
  await ausCargar();
  if (_aus.sinTabla) return;
  const viejo = caja.querySelector('[data-aus-seg]');
  const div = document.createElement('div');
  div.innerHTML = ausSegHTML(c);
  const nuevo = div.firstElementChild;
  if (viejo) { viejo.replaceWith(nuevo); return; }
  const ancla = caja.querySelector('[data-sa-barra]');
  if (ancla) ancla.before(nuevo); else caja.prepend(nuevo);
}
if (typeof window.saPintar === 'function') {
  const base = window.saPintar;
  window.saPintar = async (c, S, D) => { const r = await base(c, S, D); ausPintarSeguimiento(c); return r; };
}

// =====================================================
// PAUSA DEL PLAN (migraciones/pausa-plan.sql)
// =====================================================
// El cliente marca en su app 7 días o más fuera y pide pausar su plan
// (`pausa = 'pendiente'`). Te llega a la Bandeja con lo que cambiaría y
// nada se mueve hasta que decides:
//   · Aprobar: su ciclo se alarga las semanas de la pausa (y los ciclos que
//     vienen después se corren igual), y su fecha de corte se corre los días
//     de la pausa. Si al correrse cambia de mes, el cobro se mueve con ella
//     (el mes que queda vacío se marca en $0 «por la pausa», para que no
//     salga como vencido). Todo lo que se movió queda en `pausa_cambios`.
//   · No pausar: queda como ausencia (esos días no cuentan) y ya.
// Al cliente no se le dice nada del pago: en su app solo ve que su plan
// quedó en pausa y cuántos días de ciclo le quedan al volver.
const ausMesDe = (f) => String(f).slice(0, 7);
const ausMasMes = (ym, n) => { let [y, m] = ym.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, '0')}`; };
const ausMesesEntre = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
const ausCorte = (ym, dia) => { const [y, m] = ym.split('-').map(Number); const ult = new Date(y, m, 0).getDate(); return `${ym}-${String(Math.min(dia, ult)).padStart(2, '0')}`; };
const ausFin = (f) => (f && f.fecha_inicio && f.semanas ? AUS_SUMAR(f.fecha_inicio, faseDias(f) - 1) : null);
const ausDiasDe = (a) => Math.round((Date.parse(a.hasta + 'T12:00:00Z') - Date.parse(a.desde + 'T12:00:00Z')) / 864e5) + 1;
const AUS_MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ausMesNombre = (ym) => AUS_MES_LARGO[Number(ym.slice(5, 7)) - 1];
const ausPendientesPausa = () => _aus.lista.filter(a => a.pausa === 'pendiente' && !a.anulada_en);

// Mover su corte de una fecha a otra: qué pasa con su día de pago y sus cobros.
// Solo lee. Lo usan la pausa (aquí) y «Fecha de corte» en Pagos (pagos-corte.js).
async function ausPagoMover(clienteId, dia, corte, nuevo) {
  if (window.lecturasFrescas) window.lecturasFrescas('pagos');
  const L = ausMesDe(corte), k = ausMesesEntre(L, ausMesDe(nuevo));
  const pago = { dia_antes: dia, dia_nuevo: Number(nuevo.slice(8, 10)), corte_antes: corte, corte_nuevo: nuevo, mover: null, ceros: [], avisos: [] };
  if (k > 0) {
    const { data: filas } = await sb.from('pagos').select('id,mes,pagado,monto').eq('cliente_id', clienteId).gte('mes', L).lte('mes', ausMasMes(L, k));
    const de = (m) => (filas || []).find(p => p.mes === m) || null;
    const filaL = de(L);
    const meses = [];
    if (filaL && filaL.pagado) {
      // Ya pagó ese mes: lo pagado cubre hasta el corte nuevo; los meses que salta quedan en $0.
      for (let i = 1; i <= k; i++) meses.push(ausMasMes(L, i));
    } else {
      // El cobro de ese mes pasa al mes del corte nuevo; los de en medio quedan en $0.
      if (filaL) { if (de(ausMasMes(L, k))) pago.avisos.push(`${ausMesNombre(ausMasMes(L, k))} ya tiene un cobro: revisa los cobros a mano.`); else pago.mover = { id: filaL.id, de: L, a: ausMasMes(L, k) }; }
      for (let i = 0; i < k; i++) meses.push(ausMasMes(L, i));
    }
    meses.forEach(m => { const f = de(m); if (!f || (pago.mover && f.id === pago.mover.id)) pago.ceros.push(m); else if (!f.pagado && Number(f.monto) > 0) pago.avisos.push(`${ausMesNombre(m)} tiene un cobro sin pagar: revísalo a mano.`); });
  }
  return pago;
}
// Aplica lo que calculó ausPagoMover.
async function ausPagoAplicar(p, c, nota) {
  const err = (r) => { if (r && r.error) throw r.error; return r; };
  if (p.dia_nuevo !== p.dia_antes) err(await sb.from('clientes').update({ dia_pago: p.dia_nuevo }).eq('id', c.id));
  if (p.mover) err(await sb.from('pagos').update({ mes: p.mover.a }).eq('id', p.mover.id));
  for (const m of p.ceros) err(await sb.from('pagos').insert({ cliente_id: c.id, mes: m, pagado: true, monto: 0, moneda: c.moneda || 'COP', nota }));
}

// Lo que cambiaría si apruebas. Solo lee.
async function ausPausaImpacto(a) {
  // De aquí salen fechas que se van a escribir: se leen de la base.
  if (window.lecturasFrescas) window.lecturasFrescas('clientes', 'fases');
  const dias = a.pausa_dias || ausDiasDe(a);
  const semanas = Math.ceil(dias / 7);
  const [cr, fr] = await Promise.all([
    sb.from('clientes').select('id,nombre,estado,dia_pago,moneda').eq('id', a.cliente_id).single(),
    sb.from('fases').select('*').eq('cliente_id', a.cliente_id),
  ]);
  const c = cr.data || {};
  const fases = (fr.data || []).filter(f => f.fecha_inicio && f.semanas);
  // Ciclo: el que tiene el primer día de la pausa; los que empiezan después, se corren.
  const fase = fases.find(f => f.fecha_inicio <= a.desde && ausFin(f) >= a.desde) || null;
  let ciclo = null;
  if (fase) {
    const fin = ausFin(fase);
    const despues = fases.filter(f => f.id !== fase.id && f.fecha_inicio > fin);
    ciclo = { fase_id: fase.id, nombre: fase.nombre || 'Su ciclo', semanas_antes: fase.semanas, semanas_mas: semanas, dias_antes: fase.duracion_dias ? faseDias(fase) : null,
      fin_antes: fin, fin_nuevo: AUS_SUMAR(fin, semanas * 7), corridas: despues.map(f => ({ id: f.id, nombre: f.nombre, desde: f.fecha_inicio, a: AUS_SUMAR(f.fecha_inicio, semanas * 7) })) };
  }
  // Fecha de corte: el próximo corte desde el inicio de la pausa, corrido los días de la pausa.
  let pago = null;
  const dia = Number(c.dia_pago);
  if (String(c.estado || 'activo') === 'activo' && dia >= 1 && dia <= 31) {
    let corte = ausCorte(ausMesDe(a.desde), dia);
    if (corte < a.desde) corte = ausCorte(ausMasMes(ausMesDe(a.desde), 1), dia);
    const nuevo = AUS_SUMAR(corte, dias);
    pago = await ausPagoMover(a.cliente_id, dia, corte, nuevo);
  }
  return { a, c, dias, semanas, ciclo, pago };
}

function ausPausaTexto(im) {
  const f = (x) => (typeof fmt !== 'undefined' && fmt.fechaCorta ? fmt.fechaCorta(x) : x);
  const out = [];
  if (im.ciclo) out.push(`<div class="pz-i"><span>Su ciclo</span><b>${escapeHtml(im.ciclo.nombre)}: termina el <s>${f(im.ciclo.fin_antes)}</s> → ${f(im.ciclo.fin_nuevo)}</b><em>+${im.semanas} semana${im.semanas === 1 ? '' : 's'}${im.ciclo.corridas.length ? ` · se corre${im.ciclo.corridas.length === 1 ? '' : 'n'} también ${im.ciclo.corridas.map(x => escapeHtml(x.nombre || 'el siguiente')).join(', ')}` : ''}</em></div>`);
  else out.push('<div class="pz-i"><span>Su ciclo</span><b>No tiene un ciclo en esas fechas</b><em>No se mueve nada del entrenamiento.</em></div>');
  if (im.pago) {
    const p = im.pago;
    const extra = [p.dia_nuevo !== p.dia_antes ? `Su día de pago pasa del ${p.dia_antes} al ${p.dia_nuevo}` : null,
      p.mover ? `el cobro de ${ausMesNombre(p.mover.de)} pasa a ${ausMesNombre(p.mover.a)}` : null,
      p.ceros.length ? `${p.ceros.map(ausMesNombre).join(' y ')} sin cobro (por la pausa)` : null].filter(Boolean).join(' · ');
    out.push(`<div class="pz-i"><span>Su fecha de corte</span><b><s>${f(p.corte_antes)}</s> → ${f(p.corte_nuevo)}</b><em>${extra}</em>${p.avisos.map(t => `<em style="color:#B3392F">${escapeHtml(t)}</em>`).join('')}</div>`);
  } else out.push('<div class="pz-i"><span>Su fecha de corte</span><b>Sin día de pago en su ficha</b><em>No se mueve nada del pago.</em></div>');
  return out.join('');
}

// En la Bandeja: llena las tarjetas de pausa con lo que cambiaría.
window.ausPausaLlenar = async () => {
  for (const el of document.querySelectorAll('[data-pausa-impacto]:not([data-listo])')) {
    el.dataset.listo = '1';
    const a = _aus.lista.find(x => x.id === el.dataset.pausaImpacto);
    if (!a) continue;
    try {
      const im = await ausPausaImpacto(a);
      el.innerHTML = `<div class="pz-g">${ausPausaTexto(im)}</div>
        <div class="pz-b"><button type="button" class="btn btn-primary btn-sm hj-b n" data-pausa-aprobar onclick="ausPausaAprobar('${a.id}')">Aprobar pausa</button>
        <button type="button" class="btn btn-secondary btn-sm hj-b" data-pausa-no onclick="ausPausaNo('${a.id}')">No pausar</button></div>
        <div class="pz-p">Nada se mueve hasta que elijas. Al cliente no se le habla del pago.</div>`;
    } catch (e) { el.innerHTML = '<div class="pz-p">No pude calcular el cambio. Inténtalo de nuevo.</div>'; }
  }
};

window.ausPausaAprobar = async (id) => {
  const a = _aus.lista.find(x => x.id === id);
  if (!a) return;
  const btn = document.querySelector(`[data-pausa-impacto="${id}"] [data-pausa-aprobar]`); if (btn) btn.disabled = true;
  try {
    const im = await ausPausaImpacto(a);
    const err = (r) => { if (r && r.error) throw r.error; return r; };
    if (im.ciclo) {
      // Primero los que vienen después (del más lejano al más cercano), luego el suyo.
      for (const f of im.ciclo.corridas.slice().sort((x, y) => y.desde.localeCompare(x.desde))) err(await sb.from('fases').update({ fecha_inicio: f.a }).eq('id', f.id));
      err(await sb.from('fases').update(faseMasSemanas({ semanas: im.ciclo.semanas_antes, duracion_dias: im.ciclo.dias_antes }, im.ciclo.semanas_mas)).eq('id', im.ciclo.fase_id));
    }
    if (im.pago) await ausPagoAplicar(im.pago, { id: a.cliente_id, moneda: im.c.moneda }, `Pausa del plan (${ausRango(a)}): el cobro se corrió`);
    const ahora = new Date().toISOString();
    const cambios = { aprobada_en: ahora, dias: im.dias, ciclo: im.ciclo, pago: im.pago };
    err(await sb.from('ausencias').update({ pausa: 'aprobada', pausa_resuelta_en: ahora, pausa_cambios: cambios, vista_en: ahora }).eq('id', id));
    Object.assign(a, { pausa: 'aprobada', pausa_resuelta_en: ahora, pausa_cambios: cambios, vista_en: ahora });
    if (typeof invalidarCache === 'function') invalidarCache('clientes', 'pagos', 'fases');
    toast(`Pausa aprobada: ${im.c.nombre || 'el cliente'} ya lo ve en su app`);
    if (typeof _bdj !== 'undefined') _bdj.datos = null;
    if (typeof rerenderView === 'function') rerenderView();
  } catch (e) {
    if (btn) btn.disabled = false;
    toast('No se pudo aprobar: ' + String((e && e.message) || e).slice(0, 120));
  }
};

window.ausPausaNo = async (id) => {
  const a = _aus.lista.find(x => x.id === id);
  if (!a) return;
  const ahora = new Date().toISOString();
  const { error } = await sb.from('ausencias').update({ pausa: 'rechazada', pausa_resuelta_en: ahora, vista_en: ahora }).eq('id', id);
  if (error) { toast('No se pudo guardar'); return; }
  Object.assign(a, { pausa: 'rechazada', pausa_resuelta_en: ahora, vista_en: ahora });
  toast('Listo: queda como ausencia, sin pausa');
  if (typeof _bdj !== 'undefined') _bdj.datos = null;
  if (typeof rerenderView === 'function') rerenderView();
};

(function () {
  const s = document.createElement('style');
  s.textContent = `
  [data-pausa-impacto]{margin-top:8px}
  .pz-g{display:grid;grid-template-columns:1fr 1fr;gap:8px 20px}
  .pz-i{padding:2px 0;display:flex;flex-direction:column;gap:2px}
  .pz-i span{font-size:14.5px;font-weight:700;color:#55534E}
  .pz-i b{font-size:15px;color:#1F1F1F}.pz-i s{color:#8A8A90;font-weight:600}.pz-i em{font-style:normal;font-size:14px;color:#55534E}
  .pz-b{display:flex;gap:6px;margin-top:9px;flex-wrap:wrap}.pz-p{font-size:14px;color:#6E6A63;margin-top:8px}
  @media (max-width:640px){.pz-g{grid-template-columns:1fr}}`;
  document.head.appendChild(s);
})();
