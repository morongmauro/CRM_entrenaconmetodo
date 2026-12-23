// =====================================================
// EL AGENTE · un botón, en todo el CRM
// =====================================================
// Al lado de «+ Anotar». Abre un panel a la derecha sin sacarte de donde
// estás. Es UN solo agente: responde con tus datos (lo del Asistente) y hace
// cambios (rutinas, calendario, eventos, ciclos y la meta nutricional), que
// siempre quedan PROPUESTOS con «Aplicar» o «Descartar».
//
// Alcance, para no gastar de más:
//   · «Aquí»: el cliente y la pantalla donde estás. Si no nombras a nadie,
//     habla de ese cliente y no lee a los demás.
//   · «Todo el CRM»: preguntas de todos, o cambios para varios clientes
//     (con el nombre de cada uno).
// El alcance se fija al empezar la conversación (cambiarlo empieza una
// nueva): así el comienzo queda en caché y cada pregunta cuesta menos.
//
// Reusa el motor de asistente.js (asisMotor), las herramientas del Asistente
// (ASIS_HERRAMIENTAS) y las del agente de rutinas (RUT_HERRAMIENTAS, con sus
// propuestas y tarjetas), más proponer_meta_nutricional. Perfil del
// servidor: 'agente' (api/coach-ask.js).
// Carga DESPUÉS de asistente.js, asistente-rutinas.js y anotar.js.
// =====================================================

const _ag = { abierto: false, alcance: 'aqui', chat: null, rutAntes: null, ctx: null };
const AG_VISTAS = {
  toques: 'Toques', seguimiento: 'Seguimiento', journey: 'Journey', bandeja: 'la Bandeja', entrenamiento: 'Rutinas', pagos: 'Pagos',
  equipo: 'Equipo', clientes: 'Clientes', nutricion: 'Alimentación (tablero)', 'tablero-entreno': 'Entrenamiento (tablero)',
  composicion: 'Composición', aprendizaje: 'Aprendizaje', ajustes: 'Ajustes',
};

// Dónde está el coach y qué cliente tiene abierto.
async function agContexto() {
  const v = typeof _currentView !== 'undefined' ? _currentView : '';
  let id = null;
  if (v === 'seguimiento') id = _selectedClienteId;
  else if (v === 'journey' && typeof _jn !== 'undefined') id = _jn.tab === 'uno' ? _jn.id : null;
  else if (v === 'entrenamiento' && typeof _ent !== 'undefined') id = _ent.clienteId;
  else if (v === 'composicion' && typeof _comp !== 'undefined' && (_comp.porCliente || _comp.vistaEquipo === false) && _comp.cliente) id = _comp.clienteId;
  let c = null;
  if (id) { try { c = (await db.clientes.list()).find(x => String(x.id) === String(id)) || await db.clientes.get(id); } catch (e) { c = null; } }
  return { vista: v, vistaNombre: AG_VISTAS[v] || v || 'el CRM', cliente: c };
}
function agPantalla(ctx, alcance) {
  if (alcance === 'todo') return `Alcance TODO EL CRM. El coach está en ${ctx.vistaNombre}. Pon el nombre del cliente en cada herramienta que lo pida.`;
  return ctx.cliente
    ? `Alcance AQUÍ. El coach está en ${ctx.vistaNombre}, con el cliente ${ctx.cliente.nombre} abierto: cuando no nombre a nadie, es este cliente. No leas a otros clientes salvo que lo pida.`
    : `Alcance AQUÍ. El coach está en ${ctx.vistaNombre}, sin un cliente abierto: si la pregunta es de un cliente, pídele el nombre o usa el que diga.`;
}

