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
// En el orden del centro: Nutrición, Entrenamiento y Bienestar general (la
// sugerida es la primera que no ha leído en ese orden).
const CAP_ORDEN_CAT = ['Nutrición', 'Entrenamiento', 'Bienestar general'];
const capRangoCat = (c) => { const i = CAP_ORDEN_CAT.indexOf(c); return i < 0 ? 2 : i; };
const capCatalogo = () => (typeof CENTRO_CAPSULAS !== 'undefined' ? CENTRO_CAPSULAS : [])
  .map((x, i) => [x, i]).sort((a, b) => capRangoCat(a[0].cat) - capRangoCat(b[0].cat) || a[1] - b[1]).map(x => x[0]);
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
// ── Sugerencia según su semana ──────────────────────────────────────────
// Cada señal de su semana apunta a cápsulas que la explican. Nunca sugiere
// una que ya leyó ni una que ya le recomendaste; la excepción es que la misma
// señal siga activa 3 semanas o más después de recomendársela por ese motivo:
// entonces te la propone de nuevo y te dice por qué.
const CAP_POR_SENAL = {
  proteina: ['nut-07-cada-macro'],
  registro: ['nut-09-comer-sin-pesar', 'nut-22-comer-fuera'],
  kcal_alta: ['nut-23-hambre-saciedad'],
  falto: ['ent-21-poco-tiempo', 'bie-27-semana-mala'],
  igual: ['ent-04-subir-peso', 'ent-12-fases-repeticion'],
  esfuerzo_bajo: ['ent-04-subir-peso'],
  molestia: ['ent-13-dolor-bueno-malo'],
};
const CAP_VOLVER_DIAS = 21;
const capPctTxt = (x) => `${Math.round(x * 100)} %`;
// Las señales de su semana (lo que ya se leyó para la fila de Toques).
function capSenales(clienteId) {
  const out = [], hoy = fmt.hoy();
  const lunes = typeof tqLunes === 'function' ? tqLunes(hoy) : hoy;
  const S = typeof _tp !== 'undefined' && _tp.S ? _tp.S[`${clienteId}|${lunes}`] : null;
  const K = S && S.K, F = S && S.F;
  const mp = K && K.macros && K.macros.p, mk = K && K.macros && K.macros.kcal;
  if (mp && mp.reg != null && mp.reg < 0.8) out.push({ k: 'proteina', area: 'comida', txt: `Proteína ${capPctTxt(mp.reg)} esta semana` });
  if (K && K.base >= 3 && K.dias / K.base < 0.6) out.push({ k: 'registro', area: 'comida', txt: `Registró ${K.dias} de ${K.base} días` });
  if (mk && mk.reg != null && mk.reg > 1.15) out.push({ k: 'kcal_alta', area: 'comida', txt: `Come ${capPctTxt(mk.reg)} de su meta` });
  if (F && F.faltaron && F.faltaron.length) out.push({ k: 'falto', area: 'entreno', txt: `Faltó a ${F.faltaron.length} entreno${F.faltaron.length === 1 ? '' : 's'} esta semana` });
  const iguales = S && Array.isArray(S.sobre) ? S.sobre.filter(x => x.tipo === 'igual').length : 0;
  if (iguales >= 2) out.push({ k: 'igual', area: 'entreno', txt: `${iguales} ejercicios igual que la vez anterior` });
  if (S && S.rpe && S.rpe.prom != null && S.rpe.prom <= 5) out.push({ k: 'esfuerzo_bajo', area: 'entreno', txt: `Esfuerzo promedio ${String(Math.round(S.rpe.prom * 10) / 10).replace('.', ',')}` });
  const anot = (typeof _tq !== 'undefined' && _tq.crudo && _tq.crudo.anot) || [];
  if (anot.some(x => String(x.cliente_id) === String(clienteId) && x.tipo === 'salud' && tqEntre(String(x.fecha).slice(0, 10), hoy) <= 14)) out.push({ k: 'molestia', area: 'entreno', txt: 'Anotaste una molestia' });
  return out;
}
// Lo que te sugiere, en orden: primero lo que explica su semana, después el
// orden del centro. [{ cap (catálogo), porque, motivo, volver }]
function capSugerencias(clienteId) {
  const hoy = fmt.hoy(), leidas = capLeidas(clienteId);
  const suyos = _capt.pedidos.filter(p => String(p.cliente_id) === String(clienteId));
  const enviada = (id) => suyos.filter(p => p.capsula_id === id).sort((a, b) => String(b.enviada_en).localeCompare(String(a.enviada_en)))[0] || null;
  const cat = new Map(capCatalogo().map(x => [x.id, x]));
  const out = [], vistas = new Set();
  capSenales(clienteId).forEach(se => {
    for (const id of (CAP_POR_SENAL[se.k] || [])) {
      const cap = cat.get(id);
      if (!cap || vistas.has(id) || leidas.has(id)) continue;
      const p = enviada(id);
      if (p) {
        const dias = tqEntre(capDia(p.enviada_en), hoy);
        if (p.motivo === se.k && dias >= CAP_VOLVER_DIAS) {
          vistas.add(id);
          out.push({ cap, motivo: se.k, volver: true, porque: `Volver a recomendar · sigue: ${se.txt.charAt(0).toLowerCase()}${se.txt.slice(1)} (se la recomendaste hace ${Math.round(dias / 7)} semanas)` });
          break;
        }
        continue;
      }
      vistas.add(id);
      out.push({ cap, motivo: se.k, porque: se.txt });
      break;
    }
  });
  const enviadas = new Set(suyos.map(p => p.capsula_id));
  capCatalogo().forEach(x => { if (!vistas.has(x.id) && !leidas.has(x.id) && !enviadas.has(x.id)) { vistas.add(x.id); out.push({ cap: x, motivo: null, porque: null }); } });
  return out;
}

