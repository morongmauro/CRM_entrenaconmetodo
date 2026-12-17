// =====================================================
// HISTORIAL DEL AVISO DE PAGO (Pagos → «En su app» → «Lo vio… · historial»)
// =====================================================
// Para responderle con datos a un cliente que dice «no me salió el aviso»:
//   · desde cuándo le sale el aviso y qué día se bloquea (o se bloqueó);
//   · cada vez que lo vio en su app, con la hora, si fue el aviso o el
//     bloqueo y en qué pantalla (tabla aviso_pago_vistas, la llena la app);
//   · los recordatorios que le enviaste, el cobro registrado y el pago.
// Arriba, lo que importa: cuántas veces vio el aviso ANTES del bloqueo.
// Sin la tabla (migraciones/aviso-pago-vistas.sql sin correr) se ve todo lo
// demás y una nota.
// Carga DESPUÉS de app.js (usa _avisosApp, db, sb, fmt, openModal…).
// =====================================================

const AH_DONDE = { dash: 'en el Dash', entreno: 'en Entrenamiento', comida: 'en Comida', app: 'al abrir la app' };
const ahFecha = (iso) => { try { return new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace('.', '').replace(' de ', ' '); } catch (e) { return String(iso).slice(0, 10); } };
const ahHora = (iso) => { try { return new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
const ahDiaLocal = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

window.verHistorialAviso = async (clienteId) => {
  openModal('<div class="card">Cargando el historial…</div>', { wide: true });
  const clientes = await db.clientes.list();
  const c = (clientes || []).find(x => String(x.id) === String(clienteId));
  if (!c) { closeModal(); return; }
  const v = (typeof _avisosApp !== 'undefined' && _avisosApp && _avisosApp[c.nombre]) || {};
  const desde = new Date(Date.now() - 120 * 864e5).toISOString();
  const leer = async (q) => { try { const { data, error } = await q; return error ? null : (data || []); } catch (e) { return null; } };
  const [vistas, pagos, envios] = await Promise.all([
    leer(sb.from('aviso_pago_vistas').select('que,donde,visto_at').eq('cliente_id', c.id).gte('visto_at', desde).order('visto_at', { ascending: true })),
    leer(sb.from('pagos').select('mes,monto,moneda,pagado,fecha_pago,created_at').eq('cliente_id', c.id).order('mes', { ascending: false }).limit(4)),
    leer(sb.from('push_pago_log').select('creado_en,destinatarios').gte('creado_en', desde).order('creado_en', { ascending: true })),
  ]);
  const sinTabla = vistas === null;
  const hoy = fmt.hoy();
  const avisoDesde = v.aviso_desde || null;
  const bloqueoDesde = v.bloqueo_desde || null;
  const bloqueado = !!v.bloqueo;
  const ev = [];
  // Los cobros de los meses que debe (o el último), con el día en que se registraron.
  (pagos || []).filter(p => (v.meses || []).includes(p.mes) || !(v.meses || []).length).slice(0, 3).forEach(p => {
    if (p.created_at) ev.push({ t: p.created_at, tipo: 'cobro', txt: `Se registró el cobro de ${fmt.mesEsLargo(p.mes)}`, sub: fmt.moneyCop ? fmt.moneyCop(p.monto) : String(p.monto) });
    if (p.pagado) ev.push({ t: (p.fecha_pago ? p.fecha_pago + 'T12:00:00' : p.created_at), tipo: 'pago', txt: `Marcaste el pago de ${fmt.mesEsLargo(p.mes)}`, sub: 'La app deja de mostrar el aviso' });
  });
  if (avisoDesde) ev.push({ t: avisoDesde + 'T00:00:01', tipo: 'inicio', txt: 'Le empezó a salir el aviso', sub: `Corte el ${c.dia_pago || '—'}` });
  if (bloqueoDesde && bloqueoDesde <= hoy && bloqueado) ev.push({ t: bloqueoDesde + 'T00:00:02', tipo: 'bloqueo', txt: 'Se bloqueó su app', sub: `${v.dias_gracia || 8} días después de que le salió el aviso` });
  if (v.prorroga_hasta) ev.push({ t: hoy + 'T00:00:03', tipo: 'prorroga', txt: `Le diste más días: hasta el ${fechaCortaDia(v.prorroga_hasta)}`, sub: 'Sigue viendo el aviso, sin bloqueo' });
  (vistas || []).forEach(x => ev.push({ t: x.visto_at, tipo: x.que === 'bloqueo' ? 'vio-bloqueo' : 'vio', txt: x.que === 'bloqueo' ? 'Vio el bloqueo' : 'Vio el aviso', sub: AH_DONDE[x.donde] || '', hora: true }));
  (envios || []).filter(e => Array.isArray(e.destinatarios) && e.destinatarios.some(n => normalizeName ? normalizeName(n) === normalizeName(c.nombre) : n === c.nombre))
    .forEach(e => ev.push({ t: e.creado_en, tipo: 'envio', txt: 'Le enviaste un recordatorio', sub: 'Notificación al teléfono', hora: true }));
  ev.sort((a, b) => String(a.t).localeCompare(String(b.t)));

  // Lo que importa, arriba.
  const enAviso = (vistas || []).filter(x => x.que !== 'bloqueo' && (!avisoDesde || ahDiaLocal(x.visto_at) >= avisoDesde) && (!bloqueoDesde || ahDiaLocal(x.visto_at) < bloqueoDesde)).length;
  const vioBloqueo = (vistas || []).filter(x => x.que === 'bloqueo').length;
  const diasAviso = avisoDesde ? Math.max(0, Math.round((Date.parse((bloqueado ? bloqueoDesde : hoy) + 'T00:00:00') - Date.parse(avisoDesde + 'T00:00:00')) / 864e5) + (bloqueado ? 0 : 1)) : null;
  const COL = { cobro: '#8A8F98', inicio: '#C9672B', vio: '#C9672B', envio: '#3C7BD6', bloqueo: '#B2402B', 'vio-bloqueo': '#B2402B', prorroga: '#3C7BD6', pago: '#46965A' };
  const meses = (v.meses || []).map(m => fmt.mesEsLargo(m)).join(', ');
  openModal(`
    <div data-historial-aviso>
      <div class="flex items-start justify-between gap-3">
        <div>
          <h3 class="font-bold text-slate-900" style="font-size:20px">Historial del aviso de pago · ${escapeHtml(c.nombre.split(' ')[0])}</h3>
          <p class="text-sm text-slate-500 mt-0.5">${v.due ? `Debe ${escapeHtml(meses)}${v.monto_total || v.monto ? ` · ${v.moneda && v.moneda !== 'COP' ? `${v.moneda} ${v.monto_total || v.monto}` : fmt.moneyCop(v.monto_total || v.monto)}` : ''}` : 'Al día'} · corte el ${c.dia_pago || '—'}</p>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="closeModal()">Cerrar</button>
      </div>
      <div class="ah-res">
        <div><b>${sinTabla ? '—' : enAviso}</b><span>${enAviso === 1 ? 'vez vio' : 'veces vio'} el aviso${bloqueado ? ' antes del bloqueo' : ''}</span></div>
        <div><b>${sinTabla ? '—' : vioBloqueo}</b><span>${vioBloqueo === 1 ? 'vez vio' : 'veces vio'} el bloqueo</span></div>
        <div><b>${diasAviso == null ? '—' : `${diasAviso} día${diasAviso === 1 ? '' : 's'}`}</b><span>${bloqueado ? 'de aviso antes de bloquear' : 'lleva con el aviso'}</span></div>
      </div>
      ${!sinTabla && v.due && !(vistas || []).length ? '<div class="ah-nota ah-nada">No lo ha visto: desde que se guarda el historial, el aviso no se le ha mostrado en pantalla.</div>' : ''}
      ${sinTabla ? '<div class="ah-nota">Para guardar cada vez que lo ve, corre <code>migraciones/aviso-pago-vistas.sql</code> en Supabase. Mientras tanto ves lo demás.</div>' : ''}
      <div class="ah-lista">
        ${ev.length ? ev.map(e => `<div class="ah-ev" data-ah="${e.tipo}">
          <div class="ah-f"><b>${ahFecha(e.t)}</b>${e.hora ? `<span>${ahHora(e.t)}</span>` : ''}</div>
          <i style="background:${COL[e.tipo] || '#8A8F98'}"></i>
          <div><div class="ah-t">${escapeHtml(e.txt)}</div>${e.sub ? `<div class="ah-s">${escapeHtml(e.sub)}</div>` : ''}</div>
        </div>`).join('') : '<p class="text-sm text-slate-500 py-3">Todavía no hay nada en los últimos 4 meses.</p>'}
      </div>
      <p class="text-xs text-slate-400 mt-3">Últimos 4 meses. «Vio» cuenta solo cuando el aviso se le mostró en pantalla (como mucho una vez cada 30 minutos).</p>
    </div>`, { wide: true });
};

(function () {
  if (document.getElementById('estilos-aviso-hist')) return;
  const s = document.createElement('style'); s.id = 'estilos-aviso-hist';
  s.textContent = `
  .aviso-hist-btn{margin-top:3px;border:0;background:none;padding:0;font:inherit;font-size:11.5px;font-weight:700;color:#1F1F1F;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}
  .aviso-hist-btn.sin-ver{color:#C9672B}
  .ah-res{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0}
  .ah-res div{background:#F7F6F2;border-radius:12px;padding:10px 12px}
  .ah-res b{display:block;font-size:22px;font-weight:900;color:#1F1F1F}
  .ah-res span{font-size:12px;color:#6E6E73}
  .ah-nota{background:#F3F1EB;border-radius:12px;padding:10px 12px;font-size:13px;color:#3A3A3E;margin-bottom:10px}
  .ah-nota.ah-nada{background:#FDEBDD;color:#7A3E14}
  .ah-lista{max-height:52vh;overflow-y:auto}
  .ah-ev{display:grid;grid-template-columns:92px 14px 1fr;gap:10px;align-items:start;padding:9px 0;border-top:1px solid #F1EEE8}
  .ah-ev i{width:11px;height:11px;border-radius:50%;margin-top:4px}
  .ah-f{line-height:1.3}.ah-f b{display:block;font-size:13px;color:#1F1F1F}.ah-f span{font-size:12px;color:#8A8F98}
  .ah-t{font-size:14px;color:#1F1F1F}.ah-s{font-size:12px;color:#8A8F98;margin-top:1px}`;
  document.head.appendChild(s);
})();
