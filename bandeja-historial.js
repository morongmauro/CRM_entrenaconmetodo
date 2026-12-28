// =====================================================
// BANDEJA · HISTORIAL (todo lo que llegó y lo que respondiste)
// =====================================================
// En la Bandeja, la pestaña «Historial»: lo que tus clientes te escribieron
// en su app y lo que les respondiste, del más nuevo al más viejo, con
// buscador por cliente y rango de días. No pide nada nuevo a la base: junta
// lo que ya se guarda.
//   Lo que llegó:
//     · notas_entreno        → te escribió sobre un ejercicio o una rutina
//     · sesiones.notas_cliente → lo que dejó al terminar o al saltar una rutina
//     · ausencias            → avisó que se iba / pidió pausar su plan (con lo
//                              que decidiste: días, cuándo vuelve, cómo quedaron
//                              su ciclo y su fecha de corte)
//   Lo que respondiste:
//     · respuestas_coach     → «A su app» desde la Bandeja (por su nota)
//     · comentarios_coach    → «Responder» en la conversación del ejercicio
//     · seguimiento_mensajes (origen «nota») → «Por WhatsApp» desde la Bandeja
// Carga DESPUÉS de bandeja.js y ausencias-crm.js.
// =====================================================

const _bdh = { dias: 90, buscar: '', datos: null, leidoDias: 0, cargadoEn: 0 };
const BDH_RANGOS = [[30, '30 días'], [90, '3 meses'], [180, '6 meses'], [365, '1 año']];

function bdhSumarDias(f, n) { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
const bdhFecha = (iso) => { const s = String(iso || ''); if (!s) return ''; const d = new Date(s.length <= 10 ? s + 'T12:00:00' : s); return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) + (s.length > 10 ? ' · ' + d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) : ''); };
const bdhDia = (f) => (typeof fmt !== 'undefined' && fmt.fechaCorta ? fmt.fechaCorta(String(f).slice(0, 10)) : String(f).slice(0, 10));

async function bdhCargar(forzar = false) {
  if (!forzar && _bdh.datos && _bdh.leidoDias === _bdh.dias && Date.now() - _bdh.cargadoEn < 60000) return _bdh.datos;
  const hoy = fmt.hoy();
  const desde = bdhSumarDias(hoy, -_bdh.dias);
  const desdeTs = new Date(desde + 'T00:00:00').toISOString();
  const leer = async (q) => { try { const { data, error } = await q; return error ? null : (data || []); } catch (e) { return null; } };
  const [clientes, notas, sesiones, ausencias, resp, coms, segs] = await Promise.all([
    db.clientes.list(),
    leer(sb.from('notas_entreno').select('*, ejercicios(nombre, alias)').gte('created_at', desdeTs).order('created_at', { ascending: false }).limit(2000)),
    leer(sb.from('sesiones').select('id, cliente_id, fecha, estado, notas_cliente, rutina_id, rutinas(nombre), created_at').gte('fecha', desde).not('notas_cliente', 'is', null).limit(2000)),
    leer(sb.from('ausencias').select('*').gte('created_at', desdeTs).limit(1000)),
    leer(sb.from('respuestas_coach').select('*').gte('created_at', desdeTs).limit(3000)),
    leer(sb.from('comentarios_coach').select('*').gte('creado_en', desdeTs).limit(3000)),
    leer(sb.from('seguimiento_mensajes').select('*').eq('origen', 'nota').gte('fecha', desde).limit(3000)),
  ]);
  _bdh.datos = bdhArmar({ clientes: clientes || [], notas: notas || [], sesiones: sesiones || [], ausencias: ausencias || [], resp: resp || [], coms: coms || [], segs: segs || [], ejs: await bdhNombres(coms || []) });
  _bdh.leidoDias = _bdh.dias; _bdh.cargadoEn = Date.now();
  return _bdh.datos;
}

// El nombre de los ejercicios sobre los que escribiste.
async function bdhNombres(coms) {
  if (!coms.length || typeof entDb === 'undefined' || !entDb.ejercicios) return {};
  const l = await entDb.ejercicios().catch(() => []);
  return Object.fromEntries((l || []).map(e => [e.id, typeof entNombres === 'function' ? entNombres(e).grande : e.nombre]));
}