// En qué va con las cápsulas: la última que le enviaste, o la que sugiero.
function capDe(clienteId) {
  const hoy = fmt.hoy(), leidas = capLeidas(clienteId);
  const suyos = _capt.pedidos.filter(p => String(p.cliente_id) === String(clienteId)).sort((a, b) => String(b.enviada_en).localeCompare(String(a.enviada_en)));
  const ult = suyos[0] || null;
  const total = capCatalogo().length, nLeidas = capCatalogo().filter(x => leidas.has(x.id)).length;
  const sugs = capSugerencias(clienteId);
  const sugerida = sugs[0] ? sugs[0].cap : null;
  const base = { total, nLeidas, sugerida, leidas, sugs, porque: sugs[0] ? sugs[0].porque : null, motivo: sugs[0] ? sugs[0].motivo : null };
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
  // El porqué de la sugerida (lo que pasó en su semana).
  const porque = x.porque ? `<div class="pp-h"><span class="cp-porque" data-cp-porque>${escapeHtml(x.porque)}</span></div>` : '';
  // Aunque tenga una sin leer, puedes dejarle otra: la sugerida va debajo.
  const otra = x.sugerida ? `<div class="pp-d cp-otra" data-cp-otra>Sugerida: <b>${escapeHtml(x.sugerida.title)}</b></div>${porque}<div class="pp-bs">${enviar('Dejar otra')}</div>` : '';
  let h = '';
  if (x.estado === 'todas') h = `<div class="pp-h">${et('Leyó todas')}</div>`;
  else if (x.estado === 'sugerida') h = `<div class="pp-h"><b>${escapeHtml(x.sugerida.title)}</b></div><div class="pp-h">${et('Sugerida')}</div>${porque}<div class="pp-bs">${enviar('Dejar en su app')}</div>`;
  else {
    const p = x.p, titulo = escapeHtml(p.capsula_titulo || capTitulo(p.capsula_id));
    if (x.estado === 'respondio') h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(`Respondió${p.respondio_app ? ' en su app' : ''} · ${capCuando(p.respondio_en)}`)}</div>${p.por_su_cuenta ? '<div class="pp-d">La leyó por su cuenta</div>' : ''}${p.respuesta ? `<div class="pp-d">«${escapeHtml(p.respuesta)}»</div>` : ''}${otra}`;
    else if (x.estado === 'leida' && !p.pregunta) {
      const qs = capQuiz(id).filter(q => q.cap === p.capsula_id), bien = qs.filter(q => q.bien).length;
      h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(x.leidaEn ? `Leída completa · ${capCuando(x.leidaEn)}` : 'Leída completa')}</div>`
        + (qs.length ? `<div class="pp-d" data-cp-quiz>Preguntas: ${bien} de ${qs.length} bien</div>` : '')
        + otra;
    }
    else if (x.estado === 'leida') h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(x.leidaEn ? `Leída completa · ${capCuando(x.leidaEn)}` : 'Leída completa')}</div><div class="pp-d">Esperando su respuesta</div><div class="pp-bs">${resp}</div>${otra}`;
    else if (x.estado === 'recordar') h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(`${p.recordada_en ? 'Recordada' : 'Enviada'} ${capCuando(p.recordada_en || p.enviada_en)} · ${capTextoAvance(capAvance(id, p.capsula_id))}`)}</div><div class="pp-d">Pendiente en su app hasta que la lea${p.recordatorio_auto_en ? ' · ya le llegó el recordatorio' : ''}</div><div class="pp-bs">${p.recordatorio_auto_en ? '' : b('Recordar', false, 'data-cp-recordar', `capRecordar('${id}')`)}${resp}</div>${otra}`;
    else h = `<div class="pp-h"><b>${titulo}</b></div><div class="pp-h">${et(`${p.recordada_en ? 'Recordada' : 'Enviada'} ${capCuando(p.recordada_en || p.enviada_en)} · ${capTextoAvance(capAvance(id, p.capsula_id))}`)}</div><div class="pp-d">Pendiente en su app hasta que la lea</div><div class="pp-bs">${resp}</div>${otra}`;
  }
  // Lo que hizo al terminar la cápsula (desde su app): su compromiso y su duda.
  h += capAccionesHTML(id);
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
const capConPregunta = () => { const k = document.getElementById('cp-con-preg'); return !!(k && k.checked); };
function capRepintar() { _tq.datos = null; _tq.leido = 0; if (_currentView === 'toques') rerenderView(); }

