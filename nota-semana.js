// =====================================================
// NOTA DE LA SEMANA, ESCRIBIR MENSAJE y AVISOS APAGADOS
//
// 0) Bandeja › «Escribir mensaje»: le escribes a quien quieras sin que te
//    haya escrito, en su inicio o en un ejercicio de su rutina. O a todos tus
//    activos de una vez, con el nombre de cada quien y, si quieres, una línea
//    solo para esa persona. Nada sale sin que confirmes a cuántos.
// 1) Seguimiento de un cliente: «Nota de la semana» le deja unas líneas tuyas
//    con tu foto en el inicio de su app (Dash). Usa la misma tabla de las
//    respuestas (respuestas_coach, contexto «Nota de la semana»): sin SQL
//    nuevo. Le dura 7 días o hasta que toque «Entendido».
// 2) Quién apagó avisos en su app: arriba en su Seguimiento y, de todos, en
//    Toques («Avisos apagados»). Sale de su teléfono al sincronizar.
// Se carga DESPUÉS de seguimiento-tabs.js, bandeja.js y toques.js.
// =====================================================
(() => {
const NS_MAX = 320;
const lunesNs = () => { const d = new Date(fmt.hoy() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const claveNs = () => `semana:${lunesNs()}`;
const primerNom = (c) => escapeHtml(String((c && c.nombre) || '').split(/\s+/)[0]);
const clienteNs = async (id) => ((await db.clientes.list().catch(() => [])) || []).find(c => String(c.id) === String(id));

// ── La nota ─────────────────────────────────────────────────────────────
window.notaSemAbrir = async (id) => {
  const c = await clienteNs(id || _selectedClienteId);
  if (!c) return toast('Elige un cliente');
  let antes = [];
  try { const r = await sb.from('respuestas_coach').select('*').eq('cliente_id', c.id).eq('contexto', 'Nota de la semana').order('created_at', { ascending: false }).limit(6); antes = (r.data || []).filter(x => !x.retirado_en); } catch (e) { /* sin tabla */ }
  const esta = antes.find(x => x.nota_clave === claveNs()), cuando = (x) => fmt.fechaCorta(String(x.created_at).slice(0, 10));
  openModal(modalShell(`Nota de la semana para ${primerNom(c)}`, `
    <textarea id="ns-texto" rows="4" maxlength="${NS_MAX}" placeholder="Ej.: Tu cadera ya está más estable. Esta semana sube 2,5 kg en hip thrust." class="mj-c" oninput="nsEscribe(this.value)"></textarea>
    <div style="display:flex;justify-content:space-between;gap:12px;font-size:14px;color:#6B6862;margin-top:6px"><span>Le sale en el inicio de su app, con tu foto, por 7 días, y le llega el aviso. Solo dice lo que tú escribas aquí.</span><span style="white-space:nowrap"><span id="ns-n">0</span> de ${NS_MAX}</span></div>
    ${asiLlega()}
    ${esta ? `<p data-ns-ya style="font-size:15px;margin-top:14px"><b>Ya le dejaste una esta semana</b> (${cuando(esta)}${esta.visto_en ? ', ya la leyó' : ', aún no la abre'}). Si escribes otra, le salen las dos.</p>` : ''}
    ${antes.length ? `<div data-ns-antes style="margin-top:14px;border-top:1px solid #EAE6DD;padding-top:10px"><b style="font-size:15px">Las anteriores</b>${antes.map(x => `<div style="font-size:15px;padding:7px 0;color:#1F1F1F">${escapeHtml(x.texto)} <span style="color:#6B6862">${cuando(x)}${x.visto_en ? ', leída' : ', sin leer'}</span>${x.visto_en ? '' : ` <button type="button" data-ns-quitar="${x.id}" onclick="nsQuitar('${x.id}','${c.id}')" style="border:0;background:none;padding:2px 4px;font:inherit;font-weight:700;color:#2F6CC4;cursor:pointer">Quitar de su app</button>`}</div>`).join('')}</div>` : ''}`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button><button class="btn btn-primary" data-ns-enviar onclick="nsEnviar('${c.id}')">Dejar en su app</button>`));
  setTimeout(() => document.getElementById('ns-texto')?.focus(), 50);
};
// Lo que se ve es exactamente lo que escribiste: nadie lo completa ni lo cambia.
window.nsEscribe = (v) => { const n = document.getElementById('ns-n'), t = document.getElementById('ns-asi'), caja = document.querySelector('[data-ns-asi]'); if (n) n.textContent = v.length; if (t) t.textContent = v.trim(); if (caja) caja.hidden = !v.trim() || (!!document.querySelector('[data-mj]') && mj.donde === 'ejercicio'); };
window.nsQuitar = async (id, cid) => {
  const { error } = await sb.from('respuestas_coach').update({ retirado_en: new Date().toISOString() }).eq('id', id);
  if (error) return toast(/retirado_en|column|schema cache/i.test(error.message || '') ? 'Falta correr migraciones/mensajes-retirar.sql en Supabase' : 'No pude quitarla');
  toast('Listo: ya no le sale en su app'); notaSemAbrir(cid);
};
let enviando = false;
// Le sale en el inicio de su app con tu foto, le llega el aviso y queda en su
// historial.
async function guardarEnInicio(c, { clave, contexto, texto, titulo, registro }) {
  const { error } = await sb.from('respuestas_coach').insert({ cliente_id: c.id, nota_clave: clave, contexto, nota: null, texto });
  if (error) return { error: error.message || 'error' };
  let aviso = false;
  if (typeof mtApiPost === 'function') {
    const mtId = typeof resolverMealtrackerId === 'function' ? await resolverMealtrackerId(c).catch(() => null) : null;
    const r = await mtApiPost('/api/push-send', { user_id: mtId || undefined, name: c.nombre, tipo: 'coach', title: titulo, body: texto.slice(0, 180), url: '/?ir=dash' }).catch(() => null);
    aviso = !!(r && r.ok);
  }
  if (typeof segRegistrar === 'function') await segRegistrar(c.id, { origen: 'nota', titulo: registro, texto }).catch(() => {});
  return { aviso };
}
// Lo mismo, para uno: cierra la ventana y lo dice. Devuelve true si quedó guardado.
async function dejarEnInicio(c, x) {
  const r = await guardarEnInicio(c, x);
  if (r.error) { toastError('No se pudo guardar: ' + r.error); return false; }
  closeModal();
  toast(`Listo, ya está en su app.${r.aviso ? ' También le llegó el aviso.' : ' El aviso al teléfono no salió: lo ve al abrir la app.'}`);
  return true;
}
// La tarjeta tal como le sale, con lo que vas escribiendo.
const asiLlega = () => `<div data-ns-asi hidden style="margin-top:14px"><b style="font-size:15px">Así le llega</b><div style="display:flex;gap:14px;margin-top:8px;padding:16px;border-radius:20px;background:#F3F1EB"><img src="https://entrenaconmetodoapp.vercel.app/coach.webp" alt="" width="48" height="48" style="border-radius:50%;flex:none" onerror="this.remove()"><div><div style="font-size:14px;color:#6B6862">Mauro, tu coach</div><div id="ns-asi" style="font-size:17px;font-weight:600;line-height:1.35;white-space:pre-wrap;overflow-wrap:anywhere"></div></div></div></div>`;

// ── Escribirle a quien quieras, desde la Bandeja ────────────────────────
const mj = { cid: '', donde: 'inicio', ejs: null };
const MJ_AYUDA = { inicio: 'Le sale arriba en el Dash, con tu foto, hasta que toque «Entendido». También le llega el aviso.', ejercicio: 'Lo ve al abrir ese ejercicio en su rutina, con tu nombre. También le llega el aviso.' };
window.msjAbrir = async (cid) => {
  const cs = ((await db.clientes.list().catch(() => [])) || []).filter(c => c.estado === 'activo' || String(c.id) === String(cid)).sort((a, b) => a.nombre.localeCompare(b.nombre));
  Object.assign(mj, { cid: cid ? String(cid) : '', donde: 'inicio', ejs: null });
  const lab = (t) => `<div style="font-size:15px;font-weight:700;margin:14px 0 6px">${t}</div>`;
  openModal(modalShell('Escribir mensaje', `<div data-mj>
    ${lab('Para')}<select id="mj-cliente" class="mj-c" onchange="msjCliente(this.value)"><option value="">Elige un cliente</option><option value="todos">Todos los activos</option>${cs.map(c => `<option value="${c.id}"${String(c.id) === mj.cid ? ' selected' : ''}>${escapeHtml(c.nombre)}</option>`).join('')}</select>
    <div data-mj-uno>${lab('Dónde le sale')}<div role="radiogroup" aria-label="Dónde le sale" style="display:flex;gap:8px;flex-wrap:wrap">${[['inicio', 'En su inicio'], ['ejercicio', 'En un ejercicio']].map(([k, t]) => `<button type="button" role="radio" class="mj-op" aria-checked="${k === 'inicio'}" data-mj-donde="${k}" onclick="msjDonde('${k}')">${t}</button>`).join('')}</div>
    <p data-mj-ayuda style="font-size:14px;color:#6B6862;margin-top:6px">${MJ_AYUDA.inicio}</p>
    <div data-mj-ej hidden style="margin-top:8px"></div></div>
    ${lab('Mensaje')}<textarea id="mj-texto" rows="4" maxlength="600" placeholder="Escríbelo como se lo dirías tú." class="mj-c" oninput="msjEscribe()"></textarea>
    ${prCuandoHTML('mj')}
    <div data-mj-todos hidden></div>
    ${asiLlega()}</div>`,
    '<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button><button class="btn btn-primary" data-mj-enviar onclick="msjEnviar()">Enviar a su app</button>'));
};
window.msjCliente = (v) => { mj.cid = v; mj.ejs = null; msjPonerTodos(v === 'todos'); if (mj.donde === 'ejercicio') msjEjercicios(); };
window.msjEscribe = () => { const v = document.getElementById('mj-texto')?.value || ''; nsEscribe(mj.cid === 'todos' ? textoPara(v, filaTd(td.ver)) : v); };

// ── A todos los activos ─────────────────────────────────────────────────
// Un solo texto, con «{nombre}» donde va el de cada quien. La línea personal
// (si la escribes) va antes del último párrafo. Lo que se ve en «Así le llega»
// es exactamente lo que recibe esa persona.
const td = { cs: [], ver: null, enviando: false };
const filaTd = (id) => {
  const f = document.querySelector(`[data-td-fila="${id}"]`), c = td.cs.find(x => String(x.id) === String(id));
  return { id, c, si: !!(f && f.querySelector('input[type=checkbox]').checked), como: ((f && f.querySelector('[data-td-como]').value) || '').trim() || String((c && c.nombre) || '').split(/\s+/)[0], suyo: ((f && f.querySelector('[data-td-suyo]').value) || '').trim() };
};
function textoPara(base, f) {
  let t = String(base || '').trim().replace(/\{\s*nombre\s*\}/gi, () => f.como);
  if (f.suyo) { const ps = t.split(/\n\s*\n/); if (ps.length > 1) ps.splice(ps.length - 1, 0, f.suyo); else ps.push(f.suyo); t = ps.join('\n\n'); }
  return t;
}
// El mismo texto es el mismo envío: a quien ya lo recibió no le llega otra vez.
const claveTd = (base) => { let h = 5381; for (const ch of String(base).trim()) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return `todos:${h.toString(36)}`; };
async function msjPonerTodos(si) {
  const caja = document.querySelector('[data-mj-todos]'), uno = document.querySelector('[data-mj-uno]'), btn = document.querySelector('[data-mj-enviar]');
  if (!caja) return;
  caja.hidden = !si; uno.hidden = si;
  if (!si) { msjCuenta(); msjEscribe(); return; }
  msjDonde('inicio');
  td.cs = ((await db.clientes.list().catch(() => [])) || []).filter(c => String(c.estado || '').toLowerCase() === 'activo').sort((a, b) => a.nombre.localeCompare(b.nombre));
  td.ver = td.cs[0] ? String(td.cs[0].id) : null;
  caja.innerHTML = `<p style="font-size:14px;color:#6B6862;margin:6px 0 0">Escribe {nombre} donde quieras que salga el de cada quien. Le sale arriba en el Dash, con tu foto, hasta que toque «Entendido».</p>
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin:18px 0 4px"><b style="font-size:15px">A quién le llega</b><span data-td-n style="font-size:14px;color:#6B6862"></span></div>
    <div class="td-l">${td.cs.map(c => `<div class="td-f" data-td-fila="${c.id}" onfocusin="msjVer('${c.id}')">
      <label class="td-n"><input type="checkbox" checked onchange="msjCuenta();msjVer('${c.id}')"><span>${escapeHtml(c.nombre)}</span></label>
      <input data-td-como class="td-i" maxlength="40" aria-label="Cómo llamas a ${escapeHtml(c.nombre)}" title="Así lo saluda" value="${escapeHtml(String(c.nombre || '').split(/\s+/)[0])}" oninput="msjEscribe()">
      <input data-td-suyo class="td-i" maxlength="240" aria-label="Algo solo para ${escapeHtml(c.nombre)}" placeholder="Algo solo para ${primerNom(c)} (opcional)" oninput="msjEscribe()"></div>`).join('')}</div>
    <p data-td-aviso role="alert" hidden style="font-size:15px;font-weight:600;color:#B2402B;margin:12px 0 0"></p>`;
  msjCuenta(); msjEscribe();
}
const elegidosTd = () => td.cs.map(c => filaTd(c.id)).filter(f => f.si);
window.msjCuenta = () => {
  if (mj.cid !== 'todos') { const x = document.querySelector('[data-mj-enviar]'); if (x) { x.disabled = false; x.textContent = prLeer('mj').on ? 'Programar' : 'Enviar a su app'; } return; }
  const n = elegidosTd().length, el = document.querySelector('[data-td-n]'), b = document.querySelector('[data-mj-enviar]');
  if (el) el.textContent = `${n} de ${td.cs.length}`;
  if (b && !td.enviando) { b.textContent = `${prLeer('mj').on ? 'Programar para' : 'Enviar a'} ${n}`; b.disabled = !n; }
};
// «Así le llega» muestra a la persona en la que estás.
window.msjVer = (id) => { td.ver = String(id); document.querySelectorAll('[data-td-fila]').forEach(f => f.classList.toggle('on', f.dataset.tdFila === td.ver)); msjEscribe(); };
window.msjSeguro = () => {
  const base = (document.getElementById('mj-texto')?.value || '').trim(), n = elegidosTd().length;
  if (!base) return toast('Escribe el mensaje');
  if (!n) return toast('Elige al menos una persona');
  const cu = prLeer('mj'); if (cu.error) return toast(cu.error);
  const pie = document.querySelector('[data-mj-enviar]').parentElement;
  pie.innerHTML = `<span data-td-seguro style="flex:1;font-size:15px;font-weight:600;align-self:center">${cu.on ? `Les llega el ${prCuando(cu.iso, true)}` : 'Les llega ahora'} a ${n} ${n === 1 ? 'persona' : 'personas'}, con aviso al teléfono.</span><button class="btn btn-secondary" onclick="msjNoTodavia()">Volver</button><button class="btn btn-primary" data-td-si onclick="msjATodos()">Sí, ${cu.on ? 'programar para' : 'enviar a'} ${n}</button>`;
  document.querySelectorAll('[data-mj] textarea,[data-mj] input,[data-mj] select,[data-pr-modo]').forEach(x => { x.disabled = true; });
};
window.msjNoTodavia = () => {
  const pie = document.querySelector('[data-td-seguro]')?.parentElement; if (!pie) return;
  pie.innerHTML = '<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button><button class="btn btn-primary" data-mj-enviar onclick="msjEnviar()"></button>';
  document.querySelectorAll('[data-mj] textarea,[data-mj] input,[data-mj] select,[data-pr-modo]').forEach(x => { x.disabled = false; });
  msjCuenta();
};
window.msjATodos = async () => {
  if (td.enviando) return;
  const base = document.getElementById('mj-texto').value.trim(), clave = claveTd(base), lista = elegidosTd().map(f => ({ ...f, texto: textoPara(base, f) }));
  const btn = document.querySelector('[data-td-si]'), tope = (p, ms) => (typeof ppTope === 'function' ? ppTope(p, ms) : p);
  const cu = prLeer('mj');
  if (cu.on) {
    if (cu.error) { msjNoTodavia(); return toast(cu.error); }
    td.enviando = true; if (btn) { btn.disabled = true; btn.textContent = 'Programando…'; }
    const bien = await prGuardarInicio(cu.iso, lista, { clave, todos: true, base }).catch(() => false);
    td.enviando = false; if (bien) closeModal(); else msjNoTodavia();
    return;
  }
  td.enviando = true; if (btn) btn.disabled = true;
  document.querySelector('[data-td-seguro]')?.parentElement.querySelector('.btn-secondary')?.setAttribute('disabled', '');
  let van = 0, avisos = 0, antes = 0; const no = [], decir = () => { if (btn) btn.textContent = `Enviando ${van} de ${lista.length}…`; };
  decir();
  try {
    // Si un intento anterior se cortó, solo se le envía a quien le falta.
    let ya = null;
    try { const r = await tope(sb.from('respuestas_coach').select('*').eq('nota_clave', clave), 15000); if (!r.error) ya = new Set((r.data || []).filter(x => !x.retirado_en).map(x => String(x.cliente_id))); } catch (e) { /* abajo */ }
    if (!ya) { no.push(...lista); return; }
    const cola = lista.filter(f => !ya.has(String(f.id))); antes = lista.length - cola.length; van = antes; decir();
    const uno = async () => {
      for (let f; (f = cola.shift());) {
        try { const r = await tope(guardarEnInicio(f.c, { clave, contexto: 'Mensaje', texto: f.texto, titulo: 'Tu coach te escribió', registro: 'Mensaje en su app' }), 25000); if (r.error) no.push(f); else { van++; if (r.aviso) avisos++; } } catch (e) { no.push(f); }
        decir();
      }
    };
    await Promise.all([uno(), uno(), uno()]);
  } finally {
    td.enviando = false;
    const nuevos = van - antes, dentro = document.querySelector('[data-mj-todos]');
    if (!no.length) {
      if (dentro) closeModal();
      toast(nuevos ? `Listo: ${nuevos === 1 ? 'ya está en su app' : `ya está en la app de ${nuevos}`}. A ${avisos} les llegó el aviso; los demás lo ven al abrirla.` : 'Ya se lo habías enviado a todos.', 7000);
    } else if (dentro) {
      msjNoTodavia();
      const a = document.querySelector('[data-td-aviso]');
      a.hidden = false; a.textContent = `Faltó ${no.length === 1 ? '' : `enviarlo a ${no.length}: `}${no.map(f => f.c.nombre).join(', ')}. Toca «Enviar» otra vez: a quien ya le llegó no se le repite.`;
      a.scrollIntoView({ block: 'nearest' });
    } else toastError(`El mensaje no le llegó a: ${no.map(f => f.c.nombre).join(', ')}.`);
  }
};
window.msjDonde = (k) => {
  mj.donde = k;
  const cu = document.querySelector('[data-pr="mj"]'); if (cu) cu.hidden = k === 'ejercicio';
  msjCuenta();
  document.querySelectorAll('[data-mj-donde]').forEach(b => { b.setAttribute('aria-checked', b.dataset.mjDonde === k); });
  document.querySelector('[data-mj-ayuda]').textContent = MJ_AYUDA[k];
  document.querySelector('[data-mj-ej]').hidden = k !== 'ejercicio';
  nsEscribe(document.getElementById('mj-texto').value);
  if (k === 'ejercicio') msjEjercicios();
};
// Los ejercicios de las rutinas que tiene hoy.
async function msjEjercicios() {
  const caja = document.querySelector('[data-mj-ej]'), cid = mj.cid, aviso = (t) => { if (caja) caja.innerHTML = `<p style="font-size:15px;color:#55565B">${t}</p>`; };
  if (!caja) return;
  if (!cid) return aviso('Elige primero el cliente.');
  aviso('Buscando sus ejercicios…');
  try {
    const hoy = fmt.hoy(), fases = await entDb.fases(cid);
    const f = (fases || []).filter(x => x.estado === 'activa' && (!x.fecha_inicio || String(x.fecha_inicio).slice(0, 10) <= hoy)).sort((a, b) => String(b.fecha_inicio || '').localeCompare(String(a.fecha_inicio || '')))[0];
    const ruts = f ? await entDb.rutinasDeFase(f.id) : [], por = ruts.length ? await entDb.ejerciciosDeRutinas(ruts.map(r => r.id)) : {};
    if (mj.cid !== cid || !caja.isConnected) return;
    mj.ejs = [];
    const op = ruts.map(r => { const l = (por[r.id] || []).filter(x => x.ejercicio_id); return l.length ? `<optgroup label="${escapeHtml(r.nombre)}">${l.map(x => { mj.ejs.push({ r, x }); return `<option value="${mj.ejs.length - 1}">${escapeHtml(x.ejercicios ? entNombres(x.ejercicios).grande : 'Ejercicio')}</option>`; }).join('')}</optgroup>` : ''; }).join('');
    if (!mj.ejs.length) return aviso('Hoy no tiene una rutina activa con ejercicios. Escríbele en su inicio.');
    caja.innerHTML = `<select id="mj-ejercicio" aria-label="Ejercicio" class="mj-c"><option value="">Elige el ejercicio</option>${op}</select>`;
  } catch (e) { aviso('No pude leer sus ejercicios. Inténtalo de nuevo.'); }
}
window.msjEnviar = async () => {
  if (mj.cid === 'todos') return msjSeguro();
  const texto = (document.getElementById('mj-texto')?.value || '').trim(), i = document.getElementById('mj-ejercicio')?.value;
  if (!mj.cid) return toast('Elige el cliente');
  if (mj.donde === 'ejercicio' && (i == null || i === '')) return toast('Elige el ejercicio');
  if (!texto) return toast('Escribe el mensaje');
  const cu = prLeer('mj'); if (cu.error) return toast(cu.error);
  if (enviando) return;
  enviando = true;
  try {
    const c = await clienteNs(mj.cid);
    if (!c) return toast('No encuentro ese cliente');
    if (cu.on) { if (await prGuardarInicio(cu.iso, [{ c, texto }], { clave: `mensaje:${Date.now()}`, base: texto })) closeModal(); return; }
    if (mj.donde === 'ejercicio') {
      const { r, x } = mj.ejs[Number(i)];
      if (await ccEnviarA({ cliente_id: c.id, ejercicio_id: x.ejercicio_id, rutina_id: r.id, rutina_ejercicio_id: x.id, e: x.ejercicios || { id: x.ejercicio_id } }, texto, 'puntual')) closeModal();
    } else await dejarEnInicio(c, { clave: `mensaje:${Date.now()}`, contexto: 'Mensaje', texto, titulo: 'Tu coach te escribió', registro: 'Mensaje en su app' });
  } finally { enviando = false; }
};

window.nsEnviar = async (id) => {
  const texto = (document.getElementById('ns-texto')?.value || '').trim();
  if (!texto) return toast('Escribe la nota');
  if (enviando) return;
  enviando = true;
  try {
    const c = await clienteNs(id);
    if (!c) return toast('No encuentro ese cliente');
    await dejarEnInicio(c, { clave: claveNs(), contexto: 'Nota de la semana', texto, titulo: 'Tu nota de la semana', registro: 'Nota de la semana en su app' });
  } finally { enviando = false; }
};

// ── Avisos apagados ─────────────────────────────────────────────────────
const AV_NOMBRE = { dia: 'Recordatorio del día', coach: 'Tus comentarios', ciclo: 'Rutina nueva', descanso: 'Fin del descanso' };
const AV_PESA = ['coach', 'ciclo', 'dia'];          // el del descanso es suyo: no cuenta como problema
let av = { at: 0, p: null };
const avisosDeTodos = () => {
  if (av.p && Date.now() - av.at < 5 * 60000) return av.p;
  av = { at: Date.now(), p: (async () => {
    const res = typeof mtApiBase === 'function' && mtApiBase() ? await mtApiGet('/api/coach-data?action=list').catch(() => null) : null;
    if (!res || !Array.isArray(res.clients)) { av.at = 0; return null; }
    const m = new Map();
    // Con dos teléfonos con el mismo nombre manda el que usó de último (la lista viene en ese orden).
    res.clients.forEach(x => { const n = normalizeName(x.name || ''); if (n && !m.has(n)) m.set(n, { off: Array.isArray(x.avisos_apagados) ? x.avisos_apagados : [], push: !!x.push_enabled_at }); });
    return m;
  })() };
  return av.p;
};
const avDe = (m, c) => { for (const n of [c.nombre, ...(c.nombres_alternos || [])]) { const x = m.get(normalizeName(n || '')); if (x) return x; } return null; };
const avLista = async () => {
  const [m, cs] = await Promise.all([avisosDeTodos(), db.clientes.list().catch(() => [])]);
  if (!m) return null;
  const act = (cs || []).filter(c => c.estado === 'activo').map(c => ({ c, a: avDe(m, c) })).filter(x => x.a);
  return { apagados: act.filter(x => x.a.push && x.a.off.some(k => AV_PESA.includes(k))), nunca: act.filter(x => !x.a.push), bien: act.filter(x => x.a.push && !x.a.off.some(k => AV_PESA.includes(k))).length };
};
const irA = (c) => `<button type="button" style="border:0;background:none;padding:6px 0;font:inherit;font-weight:700;color:#2F6CC4;cursor:pointer;text-align:left" onclick="closeModal();segIr('${c.id}')">${escapeHtml(c.nombre)}</button>`;
window.avAbrir = async () => {
  const l = await avLista();
  if (!l) return toast('No pude leer los avisos de la app. Inténtalo en un momento.');
  const fila = (c, t) => `<div data-av-fila="${c.id}" style="display:flex;justify-content:space-between;align-items:baseline;gap:14px;border-top:1px solid #EAE6DD;padding:4px 0;font-size:15px">${irA(c)}<span style="color:#55555B;text-align:right">${t}</span></div>`;
  openModal(modalShell('Avisos apagados', `
    <p style="font-size:15px;color:#55555B">Lo que cada cliente apagó en su app. A quien apagó «Tus comentarios» no le suena el teléfono cuando le escribes: lo ve al abrir la app.</p>
    <div data-av-apagados style="margin-top:14px"><b style="font-size:16px">Apagaron algo (${l.apagados.length})</b>${l.apagados.map(({ c, a }) => fila(c, a.off.filter(k => AV_NOMBRE[k]).map(k => AV_NOMBRE[k]).join(', '))).join('') || '<div style="font-size:15px;padding:8px 0;color:#55555B">Nadie.</div>'}</div>
    <div data-av-nunca style="margin-top:18px"><b style="font-size:16px">Nunca activaron los avisos (${l.nunca.length})</b>${l.nunca.map(({ c }) => fila(c, 'No le llega ninguno')).join('') || '<div style="font-size:15px;padding:8px 0;color:#55555B">Nadie.</div>'}</div>
    <p style="font-size:14px;color:#6B6862;margin-top:14px">${l.bien} ${l.bien === 1 ? 'cliente los tiene' : 'clientes los tienen'} todos encendidos. Se actualiza cuando el cliente abre su app.</p>`,
    '<button class="btn btn-primary" onclick="closeModal()">Listo</button>'));
};

const est = document.createElement('style');
est.textContent = `.mj-c{width:100%;font:inherit;font-size:16px;line-height:1.4;padding:11px 14px;min-height:46px;border:1px solid #D9D5CB;border-radius:14px;background:#fff;color:#1F1F1F}
.mj-c:focus{outline:2px solid #1F1F1F;outline-offset:1px}
.mj-op{font:inherit;font-size:15px;font-weight:650;min-height:42px;padding:0 18px;border:1px solid #D9D5CB;border-radius:999px;background:#fff;color:#1F1F1F;cursor:pointer}
.mj-op[aria-checked="true"]{background:#1F1F1F;border-color:#1F1F1F;color:#fff}
.td-l{max-height:290px;overflow:auto;overscroll-behavior:contain}
.td-f{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(80px,.55fr) minmax(0,1.6fr);gap:10px;align-items:center;padding:6px 0;border-top:1px solid #EAE6DD}
.td-n{display:flex;align-items:center;gap:10px;font-size:15px;font-weight:600;cursor:pointer;min-width:0;text-transform:none!important;letter-spacing:0!important;color:#1F1F1F!important;margin:0!important}
.td-n span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.td-n input{width:18px;height:18px;flex:none;accent-color:#1F1F1F}
.td-i{width:100%;min-width:0;font:inherit;font-size:15px;min-height:38px;padding:6px 10px;border:1px solid #E3DFD5;border-radius:10px;background:#fff;color:#1F1F1F}
.td-f.on .td-i{border-color:#1F1F1F}.td-i::placeholder{color:#8A8F98}
@media(max-width:640px){.td-f{grid-template-columns:minmax(0,1fr) 96px}.td-f [data-td-suyo]{grid-column:1/-1}}`;
document.head.appendChild(est);

// ── Dónde sale ──────────────────────────────────────────────────────────
let t = null, puesto = '';
async function poner() {
  const der = document.querySelector('.st-tabs-r');
  if (der && _selectedClienteId && !der.querySelector('[data-nota-sem-btn]')) der.insertAdjacentHTML('afterbegin', '<button type="button" class="st-tl" data-nota-sem-btn onclick="notaSemAbrir()">Nota de la semana</button>');
  const tabs = document.querySelector('[data-st-tabs]'), id = String(_selectedClienteId || '');
  if (tabs && id && tabs.dataset.avDe !== id) {
    tabs.dataset.avDe = id;
    document.querySelector('[data-av-cliente]')?.remove();
    const [m, c] = await Promise.all([avisosDeTodos().catch(() => null), clienteNs(id)]);
    const a = m && c && avDe(m, c), vivo = document.querySelector('[data-st-tabs]');
    if (a && vivo && vivo.dataset.avDe === id && !document.querySelector('[data-av-cliente]')) {
      const off = a.off.filter(k => AV_PESA.includes(k)).map(k => AV_NOMBRE[k].toLowerCase());
      const txt = !a.push ? '<b>No tiene los avisos activados</b> en su teléfono: lo que le escribas lo ve al abrir la app.' : off.length ? `<b>Apagó avisos en su app:</b> ${off.join(', ')}.` : '';
      if (txt) vivo.insertAdjacentHTML('afterend', `<div data-av-cliente style="font-size:15px;color:#55555B;padding:4px 2px 8px">${txt}</div>`);
    }
  }
  const h = document.querySelector('[data-tq-vista] .hj-h');
  if (h && !h.querySelector('[data-av-btn]') && !h.dataset.av) {
    h.dataset.av = '1';
    const l = await avLista().catch(() => null), n = l ? l.apagados.length + l.nunca.length : 0, v = document.querySelector('[data-tq-vista] .hj-h');
    if (n && v && !v.querySelector('[data-av-btn]')) v.insertAdjacentHTML('beforeend', `<button type="button" class="hj-b" data-av-btn onclick="avAbrir()" title="Quién apagó los avisos de su app o nunca los activó">Avisos apagados: ${n}</button>`);
  }
}
new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => poner().catch(() => {}), 120); }).observe(document.body, { childList: true, subtree: true });
})();