// Puro: arma la lista (lo que llegó, cada uno con sus respuestas).
function bdhArmar({ clientes, notas, sesiones, ausencias, resp, coms, segs, ejs = {} }) {
  const nombre = Object.fromEntries(clientes.map(c => [String(c.id), c.nombre]));
  const ts = (x) => Date.parse(x) || 0;
  const items = [];
  const nomEj = (e) => (e ? (typeof entNombres === 'function' ? entNombres(e).grande : (e.alias || e.nombre)) : null);
  notas.forEach(n => items.push({
    clave: `nota:${n.id}`, cliente_id: String(n.cliente_id), cuando: n.created_at || n.fecha, tipo: 'mensaje',
    titulo: nomEj(n.ejercicios) ? `Sobre ${nomEj(n.ejercicios)}` : 'Te escribió', texto: n.texto, ejercicio_id: n.ejercicio_id || null,
    leida: !!n.leida_en, leida_en: n.leida_en || null, respuestas: [],
  }));
  sesiones.forEach(s => {
    if (!String(s.notas_cliente || '').trim()) return;
    const rut = (s.rutinas && s.rutinas.nombre) || 'su rutina';
    items.push({
      clave: s.estado === 'saltada' ? `salto:${s.id}` : `cierre:${s.id}`, cliente_id: String(s.cliente_id), cuando: s.created_at || s.fecha,
      tipo: s.estado === 'saltada' ? 'salto' : 'cierre', titulo: s.estado === 'saltada' ? `No pudo entrenar ${rut}` : `Al terminar ${rut}`,
      texto: s.notas_cliente, respuestas: [],
    });
  });
  ausencias.filter(a => a.origen === 'cliente').forEach(a => {
    const dias = Number(a.pausa_dias) || (Math.round((Date.parse(a.hasta + 'T12:00:00Z') - Date.parse(a.desde + 'T12:00:00Z')) / 864e5) + 1);
    const motivo = typeof ausMotivo === 'function' ? ausMotivo(a.motivo) : a.motivo;
    items.push({
      clave: `aus:${a.id}`, cliente_id: String(a.cliente_id), cuando: a.created_at, tipo: a.pausa ? 'pausa' : 'ausencia',
      titulo: a.pausa ? `Pidió pausar su plan · ${motivo}` : `Avisó que va a estar fuera · ${motivo}`,
      texto: a.nota || '', aus: { ...a, dias, vuelve: bdhSumarDias(a.hasta, 1) }, respuestas: [],
    });
  });
  // Respuestas: por su nota (A su app), por el ejercicio (conversación) y por
  // WhatsApp (la más cercana después de su mensaje, del mismo cliente).
  const porClave = {};
  items.forEach(it => { porClave[it.clave] = it; });
  resp.forEach(r => {
    const base = String(r.nota_clave || '').split(':').slice(0, 2).join(':');
    const it = porClave[r.nota_clave] || porClave[base];
    if (it) it.respuestas.push({ cuando: r.created_at, texto: r.texto, canal: 'A su app' });
    // Lo que le escribiste sin que te hubiera escrito (mensaje o nota de la semana).
    else if (!r.nota && !r.retirado_en) items.push({ clave: `mio:${r.id}`, cliente_id: String(r.cliente_id), cuando: r.created_at, tipo: 'mio', mio: true, titulo: /^Nota de la semana/.test(r.contexto || '') ? 'Su nota de la semana' : 'Le escribiste', texto: '', respuestas: [{ cuando: r.created_at, texto: r.texto, canal: r.visto_en ? 'En su inicio, leído' : 'En su inicio, sin leer' }] });
  });
  const usados = new Set();
  items.filter(it => it.ejercicio_id).sort((a, b) => ts(a.cuando) - ts(b.cuando)).forEach(it => {
    const c = coms.filter(x => String(x.cliente_id) === it.cliente_id && String(x.ejercicio_id) === String(it.ejercicio_id) && ts(x.creado_en) >= ts(it.cuando) && !usados.has(x.id))
      .sort((a, b) => ts(a.creado_en) - ts(b.creado_en))[0];
    if (c) { usados.add(c.id); it.respuestas.push({ cuando: c.creado_en, texto: c.texto, canal: c.tipo === 'siempre' ? 'Fijo en su ejercicio' : 'En su ejercicio' }); }
  });
  coms.filter(c => !usados.has(c.id) && !c.quitado_en).forEach(c => items.push({ clave: `mio-ej:${c.id}`, cliente_id: String(c.cliente_id), cuando: c.creado_en, tipo: 'mio', mio: true, titulo: ejs[c.ejercicio_id] ? `Le escribiste sobre ${ejs[c.ejercicio_id]}` : 'Le escribiste sobre un ejercicio', texto: '', respuestas: [{ cuando: c.creado_en, texto: c.texto, canal: c.tipo === 'siempre' ? 'Fijo en su ejercicio' : 'En su ejercicio' }] }));
  const usadosW = new Set();
  items.filter(it => !it.mio).sort((a, b) => ts(a.cuando) - ts(b.cuando)).forEach(it => {
    const w = segs.filter(s => String(s.cliente_id) === it.cliente_id && /WhatsApp/i.test(s.titulo || '') && !usadosW.has(s.id)
      && ts(s.created_at || s.fecha) >= ts(it.cuando) - 6e4 && ts(s.created_at || s.fecha) - ts(it.cuando) < 14 * 864e5)
      .sort((a, b) => ts(a.created_at || a.fecha) - ts(b.created_at || b.fecha))[0];
    if (w && !it.respuestas.length) { usadosW.add(w.id); it.respuestas.push({ cuando: w.created_at || w.fecha, texto: w.texto, canal: 'Por WhatsApp' }); }
  });
  items.forEach(it => { it.cliente = nombre[it.cliente_id] || 'Cliente'; it.respuestas.sort((a, b) => ts(a.cuando) - ts(b.cuando)); });
  return items.sort((a, b) => ts(b.cuando) - ts(a.cuando));
}