// La meta nutricional: propuesta con «Aplicar» (se guarda, queda en el
// historial y se envía a su app).
async function agProponerMeta({ nombre, kcal, proteina_g, carbos_g, grasas_g, motivo } = {}) {
  let c = null;
  if (nombre) c = await asisBuscarCliente(nombre);
  else if (_ag.ctx && _ag.ctx.cliente && _ag.alcance === 'aqui') c = _ag.ctx.cliente;
  if (!c) return { error: nombre ? `No encontré a "${nombre}".` : 'No hay un cliente abierto: dime el nombre.' };
  const k = Math.round(Number(kcal) / 50) * 50, P = Math.round(Number(proteina_g)), C = Math.round(Number(carbos_g)), G = Math.round(Number(grasas_g));
  if (!(k > 600 && P > 0 && C >= 0 && G > 0)) return { error: 'Números de meta inválidos.' };
  const antes = c.meta_calorias ? `${c.meta_calorias} kcal · P${c.meta_proteina_g} C${c.meta_carbos_g} G${c.meta_grasas_g}` : 'sin meta';
  const nom = c.nombre, id = c.id, por = String(motivo || '').slice(0, 300);
  return rutProponer(`${nom} · Meta nutricional`, `${antes} → ${k} kcal · P${P} C${C} G${G}${por ? `\n${por}` : ''}`, async () => {
    const { error } = await sb.from('clientes').update({ meta_calorias: k, meta_proteina_g: P, meta_carbos_g: C, meta_grasas_g: G,
      meta_metodo: 'Agente', meta_argumento: por, meta_calculada_en: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    if (typeof invalidarCache === 'function') invalidarCache('clientes');
    if (typeof registrarMetaHistorial === 'function') await registrarMetaHistorial(id, { kcal: k, proteina_g: P, carbos_g: C, grasas_g: G, metodo: 'Agente', argumento: por, origen: 'calculo', nota: 'Cambio pedido al agente', fecha: fmt.hoy() }).catch(() => {});
    if (typeof enviarMetaMealtracker === 'function') await enviarMetaMealtracker(id, { kcal: k, p: P, c: C, g: G }).catch(() => {});
  });
}

function agHerramientas() {
  return { ...(typeof ASIS_HERRAMIENTAS !== 'undefined' ? ASIS_HERRAMIENTAS : {}), ...(typeof RUT_HERRAMIENTAS !== 'undefined' ? RUT_HERRAMIENTAS : {}), proponer_meta_nutricional: agProponerMeta };
}
const agEtiquetas = () => ({ ...(typeof ASIS_ETIQUETAS !== 'undefined' ? ASIS_ETIQUETAS : {}), ...(typeof RUT_ETIQUETAS !== 'undefined' ? RUT_ETIQUETAS : {}), proponer_meta_nutricional: 'Preparando la meta nutricional' });

// Las herramientas de rutinas leen «el cliente abierto» de Rutinas (_ent) y
// dejan sus tarjetas en la conversación de _rut: aquí se les presta la del agente.
function agPrestar() {
  if (typeof _rut === 'undefined') return;
  if (_ag.rutAntes === null) _ag.rutAntes = { chat: _rut.chat, global: _rut.global };
  _rut.chat = _ag.chat;
  _rut.global = _ag.alcance === 'todo' || !(_ag.ctx && _ag.ctx.cliente);
  if (!_rut.global && typeof _ent !== 'undefined' && _ag.ctx.cliente && _ent.clienteId !== _ag.ctx.cliente.id) { _ent.clienteId = _ag.ctx.cliente.id; _ent.rutinaId = null; }
}
function agDevolver() {
  if (typeof _rut === 'undefined' || _ag.rutAntes === null) return;
  _rut.chat = _ag.rutAntes.chat; _rut.global = _ag.rutAntes.global; _ag.rutAntes = null;
}

// ── Panel ───────────────────────────────────────────────────────────────
window.agAbrir = async (abrir = !_ag.abierto) => {
  _ag.abierto = abrir;
  if (!abrir) { agDevolver(); agPintar(); return; }
  const ctx = await agContexto();
  // Otro cliente o pantalla con alcance «Aquí»: conversación nueva.
  const clave = `${ctx.vista}|${ctx.cliente ? ctx.cliente.id : ''}`;
  if (!_ag.chat || (_ag.alcance === 'aqui' && _ag.clave !== clave && !_ag.chat.trabajando)) agNueva(ctx, clave);
  else _ag.ctx = _ag.ctx || ctx;
  agPrestar();
  agPintar();
  setTimeout(() => document.getElementById('ag-input')?.focus(), 50);
};
function agNueva(ctx, clave) {
  _ag.chat = asisEstadoNuevo('chat');
  _ag.ctx = ctx; _ag.clave = clave;
  if (typeof _rut !== 'undefined') { _rut.propuestas = []; _rut.ciclosPendientes = []; }
}
window.agAlcance = async (a) => {
  if (_ag.alcance === a) return;
  _ag.alcance = a;
  const ctx = await agContexto();
  agNueva(ctx, `${ctx.vista}|${ctx.cliente ? ctx.cliente.id : ''}`);
  agPrestar();
  agPintar();
};
window.agLimpiar = async () => { const ctx = await agContexto(); agNueva(ctx, `${ctx.vista}|${ctx.cliente ? ctx.cliente.id : ''}`); agPrestar(); agPintar(); };
window.agNivel = (n) => { if (_ag.chat) _ag.chat.nivel = n; if (typeof guardarNivelIa === 'function') guardarNivelIa('chat', n); agPintar(); };
window.agTeclado = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); agPreguntar(); } };

