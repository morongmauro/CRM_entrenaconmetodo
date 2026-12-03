// =====================================================
// Toques → «Cápsulas»: la cápsula que le pides leer a cada cliente.
// =====================================================
// El ciclo por cliente: Sugerida → Enviada (con una pregunta) → Leída →
// Respondió. Si pasan 3 días sin abrirla, toca «Recordar».
//
//   · Enviar y Recordar abren su WhatsApp con el enlace directo a ESA
//     cápsula (el centro de recursos la abre ya desplegada) y la pregunta.
//   · «Leída» se marca sola: el centro de recursos registra lo que abre cada
//     cliente (la misma lectura que usa Enganche y el Centro de aprendizaje).
//   · «Me respondió» lo marcas tú, con lo que te dijo si quieres.
// Enviar, recordar y su respuesta suman como toque del tipo «Cápsula».
//
// Guarda en capsulas_pedidas (migraciones/capsulas-pedidas.sql). Sin esa
// tabla, la columna avisa y no se rompe nada.
// Carga DESPUÉS de toques.js (y de app.js, que trae el catálogo).

const CAP_URL = 'https://centrorecursosentrenametodo.vercel.app';
const CAP_SQL = 'migraciones/capsulas-pedidas.sql';
const CAP_RECORDAR = 3;   // días sin abrirla para sugerir «Recordar»
// Una pregunta por cápsula: responderla obliga a pensar lo que leyó.
const CAP_PREGUNTA = {
  'ent-01-capacidades': '¿cuál de las cinco capacidades sientes que más te falta trabajar?',
  'ent-02-crece-musculo': '¿qué te sorprendió de cómo crece el músculo?',
  'ent-03-lenguaje-rutina': '¿hay algo de tu rutina que todavía no te quede claro?',
  'ent-04-subir-peso': 'con lo que leíste, ¿en qué ejercicio crees que ya te toca subir el peso?',
  'ent-05-orden-sesion': '¿qué cambiarías en cómo haces tu sesión después de leerla?',
  'ent-06-entiende-rutina': '¿qué parte de tu rutina entiendes mejor ahora?',
  'nut-07-cada-macro': '¿qué alimento con proteína te queda más fácil sumar en tu día?',
  'nut-08-grasa-y-musculo': '¿qué es lo más importante que te llevas para tu objetivo?',
  'nut-09-comer-sin-pesar': '¿qué idea de la cápsula vas a usar esta semana?',
  'bie-10-dormir-mejor': '¿qué hábito de sueño vas a probar esta semana?',
  'bie-11-muevete-fuera': '¿cómo vas a sumar movimiento fuera del gimnasio esta semana?',
  'ent-12-fases-repeticion': '¿en qué ejercicio vas a contar la bajada esta semana?',
  'ent-13-dolor-bueno-malo': '¿hay alguna molestia que hayas venido aguantando?',
  'ent-14-respirar-al-levantar': '¿en qué ejercicio sientes que se te afloja el tronco?',
  'ent-15-graba-tu-video': '¿qué ejercicio te gustaría que te revisara primero?',
  'nut-16-peso-sube-baja': '¿cada cuánto te pesas y cómo te sientes cuando el número sube?',
  'ent-17-calentamiento': '¿cuánto tiempo calientas hoy y qué haces?',
  'ent-18-descanso-series': '¿cuánto descansas hoy entre series, de verdad?',
  'ent-19-semana-descarga': '¿cómo te has sentido de energía en tus últimas sesiones?',
  'ent-20-cardio-y-pesas': '¿qué tipo de cardio disfrutas más?',
  'ent-21-poco-tiempo': '¿cuánto tiempo real tienes para entrenar en una semana normal?',
  'nut-22-comer-fuera': '¿qué es lo que más se te complica del fin de semana?',
  'nut-23-hambre-saciedad': '¿en qué momento del día te da más hambre?',
  'nut-24-agua-y-sal': '¿cuánta agua tomas en un día normal?',
  'bie-25-estres-progreso': '¿qué es lo que más te está estresando en esta época?',
  'bie-26-ciclo-menstrual': '¿notas cambios de energía durante tu ciclo?',
  'bie-27-semana-mala': '¿qué suele sacarte de tu rutina?',
};
const _capt = { pedidos: [], lecturas: null, sinTabla: false, nombres: new Map() };
const capDia = (v) => String(v || '').slice(0, 10);
const capCatalogo = () => (typeof CENTRO_CAPSULAS !== 'undefined' ? CENTRO_CAPSULAS : []);
// La guía de alimentación (para profundizar): sus capítulos también se pueden
// enviar. Van como «guia:<id del capítulo>» en capsulas_pedidas, abren ese
// capítulo en la app y cuentan como leídos cuando el centro lo marca.
const CAP_GUIA = [
  ['capitulo-1-antes-de-cambiar-tu-alimentacion-entiende-tu-cuer', 'Cap. 1 · Antes de cambiar tu alimentación, entiende tu cuerpo'],
  ['capitulo-2-nutrientes-y-alimentos-como-tomar-buenas-decision', 'Cap. 2 · Nutrientes y alimentos: cómo tomar buenas decisiones'],
  ['capitulo-3-como-gestionar-tu-alimentacion-en-la-vida-real', 'Cap. 3 · Cómo gestionar tu alimentación en la vida real'],
  ['capitulo-4-adherencia-lo-que-sostiene-los-resultados', 'Cap. 4 · Adherencia: lo que sostiene los resultados'],
  ['capitulo-5-dormir-y-recuperar-el-motor-de-tu-progreso', 'Cap. 5 · Dormir y recuperar: el motor de tu progreso'],
  ['capitulo-6-salud-digestiva-funcional', 'Cap. 6 · Salud digestiva funcional'],
  ['capitulo-7-suplementos-menos-ruido-mas-criterio', 'Cap. 7 · Suplementos: menos ruido, más criterio'],
  ['bonus-1-alcohol-la-variable-subestimada', 'Bonus 1 · Alcohol: la variable subestimada'],
  ['bonus-2-ayuno-cuando-tiene-sentido', 'Bonus 2 · Ayuno: cuándo tiene sentido'],
  ['bonus-3-como-leer-etiquetas-y-no-caer-en-marketing', 'Bonus 3 · Cómo leer etiquetas y no caer en marketing'],
].map(([id, title]) => ({ id: `guia:${id}`, title }));
const capEsGuia = (id) => String(id || '').indexOf('guia:') === 0;
const capTitulo = (id) => (capEsGuia(id) ? (CAP_GUIA.find(x => x.id === id) || {}).title : (capCatalogo().find(x => x.id === id) || {}).title) || id;
const capNorm = (s) => (typeof normalizeName === 'function' ? normalizeName(s) : String(s || '').toLowerCase().trim());