function bdhPausaHTML(a) {
  const est = a.pausa === 'aprobada' ? ['Aprobada', '#E4F1E7', '#2F7F45'] : a.pausa === 'rechazada' ? ['Sin pausa (quedó como ausencia)', '#F0F0F2', '#55565B'] : a.pausa === 'pendiente' ? ['Por aprobar', '#FDEFD9', '#9A5B12'] : null;
  const ch = a.pausa_cambios || {};
  const f = (x) => (x ? bdhDia(x) : '—');
  const filas = [
    ['Días', `${a.dias} día${a.dias === 1 ? '' : 's'}`],
    ['Fuera', `${f(a.desde)} al ${f(a.hasta)}`],
    ['Retoma', f(a.vuelve)],
  ];
  if (ch.pago) filas.push(['Fecha de corte', `${f(ch.pago.corte_antes)} → ${f(ch.pago.corte_nuevo)}${ch.pago.dia_nuevo !== ch.pago.dia_antes ? ` (día de pago ${ch.pago.dia_antes} → ${ch.pago.dia_nuevo})` : ''}`]);
  if (ch.ciclo) filas.push(['Su ciclo', `${escapeHtml(ch.ciclo.nombre || 'Su ciclo')}: termina ${f(ch.ciclo.fin_antes)} → ${f(ch.ciclo.fin_nuevo)}`]);
  if (a.anulada_en) filas.push(['Anulada', bdhDia(a.anulada_en)]);
  return `<div class="bdh-pausa">
    ${est ? `<span class="bdh-est" style="background:${est[1]};color:${est[2]}">${est[0]}</span>` : ''}
    <dl>${filas.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
  </div>`;
}