window.agPreguntar = async (texto) => {
  const input = document.getElementById('ag-input');
  const pregunta = String(texto ?? (input ? input.value : '')).trim();
  const ch = _ag.chat;
  if (!pregunta || !ch || ch.trabajando) return;
  if (input) input.value = '';
  ch.error = null; ch.trabajando = true; ch.paso = 'Pensando';
  if (!ch.mensajes.length) ch.pantalla = agPantalla(_ag.ctx, _ag.alcance);
  ch.mensajes.push({ role: 'user', content: pregunta });
  ch.visible.push({ rol: 'coach', texto: pregunta });
  ch.visible.push({ rol: 'asistente', texto: '', herramientas: [] });
  agPrestar();
  agPintar();
  const turno = ch.visible[ch.visible.length - 1];
  ch.secuencial = _ag.alcance === 'todo';
  try {
    await asisMotor(ch, { perfil: 'agente', herramientas: agHerramientas(), etiquetas: agEtiquetas(), alRepintar: agPintar });
  } catch (e) { ch.error = (e && e.message) || String(e); turno.texto = turno.texto || ''; }
  ch.trabajando = false; ch.paso = '';
  agPintar();
};

const AG_EJEMPLOS_CLIENTE = ['¿Cómo va esta semana?', '¿Qué le debería decir hoy?', 'Pásale el Upper del lunes al martes', 'Súbele la proteína a 150 g'];
const AG_EJEMPLOS_TODO = ['¿Quién no ha entrenado esta semana?', '¿Quién está pendiente de pago?', '¿Quién bajó más de peso este mes?', 'A Juan y a Ale ponles medición los viernes'];

function agHiloHTML() {
  const ch = _ag.chat;
  if (!ch || !ch.visible.length) {
    const ej = _ag.alcance === 'aqui' && _ag.ctx && _ag.ctx.cliente ? AG_EJEMPLOS_CLIENTE : AG_EJEMPLOS_TODO;
    return `<div class="ag-vacio">Pregúntale o pídele un cambio. Los cambios quedan <b>propuestos</b>: nada se guarda sin que tú lo apliques.
      <div class="ag-ejs">${ej.map(e => `<button type="button" class="ag-ej" onclick="agPreguntar(${JSON.stringify(e).replace(/"/g, '&quot;')})">${escapeHtml(e)}</button>`).join('')}</div></div>`;
  }
  return ch.visible.map(m => m.rol === 'coach'
    ? `<div class="ag-yo">${asisFormato(m.texto)}</div>`
    : `<div class="ag-ia">${(m.herramientas || []).length ? `<div class="ag-pasos">${[...new Set(m.herramientas)].map(h => `<span>${escapeHtml(h)}</span>`).join('')}</div>` : ''}
        ${m.texto ? asisFormato(m.texto) : ((m.tarjetas || []).length ? '' : '<span class="ag-gris">…</span>')}
        ${typeof rutTarjetasHTML === 'function' ? rutTarjetasHTML(m) : ''}</div>`).join('')
    + (ch.trabajando ? `<div class="ag-ia ag-gris"><span class="asis-latido"></span> ${escapeHtml(ch.paso || 'Pensando')}…</div>` : '')
    + (ch.error ? `<div class="ag-error"><b>No pude responder</b><div>${escapeHtml(ch.error)}</div></div>` : '');
}