// ── Dejar una lectura en su app ──────────────────────────────────────────
// Sin WhatsApp: queda en su Hoy y le llega el aviso al teléfono (si no apagó
// los avisos de su coach). «Copiar mensaje» la deja igual en su app, sin el
// aviso, y te copia el texto para que se lo escribas tú.
const _capm = { id: null, cap: null };
function capOpcionesHTML(id, sel) {
  const x = capDe(id);
  const sugs = (x.sugs || []).filter(s => s.porque);
  const yaSug = new Set(sugs.map(s => s.cap.id));
  const pend = new Set(_capt.pedidos.filter(p => String(p.cliente_id) === String(id) && !p.respondio_en && !x.leidas.has(p.capsula_id)).map(p => p.capsula_id));
  const op = (cid, titulo, tag, cls) => `<div class="cp-op${cid === sel ? ' on' : ''}" data-cp-op="${escapeHtml(cid)}" onclick="capElegir('${id}','${escapeHtml(cid)}')"><span>${escapeHtml(titulo)}</span>${tag ? `<span class="cp-tag${cls ? ' ' + cls : ''}">${escapeHtml(tag)}</span>` : ''}</div>`;
  return sugs.map((s, k) => op(s.cap.id, s.cap.title, k === 0 ? `Sugerida · ${s.porque}` : s.porque, k === 0 ? 's' : ''))
    + capCatalogo().filter(c => !yaSug.has(c.id)).map(c => op(c.id, c.title, x.leidas.has(c.id) ? 'Ya la leyó' : pend.has(c.id) ? 'Sin leer' : '', ''))
    + CAP_GUIA.map(c => op(c.id, c.title, x.leidas.has(c.id) ? 'Ya lo leyó' : 'Guía', ''));
}
function capMensajeCorto(porque) {
  if (!porque || /^Volver a recomendar/.test(porque)) return 'Esta es cortita y te va a servir.';
  return `Vi esto en tu semana: ${porque.charAt(0).toLowerCase()}${porque.slice(1)}. Esta es cortita y te va a servir.`;
}
window.capEnviar = async (id) => {
  const c = await capCliente(id);
  const x = capDe(id);
  const ini = (x.sugerida || capCatalogo()[0] || {}).id;
  _capm.id = id; _capm.cap = ini;
  const pend = _capt.pedidos.filter(p => String(p.cliente_id) === String(id) && !p.respondio_en && !x.leidas.has(p.capsula_id)).length;
  openModal(modalShell(`Dejar lectura · ${escapeHtml(c.nombre)}`, `<div data-cp-modal="${id}">
    <label class="block text-sm font-semibold text-slate-700 mb-1">Elige la lectura</label>
    <div class="cp-lista" id="cp-lista">${capOpcionesHTML(id, ini)}</div>
    ${pend ? `<p class="text-sm text-slate-600 mt-3" data-cp-pend style="background:#F3F1EB;border-radius:10px;padding:8px 10px"><b>Tiene ${pend} sin leer.</b> No te bloquea: la nueva se suma en su app y la otra sigue ahí.</p>` : ''}
    <label class="block text-sm font-semibold text-slate-700 mt-4 mb-1">Mensaje que verá con la lectura (opcional)</label>
    <textarea id="cp-msj" class="input w-full" rows="3" placeholder="Escríbelo tú, o déjalo vacío: le llega solo la lectura."></textarea>
    <button type="button" id="cp-idea" data-cp-idea onclick="capUsarIdea()" style="display:block;margin-top:6px;border:0;background:none;padding:4px 0;font:inherit;font-size:14px;color:#2F6CC4;text-align:left;cursor:pointer">Usar esta idea: <span>${escapeHtml(capMensajeCorto(x.porque))}</span></button>
    <p class="text-xs text-slate-500 mt-3">«Dejar en su app»: le aparece en Hoy y le llega el aviso. «Copiar mensaje»: también queda en su app, sin el aviso, y te copia el texto para que se lo escribas tú.</p>
  </div>`, `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button><button class="btn btn-secondary" data-cp-copiar onclick="capConfirmar('${id}','copiar')">Copiar mensaje</button><button class="btn btn-primary" data-cp-confirmar onclick="capConfirmar('${id}','app')">Dejar en su app</button>`));
};
window.capElegir = (id, cap) => {
  _capm.cap = cap;
  document.querySelectorAll('#cp-lista [data-cp-op]').forEach(el => el.classList.toggle('on', el.dataset.cpOp === cap));
  const sug = (capDe(id).sugs || []).find(s => s.cap.id === cap);
  const t = document.querySelector('#cp-idea span'); if (t) t.textContent = capMensajeCorto(sug && sug.porque);
};
// Lo que sale en tu nombre lo escribes tú: la idea solo entra si la tocas.
window.capUsarIdea = () => { const i = document.querySelector('#cp-idea span'), t = document.getElementById('cp-msj'); if (i && t) { t.value = i.textContent; t.focus(); } };
window.capCambiar = (id) => capElegir(id, (document.getElementById('cp-cap') || {}).value || _capm.cap);
window.capArmar = (id) => {
  const caja = document.getElementById('cp-preg-caja'); if (caja) caja.hidden = !capConPregunta();
};
// Avisar a su teléfono (la misma tubería del push manual del coach).
async function capAviso(c, title, body) {
  if (typeof mtApiPost !== 'function') return false;
  try {
    const mtId = typeof resolverMealtrackerId === 'function' ? await resolverMealtrackerId(c).catch(() => null) : null;
    const r = await mtApiPost('/api/push-send', { user_id: mtId || undefined, name: c.nombre, tipo: 'coach', title, body: String(body || '').slice(0, 180), url: '/?ir=dash' });
    return !!(r && r.ok && (r.sent == null || r.sent > 0));
  } catch (e) { return false; }
}
// Guarda la lectura pedida. Sin las columnas nuevas todavía, guarda lo de
// siempre (no se pierde nada).
async function capGuardarPedido(fila) {
  let { error } = await sb.from('capsulas_pedidas').insert(fila);
  if (error && /mensaje|motivo|fuera_app|column/i.test(error.message || '')) {
    const { mensaje, motivo, fuera_app, ...base } = fila;
    ({ error } = await sb.from('capsulas_pedidas').insert(base));
  }
  if (error) {
    if (/capsulas_pedidas|relation|schema cache/i.test(error.message || '')) { _capt.sinTabla = true; toast(`Falta correr ${CAP_SQL} en Supabase`); }
    else toast('No pude guardarlo');
    return false;
  }
  return true;
}
// Dejar una lectura (también la usa «Recomendé una cápsula» de las celdas).
//   enApp: false → la recomendaste por tu WhatsApp; queda registrada para no
//   volver a sugerírtela, pero no sale en su app.
window.capDejar = async (id, cap, { mensaje = '', pregunta = '', motivo = null, enApp = true, avisar = true } = {}) => {
  const c = await capCliente(id);
  const ok = await capGuardarPedido({ cliente_id: id, capsula_id: cap, capsula_titulo: capTitulo(cap), pregunta: pregunta || null, mensaje: mensaje || null, motivo: motivo || null, fuera_app: enApp ? null : true, enviada_en: new Date().toISOString() });
  if (!ok) return { ok: false };
  let aviso = false;
  if (enApp && avisar) aviso = await capAviso(c, 'Tu coach te dejó una lectura', `«${capTitulo(cap)}»${mensaje ? ` · ${mensaje}` : ''}`);
  return { ok: true, aviso, c };
};
window.capConfirmar = async (id, modo = 'app') => {
  const cap = _capm.cap || (document.getElementById('cp-cap') || {}).value;
  if (!cap) return toast('Elige una lectura');
  const preg = capConPregunta() ? (document.getElementById('cp-preg').value || '').trim() : '';
  const msj = ((document.getElementById('cp-msj') || {}).value || '').trim();
  const sug = (capDe(id).sugs || []).find(s => s.cap.id === cap);
  const r = await capDejar(id, cap, { mensaje: msj, pregunta: preg, motivo: sug ? sug.motivo : null, avisar: modo === 'app' });
  if (!r.ok) return;
  if (modo === 'copiar') {
    const texto = `Hola ${capNombre(r.c)}, ${msj ? msj.charAt(0).toLowerCase() + msj.slice(1) : '¿cómo vas?'}\nTe dejé en tu app «${capTitulo(cap)}» (la tienes en Hoy).\n${capEnlace(r.c, cap, !!preg)}${preg ? `\n\nCuando la leas, cuéntame: ${preg}` : ''}`;
    try { await navigator.clipboard.writeText(texto); } catch (e) { /* sin portapapeles */ }
  }
  closeModal();
  toast(modo === 'copiar' ? `Copiado. «${capTitulo(cap)}» quedó en su app` : `«${capTitulo(cap)}» quedó en su app${r.aviso ? ' y le llegó el aviso' : ' (el aviso no salió: la verá al abrir la app)'}`);
  capRepintar();
};
window.capRecordar = async (id) => {
  const x = capDe(id), p = x.p;
  if (!p) return;
  const c = await capCliente(id);
  try {
    const { error } = await sb.from('capsulas_pedidas').update({ recordada_en: new Date().toISOString() }).eq('id', p.id);
    if (error) { toast('No pude guardarlo'); return; }
  } catch (e) { toast('No pude guardarlo'); return; }
  const aviso = await capAviso(c, 'Te recuerdo una lectura', `«${p.capsula_titulo || capTitulo(p.capsula_id)}» sigue en tu Hoy. Son un par de minutos.`);
  toast(aviso ? 'Recordatorio enviado a su app' : 'Guardado (el aviso no salió: la verá al abrir la app)');
  capRepintar();
};
// ── «Lo voy a hacer» y «Tengo una duda» (últimas 3 semanas) ─────────────
function capAccionesDe(id) {
  const desde = evtSumarDias(fmt.hoy(), -21);
  const de = _capt.pedidos.filter(p => String(p.cliente_id) === String(id));
  const comp = de.filter(p => p.compromiso && capDia(p.compromiso_en) >= desde).sort((a, b) => String(b.compromiso_en).localeCompare(String(a.compromiso_en)));
  const dudas = de.filter(p => p.duda && capDia(p.duda_en) >= desde).sort((a, b) => String(b.duda_en).localeCompare(String(a.duda_en)));
  return { comp, dudas };
}
// La duda queda respondida cuando marcas «Resolví su duda» en esa área (o le respondes desde aquí).
function capDudaRespondida(id, p) {
  const mk = (typeof _tq !== 'undefined' && _tq.crudo && _tq.crudo.mk) || [];
  return mk.some(x => String(x.cliente_id) === String(id) && (x.motivos || []).includes('Resolví su duda') && String(x.created_at || x.fecha) >= String(p.duda_en).slice(0, 10));
}
function capAccionesHTML(id) {
  const { comp, dudas } = capAccionesDe(id);
  let h = '';
  const c0 = comp[0];
  if (c0) h += `<div class="pp-d cp-acc" data-cp-compromiso><span class="cp-tag cp-ok">Se comprometió</span> «${escapeHtml(c0.compromiso)}» <span class="tq-sub">· ${capCuando(c0.compromiso_en)} · ${escapeHtml(c0.capsula_titulo || capTitulo(c0.capsula_id))}</span></div>`;
  const d0 = dudas[0];
  if (d0) {
    const lista = capDudaRespondida(id, d0);
    h += `<div class="pp-d cp-acc" data-cp-duda><span class="cp-tag ${lista ? '' : 'cp-warn'}">${lista ? 'Duda respondida' : 'No le quedó claro'}</span> «${escapeHtml(String(d0.duda).replace(/^No me quedó claro:\s*/, ''))}» <span class="tq-sub">· ${capCuando(d0.duda_en)}</span></div>`
      + (lista ? '' : `<div class="pp-bs"><button type="button" class="pp-b o" data-cp-resp-duda onclick="capResponderDuda('${id}','${d0.id}')">Responder</button></div>`);
  }
  return h;
}
window.capResponderDuda = async (id, filaId) => {
  const p = _capt.pedidos.find(x => String(x.id) === String(filaId));
  const c = await capCliente(id);
  if (!p) return;
  openModal(modalShell(`Su duda · ${escapeHtml(c.nombre)}`, `<div data-cp-duda-modal>
    <p class="text-sm text-slate-600 mb-2"><b>${escapeHtml(p.capsula_titulo || capTitulo(p.capsula_id))}</b> · «${escapeHtml(p.duda)}»</p>
    <label class="block text-sm font-semibold text-slate-700 mb-1">Tu respuesta (le llega a su app)</label>
    <textarea id="cp-duda-resp" class="input w-full" rows="4"></textarea>
    <p class="text-xs text-slate-500 mt-2">Si ya le respondiste por WhatsApp, deja el campo vacío y toca «Ya le respondí».</p>
  </div>`, `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button><button class="btn btn-primary" data-cp-duda-ok onclick="capDudaGuardar('${id}','${filaId}')">Ya le respondí</button>`));
};
window.capDudaGuardar = async (id, filaId) => {
  const txt = ((document.getElementById('cp-duda-resp') || {}).value || '').trim();
  const c = await capCliente(id);
  const p = _capt.pedidos.find(x => String(x.id) === String(filaId)) || {};
  let aviso = false;
  if (txt) aviso = await capAviso(c, 'Tu coach respondió tu duda', `«${p.capsula_titulo || capTitulo(p.capsula_id)}»: ${txt}`);
  try { await sb.from('toques_marcas').insert({ cliente_id: id, fecha: fmt.hoy(), area: 'aprende', motivos: ['Resolví su duda'], capsula_id: p.capsula_id || null }); } catch (e) { /* sin tabla: queda el aviso */ }
  if (typeof segRegistrar === 'function' && txt) await segRegistrar(id, { origen: 'nota', titulo: 'Respuesta a su duda de la cápsula', texto: txt }).catch(() => {});
  closeModal();
  toast(txt ? (aviso ? 'Le llegó tu respuesta a su app' : 'Guardado (el aviso no salió: lo verá al abrir la app)') : 'Listo: duda respondida');
  capRepintar();
};