// Lo que se lee (junto con lo de Toques, cada vez que se arma la vista).
async function capCargar(clientes) {
  const desde = evtSumarDias(fmt.hoy(), -180);
  try {
    const { data, error } = await sb.from('capsulas_pedidas').select('*').gte('enviada_en', desde);
    if (error) { _capt.sinTabla = /capsulas_pedidas|relation|schema cache|42P01|PGRST20/i.test(String(error.message || error.code || '')); _capt.pedidos = []; }
    else { _capt.sinTabla = false; _capt.pedidos = (data || []).filter(x => !x.retirado_en); }
  } catch (e) { _capt.pedidos = []; }
  try { _capt.lecturas = typeof cargarLecturasCentro === 'function' ? await cargarLecturasCentro() : null; } catch (e) { _capt.lecturas = null; }
  // Hasta dónde va en cada cápsula (el centro guarda «abrió», 25, 50 y 75 %
  // con source 'avance'). Si la vista del centro no los trae, se piden aparte.
  _capt.avance = (_capt.lecturas || []).filter(f => f.source === 'avance' || f.source === 'quiz');
  if (!_capt.avance.length && typeof CENTRO_SUPA_URL !== 'undefined') {
    try {
      const h = { apikey: CENTRO_SUPA_KEY, Authorization: `Bearer ${CENTRO_SUPA_KEY}` };
      const r = await fetch(`${CENTRO_SUPA_URL}/rest/v1/reading_events?select=client_name,source,section_key,section_label,created_at&source=in.(avance,quiz)&order=created_at.desc&limit=5000`, { headers: h });
      _capt.avance = r.ok ? await r.json() : [];
    } catch (e) { _capt.avance = []; }
  }
  _capt.nombres = new Map((clientes || []).map(c => [String(c.id), [c.nombre, ...(c.nombres_alternos || [])].map(capNorm).filter(Boolean)]));
}
// Las cápsulas que abrió (id → fecha 'YYYY-MM-DD' o '' si el centro no da fecha).
function capLeidas(clienteId) {
  const out = new Map();
  if (!_capt.lecturas) return out;
  const nombres = _capt.nombres.get(String(clienteId)) || [];
  _capt.lecturas.forEach(f => {
    if ((f.source !== 'capsula' && f.source !== 'guia') || !nombres.includes(capNorm(f.client_name))) return;
    const id = f.source === 'guia' ? `guia:${f.section_key || ''}` : String(f.section_key || '').replace(/^cap:/, '');
    const fecha = (typeof centroFechaFila === 'function' && centroFechaFila(f)) || '';
    if (!out.has(id) || fecha > out.get(id)) out.set(id, fecha);
  });
  return out;
}
// Hasta dónde llegó en una cápsula: -1 = no la abrió; 0 = la abrió; 25/50/75 = %.
function capAvance(clienteId, capId) {
  const nombres = _capt.nombres.get(String(clienteId)) || [];
  let max = -1;
  (_capt.avance || []).forEach(f => {
    if (f.source === 'quiz' || !nombres.includes(capNorm(f.client_name))) return;
    const m = String(f.section_key || '').match(/^cap:(.+)#(\d+)$/);
    if (m && m[1] === capId) max = Math.max(max, Number(m[2]));
  });
  return max;
}
// Lo que respondió en las preguntas de opción: [{ cap, n, bien, err }].
function capQuiz(clienteId) {
  const nombres = _capt.nombres.get(String(clienteId)) || [], out = [];
  (_capt.avance || []).forEach(f => {
    if (f.source !== 'quiz' || !nombres.includes(capNorm(f.client_name))) return;
    const m = String(f.section_key || '').match(/^cap:(.+)#q(\d)$/);
    if (!m) return;
    const lab = String(f.section_label || '');
    out.push({ cap: m[1], n: +m[2], bien: /^acert/.test(lab), err: lab.replace(/^falló · /, '') });
  });
  return out;
}
// Las confusiones que mostró (las preguntas que falló), para hablarlas en el 1 a 1.
function capConfusiones(clienteId) {
  const vistas = new Set();
  return capQuiz(clienteId).filter(q => !q.bien && !vistas.has(q.cap + q.err) && vistas.add(q.cap + q.err));
}
const capTextoAvance = (n) => (n < 0 ? 'sin abrir' : n === 0 ? 'la abrió' : `leyó ${n} %`);
// En qué va con las cápsulas: la última que le enviaste, o la que sugiero.
function capDe(clienteId) {
  const hoy = fmt.hoy(), leidas = capLeidas(clienteId);
  const suyos = _capt.pedidos.filter(p => String(p.cliente_id) === String(clienteId)).sort((a, b) => String(b.enviada_en).localeCompare(String(a.enviada_en)));
  const ult = suyos[0] || null;
  const total = capCatalogo().length, nLeidas = capCatalogo().filter(x => leidas.has(x.id)).length;
  const enviadas = new Set(suyos.map(p => p.capsula_id));
  const sugerida = capCatalogo().find(x => !leidas.has(x.id) && !enviadas.has(x.id)) || capCatalogo().find(x => !leidas.has(x.id)) || null;
  const base = { total, nLeidas, sugerida, leidas };
  if (!ult || ult.respondio_en) {
    return { ...base, estado: ult ? 'respondio' : (sugerida ? 'sugerida' : 'todas'), p: ult };
  }
  const leida = leidas.has(ult.capsula_id);
  const desde = capDia(ult.recordada_en || ult.enviada_en);
  const dias = tqEntre(desde, hoy);
  return { ...base, p: ult, leidaEn: leida ? leidas.get(ult.capsula_id) : null, dias, estado: leida ? 'leida' : dias >= CAP_RECORDAR ? 'recordar' : 'enviada' };
}
const capCuando = (f) => { if (!f) return ''; const d = tqEntre(capDia(f), fmt.hoy()); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`; };
const CAP_TONO = { sugerida: ['#F1EFE9', '#555'], enviada: ['#FCF1CC', '#8A6400'], recordar: ['#FBE3E1', '#B3392F'], leida: ['#E3EDFB', '#2F5FA6'], respondio: ['#E2F2E6', '#2F7F45'], todas: ['#E2F2E6', '#2F7F45'] };

function capCelda(f) {
  if (f.estado === 'pausa') return '<span class="tq-cero">—</span>';
  if (_capt.sinTabla) return `<span class="tq-sub">Falta correr ${CAP_SQL}</span>`;
  const x = capDe(f.c.id), id = f.c.id;
  const et = (t) => { const [bg, col] = CAP_TONO[x.estado]; return `<span class="pp-e" style="background:${bg};color:${col}">${t}</span>`; };
  const b = (txt, oscuro, attr, fn) => `<button type="button" class="pp-b${oscuro ? ' o' : ''}" ${attr} onclick="${fn}">${txt}</button>`;
  const enviar = (txt) => b(txt, true, 'data-cp-enviar', `capEnviar('${id}')`);
  const resp = b('Me respondió', false, 'data-cp-respondio', `capRespondio('${id}')`);
  let h = '';
  if (x.estado === 'todas') h = `<div class="pp-h">${et('Leyó todas')}</div>`;
  else if (x.estado === 'sugerida') h = `<div class="pp-h"><b>${escapeHtml(x.sugerida.title)}</b></div><div class="pp-h">${et('Sugerida')}</div><div class="pp-d">Aún no la abre</div><div class="pp-bs">${enviar('Enviar cápsula')}</div>`;
  else {
    const p = x.p, titulo = escapeHtml(p.capsula_titulo || capTitulo(p.capsula_id));
    if (x.estado === 'respondio') h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(`Respondió${p.respondio_app ? ' en su app' : ''} · ${capCuando(p.respondio_en)}`)}</div>${p.por_su_cuenta ? '<div class="pp-d">La leyó por su cuenta</div>' : ''}${p.respuesta ? `<div class="pp-d">«${escapeHtml(p.respuesta)}»</div>` : ''}${x.sugerida ? `<div class="pp-bs">${enviar('Enviar otra')}</div>` : ''}`;
    else if (x.estado === 'leida' && !p.pregunta) {
      const qs = capQuiz(id).filter(q => q.cap === p.capsula_id), bien = qs.filter(q => q.bien).length;
      h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(x.leidaEn ? `Leída completa · ${capCuando(x.leidaEn)}` : 'Leída completa')}</div>`
        + (qs.length ? `<div class="pp-d" data-cp-quiz>Preguntas: ${bien} de ${qs.length} bien</div>` : '')
        + (x.sugerida ? `<div class="pp-bs">${enviar('Enviar otra')}</div>` : '');
    }
    else if (x.estado === 'leida') h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(x.leidaEn ? `Leída completa · ${capCuando(x.leidaEn)}` : 'Leída completa')}</div><div class="pp-d">Esperando su respuesta</div><div class="pp-bs">${resp}</div>`;
    else if (x.estado === 'recordar') h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(`${p.recordada_en ? 'Recordada' : 'Enviada'} ${capCuando(p.recordada_en || p.enviada_en)} · ${capTextoAvance(capAvance(id, p.capsula_id))}`)}</div><div class="pp-d">Pendiente en su app hasta que la lea</div><div class="pp-bs">${b('Recordar', true, 'data-cp-recordar', `capRecordar('${id}')`)}${resp}</div>`;
    else h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(`${p.recordada_en ? 'Recordada' : 'Enviada'} ${capCuando(p.recordada_en || p.enviada_en)} · ${capTextoAvance(capAvance(id, p.capsula_id))}`)}</div><div class="pp-d">Pendiente en su app hasta que la lea</div><div class="pp-bs">${resp}</div>`;
  }
  const conf = capConfusiones(id).slice(0, 2);
  if (conf.length) h += `<div class="pp-d" data-cp-confusion style="color:#B3392F;font-weight:700">Para hablar: ${conf.map(q => `${escapeHtml(q.err)} («${escapeHtml(capTitulo(q.cap))}»)`).join(' · ')}</div>`;
  const lec = _capt.lecturas ? `<div class="tq-sub" data-cp-total>Leídas: ${x.nLeidas} de ${x.total}</div>` : '<div class="tq-sub">No pude leer el centro</div>';
  return `<div class="cp-cel" data-cp="${id}" data-cp-estado="${x.estado}">${h}${lec}</div>`;
}