function agPintar() {
  let panel = document.getElementById('ag-panel');
  if (!_ag.abierto) { if (panel) panel.remove(); document.body.classList.remove('ag-on'); return; }
  if (!panel) { panel = document.createElement('aside'); panel.id = 'ag-panel'; panel.dataset.agPanel = ''; document.body.appendChild(panel); }
  document.body.classList.add('ag-on');
  const ch = _ag.chat, ctx = _ag.ctx || {};
  const aqui = ctx.cliente ? `${ctx.cliente.nombre} · ${ctx.vistaNombre}` : ctx.vistaNombre || 'esta pantalla';
  panel.innerHTML = `
    <div class="ag-h">
      <div class="ag-t"><b>Agente</b><button type="button" class="ag-x" onclick="agAbrir(false)" aria-label="Cerrar">✕</button></div>
      <div class="ag-alc" role="tablist">
        <button type="button" class="${_ag.alcance === 'aqui' ? 'on' : ''}" data-ag-alcance="aqui" onclick="agAlcance('aqui')">Aquí: ${escapeHtml(aqui)}</button>
        <button type="button" class="${_ag.alcance === 'todo' ? 'on' : ''}" data-ag-alcance="todo" onclick="agAlcance('todo')">Todo el CRM</button>
      </div>
      <div class="ag-sub">${_ag.alcance === 'aqui' ? (ctx.cliente ? `Solo lee lo de ${escapeHtml(String(ctx.cliente.nombre).split(' ')[0])}: gasta menos.` : 'Lo de esta pantalla.') : 'Puede leer a todos tus clientes.'} Cambiar el alcance empieza otra conversación.</div>
    </div>
    ${typeof rutPropuestasHTML === 'function' ? `<div class="ag-prop">${rutPropuestasHTML()}</div>` : ''}
    <div class="ag-hilo" id="ag-hilo">${agHiloHTML()}</div>
    <div class="ag-in">
      <div class="ag-box"><textarea id="ag-input" rows="2" placeholder="Pregúntale o pídele un cambio…" onkeydown="agTeclado(event)" ${ch && ch.trabajando ? 'disabled' : ''}></textarea>
        <button type="button" class="ag-env" data-ag-enviar onclick="agPreguntar()" ${ch && ch.trabajando ? 'disabled' : ''}>${ch && ch.trabajando ? '…' : 'Enviar'}</button></div>
      <div class="ag-pie">${typeof selectorNivelHTML === 'function' ? selectorNivelHTML('chat', (ch && ch.nivel) || (typeof nivelIaGuardado === 'function' ? nivelIaGuardado('chat') : 'rapido'), 'agNivel') : ''}
        <div class="ag-costo">${ch && typeof asisGastoHTML === 'function' ? asisGastoHTML(ch) : ''}<button type="button" class="ag-nueva" onclick="agLimpiar()">Nueva conversación</button></div></div>
    </div>`;
  const hilo = document.getElementById('ag-hilo');
  if (hilo) hilo.scrollTop = hilo.scrollHeight;
}