function bdhHTML(items) {
  const q = _bdh.buscar.trim().toLowerCase();
  const lista = q ? items.filter(it => it.cliente.toLowerCase().includes(q)) : items;
  const suyos = lista.filter(it => !it.mio), nResp = suyos.filter(it => it.respuestas.length).length, mios = lista.length - suyos.length;
  return `
    <div class="bdh-barra">
      <span class="hj-in"><input type="search" placeholder="Buscar cliente" value="${escapeHtml(_bdh.buscar)}" oninput="bdhBuscar(this.value)" data-bdh-buscar></span>
      <div class="bdh-rangos">${BDH_RANGOS.map(([d, t]) => `<button type="button" class="hj-b c ${_bdh.dias === d ? 'n' : ''}" aria-pressed="${_bdh.dias === d}" onclick="bdhDias(${d})">${t}</button>`).join('')}</div>
      <span class="bdh-cuenta">${suyos.length} mensaje${suyos.length === 1 ? '' : 's'} · ${nResp} con respuesta${mios ? ` · ${mios} que tú escribiste` : ''}</span>
    </div>
    <div data-bdh-lista>
      ${lista.length ? lista.map(it => `
        <div class="bdh-it" data-bdh-item="${escapeHtml(it.clave)}">
          <div class="bdh-cab">
            <a class="bdh-cli" onclick="verCliente('${it.cliente_id}')">${escapeHtml(it.cliente)}</a>
            <span class="bdh-tit">${escapeHtml(it.titulo)}</span>
            <span class="bdh-cuando">${bdhFecha(it.cuando)}</span>
          </div>
          ${it.texto ? `<div class="bdh-msj">«${escapeHtml(it.texto)}»</div>` : ''}
          ${it.aus ? bdhPausaHTML(it.aus) : ''}
          ${it.respuestas.length ? it.respuestas.map(r => `
            <div class="bdh-resp"><div class="bdh-resp-cab"><b>Tú</b> · ${escapeHtml(r.canal)} · ${bdhFecha(r.cuando)}</div><div>${escapeHtml(r.texto)}</div></div>`).join('')
            : it.aus ? '' : `<div class="bdh-sin">${it.leida ? 'Marcado «Listo» sin respuesta escrita' : 'Sin respuesta'}</div>`}
        </div>`).join('') : '<div class="text-sm text-slate-500" style="padding:18px">Nada en este rango.</div>'}
    </div>`;
}

window.bdhPintar = async (caja) => {
  caja.innerHTML = '<div class="text-sm text-slate-500" style="padding:12px 2px">Juntando el historial…</div>';
  try { const items = await bdhCargar(); if (caja.isConnected) caja.innerHTML = bdhHTML(items); }
  catch (e) { caja.innerHTML = `<div class="text-sm text-slate-500">No pude leer el historial (${escapeHtml(e.message || 'error')}).</div>`; }
};
window.bdhBuscar = (v) => {
  _bdh.buscar = v;
  const caja = document.querySelector('[data-bdh]'); if (!caja || !_bdh.datos) return;
  const pos = v.length;
  caja.innerHTML = bdhHTML(_bdh.datos);
  const inp = caja.querySelector('[data-bdh-buscar]'); if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
};
window.bdhDias = (d) => { _bdh.dias = d; const caja = document.querySelector('[data-bdh]'); if (caja) bdhPintar(caja); };

(function () {
  const s = document.createElement('style');
  s.textContent = `
  .bdh-barra{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}
  .bdh-rangos{display:flex;gap:6px;flex-wrap:wrap}
  .bdh-cuenta{margin-left:auto;font-size:14.5px;color:#6E6E73}
  .bdh-it{padding:14px 0;border-bottom:1px solid #ECECEE}
  .bdh-it:last-child{border-bottom:0}
  .bdh-cab{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
  .bdh-cli{font-weight:700;color:#1F1F1F;cursor:pointer}
  .bdh-cli:hover{text-decoration:underline}
  .bdh-tit{font-size:15px;color:#2E2E31}
  .bdh-cuando{margin-left:auto;font-size:14px;color:#6E6A63;white-space:nowrap}
  .bdh-msj{margin-top:6px;font-size:15px;color:#2E2E31;background:#F6F6F4;border-radius:12px 12px 12px 4px;padding:8px 12px;max-width:680px}
  .bdh-resp{margin:8px 0 0 auto;max-width:680px;font-size:15px;color:#1F1F1F;background:#F3F1EB;border-radius:12px 12px 4px 12px;padding:8px 12px}
  .bdh-resp-cab{font-size:14px;color:#55534E;margin-bottom:2px}
  .bdh-sin{margin-top:6px;font-size:14px;color:#6E6A63}
  .bdh-pausa{margin-top:8px;display:flex;flex-direction:column;gap:6px;max-width:680px}
  .bdh-est{align-self:flex-start;font-size:14px;font-weight:700;padding:3px 9px;border-radius:999px}
  .bdh-pausa dl{margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px 14px;padding:2px 0}
  .bdh-pausa dt{font-size:14px;color:#6E6E73;font-weight:600}
  .bdh-pausa dd{margin:0;font-size:14px;color:#1F1F1F;font-weight:600}
  @media (max-width:640px){ .bdh-cuando{margin-left:0;width:100%} .bdh-cuenta{margin-left:0} }
  `;
  document.head.appendChild(s);
})();