// ── Acciones ─────────────────────────────────────────────────────────────
const capCliente = async (id) => (_tq.datos && (_tq.datos.filas.find(x => String(x.c.id) === String(id)) || {}).c) || await db.clientes.get(id);
const capNombre = (c) => String((c && c.nombre) || '').trim().split(/\s+/)[0] || '';
// El enlace abre ESA cápsula, ya desplegada, y entra con su nombre (así la
// lectura queda registrada a su nombre).
// El enlace abre la APP (en Android, la instalada; en iPhone, una pantalla
// que dice que la cápsula ya está en Hoy, con opción de leerla ahí mismo).
const CAP_APP = 'https://entrenaconmetodoapp.vercel.app';
const capEnlace = (c, capId, preg) => `${CAP_APP}/?ir=${capEsGuia(capId) ? `guia:${encodeURIComponent(capId.slice(5))}` : `cap:${encodeURIComponent(capId)}`}&n=${encodeURIComponent((c && c.nombre) || '')}${preg ? '&preg=1' : ''}`;
function capAbrirWa(c, texto) {
  const tel = String((c && c.telefono) || '').replace(/\D/g, '');
  if (tel) { window.open(`https://wa.me/${tel}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener'); return true; }
  try { navigator.clipboard.writeText(texto); toast('No tiene teléfono: mensaje copiado'); } catch (e) { /* nada */ }
  return false;
}
// Sin pregunta abierta (lo normal): la cápsula trae sus dos preguntas de
// opción y tú ves en esta columna si quedó alguna confusión, sin leer nada.
function capMensaje(c, capId, pregunta) {
  if (capEsGuia(capId)) {
    return `Hola ${capNombre(c)}, ¿cómo vas? Te dejé en tu app un capítulo de la guía de alimentación para profundizar: «${capTitulo(capId)}» (lo tienes en Hoy).`
      + (pregunta ? `\n\nCuando lo leas, cuéntame: ${pregunta}` : '') + `\n\nSi no te aparece: ${capEnlace(c, capId)}`;
  }
  return pregunta
    ? `Hola ${capNombre(c)}, ¿cómo vas? Te dejé en tu app una cápsula corta que te va a servir: «${capTitulo(capId)}» (la tienes en Hoy).\n\nCuando la leas, cuéntame: ${pregunta}\n\nSi no te aparece: ${capEnlace(c, capId, true)}`
    : `Hola ${capNombre(c)}, ¿cómo vas? Te dejé en tu app una cápsula corta que te va a servir: «${capTitulo(capId)}» (la tienes en Hoy).\n\nSon un par de minutos y al final tiene dos preguntas rápidas para ver si te quedó claro.\n\nSi no te aparece: ${capEnlace(c, capId)}`;
}
// Además del WhatsApp, un aviso en su app: tocarlo abre la app instalada
// directo en la cápsula (un enlace de WhatsApp en iPhone siempre abre el
// navegador, no la app de la pantalla de inicio). Si no tiene los avisos
// activados, no pasa nada: igual la ve en Hoy y en la campanita.
async function capAvisoApp(c, capId, recordar = false) {
  if (typeof mtApiPost !== 'function' || !c) return null;
  const ir = capEsGuia(capId) ? capId : `cap:${capId}`;
  const guia = capEsGuia(capId);
  try {
    const r = await mtApiPost('/api/push-send', {
      user_id: c.mealtracker_id || undefined, name: c.nombre, tipo: 'coach',
      title: recordar ? 'Tu coach te recuerda una lectura' : (guia ? 'Tu coach te dejó un capítulo' : 'Tu coach te dejó una cápsula'),
      body: `«${capTitulo(capId)}» · ${guia ? 'para profundizar, a tu ritmo' : 'son un par de minutos'}. Toca para leerla.`,
      url: `/?ir=${encodeURIComponent(ir)}`,
    });
    return !!(r && r.ok);
  } catch (e) { return null; }
}
const capConPregunta = () => { const k = document.getElementById('cp-con-preg'); return !!(k && k.checked); };
function capRepintar() { _tq.datos = null; _tq.leido = 0; if (_currentView === 'toques') rerenderView(); }

window.capEnviar = async (id) => {
  const c = await capCliente(id);
  const x = capDe(id);
  const opciones = `<optgroup label="Cápsulas">` + capCatalogo().map(k => `<option value="${k.id}"${x.sugerida && x.sugerida.id === k.id ? ' selected' : ''}>${escapeHtml(k.title)}${x.leidas.has(k.id) ? ' · ya la leyó' : ''}</option>`).join('') + `</optgroup>`
    + `<optgroup label="Guía de alimentación · para profundizar">` + CAP_GUIA.map(k => `<option value="${k.id}">${escapeHtml(k.title)}${x.leidas.has(k.id) ? ' · ya lo leyó' : ''}</option>`).join('') + `</optgroup>`;
  const ini = (x.sugerida || capCatalogo()[0] || {}).id;
  openModal(modalShell(`Enviar lectura · ${escapeHtml(c.nombre)}`, `<div data-cp-modal="${id}">
    <label class="block text-sm font-semibold text-slate-700 mb-1">Cápsula o capítulo de la guía</label>
    <select id="cp-cap" class="input w-full" onchange="capCambiar('${id}')">${opciones}</select>
    <label class="flex items-center gap-2 mt-4 text-sm font-semibold text-slate-700"><input type="checkbox" id="cp-con-preg" data-cp-con-preg onchange="capArmar('${id}')"> Incluir una pregunta abierta</label>
    <p class="text-xs text-slate-500 mt-1">Sin ella, la cápsula termina con dos preguntas de opción y aquí ves si quedó alguna confusión. Con ella, te escribe su respuesta y tienes que leerla.</p>
    <div id="cp-preg-caja" hidden><input id="cp-preg" class="input w-full mt-2" value="${escapeHtml(CAP_PREGUNTA[ini] || '¿qué te llevas de la cápsula?')}" oninput="capArmar('${id}')"></div>
    <label class="block text-sm font-semibold text-slate-700 mt-4 mb-1">Mensaje</label>
    <p class="text-xs text-slate-500 mb-1">Funciona mejor si al inicio dices por qué se la mandas, con algo real de su semana: «Vi que esta semana la proteína quedó corta…».</p>
    <textarea id="cp-msj" class="input w-full" rows="7">${escapeHtml(capMensaje(c, ini, ''))}</textarea>
  </div>`, `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button><button class="btn btn-primary" data-cp-confirmar onclick="capConfirmar('${id}')">Enviar por WhatsApp</button>`));
};
window.capCambiar = async (id) => {
  const cap = document.getElementById('cp-cap').value;
  document.getElementById('cp-preg').value = CAP_PREGUNTA[cap] || (capEsGuia(cap) ? '¿qué te llevas del capítulo?' : '¿qué te llevas de la cápsula?');
  await capArmar(id);
};
window.capArmar = async (id) => {
  const c = await capCliente(id);
  const cap = document.getElementById('cp-cap').value, con = capConPregunta(), preg = con ? document.getElementById('cp-preg').value.trim() : '';
  const caja = document.getElementById('cp-preg-caja'); if (caja) caja.hidden = !con;
  document.getElementById('cp-msj').value = capMensaje(c, cap, preg);
};
window.capConfirmar = async (id) => {
  const c = await capCliente(id);
  const cap = document.getElementById('cp-cap').value, preg = capConPregunta() ? document.getElementById('cp-preg').value.trim() : '';
  const texto = document.getElementById('cp-msj').value.trim();
  if (!texto) return toast('Escribe el mensaje');
  try {
    const { error } = await sb.from('capsulas_pedidas').insert({ cliente_id: id, capsula_id: cap, capsula_titulo: capTitulo(cap), pregunta: preg || null, enviada_en: new Date().toISOString() });
    if (error) { if (/capsulas_pedidas|relation|schema cache/i.test(error.message || '')) { _capt.sinTabla = true; toast(`Falta correr ${CAP_SQL} en Supabase`); } else toast('No pude guardarlo'); return; }
  } catch (e) { toast('No pude guardarlo'); return; }
  capAbrirWa(c, texto);
  closeModal();
  const aviso = await capAvisoApp(c, cap);
  toast(`Enviada: ${capTitulo(cap)}${aviso ? ' · le llegó el aviso a su app' : aviso === false ? ' · no tiene avisos activados (la ve en Hoy)' : ''}`);
  capRepintar();
};
window.capRecordar = async (id) => {
  const x = capDe(id), p = x.p;
  if (!p) return;
  const c = await capCliente(id);
  const texto = `Hola ${capNombre(c)}, ¿alcanzaste a ver ${capEsGuia(p.capsula_id) ? 'el capítulo' : 'la cápsula'} «${p.capsula_titulo || capTitulo(p.capsula_id)}»? ${capEsGuia(p.capsula_id) ? 'Es para profundizar, a tu ritmo' : 'Son un par de minutos'}:\n${capEnlace(c, p.capsula_id, !!p.pregunta)}` + (p.pregunta ? `\n\nCuando la leas, cuéntame: ${p.pregunta}` : '');
  try {
    const { error } = await sb.from('capsulas_pedidas').update({ recordada_en: new Date().toISOString() }).eq('id', p.id);
    if (error) { toast('No pude guardarlo'); return; }
  } catch (e) { toast('No pude guardarlo'); return; }
  capAbrirWa(c, texto);
  const aviso = await capAvisoApp(c, p.capsula_id, true);
  toast(`Recordatorio enviado${aviso ? ' · le llegó el aviso a su app' : ''}`);
  capRepintar();
};
window.capRespondio = async (id) => {
  const x = capDe(id), p = x.p;
  if (!p) return;
  const c = await capCliente(id);
  openModal(modalShell(`Te respondió · ${escapeHtml(c.nombre)}`, `<div data-cp-resp-modal="${id}">
    <p class="text-sm text-slate-600 mb-2"><b>${escapeHtml(p.capsula_titulo || capTitulo(p.capsula_id))}</b>${p.pregunta ? ` · ${escapeHtml(p.pregunta)}` : ''}</p>
    <label class="block text-sm font-semibold text-slate-700 mb-1">Lo que te dijo (opcional)</label>
    <textarea id="cp-respuesta" class="input w-full" rows="3" placeholder="Ej.: Voy a sumar huevo al desayuno"></textarea>
  </div>`, `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button><button class="btn btn-primary" data-cp-guardar-resp onclick="capGuardarResp('${id}','${p.id}')">Guardar</button>`));
};
window.capGuardarResp = async (id, filaId) => {
  const r = (document.getElementById('cp-respuesta').value || '').trim();
  try {
    const { error } = await sb.from('capsulas_pedidas').update({ respondio_en: new Date().toISOString(), respuesta: r || null }).eq('id', filaId);
    if (error) { toast('No pude guardarlo'); return; }
  } catch (e) { toast('No pude guardarlo'); return; }
  closeModal();
  toast('Listo: respondió');
  capRepintar();
};

(function () {
  const s = document.createElement('style');
  s.textContent = `
  .tq-tabla td[data-tq="capsulas"]{min-width:190px;vertical-align:top}
  .cp-cel .pp-h{margin-bottom:3px}
  .cp-cel .tq-sub{margin-top:5px}`;
  document.head.appendChild(s);
})();