// Cuando se aplican o descartan cambios, el panel se repinta también.
(function () {
  if (typeof rutPintar === 'function') {
    const base = rutPintar;
    rutPintar = function () { const r = base.apply(this, arguments); if (_ag.abierto) agPintar(); return r; };
  }
  // El botón, al lado de «+ Anotar».
  const poner = () => {
    if (!document.getElementById('app-screen') || document.querySelector('[data-ag-fab]')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ag-fab'; b.dataset.agFab = '';
    b.innerHTML = '<span aria-hidden="true">✦</span> Agente';
    b.addEventListener('click', () => agAbrir());
    document.body.appendChild(b);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poner); else poner();
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && _ag.abierto) agAbrir(false); });
  const s = document.createElement('style');
  s.textContent = `
  .ag-fab{position:fixed;right:138px;bottom:22px;z-index:45;border:0;border-radius:999px;padding:12px 18px;font:inherit;font-size:14px;font-weight:800;background:#1F1F1F;color:#fff;box-shadow:0 10px 24px rgba(0,0,0,.18);cursor:pointer;display:inline-flex;gap:6px;align-items:center}
  #app-screen.hidden ~ .ag-fab{display:none}
  /* «Volver a…» queda a la izquierda del Agente (estaban en el mismo lugar). */
  @media (min-width:761px){.crm-atras{right:258px!important}body.ag-on .crm-atras{display:none!important}}
  body.ag-on .ag-fab{display:none}body.ag-on .an-fab{right:478px}
  #ag-panel{position:fixed;top:0;right:0;bottom:0;width:460px;max-width:100vw;z-index:60;background:#fff;box-shadow:-20px 0 50px rgba(0,0,0,.14);display:flex;flex-direction:column;font-size:14px;color:#1F1F1F}
  .ag-h{padding:16px 18px 10px;border-bottom:1px solid #F1EEE8}
  .ag-t{display:flex;justify-content:space-between;align-items:center}.ag-t b{font-size:18px}
  .ag-x{border:0;background:none;font-size:18px;color:#8A8F98;cursor:pointer}
  .ag-alc{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}
  .ag-alc button{border:0;border-radius:999px;padding:6px 12px;font:inherit;font-size:12.5px;font-weight:700;background:#F3F1EB;color:#55565B;cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ag-alc button.on{background:#1F1F1F;color:#fff}
  .ag-sub{font-size:12px;color:#8A8F98;margin-top:7px}
  .ag-prop:empty{display:none}.ag-prop{padding:10px 14px 0}
  .ag-hilo{flex:1;overflow:auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
  .ag-yo{align-self:flex-end;background:#1F1F1F;color:#fff;border-radius:16px 16px 4px 16px;padding:9px 13px;max-width:85%}
  .ag-ia{align-self:flex-start;background:#F7F6F2;border-radius:16px 16px 16px 4px;padding:9px 13px;max-width:95%;line-height:1.45}
  .ag-pasos{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px}.ag-pasos span{font-size:11px;color:#8A8F98;background:#fff;border-radius:999px;padding:2px 8px}
  .ag-gris{color:#8A8F98;font-size:12.5px}
  .ag-error{background:#FBE3DE;color:#B2402B;border-radius:12px;padding:10px 12px;font-size:13px}
  .ag-vacio{color:#55565B;font-size:13.5px;line-height:1.5}
  .ag-ejs{display:flex;flex-direction:column;gap:6px;margin-top:10px}
  .ag-ej{text-align:left;border:1px solid #ECE9E2;background:#fff;border-radius:12px;padding:8px 12px;font:inherit;font-size:13px;cursor:pointer}
  .ag-ej:hover{background:#FBFAF7}
  .ag-in{border-top:1px solid #F1EEE8;padding:10px 14px 12px}
  .ag-box{display:flex;gap:8px;align-items:flex-end;border:1px solid #E6E3DC;border-radius:14px;padding:8px}
  .ag-box textarea{flex:1;border:0!important;resize:none;font:inherit;font-size:14px;outline:none;background:transparent!important;box-shadow:none!important;min-height:0!important}
  .ag-env{border:0;border-radius:999px;background:#1F1F1F;color:#fff;font:inherit;font-weight:700;font-size:13px;padding:8px 14px;cursor:pointer}
  .ag-pie{margin-top:8px;font-size:12px}
  .ag-costo{display:flex;justify-content:space-between;align-items:center;gap:8px;color:#8A8F98;margin-top:6px}
  .ag-nueva{border:0;background:none;font:inherit;font-size:12px;font-weight:700;color:#55565B;cursor:pointer;text-decoration:underline}
  @media (max-width:760px){.ag-fab{bottom:calc(84px + env(safe-area-inset-bottom, 0px));right:132px}body.ag-on .ag-fab,body.ag-on .an-fab{display:none}#ag-panel{width:100vw}}`;
  document.head.appendChild(s);
})();