// ── Qué cápsulas cambian conductas (tablero de Aprendizaje) ──────────────
// Por cápsula: cuántos la leyeron, cuántos se comprometieron con su paso y
// cuántos tuvieron dudas (de los clientes activos).
async function capEfectividadHTML() {
  try {
    if (!_capt.pedidos.length || !_capt.lecturas) {
      const clientes = (await db.clientes.list()).filter(c => String(c.estado || 'activo').toLowerCase() === 'activo');
      await capCargar(clientes);
    }
  } catch (e) { return ''; }
  const clientes = (await db.clientes.list()).filter(c => String(c.estado || 'activo').toLowerCase() === 'activo');
  const filas = capCatalogo().map(k => {
    const leidas = clientes.filter(c => capLeidas(c.id).has(k.id)).length;
    const peds = _capt.pedidos.filter(p => p.capsula_id === k.id);
    const comp = new Set(peds.filter(p => p.compromiso).map(p => String(p.cliente_id))).size;
    const dudas = new Set(peds.filter(p => p.duda).map(p => String(p.cliente_id))).size;
    return { k, leidas, comp, dudas };
  }).filter(f => f.leidas || f.comp || f.dudas).sort((a, b) => b.comp - a.comp || b.leidas - a.leidas);
  if (!filas.length) return '';
  const pct = (a, b) => (b ? `${Math.round(a / b * 100)} %` : '—');
  return `<div class="card mt-4" data-cp-efectividad><h3 class="font-bold text-slate-900 mb-1">Qué cápsulas cambian conductas</h3>
    <p class="text-xs text-slate-500 mb-3">De tus clientes activos: cuántos la leyeron, cuántos tocaron «Lo voy a hacer» con su paso de la semana y cuántos te dejaron una duda. Una que se lee mucho y nadie se compromete, conviene reescribirla.</p>
    <table class="lis-tabla"><thead><tr><th>Cápsula</th><th>Leídas</th><th>Se comprometen</th><th>Dudas</th></tr></thead><tbody>
    ${filas.map(f => `<tr data-cp-ef="${escapeHtml(f.k.id)}"><td>${escapeHtml(f.k.title)}</td><td>${f.leidas}</td><td><b>${f.comp}</b> <span class="tq-sub">${pct(f.comp, f.leidas)}</span></td><td>${f.dudas}</td></tr>`).join('')}
    </tbody></table></div>`;
}
if (typeof routes !== 'undefined' && typeof routes.aprendizaje === 'function') {
  const apBase = routes.aprendizaje;
  routes.aprendizaje = async function () {
    const r = await apBase.apply(this, arguments);
    try { const h = await capEfectividadHTML(); if (h && typeof _currentView !== 'undefined' && _currentView === 'aprendizaje') view.insertAdjacentHTML('beforeend', h); } catch (e) { console.warn('efectividad', e); }
    return r;
  };
}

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
  .cp-cel .pp-h{margin-bottom:3px}
  .cp-cel .tq-sub{margin-top:5px}
  .cp-porque{display:inline-block;font-size:12px;font-weight:700;background:#FBEFD9;color:#8A4A12;padding:2px 8px;border-radius:999px;line-height:1.35}
  .cp-otra{margin-top:8px;padding-top:6px;border-top:1px dashed #E2DFD8}
  .cp-lista{border:1px solid #E2DFD8;border-radius:10px;max-height:260px;overflow:auto}
  .cp-op{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #EFECE4;cursor:pointer;font-size:14px}
  .cp-op:last-child{border-bottom:none}
  .cp-op.on{background:#FFF8E1;font-weight:800}
  .cp-tag{font-size:11.5px;font-weight:800;padding:2px 8px;border-radius:999px;white-space:nowrap;background:#EFECE4;color:#6E6A63}
  .cp-tag.s{background:#F2C94C;color:#1F1F1F}
  .cp-tag.cp-ok{background:#E3F1E7;color:#1F6A3E}
  .cp-tag.cp-warn{background:#FBEBDD;color:#8A4B14}
  .cp-acc{margin-top:6px;line-height:1.45}`;
  document.head.appendChild(s);
})();
