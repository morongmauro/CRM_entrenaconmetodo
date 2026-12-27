// =====================================================
// CRM EntrenaConMétodo · App principal
// =====================================================

// ── Red de seguridad del arranque ───────────────────────────────────────
// Si algo revienta antes de pintar (la librería de Supabase que no bajó
// porque el CDN está bloqueado en esa red de datos, un error de sintaxis tras
// un deploy), la pantalla se quedaba en "Cargando…" para siempre y no había
// forma de saber por qué. Ahora el fallo se ve, con su motivo y un botón de
// reintentar.
function pantallaArranqueRota(titulo, detalle) {
  const boot = document.getElementById('boot-screen');
  if (!boot) return;
  boot.classList.remove('hidden');
  boot.innerHTML = `
    <div class="card max-w-md text-center">
      <h2 class="font-bold text-lg mb-2">${titulo}</h2>
      <p class="text-sm text-slate-600 mb-3">${detalle}</p>
      <button class="btn btn-primary" onclick="location.reload()">Reintentar</button>
    </div>`;
}
window.addEventListener('error', (e) => {
  const boot = document.getElementById('boot-screen');
  if (boot && !boot.classList.contains('hidden') && boot.textContent.includes('Cargando')) {
    pantallaArranqueRota('No pude arrancar el CRM',
      'Error: ' + ((e.error && e.error.message) || e.message || 'desconocido'));
  }
});

if (!window.supabase || typeof window.supabase.createClient !== 'function') {
  pantallaArranqueRota('Falta cargar una librería',
    'No se pudo descargar Supabase. Suele ser la red (wifi con portal cautivo, datos móviles con bloqueo o modo ahorro de datos). Conéctate a otra red y reintenta.');
  throw new Error('supabase-js no disponible');
}

// ── Cliente de Supabase ─────────────────────────────────────────────────
// El `lock` propio no es un capricho. Por defecto supabase-js usa
// navigator.locks para que dos pestañas no refresquen el token a la vez; en
// Safari de iOS (y en la app instalada en el inicio) ese candado se queda
// tomado cuando una pestaña se congela al pasar a segundo plano, y entonces
// signInWithPassword NO responde nunca: es exactamente el "loading y de ahí
// no pasa" del teléfono. Aquí solo hay un coach en una pestaña, así que
// serializar con una promesa en memoria es suficiente y no se puede colgar.
let _authLock = Promise.resolve();
// ── La misma consulta, una sola vez ─────────────────────────────────────
// Al abrir un cliente en Seguimiento, sus tarjetas pedían 234 lecturas y más
// de la mitad eran la misma (sus ciclos, 12 veces). Aquí, a nivel de red: dos
// lecturas iguales al mismo tiempo comparten la respuesta, y lo leído hace
// menos de 15 s no se vuelve a pedir. Cualquier escritura (aquí o por /api)
// borra la memoria, así que después de guardar siempre se lee de nuevo.
const LECTURA_VIGENTE_MS = 15000;
const _lecturas = new Map();
window.olvidarLecturas = () => _lecturas.clear();
const _fetchBase = window.fetch.bind(window);
const metodoDe = (u, o) => String((o && o.method) || (u && u.method) || 'GET').toUpperCase();
window.fetch = (u, o) => {
  const m = metodoDe(u, o);
  if (m === 'GET' || m === 'HEAD') return _fetchBase(u, o);
  _lecturas.clear();
  return _fetchBase(u, o).finally(() => _lecturas.clear());
};
async function fetchLecturas(u, o) {
  const url = typeof u === 'string' ? u : (u && u.url) || String(u);
  if (metodoDe(u, o) !== 'GET' || !url.includes('/rest/v1/') || url.includes('/rpc/')) return window.fetch(u, o);
  const h = new Headers((o && o.headers) || (u && u.headers) || {});
  const k = [url, h.get('range'), h.get('accept'), h.get('prefer'), h.get('authorization')].join('|');
  let x = _lecturas.get(k);
  if (!x || Date.now() - x.en > LECTURA_VIGENTE_MS) {
    // Sin la señal de cancelar de quien pregunta primero: la respuesta es de todos.
    const { signal, ...op } = o || {};
    x = { en: Date.now(), p: _fetchBase(u, op).then(async r => ({ ok: r.ok, status: r.status, statusText: r.statusText, headers: [...r.headers.entries()], cuerpo: await r.text() })) };
    _lecturas.set(k, x);
    const quitar = () => { if (_lecturas.get(k) === x) _lecturas.delete(k); };
    x.p.then(r => { if (!r.ok) quitar(); }, quitar);
    if (_lecturas.size > 400) _lecturas.delete(_lecturas.keys().next().value);
  }
  const r = await x.p;
  return new Response([204, 205, 304].includes(r.status) ? null : r.cuerpo, { status: r.status, statusText: r.statusText, headers: r.headers.filter(([n]) => !/^content-(encoding|length)$/i.test(n)) });
}
const sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY, {
  global: { fetch: fetchLecturas },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    lock: (_nombre, _espera, fn) => {
      const siguiente = _authLock.then(fn, fn);
      _authLock = siguiente.then(() => {}, () => {});
      return siguiente;
    },
  },
});

// Cualquier llamada de red puede quedarse colgada en un celular con mala
// señal: sin tope, la pantalla se queda en "Cargando…" para siempre. Con tope
// falla, se ve el error y se puede reintentar.
function conTiempoLimite(promesa, ms, queEs = 'La conexión') {
  return Promise.race([
    promesa,
    new Promise((_, rechazar) =>
      setTimeout(() => rechazar(new Error(`${queEs} tardó demasiado. Revisa tu conexión e inténtalo otra vez.`)), ms)),
  ]);
}

// ===== Cliente Supabase secundario: Mealtracker externo =====
// Las credenciales pueden venir de config.js (window.MEALTRACKER_URL/KEY)
// o del panel de Ajustes (_settings.mealtracker_url/_key). config.js tiene prioridad.
let _mtClient = null;
let _mtClientKey = null;
let _mtUsersCache = null;
let _mtUsersCacheTime = 0;
let _mtLecturaBloqueada = false;   // el camino directo no devolvió nada (ver mtMotivoSinDatos)

// --- Modo seguro (recomendado): API de coach del Mealtracker ---
// El CRM se autentica con la contraseña del dashboard de coach
// (COACH_PASSWORD) contra /api/coach-auth y lee vía /api/coach-data.
// Así la anon key deja de ser necesaria y se puede activar RLS en user_data.
function mtApiBase() {
  const url = (_settings?.mealtracker_app_url || '').trim().replace(/\/+$/, '');
  const pass = _settings?.mealtracker_coach_password || '';
  return (url && pass) ? { url, pass } : null;
}

async function mtApiToken(force = false) {
  const cfg = mtApiBase();
  if (!cfg) return null;
  if (!force) {
    try {
      const saved = JSON.parse(localStorage.getItem('mt_coach_token') || 'null');
      if (saved && saved.url === cfg.url && saved.expiresAt > Date.now() + 60000) return saved.token;
    } catch (e) { /* token corrupto, re-login */ }
  }
  try {
    const r = await fetch(`${cfg.url}/api/coach-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: cfg.pass }),
    });
    if (!r.ok) return null;
    const d = await r.json();
    localStorage.setItem('mt_coach_token', JSON.stringify({ token: d.token, expiresAt: d.expiresAt, url: cfg.url }));
    return d.token;
  } catch (e) { return null; }
}

// Las lecturas pesadas de la app (los datos de TODOS los clientes) se
// comparten 3 minutos entre secciones: Hoy, Toques, Enganche, Seguimiento y
// Bandeja pedían lo mismo cada una por su lado, y cada vez que entrabas.
// Si dos piden a la vez, esperan la misma respuesta. Cualquier escritura a la
// app (POST/PATCH) la deja vieja.
const _mtCache = new Map();
const MT_CACHE_MS = 180000;
const MT_CACHEABLE = /[?&]action=(list|uso)(&|$)/;
const mtCacheLimpiar = () => _mtCache.clear();
async function mtApiGet(path) {
  if (MT_CACHEABLE.test(path)) {
    const hit = _mtCache.get(path);
    if (hit && (hit.pendiente || Date.now() - hit.t < MT_CACHE_MS)) return hit.p;
    const e = { t: Date.now(), pendiente: true, p: null };
    e.p = mtApiGetSin(path).then(d => { e.pendiente = false; e.t = Date.now(); if (d == null) _mtCache.delete(path); return d; },
      err => { _mtCache.delete(path); throw err; });
    _mtCache.set(path, e);
    return e.p;
  }
  return mtApiGetSin(path);
}
async function mtApiGetSin(path) {
  const cfg = mtApiBase();
  if (!cfg) return null;
  let token = await mtApiToken();
  if (!token) return null;
  const call = (t) => fetch(`${cfg.url}${path}`, { headers: { Authorization: `Bearer ${t}` } }).catch(() => null);
  let r = await call(token);
  if (r && r.status === 401) {          // token vencido → re-login una vez
    token = await mtApiToken(true);
    if (!token) return null;
    r = await call(token);
  }
  if (!r || !r.ok) return null;
  return r.json().catch(() => null);
}

async function mtApiPost(path, body) {
  mtCacheLimpiar();
  const cfg = mtApiBase();
  if (!cfg) return null;
  let token = await mtApiToken();
  if (!token) return null;
  const call = (t) => fetch(`${cfg.url}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  let r = await call(token);
  if (r && r.status === 401) {
    token = await mtApiToken(true);
    if (!token) return null;
    r = await call(token);
  }
  if (!r || !r.ok) return null;
  return r.json().catch(() => ({}));
}

async function mtApiPatch(path, body) {
  mtCacheLimpiar();
  const cfg = mtApiBase();
  if (!cfg) return null;
  let token = await mtApiToken();
  if (!token) return null;
  const call = (t) => fetch(`${cfg.url}${path}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  let r = await call(token);
  if (r && r.status === 401) {
    token = await mtApiToken(true);
    if (!token) return null;
    r = await call(token);
  }
  if (!r || !r.ok) return null;
  return r.json().catch(() => ({}));
}

// Escribe las metas (kcal/p/c/g) en el user_data del Mealtracker.
// Devuelve { ok, causa }.
//
// IMPORTANTE: siempre se sella goals_updated = { at, by: 'coach' }. Ese sello
// es el que hace que (1) la app del cliente detecte el cambio y muestre el
// ANUNCIO en su chat ("tu coach actualizó tu meta…"), y (2) el próximo push
// del cliente NO pise la meta nueva con la vieja (anti-pisado de /api/sync).
async function setMealtrackerGoals(mealtrackerId, metas) {
  const aplicar = (goalsPrevias) => {
    const goals = { ...(goalsPrevias || {}) };
    const formatoViejo = goals.calories != null && goals.kcal == null;
    // Siempre escribimos las claves nuevas (kcal/p/c/g): el ANUNCIO en la app
    // del cliente las lee. Si el blob traía el formato viejo, actualizamos
    // también esas claves para no dejar datos contradictorios.
    goals.kcal = metas.kcal; goals.p = metas.p; goals.c = metas.c; goals.g = metas.g;
    if (formatoViejo) {
      goals.calories = metas.kcal; goals.protein = metas.p; goals.carbs = metas.c; goals.fat = metas.g;
    }
    return goals;
  };

  // Modo seguro (API de coach) — PRIMERA opción: el endpoint PATCH
  // action=goals del Mealtracker escribe la meta Y sella goals_updated en el
  // servidor, con lo que el anuncio al cliente sale solo.
  if (mtApiBase()) {
    const res = await mtApiPatch(
      `/api/coach-data?action=goals&user_id=${encodeURIComponent(mealtrackerId)}`,
      { kcal: Number(metas.kcal), p: Number(metas.p), c: Number(metas.c), g: Number(metas.g) }
    );
    if (res && res.ok) return { ok: true };
    // Si falla (URL/contraseña mal, red), probamos el modo directo abajo.
  }

  // Modo directo (anon key): leer el blob completo, cambiar solo goals +
  // goals_updated, reescribir.
  const mt = mtClient();
  if (mt) {
    const { data: row, error } = await mt.from('user_data').select('data').eq('user_id', mealtrackerId).maybeSingle();
    if (error) return { ok: false, causa: `El Supabase del Mealtracker devolvió un error al leer: "${error.message}".` };
    if (!row) return { ok: false, causa: 'El cliente no existe en el Mealtracker. Revisa el vínculo en Ajustes → "Sincronizar clientes".' };
    const blob = row.data || {};
    blob.goals = aplicar(blob.goals);
    blob.goals_updated = { at: new Date().toISOString(), by: 'coach' };
    const { error: e2 } = await mt.from('user_data')
      .update({ data: blob, updated_at: new Date().toISOString() })
      .eq('user_id', mealtrackerId);
    if (e2) return { ok: false, causa: `No se pudo escribir en el Mealtracker: "${e2.message}". Si activaste RLS en user_data, configura la URL y contraseña de coach en Ajustes (modo seguro).` };
    return { ok: true };
  }

  return { ok: false, causa: 'No hay conexión configurada al Mealtracker (config.js o Ajustes).' };
}

// =====================================================
// RECORDATORIOS EN LA APP DEL CLIENTE (Mealtracker)
// El coach los escribe desde el modal de seguimiento; el cliente los ve en
// Herramientas → Mis recordatorios (y con anuncio en su chat) y los marca
// "cumplido" — ese ✓ vuelve aquí. Cada item:
//   { id, text, created_at, done_at|null, done_by: 'cliente'|'coach'|null }
// =====================================================
let _mtRem = { userId: null, list: [], device: null };

async function fetchRemindersMT(mtId) {
  if (mtApiBase()) {
    const res = await mtApiGet(`/api/coach-data?action=reminders&user_id=${encodeURIComponent(mtId)}`);
    if (res && Array.isArray(res.reminders)) {
      return { list: res.reminders, device: { recorrido: res.recorrido_at || null, pwa: res.pwa_installed_at || null, push: res.push_enabled_at || null, upd: res.mt_updated_at || null, pwaNueva: res.pwa_nueva_at || null, abreEn: res.abre_en || null, abreEnAt: res.abre_en_at || null, vista: res.vista_app || null } };
    }
  }
  const mt = mtClient();
  if (mt) {
    const { data: row } = await mt.from('user_data')
      .select('rem:data->coach_reminders,pwa:data->pwa_installed_at,push:data->push_enabled_at,recorrido:data->recorrido_at,pwaNueva:data->pwa_nueva_at,abreEn:data->abre_en,abreEnAt:data->abre_en_at,upd:updated_at')
      .eq('user_id', mtId).maybeSingle();
    if (row && Array.isArray(row.rem)) {
      return { list: row.rem, device: { recorrido: row.recorrido || null, pwa: row.pwa || null, push: row.push || null, upd: row.upd || null, pwaNueva: row.pwaNueva || null, abreEn: row.abreEn || null, abreEnAt: row.abreEnAt || null } };
    }
  }
  return { list: [], device: null };
}

async function saveRemindersMT(mtId, list) {
  if (mtApiBase()) {
    const res = await mtApiPatch(`/api/coach-data?action=reminders&user_id=${encodeURIComponent(mtId)}`, { reminders: list });
    if (res && res.ok) return true;
  }
  const mt = mtClient();
  if (mt) {
    const { data: row, error } = await mt.from('user_data').select('data').eq('user_id', mtId).maybeSingle();
    if (error || !row) return false;
    const blob = row.data || {};
    blob.coach_reminders = list;
    blob.reminders_updated = { at: new Date().toISOString(), by: 'coach' };
    const { error: e2 } = await mt.from('user_data')
      .update({ data: blob, updated_at: new Date().toISOString() })
      .eq('user_id', mtId);
    return !e2;
  }
  return false;
}

// Notas en su app: solo las que manda el CRM solo (respuestas «resp-», pedir
// la medición «med-»). Las notas sueltas escritas a mano ya no existen: la app
// no las muestra y aquí no se pueden escribir.
const notaAppVisible = (r) => /^(resp|med)-/.test(String((r && r.id) || ''));

function renderRemindersMT() {
  // Badges de dispositivo: ¿tiene la app en homescreen? ¿activó los push?
  // (las marcas las manda la propia app del cliente al sincronizar)
  const dev = $('#sg-mt-device');
  if (dev) {
    if (!_mtRem.userId || !_mtRem.device) {
      dev.innerHTML = '';
    } else {
      const d = _mtRem.device;
      dev.innerHTML = [
        // Cómo la abrió la ÚLTIMA vez: en una pestaña del navegador es la señal
        // para recordarle instalarla (aunque alguna vez la haya abierto instalada).
        d.abreEn === 'navegador' ? `<span class="tag" data-abre-navegador style="background:#fef3c7;color:#92400e" title="La última vez (${d.abreEnAt ? fmt.fecha(String(d.abreEnAt).slice(0, 10)) : '—'}) abrió la app en el navegador, no desde su ícono. En su Dash le sale «Instala la app».">🌐 la abre en el navegador</span>` : '',
        d.pwaNueva ? `<span class="tag" style="background:#dbeafe;color:#1e40af" title="Tiene la app NUEVA (entrenaconmetodoapp) en su pantalla de inicio desde el ${fmt.fecha(String(d.pwaNueva).slice(0, 10))}">✨ app nueva instalada</span>` : '',
        d.pwa
          ? `<span class="tag tag-green" title="Abrió la app instalada (pantalla de inicio) el ${fmt.fecha(String(d.pwa).slice(0, 10))}">📲 instalada</span>`
          : `<span class="tag" style="background:#f1f5f9;color:#94a3b8" title="Aún no ha abierto la app desde la pantalla de inicio — quizás no la ha agregado">sin instalar</span>`,
        d.push
          ? `<span class="tag tag-green" title="Activó las notificaciones push el ${fmt.fecha(String(d.push).slice(0, 10))}">🔔 push activo</span>`
          : `<span class="tag" style="background:#fef3c7;color:#b45309" title="No ha aceptado los recordatorios push — pídele tocar Activar en el aviso de su app">🔕 sin push</span>`,
        // La vista de su app (completa o compacta) y, para quien está en la
        // prueba, el botón para ponérsela o quitársela.
        (() => {
          const v = d.vista;
          const compacta = v && v.modo === 'compacta';
          const quien = v && v.por === 'coach' ? 'se la pusiste tú' : 'la eligió él';
          const chip = compacta
            ? `<span class="tag" data-vista-ficha="compacta" style="background:#EAF1FB;color:#2D62B0" title="Ve la app compacta (solo Entrenamiento, Alimentación y Más) desde el ${fmt.fecha(String(v.desde).slice(0, 10))} · ${quien}">▦ vista compacta · ${fmt.fechaCorta(String(v.desde).slice(0, 10))}</span>`
            : `<span class="tag" data-vista-ficha="completa" style="background:#f1f5f9;color:#64748b" title="Ve la app completa">vista completa</span>`;
          const puede = VISTA_COMPACTA_TODOS || VISTA_COMPACTA_PRUEBA.includes(normalizeName(_mtRem.nombre || ''));
          const boton = puede ? `<button type="button" data-cambiar-vista class="btn btn-secondary btn-sm" onclick="cambiarVistaMT('${compacta ? 'completa' : 'compacta'}')" title="Le cambia la vista la próxima vez que abra la app">${compacta ? 'Ponerle la completa' : 'Ponerle la compacta'}</button>` : '';
          return chip + (boton ? ' ' + boton : '');
        })(),
        // Abre la app tal como la ve este cliente (solo lectura, pase de 15 min).
        `<button type="button" data-ver-como class="btn btn-secondary btn-sm ml-1" onclick="verComoCliente()" title="Abre su app en otra pestaña, tal como la ve él: su Dash, su semana, sus rutinas, su chat de comida. Solo lectura: nada de lo que toques se guarda. El pase dura 15 minutos.">👁 Ver como cliente</button>`,
      ].join(' ');
    }
  }
  const el = $('#sg-mt-rem-list');
  if (!el) return;
  if (!_mtRem.userId) {
    el.innerHTML = '<div class="text-xs text-slate-400">Este cliente no está vinculado al Mealtracker.</div>';
    return;
  }
  const visibles = _mtRem.list.filter(notaAppVisible);
  if (!visibles.length) { el.innerHTML = ''; return; }
  el.innerHTML = visibles.map(r => `
    <div class="flex items-center gap-2 text-xs ${r.done_at ? 'opacity-60' : ''}">
      <input type="checkbox" class="rounded flex-shrink-0" ${r.done_at ? 'checked' : ''} onchange="toggleReminderMT('${r.id}')" title="${r.done_at ? 'Desmarcar' : 'Marcar cumplido'}">
      <span class="flex-1 min-w-0 ${r.done_at ? 'line-through text-slate-400' : 'text-slate-700'}">${escapeHtml(r.text)}</span>
      ${r.done_at
        ? `<span class="tag tag-green flex-shrink-0" title="${r.done_at.slice(0, 10)}">✓ ${r.done_by === 'cliente' ? 'cliente' : 'tú'}</span>`
        : r.seen_at
          ? `<span class="tag flex-shrink-0" style="background:#e0f2fe;color:#0369a1" title="Lo vio en su app el ${fmt.fecha(r.seen_at.slice(0, 10))}">👁 visto</span>`
          : `<span class="flex-shrink-0 text-slate-300" title="Aún no ha abierto la app desde que lo dejaste">sin ver</span>`}
      <button type="button" class="text-slate-300 hover:text-red-500 flex-shrink-0 font-bold" onclick="quitarReminderMT('${r.id}')" title="Quitar de su app">✕</button>
    </div>`).join('');
}

// «Ver como cliente»: pide a la app un pase de 15 minutos para ese cliente y
// la abre en otra pestaña, en solo lectura (la app no guarda nada en ese
// modo ni toca lo del navegador). Sirve para ver lo que él ve sin pedirle
// pantallazos.
async function verComoCliente() {
  if (!_mtRem.userId) { toast('Este cliente no está vinculado a la app'); return; }
  const ventana = window.open('', '_blank');   // abrir ya, antes del await (los bloqueadores de ventanas)
  const r = await mtApiPost(`/api/coach-data?action=ver_como&user_id=${encodeURIComponent(_mtRem.userId)}`, {});
  if (!r || !r.url) { if (ventana) ventana.close(); toast('⚠️ No se pudo abrir la vista del cliente'); return; }
  if (ventana) ventana.location.href = r.url; else window.open(r.url, '_blank');
  toast(`👁 Viendo la app como ${r.name} · solo lectura · ${r.minutos || 15} min`);
}
window.verComoCliente = verComoCliente;
// Lo mismo desde la cabecera de la ficha (ahí solo se tiene el id del CRM).
window.verComoClienteId = async (clienteId) => {
  const c = await db.clientes.get(clienteId);
  if (!c) return;
  if (!mtConfigured()) { toast('Configura la conexión a la app en Ajustes (URL + contraseña de coach) para usar esto.'); return; }
  const ventana = window.open('', '_blank');
  const mtId = await resolverMealtrackerId(c);
  if (!mtId) { if (ventana) ventana.close(); toast(`${c.nombre} aún no ha abierto la app: no hay nada que ver todavía`); return; }
  const r = await mtApiPost(`/api/coach-data?action=ver_como&user_id=${encodeURIComponent(mtId)}`, {});
  if (!r || !r.url) { if (ventana) ventana.close(); toast('⚠️ No se pudo abrir la vista del cliente'); return; }
  if (ventana) ventana.location.href = r.url; else window.open(r.url, '_blank');
  toast(`👁 Viendo la app como ${r.name} · solo lectura · ${r.minutos || 15} min`);
};

// El coach le pone la vista completa o la compacta (la app la toma al abrir).
window.cambiarVistaMT = async (modo) => {
  if (!_mtRem.userId) return;
  const r = await mtApiPatch(`/api/coach-data?action=vista&user_id=${encodeURIComponent(_mtRem.userId)}`, { modo });
  if (!r || !r.ok) { toast('⚠️ No se pudo cambiar la vista de su app'); return; }
  _mtRem.device = { ...(_mtRem.device || {}), vista: r.vista_app };
  _pwaInstallCache = null;
  renderRemindersMT();
  toast(modo === 'compacta' ? '▦ Vista compacta: la verá al abrir la app' : 'Vista completa: la verá al abrir la app');
};

async function cargarRemindersMT(cliente) {
  _mtRem = { userId: null, list: [], device: null, nombre: cliente && cliente.nombre };
  const el = $('#sg-mt-rem-list');
  if (el) el.innerHTML = '<div class="text-xs text-slate-400">Cargando…</div>';
  if (!mtConfigured()) {
    if (el) el.innerHTML = '<div class="text-xs text-amber-600">Configura la conexión al Mealtracker en Ajustes para usar esto.</div>';
    return;
  }
  const mtId = await resolverMealtrackerId(cliente);
  if (!mtId) { renderRemindersMT(); return; }
  _mtRem.userId = mtId;
  const r = await fetchRemindersMT(mtId);
  _mtRem.list = r.list;
  _mtRem.device = r.device;
  renderRemindersMT();
  cargarErroresMT(mtId);
}

// La bitácora de errores de su app (lo que le falló en el teléfono en las
// últimas 2 semanas): se pinta debajo de los recordatorios de la app.
async function cargarErroresMT(mtId) {
  const lista = $('#sg-mt-rem-list');
  if (!lista) return;
  let caja = $('#sg-mt-errores');
  if (!caja) { lista.insertAdjacentHTML('afterend', '<div id="sg-mt-errores" class="mt-1"></div>'); caja = $('#sg-mt-errores'); }
  const r = await mtApiGet(`/api/coach-data?action=errores&user_id=${encodeURIComponent(mtId)}`);
  if (_mtRem.userId !== mtId) return;   // cambió de cliente mientras cargaba
  const errs = (r && Array.isArray(r.errores)) ? r.errores : [];
  if (!errs.length) { caja.innerHTML = '<div class="text-[11px] text-slate-400">Su app no ha reportado errores en las últimas 2 semanas.</div>'; return; }
  const cuando = (iso) => { const d = new Date(iso); return `${fmt.fechaCorta(iso.slice(0, 10))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const tel = (ua) => /iPhone|iPad/.test(ua || '') ? 'iPhone' : /Android/.test(ua || '') ? 'Android' : 'otro';
  caja.innerHTML = `
    <details data-errores-app class="text-xs">
      <summary class="cursor-pointer font-semibold text-amber-700">⚠️ ${errs.length} error${errs.length === 1 ? '' : 'es'} en su app (últimas 2 semanas)</summary>
      <div class="mt-1 space-y-1 max-h-48 overflow-y-auto">
        ${errs.map(e => `
          <div class="bg-white border border-amber-100 rounded-lg px-2 py-1.5">
            <div class="flex items-center gap-2 text-[11px] text-slate-500"><span>${cuando(e.creado_at)}</span><span>· ${escapeHtml(e.pantalla || '?')}</span><span>· ${tel(e.ua)}</span><span class="ml-auto uppercase tracking-wide">${escapeHtml(e.tipo || '')}</span></div>
            <div class="text-slate-800 break-words">${escapeHtml(e.mensaje || '')}</div>
            ${e.detalle ? `<details class="text-[10px] text-slate-400"><summary class="cursor-pointer">detalle</summary><pre class="whitespace-pre-wrap break-words">${escapeHtml(String(e.detalle).slice(0, 600))}</pre></details>` : ''}
          </div>`).join('')}
      </div>
    </details>`;
}
window.cargarErroresMT = cargarErroresMT;

async function persistRemindersMT() {
  renderRemindersMT(); // pintar optimista
  const ok = await saveRemindersMT(_mtRem.userId, _mtRem.list);
  if (!ok) toast('⚠️ No se pudo guardar el recordatorio en el Mealtracker');
}

window.agregarReminderMT = async () => {
  const inp = $('#sg-mt-rem-nuevo');
  const texto = (inp?.value || '').trim();
  if (!texto || !_mtRem.userId) { if (!_mtRem.userId) toast('Este cliente no está vinculado al Mealtracker'); return; }
  inp.value = '';
  _mtRem.list = [..._mtRem.list, {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: texto.slice(0, 200),
    created_at: new Date().toISOString(),
    done_at: null, done_by: null,
  }];
  await persistRemindersMT();
};

window.toggleReminderMT = async (id) => {
  _mtRem.list = _mtRem.list.map(r => r.id === id
    ? (r.done_at ? { ...r, done_at: null, done_by: null } : { ...r, done_at: new Date().toISOString(), done_by: 'coach' })
    : r);
  await persistRemindersMT();
};

window.quitarReminderMT = async (id) => {
  _mtRem.list = _mtRem.list.filter(r => r.id !== id);
  await persistRemindersMT();
};

// =====================================================
// JOURNEY DEL CLIENTE — la línea de onboarding→rutina que muestra en qué
// paso va cada cliente. Los pasos `auto` se llenan solos con señales reales
// (mediciones, seguimientos, la app del cliente); los demás los marca el
// coach con un clic. Se guarda en clientes.journey (jsonb: { pasoId: fecha }).
// Requiere columna:  alter table clientes add column if not exists journey jsonb default '{}'::jsonb;
// =====================================================
const JOURNEY_STEPS = [
  { id: 'onboarding',    label: 'Vio el onboarding / bienvenida', auto: true, hint: 'Se marca solo cuando lee "Cómo funciona el programa" en el Centro de Recursos' },
  { id: 'peso',          label: 'Peso inicial registrado', auto: true, hint: 'Se marca solo con la primera medición corporal en el CRM' },
  { id: 'fotos',         label: 'Fotos iniciales' },
  { id: 'clips',         label: 'Clips iniciales enviados' },
  { id: 'dudas',         label: 'Dudas iniciales resueltas' },
  { id: 'faq',           label: 'Leyó preguntas frecuentes', auto: true, hint: 'Se marca solo cuando lee la sección FAQ del Centro de Recursos' },
  { id: 'app_instalada', label: 'App en su pantalla de inicio', auto: true, hint: 'Lo reporta su app al abrirla instalada' },
  { id: 'push',          label: 'Notificaciones push activadas', auto: true, hint: 'Lo reporta su app al aceptar los avisos' },
  { id: 'recorrido',     label: 'Vio el recorrido de la app', auto: true, hint: 'Lo reporta su app al terminar el recorrido guiado' },
  { id: 'registra',      label: 'Usó el mealtracker por primera vez', auto: true, hint: 'Primera sincronización de su app' },
  { id: 'training',      label: 'Entrenamiento en marcha', auto: true, hint: 'Se marca solo con el primer seguimiento semanal en el CRM' },
  { id: 'guia',          label: 'Leyó la guía de alimentación', auto: true, hint: 'Se marca solo cuando lee capítulos de la guía en el Centro de Recursos' },
  { id: 'capsulas',      label: 'Empezó las cápsulas informativas', auto: true, hint: 'Se marca solo cuando abre su primera cápsula en el Centro de Recursos. El detalle de cuáles vio está más abajo, en "Centro de recursos"' },
];

// ── Lecturas del Centro de Recursos (Supabase propio del centro) ──
// El centro registra qué leyó o vio cada cliente en reading_state
// (client_name, source, section_key). Las fuentes son:
//
//   'hub'     → onboarding ('programa', 'app', 'meal-tracker', 'journey') y 'faq'
//   'ga'      → capítulos de la guía de alimentación
//   'capsula' → cápsulas informativas, con la llave 'cap:<id>'
//   'podcast' → episodios recomendados, con la llave 'pod:<id>'
//
// La llave es pública (la misma que usa la página del centro) y de solo
// lectura.
const CENTRO_SUPA_URL = 'https://kkoayfexdhpazufmyeoj.supabase.co';
const CENTRO_SUPA_KEY = 'sb_publishable_9UimuwTGp2aIhe-4oSwJpw_ORwmzzhn';

// ── CATÁLOGO DEL CENTRO DE APRENDIZAJE ────────────────────────────────
// Copia de lo que hay publicado en el repo del Centro de Recursos. Sirve
// para saber qué le FALTA a cada cliente, no solo qué vio.
//
// >>> Si publicas algo nuevo allá, añádelo aquí con su id y su título. <<<
// Si se te olvida no se rompe nada: lo que el cliente vio aparece igual,
// bajo "Otras", con el título que traiga el registro.
//
// OJO: los `id` tienen que ser EXACTAMENTE los de `capsulas/capsulas.js` y
// `podcast/podcasts.js` del otro repo. Antes estaban puestos a ojo
// ('nutricion-proteina' en vez de 'nut-07-cada-macro') y el resultado era
// que el CRM decía 0/10 siempre y mandaba todo lo visto al cajón de "Otras".
const CENTRO_CAPSULAS = [
  { id: 'ent-01-capacidades',   cat: 'Entrenamiento',     title: 'Las cinco capacidades' },
  { id: 'ent-02-crece-musculo', cat: 'Entrenamiento',     title: 'Cómo crece el músculo' },
  { id: 'ent-03-lenguaje-rutina', cat: 'Entrenamiento',   title: 'El lenguaje de tu rutina' },
  { id: 'ent-04-subir-peso',    cat: 'Entrenamiento',     title: 'Cuándo subir el peso' },
  { id: 'ent-05-orden-sesion',  cat: 'Entrenamiento',     title: 'El orden de la sesión' },
  { id: 'ent-06-entiende-rutina', cat: 'Entrenamiento',   title: 'Entiende tu rutina' },
  { id: 'nut-07-cada-macro',    cat: 'Nutrición',         title: 'Cuánto de cada macro' },
  { id: 'nut-08-grasa-y-musculo', cat: 'Nutrición',       title: 'Perder grasa y ganar músculo' },
  { id: 'nut-09-comer-sin-pesar', cat: 'Nutrición',       title: 'Comer bien sin pesar' },
  { id: 'bie-10-dormir-mejor',  cat: 'Bienestar general', title: 'Dormir mejor con lo que tienes' },
  { id: 'bie-11-muevete-fuera', cat: 'Bienestar general', title: 'Muévete fuera del gimnasio' },
  { id: 'ent-12-fases-repeticion', cat: 'Entrenamiento', title: 'Las tres fases de cada repetición' },
  { id: 'ent-13-dolor-bueno-malo', cat: 'Entrenamiento', title: 'Dolor bueno y dolor malo' },
  { id: 'ent-14-respirar-al-levantar', cat: 'Entrenamiento', title: 'Respira y aprieta al levantar' },
  { id: 'ent-15-graba-tu-video', cat: 'Entrenamiento', title: 'Graba tu video para que te corrija' },
  { id: 'nut-16-peso-sube-baja', cat: 'Nutrición', title: 'Por qué tu peso sube y baja' },
  { id: 'ent-17-calentamiento', cat: 'Entrenamiento', title: 'El calentamiento que sí sirve' },
  { id: 'ent-18-descanso-series', cat: 'Entrenamiento', title: 'Cuánto descansar entre series' },
  { id: 'ent-19-semana-descarga', cat: 'Entrenamiento', title: 'La semana de descarga' },
  { id: 'ent-20-cardio-y-pesas', cat: 'Entrenamiento', title: 'Cardio y pesas juntos' },
  { id: 'ent-21-poco-tiempo', cat: 'Entrenamiento', title: 'Poco tiempo o un día perdido' },
  { id: 'nut-22-comer-fuera', cat: 'Nutrición', title: 'Comer fuera y fines de semana' },
  { id: 'nut-23-hambre-saciedad', cat: 'Nutrición', title: 'Hambre y saciedad' },
  { id: 'nut-24-agua-y-sal', cat: 'Nutrición', title: 'Agua y sal cuando entrenas' },
  { id: 'bie-25-estres-progreso', cat: 'Bienestar general', title: 'Estrés y progreso' },
  { id: 'bie-26-ciclo-menstrual', cat: 'Bienestar general', title: 'Entrenar con tu ciclo menstrual' },
  { id: 'bie-27-semana-mala', cat: 'Bienestar general', title: 'La semana mala' },
];

// Capítulos de la guía de alimentación. La llave es el `data-section` del
// capítulo en guiaalimentacion.html.
const CENTRO_GUIA = [
  { id: 'no-es-una-decision-aislada-es-un-sistema', cat: 'Apertura', title: 'No es una decisión aislada, es un sistema' },
  { id: 'como-leer-esta-guia', cat: 'Apertura', title: 'Cómo leer esta guía' },
  { id: 'capitulo-1-antes-de-cambiar-tu-alimentacion-entiende-tu-cuer', cat: 'Capítulos', title: 'Cap. 1 · Antes de cambiar tu alimentación, entiende tu cuerpo' },
  { id: 'capitulo-2-nutrientes-y-alimentos-como-tomar-buenas-decision', cat: 'Capítulos', title: 'Cap. 2 · Nutrientes y alimentos: cómo tomar buenas decisiones' },
  { id: 'capitulo-3-como-gestionar-tu-alimentacion-en-la-vida-real', cat: 'Capítulos', title: 'Cap. 3 · Cómo gestionar tu alimentación en la vida real' },
  { id: 'capitulo-4-adherencia-lo-que-sostiene-los-resultados', cat: 'Capítulos', title: 'Cap. 4 · Adherencia: lo que sostiene los resultados' },
  { id: 'capitulo-5-dormir-y-recuperar-el-motor-de-tu-progreso', cat: 'Capítulos', title: 'Cap. 5 · Dormir y recuperar: el motor de tu progreso' },
  { id: 'capitulo-6-salud-digestiva-funcional', cat: 'Capítulos', title: 'Cap. 6 · Salud digestiva funcional' },
  { id: 'capitulo-7-suplementos-menos-ruido-mas-criterio', cat: 'Capítulos', title: 'Cap. 7 · Suplementos: menos ruido, más criterio' },
  { id: 'bonus-1-alcohol-la-variable-subestimada', cat: 'Bonus', title: 'Bonus 1 · Alcohol: la variable subestimada' },
  { id: 'bonus-2-ayuno-cuando-tiene-sentido', cat: 'Bonus', title: 'Bonus 2 · Ayuno: cuándo tiene sentido' },
  { id: 'bonus-3-como-leer-etiquetas-y-no-caer-en-marketing', cat: 'Bonus', title: 'Bonus 3 · Cómo leer etiquetas y no caer en marketing' },
  { id: 'cierre-criterio-metodo-y-aplicacion', cat: 'Cierre', title: 'Cierre: criterio, método y aplicación' },
  { id: 'aviso-legal-y-uso-del-material', cat: 'Cierre', title: 'Aviso legal y uso del material' },
  { id: 'referencias-y-fuentes', cat: 'Cierre', title: 'Referencias y fuentes' },
];

// Episodios recomendados del centro (podcast/podcasts.js).
const CENTRO_PODCASTS = [
  { id: 'etiquetas-leer-1', cat: 'Nutrición', title: 'Leer etiquetas sin que te engañen (1 de 2)' },
  { id: 'etiquetas-leer-2', cat: 'Nutrición', title: 'Leer etiquetas: el tutorial (2 de 2)' },
  { id: 'compra-yogures', cat: 'Nutrición', title: 'Kéfir, griego, proteico o desnatado: cuál elegir' },
  { id: 'compra-cafe', cat: 'Nutrición', title: 'Qué café comprar y cuál no' },
  { id: 'cafe-beneficios', cat: 'Nutrición', title: 'Los beneficios del café, uno por uno' },
  { id: 'vinagre-manzana', cat: 'Nutrición', title: 'Vinagre de manzana: ¿es para tanto?' },
  { id: 'suple-colageno', cat: 'Nutrición', title: 'Qué colágeno elegir, según para qué lo quieres' },
  { id: 'suple-creatina-mayores', cat: 'Nutrición', title: 'Creatina después de los 70' },
  { id: 'suple-magnesio-senales', cat: 'Nutrición', title: 'Calambres, insomnio y antojos de dulce: ¿te falta magnesio?' },
  { id: 'suple-magnesio-cual', cat: 'Nutrición', title: 'Qué magnesio tomar y cuál no' },
  { id: 'nutricion-ayuno', cat: 'Nutrición', title: '¿Qué rompe el ayuno intermitente?' },
  { id: 'ayuno-siete-dias', cat: 'Nutrición', title: 'Qué pasa en el cuerpo con siete días de ayuno' },
  { id: 'hormona-hambre', cat: 'Nutrición', title: 'La hormona del hambre: por qué no paras de comer' },
  { id: 'nutricion-grasas', cat: 'Nutrición', title: 'Las grasas, más allá de las calorías' },
  { id: 'salud-metabolica-inmune', cat: 'Nutrición', title: 'Salud metabólica y sistema inmune' },
  { id: 'hub-esencial-grasa', cat: 'Nutrición', title: 'Perder grasa: lo que de verdad mueve la aguja' },
  { id: 'hub-norton-comer', cat: 'Nutrición', title: 'Comer para perder grasa y ganar músculo' },
  { id: 'hub-lustig-azucar', cat: 'Nutrición', title: 'Qué le hace el azúcar añadido a tu cuerpo' },
  { id: 'deportistas', cat: 'Entrenamiento', title: 'Si entrenas en serio, esto va para ti' },
  { id: 'hub-cavaliere-plan', cat: 'Entrenamiento', title: 'Cómo se arma un plan de entrenamiento que sirve' },
  { id: 'dormir-descanso', cat: 'Bienestar general', title: 'Duermes ocho horas y sigues cansado' },
  { id: 'dolor-menstrual', cat: 'Bienestar general', title: 'Dolor menstrual: alimentos y suplementos que ayudan' },
  { id: 'hormonas-testosterona', cat: 'Bienestar general', title: 'Testosterona: qué la baja y qué la sostiene' },
  { id: 'hub-walker-sueno', cat: 'Bienestar general', title: 'Cuántas horas necesitas dormir tú' },
  { id: 'hub-calor-sauna', cat: 'Bienestar general', title: 'Sauna y calor: qué gana el cuerpo' },
  { id: 'hub-goggins-fuerza', cat: 'Bienestar general', title: 'De dónde sale la fuerza mental' },
  { id: 'hub-conti-salud-mental', cat: 'Bienestar general', title: 'Cuidar tu salud mental, en concreto' },
  { id: 'hub-suzuki-memoria', cat: 'Bienestar general', title: 'Atención y memoria: cómo se entrenan' },
  { id: 'hub-ferriss-aprender', cat: 'Bienestar general', title: 'Aprender mejor y elegir tu rumbo' },
  { id: 'hub-musica-animo', cat: 'Bienestar general', title: 'La música como palanca de ánimo' },
];

let _centroLecturas = null;   // cache de sesión: todas las filas del centro
let _centroPendiente = null;  // la petición en curso, para no pedirla dos veces

// Una sola llamada por sesión para todos los clientes. Se pide primero con
// section_label (el título que viajó con la lectura); si la vista del centro
// todavía no expone esa columna, se reintenta sin ella en vez de fallar.
function cargarLecturasCentro() {
  if (_centroLecturas) return Promise.resolve(_centroLecturas);
  if (_centroPendiente) return _centroPendiente;
  const headers = { apikey: CENTRO_SUPA_KEY, Authorization: `Bearer ${CENTRO_SUPA_KEY}` };
  const pedir = (cols) => fetch(`${CENTRO_SUPA_URL}/rest/v1/reading_state?select=${cols}`, { headers });
  _centroPendiente = (async () => {
    try {
      // `*` primero: la vista puede tener una fecha (y queremos saber CUÁNDO
      // lo vio, no solo que lo vio), y su nombre no lo controlamos desde
      // aquí. Si `*` no estuviera permitido, se cae a las columnas seguras.
      let r = await pedir('*');
      if (!r.ok) r = await pedir('client_name,source,section_key,section_label');
      if (!r.ok) r = await pedir('client_name,source,section_key');
      _centroLecturas = r.ok ? await r.json() : [];
    } catch (e) {
      _centroLecturas = null; // sin conexión al centro
    }
    _centroPendiente = null;
    return _centroLecturas;
  })();
  return _centroPendiente;
}

// La fecha de una fila, venga con el nombre de columna que venga. Devuelve
// 'YYYY-MM-DD' o null si la vista no expone ninguna fecha.
function centroFechaFila(f) {
  for (const k of ['last_at', 'updated_at', 'created_at', 'first_at', 'seen_at', 'read_at', 'fecha', 'ts']) {
    const v = f && f[k];
    if (v) {
      const t = String(v).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    }
  }
  return null;
}

// Devuelve TODO lo que el centro sabe de un cliente: los hitos que usa el
// journey y, además, el detalle de cápsulas y podcast para la trazabilidad.
// Todos los nombres con los que un cliente puede aparecer por ahí: el
// actual y los que tuvo antes. Acepta el objeto cliente o solo su nombre
// (en cuyo caso busca los alias en la lista de clientes).
async function nombresDelCliente(clienteONombre) {
  const uno = (v) => [normalizeName(v)].filter(Boolean);
  if (!clienteONombre) return [];
  if (typeof clienteONombre === 'object') {
    return [...new Set([
      ...uno(clienteONombre.nombre),
      ...(clienteONombre.nombres_alternos || []).map(normalizeName).filter(Boolean),
    ])];
  }
  const n = normalizeName(clienteONombre);
  try {
    const todos = await db.clientes.list();
    const c = todos.find(x => normalizeName(x.nombre) === n
      || (x.nombres_alternos || []).some(a => normalizeName(a) === n));
    if (c) return nombresDelCliente(c);
  } catch (e) { /* sin lista: al menos el nombre que nos dieron */ }
  return uno(n);
}

async function fetchLecturasCentro(cliente) {
  const todas = await cargarLecturasCentro();
  if (!todas) return null;
  // Se cruza contra el nombre ACTUAL y contra los que tuvo antes: si le
  // corregiste el apellido en el CRM, su avance de lectura no se evapora.
  const nombres = await nombresDelCliente(cliente);
  const filas = todas.filter(f => nombres.includes(normalizeName(f.client_name)));

  // Cruza un catálogo con lo que el cliente vio. Devuelve el catálogo
  // completo marcado, más lo que vio y no está en el catálogo (publicaste
  // algo nuevo allá y no lo copiaste aquí): eso no se pierde, va a "Otras".
  const cruzar = (catalogo, fuente, prefijo) => {
    const vistas = new Map();
    filas.filter(f => fuente.includes(f.source)).forEach(f => {
      const id = String(f.section_key || '').replace(prefijo, '');
      if (id) vistas.set(id, { label: f.section_label || null, fecha: centroFechaFila(f) });
    });
    const lista = catalogo.map(c => ({
      id: c.id, cat: c.cat, title: c.title,
      vista: vistas.has(c.id),
      fecha: vistas.get(c.id)?.fecha || null,
    }));
    vistas.forEach((v, id) => {
      if (!catalogo.some(c => c.id === id)) {
        lista.push({ id, cat: 'Otras', title: v.label || id, vista: true, fecha: v.fecha });
      }
    });
    return lista;
  };

  // OJO con las fuentes de la guía: el Centro escribe source='guia'. El CRM
  // solo miraba 'ga', así que la guía SIEMPRE salía en cero y el paso del
  // journey "Leyó la guía de alimentación" no se marcaba nunca. Se aceptan
  // las dos por si quedan filas viejas.
  const capsulas = cruzar(CENTRO_CAPSULAS, ['capsula'], /^cap:/);
  const guia = cruzar(CENTRO_GUIA, ['guia', 'ga'], /^$/);
  const podcasts = cruzar(CENTRO_PODCASTS, ['podcast'], /^pod:/);

  const hubFilas = filas.filter(f => f.source === 'hub');
  const hub = hubFilas.map(f => f.section_key);
  const capsVistas = capsulas.filter(c => c.vista).length;
  const guiaVistos = guia.filter(c => c.vista).length;
  const podVistos = podcasts.filter(c => c.vista).length;

  // La última señal de vida en el centro, sea de lo que sea.
  const fechas = filas.map(centroFechaFila).filter(Boolean).sort();
  const ultima = fechas.length ? fechas[fechas.length - 1] : null;

  return {
    onboarding: filas.some(f => f.source === 'hub' && f.section_key === 'programa'),
    faq: filas.some(f => f.source === 'hub' && f.section_key === 'faq'),
    guia: guiaVistos > 0,
    entro: filas.some(f => f.source === 'entrada'),
    // Detalle para el panel de trazabilidad y para el módulo de aprendizaje
    hub,
    hubTotal: 5,
    guiaCaps: guiaVistos,      // nombre histórico: lo usa el panel de la ficha
    guiaDetalle: guia,
    guiaTotal: guia.filter(c => c.cat !== 'Otras').length,
    capsulas,
    capsVistas,
    capsTotal: capsulas.length,
    podcasts: podcasts.filter(p => p.vista),   // el panel viejo solo lista los vistos
    podcastDetalle: podcasts,
    podVistos,
    podTotal: podcasts.filter(c => c.cat !== 'Otras').length,
    piezas: capsVistas + guiaVistos + podVistos + hub.length,
    ultima,
  };
}

// Resumen corto (vistas/total) para las tarjetas del listado de clientes.
async function resumenCapsulas(cliente) {
  const lec = await fetchLecturasCentro(cliente);
  if (!lec) return null;
  return { vistas: lec.capsVistas, total: lec.capsTotal };
}

// ── Panel "Centro de recursos" de la ficha ────────────────────────────
// Qué material ha consumido el cliente, pieza por pieza. El avance llega
// solo: lo registra el propio centro cuando el cliente abre cada cosa.
const CENTRO_HUB_SECCIONES = [
  ['programa',     'Cómo funciona el programa'],
  ['app',          'Cómo funciona la app de entrenamiento'],
  ['meal-tracker', 'Cómo usar el Meal Tracker'],
  ['journey',      'Tu Journey en el programa'],
  ['faq',          'Preguntas frecuentes'],
];

function chipCentro(label, hechas, total, titulo) {
  const completo = total > 0 && hechas >= total;
  const cero = !hechas;
  const color = completo ? 'background:#d1fae5;color:#065f46'
              : cero     ? 'background:#f1f5f9;color:#94a3b8'
                         : 'background:#fef3c7;color:#92400e';
  return `<span class="tag" style="${color}" title="${escapeHtml(titulo || '')}">${escapeHtml(label)} ${hechas}${total ? '/' + total : ''}</span>`;
}

function lineaMaterial(titulo, vista, extra) {
  return `<div class="flex items-center gap-2 text-xs py-0.5">
    <span class="flex-shrink-0 w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold ${vista ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}">${vista ? '✓' : '○'}</span>
    <span class="flex-1 min-w-0 ${vista ? 'text-slate-700' : 'text-slate-400'}">${escapeHtml(titulo)}</span>
    ${extra ? `<span class="flex-shrink-0 text-slate-400">${extra}</span>` : ''}
  </div>`;
}

// El cliente que está pintado ahora mismo, para poder refrescar el panel
// sin volver a abrir la ficha.
let _centroPanelCliente = null;

// Las lecturas se piden una vez por sesión. Este botón vuelve a preguntarle
// al centro: útil cuando acabas de pedirle a alguien que vea una cápsula.
window.refrescarCentro = async () => {
  _centroLecturas = null;
  const el = $('#centro-panel');
  if (el) el.innerHTML = '<div class="text-xs text-slate-400">Consultando el centro…</div>';
  if (_centroPanelCliente) await cargarPanelCentro(_centroPanelCliente);
};

async function cargarPanelCentro(cliente) {
  _centroPanelCliente = cliente;
  const el = $('#centro-panel');
  if (!el) return;
  const lec = await fetchLecturasCentro(cliente);
  const el2 = $('#centro-panel'); // la ficha pudo cerrarse mientras cargaba
  if (!el2) return;
  if (!lec) {
    el2.innerHTML = '<div class="text-xs text-amber-600">No se pudo consultar el Centro de Recursos ahora mismo. Vuelve a abrir la ficha en un momento.</div>';
    return;
  }

  const hubHechas = CENTRO_HUB_SECCIONES.filter(([k]) => lec.hub.includes(k)).length;
  const capsPend = lec.capsulas.filter(c => !c.vista);

  // Las cápsulas se agrupan por categoría, igual que en el centro
  const porCat = [];
  lec.capsulas.forEach(c => {
    const g = porCat.find(x => x.cat === c.cat);
    if (g) g.items.push(c); else porCat.push({ cat: c.cat, items: [c] });
  });

  el2.innerHTML = `
    <div class="flex gap-1.5 flex-wrap mb-2">
      ${chipCentro('🚀 Onboarding', hubHechas, CENTRO_HUB_SECCIONES.length, 'Secciones del onboarding y preguntas frecuentes')}
      ${chipCentro('📖 Guía', lec.guiaCaps, lec.guiaTotal, 'Capítulos leídos de la guía de alimentación')}
      ${chipCentro('🖼️ Cápsulas', lec.capsVistas, lec.capsTotal, 'Infografías abiertas')}
      ${chipCentro('🎧 Podcast', lec.podVistos, lec.podTotal, 'Episodios abiertos')}
    </div>

    <div class="mb-2">
      <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">Onboarding</div>
      ${CENTRO_HUB_SECCIONES.map(([k, t]) => lineaMaterial(t, lec.hub.includes(k))).join('')}
    </div>

    <div class="mb-2">
      <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
        Guía de alimentación · ${lec.guiaCaps} de ${lec.guiaTotal} capítulos
      </div>
      ${(lec.guiaDetalle || []).map(c => lineaMaterial(c.title, c.vista)).join('')}
    </div>

    <div class="mb-2">
      <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">
        Cápsulas informativas · ${lec.capsVistas} de ${lec.capsTotal}
      </div>
      ${porCat.map(g => `
        <div class="text-[10px] text-slate-400 mt-1.5 mb-0.5">${escapeHtml(g.cat)}</div>
        ${g.items.map(c => lineaMaterial(c.title, c.vista)).join('')}
      `).join('')}
      ${capsPend.length
        ? `<div class="text-[11px] text-slate-500 mt-1.5">Le faltan <strong>${capsPend.length}</strong>: ${escapeHtml(capsPend.map(c => c.title).join(' · '))}</div>`
        : `<div class="text-[11px] text-emerald-700 mt-1.5">Las vio todas ✓</div>`}
    </div>

    ${lec.podcasts.length ? `
    <div>
      <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">Podcast abiertos</div>
      ${lec.podcasts.map(p => lineaMaterial(p.title, true)).join('')}
    </div>` : ''}

    <div class="flex items-center justify-between gap-2 mt-2">
      <div class="text-[10px] text-slate-400 flex-1">Se registra solo cuando el cliente abre cada pieza en el Centro de Recursos. Si entra desde otro teléfono, el avance lo sigue igual.</div>
      ${typeof verAprendizajeCliente === 'function'
        ? `<button type="button" class="tag flex-shrink-0" style="background:#ecfdf5;color:#065f46" onclick="verAprendizajeCliente('${cliente.id}')" title="Compararlo con el resto de clientes">📚 ver en aprendizaje</button>`
        : ''}
      <button type="button" class="tag flex-shrink-0" style="background:#e0f2fe;color:#075985" onclick="refrescarCentro()" title="Volver a consultar el centro">↻ actualizar</button>
    </div>
  `;
}

// Pinta "Cápsulas x/10" en las tarjetas del listado de clientes. Una sola
// consulta al centro para todos: las filas quedan en cache de sesión.
async function pintarCapsulasEnCards(clientes) {
  if (!document.querySelector('[data-caps-cell]')) return;
  const todas = await cargarLecturasCentro();
  if (!todas) {
    document.querySelectorAll('[data-caps-cell]').forEach(el => { el.innerHTML = ''; });
    return;
  }
  for (const c of clientes) {
    const celda = document.querySelector(`[data-caps-cell="${c.id}"]`);
    if (!celda) continue;
    const r = await resumenCapsulas(c);
    if (!r) { celda.innerHTML = ''; continue; }
    const color = r.total && r.vistas >= r.total ? 'text-emerald-600'
                : r.vistas ? 'text-amber-600' : 'text-slate-400';
    celda.innerHTML = `<span class="text-slate-500">Cápsulas</span><span class="font-medium ${color}">🖼️ ${r.vistas}/${r.total}</span>`;
  }
}

let _journeyCtx = { id: null, journey: {} };

function renderJourneyList() {
  const el = $('#journey-list');
  if (!el) return;
  const j = _journeyCtx.journey || {};
  const hechos = JOURNEY_STEPS.filter(s => j[s.id]).length;
  const prog = $('#journey-prog');
  if (prog) {
    prog.textContent = `${hechos}/${JOURNEY_STEPS.length}`;
    prog.className = `tag flex-shrink-0 ${hechos === JOURNEY_STEPS.length ? 'tag-green' : ''}`;
  }
  el.innerHTML = JOURNEY_STEPS.map((s, i) => {
    const done = j[s.id];
    return `
      <div class="flex items-center gap-2 text-xs py-0.5">
        <span class="flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${done ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}">${done ? '✓' : i + 1}</span>
        <span class="flex-1 min-w-0 ${done ? 'text-slate-400 line-through' : 'text-slate-700'}" ${s.hint ? `title="${s.hint}"` : ''}>${s.label}${s.auto ? ' <span class="text-[9px] text-sky-500 no-underline" title="' + (s.hint || 'Se llena solo') + '">⚡auto</span>' : ''}</span>
        ${done
          ? `<span class="flex-shrink-0 text-slate-300" title="Completado">${fmt.fechaCorta(String(done).slice(0, 10))}</span>
             <button type="button" class="flex-shrink-0 text-slate-300 hover:text-red-400" title="Desmarcar" onclick="toggleJourney('${s.id}')">✕</button>`
          : `<button type="button" class="flex-shrink-0 tag" style="background:#f1f5f9;color:#475569" onclick="toggleJourney('${s.id}')">marcar ✓</button>`}
      </div>`;
  }).join('');
}

async function persistJourney() {
  renderJourneyList();
  const { error } = await sb.from('clientes').update({ journey: _journeyCtx.journey }).eq('id', _journeyCtx.id);
  if (error) toast('⚠️ No se pudo guardar el journey. ¿Corriste el SQL de la columna `journey`?');
  invalidarCache('clientes');
}

window.toggleJourney = async (stepId) => {
  const j = { ..._journeyCtx.journey };
  if (j[stepId]) delete j[stepId];
  else j[stepId] = new Date().toISOString();
  _journeyCtx.journey = j;
  await persistJourney();
};

// Llena los pasos automáticos con señales reales. Marca solo hacia ADELANTE
// (nunca desmarca): una vez logrado, el paso queda como hito histórico.
async function autollenarJourney(cliente, segs, meds) {
  const j = { ...(_journeyCtx.journey || {}) };
  let cambio = false;
  const marca = (id, fecha) => {
    if (!j[id]) { j[id] = fecha || new Date().toISOString(); cambio = true; }
  };

  // Primer hito = fecha más antigua (medición inicial / primer seguimiento)
  const primera = (arr, k) => arr.slice().sort((a, b) => String(a[k] || '').localeCompare(String(b[k] || '')))[0]?.[k];
  if (meds && meds.length) marca('peso', primera(meds, 'fecha'));
  if (segs && segs.length) marca('training', primera(segs, 'fecha'));

  // Lecturas del Centro de Recursos: onboarding, FAQ y guía de alimentación
  const lec = await fetchLecturasCentro(cliente);
  if (lec) {
    if (lec.onboarding) marca('onboarding');
    if (lec.faq) marca('faq');
    if (lec.guia) marca('guia');
    if (lec.capsVistas) marca('capsulas');
  }

  // Señales de la app del cliente (si está vinculado al Mealtracker)
  try {
    if (mtConfigured()) {
      const mtId = await resolverMealtrackerId(cliente);
      if (mtId) {
        const r = await fetchRemindersMT(mtId);
        if (r.device) {
          if (r.device.pwa) marca('app_instalada', r.device.pwa);
          if (r.device.push) marca('push', r.device.push);
          if (r.device.recorrido) marca('recorrido', /^\d{4}-/.test(String(r.device.recorrido)) ? r.device.recorrido : null);
          // Primera vez que usó el tracker = existe sincronización (la cuenta
          // vinculada ya subió datos alguna vez)
          if (r.device.upd) marca('registra', r.device.upd);
        }
      }
    }
  } catch (e) { /* sin conexión MT: los pasos auto quedan pendientes */ }

  if (cambio) {
    _journeyCtx.journey = j;
    await persistJourney();
  }
}

// --- Modo directo (legado): lectura con anon key. Deja de funcionar si
// activas RLS en el Mealtracker; migra al modo seguro en Ajustes. ---
function mtClient() {
  const url = window.MEALTRACKER_URL || _settings?.mealtracker_url;
  const key = window.MEALTRACKER_ANON_KEY || _settings?.mealtracker_anon_key;
  if (!url || !key) { _mtClient = null; return null; }
  const cacheKey = `${url}|${key}`;
  if (_mtClient && _mtClientKey === cacheKey) return _mtClient;
  _mtClient = window.supabase.createClient(url, key);
  _mtClientKey = cacheKey;
  return _mtClient;
}

// ¿Hay alguna conexión al Mealtracker disponible (API segura o directa)?
function mtConfigured() {
  return !!(mtApiBase() || mtClient());
}

// Trae el blob `data` de un usuario del Mealtracker, por el modo disponible
async function getMealtrackerUserData(mealtrackerId) {
  if (!mealtrackerId) return null;
  if (mtApiBase()) {
    const res = await mtApiGet(`/api/coach-data?action=detail&user_id=${encodeURIComponent(mealtrackerId)}`);
    return res?.client?.data || null;
  }
  const mt = mtClient();
  if (!mt) return null;
  const { data: row, error } = await mt.from('user_data').select('data').eq('user_id', mealtrackerId).maybeSingle();
  if (error || !row) return null;
  return row.data || null;
}

// Junta TODAS las cuentas del Mealtracker que tengan el MISMO nombre que el
// cliente (duplicados que se crean cuando entra desde otro dispositivo/sesión)
// y fusiona su history/historyDetail — exactamente como lo hace el
// CoachDashboard del Mealtracker. Sin esto, el CRM leía una sola cuenta y
// contaba de menos los días registrados.
let _mtMergedCache = { key: null, at: 0, data: null };
async function getMealtrackerDataMerged(cliente) {
  if (!cliente || !mtConfigured()) return null;
  // Cache corto por cliente: la vista de nutrición pide varias semanas seguidas
  const ck = `${cliente.id || ''}|${normalizeName(cliente.nombre)}`;
  if (_mtMergedCache.key === ck && (Date.now() - _mtMergedCache.at) < 30000) return _mtMergedCache.data;
  const users = await listarClientesMealtracker();
  const target = normalizeName(cliente.nombre);
  // ids del mismo nombre, más reciente primero (para que "gane" el más nuevo por fecha)
  let ids = users
    .filter(u => normalizeName(u.name) === target)
    .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))
    .map(u => u.user_id);
  if (cliente.mealtracker_id && !ids.includes(cliente.mealtracker_id)) ids.unshift(cliente.mealtracker_id);
  if (!ids.length && cliente.mealtracker_id) ids = [cliente.mealtracker_id];
  if (!ids.length) return null;

  const datas = (await Promise.all(ids.map(id => getMealtrackerUserData(id)))).filter(Boolean);
  if (!datas.length) return null;

  // REGLA DE FUSIÓN — idéntica a mergeClientRows() del CoachDashboard del
  // Mealtracker: las cuentas van de más reciente a más vieja y, para CADA
  // fecha, gana la primera cuenta que tenga datos de esa fecha. Nada se suma
  // entre cuentas (sumar duplicaba los días en que el cliente registró desde
  // dos dispositivos).
  const history = {}, historyDetail = {}, wellbeing = {};
  let goals = null, goals_history = null, today = null, today_totals = null, today_water = 0;
  const favMap = new Map();
  const favIngSet = new Set();
  for (const d of datas) {                     // datas ya viene en orden de más reciente primero
    // El DÍA EN CURSO se pliega a history/historyDetail ANTES de fusionar. En
    // modo seguro la API ya lo hace en el servidor; en modo directo el blob lo
    // trae aparte (today_totals / today_entries) y sin esto el día de hoy
    // desaparecía del análisis. Se pliega SIEMPRE, aunque las kcal sean 0:
    // "registró el día" y "comió 0 kcal" no son lo mismo.
    const dHist = { ...(d.history || {}) };
    const dDet = { ...(d.historyDetail || {}) };
    if (d.today && d.today_totals && !dHist[d.today]) {
      dHist[d.today] = {
        kcal: d.today_totals.kcal || 0, p: d.today_totals.p || 0,
        c: d.today_totals.c || 0, g: d.today_totals.g || 0, water: d.today_water || 0,
      };
    }
    if (d.today && Array.isArray(d.today_entries) && d.today_entries.length && !dDet[d.today]) {
      dDet[d.today] = d.today_entries;
    }
    for (const [date, tot] of Object.entries(dHist)) if (!history[date]) history[date] = tot;
    for (const [date, ent] of Object.entries(dDet)) if (!historyDetail[date]) historyDetail[date] = ent;
    for (const [date, wb] of Object.entries(d.wellbeing || {})) if (!wellbeing[date]) wellbeing[date] = wb;

    // METAS — goals y goals_history se toman de la MISMA cuenta (la primera
    // que tenga meta). Antes se tomaban por separado y podían salir de cuentas
    // distintas: la meta vigente de un teléfono y el historial del otro, con
    // lo que una semana vieja se comparaba contra una meta que nunca rigió.
    if (!goals && d.goals && Object.keys(d.goals).length) {
      goals = d.goals;
      goals_history = Array.isArray(d.goals_history) && d.goals_history.length ? d.goals_history : null;
    }
    if (d.today && (!today || d.today > today)) {
      today = d.today;
      today_totals = d.today_totals || null;
      today_water = d.today_water || 0;
    }

    // Favoritos e ingredientes favoritos: unión por nombre entre cuentas
    // (mismo criterio del CoachDashboard). Los usa la pestaña "Su despensa".
    for (const f of (Array.isArray(d.favorites) ? d.favorites : [])) {
      const k = normalizeName(f && (f.name || f.id) || '');
      if (k && !favMap.has(k)) favMap.set(k, f);
    }
    for (const ing of (Array.isArray(d.favoriteIngredients) ? d.favoriteIngredients : [])) {
      const k = normalizeName(typeof ing === 'string' ? ing : (ing && ing.name) || '');
      if (k) favIngSet.add(k);
    }
  }
  // Si ninguna cuenta tenía goals_history, se busca en cualquiera antes de
  // rendirse (mejor un historial de otra cuenta que ninguno).
  if (!goals_history) {
    const conHist = datas.find(d => Array.isArray(d.goals_history) && d.goals_history.length);
    if (conHist) goals_history = conHist.goals_history;
  }
  // Menús armados en el Recetario: los sincroniza la app del cliente
  // (data.recetario_menus). Se toma la lista de la primera cuenta que la
  // traiga; si ninguna la trae, queda null y la vista lo dice en vez de
  // mostrar una lista vacía como si el cliente no hubiera guardado nada.
  // ── BORRADOS DEL CLIENTE ──────────────────────────────────────────────
  // Si el cliente borra un día (o una comida) en su app, esa cuenta deja de
  // tener la fecha y guarda una LÁPIDA. Pero cuando el cliente tiene VARIAS
  // cuentas (pasa solo con entrar desde otro teléfono), la cuenta vieja aún
  // trae el día — y como acá gana "la primera cuenta que tenga esa fecha",
  // el día borrado RESUCITABA en el CRM. Es el peor error posible: le muestras
  // al cliente una semana con una comida que él ya borró.
  //
  // Se aplican las lápidas de TODAS las cuentas con la misma regla que usa la
  // app del cliente al sincronizar (bitácora historyDayOps sobre lápidas
  // historyDeleted: entre "borrado" y "re-registrado" gana la acción más
  // reciente).
  aplicarBorradosMT(datas, history, historyDetail);

  const conMenus = datas.find(d => Array.isArray(d.recetario_menus) && d.recetario_menus.length);
  const merged = {
    history, historyDetail, wellbeing,
    goals: goals || (datas[0].goals || {}), goals_history,
    today, today_totals, today_water,
    favorites: [...favMap.values()],
    favoriteIngredients: [...favIngSet],
    recetario_menus: conMenus ? conMenus.recetario_menus : (datas.some(d => 'recetario_menus' in d) ? [] : null),
    _cuentas: datas.length,
  };
  _mtMergedCache = { key: ck, at: Date.now(), data: merged };
  return merged;
}

// Quita del historial fusionado lo que el cliente borró en su app. Espejo
// exacto de la fusión que hace src/MealTracker.jsx al sincronizar: si cambias
// una, cambia la otra.
//
//   · historyDayOps = { 'YYYY-MM-DD': { op:'del'|'add', at:ISO } } — la
//     bitácora. Manda sobre las lápidas: un día borrado y luego re-registrado
//     sigue vivo.
//   · historyDeleted = ['YYYY-MM-DD', 'YYYY-MM-DD#idComida', …] — las lápidas.
//     Las de día completo se descartan si la última acción de ese día fue
//     'add'; las de comida suelta siempre valen.
//
// Muta history/historyDetail en sitio (los acaba de construir el llamador).
function aplicarBorradosMT(datas, history, historyDetail) {
  // Bitácora: por día, gana la marca con fecha más reciente entre cuentas.
  const ops = {};
  for (const d of datas) {
    const o = (d.historyDayOps && typeof d.historyDayOps === 'object') ? d.historyDayOps : {};
    for (const [dia, op] of Object.entries(o)) {
      if (!op || !op.at) continue;
      if (!ops[dia] || String(op.at) > String(ops[dia].at || '')) ops[dia] = op;
    }
  }

  const crudas = new Set();
  for (const d of datas) {
    for (const t of (Array.isArray(d.historyDeleted) ? d.historyDeleted : [])) crudas.add(t);
  }

  const muertas = new Set();
  for (const t of crudas) {
    if (String(t).includes('#')) { muertas.add(t); continue; }   // comida suelta: siempre vale
    if (!(ops[t] && ops[t].op === 'add')) muertas.add(t);        // día: vale si no fue re-registrado
  }
  for (const [dia, op] of Object.entries(ops)) {
    if (op && op.op === 'del') muertas.add(dia);
  }
  if (!muertas.size) return;

  const diasMuertos = new Set([...muertas].filter(t => !String(t).includes('#')));
  for (const dia of diasMuertos) { delete history[dia]; delete historyDetail[dia]; }

  // Comidas sueltas borradas. Si se cae una comida, los totales del día se
  // recalculan desde las que quedan — con la MISMA fórmula de la app del
  // cliente (kcal al entero, macros a un decimal). Si no, el día seguiría
  // sumando calorías de una comida que ya no está en el detalle: los dos
  // números en la misma pantalla, y sin cuadrar.
  const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
  for (const [dia, arr] of Object.entries(historyDetail)) {
    if (!Array.isArray(arr) || !arr.length) continue;
    const quedan = arr.filter(e => !muertas.has(`${dia}#${e && e.id}`));
    if (quedan.length === arr.length) continue;
    if (!quedan.length) { delete history[dia]; delete historyDetail[dia]; continue; }
    historyDetail[dia] = quedan;
    const t = quedan.reduce((a, e) => ({
      kcal: a.kcal + (Number(e.kcal) || 0), p: a.p + (Number(e.p) || 0),
      c: a.c + (Number(e.c) || 0), g: a.g + (Number(e.g) || 0),
    }), { kcal: 0, p: 0, c: 0, g: 0 });
    history[dia] = {
      kcal: Math.round(t.kcal), p: r1(t.p), c: r1(t.c), g: r1(t.g),
      water: (history[dia] && history[dia].water) || 0,
    };
  }
}

// Cuando la lectura falla, prueba la conexión paso a paso y devuelve la causa
// más probable, para no mostrar solo "no se pudo conectar".
async function mtDiagnostico(mealtrackerId) {
  if (mtApiBase()) {
    const token = await mtApiToken(true);
    if (!token) return 'No pude autenticarme con la app del Mealtracker (modo seguro). Revisa en Ajustes la URL de la app y la contraseña de coach, y que la app esté en línea.';
    const res = await mtApiGet(`/api/coach-data?action=detail&user_id=${encodeURIComponent(mealtrackerId)}`);
    if (!res) return 'Me autentiqué con la app del Mealtracker, pero la lectura falló (puede ser algo temporal de la app). Intenta de nuevo en unos minutos.';
    return 'La app del Mealtracker respondió, pero este cliente no tiene datos allá. Revisa el vínculo en Ajustes → "Sincronizar clientes".';
  }
  const mt = mtClient();
  if (!mt) return 'No hay conexión configurada: llena la URL y la anon key del Mealtracker en config.js o en Ajustes.';
  const { error } = await mt.from('user_data').select('user_id').limit(1);
  if (error) return `El Supabase del Mealtracker devolvió un error: "${error.message}". Si el proyecto está pausado (el plan gratis se pausa tras ~1 semana sin uso), reactívalo en supabase.com.`;
  return 'Conecté al Supabase del Mealtracker pero no obtuve datos. Si activaste RLS en la tabla user_data, el modo directo ya no sirve: configura el modo seguro en Ajustes. Si no, revisa el vínculo del cliente en Ajustes → "Sincronizar clientes".';
}

// Convierte semana ISO (YYYY-Www) a rango [fecha_lunes, fecha_domingo]
function semanaISOToRange(semanaISO) {
  const [y, w] = semanaISO.split('-W').map(Number);
  // 4 de enero está siempre en la semana ISO 1
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const jan4Dow = jan4.getUTCDay() || 7;
  const week1Mon = new Date(jan4);
  week1Mon.setUTCDate(jan4.getUTCDate() - (jan4Dow - 1));
  const start = new Date(week1Mon);
  start.setUTCDate(week1Mon.getUTCDate() + (w - 1) * 7);
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 6);
  return [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];
}

// Trae el resumen de una semana del cliente (fusionando sus cuentas duplicadas)
async function getMealtrackerWeek(cliente, semanaISO) {
  const d = await getMealtrackerDataMerged(cliente);
  if (!d) return null;
  return resumenSemanaDeData(d, semanaISO);
}

// ─── REGLA ÚNICA DE "DÍA REGISTRADO" ────────────────────────────────────
// Toda la app cuenta un día como registrado con ESTE criterio y con ningún
// otro. Antes convivían dos: la sección Nutrición contaba kcal>0 O detalle,
// y la adherencia rápida contaba solo kcal>0 — con lo que el mismo cliente
// salía con 5/7 en un tablero y 4/7 en el otro. El criterio bueno es el del
// Mealtracker: si la fecha existe en history, el cliente abrió y registró ese
// día (aunque el total quede en 0 tras borrar una comida) o hay detalle.
function diaRegistradoMT(tot, det) {
  if (Array.isArray(det) && det.length > 0) return true;
  return !!tot && typeof tot === 'object';
}

// Cuenta los días de una semana a partir de un blob de datos ya fusionado.
// El día en curso ya viene plegado dentro de history por
// getMealtrackerDataMerged(): acá no se vuelve a inyectar (hacerlo dos veces
// con reglas distintas era otra fuente de descuadre).
function resumenSemanaDeData(d, semanaISO) {
  const goals = d.goals || {};
  const history = d.history || {};
  const detalle = d.historyDetail || {};
  const [ini, fin] = semanaISOToRange(semanaISO);

  const dias = [];
  for (const fecha of nutFechasSemana(semanaISO)) {
    const tot = history[fecha];
    if (!diaRegistradoMT(tot, detalle[fecha])) continue;
    dias.push({
      fecha,
      kcal: Number(tot?.kcal || 0), p: Number(tot?.p || 0),
      c: Number(tot?.c || 0), g: Number(tot?.g || 0),
    });
  }

  if (dias.length === 0) {
    return { dias: 0, kcal_avg: null, prote_avg: null, carbos_avg: null, grasas_avg: null, goals, rango: [ini, fin] };
  }
  const avg = (k) => Math.round(dias.reduce((a, b) => a + b[k], 0) / dias.length);
  return {
    dias: dias.length,
    kcal_avg: avg('kcal'),
    prote_avg: avg('p'),
    carbos_avg: avg('c'),
    grasas_avg: avg('g'),
    goals,
    rango: [ini, fin],
  };
}

// Meta del mealtracker VIGENTE en una semana dada (usa goals_history si el
// cliente lo tiene — trazabilidad: la semana vieja se compara con SU meta).
function goalsDeSemanaMT(d, semanaISO) {
  const [, fin] = semanaISOToRange(semanaISO);
  return goalsMTEnFecha(d, fin);
}

// Meta VIGENTE en UNA fecha. Es la misma función goalsEnFecha() del
// CoachDashboard del Mealtracker: cada día del histórico se juzga contra la
// meta que regía ESE día, así cambiar la meta hoy no reescribe el pasado.
// Normaliza además el formato viejo ({calories, protein, carbs, fat}) al
// nuevo ({kcal,p,c,g}) — sin esto, un cliente antiguo salía "sin meta" en el
// CRM y con meta en el Mealtracker.
function goalsMTEnFecha(d, fecha) {
  const hist = Array.isArray(d.goals_history) ? d.goals_history : null;
  let g = null;
  if (hist && hist.length) {
    for (const h of hist) { if (h.since <= fecha) g = h; else break; }
    g = g || hist[0];
  }
  return normalizarGoalsMT(g || d.goals || {});
}

function normalizarGoalsMT(g) {
  const n = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : null; };
  const o = g || {};
  return {
    kcal: n(o.kcal ?? o.calories),
    p: n(o.p ?? o.protein),
    c: n(o.c ?? o.carbs),
    g: n(o.g ?? o.fat),
  };
}

// ─── Quick view: adherencia últimas 3 semanas (Seguimiento y ficha) ──────
// Entreno desde los seguimientos del CRM; alimentación EN VIVO desde el
// mealtracker. Async: el contenedor arranca en "Cargando…" y se llena solo.
async function quickAdherencia3Sem(c, contId, segsPre) {
  const el = document.getElementById(contId);
  if (!el) return;
  try {
    const s0 = fmt.semanaISO();
    const s1 = fmt.semanaPrev(s0);
    const s2 = fmt.semanaPrev(s1);
    const semanas = [s2, s1, s0];
    const [segs, mtData] = await Promise.all([
      segsPre ? Promise.resolve(segsPre) : db.seguimientos.listCliente(c.id),
      getMealtrackerDataMerged(c).catch(() => null),
    ]);
    const bySem = new Map((segs || []).map(s => [s.semana, s]));
    // Como las barras de la app: una barra por semana del color de entreno,
    // la raya punteada es lo planeado; debajo, la comida de esa semana.
    const C = window.EM_COLOR || { entreno: '#5F6670', comida: '#46965A' };
    const cols = semanas.map((sem, i) => {
      const tag = i === 2 ? 'En curso' : i === 1 ? 'Pasada' : 'Hace 2';
      const sg = bySem.get(sem);
      const entPct = sg && sg.dias_planeados ? Math.round(((sg.dias_asistidos || 0) / sg.dias_planeados) * 100) : null;
      const ent = sg && sg.dias_planeados ? `${sg.dias_asistidos ?? 0}/${sg.dias_planeados}` : '—';
      let ali = null, aliPct = null;
      if (mtData) {
        const r = resumenSemanaDeData(mtData, sem);
        ali = `${r.dias}/7`;
        const g = goalsDeSemanaMT(mtData, sem);
        if (r.kcal_avg != null && g && g.kcal) aliPct = Math.round((r.kcal_avg / g.kcal) * 100);
      }
      const alto = entPct == null ? 0 : Math.min(100, entPct);
      return `<div class="em-qa-col" data-em-qa="${i}">
        <div class="em-qa-zona"><span class="em-qa-meta"></span>
          <span class="em-qa-barra" style="height:${Math.max(alto, entPct == null ? 0 : 4)}%;background:${C.entreno};opacity:${entPct != null && entPct >= 100 ? 1 : .45}"></span>
          <span class="em-qa-num">${ent}${entPct != null ? `<small>${entPct} %</small>` : ''}</span></div>
        <div class="em-qa-sem">${tag} · ${fmt.labelSemana(sem)}</div>
        <div class="em-qa-com"><i style="background:${C.comida}"></i>${ali ? `Comida ${ali}${aliPct != null ? ` · ${aliPct} % kcal` : ''}` : 'Comida sin datos'}</div>
      </div>`;
    });
    el.innerHTML = `<div class="em-qa">${cols.join('')}</div>
      <div class="text-[11px] text-slate-400 mt-2">Barra: entrenos asistidos de los planeados (la raya punteada es lo planeado). Comida: días con registro de 7 y % de kcal contra la meta de esa semana.</div>`;
  } catch (e) {
    el.innerHTML = '<div class="text-xs text-slate-400">No se pudo cargar la adherencia rápida</div>';
  }
}

// ─── Vinculación MANUAL cliente CRM ↔ cuenta Mealtracker ────────────────
// Para cuando el nombre no matchea solo (el cliente escribió "Juan M." en
// la app). Lista todas las cuentas ordenadas por parecido; un clic guarda
// el vínculo en clientes.mealtracker_id y los envíos de meta salen directo.
window.vincularMealtrackerMenu = async (clienteId) => {
  const c = await db.clientes.get(clienteId);
  if (!c) return;
  toast('⏳ Buscando cuentas en el Mealtracker…');
  const users = await listarClientesMealtracker(true);
  if (!users.length) { toast('No pude listar las cuentas del Mealtracker (revisa la conexión en Ajustes)'); return; }
  const conScore = users.map(u => ({ ...u, score: similitudNombre(c.nombre, u.name) }))
    .sort((a, b) => b.score - a.score);
  openModal(modalShell(`Vincular a ${escapeHtml(c.nombre)}`, `
    <div class="space-y-2">
      <p class="text-xs text-slate-500">Elige la cuenta del Mealtracker que corresponde a este cliente (así escribió su nombre en la app). El vínculo queda guardado y no se vuelve a preguntar.</p>
      <div class="max-h-96 overflow-y-auto space-y-1">
        ${conScore.map(u => `
          <button class="w-full flex items-center justify-between text-left px-3 py-2 rounded-lg border ${u.score >= 85 ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'} hover:bg-slate-50"
            onclick="confirmarVinculoMealtracker('${c.id}', '${u.user_id}')">
            <span class="text-sm">${escapeHtml(u.name || '(sin nombre)')}</span>
            <span class="text-[10px] text-slate-400">${u.score}% parecido${u.updated_at ? ' · activo ' + fmt.fechaCorta(String(u.updated_at).slice(0, 10)) : ''}</span>
          </button>`).join('')}
      </div>
    </div>
  `));
};
window.confirmarVinculoMealtracker = async (clienteId, mtId) => {
  const { error } = await sb.from('clientes').update({ mealtracker_id: mtId }).eq('id', clienteId);
  if (error) { toast('✗ ' + error.message); return; }
  invalidarCache('clientes');
  closeModal();
  toast('✓ Vinculado. Ya puedes enviarle la meta nutricional y ver su adherencia.');
};

// ─── Push manual al teléfono del cliente ────────────────────────────────
// El coach escribe el mensaje y llega como notificación push al instante
// (a todos los dispositivos donde el cliente activó los recordatorios).
window.enviarPushManual = async (clienteId) => {
  const c = await db.clientes.get(clienteId);
  if (!c) return;
  if (!mtApiBase()) { toast('El push manual necesita el modo seguro del Mealtracker (Ajustes: URL de la app + contraseña de coach).'); return; }
  const msg = prompt(`📲 Mensaje push para ${c.nombre}\n\n(Llega a su teléfono como notificación, con "Tu coach" de título)`);
  if (!msg || !msg.trim()) return;
  toast('⏳ Enviando…');
  const mtId = c.mealtracker_id || await resolverMealtrackerId(c);
  const res = await mtApiPost('/api/push-send', { user_id: mtId || undefined, name: c.nombre, body: msg.trim() });
  if (res && res.ok) toast(`✓ Push enviado a ${c.nombre} (${res.sent} dispositivo${res.sent === 1 ? '' : 's'})`);
  else toast(`✗ ${res?.causa || 'No se pudo enviar (revisa la conexión al Mealtracker)'}`, 6000);
};

// Campo de texto largo colapsable (patrón <details> de las notas): muestra
// las primeras líneas y el resto al clic — no se come la visual de la ficha.
function campoColapsable(label, valor, cls = 'text-slate-700', extra = '') {
  if (!valor) return '';
  const v = escapeHtml(valor);
  if (valor.length <= 140) {
    return `<div class="${cls} text-xs mt-1"><span class="font-semibold">${label}:</span> ${v}${extra}</div>`;
  }
  return `<details class="${cls} text-xs mt-1">
    <summary class="cursor-pointer"><span class="font-semibold">${label}:</span> ${escapeHtml(valor.slice(0, 140))}… <span class="text-blue-600 font-semibold">ver todo</span></summary>
    <div class="whitespace-pre-line bg-white rounded-lg p-2 mt-1 max-h-72 overflow-y-auto">${v}${extra}</div>
  </details>`;
}

// Lista todos los clientes del mealtracker (con cache de 60s)
async function listarClientesMealtracker(force = false) {
  if (!mtConfigured()) return [];
  const ahora = Date.now();
  if (!force && _mtUsersCache && (ahora - _mtUsersCacheTime) < 60000) return _mtUsersCache;
  if (mtApiBase()) {
    const res = await mtApiGet('/api/coach-data?action=list');
    _mtUsersCache = (res?.clients || []).map(c => ({ user_id: c.user_id, name: c.name, updated_at: c.updated_at }));
    _mtUsersCacheTime = ahora;
    return _mtUsersCache;
  }
  const mt = mtClient();
  const { data } = await mt.from('user_data').select('user_id, name, updated_at').order('updated_at', { ascending: false });
  _mtUsersCache = data || [];
  _mtUsersCacheTime = ahora;
  // Lista vacía por el camino directo = casi siempre RLS, no "no hay clientes".
  // Con RLS encendida y sin políticas, Supabase devuelve [] SIN error: el CRM
  // no falla, simplemente muestra "no registró nada" para todo el mundo, que
  // es indistinguible de la verdad. Un coach con el Mealtracker conectado
  // siempre tiene al menos una cuenta, así que cero es la señal.
  if (!_mtUsersCache.length) {
    _mtLecturaBloqueada = true;
    console.warn('[Mealtracker] Lectura directa devolvió 0 cuentas. Suele ser RLS activada en user_data sin políticas: configura la API de coach en Ajustes (URL de la app + contraseña de coach).');
  } else {
    _mtLecturaBloqueada = false;
  }
  return _mtUsersCache;
}

// Por qué no hay datos del Mealtracker: null = no lo sabemos / todo bien.
// Lo consultan la vista de Nutrición y la herramienta del asistente para no
// afirmar "no registró nada" cuando en realidad no pudieron leer.
function mtMotivoSinDatos() {
  if (mtApiBase()) return null;              // el camino seguro sí lee
  if (!mtClient()) return 'El Mealtracker no está conectado en el CRM.';
  if (_mtLecturaBloqueada) {
    return 'No pude LEER el Mealtracker: la lectura directa con la llave pública devuelve cero cuentas, '
         + 'que es lo que pasa cuando user_data tiene RLS activada sin políticas. '
         + 'Configura la API de coach en Ajustes (URL de la app + contraseña de coach). '
         + 'OJO: esto NO significa que el cliente no haya registrado nada.';
  }
  return null;
}
window.mtMotivoSinDatos = mtMotivoSinDatos;

// Auto-match transparente por nombre. Devuelve el mealtracker_id resuelto (usando
// el guardado si existe, o buscando por nombre y guardándolo si hay match ≥85%).
async function resolverMealtrackerId(cliente) {
  if (!cliente) return null;
  if (cliente.mealtracker_id) return cliente.mealtracker_id;
  if (!mtConfigured()) return null;

  const users = await listarClientesMealtracker();
  if (!users.length) return null;

  // Buscar mejor match por nombre. Si hay varias filas del mismo nombre, tomar la más reciente.
  const nombresNorm = {};
  for (const u of users) {
    const n = normalizeName(u.name);
    if (!nombresNorm[n] || u.updated_at > nombresNorm[n].updated_at) nombresNorm[n] = u;
  }

  // Se prueba contra el nombre actual y contra los anteriores: la cuenta del
  // Mealtracker guarda el nombre con el que el cliente se registró, que tras
  // un renombrado en el CRM ya no es el mismo.
  const candidatos = [cliente.nombre, ...(cliente.nombres_alternos || [])].filter(Boolean);
  let mejor = null;
  for (const u of Object.values(nombresNorm)) {
    for (const cand of candidatos) {
      const score = similitudNombre(cand, u.name);
      if (!mejor || score > mejor.score) mejor = { ...u, score };
    }
  }

  if (mejor && mejor.score >= 85) {
    // Guardar el vínculo en el cliente
    await sb.from('clientes').update({ mealtracker_id: mejor.user_id }).eq('id', cliente.id);
    invalidarCache('clientes');
    return mejor.user_id;
  }
  return null;
}

function normalizeName(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

// Similitud de nombres para matching (0-100)
function similitudNombre(a, b) {
  const na = normalizeName(a), nb = normalizeName(b);
  if (na === nb) return 100;
  const ta = new Set(na.split(' ')), tb = new Set(nb.split(' '));
  const inter = [...ta].filter(x => tb.has(x)).length;
  const union = new Set([...ta, ...tb]).size;
  // SUBCONJUNTO = misma persona: en la app el cliente casi nunca escribe su
  // nombre completo ("Juan Mariño" vs "Juan Sebastián Mariño" del CRM daba
  // 67% y el envío de metas fallaba con "no sincronizado"). Con 2+ palabras
  // en común y un nombre contenido en el otro, se considera match (90).
  const minLen = Math.min(ta.size, tb.size);
  if (inter >= 2 && inter === minLen) return 90;
  return Math.round((inter / union) * 100);
}


const $  = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
// `view` es el destino de escritura de la vista actual. Es `let` a propósito:
// la doble pantalla de Seguimiento redirige temporalmente las secciones
// (Entrenamiento, Nutrición, Composición) a la columna derecha en vez del
// contenedor principal, sin tener que tocar ni una línea de esas secciones —
// todas escriben en `view` y `view` es lo que se mueve.
const VIEW_ROOT = $('#view');
let view = VIEW_ROOT;
// Ejecuta `fn` escribiendo en `destino`. Restaura siempre, aunque `fn` falle.
// Al salir del todo se vuelve al contenedor principal a la fuerza: si alguna
// sección quedó a medio camino, el siguiente repintado no hereda un destino
// que ya no existe.
let _vistaProf = 0;
async function conVista(destino, fn) {
  const antes = view;
  _vistaProf++;
  view = destino;
  try { return await fn(); }
  finally { _vistaProf--; view = _vistaProf > 0 ? antes : VIEW_ROOT; }
}
const modal = $('#modal');
const modalContent = $('#modal-content');
const modalBox = $('#modal-box');
const toastEl = $('#toast');
const loginScreen = $('#login-screen');
const appScreen = $('#app-screen');
const bootScreen = $('#boot-screen');

let _settings = { usd_cop_rate: 4000, nombre_coach: 'Coach', mealtracker_url: '', mealtracker_anon_key: '',
                  guia_alimentacion: '', guia_entrenamiento: '', guia_mealtracker: '' };
let _clientesCache = null;
let _selectedClienteId = null;
let _segIrA = null;   // el cliente al que se llegó con «Hacer seguimiento» (aunque no esté activo)
let _segView = 'focus';
let _segMovil = 'lista';
// Mesa de trabajo de Seguimiento: a pantalla completa, en 3 columnas (se recuerda).
// Seguimiento por cliente: «Semana» (sus datos y mensajes) o «Diálogo» (el guion del check-in).
let _segModo = (() => { try { return localStorage.getItem('crm:segModo') === 'dialogo' ? 'dialogo' : 'semana'; } catch (e) { return 'semana'; } })();
let _segMesa = (() => { try { return localStorage.getItem('crm:segMesa') === '1'; } catch (e) { return false; } })();   // en el teléfono, Seguimiento muestra la lista o el cliente
// ¿Se está viendo la versión móvil? (movil.js pone la clase)
const enMovil = () => document.body.classList.contains('modo-movil');
let _pagosView = 'table';
// Lo que la app del cliente le está mostrando AHORA sobre su pago. Se pide al
// Mealtracker en una sola llamada (no una por cliente) y se guarda aquí.
let _avisosApp = null;      // { [nombre]: {due, motivo, meses, visto, …} }
let _avisosAppError = null;
let _pagosYear = new Date().getFullYear();
// La tabla de Pagos muestra 12 meses seguidos que cruzan de año: desde 2 meses
// atrás hasta 9 adelante (en diciembre: oct, nov, dic y ya el año siguiente).
// Las flechas la corren de 3 en 3 meses; «Hoy» la vuelve a poner.
const pagSumarMes = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
let _pagosDesde = null;
const pagDesdeInicial = () => pagSumarMes(new Date().toISOString().slice(0, 7), -2);
let _pendientesFilter = 'todos';

// =====================================================
// UTILS
// =====================================================
const fmt = {
  // Fecha local (no UTC): con toISOString() en Colombia el día/mes cambiaba desde las 7pm
  hoy: () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  mesActual: () => fmt.hoy().slice(0, 7),
  fecha: (s) => s ? new Date(s + (String(s).length === 10 ? 'T00:00:00' : '')).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' }) : '—',
  _corta: {},
  fechaCorta: (s) => s ? (fmt._corta[s] ||= new Date(s + 'T00:00:00').toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })) : '—',
  money: (n, m = 'COP') => {
    const v = Number(n || 0);
    if (m === 'USD') return `USD ${v.toFixed(0)}`;
    return `COP ${v.toLocaleString('es-CO')}`;
  },
  moneyCop: (n) => `COP ${Number(n || 0).toLocaleString('es-CO')}`,
  mesEs: (ym) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('es-CO', { month: 'short' }).replace('.', '');
  },
  // "hace 2 horas", "hace 3 días". Para decir cuándo el cliente vio algo en su
  // app sin obligar a leer una marca de tiempo.
  hace: (iso) => {
    if (!iso) return '';
    const ms = Date.now() - Date.parse(iso);
    if (!Number.isFinite(ms) || ms < 0) return 'hace un momento';
    const min = Math.floor(ms / 60000);
    if (min < 2) return 'hace un momento';
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `hace ${h} h`;
    const d = Math.floor(h / 24);
    if (d === 1) return 'ayer';
    if (d < 30) return `hace ${d} días`;
    const me = Math.floor(d / 30);
    return me === 1 ? 'hace un mes' : `hace ${me} meses`;
  },
  // Guardado: en Pagos se pide miles de veces y armar cada fecha es caro.
  _mes: {},
  mesEsLargo: (ym) => {
    if (fmt._mes[ym]) return fmt._mes[ym];
    const [y, m] = ym.split('-').map(Number);
    return (fmt._mes[ym] = new Date(y, m - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }));
  },
  semanaISO: (d = new Date()) => {
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
    return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  },
  semanaPrev: (s) => {
    // Restar 7 días al lunes de la semana y rederivar (algunos años tienen 53 semanas ISO)
    const [ini] = semanaISOToRange(s);
    const d = new Date(ini + 'T00:00:00');
    d.setDate(d.getDate() - 7);
    return fmt.semanaISO(d);
  },
  semanaNext: (s) => {
    const [ini] = semanaISOToRange(s);
    const d = new Date(ini + 'T00:00:00');
    d.setDate(d.getDate() + 7);
    return fmt.semanaISO(d);
  },
  labelSemana: (s) => {
    const [y, w] = s.split('-W').map(Number);
    return `S${w} '${String(y).slice(2)}`;
  },
  // Rango lunes-domingo de una semana ISO, compacto pero claro:
  //   misma mes  → "1–7 sep"
  //   cruza mes  → "29 sep – 5 oct"
  rangoSemana: (s) => {
    if (!s || !String(s).includes('-W')) return '';
    const [ini, fin] = semanaISOToRange(s);
    const di = new Date(ini + 'T00:00:00');
    const df = new Date(fin + 'T00:00:00');
    const mes = (d) => d.toLocaleDateString('es-CO', { month: 'short' }).replace('.', '');
    const mi = mes(di), mf = mes(df);
    return mi === mf
      ? `${di.getDate()}–${df.getDate()} ${mf}`
      : `${di.getDate()} ${mi} – ${df.getDate()} ${mf}`;
  },
  diasDesde: (s) => {
    if (!s) return null;
    const a = new Date(s + (String(s).length === 10 ? 'T00:00:00' : ''));
    return Math.floor((Date.now() - a) / 86400000);
  },
  diasEntre: (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000),
  mesesDesde: (s) => {
    if (!s) return null;
    const a = new Date(s + 'T00:00:00');
    const now = new Date();
    return (now.getFullYear() - a.getFullYear()) * 12 + (now.getMonth() - a.getMonth());
  },
};

const PALETA = ['from-pink-400 to-pink-600','from-blue-400 to-blue-600','from-teal-400 to-teal-600','from-violet-400 to-violet-600','from-orange-400 to-orange-600','from-emerald-400 to-emerald-600','from-red-400 to-red-600','from-amber-400 to-amber-600','from-cyan-400 to-cyan-600','from-fuchsia-400 to-fuchsia-600'];

const helpers = {
  iniciales: (nombre) => (nombre || '?').trim().split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase(),
  color: (nombre) => {
    const s = nombre || '?';
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % PALETA.length;
    return PALETA[Math.abs(h)];
  },
  avatar: (nombre, size = 10) => `<div class="w-${size} h-${size} rounded-full bg-gradient-to-br ${helpers.color(nombre)} flex items-center justify-center text-white font-bold flex-shrink-0" style="font-size:${size <= 9 ? '0.75rem' : '0.95rem'}">${escapeHtml(helpers.iniciales(nombre))}</div>`,
  avatarBig: (nombre) => `<div class="w-14 h-14 rounded-2xl bg-gradient-to-br ${helpers.color(nombre)} flex items-center justify-center text-white font-bold text-xl shadow-sm">${escapeHtml(helpers.iniciales(nombre))}</div>`,
  promedioAdh: (s) => {
    if (!s) return null;
    const vals = [s.adherencia_entreno, s.adherencia_alimentacion].filter(v => v !== null && v !== undefined);
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  },
  pctAsistencia: (s) => {
    if (!s || !s.dias_planeados || s.dias_asistidos === null || s.dias_asistidos === undefined) return null;
    return Math.round((s.dias_asistidos / s.dias_planeados) * 100);
  },
  edadDe: (fechaNac) => {
    if (!fechaNac) return null;
    const n = new Date(fechaNac + 'T00:00:00');
    const hoy = new Date();
    let edad = hoy.getFullYear() - n.getFullYear();
    const m = hoy.getMonth() - n.getMonth();
    if (m < 0 || (m === 0 && hoy.getDate() < n.getDate())) edad--;
    return edad;
  },
  diasHastaCumple: (fechaNac) => {
    if (!fechaNac) return null;
    const n = new Date(fechaNac + 'T00:00:00');
    // Hoy a las 00:00: así el cumpleaños de HOY da 0 (antes, pasada la
    // medianoche, se iba al año siguiente y nunca salía «Hoy»).
    const ahora = new Date();
    const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    let prox = new Date(hoy.getFullYear(), n.getMonth(), n.getDate());
    if (prox < hoy) prox = new Date(hoy.getFullYear() + 1, n.getMonth(), n.getDate());
    return Math.round((prox - hoy) / 86400000);
  },
  diaPagoEnMes: (cliente, mes) => {
    if (!cliente.dia_pago) return null;
    const [y, m] = mes.split('-').map(Number);
    return new Date(y, m - 1, Math.min(cliente.dia_pago, 28)).toISOString().slice(0, 10);
  },
  enRiesgo: (cliente, seguimientos) => {
    if (cliente.estado !== 'activo') return false;
    const segs = (seguimientos || []).filter(s => s.cliente_id === cliente.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
    if (!segs.length) return fmt.mesesDesde(cliente.fecha_inicio) >= 1;
    const dias = fmt.diasDesde(segs[0].fecha);
    if (dias > 14) return true;
    if (segs.length >= 3) {
      const a = helpers.promedioAdh(segs[0]);
      const b = helpers.promedioAdh(segs[1]);
      const c = helpers.promedioAdh(segs[2]);
      if (a !== null && b !== null && c !== null && a < b - 0.5 && b < c - 0.5) return true;
    }
    return false;
  },
};

// ===== Constantes de coaching =====
const PAL_MAP = {
  sedentario: 1.2,
  ligero: 1.375,
  moderado: 1.55,
  activo: 1.725,
  muy_activo: 1.9,
};

const OBJETIVOS_KCAL = [
  { key: 'deficit_30', label: 'Déficit -30% (agresivo)', pct: -0.30 },
  { key: 'deficit_25', label: 'Déficit -25%', pct: -0.25 },
  { key: 'deficit_20', label: 'Déficit -20% (moderado)', pct: -0.20 },
  { key: 'deficit_15', label: 'Déficit -15%', pct: -0.15 },
  { key: 'deficit_10', label: 'Déficit -10% (suave)', pct: -0.10 },
  { key: 'deficit_5',  label: 'Déficit -5%', pct: -0.05 },
  { key: 'mantener',   label: 'Mantenimiento', pct: 0 },
  { key: 'superavit_5',  label: 'Superávit +5%', pct: 0.05 },
  { key: 'superavit_10', label: 'Superávit +10% (recomp)', pct: 0.10 },
  { key: 'superavit_15', label: 'Superávit +15%', pct: 0.15 },
  { key: 'superavit_20', label: 'Superávit +20%', pct: 0.20 },
  { key: 'superavit_25', label: 'Superávit +25%', pct: 0.25 },
  { key: 'superavit_30', label: 'Superávit +30% (agresivo)', pct: 0.30 },
];

// Objetivos del cliente: chips multi-selección. Se guardan como texto plano
// ("Recomposición, Fuerza, …") para no cambiar la columna ni los reportes.
const OBJETIVOS_TAGS = [
  ['⚖️', 'Recomposición'], ['🤸', 'Movilidad'], ['🏋️', 'Fuerza'], ['🤾', 'Calistenia'],
  ['❤️', 'Salud'], ['🌱', 'Longevidad'], ['🔥', 'Bajar grasa'], ['💪', 'Ganar masa'],
  ['📈', 'Resistencia'], ['🧠', 'Hábitos'],
];

const FASES_PROGRAMA = [
  { key: 'preparacion',    label: '🟢 Preparación / onboarding' },
  { key: 'bloque_fuerza',  label: '🏋️ Bloque de fuerza' },
  { key: 'hipertrofia',    label: '💪 Hipertrofia' },
  { key: 'cutting',        label: '🔥 Cutting / definición' },
  { key: 'recomposicion',  label: '⚖️ Recomposición' },
  { key: 'mantenimiento',  label: '🎯 Mantenimiento' },
  { key: 'deload',         label: '😴 Deload / descarga' },
];

// Encuesta de actividad — modelo ADITIVO CONTINUO en vez de puntos
// abstractos: cada respuesta guarda su efecto real sobre el PAL (o los días,
// en el caso del cardio) y el PAL final es la SUMA sobre la base sedentaria
// (1.2). Más preciso que los 5 cajones fijos: dos personas "moderadas" ya no
// reciben el mismo 1.55 si una camina 12.000 pasos y la otra 5.000.
//  · Pasos diarios = NEAT, el gran diferenciador del gasto (hasta +0.20).
//  · El TIPO de cardio pesa distinto: caminata suave < cardio moderado <
//    deporte < cardio intenso (efecto POR DÍA de práctica).
//  · Se eliminó "¿deportes recreativos los fines de semana?" — redundaba
//    con los días/semana de cardio o deporte.
const ENCUESTA_ACTIVIDAD = [
  {
    key: 'q_trabajo',
    label: '¿Cómo es su trabajo?',
    opts: [ ['Oficina/sedentario', 0], ['Mixto / de pie', 0.07], ['Físico', 0.15] ],
  },
  {
    key: 'q_pasos',
    label: '¿Cuántos pasos diarios promedia? (ideal: que mire el conteo de su teléfono o reloj)',
    opts: [ ['<5.000', 0], ['5.000-7.500', 0.05], ['7.500-10.000', 0.10], ['10.000-12.500', 0.15], ['>12.500', 0.20] ],
  },
  {
    key: 'q_fuerza',
    label: '¿Cuántos días a la semana entrena fuerza?',
    opts: [ ['0', 0], ['1-2', 0.03], ['3-4', 0.07], ['5 o más', 0.11] ],
  },
  {
    key: 'q_cardio_dias',
    label: '¿Cuántos días a la semana hace cardio o deporte (aparte de la fuerza)?',
    opts: [ ['0', 0], ['1-2', 1.5], ['3-5', 4], ['6 o más', 6] ],
  },
  {
    key: 'q_cardio_tipo',
    label: '¿De qué tipo, principalmente?',
    opts: [
      ['Caminatas suaves', 0.015],
      ['Cardio moderado (trote, bici, natación, clases)', 0.03],
      ['Deporte (fútbol, tenis, básquet…)', 0.035],
      ['Cardio intenso / HIIT', 0.045],
    ],
  },
];

function nivelDesdeEncuesta(respuestas) {
  const r = respuestas || {};
  // Compatibilidad: encuestas guardadas con el formato viejo (puntos
  // enteros, claves q_cardio/q_deportes) se evalúan con la escala vieja.
  if (r.q_deportes != null || r.q_cardio != null) {
    const total = Object.values(r).reduce((a, b) => a + Number(b || 0), 0);
    if (total <= 3) return { nivel: 'sedentario', pal: 1.2, total };
    if (total <= 6) return { nivel: 'ligero', pal: 1.375, total };
    if (total <= 9) return { nivel: 'moderado', pal: 1.55, total };
    if (total <= 12) return { nivel: 'activo', pal: 1.725, total };
    return { nivel: 'muy_activo', pal: 1.9, total };
  }

  // La suma aditiva es SOLO el clasificador: ubica a la persona en el nivel
  // correcto con más señal (pasos + tipo de cardio). El PAL asignado es
  // SIEMPRE el factor canónico de la bibliografía (FAO/OMS vía PAL_MAP) —
  // nada de decimales inventados fuera de la evidencia. Cortes = punto
  // medio entre factores canónicos (se asigna el nivel más cercano).
  const num = (k) => Number(r[k] || 0);
  const cardio = +(num('q_cardio_dias') * (num('q_cardio_tipo') || 0.03)).toFixed(3);
  const score = Math.round((1.2 + num('q_trabajo') + num('q_pasos') + num('q_fuerza') + cardio) * 100) / 100;
  const nivel = score < 1.29 ? 'sedentario' : score < 1.46 ? 'ligero' : score < 1.64 ? 'moderado' : score < 1.81 ? 'activo' : 'muy_activo';
  const pal = PAL_MAP[nivel];
  const desglose = `clasificador: 1.2 + trabajo ${num('q_trabajo')} + pasos ${num('q_pasos')} + fuerza ${num('q_fuerza')} + cardio ${cardio} = ${score} → nivel ${nivel.replace('_', ' ')} → PAL ${pal} (FAO/OMS)`;
  return { nivel, pal, total: score, desglose };
}

// ===== Cálculo de meta nutricional =====
// Métodos y respaldo científico (ver también GUIA_MACROS para los rangos):
//  · BMR con %grasa conocido → Katch-McArdle (usa masa magra; el gasto basal
//    lo determina el tejido metabólicamente activo, no el peso total).
//  · BMR sin %grasa → Mifflin-St Jeor (1990), la ecuación con mejor precisión
//    poblacional según la revisión sistemática de la ADA (Frankenfield 2005).
//  · TDEE = BMR × PAL (factores de actividad FAO/OMS 1985 / Black 1996).
//  · Ajuste calórico como % del TDEE (déficit/superávit gradual).
//  · Proteína en g/kg (así la dosifica la evidencia: ISSN 2017, Morton 2018,
//    Helms 2014) — NUNCA como % de las kcal, porque la necesidad de proteína
//    depende de la masa corporal, no de cuánta energía se coma.
//  · Grasa como % de las kcal (configurable; AMDR 20-35%, IOM 2005), con piso
//    de 0.5 g/kg para no comprometer función hormonal (Helms 2014).
//  · Carbohidrato = el resto de las kcal (combustible flexible del entreno).
function calcMetaNutricional({ peso, altura, edad, sexo, grasa_pct, pal, objetivo_pct, proteina_g_kg, grasa_pct_kcal, ajuste_kcal = 0 }) {
  const w = Number(peso), h = Number(altura), a = Number(edad), g = grasa_pct != null && grasa_pct !== '' ? Number(grasa_pct) : null;
  const gkg = Number(proteina_g_kg) || 1.8;
  const fatPct = Math.min(45, Math.max(10, Number(grasa_pct_kcal) || 25));
  if (!w || !h || !a || !sexo || !pal || objetivo_pct == null) return null;

  let bmr, metodo, formula;
  if (g !== null && g > 0 && g < 60) {
    const magra = w * (1 - g / 100);
    bmr = 370 + 21.6 * magra;
    metodo = 'Katch-McArdle';
    formula = `BMR = 370 + 21.6 × masa_magra(${magra.toFixed(1)} kg) = ${bmr.toFixed(0)} kcal`;
  } else {
    const s = sexo === 'M' ? 5 : sexo === 'F' ? -161 : -78;  // "otro" promedio
    bmr = 10 * w + 6.25 * h - 5 * a + s;
    metodo = 'Mifflin-St Jeor';
    formula = `BMR = 10×${w} + 6.25×${h} − 5×${a} ${s >= 0 ? '+' : '−'} ${Math.abs(s)} = ${bmr.toFixed(0)} kcal`;
  }

  const tdee = bmr * pal;
  const kcal = Math.round(tdee * (1 + objetivo_pct));
  const proteina = Math.round(w * gkg);
  const grasas = Math.round(kcal * fatPct / 100 / 9);
  const carbos = Math.round(Math.max(0, kcal - proteina * 4 - grasas * 9) / 4);

  // Derivados para mostrar las tres lecturas de cada macro (g · % kcal · g/kg)
  const pct = (kcalMacro) => Math.round((kcalMacro / kcal) * 100);
  const porKg = (gr) => +(gr / w).toFixed(1);
  const detalle = {
    proteina: { g: proteina, pct: pct(proteina * 4), gkg: porKg(proteina) },
    carbos:   { g: carbos,   pct: pct(carbos * 4),   gkg: porKg(carbos) },
    grasas:   { g: grasas,   pct: pct(grasas * 9),   gkg: porKg(grasas) },
  };

  // Ritmo esperado de cambio de peso (≈7700 kcal por kg de tejido adiposo)
  const cambioSemanalKg = +(((kcal - tdee) * 7) / 7700).toFixed(2);

  // Avisos de seguridad — el cálculo sale igual, pero el coach los ve.
  const avisos = [];
  if (detalle.grasas.gkg < 0.5) avisos.push(`Grasa en ${detalle.grasas.gkg} g/kg — por debajo de 0.5 g/kg puede afectar la función hormonal (Helms 2014). Sube el % de grasa o las kcal.`);
  if (kcal < bmr) avisos.push(`La meta (${kcal} kcal) queda por debajo del BMR (${Math.round(bmr)} kcal). Déficit muy agresivo: úsalo solo por periodos cortos y con supervisión.`);
  if (detalle.carbos.gkg < 2 && objetivo_pct < 0) avisos.push(`Carbohidrato en ${detalle.carbos.gkg} g/kg — con entreno frecuente puede costar rendimiento (referencia mínima ~3 g/kg, Burke 2011).`);
  if (kcal - proteina * 4 - grasas * 9 < 0) avisos.push('Proteína + grasa ya superan las kcal de la meta: el carbo quedó en 0. Baja proteína g/kg o % de grasa.');

  const signo = objetivo_pct >= 0 ? '+' : '';
  const argumento = `Método: ${metodo}${metodo === 'Katch-McArdle' ? ' (usa masa magra; %grasa conocido)' : ' (mayor precisión poblacional; Frankenfield 2005)'}
${formula}
TDEE = BMR × PAL(${pal}) = ${tdee.toFixed(0)} kcal  [factores FAO/OMS]
Meta = TDEE × (1 ${signo}${(objetivo_pct * 100).toFixed(0)}%) = ${kcal} kcal
Ritmo esperado: ${cambioSemanalKg > 0 ? '+' : ''}${cambioSemanalKg} kg/semana aprox.
Proteína: ${w} kg × ${gkg} g/kg = ${proteina} g (${detalle.proteina.pct}% kcal)  [ISSN 2017 · Morton 2018]
Grasas: ${fatPct}% de kcal = ${grasas} g (${detalle.grasas.gkg} g/kg)  [AMDR 20-35%, piso 0.5 g/kg]
Carbos: resto = ${carbos} g (${detalle.carbos.pct}% kcal · ${detalle.carbos.gkg} g/kg)${avisos.length ? '\n⚠️ ' + avisos.join('\n⚠️ ') : ''}`;

  // Versión REDONDEADA de cara al cliente — redondeo DIRECCIONAL, no al más
  // cercano. La precisión de 1625/P146 es falsa (Katch-McArdle ±10%, el
  // etiquetado permite 20% de desvío, y el registro del cliente suma otro
  // 10-20%), y además fomenta rigidez. Reglas:
  //  · kcal a múltiplos de 50: en DÉFICIT hacia ABAJO (el registro promedio
  //    subreporta — redondear abajo deja colchón), en SUPERÁVIT hacia ARRIBA
  //    (el riesgo ahí es quedarse corto), en mantenimiento al más cercano.
  //  · proteína a múltiplos de 5, SIEMPRE hacia ARRIBA (pasarse no cuesta,
  //    quedarse corto sí).
  //  · grasas a múltiplos de 5 hacia ABAJO (libera carbo para el entreno),
  //    sin romper el piso de 0.5 g/kg.
  //  · carbos: el RESTO de las kcal redondeadas — el set del cliente queda
  //    internamente consistente (suma ≈ kcal redondeadas).
  const floor50 = (n) => Math.floor(n / 50) * 50;
  const ceil50 = (n) => Math.ceil(n / 50) * 50;
  // Ajuste fino del coach, de 50 en 50 (cada escalón de objetivo es 5 % ≈ 100
  // kcal; con esto queda 1350 · 1400 · 1450). Lo absorbe el carbo.
  const ajuste = Math.max(-500, Math.min(500, Math.round((Number(ajuste_kcal) || 0) / 50) * 50));
  const kcalRed = Math.max(800, (objetivo_pct < 0 ? floor50(kcal) : objetivo_pct > 0 ? ceil50(kcal) : Math.round(kcal / 50) * 50) + ajuste);
  const proteRed = Math.ceil(proteina / 5) * 5;
  let grasaRed = Math.floor(grasas / 5) * 5;
  if (grasas / w >= 0.5 && grasaRed / w < 0.5) grasaRed = Math.ceil(grasas / 5) * 5; // el redondeo no rompe el piso
  const carbosRed = Math.max(0, Math.round(((kcalRed - proteRed * 4 - grasaRed * 9) / 4) / 5) * 5);
  const redondeo = { kcal: kcalRed, proteina: proteRed, carbos: carbosRed, grasas: grasaRed };

  return { kcal, proteina, grasas, carbos, redondeo, metodo, argumento: argumento + `\nRedondeo para el cliente (direccional): ${redondeo.kcal} kcal${ajuste ? ` (con ajuste fino del coach de ${ajuste > 0 ? '+' : ''}${ajuste} kcal)` : ''} · P${redondeo.proteina} / C${redondeo.carbos} / G${redondeo.grasas} — kcal ${objetivo_pct < 0 ? 'hacia abajo (colchón anti-subreporte en déficit)' : objetivo_pct > 0 ? 'hacia arriba (no quedarse corto en superávit)' : 'al más cercano'}, proteína hacia arriba, grasa hacia abajo, carbo = resto. (Exacto: ${kcal} · P${proteina}/C${carbos}/G${grasas})`, bmr: Math.round(bmr), tdee: Math.round(tdee), detalle, cambioSemanalKg, avisos, grasa_pct_kcal: fatPct };
}

// Guía de rangos por objetivo — respaldo para configurar proteína y grasa.
// Proteína: ISSN position stand (Jäger 2017) 1.4-2.0 g/kg general; Morton et
// al. 2018 (meta-análisis, Br J Sports Med) ~1.6-2.2 g/kg para hipertrofia;
// Helms et al. 2014 (revisión, IJSNEM) 2.3-3.1 g/kg de masa MAGRA en déficit
// (≈2.0-2.7 g/kg de peso total con %grasa moderado) — más proteína protege
// el músculo cuando faltan calorías. Grasa: AMDR 20-35% (IOM 2005), piso 0.5
// g/kg (Helms 2014). Carbo: Burke et al. 2011 (J Sports Sci) 3-5 g/kg entreno
// moderado, 5-7 g/kg volumen alto.
// Bases científicas del cálculo — SIEMPRE visibles en la sección 5 de la
// ficha: nombre del método + explicación en cristiano + la fórmula al lado,
// para que el coach las tenga a la vista y se las vaya aprendiendo.
const FORMULAS_META = [
  ['Mifflin-St Jeor (1990)',
   'Estima las kcal que el cuerpo quema en reposo total (BMR) con peso, estatura, edad y sexo. Es la ecuación más precisa a nivel poblacional (revisión ADA, Frankenfield 2005). Se usa cuando NO conocemos el %grasa.',
   'BMR = 10×peso + 6.25×estatura − 5×edad (+5 H · −161 M)'],
  ['Katch-McArdle',
   'Estima el BMR desde la masa magra: el músculo y los órganos son lo que gasta energía, la grasa casi nada. Más preciso — se usa automáticamente cuando SÍ tenemos el %grasa del cliente.',
   'BMR = 370 + 21.6 × masa magra · magra = peso × (1 − %grasa/100)'],
  ['Factor de actividad PAL (FAO/OMS)',
   'Convierte el gasto en reposo en el gasto REAL del día (TDEE) multiplicando por cuánto se mueve la persona en total: trabajo, pasos, entreno, deporte.',
   'TDEE = BMR × PAL (1.2 sedentario → 1.9 muy activo)'],
  ['Objetivo como % del TDEE + regla de Wishnofsky (1958)',
   'El déficit/superávit se aplica como porcentaje del gasto (gradual y proporcional al tamaño de la persona). Como ~7700 kcal acumuladas ≈ 1 kg de grasa, de ahí sale el ritmo esperado en kg/semana.',
   'Meta = TDEE × (1 ± %) · kg/sem ≈ (Meta − TDEE) × 7 ÷ 7700'],
  ['Proteína en g/kg (ISSN 2017 · Morton 2018 · Helms 2014)',
   'La necesidad de proteína depende de la MASA CORPORAL, no de cuántas calorías se coman — por eso se dosifica en gramos por kg de peso, nunca como %. En déficit se sube (2.0-2.7 g/kg) para proteger el músculo.',
   'Proteína (g) = peso × g/kg elegido'],
  ['Grasa en % de las kcal (AMDR, IOM 2005)',
   'La grasa sí se asigna como fracción de la energía total: el rango aceptable es 20-35% de las kcal, con un PISO de 0.5 g/kg para no comprometer la función hormonal (Helms 2014).',
   'Grasas (g) = Meta × % ÷ 9'],
  ['Carbohidrato = el resto (Burke 2011)',
   'Es el combustible flexible del entreno: recibe todas las kcal que quedan tras cubrir proteína y grasa. Referencia de suficiencia: 3-5 g/kg entreno moderado, 5-7 g/kg volumen alto.',
   'Carbos (g) = (Meta − prote×4 − grasas×9) ÷ 4'],
];

// Referencias bibliográficas completas del cálculo y la distribución.
const BIBLIOGRAFIA_META = [
  'Mifflin MD, St Jeor ST, et al. (1990). "A new predictive equation for resting energy expenditure in healthy individuals". Am J Clin Nutr 51(2):241-247.',
  'Frankenfield D, Roth-Yousey L, Compher C (2005). "Comparison of predictive equations for resting metabolic rate…" (Mifflin-St Jeor, la más precisa). J Am Diet Assoc 105(5):775-789.',
  'McArdle WD, Katch FI, Katch VL. "Exercise Physiology" — fórmula Katch-McArdle sobre masa magra (deriva de Cunningham 1980, Am J Clin Nutr 33:2372-2374).',
  'FAO/OMS/UNU (2001). "Human Energy Requirements" — factores de actividad PAL.',
  'Jäger R, et al. (2017). "ISSN Position Stand: protein and exercise". J Int Soc Sports Nutr 14:20 → proteína 1.4-2.0 g/kg base.',
  'Morton RW, et al. (2018). Meta-análisis proteína e hipertrofia. Br J Sports Med 52(6):376-384 → techo de beneficio ≈1.6-2.2 g/kg.',
  'Helms ER, Aragon AA, Fitschen PJ (2014). "Evidence-based recommendations for natural bodybuilding contest preparation". J Int Soc Sports Nutr 11:20 → proteína alta en déficit (2.3-3.1 g/kg magra) y grasa mínima 0.5 g/kg.',
  'Institute of Medicine (2005). "Dietary Reference Intakes" → AMDR de grasa: 20-35% de las kcal.',
  'Burke LM, Hawley JA, Wong SH, Jeukendrup AE (2011). "Carbohydrates for training and competition". J Sports Sci 29(sup1):S17-S27 → carbo 3-5 g/kg moderado · 5-7 g/kg volumen alto.',
  'Wishnofsky M (1958). "Caloric equivalents of gained or lost weight". Am J Clin Nutr 6(5):542-546 → ≈7700 kcal por kg.',
];

// Rangos de % de grasa corporal (norma ISSA, tabla 7.1). Coinciden casi
// exactamente con los de ACE (la referencia más citada): ACE solo difiere en
// la grasa esencial de hombres (2-5% ACE vs 4-6% ISSA) y llama "obesidad" al
// rango alto. ACSM y Gallagher et al. 2000 (Am J Clin Nutr 72:694-701) dan
// rangos saludables AJUSTADOS POR EDAD: después de los 40 el rango sano se
// corre unos puntos hacia arriba — tenerlo en cuenta al interpretar.
const RANGOS_GRASA_HEADERS = ['', 'Esencial', 'Atlético', 'Fit', 'Promedio', 'Alto'];
const RANGOS_GRASA = [
  ['Hombres', '4-6%', '7-10%', '11-16%', '17-25%', '≥26%'],
  ['Mujeres', '10-12%', '13-20%', '21-24%', '25-31%', '≥32%'],
];
function tablaGrasaHtml() {
  return `
    <div class="text-[11px] font-bold text-slate-600 mb-1">📊 % de grasa corporal — rangos de referencia (ISSA/ACE)</div>
    <table class="w-full text-[11px]">
      <tr>${RANGOS_GRASA_HEADERS.map((h, i) => `<th class="text-${i === 0 ? 'left' : 'center'} py-0.5 px-1 ${i === 0 ? '' : 'text-slate-500 font-semibold uppercase text-[9px] tracking-wide'}">${h}</th>`).join('')}</tr>
      ${RANGOS_GRASA.map(fila => `
        <tr class="border-t border-slate-100">
          ${fila.map((celda, i) => `<td class="py-1 px-1 ${i === 0 ? 'font-semibold text-slate-700' : 'text-center num'} ${i === 4 ? 'bg-emerald-50/60' : ''} ${i === 5 ? 'text-red-600' : ''}">${celda}</td>`).join('')}
        </tr>`).join('')}
    </table>
    <div class="text-[10px] text-slate-400 mt-1">ISSA · coincide con ACE (esencial hombres: 2-5% según ACE) · en 40+ años el rango sano sube unos puntos (Gallagher 2000, ACSM)</div>`;
}

const GUIA_MACROS = {
  proteina: [
    ['Pérdida de grasa (déficit)', '2.0 – 2.7 g/kg', 'Preserva masa magra en déficit (Helms 2014)'],
    ['Recomposición', '1.8 – 2.2 g/kg', 'Rango alto del meta-análisis Morton 2018'],
    ['Ganancia muscular (superávit)', '1.6 – 2.2 g/kg', 'Techo de beneficio ≈1.6-2.2 (Morton 2018)'],
    ['Mantenimiento / salud general', '1.4 – 1.8 g/kg', 'Piso para entrenados (ISSN 2017)'],
  ],
  grasa: [
    ['Estándar', '25 – 30% kcal', 'Punto medio del AMDR; saciedad y adherencia'],
    ['Más carbo para entrenar', '20 – 25% kcal', 'Libera kcal para carbohidrato en volumen alto'],
    ['Preferencia alta en grasa', '30 – 35% kcal', 'Válido si el carbo no cae bajo ~3 g/kg'],
    ['Piso absoluto', '≥ 0.5 g/kg', 'Función hormonal (Helms 2014)'],
  ],
  carbo: [
    ['Entreno moderado (3-4 d/sem)', '3 – 5 g/kg', 'Burke 2011'],
    ['Volumen alto (5+ d/sem)', '5 – 7 g/kg', 'Burke 2011'],
  ],
};

// ===== Composición corporal =====
// Estimaciones basadas en fórmulas científicamente respaldadas.
// IMPORTANTE: son ESTIMACIONES, no mediciones directas. El gold standard es DEXA.
// Precisión: aceptable para trackear tendencias, no para diagnóstico clínico.
function calcComposicionCorporal({ peso, grasa_pct, edad, sexo, altura_cm }) {
  const w = Number(peso), gp = Number(grasa_pct), a = Number(edad), h = Number(altura_cm);
  if (!w || w <= 0) return null;

  const out = { peso_kg: w };

  // 1. Masa grasa y magra (trivial, exacta si %grasa es correcto)
  if (gp != null && gp > 0 && gp < 60) {
    out.masa_grasa_kg = +(w * gp / 100).toFixed(2);
    out.masa_magra_kg = +(w - out.masa_grasa_kg).toFixed(2);
  }

  // 2. Masa muscular esquelética · Lee et al. (2000) J Appl Physiol 89:465-471
  //    SMM (kg) = (altura² × 0.0553) + (peso × 0.244) + (edad × -0.130) + (sexo × 6.15) - 22.7
  //    donde altura en m, sexo: 1=H, 0=M. R² = 0.86 vs. MRI.
  if (h && a && sexo) {
    const sx = sexo === 'M' ? 1 : sexo === 'F' ? 0 : 0.5;
    const hM = h / 100;
    const smm = (hM * hM * 0.0553 * 100) + (w * 0.244) + (a * -0.130) + (sx * 6.15) - 22.7;
    if (smm > 0) out.masa_muscular_smm_kg = +smm.toFixed(2);
  }

  // 3. Masa ósea · Wagner & Heyward (2000) Med Sci Sports Exerc 32(9)
  //    H: peso × 0.04 · M: peso × 0.035  (aprox 3-5% del peso corporal)
  if (sexo === 'M') out.masa_osea_kg = +(w * 0.04).toFixed(2);
  else if (sexo === 'F') out.masa_osea_kg = +(w * 0.035).toFixed(2);
  else out.masa_osea_kg = +(w * 0.0375).toFixed(2);

  // 4. Agua corporal total · Watson et al. (1980) Am J Clin Nutr 33:27-39
  //    H: 2.447 - 0.09156×edad + 0.1074×altura + 0.3362×peso
  //    M: -2.097 + 0.1069×altura + 0.2466×peso
  if (h && sexo) {
    let tbw;
    if (sexo === 'M' && a) tbw = 2.447 - 0.09156 * a + 0.1074 * h + 0.3362 * w;
    else if (sexo === 'F') tbw = -2.097 + 0.1069 * h + 0.2466 * w;
    if (tbw && tbw > 0) out.agua_corporal_L = +tbw.toFixed(2);
  }

  // 5. Masa residual (órganos, líquidos no calculados, tejido conectivo)
  //    = peso - (grasa + músculo + hueso). Modelo 5-compartimentos.
  if (out.masa_grasa_kg && out.masa_muscular_smm_kg && out.masa_osea_kg) {
    const resid = w - out.masa_grasa_kg - out.masa_muscular_smm_kg - out.masa_osea_kg;
    if (resid > 0) out.masa_residual_kg = +resid.toFixed(2);
  }

  return out;
}

// ═══════════════════════════════════════════════════════════════════════
// ACTIVIDAD COMPLEMENTARIA · cada tipo suma lo que pesa
// ═══════════════════════════════════════════════════════════════════════
// Antes todo día de actividad extra sumaba +2, fuera una caminata de 20
// minutos o una hora de running. No es lo mismo, y el score lo decía igual.
//
// Los puntos salen del gasto real de cada actividad, en METs (Compendium of
// Physical Activities, Ainsworth et al.): caminar ronda 3,5 METs, la bici y
// la natación 6-8, correr 9-11. Se redondea a tres escalones —1, 2 y 3— en
// vez de usar el MET crudo: la diferencia entre 6,8 y 7,2 METs no la vas a
// notar en un score semanal, y tres escalones sí se entienden de un vistazo.
//
// El tope sigue en +10, igual que antes: así los scores de las semanas
// nuevas se pueden comparar con los de las viejas.
const ACTIVIDADES_EXTRA = [
  { id: 'caminata',  label: 'Caminata',        pts: 1, met: '~3,5 METs' },
  { id: 'movilidad', label: 'Yoga / movilidad', pts: 1, met: '~3 METs' },
  { id: 'ciclismo',  label: 'Ciclismo',        pts: 2, met: '~6-8 METs' },
  { id: 'natacion',  label: 'Natación',        pts: 2, met: '~6-8 METs' },
  { id: 'deporte',   label: 'Deporte',         pts: 2, met: '~7-8 METs · fútbol, tenis, pádel' },
  { id: 'running',   label: 'Running',         pts: 3, met: '~9-11 METs' },
];
const ACT_TOPE = 10;

// Cuántos días de actividad extra hubo, en total.
function actDiasTotales(detalle) {
  if (!detalle || typeof detalle !== 'object') return 0;
  return ACTIVIDADES_EXTRA.reduce((n, a) => n + (Math.max(0, Number(detalle[a.id]) || 0)), 0);
}

// El bono. Si la semana NO tiene el desglose por tipo (todas las de antes de
// este cambio), se respeta la regla vieja de +2 por día: recalcular el
// pasado con la regla nueva movería scores ya guardados y comentados con el
// cliente, y eso sería peor que la pequeña inconsistencia de tener dos
// criterios conviviendo mientras el historial se renueva.
function actBono(s) {
  const detalle = actParse(s?.actividad_extra);
  if (detalle && actDiasTotales(detalle) > 0) {
    const bruto = ACTIVIDADES_EXTRA.reduce((n, a) => n + (Math.max(0, Number(detalle[a.id]) || 0) * a.pts), 0);
    return Math.min(ACT_TOPE, bruto);
  }
  const dias = Math.max(0, Math.min(7, Number(s?.cardio_ejecutados) || 0));
  return Math.min(ACT_TOPE, dias * 2);
}

// Lo que el coach le programó (cardio, caminata, deporte) y no marcó, en días
// que ya pasaron: resta POQUITO. −0,5 cada uno, máximo −5. Hacerlo suma de 1 a
// 3 por día (tope +10): siempre suma más de lo que resta. Lo cuenta solo la
// semana automática (actividad_extra._coach, mealtracker/api/_semana.js);
// las semanas viejas no lo traen y no cambian. La misma regla de la app
// (penalSinMarcar en mealtracker/api/_actividad.js).
const ACT_PENAL_PUNTO = 0.5, ACT_PENAL_TOPE = 5;
function actPenal(s) {
  const c = actParse(s?.actividad_extra)?._coach;
  if (!c) return 0;
  const faltan = Math.max(0, (Number(c.programadas) || 0) - (Number(c.hechas) || 0));
  return Math.min(ACT_PENAL_TOPE, faltan * ACT_PENAL_PUNTO);
}

// El campo puede llegar como objeto (jsonb) o como texto, según por dónde
// entre. Se acepta lo que venga y se ignora lo que no se entienda.
function actParse(v) {
  if (!v) return null;
  if (typeof v === 'object') return v;
  try { const o = JSON.parse(v); return (o && typeof o === 'object') ? o : null; } catch (e) { return null; }
}

// Resumen legible: "3 caminata · 1 running".
function actResumen(detalle) {
  if (!detalle) return '';
  return ACTIVIDADES_EXTRA
    .filter(a => Number(detalle[a.id]) > 0)
    .map(a => `${Number(detalle[a.id])} ${a.label.toLowerCase()}`)
    .join(' · ');
}

// ===== Scores calculados a partir de indicadores objetivos =====
function calcScores(s, cliente) {
  const pctSafe = (num, den) => den > 0 ? Math.min(100, (num / den) * 100) : null;

  // Entreno: el score base es la fuerza (estructurada, con meta). La actividad
  // complementaria (correr, tenis, fútbol…) es variada y sin meta fija: suma un
  // bono de +2 pts por día hecho (máx +10, tope 100). Premia sin inflar y no
  // puede hundir una semana de fuerza cumplida. cardio_ejecutados = días 0-7.
  const scoreFuerza = pctSafe(s.fuerza_ejecutados, s.fuerza_planeados);
  const bonoComp = actBono(s);
  let score_entreno = null;
  if (scoreFuerza !== null) score_entreno = Math.max(0, Math.min(100, scoreFuerza + bonoComp - actPenal(s)));
  else if (s.cardio_planeados) score_entreno = pctSafe(s.cardio_ejecutados, s.cardio_planeados); // semanas viejas sin dato de fuerza

  // Alimentación metas
  let score_alim_metas = null;
  if (cliente?.meta_calorias && s.kcal_promedio != null) {
    const kcalPct = Math.max(0, 100 - Math.abs((s.kcal_promedio - cliente.meta_calorias) / cliente.meta_calorias * 100));
    let protePct = null;
    if (cliente.meta_proteina_g && s.proteina_promedio_g != null) {
      protePct = Math.min(100, (s.proteina_promedio_g / cliente.meta_proteina_g) * 100);
    }
    score_alim_metas = protePct !== null ? (kcalPct + protePct) / 2 : kcalPct;
  }

  // Alimentación registro
  const score_alim_registro = s.dias_registro_alim != null ? (s.dias_registro_alim / 7) * 100 : null;

  // Global
  const componentes = [score_entreno, score_alim_metas, score_alim_registro].filter(v => v !== null);
  const score_global = componentes.length ? componentes.reduce((a, b) => a + b, 0) / componentes.length : null;

  return { score_entreno, score_alim_metas, score_alim_registro, score_global };
}

// ===== Streaks (rachas de cumplimiento) =====
function calcStreakDim(segs, evaluador) {
  // segs desc por semana, evaluador(s) => bool
  let count = 0;
  for (const s of segs) {
    if (evaluador(s)) count++;
    else break;
  }
  return count;
}

// ===== Auto-borrador WhatsApp =====
function borradorWhatsApp(cliente, seg, scores, pendientes, streaks) {
  const nombre = (cliente.nombre || '').split(' ')[0];
  const partes = [`Hola ${nombre}!`, ''];

  // Reconocimiento por scores
  if (scores.score_global != null) {
    if (scores.score_global >= 85) partes.push(`Semana top 🔥 · cumpliste ${Math.round(scores.score_global)}% del plan.`);
    else if (scores.score_global >= 65) partes.push(`Buena semana · ${Math.round(scores.score_global)}% de cumplimiento.`);
    else if (scores.score_global >= 40) partes.push(`Semana mixta, cumpliste ${Math.round(scores.score_global)}%. Hablemos qué ajustar.`);
    else partes.push(`Semana retadora (${Math.round(scores.score_global)}%). No te preocupes, la reencauzamos.`);
    partes.push('');
  }

  // Detalle entreno
  if (seg.fuerza_planeados) {
    partes.push(`🏋️ Fuerza: ${seg.fuerza_ejecutados || 0}/${seg.fuerza_planeados} sesiones`);
  }
  if (seg.cardio_planeados) {
    partes.push(`🏃 Cardio/deporte: ${seg.cardio_ejecutados || 0}/${seg.cardio_planeados} sesiones`);
  }
  if (scores.score_alim_metas != null) {
    partes.push(`🥗 Alimentación vs metas: ${Math.round(scores.score_alim_metas)}%`);
  }
  if (seg.dias_registro_alim != null) {
    partes.push(`📝 Registros en app: ${seg.dias_registro_alim}/7 días`);
  }

  // Streaks
  if (streaks?.fuerza >= 3) partes.push('', `🎉 ¡Llevas ${streaks.fuerza} semanas seguidas cumpliendo fuerza!`);

  // Pendientes (solo los del cliente — las tareas del coach no van en su mensaje)
  const abiertos = (pendientes || []).filter(p => p.estado === 'abierto' && p.para !== 'coach').slice(0, 3);
  if (abiertos.length) {
    partes.push('', 'Para esta semana:');
    abiertos.forEach(p => partes.push(`• ${p.descripcion}`));
  }

  // Lesión
  if (cliente.lesion_actual && cliente.lesion_estado !== 'resuelta') {
    partes.push('', `⚕️ Ojo con ${cliente.lesion_actual}, seguimos monitoreando.`);
  }

  return partes.join('\n');
}

// ===== Gráfica SVG =====
// series  = [{ label, color, points: (number|null)[] }]   · xLabels = string[]
//
// POR QUÉ SE VEÍAN PLANAS
// La versión anterior recibía la escala ya hecha desde fuera, casi siempre
// "del mínimo menos 3 al máximo más 3". Con eso, un cliente que baja de 78,4 a
// 77,6 kg (progreso real de 800 g) se dibujaba dentro de un eje de 7 kg: la
// línea ocupaba un 11% del alto y parecía una raya horizontal.
// Ahora el eje se calcula CON los datos: se ajusta a lo que de verdad pasó,
// con un recorrido mínimo (spanMin) para que el ruido de una báscula no se
// disfrace de montaña, y se redondea a marcas legibles (77 · 78 · 79 · 80).
// Además el eje lleva su unidad (kg, %, kcal, g) y cada punto su valor, que
// es lo que hace que se pueda "leer" la gráfica sin cruzarla con la tabla.
//
// opts:
//   height     alto del lienzo (250 por defecto; antes 160-180, de ahí lo apaisado)
//   unidad     'kg' | '%' | 'kcal' | 'g' | 'g/kg'… se pinta en el eje y en los valores
//   spanMin    recorrido MÍNIMO del eje. Peso ~2 kg, % grasa ~2, kcal ~200, macros ~30
//   decimales  decimales de las etiquetas (por defecto 1, o 0 para kcal/g)
//   escalaFija + yMin/yMax  para escalas con significado propio (0-10, 0-100%)
//   desdeCero  fuerza el eje a arrancar en 0
//   area       relleno degradado bajo la primera serie (por defecto, si hay una sola)
let _chartSeq = 0;

function _pasoBonito(rango, objetivo = 4) {
  if (!(rango > 0)) return 1;
  const bruto = rango / objetivo;
  const mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const norm = bruto / mag;
  const paso = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return paso * mag;
}

// El color de cada línea, según de qué es: los de los módulos de la app
// (entreno grafito, comida verde, cuerpo azul de marca). Las leyendas
// (legendDot) usan la misma regla, así la línea y su punto coinciden.
function emColorSerie(label, color) {
  const t = String(label || '').toLowerCase();
  const C = window.EM_COLOR || { entreno: '#5F6670', comida: '#46965A', cuerpo: '#3C7BD6', global: '#1F1F1F', meta: '#C9C7C0' };
  if (/prote/.test(t)) return '#EE8434';
  if (/carbo/.test(t)) return '#D9A21B';
  if (/^grasas?$/.test(t)) return '#3C7BD6';
  if (/registro/.test(t) && /alim/.test(t)) return '#9CC9A6';
  if (/aliment|kcal|comida|^alim/.test(t)) return C.comida;
  if (/entren|asist|fuerza|cumplim/.test(t)) return C.entreno;
  if (/global/.test(t)) return C.global;
  if (/^meta|planead/.test(t)) return C.meta;
  if (/peso|grasa|cintura|cadera|pecho|m[uú]sculo|masa|pal\b|imc/.test(t)) return C.cuerpo;
  return color;
}

function lineChart(series, xLabels = [], opts = {}) {
  const uid = `c${++_chartSeq}`;
  // En el teléfono el lienzo se estrecha a propósito. El SVG se escala al
  // ancho del contenedor, así que un viewBox de 640 dentro de una tarjeta de
  // 340 px encoge la letra casi a la mitad: los números del eje quedaban
  // ilegibles. Con un viewBox de 380 la escala es casi 1:1 y se lee igual que
  // en el computador.
  const estrecho = typeof window !== 'undefined' && window.innerWidth && window.innerWidth < 700;
  // En pantalla ancha, al revés: con 640 la gráfica crecía a lo alto hasta
  // ocupar media pantalla. Un lienzo más ancho la deja apaisada.
  const ancho = typeof window !== 'undefined' && window.innerWidth >= 1500;
  const w = opts.width || (estrecho ? 380 : ancho ? 1000 : 640);
  const h = opts.height || 250;
  const unidad = opts.unidad || '';
  const dec = opts.decimales ?? (['kcal', 'g', 'ml'].includes(unidad) ? 0 : 1);
  const num = (v) => Number(v).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: dec });
  const conUnidad = (v) => `${num(v)}${unidad ? (unidad === '%' ? '%' : ' ' + unidad) : ''}`;

  const limpias = (series || []).filter(s => s && Array.isArray(s.points)).map(s => ({ ...s, color: emColorSerie(s.label, s.color) }));
  const todos = limpias.flatMap(s => s.points).filter(v => v !== null && v !== undefined && isFinite(v));
  if (!todos.length) return '<p class="text-xs text-slate-400">Todavía no hay datos suficientes para dibujar la evolución.</p>';

  // ── Escala vertical ───────────────────────────────────────────────────
  // Ojo con el detalle que lo cambia todo: el dominio NO se redondea hacia
  // fuera. Redondear [77,1 – 78,9] a [76 – 80] para tener marcas bonitas
  // duplicaba el eje y volvía a aplastar la línea, que es justo el problema
  // que veníamos a resolver. El dominio se queda ceñido a los datos y las
  // marcas bonitas se dibujan DENTRO de él.
  let lo, hi;
  if (opts.escalaFija) {
    lo = opts.yMin ?? 0; hi = opts.yMax ?? 10;
  } else {
    const min = Math.min(...todos), max = Math.max(...todos);
    const spanMin = opts.spanMin ?? Math.max(Math.abs(max) * 0.06, 0.5);
    const span = Math.max(max - min, spanMin) * 1.25;   // 25% de aire, repartido arriba y abajo
    const centro = (max + min) / 2;
    lo = centro - span / 2;
    hi = centro + span / 2;
    if (opts.desdeCero || (min >= 0 && lo < 0)) lo = 0;
    if (hi <= lo) hi = lo + 1;
  }
  const paso = _pasoBonito(hi - lo, 4);
  // Marcas bonitas que caen dentro del dominio. Si el recorrido es tan corto
  // que no cabe ninguna, se rotulan los extremos y el centro.
  let marcas = [];
  for (let v = Math.ceil(lo / paso) * paso; v <= hi + paso / 1000; v += paso) marcas.push(+v.toFixed(6));
  if (marcas.length < 3) marcas = [lo, (lo + hi) / 2, hi];

  const pad = { top: 26, right: 22, bottom: 34, left: 24 };   // sin números en el eje: todo el ancho para la línea
  const iw = w - pad.left - pad.right;
  const ih = h - pad.top - pad.bottom;
  const n = Math.max(...limpias.map(s => s.points.length), 1);
  const sx = (i) => pad.left + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const sy = (y) => pad.top + ih - ((y - lo) / (hi - lo)) * ih;

  let svg = `<svg viewBox="0 0 ${w} ${h}" class="w-full h-auto" preserveAspectRatio="xMidYMid meet" role="img">`;
  svg += `<defs><linearGradient id="${uid}-area" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${limpias[0]?.color || '#8A9558'}" stop-opacity="0.16"/>
      <stop offset="1" stop-color="${limpias[0]?.color || '#8A9558'}" stop-opacity="0"/>
    </linearGradient></defs>`;

  // ── Rejilla + eje Y con unidad ────────────────────────────────────────
  // Como en la app: sin rejilla ni números en el eje, solo la base. Los
  // valores van sobre cada punto, que es lo que se lee de verdad.
  svg += `<line x1="${pad.left}" y1="${(pad.top + ih).toFixed(1)}" x2="${w - pad.right}" y2="${(pad.top + ih).toFixed(1)}" stroke="#EFEDE8" stroke-width="1.5"/>`;
  if (unidad) {
    svg += `<text x="${w - pad.right}" y="${pad.top - 7}" text-anchor="end" font-size="9.5" font-weight="700" fill="#9A9A9A" letter-spacing="0.5">${escapeHtml(unidad.toUpperCase())}</text>`;
  }

  // ── Área bajo la primera serie ────────────────────────────────────────
  const conArea = opts.sinArea ? false : true;
  if (conArea && limpias[0]) {
    const pts = limpias[0].points
      .map((y, i) => (y === null || y === undefined || !isFinite(y)) ? null : [sx(i), sy(y)])
      .filter(Boolean);
    if (pts.length >= 2) {
      const d = `M ${pts[0][0]},${pad.top + ih} L ` + pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L ') + ` L ${pts[pts.length - 1][0]},${pad.top + ih} Z`;
      svg += `<path d="${d}" fill="url(#${uid}-area)"/>`;
    }
  }

  // ── Series ────────────────────────────────────────────────────────────
  const pocosPuntos = n <= 16;
  const cadaCuanto = Math.max(1, Math.ceil(n / 12));
  limpias.forEach((s, si) => {
    const pts = s.points
      .map((y, i) => (y === null || y === undefined || !isFinite(y)) ? null : `${sx(i).toFixed(1)},${sy(y).toFixed(1)}`)
      .filter(Boolean).join(' ');
    if (pts) svg += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;

    const idxValidos = s.points.map((y, i) => (y === null || y === undefined || !isFinite(y)) ? null : i).filter(i => i !== null);
    const ultimo = idxValidos[idxValidos.length - 1];

    s.points.forEach((y, i) => {
      if (y === null || y === undefined || !isFinite(y)) return;
      const esUltimo = i === ultimo;
      const x = sx(i), yy = sy(y);
      svg += esUltimo
        ? `<circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="5.5" fill="${s.color}" stroke="#fff" stroke-width="2.5">`
        : `<circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="3.2" fill="#fff" stroke="${s.color}" stroke-width="2">`;
      svg += `<title>${escapeHtml(s.label || '')}${s.label ? ' · ' : ''}${escapeHtml(xLabels[i] || '')}: ${conUnidad(y)}</title></circle>`;
      // El valor sobre el punto: con pocas mediciones se ponen todos (que es
      // el caso real de un cliente); con muchas, solo el último para no
      // convertir la gráfica en una sopa de números.
      // Con varias líneas los números no se pisan: la primera los lleva
      // arriba del punto, la segunda abajo; de la tercera, solo el último.
      const muestra = si >= 2 ? esUltimo : (pocosPuntos || esUltimo || i % cadaCuanto === 0);
      if (muestra) {
        const arriba = limpias.length > 1 && si === 1 ? yy > h - pad.bottom - 18 : yy > pad.top + 16;
        svg += `<text x="${x.toFixed(1)}" y="${(arriba ? yy - 10 : yy + 16).toFixed(1)}" text-anchor="middle" font-size="${esUltimo ? 12 : 11}" font-weight="${esUltimo ? 800 : 700}" fill="${esUltimo ? '#1F1F1F' : '#45454A'}" paint-order="stroke" stroke="#fff" stroke-width="3.5">${num(y)}</text>`;
      }
    });
  });

  // ── Eje X: como mucho 6 marcas, y la última siempre ───────────────────
  const salto = Math.max(1, Math.ceil(xLabels.length / 6));
  xLabels.forEach((lbl, i) => {
    if (i % salto !== 0 && i !== xLabels.length - 1) return;
    // La primera y la última se anclan por su borde: centradas se salían del
    // lienzo y el navegador las recortaba a media palabra.
    const anclaje = i === 0 ? 'start' : i === xLabels.length - 1 ? 'end' : 'middle';
    const x = i === 0 ? Math.max(sx(i), 2) : i === xLabels.length - 1 ? Math.min(sx(i), w - 2) : sx(i);
    svg += `<text x="${x.toFixed(1)}" y="${h - 11}" text-anchor="${anclaje}" font-size="10.5" fill="#9A9A9A">${escapeHtml(String(lbl))}</text>`;
  });

  svg += '</svg>';
  return svg;
}

// ── Gráfica con selector de periodo ─────────────────────────────────────
// El eje del tiempo es la otra mitad del problema de "se ve muy horizontal":
// con año y medio de mediciones en el mismo lienzo, los últimos 30 días son
// cuatro píxeles y no se distingue nada. Aquí se dibujan los cinco periodos de
// una sola vez y el botón solo enseña/esconde el que toca: cambiar de 1 mes a
// 3 meses es instantáneo, sin volver a pedir datos ni repintar la vista.
//
// La ventana se cuenta desde la ÚLTIMA MEDICIÓN, no desde hoy: si el cliente
// lleva seis semanas sin pesarse, "último mes" contado desde hoy saldría vacío.
const RANGOS_GRAFICA = [
  ['30',  '1 mes',   30],
  ['60',  '2 meses', 60],
  ['90',  '3 meses', 90],
  ['180', '6 meses', 180],
  ['all', 'Todo',    null],
];
let _grafSeq = 0;

function graficaRangos({ titulo, nota, fechas, series, leyenda = '', opts = {} }) {
  const validas = (fechas || []).filter(Boolean);
  const limpias = (series || []).filter(s => s && Array.isArray(s.points));
  if (!validas.length || !limpias.length) return '';
  const id = `gr${++_grafSeq}`;
  const ms = (f) => new Date(String(f).slice(0, 10) + 'T00:00:00').getTime();
  const finMs = ms(validas[validas.length - 1]);
  const mascara = (dias) => fechas.map(f => !f || dias == null || (finMs - ms(f)) <= dias * 86400000);
  const cuenta = (m) => Math.max(...limpias.map(s =>
    s.points.filter((v, i) => m[i] && v !== null && v !== undefined && isFinite(v)).length));

  const disponibles = RANGOS_GRAFICA.filter(([, , d]) => cuenta(mascara(d)) >= 2);
  if (!disponibles.length) return '';
  // Se abre en el periodo más corto que ya cuente algo (3+ mediciones); si
  // ninguno llega, en todo el historial.
  const porDefecto = (disponibles.find(([, , d]) => cuenta(mascara(d)) >= 3) || disponibles[disponibles.length - 1])[0];

  const paneles = disponibles.map(([k, , d]) => {
    const m = mascara(d);
    const idx = fechas.map((_, i) => i).filter(i => m[i]);
    const lbls = idx.map(i => fmt.fechaCorta(fechas[i]));
    const ss = limpias.map(s => ({ ...s, points: idx.map(i => s.points[i] ?? null) }));
    return `<div id="${id}-${k}"${k === porDefecto ? '' : ' hidden'}>${lineChart(ss, lbls, opts)}</div>`;
  }).join('');

  const botones = disponibles.map(([k, etiqueta]) =>
    `<button type="button" class="graf-rango${k === porDefecto ? ' active' : ''}" data-graf="${id}" data-rango="${k}" onclick="cambiarRangoGrafica('${id}','${k}')">${etiqueta}</button>`).join('');

  return `
    <div class="graf-caja">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-700">${titulo}</div>
          ${nota ? `<div class="text-[10px] text-slate-400">${nota}</div>` : ''}
        </div>
        ${disponibles.length > 1 ? `<div class="graf-rangos">${botones}</div>` : ''}
      </div>
      ${paneles}
      ${leyenda ? `<div class="mt-1">${leyenda}</div>` : ''}
    </div>`;
}

window.cambiarRangoGrafica = (id, k) => {
  RANGOS_GRAFICA.forEach(([r]) => {
    const el = document.getElementById(`${id}-${r}`);
    if (el) el.hidden = (r !== k);
  });
  document.querySelectorAll(`[data-graf="${id}"]`).forEach(b => b.classList.toggle('active', b.dataset.rango === k));
};

function legendDot(color, label) {
  return `<span class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 mr-2 em-leyenda"><span class="w-2 h-2 rounded-full" style="background:${emColorSerie(label, color)}"></span>${label}</span>`;
}

// ===== Días de entreno =====
const DIAS_SEMANA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
function metaDiasEntreno(cliente) {
  if (!cliente) return null;
  return cliente.dias_entreno_cantidad || (cliente.dias_entreno || []).length || null;
}

// ===== Checklist sobre texto libre =====
// Cada línea del texto es un ítem; el prefijo "[x] " marca el ítem como hecho.
function parseChecklist(texto) {
  return (texto || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => ({
    done: /^\[x\]/i.test(l),
    texto: l.replace(/^\[( |x)?\]\s*/i, '').replace(/^[-•]\s*/, ''),
  }));
}
function serializeChecklist(items) {
  return items.map(i => `${i.done ? '[x] ' : ''}${i.texto}`).join('\n');
}
// Versión solo-lectura: ✓ hecho · ○ pendiente
function checklistTextoPlano(texto) {
  return parseChecklist(texto).map(i => `${i.done ? '✓' : '○'} ${i.texto}`).join('\n');
}
function checklistHtml(texto, segId) {
  const items = parseChecklist(texto);
  if (!items.length) return '';
  const hechos = items.filter(i => i.done).length;
  return `
    <div class="space-y-1" onclick="event.stopPropagation()">
      ${items.map((it, i) => `
        <label class="chk-item ${it.done ? 'chk-done' : ''}">
          <input type="checkbox" class="rounded" ${it.done ? 'checked' : ''} onchange="toggleChecklistSemana('${segId}', ${i})">
          <span class="chk-text">${escapeHtml(it.texto)}</span>
        </label>`).join('')}
      ${items.length > 1 ? `<div class="chk-count">${hechos}/${items.length} completados</div>` : ''}
    </div>`;
}
// Checklist editable dentro del panel de edición de la semana:
// los bullets se editan directo (texto, check, eliminar) y el estado vive
// en el textarea oculto #sg-pend ([x] por línea), que es lo que se guarda.
window.renderPendEditPreview = () => {
  const box = $('#sg-pend-check');
  const ta = $('#sg-pend');
  if (!box || !ta) return;
  const items = parseChecklist(ta.value);
  if (!items.length) {
    box.innerHTML = '<p class="text-xs text-amber-700/70">Nada pedido aún. Escribe abajo y dale "+ Añadir".</p>';
    return;
  }
  const hechos = items.filter(i => i.done).length;
  box.innerHTML = `
    ${items.map((it, i) => `
      <div class="chk-row ${it.done ? 'chk-done' : ''}">
        <input type="checkbox" class="rounded" ${it.done ? 'checked' : ''} onchange="togglePendEditPreview(${i})" title="Marcar como hecho">
        <input class="chk-edit" value="${escapeHtml(it.texto)}" onchange="editarPendEditPreview(${i}, this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur();}" title="Click para editar">
        <button type="button" class="chk-del" title="Eliminar" onclick="eliminarPendEditPreview(${i})">✕</button>
      </div>`).join('')}
    ${items.length > 1 ? `<div class="chk-count">${hechos}/${items.length} completados</div>` : ''}`;
};
window.togglePendEditPreview = (idx) => {
  const ta = $('#sg-pend');
  const items = parseChecklist(ta?.value);
  if (!items[idx]) return;
  items[idx].done = !items[idx].done;
  ta.value = serializeChecklist(items);
  renderPendEditPreview();
};
window.editarPendEditPreview = (idx, valor) => {
  const ta = $('#sg-pend');
  const items = parseChecklist(ta?.value);
  if (!items[idx]) return;
  const texto = (valor || '').trim();
  if (texto) items[idx].texto = texto;
  else items.splice(idx, 1);   // texto vacío = eliminar el ítem
  ta.value = serializeChecklist(items);
  renderPendEditPreview();
};
window.eliminarPendEditPreview = (idx) => {
  const ta = $('#sg-pend');
  const items = parseChecklist(ta?.value);
  if (!items[idx]) return;
  items.splice(idx, 1);
  ta.value = serializeChecklist(items);
  renderPendEditPreview();
};
window.agregarPendClienteSeg = () => {
  const inp = $('#sg-pend-nuevo');
  const ta = $('#sg-pend');
  const texto = (inp?.value || '').trim();
  if (!texto || !ta) return;
  const items = parseChecklist(ta.value);
  items.push({ done: false, texto });
  ta.value = serializeChecklist(items);
  inp.value = '';
  inp.focus();
  renderPendEditPreview();
};

// ===== Pendientes del coach dentro del modal de la semana =====
// Se guardan directo en la tabla "pendientes" (para='coach'), así salen
// en el Panel de actividades y en Inicio sin pasos extra.
window.renderPendCoachSeg = async () => {
  const box = $('#sg-coach-list');
  const cid = window._segCliente?.id;
  if (!box || !cid) return;
  const pends = (await db.pendientes.listCliente(cid)).filter(p => p.para === 'coach');
  const abiertos = pends.filter(p => p.estado === 'abierto');
  const hechos = pends.filter(p => p.estado === 'completado').slice(0, 3);
  if (!abiertos.length && !hechos.length) {
    box.innerHTML = '<p class="text-xs text-slate-500">Sin tareas tuyas para este cliente. Anota lo que identifiques en la revisión.</p>';
    return;
  }
  box.innerHTML = [...abiertos, ...hechos].map(p => `
    <label class="chk-item chk-ink ${p.estado === 'completado' ? 'chk-done' : ''}">
      <input type="checkbox" class="rounded" ${p.estado === 'completado' ? 'checked' : ''} onchange="togglePendCoachSeg('${p.id}', '${p.estado}')">
      <span class="chk-text">${escapeHtml(p.descripcion)}</span>
      <button type="button" class="text-slate-400 hover:text-red-600 text-xs flex-shrink-0" title="Eliminar" onclick="event.preventDefault(); event.stopPropagation(); eliminarPendCoachSeg('${p.id}');">✕</button>
    </label>`).join('');
};
window.agregarPendCoachSeg = async () => {
  const inp = $('#sg-coach-nuevo');
  const descripcion = (inp?.value || '').trim();
  if (!descripcion) return;
  const row = await db.pendientes.insert({
    cliente_id: window._segCliente.id,
    para: 'coach',
    scope: 'semana',
    seguimiento_id: window._segId || null,
    descripcion,
    prioridad: 'media',
    estado: 'abierto',
  });
  if (!row) return;
  inp.value = '';
  toast('🧢 Tarea tuya guardada');
  renderPendCoachSeg();
};
window.togglePendCoachSeg = async (id, estado) => {
  await db.pendientes.toggle(id, estado);
  renderPendCoachSeg();
};
window.eliminarPendCoachSeg = async (id) => {
  if (!confirm('¿Eliminar esta tarea tuya?')) return;
  await db.pendientes.remove(id);
  renderPendCoachSeg();
};

// Marca/desmarca una tarea del coach directo desde el timeline del seguimiento
window.togglePendienteTimeline = async (id, estado) => {
  await db.pendientes.toggle(id, estado);
  rerenderView();
};

window.toggleChecklistSemana = async (segId, idx) => {
  const s = await db.seguimientos.get(segId);
  const items = parseChecklist(s?.pendientes_semana);
  if (!items[idx]) return;
  items[idx].done = !items[idx].done;
  const { error } = await sb.from('seguimientos').update({ pendientes_semana: serializeChecklist(items) }).eq('id', segId);
  if (error) { toast(error.message); return; }
  toast(items[idx].done ? '✓ Completado' : 'Reabierto');
  refrescarVista('seguimientos');
};

const PLANTILLAS = {
  alta: `Excelente semana! Cumpliste muy bien con el plan.

✓ Mantengamos el ritmo
✓ Subamos un escalón en [agregar reto]
✓ Foco esta semana: [reforzar lo que funciona]`,
  media: `Semana mixta, hubo logros y cosas por ajustar.

✓ Lo bueno: [logro]
✓ A mejorar: [qué fallo]
✓ Foco esta semana: [un solo objetivo claro]`,
  baja: `Semana retadora. Hablemos qué pasó y ajustemos.

Lo importante es no perder el hilo. Esta semana vamos con algo simple:
✓ Mínimo viable de entreno: [reducir]
✓ Un solo cambio en alimentación: [qué]
✓ Charla rápida [día]`,
};

function generarResumen(cliente, seguimientos, pendientes) {
  const partes = [];
  const segs = (seguimientos || []).slice().sort((a, b) => b.fecha.localeCompare(a.fecha));

  // Contacto
  if (segs.length) {
    const dias = fmt.diasDesde(segs[0].fecha);
    if (dias > 14) partes.push(`⚠️ Hace ${dias} días sin registro. Reactivar contacto urgente.`);
    else if (dias > 7) partes.push(`Último seguimiento hace ${dias} días.`);
  } else {
    partes.push(`Primer seguimiento de este cliente.`);
  }

  // Tendencia
  if (segs.length >= 2) {
    const a = helpers.promedioAdh(segs[0]);
    const b = helpers.promedioAdh(segs[1]);
    if (a !== null && b !== null) {
      if (a > b + 0.5) partes.push(`📈 Adherencia subiendo (${b.toFixed(1)}→${a.toFixed(1)}). Reconócelo.`);
      else if (a < b - 0.5) partes.push(`📉 Adherencia bajando (${b.toFixed(1)}→${a.toFixed(1)}). Pregunta qué le frenó.`);
    }
  }

  // Restricciones
  if (cliente.restricciones_lesiones) {
    partes.push(`⚕️ Ojo lesión/restricción: ${cliente.restricciones_lesiones}.`);
  }

  // Pendientes
  const abiertos = (pendientes || []).filter(p => p.cliente_id === cliente.id && p.estado === 'abierto');
  if (abiertos.length) {
    partes.push(`📌 ${abiertos.length} pendiente(s) abierto(s): ${abiertos.slice(0, 2).map(p => p.descripcion).join('; ')}.`);
  }

  // Hito
  const meses = fmt.mesesDesde(cliente.fecha_inicio);
  if (meses === 3 || meses === 6 || meses === 12 || (meses && meses % 12 === 0)) {
    partes.push(`🎉 Cumple ${meses} mes${meses > 1 ? 'es' : ''} contigo.`);
  }

  // Cumpleaños
  const diasCumple = helpers.diasHastaCumple(cliente.fecha_nacimiento);
  if (diasCumple !== null && diasCumple <= 7) {
    partes.push(`🎂 Cumple años en ${diasCumple} día(s).`);
  }

  return partes.length ? partes.join(' ') : 'Sin contexto especial. Saludo y avance normal.';
}

// =====================================================
// TOAST + MODAL
// =====================================================
// Un aviso de error NO se deja tapar por el "guardado" que viene detrás.
//
// Así fue como las semanas del seguimiento se perdían en silencio: el guardado
// fallaba, la capa de datos sacaba el error en un toast, y la línea siguiente
// mostraba "Semana guardada" encima. Se veía un guardado exitoso donde no
// había habido ninguno. Ahora el error manda: mientras esté en pantalla,
// ningún mensaje de rutina lo reemplaza.
let _toastErrorHasta = 0;
function toast(msg, ms = 2200, tipo = 'info') {
  if (tipo !== 'error' && Date.now() < _toastErrorHasta) return;
  if (tipo === 'error') _toastErrorHasta = Date.now() + ms;
  toastEl.textContent = msg;
  toastEl.classList.toggle('toast-error', tipo === 'error');
  toastEl.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { toastEl.classList.add('hidden'); if (tipo === 'error') _toastErrorHasta = 0; }, ms);
}
function toastError(msg, ms = 7000) { toast(msg, ms, 'error'); }
window.toastError = toastError;
function openModal(html, opts = {}) {
  modalContent.innerHTML = html;
  modalBox.style.maxWidth = opts.wide ? '64rem' : '42rem';
  modal.classList.remove('hidden');
}
function closeModal() { modal.classList.add('hidden'); modalContent.innerHTML = ''; _modalSeq++; try { sessionStorage.removeItem('crm:fichaCliente'); } catch (e) {} }

// ── Abrir el modal SIN esperar a la red ─────────────────────────────────
// Antes, tocar la tarjeta de un cliente disparaba 6 consultas y no aparecía
// nada hasta que volvían todas: medio segundo largo en el que parecía que el
// click no había funcionado. Ahora el cuadro se abre en el mismo frame con su
// título y un esqueleto, y el contenido entra cuando llega.
// _modalSeq evita la carrera clásica: si tocas dos clientes seguidos, la
// respuesta lenta del primero ya no puede pisar la del segundo.
let _modalSeq = 0;
function abrirModalCargando(titulo, opts = {}) {
  _modalSeq++;
  openModal(modalShell(escapeHtml(titulo), `
    <div class="space-y-3">
      <div class="sk sk-line" style="width:45%"></div>
      <div class="sk sk-card"></div>
      <div class="sk sk-line" style="width:80%"></div>
      <div class="sk sk-line" style="width:60%"></div>
    </div>`), opts);
  return _modalSeq;
}
// true si este modal sigue siendo el vigente (nadie abrió otro entre medias).
function modalVigente(token) { return token === _modalSeq && !modal.classList.contains('hidden'); }
// OJO: NO se cierra al hacer clic fuera del cuadro. Un clic accidental en el
// fondo botaba el formulario a medio llenar (seguimiento, ficha del cliente…)
// y se perdía todo lo escrito. Salir es SIEMPRE explícito: Cancelar o la X.
window.closeModal = closeModal;

function modalShell(title, body, footer = '') {
  return `
    <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
      <h3 class="font-bold text-slate-900">${title}</h3>
      <button class="btn btn-ghost" onclick="closeModal()">✕</button>
    </div>
    <div class="p-6">${body}</div>
    ${footer ? `<div class="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 sticky bottom-0">${footer}</div>` : ''}
  `;
}

// =====================================================
// AUTH
// =====================================================
function mostrarLogin(mensaje) {
  bootScreen.classList.add('hidden');
  appScreen.classList.add('hidden');
  loginScreen.classList.remove('hidden');
  if (mensaje) errorLogin(mensaje);
}

function errorLogin(mensaje) {
  const err = $('#login-error');
  if (!err) return;
  err.textContent = mensaje;
  err.classList.toggle('hidden', !mensaje);
}

async function checkSession() {
  let session = null;
  try {
    // 12 s de tope: si getSession se cuelga (pasa en iOS al reabrir la app
    // desde el inicio), se cae al login en vez de dejar "Cargando…" eterno.
    const r = await conTiempoLimite(sb.auth.getSession(), 12000, 'La sesión');
    session = r?.data?.session || null;
  } catch (e) {
    mostrarLogin(e.message || 'No pude verificar la sesión. Entra otra vez.');
    return;
  }
  bootScreen.classList.add('hidden');
  if (!session) { mostrarLogin(); return; }

  // Los ajustes son opcionales para poder entrar: si esa consulta falla o
  // tarda, se entra igual con los valores por defecto y se avisa por toast.
  // Antes bastaba con que se colgara para dejarte fuera del CRM.
  try { await conTiempoLimite(loadSettings(), 8000, 'Tus ajustes'); }
  catch (e) { toast('Entraste, pero no pude leer tus ajustes: ' + e.message, 4000); }

  errorLogin('');
  loginScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');
  await volverDondeEstaba();
}

// ---------- Al refrescar, quedarse donde estabas ----------
// La sección, la posición de la página y la ficha de cliente abierta se
// recuerdan en ESTA pestaña (sessionStorage: muere al cerrarla). Lo de dentro
// de Entrenamiento (pestaña, cliente, rutina abierta…) lo recuerda
// entrenamiento.js.
const VISTA_KEY = 'crm:vista';
function recordarVista() {
  try {
    sessionStorage.setItem(VISTA_KEY, JSON.stringify({ vista: _currentView, y: Math.round(window.scrollY || 0) }));
  } catch (e) {}
}
window.addEventListener('pagehide', recordarVista);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') recordarVista(); });

async function volverDondeEstaba() {
  let g = null, cliente = null;
  try { g = JSON.parse(sessionStorage.getItem(VISTA_KEY) || 'null'); } catch (e) {}
  try { cliente = sessionStorage.getItem('crm:fichaCliente'); } catch (e) {}
  // Las secciones (entrenamiento.js y las demás) cargan después de este
  // archivo: con la sesión guardada, esto puede llegar antes de que existan.
  if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
  // «?seg=<cliente>»: abrir directo su Seguimiento (lo usa Toques para
  // abrirlo en otra pestaña). La dirección se limpia para que recargar no
  // vuelva a saltar ahí.
  const segPedido = new URLSearchParams(location.search).get('seg');
  if (segPedido && typeof window.segIr === 'function') {
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    window.segIr(segPedido);
    return;
  }
  // «?ver=<sección>»: los avisos de tus clientes en el teléfono abren aquí
  // (la Bandeja si te escribió, Toques, Hoy…).
  const verPedido = new URLSearchParams(location.search).get('ver');
  if (verPedido && routes[verPedido]) {
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    await navigate(verPedido);
    return;
  }
  // El CRM abre en Toques (dic 2026: es donde se entra cada día).
  const vista = g && routes[g.vista] ? g.vista : (routes.toques ? 'toques' : routes.hoy ? 'hoy' : (enMovil() ? 'seguimiento' : 'dashboard'));
  await navigate(vista);
  // La página se pinta en dos pasadas (lo que tarda llega después): se
  // vuelve a la misma altura cuando ya hay dónde.
  if (g && g.y > 0 && vista === g.vista) {
    [0, 350, 900, 1800].forEach(ms => setTimeout(() => {
      if (_currentView === vista && Math.abs(window.scrollY - g.y) > 4) window.scrollTo({ top: g.y, behavior: 'instant' });
    }, ms));
  }
  if (cliente && typeof window.verCliente === 'function') window.verCliente(cliente);
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#login-email').value.trim();
  const password = $('#login-pass').value;
  const btn = $('#login-btn');
  errorLogin('');
  // Estado visible del botón: sin esto no se distingue "está entrando" de
  // "el toque no registró", y uno acaba pulsando tres veces.
  const textoOriginal = btn.textContent;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  btn.textContent = 'Entrando…';
  try {
    const { error } = await conTiempoLimite(
      sb.auth.signInWithPassword({ email, password }), 20000, 'El inicio de sesión');
    if (error) throw error;
    await checkSession();
  } catch (err) {
    errorLogin(err.message || 'No pude iniciar sesión.');
  } finally {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    btn.textContent = textoOriginal;
  }
});

$('#logout-btn').addEventListener('click', async () => {
  invalidarCache();
  try { await conTiempoLimite(sb.auth.signOut(), 6000, 'El cierre de sesión'); } catch (e) { /* igual se recarga */ }
  location.reload();
});

// Si el token caduca o la sesión se cierra en otra pestaña, se vuelve al
// login en vez de dejar la pantalla con datos que ya no se pueden refrescar.
sb.auth.onAuthStateChange((evento) => {
  if (evento === 'SIGNED_OUT') { invalidarCache(); mostrarLogin(); }
});

async function loadSettings() {
  const { data } = await sb.from('settings').select('*').maybeSingle();
  if (data) _settings = {
    usd_cop_rate: Number(data.usd_cop_rate) || 4000,
    nombre_coach: data.nombre_coach || 'Coach',
    mealtracker_url: data.mealtracker_url || '',
    mealtracker_anon_key: data.mealtracker_anon_key || '',
    mealtracker_app_url: data.mealtracker_app_url || '',
    mealtracker_coach_password: data.mealtracker_coach_password || '',
    guia_alimentacion: data.guia_alimentacion || '',
    guia_entrenamiento: data.guia_entrenamiento || '',
    guia_mealtracker: data.guia_mealtracker || '',
  };
}

// =====================================================
// CACHÉ DE DATOS · por qué el CRM se sentía lento
// =====================================================
// Cada click en una sección volvía a pedirle TODO a Supabase y hasta que no
// llegaba la respuesta la pantalla decía "Cargando…". Con red de celular eso
// son 400-900 ms por click, y como el CRM abre 3-6 consultas por vista, se
// notaba en cada botón.
//
// Ahora cada consulta se guarda en memoria con su hora. Si la vuelves a pedir
// dentro del TTL se devuelve al instante (sin red) y, si ya está a mitad de
// vida, se refresca CALLADA por detrás: la próxima vez ya está fresca. Al
// guardar algo se invalida lo que ese guardado afecta, así que nunca ves un
// dato viejo después de escribirlo.
const _cache = new Map();          // clave -> { t, data, revalidando }
const CACHE_TTL = 60000;           // 1 minuto: el CRM lo usa un solo coach

async function cacheDatos(clave, cargar, ttl = CACHE_TTL) {
  const hit = _cache.get(clave);
  const ahora = Date.now();
  if (hit && ahora - hit.t < ttl) {
    if (ahora - hit.t > ttl / 2 && !hit.revalidando) {
      hit.revalidando = true;
      Promise.resolve()
        .then(cargar)
        .then(d => { _cache.set(clave, { t: Date.now(), data: d }); })
        .catch(() => { hit.revalidando = false; });
    }
    return hit.data;
  }
  const data = await cargar();
  _cache.set(clave, { t: Date.now(), data });
  return data;
}

// invalidarCache('seguimientos') borra todo lo que empiece por ahí.
// Sin argumentos, borra todo (se usa al entrar y al salir de la sesión).
function invalidarCache(...prefijos) {
  if (!prefijos.length) { _cache.clear(); _clientesCache = null; return; }
  for (const pre of prefijos) {
    if (pre === 'clientes') _clientesCache = null;
    for (const k of Array.from(_cache.keys())) if (k.startsWith(pre)) _cache.delete(k);
  }
}
window.invalidarCache = invalidarCache;

// =====================================================
// COLUMNAS QUE LA BASE TODAVÍA NO TIENE
// =====================================================
// El CRM y su base evolucionan por separado: el CRM se actualiza subiendo
// archivos, la base solo cuando se corre el SQL. Entre una cosa y la otra hay
// una ventana en la que el CRM manda una columna que la base aún no tiene, y
// PostgREST no ignora ese campo: rechaza la fila ENTERA. Un dato de más y se
// pierde toda la semana.
//
// Aquí se detecta ese caso concreto para reintentar SIN esa columna: se
// guarda todo lo demás (que es la mayoría) y se avisa qué migración falta,
// una sola vez por columna y con el SQL listo para copiar.
const COLUMNA_SQL = {
  nombres_alternos: "alter table clientes add column if not exists nombres_alternos text[] default '{}';",
  actividad_extra: 'alter table seguimientos add column if not exists actividad_extra jsonb;',
  guia_alimentacion: 'alter table settings add column if not exists guia_alimentacion text;',
  guia_entrenamiento: 'alter table settings add column if not exists guia_entrenamiento text;',
  guia_mealtracker: 'alter table settings add column if not exists guia_mealtracker text;',
};
function columnaQueFalta(error, row) {
  if (!error || !row) return null;
  const msg = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`.toLowerCase();
  const esDeColumna = error.code === 'PGRST204' || error.code === '42703'
    || /could not find the .*column/.test(msg) || /column .* does not exist/.test(msg);
  if (!esDeColumna) return null;
  // Solo se quita una columna que NOSOTROS mandamos y que el mensaje nombra:
  // así nunca se descarta un dato por un error que decía otra cosa.
  return Object.keys(row).find(k => msg.includes(`'${k}'`) || msg.includes(`"${k}"`) || msg.includes(` ${k} `)) || null;
}
const _columnasAvisadas = new Set();
function avisarColumnaFaltante(tabla, col) {
  const clave = `${tabla}.${col}`;
  if (_columnasAvisadas.has(clave)) return;
  _columnasAvisadas.add(clave);
  const sql = COLUMNA_SQL[col] || `alter table ${tabla} add column if not exists ${col} …;`;
  toastError(`Guardé sin "${col}": tu base no tiene esa columna. Corre en Supabase → ${sql}`, 11000);
  console.warn(`[CRM] Falta la columna ${clave}. SQL: ${sql}`);
}

// =====================================================
// DATA LAYER
// =====================================================
const db = {
  clientes: {
    async list() {
      if (_clientesCache) return _clientesCache;
      // Si la lectura falla (red del celular, sesión que apenas despierta) NO se
      // guarda la lista vacía: antes quedaba «0 clientes» en todo el CRM hasta
      // recargar. Se reintenta una vez; una lista vacía tampoco se guarda (la
      // próxima pantalla vuelve a preguntar).
      const leer = async () => { try { return await sb.from('clientes').select('*').order('nombre'); } catch (e) { return { data: null, error: e }; } };
      let r = await leer();
      if (r.error || !(r.data || []).length) { await new Promise(ok => setTimeout(ok, 700)); r = await leer(); }
      window._clientesFallo = r.error ? (r.error.message || 'sin conexión') : null;
      if (r.error) return [];
      if ((r.data || []).length) _clientesCache = r.data;
      return r.data || [];
    },
    async refresh() { invalidarCache('clientes'); return db.clientes.list(); },
    async get(id) {
      return cacheDatos(`clientes:get:${id}`, async () => {
        const { data } = await sb.from('clientes').select('*').eq('id', id).single();
        return data;
      });
    },
    async insert(row) { const { data, error } = await sb.from('clientes').insert(row).select().single(); if (error) toastError(error.message); invalidarCache('clientes'); return data; },
    async update(id, row) { const { error } = await sb.from('clientes').update(row).eq('id', id); if (error) toastError(error.message); invalidarCache('clientes'); },
    async remove(id) { await sb.from('clientes').delete().eq('id', id); invalidarCache('clientes', 'seguimientos', 'pagos', 'pendientes', 'mediciones', 'metas'); },
  },
  pagos: {
    // Un rango de meses ('2026-10' a '2027-09'): la tabla de Pagos cruza de año.
    async listRango(desde, hasta) {
      return cacheDatos(`pagos:rango:${desde}:${hasta}`, async () => {
        const { data } = await sb.from('pagos').select('*').gte('mes', desde).lte('mes', hasta);
        return data || [];
      });
    },
    async listAnio(anio) {
      return cacheDatos(`pagos:anio:${anio}`, async () => {
        const { data } = await sb.from('pagos').select('*').gte('mes', `${anio}-01`).lte('mes', `${anio}-12`);
        return data || [];
      });
    },
    async listMes(mes) {
      return cacheDatos(`pagos:mes:${mes}`, async () => {
        const { data } = await sb.from('pagos').select('*, clientes(nombre, moneda)').eq('mes', mes);
        return data || [];
      });
    },
    async upsert(row) {
      const { data, error } = await sb.from('pagos').upsert(row, { onConflict: 'user_id,cliente_id,mes' }).select().single();
      if (error) toastError(error.message);
      invalidarCache('pagos');
      // Marcar un pago cambia lo que ve el cliente en su app: la columna
      // "En su app" tiene que volver a preguntar, no repetir lo de hace un rato.
      olvidarAvisosApp();
      return data;
    },
    async update(id, row) { await sb.from('pagos').update(row).eq('id', id); invalidarCache('pagos'); olvidarAvisosApp(); },
    async remove(id) { await sb.from('pagos').delete().eq('id', id); invalidarCache('pagos'); olvidarAvisosApp(); },
  },
  seguimientos: {
    async listCliente(cliente_id) {
      return cacheDatos(`seguimientos:cliente:${cliente_id}`, async () => {
        const { data } = await sb.from('seguimientos').select('*').eq('cliente_id', cliente_id).order('semana', { ascending: false });
        return data || [];
      });
    },
    async listSemana(semana) {
      return cacheDatos(`seguimientos:semana:${semana}`, async () => {
        const { data } = await sb.from('seguimientos').select('*, clientes(nombre)').eq('semana', semana);
        return data || [];
      });
    },
    async listAll() {
      return cacheDatos('seguimientos:all', async () => {
        const { data } = await sb.from('seguimientos').select('*');
        return data || [];
      });
    },
    async get(id) { const { data } = await sb.from('seguimientos').select('*').eq('id', id).single(); return data; },
    async getByClienteSemana(cliente_id, semana) {
      const { data } = await sb.from('seguimientos').select('*').eq('cliente_id', cliente_id).eq('semana', semana).maybeSingle();
      return data;
    },
    // Guarda de verdad, o revienta. Nunca devuelve como si hubiera guardado.
    async upsert(row, intento = 0) {
      const { data, error } = await sb.from('seguimientos').upsert(row, { onConflict: 'user_id,cliente_id,semana' }).select().single();
      invalidarCache('seguimientos');
      if (!error) return data;
      // ¿Es una columna que la base todavía no tiene? Se reintenta sin ella
      // (pueden faltar varias, de ahí el contador de intentos).
      const falta = intento < 5 ? columnaQueFalta(error, row) : null;
      if (falta) {
        avisarColumnaFaltante('seguimientos', falta);
        const resto = { ...row };
        delete resto[falta];
        return db.seguimientos.upsert(resto, intento + 1);
      }
      // La fila pudo haberse escrito y ser el SELECT de vuelta el que falló
      // (RLS de lectura): antes de dar por perdida la semana, se comprueba.
      if (error.code === 'PGRST116' && row.cliente_id && row.semana) {
        const guardada = await db.seguimientos.getByClienteSemana(row.cliente_id, row.semana);
        if (guardada) return guardada;
      }
      const e = new Error(error.message || 'No pude guardar la semana');
      e.code = error.code;
      e.details = error.details;
      throw e;
    },
    async remove(id) { await sb.from('seguimientos').delete().eq('id', id); invalidarCache('seguimientos'); },
  },
  pendientes: {
    async list() {
      return cacheDatos('pendientes:all', async () => {
        const { data } = await sb.from('pendientes').select('*, clientes(nombre)').order('estado').order('fecha_limite', { nullsFirst: false });
        return data || [];
      });
    },
    async listCliente(cliente_id) {
      return cacheDatos(`pendientes:cliente:${cliente_id}`, async () => {
        const { data } = await sb.from('pendientes').select('*').eq('cliente_id', cliente_id).order('estado').order('fecha_limite');
        return data || [];
      });
    },
    async listAbiertos() {
      return cacheDatos('pendientes:abiertos', async () => {
        const { data } = await sb.from('pendientes').select('*, clientes(nombre)').eq('estado', 'abierto').order('fecha_limite');
        return data || [];
      });
    },
    async insert(row) { const { data, error } = await sb.from('pendientes').insert(row).select().single(); if (error) toastError(error.message); invalidarCache('pendientes'); return data; },
    async update(id, row) { await sb.from('pendientes').update(row).eq('id', id); invalidarCache('pendientes'); },
    async toggle(id, estadoActual) {
      const nuevo = estadoActual === 'completado' ? 'abierto' : 'completado';
      await sb.from('pendientes').update({ estado: nuevo, completado_en: nuevo === 'completado' ? fmt.hoy() : null }).eq('id', id);
      invalidarCache('pendientes');
      return nuevo;
    },
    async hacerGeneral(id) { await sb.from('pendientes').update({ scope: 'general', seguimiento_id: null }).eq('id', id); invalidarCache('pendientes'); },
    async remove(id) { await sb.from('pendientes').delete().eq('id', id); invalidarCache('pendientes'); },
  },
  mediciones: {
    async listCliente(cliente_id) {
      return cacheDatos(`mediciones:cliente:${cliente_id}`, async () => {
        const { data } = await sb.from('mediciones_corporales').select('*').eq('cliente_id', cliente_id).order('fecha', { ascending: true });
        return data || [];
      });
    },
    async insert(row) {
      const { data, error } = await sb.from('mediciones_corporales').insert(row).select().single();
      if (error) toastError(error.message);
      invalidarCache('mediciones');
      return data;
    },
    async update(id, row) { await sb.from('mediciones_corporales').update(row).eq('id', id); invalidarCache('mediciones'); },
    async remove(id) { await sb.from('mediciones_corporales').delete().eq('id', id); invalidarCache('mediciones'); },
  },
  // Historial de metas nutricionales. Cada meta que se fija o se envía al
  // Mealtracker deja una fila, para poder leer cualquier resultado contra la
  // meta que estaba VIGENTE en ese momento.
  // listCliente devuelve null (no []) si la tabla aún no existe en Supabase:
  // así la UI distingue "sin historial" de "falta la migración" y nunca
  // rompe una ficha por una tabla que no se ha creado.
  metas: {
    async listCliente(cliente_id) {
      return cacheDatos(`metas:cliente:${cliente_id}`, async () => {
        const { data, error } = await sb.from('metas_historial').select('*')
          .eq('cliente_id', cliente_id)
          .order('fecha', { ascending: false })
          .order('created_at', { ascending: false });
        if (error) return null;
        return data || [];
      });
    },
    async insert(row) {
      const { data, error } = await sb.from('metas_historial').insert(row).select().single();
      invalidarCache('metas');
      if (error) return null;
      return data;
    },
    async update(id, row) { await sb.from('metas_historial').update(row).eq('id', id); invalidarCache('metas'); },
    async remove(id) { await sb.from('metas_historial').delete().eq('id', id); invalidarCache('metas'); },
  },
  settings: {
    // Mismo blindaje que el seguimiento: si la base todavía no tiene una
    // columna que el CRM manda (porque falta correr el SQL), se reintenta sin
    // ella en vez de perder TODOS los ajustes por un campo nuevo.
    async save(s, intento = 0) {
      const { data: { user } } = await sb.auth.getUser();
      const fila = { user_id: user.id, ...s, updated_at: new Date().toISOString() };
      const { error } = await sb.from('settings').upsert(fila);
      if (!error) { _settings = { ..._settings, ...s }; return true; }
      const falta = intento < 5 ? columnaQueFalta(error, fila) : null;
      if (falta) {
        avisarColumnaFaltante('settings', falta);
        const resto = { ...s };
        delete resto[falta];
        return db.settings.save(resto, intento + 1);
      }
      toastError(error.message);
      return false;
    },
  },
};

function copConv(monto, moneda) {
  return moneda === 'USD' ? Number(monto || 0) * _settings.usd_cop_rate : Number(monto || 0);
}
// Un pago en pesos. Hay cobros guardados sin moneda (los genera el mes
// automático): esos van en la moneda del cliente, la misma que muestra su
// celda. Antes se sumaban como pesos y un cliente en USD salía sin convertir.
function copPago(p, porId) {
  const c = porId && porId[p.cliente_id];
  return copConv(p.monto, p.moneda || (c && c.moneda) || 'COP');
}
const porIdDe = (clientes) => Object.fromEntries((clientes || []).map(c => [c.id, c]));

// =====================================================
// ROUTER
// =====================================================
const routes = {};
let _currentView = 'dashboard';

// ── El "Cargando…" ahora se aplaza ──────────────────────────────────────
// Antes cada vista borraba la pantalla y escribía "Cargando…" ANTES de pedir
// los datos. Con la caché la mayoría de re-pintados tardan 2-5 ms, así que
// ese cartel solo producía un parpadeo blanco que hacía sentir lento algo
// que ya era instantáneo. Ahora solo aparece si de verdad se pasa de 160 ms,
// y mientras tanto se queda lo que había (que es lo que hace una app nativa).
let _tCargando = null;
// Repintar la MISMA sección (tras marcar, guardar, filtrar…) nunca borra lo
// que se ve: se queda en pantalla y se cambia cuando llega lo nuevo. Mientras
// tanto, una barrita fina arriba dice que se está actualizando. El esqueleto
// gris solo sale al ENTRAR a una sección nueva que tarda.
let _mismaVista = false;
function barraActualizando(on) {
  let b = document.getElementById('crm-actualizando');
  if (!on) { if (b) b.classList.remove('on'); return; }
  if (!b) {
    b = document.createElement('div');
    b.id = 'crm-actualizando';
    document.body.appendChild(b);
    const st = document.createElement('style');
    st.textContent = '#crm-actualizando{position:fixed;left:0;right:0;top:0;height:3px;z-index:9999;pointer-events:none;opacity:0;transition:opacity .15s;background:linear-gradient(90deg,rgba(242,201,76,0) 0%,#F2C94C 50%,rgba(242,201,76,0) 100%);background-size:50% 100%;background-repeat:no-repeat;animation:crm-act 1s linear infinite}'
      + '#crm-actualizando.on{opacity:1}@keyframes crm-act{from{background-position:-50% 0}to{background-position:150% 0}}';
    document.head.appendChild(st);
  }
  b.classList.add('on');
}
function cargando(msg = 'Cargando…') {
  const vista = _currentView;
  if (_mismaVista && view && view.firstElementChild) {
    clearTimeout(_tCargando);
    _tCargando = setTimeout(() => barraActualizando(true), 160);
    return;
  }
  // A dónde escribe la vista AHORA. Hay que capturarlo: con la doble pantalla
  // `view` puede haber vuelto a su sitio cuando el temporizador dispare, y el
  // esqueleto borraría la pantalla entera en vez del panel que estaba
  // cargando.
  const destino = view;
  // Testigo de si la vista ya se repintó. Asignar innerHTML crea nodos
  // nuevos, así que basta con comparar la identidad del primer hijo — es O(1)
  // y no obliga a serializar el HTML entero.
  //
  // Sin esto había un fallo real: las pestañas internas (Entrenamiento,
  // Pagos, Pendientes, Seguimiento, IA) llaman a su ruta DIRECTAMENTE, sin
  // pasar por el router, así que nadie cancelaba el temporizador. La vista se
  // pintaba bien y 160 ms después el esqueleto la borraba.
  const testigo = destino.firstElementChild;
  clearTimeout(_tCargando);
  _tCargando = setTimeout(() => {
    if (_currentView !== vista || destino.firstElementChild !== testigo) return;
    if (!destino.isConnected) return;
    destino.innerHTML = `<div class="card">
      <div class="sk sk-line" style="width:38%"></div>
      <div class="sk sk-card" style="margin:.9rem 0"></div>
      <div class="sk sk-line" style="width:72%"></div>
      <div class="sk sk-line" style="width:55%"></div>
      <div class="text-xs text-slate-400 mt-3">${escapeHtml(msg)}</div>
    </div>`;
  }, 160);
}
function finCargando() { clearTimeout(_tCargando); _tCargando = null; barraActualizando(false); }

// Si una consulta se cuelga o revienta, la pantalla no puede quedarse muerta:
// se ve qué pasó y hay un botón para reintentar. Antes el error se iba a la
// consola y la vista se quedaba con el esqueleto puesto para siempre — que es
// justo el "aprieto un botón y no pasa nada".
function pintarErrorVista(e) {
  const msg = (e && e.message) || String(e || 'Error desconocido');
  view.innerHTML = `
    <div class="card border-l-4 border-red-400">
      <div class="font-bold text-slate-800 mb-1">No pude cargar esta sección</div>
      <p class="text-sm text-slate-600 mb-3">${escapeHtml(msg)}</p>
      <div class="flex gap-2 flex-wrap">
        <button class="btn btn-primary btn-sm" onclick="refrescarVista()">Reintentar</button>
        <button class="btn btn-secondary btn-sm" onclick="location.reload()">Recargar el CRM</button>
      </div>
    </div>`;
}

let _renderGen = 0, _renderHecho = 0;
async function correrVista(gen = _renderGen) {
  // Red de seguridad de la doble pantalla: cada repintado arranca escribiendo
  // en el contenedor principal. Si algo dejó `view` apuntando a una columna
  // que ya no existe, aquí se endereza solo en vez de pintar en el vacío.
  view = VIEW_ROOT;
  try {
    // Tope global: una consulta a Supabase que no vuelve (proyecto dormido,
    // red de datos con paquetes perdidos) dejaba la vista colgada sin fin.
    await conTiempoLimite(
      Promise.resolve((routes[_currentView] || routes.dashboard)()),
      25000, 'Esta sección');
  } catch (e) {
    if (gen === _renderGen) pintarErrorVista(e);
  } finally {
    if (gen === _renderGen) finCargando();
  }
  // Una sección vieja que terminó DESPUÉS de la nueva pintó encima: se
  // repinta la actual (sale de la caché, es inmediato).
  if (gen !== _renderGen && _renderHecho >= _renderGen) { _renderPendiente = true; }
  if (gen === _renderGen) _renderHecho = gen;
}

async function navigate(name) {
  _currentView = routes[name] ? name : (routes.hoy ? 'hoy' : 'dashboard');
  if (_currentView !== 'seguimiento') document.body.classList.remove('seg-mesa-on');
  try { sessionStorage.setItem(VISTA_KEY, JSON.stringify({ vista: _currentView, y: 0 })); } catch (e) {}
  // La doble pantalla ensancha el marco: fuera de Seguimiento se quita.
  document.body.classList.toggle('split-on', _split.on && _currentView === 'seguimiento');
  $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === _currentView));
  if (typeof segBarraFuera === 'function') segBarraFuera();
  // En el teléfono la tira de secciones se desliza: si la sección activa
  // queda fuera de la vista no sabes dónde estás parado.
  const activo = $(`.nav-item[data-view="${_currentView}"]`);
  if (activo && activo.scrollIntoView) {
    try { activo.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (e) {}
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
  await rerenderView({ nueva: true });
}

// Re-renderiza la vista actual sin saltar el scroll (para toggles de checkboxes)
//
// Los repintados se hacen EN FILA, nunca a la vez. Varias cargas terminan
// juntas (compCargar, nutCargar, la data fresca del seguimiento) y cada una
// pide su repintado; si dos corren solapados se pisan el DOM a medio pintar —
// y con la doble pantalla, además, se pisan el destino de escritura y la
// sección termina pintándose en una columna que ya se reemplazó. Con la fila,
// el segundo espera al primero y, si llegaron varios, se hace uno solo al
// final (que es el que tiene los datos buenos).
let _renderEnCurso = null;
let _renderPendiente = false;
// Cambiar de sección ({ nueva: true }) NO hace fila: la sección nueva arranca
// ya, sin esperar a que termine de cargar la que dejaste (antes, si «Hoy»
// tardaba 5 s, entrar a Clientes también tardaba 5 s). Si la vieja termina
// después y pinta encima, se repinta la actual.
async function rerenderView(op = {}) {
  if (_renderEnCurso && !op.nueva) { _renderPendiente = true; return _renderEnCurso; }
  if (op.nueva) _renderPendiente = false;
  const gen = ++_renderGen;
  const y = window.scrollY;
  const p = (async () => {
    _mismaVista = !op.nueva;
    try { await correrVista(gen); } finally {
      if (_renderEnCurso === p) _renderEnCurso = null;
      // Misma sección: el scroll se queda donde estabas.
      if (!op.nueva && gen === _renderGen && Math.abs(window.scrollY - y) > 2) window.scrollTo({ top: y, behavior: 'instant' });
      if (gen === _renderGen) _mismaVista = false;
    }
    if (_renderPendiente && !_renderEnCurso) { _renderPendiente = false; await rerenderView(); }
  })();
  _renderEnCurso = p;
  return p;
}

// ── Volver de un guardado SIN cambiar de pantalla ───────────────────────
// Antes, guardar un cliente hacía navigate('clientes'), guardar una semana
// hacía navigate('seguimiento')… y te sacaba de donde estabas (de Composición,
// de la ficha, del filtro que tenías puesto) y te mandaba al principio de otra
// sección con el scroll arriba. Ahora se refresca LA MISMA pantalla, con su
// cliente, su pestaña y su scroll intactos.
async function refrescarVista(...tablas) {
  if (tablas.length) invalidarCache(...tablas);
  const y = window.scrollY;
  await rerenderView();
  // Doble restauración: la vista puede crecer un frame después (listas que se
  // rellenan solas), y sin el segundo salto el scroll queda corto.
  window.scrollTo({ top: y, behavior: 'instant' });
  requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
}
window.refrescarVista = refrescarVista;

// Guardar algo de un cliente (una medición, un pendiente) tiene dos vueltas
// legítimas según de dónde saliste:
//  · desde la ficha (Clientes / Inicio) → se reabre la ficha, que es lo que
//    estabas leyendo;
//  · desde Composición, Nutrición, Entrenamiento o Seguimiento → te quedas en
//    esa sección, con tu cliente y tu pestaña, y solo se refrescan los datos.
// Antes siempre se hacía lo primero: registrabas una medición desde
// Composición y te escupía a la ficha del cliente.
async function volverTrasGuardarCliente(clienteId, ...tablas) {
  invalidarCache('clientes', ...tablas);
  if (_currentView === 'composicion' && typeof compCargar === 'function') {
    await compCargar(clienteId, { forzar: true });
    return;
  }
  if (['nutricion', 'entrenamiento', 'seguimiento'].includes(_currentView)) {
    await refrescarVista();
    return;
  }
  verCliente(clienteId);
}
window.volverTrasGuardarCliente = volverTrasGuardarCliente;

$$('.nav-item').forEach(b => b.addEventListener('click', () => navigate(b.dataset.view)));

// =====================================================
// VIEW: DASHBOARD
// =====================================================
routes.dashboard = async () => {
  cargando();
  const hoy = fmt.hoy();
  const mes = fmt.mesActual();
  const semana = fmt.semanaISO();
  const en7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  const [clientes, pagosMes, pendAbiertos, allSegs] = await Promise.all([
    db.clientes.list(),
    db.pagos.listMes(mes),
    db.pendientes.listAbiertos(),
    db.seguimientos.listAll(),
  ]);

  const activos = clientes.filter(c => c.estado === 'activo');

  // Cobrado y pendiente del mes
  const pagadosMes = pagosMes.filter(p => p.pagado);
  const cliPorId = porIdDe(clientes);
  const cobrado = pagadosMes.reduce((s, p) => s + copPago(p, cliPorId), 0);
  const porCobrar = activos.reduce((s, c) => {
    const p = pagosMes.find(pp => pp.cliente_id === c.id);
    if (p && p.pagado) return s;
    if (p && Number(p.monto) === 0) return s; // monto 0 = mes sin cobro (premio, cortesía)
    // Si hay un pago pendiente registrado, usar su monto; si no, el de la ficha
    const monto = p && Number(p.monto) > 0 ? p.monto : c.monto;
    const moneda = (p && Number(p.monto) > 0 && p.moneda) || c.moneda;
    return s + copConv(monto, moneda);
  }, 0);

  // Vencidos: cliente activo cuyo día_pago YA PASÓ este mes (desde el día
  // siguiente — el mismo día aún no cuenta) y no tiene pago marcado. Esta
  // lista además respeta los días de gracia: es la bandeja de "ya toca
  // cobrarle", no el estado visual (la tabla de Pagos muestra el vencido
  // desde el día siguiente, sin gracia).
  const diaHoy = new Date().getDate();
  const vencidos = activos.filter(c => {
    if (c.sin_cobro || !c.dia_pago || c.dia_pago >= diaHoy) return false;
    const p = pagosMes.find(pp => pp.cliente_id === c.id);
    if (p && (p.pagado || Number(p.monto) === 0)) return false; // pagado o mes sin cobro
    return true;
  }).map(c => ({ ...c, dias_vencido: diaHoy - c.dia_pago }))
    .filter(c => c.dias_vencido > (c.dias_gracia || 0));

  // Próximos 7 días (incluye el que vence HOY)
  const proximos = activos.filter(c => {
    if (c.sin_cobro || !c.dia_pago) return false;
    const p = pagosMes.find(pp => pp.cliente_id === c.id);
    if (p && (p.pagado || Number(p.monto) === 0)) return false; // pagado o mes sin cobro
    const diff = c.dia_pago - diaHoy;
    return diff >= 0 && diff <= 7;
  }).map(c => ({ ...c, dias_falta: c.dia_pago - diaHoy }));

  // Clientes en riesgo
  const enRiesgo = clientes.filter(c => helpers.enRiesgo(c, allSegs));

  // Cumpleaños semana
  const cumples = clientes.filter(c => {
    if (!c.fecha_nacimiento) return false;
    const d = helpers.diasHastaCumple(c.fecha_nacimiento);
    return d !== null && d <= 7;
  }).sort((a, b) => helpers.diasHastaCumple(a.fecha_nacimiento) - helpers.diasHastaCumple(b.fecha_nacimiento));

  const total = cobrado + porCobrar;
  const pct = total > 0 ? Math.round((cobrado / total) * 100) : 0;

  // «Para hoy»: lo que hay que hacer hoy, en una sola lista y con su botón.
  const ICO_HOY = {
    pago: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/></svg>',
    hoy: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    riesgo: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  };
  const paraHoy = [
    ...vencidos.map(c => ({ tipo: 'pago', icono: ICO_HOY.pago, color: '#D64541', fondo: '#FDECE8', nombre: c.nombre,
      detalle: `Pago vencido · día ${c.dia_pago} · ${fmt.money(c.monto, c.moneda)}`, boton: 'Marcar pagado', accion: `marcarPagoRapido('${c.id}')`,
      extra: `<button class="btn btn-ghost btn-sm" title="Copiar recordatorio de pago para WhatsApp" onclick="copiarRecordatorioPago('${c.id}')">Recordar</button>` })),
    ...proximos.filter(c => c.dias_falta === 0).map(c => ({ tipo: 'hoy', icono: ICO_HOY.hoy, color: '#C9672B', fondo: '#FDF1E6', nombre: c.nombre,
      detalle: `Su pago vence hoy · ${fmt.money(c.monto, c.moneda)}`, boton: 'Marcar pagado', accion: `marcarPagoRapido('${c.id}')` })),
    ...enRiesgo.slice(0, 6).map(c => ({ tipo: 'riesgo', icono: ICO_HOY.riesgo, color: '#3C7BD6', fondo: '#EAF1FB', nombre: c.nombre,
      detalle: 'Hace rato sin contacto: escríbele', boton: 'Abrir', accion: `abrirNuevoSeguimiento('${c.id}')` })),
  ];

  view.innerHTML = `
    <div class="mb-6 flex items-end justify-between gap-3 flex-wrap" data-inicio-cabecera>
      <div>
        <div class="em-eyebrow">${new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })} · semana ${semana.split('-W')[1]}</div>
        <h2 class="text-2xl font-bold text-slate-900">Hola, ${escapeHtml(_settings.nombre_coach)}</h2>
        <p class="text-sm text-slate-500">1 USD = COP ${_settings.usd_cop_rate.toLocaleString('es-CO')}</p>
      </div>
      <div class="flex gap-2">
        <button class="btn btn-secondary" onclick="navigate('clientes')">Buscar cliente</button>
        <button class="btn btn-primary" onclick="nuevoCliente()">+ Nuevo cliente</button>
      </div>
    </div>

    <!-- Ciclos por vencer (ciclos-vencen.js) -->
    <div id="cic-aviso-inicio"></div>
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6" data-inicio-kpis>
      <div class="card">
        <div class="flex items-center justify-between mb-2"><span class="text-sm font-semibold text-slate-500">Activos</span><span class="text-lg">👥</span></div>
        <div class="text-3xl font-bold">${activos.length}</div>
        <div class="text-xs text-slate-500 mt-1">${clientes.filter(c => c.estado === 'pausa').length} en pausa</div>
      </div>
      <div class="card">
        <div class="flex items-center justify-between mb-2"><span class="text-sm font-semibold text-slate-500">Cobrado mes</span><span class="text-lg">💰</span></div>
        <div class="text-2xl font-bold text-emerald-600">${fmt.moneyCop(cobrado)}</div>
        <div class="text-xs text-slate-500 mt-1">${pagadosMes.length} pagos · ${pct}% del mes</div>
      </div>
      <div class="card">
        <div class="flex items-center justify-between mb-2"><span class="text-sm font-semibold text-slate-500">Por cobrar</span><span class="text-lg">⏳</span></div>
        <div class="text-2xl font-bold text-amber-600">${fmt.moneyCop(porCobrar)}</div>
        <div class="text-xs text-slate-500 mt-1">${activos.length - pagadosMes.length} pendientes</div>
      </div>
      <div class="card">
        <div class="flex items-center justify-between mb-2"><span class="text-sm font-semibold text-slate-500">En riesgo</span><span class="text-lg">⚠️</span></div>
        <div class="text-3xl font-bold text-red-600">${enRiesgo.length}</div>
        <div class="text-xs text-slate-500 mt-1">requieren atención</div>
      </div>
    </div>

    <div class="em-inicio-fila mb-4">
      <div class="card" data-para-hoy>
        <div class="flex items-center justify-between mb-1">
          <h3 class="em-h3">Para hoy</h3>
          ${paraHoy.length ? `<span class="text-sm font-semibold text-slate-500">${paraHoy.length} ${paraHoy.length === 1 ? 'cosa' : 'cosas'}</span>` : ''}
        </div>
        ${paraHoy.length ? paraHoy.map(it => `
          <div class="flex items-center gap-3" style="border-top:1px solid #F1EFEA;padding:12px 0" data-para-hoy-item="${it.tipo}">
            <span style="width:38px;height:38px;border-radius:12px;display:grid;place-items:center;flex:none;background:${it.fondo};color:${it.color}">${it.icono}</span>
            <div class="flex-1 min-w-0">
              <div class="font-bold text-slate-900 truncate" style="font-size:15px">${escapeHtml(it.nombre)}</div>
              <div class="text-[13px] text-slate-500 truncate">${it.detalle}</div>
            </div>
            ${it.extra || ''}
            <button class="btn btn-secondary btn-sm" onclick="${it.accion}">${it.boton}</button>
          </div>`).join('') : '<div class="text-sm text-slate-500 py-3">Nada urgente hoy: pagos al día y todos en contacto.</div>'}
      </div>
      <div class="card" data-equipo>
        <h3 class="em-h3" style="margin-bottom:12px">Cómo va tu equipo</h3>
        <div id="inicio-equipo" class="text-sm text-slate-500">Calculando…</div>
      </div>
    </div>

    <div class="card mb-4" data-inicio-seg>
      <h3 class="em-h3" style="margin-bottom:4px">Seguimientos</h3>
      <div id="inicio-seg" class="text-sm text-slate-500">Calculando…</div>
    </div>

    <div class="card mb-4" data-inicio-encuesta>
      <h3 class="em-h3" style="margin-bottom:4px">Encuesta de la app</h3>
      <div id="inicio-encuesta" class="text-sm text-slate-500">Calculando…</div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">

      ${false && vencidos.length > 0 ? `
        <div class="card">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-slate-900 flex items-center gap-2" title="Clientes cuyo día de pago ya pasó (contando sus días de gracia) sin pago registrado"><span class="w-2 h-2 rounded-full bg-red-500"></span>Pagos vencidos <span class="text-xs font-normal text-slate-400">(pasada su gracia)</span></h3>
            <span class="tag tag-red">${vencidos.length}</span>
          </div>
          <div class="space-y-2">
            ${vencidos.map(c => `
              <div class="flex items-center justify-between p-3 bg-red-50 rounded-xl">
                <div class="flex items-center gap-3 flex-1 min-w-0">
                  ${helpers.avatar(c.nombre, 9)}
                  <div class="min-w-0">
                    <div class="font-medium text-sm truncate">${escapeHtml(c.nombre)}</div>
                    <div class="text-xs text-red-700">Día ${c.dia_pago} · ${fmt.money(c.monto, c.moneda)}</div>
                  </div>
                </div>
                <button class="btn btn-ghost btn-sm" title="Copiar recordatorio de pago para WhatsApp" onclick="copiarRecordatorioPago('${c.id}')">💬</button>
                <button class="btn btn-dark btn-sm" onclick="marcarPagoRapido('${c.id}')">Marcar pagado</button>
              </div>`).join('')}
          </div>
        </div>` : ''}

      ${proximos.filter(c => c.dias_falta > 0).length > 0 ? `
        <div class="card">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-slate-900 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-amber-500"></span>Próximos 7 días</h3>
            <span class="tag tag-yellow">${proximos.filter(c => c.dias_falta > 0).length}</span>
          </div>
          <div class="space-y-2">
            ${proximos.filter(c => c.dias_falta > 0).map(c => `
              <div class="flex items-center justify-between p-3 bg-amber-50 rounded-xl">
                <div class="flex items-center gap-3 flex-1 min-w-0">
                  ${helpers.avatar(c.nombre, 9)}
                  <div class="min-w-0">
                    <div class="font-medium text-sm truncate">${escapeHtml(c.nombre)}</div>
                    <div class="text-xs text-amber-700">${c.dias_falta === 0 ? '⏰ Vence HOY' : `En ${c.dias_falta} día(s)`} · ${fmt.money(c.monto, c.moneda)}</div>
                  </div>
                </div>
                <button class="btn btn-dark btn-sm" onclick="marcarPagoRapido('${c.id}')">Marcar</button>
              </div>`).join('')}
          </div>
        </div>` : ''}

      ${false && enRiesgo.length > 0 ? `
        <div class="card">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-slate-900 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-orange-500"></span>Clientes en riesgo</h3>
            <span class="tag tag-orange">${enRiesgo.length}</span>
          </div>
          <div class="space-y-2">
            ${enRiesgo.slice(0, 5).map(c => `
              <div class="flex items-center gap-3 p-3 hover:bg-slate-50 rounded-xl cursor-pointer" onclick="abrirNuevoSeguimiento('${c.id}')">
                ${helpers.avatar(c.nombre, 9)}
                <div class="flex-1 min-w-0">
                  <div class="font-medium text-sm truncate">${escapeHtml(c.nombre)}</div>
                  <div class="text-xs text-orange-700">Reactivar contacto</div>
                </div>
                <button class="btn btn-secondary btn-sm">Abrir</button>
              </div>`).join('')}
          </div>
        </div>` : ''}

      ${pendAbiertos.length > 0 ? `
        <div class="card">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-slate-900 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-violet-500"></span>Pendientes urgentes</h3>
            <span class="tag tag-violet">${pendAbiertos.length}</span>
          </div>
          <div class="space-y-2">
            ${pendAbiertos.slice(0, 5).map(p => `
              <div class="flex items-start gap-3 p-3 hover:bg-slate-50 rounded-xl">
                <input type="checkbox" class="mt-1 rounded" onchange="togglePendienteDash('${p.id}', '${p.estado}')">
                <div class="flex-1 min-w-0">
                  <div class="font-medium text-sm">${escapeHtml(p.descripcion)}</div>
                  <div class="text-xs text-slate-500">${p.para === 'coach' ? '🧢 Tuyo' : escapeHtml(p.clientes?.nombre || '')} · ${p.scope === 'semana' ? '<span class="text-violet-600 font-semibold">Semanal</span>' : '<span class="text-emerald-600 font-semibold">General</span>'} ${p.fecha_limite ? '· vence ' + fmt.fechaCorta(p.fecha_limite) : ''}</div>
                </div>
                <span class="tag ${p.prioridad === 'alta' ? 'tag-red' : p.prioridad === 'baja' ? 'tag-gray' : 'tag-yellow'}">${p.prioridad}</span>
              </div>`).join('')}
          </div>
        </div>` : ''}

      ${cumples.length > 0 ? `
        <div class="card">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-slate-900 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-pink-500"></span>Cumpleaños esta semana</h3>
            <span class="tag tag-violet">${cumples.length}</span>
          </div>
          <div class="space-y-2">
            ${cumples.map(c => {
              const d = helpers.diasHastaCumple(c.fecha_nacimiento);
              return `
              <div class="flex items-center gap-3 p-3 hover:bg-slate-50 rounded-xl">
                ${helpers.avatar(c.nombre, 9)}
                <div class="flex-1">
                  <div class="font-medium text-sm">${escapeHtml(c.nombre)}</div>
                  <div class="text-xs text-pink-700">🎂 ${d === 0 ? '¡Hoy!' : d === 1 ? 'Mañana' : `En ${d} días`}</div>
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>` : ''}

    </div>
  `;
  if (typeof cicAviso === 'function') cicAviso('cic-aviso-inicio');
  if (typeof inicioEquipo === 'function') inicioEquipo('inicio-equipo');
  segPintarInicio(activos);
  if (typeof encPintarInicio === 'function') encPintarInicio(activos, clientes);
};

// ═══════════════════════════════════════════════════════════════════════
// LOS ENTRENOS QUE EL CLIENTE MARCÓ EN SU APP
// ═══════════════════════════════════════════════════════════════════════
// Hasta ahora "días de fuerza hechos" se escribía a mano: el coach preguntaba
// por WhatsApp o lo estimaba. Pero desde que el módulo de entrenamiento está
// en la app del cliente, el dato ya existe — cada sesión que el cliente marca
// queda en `sesiones`. Esto lo trae y lo pone donde se necesita.
//
// NO PISA lo que el coach escribió. Rellena solo cuando el campo está vacío
// y la semana es NUEVA; si ya hay un registro guardado o el coach ya tecleó
// algo, el número real se muestra al lado con un botón para usarlo. El coach
// tiene contexto que la base no tiene ("entrenó pero no marcó", "esa sesión
// la abrió sin hacer nada") y esa corrección debe ganar siempre.
async function jalarEntrenos(cliente, semana, esSemanaNueva) {
  const caja = $('#sg-entrenos-real');
  if (!caja || !cliente?.id) return;
  const [ini, fin] = semanaISOToRange(semana);

  let sesiones = [], rutinasFase = null;
  try {
    const { data, error } = await sb.from('sesiones')
      .select('id, fecha, estado, rutina_id, origen')
      .eq('cliente_id', cliente.id)
      .gte('fecha', ini).lte('fecha', fin);
    if (error) throw error;
    sesiones = data || [];

    // Cuántos días PLANEÓ esa fase: las rutinas de la fase activa. Es mejor
    // dato que la meta de la ficha, que es un número general del cliente.
    const { data: fases } = await sb.from('fases')
      .select('id').eq('cliente_id', cliente.id).eq('estado', 'activa')
      .order('orden', { ascending: false }).limit(1);
    if (fases && fases[0]) {
      // Se traen los ids y se cuentan aquí en vez de pedir un count exacto:
      // son cuatro o cinco filas, y así no depende de una opción del cliente
      // de Supabase que no todos los caminos soportan igual.
      const { data: rr } = await sb.from('rutinas')
        .select('id').eq('fase_id', fases[0].id).eq('archivada', false);
      if (Array.isArray(rr) && rr.length) rutinasFase = rr.length;
    }
  } catch (e) {
    // Sin las tablas de entrenamiento (o sin permiso), esto simplemente no
    // aparece: el coach sigue escribiendo a mano como siempre.
    return;
  }

  const completadas = sesiones.filter(x => x.estado === 'completada');
  const hechas = completadas.length;
  const aMedias = sesiones.filter(x => x.estado === 'en_curso').length;
  if (!sesiones.length && rutinasFase === null) return;

  // De dónde salió el número. No es lo mismo que el cliente lo marcara en su
  // app que que lo trajera la importación de Trainerize: el número puede ser
  // igual de cierto, pero solo el primero prueba que está usando la app. Sin
  // esta distinción el CRM decía "✓ marcó en su app" sobre historial
  // importado, y además rellenaba el seguimiento solo dándolo por bueno.
  const deSuApp = completadas.filter(x => (x.origen || 'cliente') === 'cliente').length;
  const importadas = completadas.filter(x => x.origen === 'importada').length;
  const soloImportado = hechas > 0 && deSuApp === 0;
  const cuando = completadas.length
    ? completadas.map(x => x.fecha).sort()
    : [];
  const rango = cuando.length
    ? ` (${fmt.fechaCorta(cuando[0])}${cuando.length > 1 ? ` – ${fmt.fechaCorta(cuando[cuando.length - 1])}` : ''})`
    : '';

  const deQue = rutinasFase ? ` de <strong>${rutinasFase}</strong> programados` : '';
  const medias = aMedias ? ` · ${aMedias} quedó a medias` : '';
  const fe = $('#sg-fe'), fp = $('#sg-fp');

  // Autorrelleno solo en semana nueva, con el campo vacío Y con datos que el
  // cliente puso él. El historial importado se ofrece, no se da por bueno:
  // rellenar solo con él te firmaría una adherencia que nadie registró.
  if (esSemanaNueva && fe && !String(fe.value).trim() && !soloImportado) {
    fe.value = hechas;
    if (fp && !String(fp.value).trim() && rutinasFase) fp.value = rutinasFase;
    recalcScores();
    caja.innerHTML = `<span class="text-emerald-600">✓ Puesto desde su app:</span> marcó <strong>${hechas}</strong> entreno(s) esta semana`
      + deQue + medias + '. Corrígelo si sabes algo que la app no.';
    return;
  }

  window._segEntrenosReales = { hechas, planeadas: rutinasFase };
  const usar = ` <button type="button" class="text-emerald-600 font-semibold underline" onclick="usarEntrenosReales()">usar</button>`;

  if (soloImportado) {
    caja.innerHTML = `<span class="text-slate-500">📦 De su historial de Trainerize:</span> `
      + `<strong class="text-slate-600">${importadas}</strong> entreno(s)${rango}`
      + deQue + '. <span class="text-slate-500">Todavía no ha marcado nada en su app.</span>' + usar;
    return;
  }

  caja.innerHTML = `En su app marcó <strong class="text-slate-600">${deSuApp}</strong> entreno(s)`
    + (importadas ? ` · ${importadas} más vienen de Trainerize` : '')
    + deQue + medias + usar;
}

window.usarEntrenosReales = () => {
  const r = window._segEntrenosReales;
  if (!r) return;
  const fe = $('#sg-fe'), fp = $('#sg-fp');
  if (fe) fe.value = r.hechas;
  if (fp && r.planeadas) fp.value = r.planeadas;
  recalcScores();
  toast('✓ Puesto lo que marcó en su app');
};

window.abrirNuevoSeguimiento = async (clienteId) => {
  // El seguimiento se hace sobre la semana YA vencida (la que acaba de cerrar),
  // no la semana en curso: así se garantiza que el cliente terminó sus entrenos
  // (algunos entrenan el fin de semana). Siempre se puede navegar con ◀ ▶.
  await abrirModalSeguimiento(clienteId, fmt.semanaPrev(fmt.semanaISO()));
};

// Cambia la semana del modal de seguimiento sin cerrarlo. Si esa semana ya
// tiene registro, lo abre para editar; si no, abre una vacía. Avisa si hay
// datos sin guardar en la semana actual.
window.cambiarSemanaSeg = (clienteId, semanaActual, delta) => {
  const nueva = delta < 0 ? fmt.semanaPrev(semanaActual) : fmt.semanaNext(semanaActual);
  if (delta > 0 && nueva > fmt.semanaISO()) { toast('No puedes registrar una semana futura'); return; }
  const hayDatos = ['#sg-fe', '#sg-kcal', '#sg-prote', '#sg-avances', '#sg-notas', '#sg-pend']
    .some(sel => ($(sel)?.value || '').trim())
    || ACTIVIDADES_EXTRA.some(a => ($(`#sg-act-${a.id}`)?.value || '').trim());
  if (hayDatos && !confirm('¿Cambiar de semana? Se perderá lo que no hayas guardado en esta.')) return;
  abrirModalSeguimiento(clienteId, nueva);
};

window.togglePendienteDash = async (id, estado) => {
  await db.pendientes.toggle(id, estado);
  rerenderView();
};

// El pago se gestiona en Pagos. En las demás pantallas (Equipo) queda solo un
// punto de color (verde al día, rojo debe) que lleva a Pagos.
window.pagoPunto = (debe, detalle = '') => debe == null ? '<span style="color:#C2BFB8">—</span>'
  : `<a href="#" data-pago-punto="${debe ? 'debe' : 'ok'}" title="${debe ? 'Debe' : 'Al día'}${detalle ? ' · ' + escapeHtml(detalle) : ''} · ver en Pagos" onclick="event.preventDefault();event.stopPropagation();navigate('pagos')" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none;color:inherit"><i style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${debe ? '#D9483B' : '#46965A'}"></i></a>`;

// Genera y copia un recordatorio de pago amable para pegar en WhatsApp
window.copiarRecordatorioPago = async (clienteId) => {
  const c = await db.clientes.get(clienteId);
  if (!c) return;
  const nombre = (c.nombre || '').split(' ')[0];
  const partes = [
    `Hola ${nombre}! 👋`,
    '',
    `Te escribo para recordarte la mensualidad de ${fmt.mesEsLargo(fmt.mesActual())} (${fmt.money(c.monto, c.moneda)}).`,
  ];
  if (c.metodo_pago_preferido) partes.push(`Puedes hacerlo por ${c.metodo_pago_preferido === 'paypal' ? 'PayPal' : 'transferencia'} como siempre.`);
  partes.push('', 'Cualquier cosa me dices. ¡Seguimos con toda! 💪');
  const texto = partes.join('\n');
  try {
    await navigator.clipboard.writeText(texto);
    toast('✓ Recordatorio copiado, pégalo en WhatsApp');
  } catch (e) {
    prompt('Copia manualmente:', texto);
  }
};

window.marcarPagoRapido = async (clienteId) => {
  const cliente = await db.clientes.get(clienteId);
  const mes = fmt.mesActual();
  openModal(modalShell(`Registrar pago · ${escapeHtml(cliente.nombre)}`, `
    <div class="space-y-3">
      <div class="bg-slate-50 rounded-xl p-3 text-sm">
        Mes: <strong>${fmt.mesEsLargo(mes)}</strong> · Monto sugerido: <strong>${fmt.money(cliente.monto, cliente.moneda)}</strong>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div><label>Monto</label><input id="pg-monto" type="number" step="0.01" value="${cliente.monto || ''}"></div>
        <div><label>Moneda</label>
          <select id="pg-moneda">
            <option value="COP" ${(cliente.moneda || 'COP') === 'COP' ? 'selected' : ''}>COP</option>
            <option value="USD" ${cliente.moneda === 'USD' ? 'selected' : ''}>USD</option>
          </select>
        </div>
        <div><label>Fecha del pago</label><input id="pg-fecha" type="date" value="${fmt.hoy()}"></div>
        <div><label>Método</label><input id="pg-metodo" placeholder="${cliente.metodo_pago_preferido || 'Transferencia, Nequi…'}" value="${cliente.metodo_pago_preferido || ''}"></div>
      </div>
      <div><label>Nota</label><input id="pg-nota" placeholder="(opcional)"></div>
    </div>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary" onclick="confirmarPagoRapido('${clienteId}', '${mes}')">Guardar pago</button>
  `));
};

window.confirmarPagoRapido = async (clienteId, mes) => {
  await db.pagos.upsert({
    cliente_id: clienteId, mes, pagado: true,
    monto: Number($('#pg-monto').value) || 0,
    moneda: $('#pg-moneda').value,
    fecha_pago: $('#pg-fecha').value || fmt.hoy(),
    metodo: $('#pg-metodo').value || null,
    nota: $('#pg-nota').value || null,
  });
  closeModal();
  toast('Pago registrado');
  rerenderView();
};

// =====================================================
// VIEW: SEGUIMIENTO
// =====================================================
// Caché de datos del seguimiento: al hacer click en un cliente se pinta AL
// INSTANTE con los datos ya cargados (cero parpadeo de "Cargando…") y la
// data fresca se trae en silencio por detrás y re-pinta solo si cambió algo.
let _segDataCache = null;

// =====================================================
// DOBLE PANTALLA · Seguimiento + otra sección al lado
// =====================================================
// Haciendo el seguimiento de la semana uno necesita mirar lo otro: qué
// entrenó, qué comió, cómo se movió el peso. Antes había que salir de
// Seguimiento, mirar, y volver — perdiendo el cliente, la pestaña y el
// scroll. Con la doble pantalla la bitácora se queda a la izquierda y a la
// derecha se abre la sección que quieras, con EL MISMO cliente ya cargado.
//
// No es una copia de esas secciones: es la sección de verdad, funcionando.
// El truco está en `view`, que es a dónde escribe la vista: mientras se
// pinta el panel derecho, `view` apunta a esa columna, así que Entrenamiento,
// Nutrición y Composición escriben ahí sin enterarse (ver conVista()).
const SPLIT_PANELES = [
  ['entrenamiento', '🏋️ Entrenamiento'],
  ['nutricion',     '🥗 Alimentación'],
  ['composicion',   '🧬 Composición'],
];
const SPLIT_ANCHO_MIN = 1280;   // debajo de esto no hay ancho para dos columnas
const _split = {
  on: false,
  panel: 'entrenamiento',
  sync: null,   // 'clienteId|panel' ya sincronizado (evita recargar en bucle)
};
// La preferencia se recuerda entre sesiones (es una forma de trabajar, no un
// botón que se aprieta cada vez), pero nunca se restaura en una pantalla
// angosta: ahí las dos columnas se apilan y el panel quedaría a mil píxeles
// de scroll.
try {
  const guardado = JSON.parse(localStorage.getItem('em_split') || 'null');
  // La doble pantalla se quitó del Seguimiento: no se restaura.
  if (false && guardado && window.innerWidth >= SPLIT_ANCHO_MIN) {
    _split.on = !!guardado.on;
    if (SPLIT_PANELES.some(([id]) => id === guardado.panel)) _split.panel = guardado.panel;
  }
} catch (e) { /* sin localStorage: se arranca en una sola pantalla */ }
function splitRecordar() {
  try { localStorage.setItem('em_split', JSON.stringify({ on: _split.on, panel: _split.panel })); } catch (e) {}
}

// Las secciones se repintan llamando a su propia ruta (entTab, entVerCliente).
// Si esa llamada llega con `view` apuntando al contenedor principal, borraría
// la pantalla entera en vez del panel. Se envuelven una sola vez, la primera
// vez que se abre la doble pantalla (a esa altura ya cargaron todos los
// scripts, incluido nutricion-plus.js que reemplaza routes.nutricion).
let _splitRutasEnvueltas = false;
function splitEnvolverRutas() {
  if (_splitRutasEnvueltas) return;
  _splitRutasEnvueltas = true;
  for (const [nombre] of SPLIT_PANELES) {
    const original = routes[nombre];
    if (typeof original !== 'function') continue;
    routes[nombre] = async function (...args) {
      if (_split.on && _currentView === 'seguimiento' && view === VIEW_ROOT) return rerenderView();
      return original.apply(this, args);
    };
  }
}

window.splitToggle = () => {
  _split.on = !_split.on;
  _split.sync = null;
  if (_split.on) { splitEnvolverRutas(); _segView = 'focus'; }
  splitRecordar();
  VIEW_ROOT.innerHTML = '';   // el andamio cambia: se pinta de cero
  rerenderView();
};
window.splitCerrar = () => { if (_split.on) window.splitToggle(); };
window.splitPanel = (cual) => {
  _split.panel = cual;
  _split.sync = null;
  splitRecordar();
  rerenderView();
};

// Prepara el lienzo y devuelve dónde va el Seguimiento.
function splitLienzo() {
  document.body.classList.toggle('split-on', _split.on);
  if (!_split.on) {
    if (VIEW_ROOT.querySelector('#split-a')) VIEW_ROOT.innerHTML = '';
    return VIEW_ROOT;
  }
  let izq = VIEW_ROOT.querySelector('#split-a');
  if (!izq) {
    VIEW_ROOT.innerHTML = `
      <div class="split">
        <section class="split-col" id="split-a"></section>
        <section class="split-col split-col-b" id="split-b"></section>
      </div>`;
    izq = VIEW_ROOT.querySelector('#split-a');
  }
  return izq;
}

// Deja la sección del panel apuntando al cliente que se está siguiendo. Solo
// la primera vez para ese par cliente+panel: si después cambias de cliente
// DENTRO del panel, se respeta hasta que cambies de cliente en el seguimiento.
function splitSincronizarCliente() {
  const cid = _selectedClienteId;
  if (!cid) return;
  const marca = `${cid}|${_split.panel}`;
  if (_split.sync === marca) return;
  _split.sync = marca;
  try {
    if (_split.panel === 'entrenamiento') {
      if (typeof _ent === 'object' && _ent) { _ent.tab = 'clientes'; _ent.clienteId = cid; }
    } else if (_split.panel === 'composicion') {
      if (typeof _comp === 'object' && _comp && _comp.clienteId !== cid) { _comp.tab = 'panorama'; compCargar(cid); }
    } else if (_split.panel === 'nutricion') {
      if (typeof _nut === 'object' && _nut && _nut.clienteId !== cid) {
        _nut.ia = null;
        nutCargar(cid, _nut.semana || fmt.semanaISO());
      }
    }
  } catch (e) { /* la sección no cargó: el panel mostrará su propio aviso */ }
}

async function segPintarPanel() {
  const col = VIEW_ROOT.querySelector('#split-b');
  if (!col) return;
  const scroll = col.scrollTop;
  splitSincronizarCliente();
  const nombre = (_segDataCache?.clientes || []).find(c => c.id === _selectedClienteId)?.nombre || '';
  col.innerHTML = `
    <div class="split-bar">
      <div class="split-tabs">
        ${SPLIT_PANELES.map(([id, lab]) => `
          <button class="chip ${_split.panel === id ? 'active' : ''}" onclick="splitPanel('${id}')">${lab}</button>
        `).join('')}
      </div>
      <button class="split-x" onclick="splitCerrar()" title="Cerrar la doble pantalla">✕</button>
    </div>
    ${nombre ? `<div class="split-quien">Mostrando a <b>${escapeHtml(nombre)}</b></div>` : ''}
    <div id="split-body"></div>`;
  const cuerpo = col.querySelector('#split-body');
  const ruta = routes[_split.panel];
  if (typeof ruta !== 'function') {
    cuerpo.innerHTML = '<div class="card text-sm text-slate-500">Esa sección no está disponible.</div>';
    return;
  }
  await conVista(cuerpo, () => ruta());
  col.scrollTop = scroll;
}

routes.seguimiento = async () => {
  const renderSeguimiento = (todos, allSegs) => {
  // Solo ACTIVOS. Un cliente en pausa o finalizado no es trabajo de esta
  // semana; llenaba la lista y obligaba a buscar entre gente con la que no
  // se está trabajando. Están en Clientes, en su subsección.
  // Excepción: si vienes de la ficha de uno que no está activo, ese sí.
  const clientes = todos.filter(c => c.estado === 'activo' || (_segIrA && c.id === _segIrA));
  // Si el que estaba abierto pasó a pausa o se finalizó, se suelta la
  // selección en vez de dejar la pantalla en blanco.
  if (_selectedClienteId && !clientes.some(c => c.id === _selectedClienteId)) _selectedClienteId = null;
  // Cada pestaña recuerda SU cliente (sessionStorage): al recargar o al
  // volver a la pestaña sigue en el mismo, aunque en otra tengas a otro.
  if (!_selectedClienteId) { const g = segClienteGuardado(); if (g && clientes.some(c => c.id === g)) _selectedClienteId = g; }
  if (!_selectedClienteId && clientes.length) _selectedClienteId = clientes[0].id;

  // Calcular última semana por cliente
  const ultPorCliente = {};
  for (const s of allSegs) {
    if (!ultPorCliente[s.cliente_id] || s.fecha > ultPorCliente[s.cliente_id].fecha) ultPorCliente[s.cliente_id] = s;
  }

  view.innerHTML = `
    <div class="flex items-baseline justify-between mb-5 flex-wrap gap-3">
      <div>
        <h2 class="text-2xl font-bold text-slate-900">Seguimiento</h2>
        <p class="text-sm text-slate-500">Tu seguimiento de la semana, cliente por cliente</p>
      </div>
      <div class="flex items-center gap-3 flex-wrap" data-seg-controles>
        <button class="btn btn-secondary" data-seg-mesa-btn onclick="segMesa(true)" title="Seguimiento a pantalla completa: clientes, su semana y los mensajes lado a lado (Esc para salir)">⛶ Mesa de trabajo</button>
      </div>
    </div>
    <div id="seg-content"></div>
  `;

  // Siempre «por cliente»: la vista panel y «Nueva semana» se quitaron (las
  // semanas se registran solas; las de antes se abren desde Timeline).
  renderSegFocus(clientes, allSegs, ultPorCliente);
  };

  // Pintar = Seguimiento en su columna (la única, o la izquierda) y, si la
  // doble pantalla está puesta, la sección elegida en la derecha.
  const pintar = async (todos, allSegs) => {
    const izq = splitLienzo();
    // En doble pantalla cada columna tiene su propio scroll: repintar no
    // puede devolverte al principio de la bitácora.
    const y = izq === VIEW_ROOT ? 0 : izq.scrollTop;
    await conVista(izq, () => renderSeguimiento(todos, allSegs));
    if (y) {
      izq.scrollTop = y;
      // El timeline se llena un instante después (renderSegFocus es asíncrono):
      // sin el segundo ajuste el scroll se queda corto.
      requestAnimationFrame(() => { izq.scrollTop = y; });
      setTimeout(() => { izq.scrollTop = y; }, 120);
    }
    if (_split.on) await segPintarPanel();
  };

  if (_segDataCache) {
    await pintar(_segDataCache.clientes, _segDataCache.allSegs);
  } else {
    cargando();
  }
  const [clientes, allSegs] = await Promise.all([db.clientes.list(), db.seguimientos.listAll()]);
  // Re-pintar solo si la data cambió respecto a lo ya pintado (evita el
  // doble render — y el salto de scroll — cuando no hay nada nuevo). La
  // firma es el contenido completo: cualquier edición, por chica que sea,
  // sí re-pinta.
  const firma = JSON.stringify([clientes, allSegs]);
  const igual = _segDataCache && _segDataCache.firma === firma;
  _segDataCache = { clientes, allSegs, firma };
  if (!igual) await pintar(clientes, allSegs);
};

// Repintar Seguimiento SIEMPRE por la fila de repintados. Llamar a la ruta
// directamente se solapaba con los repintados que disparan las cargas del
// panel derecho (compCargar, nutCargar): dos pintados a la vez se pisan el
// DOM y, con la doble pantalla, hasta el destino de escritura.
const repintarSeguimiento = () => (_currentView === 'seguimiento' ? rerenderView() : navigate('seguimiento'));
window.switchSegView = (which) => { _segView = which; repintarSeguimiento(); };

// ¿La lista de clientes va en la barra lateral? Solo en el computador, con
// la barra a la vista (ni escondida ni hecha tira arriba) y fuera de la mesa
// de trabajo, que tiene su propia columna.
function segListaEnBarra(mesa) {
  return !mesa && !enMovil() && window.innerWidth >= 1024 && !document.body.classList.contains('menu-oculto')
    && !!document.querySelector('#main-nav .nav-item[data-view="seguimiento"]');
}
// La lista en la barra: debajo del botón «Seguimiento», con el buscador.
// Usa los mismos #seg-buscar y #seg-list: filtrar y repintar funcionan igual.
function segPintarBarra(html) {
  let sub = document.querySelector('#main-nav [data-nav-sub="seguimiento"]');
  if (html == null) { if (sub) sub.remove(); return; }
  const prev = sub ? (sub.querySelector('#seg-list') || {}).scrollTop || 0 : 0;
  const q = sub ? (sub.querySelector('#seg-buscar') || {}).value || '' : '';
  if (!sub) {
    sub = document.createElement('div');
    sub.className = 'seg-barra';
    sub.dataset.navSub = 'seguimiento';
    const item = document.querySelector('#main-nav .nav-item[data-view="seguimiento"]');
    item.after(sub);
  }
  sub.innerHTML = `
    <input id="seg-buscar" class="seg-barra-buscar" placeholder="Buscar cliente…" value="${escapeHtml(q)}" oninput="filtrarClientesSidebar(this.value)">
    <div id="seg-list" class="seg-barra-lista scrollbar-thin">${html}</div>`;
  const l = sub.querySelector('#seg-list'); if (l && prev) l.scrollTop = prev;
  if (q) filtrarClientesSidebar(q);
}
// Fuera de Seguimiento la lista de la barra se quita (vuelve al entrar).
window.segBarraFuera = () => { if (_currentView !== 'seguimiento') segPintarBarra(null); };

async function renderSegFocus(clientes, allSegs, ultPorCliente) {
  // Conservar la posición de scroll del sidebar entre re-renders (al
  // seleccionar un cliente la lista no debe saltar al inicio).
  const prevScroll = $('#seg-list')?.scrollTop || 0;
  const cliente = clientes.find(c => c.id === _selectedClienteId);
  const segs = allSegs.filter(s => s.cliente_id === _selectedClienteId).sort((a, b) => b.semana.localeCompare(a.semana));
  const ordenados = clientes.slice().sort(sortByEstado);

  // Pendientes del coach (para='coach') agrupados por la semana a la que
  // pertenecen, para mostrarlos en cada tarjeta del timeline junto a los
  // del cliente.
  const coachPorSeg = {};
  let medsCliente = [];
  let metasCliente = [];
  if (cliente) {
    const [pendsAll, meds, metas] = await Promise.all([
      db.pendientes.listCliente(_selectedClienteId),
      db.mediciones.listCliente(_selectedClienteId),
      db.metas.listCliente(_selectedClienteId),
    ]);
    medsCliente = meds;
    metasCliente = metas;
    for (const p of pendsAll.filter(p => p.para === 'coach')) {
      if (!p.seguimiento_id) continue;
      (coachPorSeg[p.seguimiento_id] ||= []).push(p);
    }
  }

  // La lista va por días sin seguimiento (seguimiento-semana.js). Sin la
  // tabla del historial, como antes: por estado y última semana registrada.
  const U = typeof segUltimos === 'function' ? await segUltimos() : null;
  if (U) _seg.lista = clientes;
  // En el computador la lista va en la barra lateral, debajo de
  // «Seguimiento»: la página queda en dos pantallas (el cliente y, con la
  // doble pantalla, la otra sección). En el teléfono, en la mesa de trabajo
  // o con la barra escondida, sigue aquí.
  const mesaYa = _segMesa && !enMovil();
  // En el computador la lista va DENTRO de la página: un botón con el
  // cliente y una pestaña que se abre con el buscador (seguimiento-tabs.js).
  // En el teléfono y en la mesa de trabajo, la lista de siempre.
  const conSelector = !mesaYa && !enMovil() && typeof stSelectorHTML === 'function';
  const enBarra = !conSelector && segListaEnBarra(mesaYa);
  const listaHTML = U ? segListaHTML(clientes, U, _selectedClienteId) : ordenados.map(c => clienteSidebarItem(c, ultPorCliente[c.id])).join('');
  segPintarBarra(enBarra ? listaHTML : null);
  const sidebar = enBarra || conSelector ? '' : `
    <aside class="col-span-12 lg:col-span-4 card h-fit">
      <div class="relative mb-3">
        <input id="seg-buscar" class="pl-9" placeholder="Buscar cliente…" oninput="filtrarClientesSidebar(this.value)">
        <span class="absolute left-3 top-2.5 text-slate-400 text-sm">🔍</span>
      </div>
      <div id="seg-list" class="space-y-1 max-h-[600px] overflow-y-auto scrollbar-thin">
        ${listaHTML}
      </div>
    </aside>
  `;
  const anchoCliente = enBarra || conSelector ? 'col-span-12' : 'col-span-12 lg:col-span-8';
  const selector = conSelector ? stSelectorHTML(cliente, listaHTML) : '';

  if (!cliente) {
    $('#seg-content').innerHTML = `<div class="grid grid-cols-12 gap-4" data-seg-grid data-seg-movil="lista">${sidebar}${selector ? `<div class="col-span-12">${selector}</div>` : ''}<div class="${anchoCliente} card text-slate-500">Selecciona un cliente${enBarra ? ' en la barra de la izquierda' : ''}.</div></div>`;
    const sl0 = $('#seg-list'); if (sl0 && prevScroll) sl0.scrollTop = prevScroll;
    return;
  }

  // Promedio últimas 4 semanas
  const prom = segs.slice(0, 4).map(helpers.promedioAdh).filter(v => v !== null);
  const promAdh = prom.length ? prom.reduce((a, b) => a + b, 0) / prom.length : null;

  // Tendencia
  let tend = '→';
  let tendColor = 'text-slate-500';
  if (segs.length >= 2) {
    const a = helpers.promedioAdh(segs[0]);
    const b = helpers.promedioAdh(segs[1]);
    if (a !== null && b !== null) {
      if (a > b + 0.3) { tend = '↗'; tendColor = 'text-emerald-600'; }
      else if (a < b - 0.3) { tend = '↘'; tendColor = 'text-red-600'; }
    }
  }

  // Sparkline
  const points = segs.slice(0, 8).reverse().map(helpers.promedioAdh).filter(v => v !== null);
  const sparkPoints = points.length >= 2 ? points.map((v, i) => `${(i / (points.length - 1)) * 100},${24 - v * 2.4}`).join(' ') : '';

  window._stSegs = { id: cliente.id, segs };
  const mesa = _segMesa && !enMovil();
  document.body.classList.toggle('seg-mesa-on', mesa);
  $('#seg-content').innerHTML = `${mesa ? `
    <div class="seg-mesa" data-seg-mesa>
      <div class="seg-mesa-bar">
        <b>Seguimiento</b><span>Mesa de trabajo · arrastra la línea entre columnas para cambiar el ancho</span>
        <button class="btn btn-primary btn-sm" data-seg-mesa-salir onclick="segMesa(false)">✕ Salir de la mesa</button>
      </div>` : ''}
    <div class="grid grid-cols-12 gap-4 ${mesa ? 'seg-mesa-grid' : ''}" data-seg-grid data-seg-movil="${_segMovil}">
      ${mesa ? `<section class="seg-mesa-col">${sidebar}</section>` : sidebar}
      <div class="${anchoCliente} space-y-4 ${mesa ? 'seg-mesa-col' : ''}" data-st-col>
        ${selector}
        ${segCabeceraHTML(cliente)}
        ${_segModo !== 'dialogo' && typeof stTabsHTML === 'function' ? stTabsHTML() : ''}
        <div class="seg-modo" data-seg-modo>
          <button type="button" class="${_segModo === 'semana' ? 'active' : ''}" data-seg-modo-btn="semana" onclick="segModo('semana')">Semana</button>
          <button type="button" class="${_segModo === 'dialogo' ? 'active' : ''}" data-seg-modo-btn="dialogo" onclick="segModo('dialogo')">Diálogo</button>
        </div>
        ${_segModo === 'dialogo' ? '<div class="card" id="seg-dialogo"><div class="es-vacio">Armando su diálogo…</div></div>' : `
        ${esArmazonHTML(cliente, { sinMensajes: mesa })}

        <div class="text-xs font-bold text-slate-500 uppercase tracking-wider px-1 pt-2" data-st-de="entreno comida composicion">Más de ${escapeHtml(String(cliente.nombre || '').split(/\s+/)[0])}</div>
        <details class="card" data-seg-adherencia data-st-de="entreno">
          <summary class="cursor-pointer text-xs font-bold text-slate-500 uppercase tracking-wider">Adherencia y alineación · últimas semanas</summary>
          <div class="mt-3">${clienteHeaderCard(cliente, segs, promAdh, tend, tendColor, sparkPoints)}</div>
        </details>

        <details class="card" data-st-de="comida">
          <summary class="cursor-pointer text-xs font-bold text-slate-500 uppercase tracking-wider">🥗 Historial de meta nutricional y macros</summary>
          <div class="mt-3">${historialMetasHTML(cliente, metasCliente, { max: 12 })}</div>
        </details>

        <details class="card" data-st-de="composicion">
          <summary class="cursor-pointer text-xs font-bold text-slate-500 uppercase tracking-wider">📏 Historial de peso y composición corporal</summary>
          <div class="mt-3">${historialCorporalHTML(cliente, medsCliente, {})}</div>
        </details>

        ${typeof pfPanel === 'function' ? `<details class="card" data-seg-progreso data-st-de="entreno">
          <summary class="cursor-pointer text-xs font-bold text-slate-500 uppercase tracking-wider">📈 Progreso de fuerza · gráficas por ejercicio y por patrón</summary>
          <div class="mt-3" id="seg-pf"></div>
        </details>` : ''}

        ${typeof stTabsHTML === 'function' ? '' : `<h4 class="text-xs font-bold text-slate-500 uppercase tracking-wider px-1 pt-2">Timeline · ${segs.length} semana(s)</h4>
        <div class="space-y-3 em-timeline">
          ${segs.length === 0 ? '<div class="card text-sm text-slate-500 text-center py-8">Sin registros aún.</div>' : segs.map(s => seguimientoCard(s, coachPorSeg[s.id] || [])).join('')}
        </div>`}`}
      </div>
      ${mesa ? '<section class="seg-mesa-col"><div class="es-card" data-es-mensajes><div class="es-k">Mensajes</div></div></section>' : ''}
    </div>${mesa ? '</div>' : ''}
  `;
  const sl = $('#seg-list'); if (sl && prevScroll) sl.scrollTop = prevScroll;
  if (_segModo === 'dialogo') {
    if (typeof dtPintar === 'function') dtPintar(cliente);
    // En la mesa, la tercera columna sigue con los mensajes de la semana.
    if (mesa && typeof esSemanaDe === 'function') esSemanaDe(cliente, esLunesDe(cliente, fmt.hoy())).then(S => {
      const m = document.querySelector('[data-es-mensajes]');
      if (m && m.isConnected) { _es.mensajes = esMensajes(cliente, S); m.innerHTML = `<div class="es-k">Mensajes</div>${esMensajesHTML(_es.mensajes)}`; }
    }).catch(() => {});
    return;
  }
  if (typeof vtResumen === 'function') vtResumen('#seg-vt', cliente.id);
  if (typeof pfPanel === 'function') pfPanel('#seg-pf', cliente.id);
  esPintar(cliente);
}
window.segModo = (m) => {
  _segModo = m === 'dialogo' ? 'dialogo' : 'semana';
  try { localStorage.setItem('crm:segModo', _segModo); } catch (e) { /* sin almacenamiento */ }
  repintarSeguimiento();
};

// La cabecera del cliente en Seguimiento: quién es, su ciclo y su pago, y los
// atajos para ajustar (Entrenamiento, Alimentación), ver la ficha o escribirle.
function segCabeceraHTML(c) {
  const telWa = String(c.telefono || '').replace(/[^\d]/g, '');
  const sub = [c.objetivo, c.dia_pago ? `pago el ${c.dia_pago}` : null].filter(Boolean).map(escapeHtml).join(' · ');
  return `
    <div class="card seg-cab" data-seg-cabecera>
      <button type="button" class="seg-volver" data-seg-volver onclick="segVolverLista()">‹ Clientes</button>
      ${helpers.avatarBig(c.nombre)}
      <div class="seg-cab-txt">
        <div class="seg-cab-n">${escapeHtml(c.nombre)}</div>
        <div class="seg-cab-s">${sub}<span data-seg-ciclo hidden></span></div>
      </div>
      <div class="seg-cab-btns">
        <button class="btn btn-secondary btn-sm" data-seg-ir="entreno" onclick="verEntrenamientoCliente('${c.id}')"><i class="seg-pt" style="background:#5F6670"></i>Ajustar entreno</button>
        <button class="btn btn-secondary btn-sm" data-seg-ir="comida" onclick="verNutricionCliente('${c.id}')"><i class="seg-pt" style="background:#46965A"></i>Ajustar alimentación</button>
        <button class="btn btn-secondary btn-sm" data-seg-ir="ficha" onclick="verCliente('${c.id}')">Ficha</button>
        <button class="btn btn-secondary btn-sm" onclick="abrirDialogos('${c.id}')">Diálogos</button>
      </div>
    </div>`;
}

function clienteSidebarItem(c, ult) {
  const dias = ult ? fmt.diasDesde(ult.fecha) : null;
  let dot = 'bg-slate-300';
  let label = 'Sin registros';
  if (ult) {
    if (dias <= 7) { dot = 'bg-emerald-500'; label = `Última: ${fmt.labelSemana(ult.semana)} · hace ${dias}d`; }
    else if (dias <= 14) { dot = 'bg-amber-500'; label = `Última: ${fmt.labelSemana(ult.semana)} · hace ${dias}d`; }
    else { dot = 'bg-red-500'; label = `Sin registro hace ${dias}d`; }
  }
  const active = c.id === _selectedClienteId;
  return `
    <button class="w-full flex items-center gap-3 p-2.5 rounded-xl ${active ? 'bg-emerald-50 ring-1 ring-emerald-200' : 'hover:bg-slate-50'}" onclick="seleccionarCliente('${c.id}')" data-seg-cli="${c.id}" title="Ctrl/Cmd+clic: abrir en otra pestaña" data-nombre="${escapeHtml(c.nombre.toLowerCase())}">
      ${helpers.avatar(c.nombre, 10)}
      <div class="flex-1 text-left min-w-0">
        <div class="font-medium text-sm text-slate-900 truncate">${escapeHtml(c.nombre)}${c.estado !== 'activo' ? ` <span class="text-xs text-slate-400">(${c.estado})</span>` : ''}</div>
        <div class="text-xs truncate ${dias > 14 ? 'text-red-600' : 'text-slate-500'}">${label}</div>
      </div>
      <span class="w-2 h-2 rounded-full ${dot} flex-shrink-0"></span>
    </button>
  `;
}

window.filtrarClientesSidebar = (q) => {
  const ql = q.toLowerCase().trim();
  $$('#seg-list [data-nombre]').forEach(b => {
    b.style.display = !ql || b.dataset.nombre.includes(ql) ? '' : 'none';
  });
};

// ---------- Un cliente distinto en cada pestaña ----------
// El cliente abierto en Seguimiento se guarda en ESTA pestaña. Ctrl/Cmd+clic
// (o clic con la rueda) en un cliente de la lista lo abre en otra pestaña,
// sin cambiar el de esta.
const SEG_CLIENTE_KEY = 'crm:segCliente';
function segClienteGuardado() { try { return sessionStorage.getItem(SEG_CLIENTE_KEY); } catch (e) { return null; } }
window.segRecordarCliente = (id) => { try { if (id) sessionStorage.setItem(SEG_CLIENTE_KEY, String(id)); } catch (e) {} };
const segIdDeLista = (el) => {
  const b = el && el.closest ? el.closest('[data-seg-li], [data-seg-cli]') : null;
  return b ? (b.dataset.segLi || b.dataset.segCli) : null;
};
const segOtraPestana = (e) => {
  const id = segIdDeLista(e.target);
  if (!id) return;
  e.preventDefault(); e.stopPropagation();
  window.open(`${location.pathname}?seg=${encodeURIComponent(id)}`, '_blank', 'noopener');
};
document.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey) segOtraPestana(e); }, true);
document.addEventListener('auxclick', (e) => { if (e.button === 1) segOtraPestana(e); }, true);
document.addEventListener('mousedown', (e) => { if (e.button === 1 && segIdDeLista(e.target)) e.preventDefault(); }, true);

window.seleccionarCliente = (id) => {
  _selectedClienteId = id;
  segRecordarCliente(id);
  _segMovil = 'cliente';
  if (enMovil()) window.scrollTo({ top: 0, behavior: 'instant' });
  repintarSeguimiento();
};
// En el teléfono: de vuelta a la lista, sin volver a cargar nada.
// Mesa de trabajo de Seguimiento (Esc para salir). Con la doble pantalla
// puesta, se quita: la mesa ya ocupa toda la pantalla.
window.segMesa = (on = !_segMesa) => {
  _segMesa = !!on;
  try { localStorage.setItem('crm:segMesa', _segMesa ? '1' : '0'); } catch (e) {}
  if (!_segMesa) document.body.classList.remove('seg-mesa-on');
  if (_segMesa && _split.on) return splitToggle();
  repintarSeguimiento();
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && _segMesa && document.querySelector('[data-seg-mesa]') && $('#modal')?.classList.contains('hidden')) segMesa(false);
});
window.segVolverLista = () => {
  _segMovil = 'lista';
  document.querySelector('[data-seg-grid]')?.setAttribute('data-seg-movil', 'lista');
  window.scrollTo({ top: 0, behavior: 'instant' });
};

function clienteHeaderCard(c, segs, promAdh, tend, tendColor, sparkPoints) {
  const edad = helpers.edadDe(c.fecha_nacimiento);
  const semanas = segs.length;
  const inicio = c.fecha_inicio ? fmt.fecha(c.fecha_inicio) : '—';
  // Quick view de 3 semanas: el placeholder va en el template y se llena
  // async apenas el HTML esté en el DOM (mismo tick + timeout).
  setTimeout(() => quickAdherencia3Sem(c, 'quick3-seg', segs), 60);

  // Últimas 8 semanas (más antiguas a la izquierda) · scores 0-100
  // Fallback: si la semana no tiene score calculado, usar la adherencia subjetiva ×10
  const ult8 = segs.slice(0, 8).reverse();
  const labels = ult8.map(s => fmt.labelSemana(s.semana));
  const scoreDe = (s, scoreCampo, adhCampo) =>
    s[scoreCampo] != null ? s[scoreCampo] : (s[adhCampo] != null ? s[adhCampo] * 10 : null);
  const ptsEnt = ult8.map(s => scoreDe(s, 'score_entreno', 'adherencia_entreno'));
  const ptsAli = ult8.map(s => scoreDe(s, 'score_alim_metas', 'adherencia_alimentacion'));
  const ptsGlob = ult8.map(s => s.score_global ?? null);
  const hayDatos = ult8.length >= 2 && [...ptsEnt, ...ptsAli, ...ptsGlob].some(v => v !== null);

  // Promedios desglosados últimas 4 sem
  const promDim = (campo) => {
    const vals = segs.slice(0, 4).map(s => s[campo]).filter(v => v !== null && v !== undefined);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const pEnt = promDim('adherencia_entreno');
  const pAli = promDim('adherencia_alimentacion');

  // Scores promedio últimas 4 sem (objetivos %)
  const promScore = (campo) => {
    const vals = segs.slice(0, 4).map(s => s[campo]).filter(v => v !== null && v !== undefined);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const sEnt = promScore('score_entreno');
  const sAlimMetas = promScore('score_alim_metas');
  const sAlimReg = promScore('score_alim_registro');

  const alignBar = (label, adherencia, score, color) => {
    const adhVal = adherencia !== null ? adherencia.toFixed(1) : '—';
    const scorePct = score !== null ? Math.round(score) : null;
    const barWidth = score !== null ? Math.round(score) : (adherencia !== null ? adherencia * 10 : 0);
    // Como las barras de macros de la app: gruesas y del color del módulo.
    const col = emColorSerie(label, color);
    return `<div class="flex-1 min-w-[140px]" data-em-barra>
      <div class="flex items-center justify-between mb-1.5">
        <span class="text-[13px] font-bold text-slate-800">${label}</span>
        <span class="text-[13px] font-extrabold text-slate-900">${scorePct !== null ? scorePct + ' %' : adhVal === '—' ? '<span class="font-semibold text-slate-400">sin datos</span>' : adhVal + '/10'}</span>
      </div>
      <div class="em-barra"><i style="width:${barWidth}%;background:${col}"></i></div>
      ${scorePct !== null && adherencia !== null ? `<div class="text-right text-[10px] text-slate-400 mt-0.5">subjetivo: ${adhVal}/10</div>` : ''}
    </div>`;
  };

  return `
    <div class="card">
      <div class="flex items-start gap-4 flex-wrap">
        ${helpers.avatarBig(c.nombre)}
        <div class="flex-1 min-w-0">
          <h3 class="text-xl font-bold text-slate-900">${escapeHtml(c.nombre)}</h3>
          <div class="flex gap-2 mt-1 text-xs text-slate-500 flex-wrap">
            ${edad ? `<span>${edad} años</span><span>·</span>` : ''}
            ${c.ciudad ? `<span>${escapeHtml(c.ciudad)}</span><span>·</span>` : ''}
            <span>Inició ${inicio} · ${semanas} sem</span>
            <span>·</span>
            <span>${fmt.money(c.monto, c.moneda)}/mes · día ${c.dia_pago || '—'}</span>
            ${metaDiasEntreno(c) ? `<span>·</span><span>📆 ${metaDiasEntreno(c)} días/sem${(c.dias_entreno || []).length ? ` (${c.dias_entreno.join('·')})` : ''}</span>` : ''}
          </div>
          ${c.objetivo ? `<p class="text-xs text-slate-600 mt-2 italic">🎯 ${textoExpandible(c.objetivo, 110)}</p>` : ''}
          ${c.restricciones_lesiones ? `<p class="text-xs text-red-700 mt-1">⚕️ ${textoExpandible(c.restricciones_lesiones, 110)}</p>` : ''}
          ${(c.tags && c.tags.length) ? `<div class="mt-2">${c.tags.map(t => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
        </div>
        <div class="text-right">
          <div class="text-xs text-slate-500">Adherencia 4 sem</div>
          <div class="text-2xl font-bold ${promAdh === null ? 'text-slate-400' : promAdh >= 7.5 ? 'text-emerald-600' : promAdh >= 5 ? 'text-amber-600' : 'text-red-600'}">${promAdh === null ? '—' : promAdh.toFixed(1)}<span class="text-sm text-slate-400">/10</span></div>
          <div class="text-xs ${tendColor} font-semibold mt-0.5">${tend}</div>
        </div>
      </div>

      ${hayDatos ? `
      <div class="mt-5 pt-5 border-t border-slate-100">
        <div class="flex items-baseline justify-between mb-2 flex-wrap gap-2">
          <h4 class="text-xs font-bold text-slate-500 uppercase tracking-wider">Scores últimas 8 semanas (%)</h4>
          <div>
            ${legendDot('#3b82f6', 'Entreno')}
            ${legendDot('#10b981', 'Alimentación')}
            ${legendDot('#0f172a', 'Global')}
          </div>
        </div>
        ${lineChart([
          { label: 'Entreno', color: '#3b82f6', points: ptsEnt },
          { label: 'Alimentación', color: '#10b981', points: ptsAli },
          { label: 'Global', color: '#0f172a', points: ptsGlob },
        ], labels, { height: 200, escalaFija: true, yMin: 0, yMax: 100, unidad: '%', decimales: 0, area: false })}
      </div>` : ''}

      <div class="mt-4 pt-4 border-t border-slate-100">
        <h4 class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Adherencia rápida · últimas 3 semanas</h4>
        <div id="quick3-seg"><div class="text-xs text-slate-400">Cargando…</div></div>
      </div>

      <div class="mt-4 pt-4 border-t border-slate-100">
        <h4 class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Alineación 4 semanas</h4>
        <div class="flex gap-4 flex-wrap">
          ${alignBar('Entrenamiento', pEnt, sEnt, '#10b981')}
          ${alignBar('Alimentación · metas', pAli, sAlimMetas, '#3b82f6')}
          ${alignBar('Alimentación · registro', null, sAlimReg, '#8b5cf6')}
        </div>
      </div>

      ${c.meta_calorias ? `
      <div class="mt-4 pt-4 border-t border-slate-100 bg-blue-50/50 -mx-5 -mb-5 px-5 py-3 rounded-b-2xl">
        <div class="text-xs font-bold text-blue-800 uppercase mb-1">🥗 Meta nutricional diaria</div>
        <div class="text-sm font-semibold text-blue-900">${c.meta_calorias} kcal · ${c.meta_proteina_g}g prote · ${c.meta_grasas_g}g grasas · ${c.meta_carbos_g}g carbos</div>
      </div>` : ''}

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-5 pt-5 border-t border-slate-100">
        <div><div class="text-xs text-slate-500 mb-1">Estado</div><div class="font-bold">${c.estado === 'activo' ? '<span class="text-emerald-600">● Activo</span>' : c.estado === 'pausa' ? '<span class="text-orange-600">● Pausa</span>' : '<span class="text-slate-500">● Finalizado</span>'}</div></div>
        <div><div class="text-xs text-slate-500 mb-1">Lugar entreno</div><div class="font-bold capitalize">${c.lugar_entreno ? c.lugar_entreno.replace('_',' ') : '—'}</div></div>
        <div><div class="text-xs text-slate-500 mb-1">Ficha</div><button class="text-emerald-600 font-semibold text-sm hover:underline" onclick="verCliente('${c.id}')">Abrir perfil</button></div>
      </div>
    </div>
  `;
}

function seguimientoCard(s, coachPends = []) {
  const prom = helpers.promedioAdh(s);
  const ring = prom === null ? '' : prom >= 7.5 ? 'ring-good' : prom >= 5 ? 'ring-mid' : 'ring-bad';
  const pctAsis = helpers.pctAsistencia(s);
  return `
    <div class="card card-hover ${ring} cursor-pointer" onclick="editarSeguimiento('${s.id}')">
      <div class="flex items-start justify-between gap-3">
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 mb-1 flex-wrap">
            <span class="font-bold text-slate-900">Sem ${fmt.rangoSemana(s.semana)}</span>
            <span class="text-xs text-slate-400">${fmt.labelSemana(s.semana)} · reg. ${fmt.fechaCorta(s.fecha)}</span>
            ${pctAsis !== null ? `<span class="tag ${pctAsis >= 90 ? 'tag-green' : pctAsis >= 60 ? 'tag-yellow' : 'tag-red'}">📆 ${s.dias_asistidos}/${s.dias_planeados} días · ${pctAsis}%</span>` : ''}
          </div>
          ${s.avances ? `<p class="text-sm text-slate-700 mb-2 whitespace-pre-line">${textoExpandible(s.avances, 220)}</p>` : '<p class="text-sm text-slate-400 italic">Sin avances escritos</p>'}
          ${s.pendientes_semana ? `<div class="bg-amber-50 rounded-lg px-3 py-2 mt-2"><div class="text-xs font-bold text-amber-800 mb-1">👥 Le pediste al cliente:</div>${checklistHtml(s.pendientes_semana, s.id)}</div>` : ''}
          ${coachPends.length ? `<div class="bg-emerald-50 rounded-lg px-3 py-2 mt-2"><div class="text-xs font-bold text-emerald-800 mb-1">🧢 Tus tareas (coach):</div><div class="space-y-1" onclick="event.stopPropagation()">${coachPends.map(p => `
            <label class="chk-item chk-ink ${p.estado === 'completado' ? 'chk-done' : ''}">
              <input type="checkbox" class="rounded" ${p.estado === 'completado' ? 'checked' : ''} onchange="togglePendienteTimeline('${p.id}', '${p.estado}')">
              <span class="chk-text">${escapeHtml(p.descripcion)}</span>
            </label>`).join('')}${coachPends.length > 1 ? `<div class="chk-count">${coachPends.filter(p => p.estado === 'completado').length}/${coachPends.length} completados</div>` : ''}</div></div>` : ''}
          ${s.notas ? `<p class="text-xs text-slate-500 mt-2 whitespace-pre-line">📝 ${textoExpandible(s.notas, 140)}</p>` : ''}
        </div>
        <div class="flex flex-col items-end gap-1 flex-shrink-0">
          ${prom !== null ? `<span class="tag ${prom >= 7.5 ? 'tag-green' : prom >= 5 ? 'tag-yellow' : 'tag-red'}" style="font-size:0.8rem; padding: 0.25rem 0.55rem; font-weight: 700">${prom.toFixed(1)}/10</span>` : ''}
        </div>
      </div>
      ${(() => {
        // Una sola fuente de verdad por pilar: el SCORE calculado (0-100).
        // Antes la barra y el "x/10" salían de la adherencia subjetiva (que
        // ya no se diligencia → "—/10" rojo con barra vacía) mientras el %
        // verdadero aparecía aparte — se veía contradictorio. Fallback: si
        // la semana es vieja y solo tiene adherencia, se usa esa ×10.
        const pilar = (nombre, score, adh) => {
          const val = score != null ? Math.round(score) : (adh != null ? adh * 10 : null);
          return `
          <div data-em-barra>
            <div class="flex items-center justify-between mb-1"><span class="text-slate-500 font-semibold">${nombre}</span><span class="font-extrabold ${val == null ? 'text-slate-300' : 'text-slate-900'}">${val == null ? 'sin datos' : val + ' %'}</span></div>
            <div class="em-barra em-barra-fina"><i style="width:${val || 0}%;background:${emColorSerie(nombre)}"></i></div>
          </div>`;
        };
        return `
      <div class="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-slate-100 text-xs">
        ${pilar('Entreno', s.score_entreno, s.adherencia_entreno)}
        ${pilar('Alimentación', s.score_alim_metas, s.adherencia_alimentacion)}
      </div>`;
      })()}
    </div>
  `;
}

function escapeHtml(s) {
  if (!s) return '';
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ===== Texto largo compacto =====
// Los campos libres (patologías, restricciones, antecedentes, avances) se
// escriben largos y estiraban las tarjetas hasta volver ilegible la vista.
// Se muestran los primeros caracteres y el resto queda a un click.
let _txtSeq = 0;
function textoExpandible(texto, max = 90) {
  const t = (texto || '').trim();
  if (!t) return '';
  if (t.length <= max) return escapeHtml(t);
  const id = `tx${++_txtSeq}`;
  // Corta en el último espacio para no partir una palabra por la mitad.
  const corto = t.slice(0, max).replace(/\s+\S*$/, '');
  const boton = (accion, label) => `<button type="button" class="text-[11px] font-semibold ml-1" style="color:#2563eb;background:none;padding:0" onclick="event.stopPropagation(); ${accion}('${id}')">${label}</button>`;
  return `<span id="${id}-c">${escapeHtml(corto)}…${boton('verTextoCompleto', 'ver más')}</span>`
       + `<span id="${id}-f" class="hidden whitespace-pre-line">${escapeHtml(t)}${boton('verTextoCorto', 'ver menos')}</span>`;
}
window.verTextoCompleto = (id) => {
  $(`#${id}-c`)?.classList.add('hidden');
  $(`#${id}-f`)?.classList.remove('hidden');
};
window.verTextoCorto = (id) => {
  $(`#${id}-f`)?.classList.add('hidden');
  $(`#${id}-c`)?.classList.remove('hidden');
};

function renderSegBoard(clientes, allSegs) {
  const activos = clientes.filter(c => c.estado === 'activo');
  $('#seg-content').innerHTML = `
    <div class="flex gap-4 overflow-x-auto pb-3 scrollbar-thin">
      ${activos.map(c => {
        const segs = allSegs.filter(s => s.cliente_id === c.id).sort((a, b) => b.semana.localeCompare(a.semana));
        return `
          <div class="kanban-col bg-slate-200/40 rounded-2xl p-3 space-y-2 flex-shrink-0">
            <div class="flex items-center gap-2 px-2 py-1">
              ${helpers.avatar(c.nombre, 8)}
              <div class="flex-1 min-w-0">
                <div class="font-semibold text-sm truncate">${escapeHtml(c.nombre)}</div>
                <div class="text-xs text-slate-500">${segs.length} semana(s)</div>
              </div>
              <button class="text-emerald-600 font-bold text-lg" onclick="abrirNuevoSeguimiento('${c.id}')">+</button>
            </div>
            ${segs.slice(0, 6).map(s => {
              const prom = helpers.promedioAdh(s);
              const ring = prom === null ? '' : prom >= 7.5 ? 'ring-good' : prom >= 5 ? 'ring-mid' : 'ring-bad';
              return `
                <div class="bg-white rounded-xl p-3 ring-1 ring-slate-100 ${ring} cursor-pointer" onclick="editarSeguimiento('${s.id}')">
                  <div class="text-xs text-slate-400 mb-1">Sem ${fmt.rangoSemana(s.semana)} <span class="text-slate-300">· ${fmt.labelSemana(s.semana)}</span> · ${prom !== null ? prom.toFixed(1) + '/10' : '—'}</div>
                  ${s.avances ? `<div class="text-sm text-slate-700 line-clamp-3">${escapeHtml(s.avances)}</div>` : '<div class="text-xs text-slate-400 italic">Sin avances</div>'}
                  ${s.pendientes_semana ? `<div class="bg-red-50 text-red-800 text-xs rounded px-2 py-1 mt-2 line-clamp-2 whitespace-pre-line">${escapeHtml(checklistTextoPlano(s.pendientes_semana))}</div>` : ''}
                </div>
              `;
            }).join('')}
            ${segs.length === 0 ? '<div class="text-xs text-slate-400 text-center py-4">Sin registros</div>' : ''}
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// =====================================================
// Franja de CONTEXTO del seguimiento: la "película 360" del cliente que se
// lee de izquierda a derecha. 5 bloques auto-generados a partir de la data.
// =====================================================
function ctxSeguimientoHTML(cliente, past, pendsCliente) {
  const recientes = past.slice(0, 4);
  const proms = recientes.map(helpers.promedioAdh).filter(v => v !== null);
  const promAdh = proms.length ? proms.reduce((a, b) => a + b, 0) / proms.length : null;
  let tend = '→', tcol = '#94a3b8';
  if (past.length >= 2) {
    const a = helpers.promedioAdh(past[0]), b = helpers.promedioAdh(past[1]);
    if (a !== null && b !== null) { if (a > b + 0.3) { tend = '↗'; tcol = '#059669'; } else if (a < b - 0.3) { tend = '↘'; tcol = '#dc2626'; } }
  }
  const fase = (FASES_PROGRAMA.find(f => f.key === cliente.fase_programa)?.label) || '';
  const linea = (t) => `<div class="text-xs text-slate-600 mb-1">${t}</div>`;
  const col = (titulo, color, inner) => `<div class="ctx-col" style="border-top:3px solid ${color}"><div class="ctx-col-title">${titulo}</div>${inner || linea('<span class="text-slate-400">—</span>')}</div>`;

  // 1. Panorama
  const panorama = [
    cliente.objetivo ? linea(`🎯 <strong>${textoExpandible(cliente.objetivo, 70)}</strong>`) : '',
    fase ? linea(`Fase: ${fase}`) : '',
    linea(`${past.length} semana(s) registradas`),
    promAdh !== null ? linea(`Adherencia 4 sem: <strong style="color:${promAdh >= 7.5 ? '#059669' : promAdh >= 5 ? '#d97706' : '#dc2626'}">${promAdh.toFixed(1)}/10</strong> <span style="color:${tcol};font-weight:700">${tend}</span>`) : linea('Sin adherencia previa'),
  ].join('');

  // 2. Entrenamiento
  const filaEnt = (s2) => {
    const f = s2.fuerza_planeados ? `${s2.fuerza_ejecutados ?? 0}/${s2.fuerza_planeados}` : '—';
    const comp = s2.cardio_ejecutados ? ` +${s2.cardio_ejecutados}d compl.` : '';
    return `<div class="text-xs text-slate-600">${fmt.rangoSemana(s2.semana)}: fuerza <strong>${f}</strong>${comp}${s2.score_entreno != null ? ` · <span style="color:#10b981;font-weight:700">${Math.round(s2.score_entreno)}%</span>` : ''}</div>`;
  };
  const streakF = calcStreakDim(past, s2 => s2.fuerza_planeados > 0 && (s2.fuerza_ejecutados / s2.fuerza_planeados) >= 0.75);
  const entreno = (recientes.length ? recientes.slice(0, 3).map(filaEnt).join('') : linea('Sin registros de entreno'))
    + (streakF > 1 ? `<div class="text-xs mt-1" style="color:#059669;font-weight:600">🔥 ${streakF} sem cumpliendo fuerza</div>` : '')
    + (metaDiasEntreno(cliente) ? `<div class="text-xs text-slate-400 mt-1">Meta: ${metaDiasEntreno(cliente)} días/sem</div>` : '');

  // 3. Alimentación
  const filaAlim = (s2) => `<div class="text-xs text-slate-600">${fmt.rangoSemana(s2.semana)}: ${s2.kcal_promedio ?? '—'} kcal · ${s2.proteina_promedio_g ?? '—'}g P · ${s2.dias_registro_alim ?? 0}/7 reg</div>`;
  const alim = (recientes.length ? recientes.slice(0, 3).map(filaAlim).join('') : linea('Sin registros de alimentación'))
    + (cliente.meta_calorias ? `<div class="text-xs text-slate-400 mt-1">Meta: ${cliente.meta_calorias} kcal · ${cliente.meta_proteina_g}g P</div>` : `<div class="text-xs text-amber-600 mt-1">Sin meta definida</div>`);

  // 4. Salud y lesiones — texto recortado: la columna no puede crecer sin
  // límite o empuja el resto de la franja fuera de pantalla.
  const salud = [
    cliente.lesion_actual ? `<div class="text-xs text-red-700 mb-1">🩹 <strong>Lesión:</strong> ${textoExpandible(cliente.lesion_actual, 70)}${cliente.lesion_estado ? ` (${cliente.lesion_estado.replace('_', ' ')})` : ''}</div>` : '',
    cliente.restricciones_lesiones ? `<div class="text-xs text-red-700 mb-1"><strong>Restric.:</strong> ${textoExpandible(cliente.restricciones_lesiones, 70)}</div>` : '',
    cliente.patologias ? `<div class="text-xs text-red-700 mb-1"><strong>Patologías:</strong> ${textoExpandible(cliente.patologias, 70)}</div>` : '',
    cliente.suplementos ? `<div class="text-xs text-slate-600 mb-1">💊 ${textoExpandible(cliente.suplementos, 70)}</div>` : '',
  ].filter(Boolean).join('') || linea('Sin alertas de salud ✓');

  // 5. Pendientes y foco
  const abiertos = pendsCliente.filter(p => p.estado === 'abierto');
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const cands = [
    ['Entrenamiento', avg(recientes.map(s2 => s2.score_entreno).filter(v => v != null))],
    ['Alim · metas', avg(recientes.map(s2 => s2.score_alim_metas).filter(v => v != null))],
    ['Registro comidas', avg(recientes.map(s2 => s2.score_alim_registro).filter(v => v != null))],
  ].filter(c => c[1] != null).sort((a, b) => a[1] - b[1]);
  const foco = cands.length && cands[0][1] < 75 ? `<div class="text-xs mt-1" style="color:#d97706;font-weight:600">👉 Reforzar: ${cands[0][0]} (${Math.round(cands[0][1])}%)</div>` : '';
  const pend = (abiertos.length ? abiertos.slice(0, 6).map(p => `<div class="text-xs text-slate-600">${p.para === 'coach' ? '🧢' : '👥'} ${textoExpandible(p.descripcion, 60)}</div>`).join('') : linea('Sin pendientes abiertos ✓')) + foco;

  return col('📌 Panorama', '#0ea5e9', panorama)
    + col('🏋️ Entrenamiento', '#10b981', entreno)
    + col('🥗 Alimentación', '#3b82f6', alim)
    + col('⚕️ Salud y lesiones', '#ef4444', salud)
    + col('✅ Pendientes y foco', '#8b5cf6', pend);
}

// =====================================================
// HISTORIAL DE METAS NUTRICIONALES · trazabilidad
// =====================================================
// Un resultado ("bajó 2 kg", "se estancó") solo se puede leer contra la meta
// que estaba VIGENTE cuando pasó. Por eso cada meta que se fija o se envía al
// Mealtracker deja una fila en metas_historial: los números, desde cuándo,
// con qué método y sobre qué peso de referencia se calcularon.
const ORIGENES_META = {
  calculo:  { icono: '🧮', label: 'Calculada en la ficha' },
  envio_mt: { icono: '📤', label: 'Enviada al Mealtracker' },
  manual:   { icono: '✍️', label: 'Ajuste manual' },
  ficha:    { icono: '📋', label: 'Meta vigente de la ficha' },
};

function metaNums(m) {
  return { kcal: m?.kcal ?? null, p: m?.proteina_g ?? null, c: m?.carbos_g ?? null, g: m?.grasas_g ?? null };
}
function mismaMeta(a, b) {
  const x = metaNums(a), y = metaNums(b);
  return x.kcal === y.kcal && x.p === y.p && x.c === y.c && x.g === y.g;
}

// Une el historial guardado con la meta vigente de la ficha. La vigente
// SIEMPRE aparece, aunque la tabla esté vacía o falte la migración: así la
// trazabilidad se ve desde hoy y no desde el próximo cambio de meta.
function metasHistorialFilas(cliente, rows) {
  const lista = (rows || []).map(r => ({ ...r, fecha: r.fecha || (r.created_at || '').slice(0, 10) }));
  const vigente = cliente && cliente.meta_calorias ? {
    kcal: cliente.meta_calorias,
    proteina_g: cliente.meta_proteina_g,
    carbos_g: cliente.meta_carbos_g,
    grasas_g: cliente.meta_grasas_g,
  } : null;
  if (vigente && !lista.some(m => mismaMeta(m, vigente))) {
    lista.push({
      ...vigente,
      id: null,
      virtual: true,
      fecha: (cliente.meta_calculada_en || '').slice(0, 10) || null,
      metodo: cliente.meta_metodo || null,
      argumento: cliente.meta_argumento || null,
      origen: 'ficha',
      enviada_mt: !!(cliente.meta_enviada_mt && cliente.meta_enviada_mt.kcal === cliente.meta_calorias),
      enviada_at: (cliente.meta_enviada_mt || {}).at || null,
    });
  }
  // Más nueva primero. Sin fecha = meta vigente recién puesta → va arriba.
  return lista.sort((a, b) => (b.fecha || '9999-99-99').localeCompare(a.fecha || '9999-99-99'));
}

// Delta neutro: una meta que sube no es "buena" ni "mala" por sí sola, así
// que se colorea por dirección (azul sube · ámbar baja), no por juicio.
function deltaMeta(actual, previo, unidad = '') {
  if (actual == null || previo == null) return '<span class="text-slate-300">—</span>';
  const d = actual - previo;
  if (!d) return '<span class="text-slate-400">=</span>';
  return `<span style="color:${d > 0 ? '#2563eb' : '#d97706'};font-weight:600">${d > 0 ? '+' : ''}${d}${unidad}</span>`;
}

// Historial completo de metas y macros: gráficas + tabla con el delta contra
// la meta anterior y el periodo en que estuvo vigente cada una.
function historialMetasHTML(cliente, rows, opts = {}) {
  const filas = metasHistorialFilas(cliente, rows);
  const aviso = rows === null
    ? '<div class="text-xs text-amber-700 bg-amber-50 rounded-lg px-2 py-1 mb-2">⚠️ El historial de metas aún no se está guardando: falta crear la tabla <strong>metas_historial</strong> en Supabase (corre <strong>schema.sql</strong>, al final está la migración). Por ahora solo se ve la meta vigente.</div>'
    : '';
  if (!filas.length) {
    return aviso + '<p class="text-xs text-slate-500">Sin metas registradas. Calcula la meta en la ficha del cliente (sección 5 · 🥗) y quedará el primer punto del historial.</p>';
  }

  const max = opts.max || 12;
  const visibles = filas.slice(0, max);
  const asc = filas.slice().filter(m => m.kcal).reverse();

  // Gráficas: kcal por un lado (escala de miles) y macros por otro (gramos).
  let graficas = '';
  if (asc.length >= 2) {
    const fechasMetas = asc.map(m => m.fecha || fmt.hoy());
    const macros = asc.flatMap(m => [m.proteina_g, m.carbos_g, m.grasas_g]).filter(v => v != null);
    graficas = `
      <div class="grid grid-cols-1 ${opts.compacto ? '' : 'md:grid-cols-2'} gap-3 mb-3">
        ${graficaRangos({
          titulo: '🔥 Meta de calorías',
          nota: 'kcal/día · cada punto es una meta que fijaste',
          fechas: fechasMetas,
          series: [{ label: 'kcal', color: '#059669', points: asc.map(m => m.kcal ?? null) }],
          opts: { unidad: 'kcal', spanMin: 250, height: 240 },
        })}
        ${macros.length ? graficaRangos({
          titulo: '🍗 Macros de la meta',
          nota: 'gramos/día',
          fechas: fechasMetas,
          series: [
            { label: 'Proteína', color: '#2563eb', points: asc.map(m => m.proteina_g ?? null) },
            { label: 'Carbos', color: '#d97706', points: asc.map(m => m.carbos_g ?? null) },
            { label: 'Grasas', color: '#dc2626', points: asc.map(m => m.grasas_g ?? null) },
          ],
          leyenda: `${legendDot('#2563eb', 'Proteína')}${legendDot('#d97706', 'Carbos')}${legendDot('#dc2626', 'Grasas')}`,
          opts: { unidad: 'g', spanMin: 60, area: false, height: 240 },
        }) : ''}
      </div>`;
  }

  const fila = (m, i) => {
    const prev = filas[i + 1];                       // la meta anterior en el tiempo
    const sig = i === 0 ? null : filas[i - 1];       // la que la reemplazó
    const vigencia = sig
      ? `hasta ${sig.fecha ? fmt.fechaCorta(sig.fecha) : '—'}${m.fecha && sig.fecha ? ` · ${fmt.diasEntre(m.fecha, sig.fecha)} días` : ''}`
      : `<span class="text-emerald-700 font-semibold">vigente hoy</span>${m.fecha ? ` · ${fmt.diasDesde(m.fecha)} días` : ''}`;
    const org = ORIGENES_META[m.origen] || ORIGENES_META.manual;
    const ref = [
      m.peso_kg ? `${m.peso_kg} kg` : '',
      m.grasa_pct ? `${m.grasa_pct}% grasa` : '',
      m.objetivo ? escapeHtml(m.objetivo) : '',
      m.tdee ? `TDEE ${m.tdee}` : '',
      m.proteina_g_kg ? `${m.proteina_g_kg} g/kg prote` : '',
    ].filter(Boolean).join(' · ');
    return `
      <tr class="align-top">
        <td class="whitespace-nowrap">
          <div class="font-semibold text-slate-800">${m.fecha ? fmt.fechaCorta(m.fecha) : 'sin fecha'}</div>
          <div class="text-[10px] text-slate-500">${vigencia}</div>
        </td>
        <td class="whitespace-nowrap">
          <div class="font-bold text-emerald-700">${m.kcal ?? '—'} kcal</div>
          <div class="text-[10px]">${deltaMeta(m.kcal, prev?.kcal, ' kcal')}</div>
        </td>
        <td class="whitespace-nowrap text-xs">
          <span style="color:#2563eb;font-weight:700">${m.proteina_g ?? '—'}P</span> ·
          <span style="color:#d97706;font-weight:700">${m.carbos_g ?? '—'}C</span> ·
          <span style="color:#dc2626;font-weight:700">${m.grasas_g ?? '—'}G</span>
          <div class="text-[10px] text-slate-500">${deltaMeta(m.proteina_g, prev?.proteina_g)} / ${deltaMeta(m.carbos_g, prev?.carbos_g)} / ${deltaMeta(m.grasas_g, prev?.grasas_g)}</div>
        </td>
        <td class="text-xs">
          <div>${org.icono} ${org.label}</div>
          ${m.metodo ? `<div class="text-[10px] text-slate-500">${escapeHtml(m.metodo)}</div>` : ''}
          ${ref ? `<div class="text-[10px] text-slate-500">${ref}</div>` : ''}
          ${m.nota ? `<div class="text-[10px] text-slate-500">${escapeHtml(m.nota)}</div>` : ''}
        </td>
        <td class="text-xs whitespace-nowrap">
          ${m.enviada_mt
            ? `<span class="tag tag-violet">📤 en la app</span>${m.enviada_at ? `<div class="text-[10px] text-slate-500">${fmt.fechaCorta(String(m.enviada_at).slice(0, 10))}</div>` : ''}`
            : '<span class="text-slate-400">—</span>'}
        </td>
      </tr>
      ${m.argumento ? `
      <tr><td colspan="5" class="pt-0">
        <details><summary class="text-[11px] text-emerald-700 cursor-pointer">Ver argumento del cálculo</summary><pre class="text-[11px] text-slate-600 mt-1 whitespace-pre-wrap">${escapeHtml(m.argumento)}</pre></details>
      </td></tr>` : ''}`;
  };

  return `
    ${aviso}
    <div class="text-xs text-slate-500 mb-2">${filas.length} meta(s) en el historial${filas.length > 1 && filas[0].kcal && filas[filas.length - 1].kcal ? ` · desde ${filas[filas.length - 1].kcal} kcal hasta ${filas[0].kcal} kcal (${filas[0].kcal - filas[filas.length - 1].kcal >= 0 ? '+' : ''}${filas[0].kcal - filas[filas.length - 1].kcal})` : ''}</div>
    ${graficas}
    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead><tr><th>Desde</th><th>Calorías</th><th>Macros</th><th>Origen y referencia</th><th>Mealtracker</th></tr></thead>
        <tbody>${visibles.map(fila).join('')}</tbody>
      </table>
    </div>
    ${filas.length > visibles.length ? `<div class="text-xs text-slate-400 mt-1">Mostrando las ${visibles.length} más recientes de ${filas.length}.</div>` : ''}`;
}

// Guarda un punto del historial de metas. No duplica: si la última fila tiene
// exactamente los mismos números, solo la marca como enviada al Mealtracker
// cuando corresponde.
async function registrarMetaHistorial(clienteId, meta, opts = {}) {
  if (!clienteId || !meta || !meta.kcal) return null;
  const rows = await db.metas.listCliente(clienteId);
  if (rows === null) return null;                     // sin tabla: no se registra
  const ultima = rows[0];
  if (ultima && mismaMeta(ultima, meta)) {
    if (opts.enviada_mt && !ultima.enviada_mt) {
      await db.metas.update(ultima.id, { enviada_mt: true, enviada_at: new Date().toISOString() });
    }
    return ultima;
  }
  return db.metas.insert({
    cliente_id: clienteId,
    fecha: fmt.hoy(),
    ...meta,
    ...(opts.enviada_mt ? { enviada_mt: true, enviada_at: new Date().toISOString() } : {}),
  });
}

// =====================================================
// HISTORIAL DE PESO Y COMPOSICIÓN CORPORAL
// =====================================================
// Todas las mediciones cargadas, con el delta contra la anterior y contra la
// primera: el peso solo dice algo comparado consigo mismo en el tiempo.
function historialCorporalHTML(cliente, meds, opts = {}) {
  const asc = (meds || []).slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  if (!asc.length) {
    return `<p class="text-xs text-slate-500">Sin mediciones registradas.${cliente.estatura_cm ? '' : ' Falta la estatura en el perfil para estimar composición.'}</p>`;
  }
  const edad = helpers.edadDe(cliente.fecha_nacimiento);
  const compDe = (m) => calcComposicionCorporal({ peso: m.peso, grasa_pct: m.grasa_pct, edad, sexo: cliente.sexo, altura_cm: cliente.estatura_cm });
  const comps = asc.map(compDe);

  const conPeso = asc.filter(m => m.peso != null);
  const primera = conPeso[0];
  const ultima = conPeso[conPeso.length - 1];
  const anterior = conPeso.length >= 2 ? conPeso[conPeso.length - 2] : null;
  // Restas de peso y % de grasa con 2 decimales (66,15 → 64,5 = −1,65), igual que
  // en la app del cliente: así cuadra con la cuenta que hace él o su báscula.
  const dTotal = primera && ultima && primera !== ultima ? +(ultima.peso - primera.peso).toFixed(2) : null;
  const dUlt = anterior ? +(ultima.peso - anterior.peso).toFixed(2) : null;
  const semanasEntre = anterior && ultima.fecha && anterior.fecha ? fmt.diasEntre(anterior.fecha, ultima.fecha) / 7 : null;
  const ritmo = dUlt != null && semanasEntre > 0 ? +(dUlt / semanasEntre).toFixed(2) : null;
  const flecha = (d) => d == null ? '' : d > 0 ? '▲' : d < 0 ? '▼' : '=';
  const colD = (d) => d == null ? '#94a3b8' : d > 0 ? '#2563eb' : d < 0 ? '#d97706' : '#94a3b8';

  const resumen = ultima ? `
    <div class="bg-teal-50 ring-1 ring-teal-100 rounded-xl px-3 py-2 mb-2 text-sm text-teal-900 flex flex-wrap gap-x-4 gap-y-1">
      <span><strong>Último:</strong> ${ultima.peso} kg${ultima.grasa_pct ? ` · ${ultima.grasa_pct}% grasa` : ''}${ultima.cintura ? ` · ${ultima.cintura} cm cintura` : ''} <span class="text-teal-700/70 text-xs">(${fmt.fechaCorta(ultima.fecha)})</span></span>
      ${dUlt != null ? `<span style="color:${colD(dUlt)}"><strong>vs anterior:</strong> ${flecha(dUlt)} ${dUlt > 0 ? '+' : ''}${dUlt} kg${ritmo != null ? ` (${ritmo > 0 ? '+' : ''}${ritmo} kg/sem)` : ''}</span>` : ''}
      ${dTotal != null ? `<span style="color:${colD(dTotal)}"><strong>vs inicio:</strong> ${flecha(dTotal)} ${dTotal > 0 ? '+' : ''}${dTotal} kg <span class="text-xs text-teal-700/70">(desde ${fmt.fechaCorta(primera.fecha)})</span></span>` : ''}
    </div>` : '';

  const fechas = asc.map(m => m.fecha);
  const pesos = asc.map(m => m.peso ?? null).filter(v => v !== null);
  const grasasPct = asc.map(m => m.grasa_pct ?? null).filter(v => v !== null);
  const cinturas = asc.map(m => m.cintura ?? null).filter(v => v !== null);
  let graficas = '';

  // Peso y % de grasa van en gráficas SEPARADAS. Antes compartían eje: 78 kg y
  // 18% en la misma escala dejaban la línea del % pegada al suelo, plana, sin
  // poder leer sus cambios. Cada magnitud con su eje y su unidad.
  if (pesos.length >= 2) {
    graficas += graficaRangos({
      titulo: '⚖️ Peso',
      nota: 'kg · el eje se ajusta a lo que de verdad se movió',
      fechas,
      series: [{ label: 'Peso', color: '#10b981', points: asc.map(m => m.peso ?? null) }],
      opts: { unidad: 'kg', spanMin: 1.5, height: opts.compacto ? 220 : 260, decimales: 1 },
    });
  }
  if (grasasPct.length >= 2) {
    graficas += graficaRangos({
      titulo: '🔥 % de grasa corporal',
      nota: 'porcentaje · escala propia, no comparte eje con el peso',
      fechas,
      series: [{ label: '% grasa', color: '#f59e0b', points: asc.map(m => m.grasa_pct ?? null) }],
      opts: { unidad: '%', spanMin: 1.5, height: opts.compacto ? 220 : 260, decimales: 1 },
    });
  }
  if (cinturas.length >= 2) {
    graficas += graficaRangos({
      titulo: '📏 Cintura',
      nota: 'cm · la medida que mejor sigue la grasa visceral',
      fechas,
      series: [{ label: 'Cintura', color: '#8b5cf6', points: asc.map(m => m.cintura ?? null) }],
      opts: { unidad: 'cm', spanMin: 2, height: opts.compacto ? 200 : 240, decimales: 1 },
    });
  }
  const conComp = comps.filter(Boolean);
  if (conComp.length >= 2 && conComp.some(x => x.masa_muscular_smm_kg)) {
    const magras = comps.map(x => x?.masa_magra_kg ?? null);
    const grasasKg = comps.map(x => x?.masa_grasa_kg ?? null);
    const smm = comps.map(x => x?.masa_muscular_smm_kg ?? null);
    const todos = [...magras, ...grasasKg, ...smm].filter(v => v !== null);
    if (todos.length) {
      // Tres gráficas pequeñas, no tres líneas en una. Masa magra ronda los
      // 58 kg, el músculo esquelético los 10 y la grasa los 20: en un solo eje
      // las tres salen planas, que es exactamente lo que no se podía leer.
      // Cada una con su escala muestra su propio movimiento.
      graficas += `
        <div class="text-xs font-bold text-slate-700 mt-3 mb-1">🧬 Composición corporal (estimada)</div>
        <div class="text-[10px] text-slate-400 mb-2">kg · Lee 2000 para músculo esquelético, peso × (1 − %grasa) para magra. Cada una con su propia escala. Estimaciones, no DEXA.</div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-2">
          ${[
            ['Masa magra', '#10b981', magras],
            ['Músculo esquelético', '#3b82f6', smm],
            ['Masa grasa', '#f59e0b', grasasKg],
          ].map(([etiqueta, color, puntos]) => graficaRangos({
            titulo: etiqueta,
            fechas,
            series: [{ label: etiqueta, color, points: puntos }],
            opts: { unidad: 'kg', spanMin: 1.5, height: 210, decimales: 1 },
          })).join('')}
        </div>`;
    }
  }

  // Tabla completa, de la más reciente a la más antigua, con delta contra la
  // medición previa (que es la lectura que de verdad usa el coach).
  const idxDesc = asc.map((_, i) => i).reverse();
  const filas = idxDesc.map(i => {
    const m = asc[i], c = comps[i];
    const p = i > 0 ? asc[i - 1] : null;
    const dp = p && m.peso != null && p.peso != null ? +(m.peso - p.peso).toFixed(2) : null;
    const dg = p && m.grasa_pct != null && p.grasa_pct != null ? +(m.grasa_pct - p.grasa_pct).toFixed(2) : null;
    return `
      <tr>
        <td class="whitespace-nowrap">${fmt.fechaCorta(m.fecha)}</td>
        <td class="whitespace-nowrap">${m.peso ?? '—'}${dp != null ? ` <span class="text-[10px]" style="color:${colD(dp)}">${dp > 0 ? '+' : ''}${dp}</span>` : ''}</td>
        <td class="whitespace-nowrap">${m.grasa_pct ?? '—'}${dg != null ? ` <span class="text-[10px]" style="color:${colD(dg)}">${dg > 0 ? '+' : ''}${dg}</span>` : ''}</td>
        <td>${c?.masa_magra_kg ?? '—'}</td>
        <td>${c?.masa_muscular_smm_kg ?? '—'}</td>
        <td>${c?.masa_grasa_kg ?? '—'}</td>
        <td>${m.cintura ?? '—'}</td>
        ${opts.editable ? `<td class="text-right"><button class="btn btn-ghost text-xs" onclick="eliminarMedicion('${m.id}', '${cliente.id}')" title="Eliminar medición">✕</button></td>` : ''}
      </tr>
      ${m.notas ? `<tr><td colspan="${opts.editable ? 8 : 7}" class="text-[11px] text-slate-500 pt-0">📝 ${textoExpandible(m.notas, 100)}</td></tr>` : ''}`;
  }).join('');

  return `
    ${resumen}
    ${graficas}
    <div class="overflow-x-auto" style="max-height:${opts.compacto ? '260px' : '420px'};overflow-y:auto">
      <table class="w-full text-sm">
        <thead><tr><th>Fecha</th><th>Peso</th><th>% grasa</th><th>Magra</th><th>SMM</th><th>Grasa kg</th><th>Cintura</th>${opts.editable ? '<th></th>' : ''}</tr></thead>
        <tbody>${filas}</tbody>
      </table>
    </div>
    <div class="text-[10px] text-slate-400 mt-1">Magra · SMM · Grasa kg son estimaciones a partir de peso, %grasa, edad, sexo y estatura.</div>`;
}

// =====================================================
// SEMANAS ANTERIORES · la visual completa dentro del modal de la semana
// =====================================================
// Antes tocaba salir del modal para recordar qué se registró la semana
// pasada (días cumplidos, qué se le pidió al cliente, qué quedó pendiente del
// coach). Ahora esa película va DENTRO de la edición: se decide qué poner en
// la semana nueva sin cerrar nada.
function semanaAnteriorCardHTML(cliente, s, coachPends = [], abierta = false) {
  const pctF = s.fuerza_planeados ? Math.round(((s.fuerza_ejecutados ?? 0) / s.fuerza_planeados) * 100) : null;
  const colorPct = (p) => p == null ? '#94a3b8' : p >= 90 ? '#059669' : p >= 60 ? '#d97706' : '#dc2626';
  const animos = { excelente: '🤩', bien: '😊', neutro: '😐', bajo: '😕', 'muy bajo': '😔' };
  const pendCliente = parseChecklist(s.pendientes_semana);
  const pendPendientes = pendCliente.filter(p => !p.done);
  const coachAbiertos = coachPends.filter(p => p.estado !== 'completado');
  const chip = (txt, color) => `<span class="tag" style="background:${color}18;color:${color};font-weight:700">${txt}</span>`;
  const metaAlim = cliente.meta_calorias;
  const dKcal = metaAlim && s.kcal_promedio != null ? s.kcal_promedio - metaAlim : null;

  return `
    <details class="bg-white rounded-xl ring-1 ring-slate-200 mb-2" ${abierta ? 'open' : ''}>
      <summary class="cursor-pointer px-3 py-2 flex items-center gap-2 flex-wrap">
        <span class="font-bold text-slate-800">${fmt.labelSemana(s.semana)}</span>
        <span class="text-xs text-slate-400">${fmt.fechaCorta(s.fecha)}</span>
        ${s.score_global != null ? chip(`${Math.round(s.score_global)}% global`, colorPct(s.score_global)) : ''}
        ${pctF != null ? chip(`💪 ${s.fuerza_ejecutados ?? 0}/${s.fuerza_planeados}`, colorPct(pctF)) : ''}
        ${s.dias_registro_alim != null ? chip(`📓 ${s.dias_registro_alim}/7 reg`, colorPct(Math.round((s.dias_registro_alim / 7) * 100))) : ''}
        ${s.estado_animo ? `<span class="text-xs text-slate-500">${animos[s.estado_animo] || ''} ${s.estado_animo}</span>` : ''}
        ${pendPendientes.length ? chip(`👥 ${pendPendientes.length} sin cumplir`, '#b45309') : ''}
        ${coachAbiertos.length ? chip(`🧢 ${coachAbiertos.length} tuyas abiertas`, '#047857') : ''}
      </summary>
      <div class="px-3 pb-3 space-y-2">

        <div class="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          <div class="bg-slate-50 rounded-lg p-2">
            <div class="text-slate-400">Fuerza</div>
            <div class="font-bold" style="color:${colorPct(pctF)}">${s.fuerza_planeados ? `${s.fuerza_ejecutados ?? 0}/${s.fuerza_planeados} · ${pctF}%` : '—'}</div>
          </div>
          <div class="bg-slate-50 rounded-lg p-2">
            <div class="text-slate-400">Complementaria</div>
            <div class="font-bold text-violet-600">${s.cardio_ejecutados ? `${s.cardio_ejecutados} día(s)` : '—'}</div>
            ${(() => {
              // Qué hizo exactamente, si esa semana quedó con el desglose.
              const r = actResumen(actParse(s.actividad_extra));
              return r ? `<div class="text-[10px] text-slate-400 leading-tight mt-0.5">${escapeHtml(r)}</div>` : '';
            })()}
          </div>
          <div class="bg-slate-50 rounded-lg p-2">
            <div class="text-slate-400">kcal promedio</div>
            <div class="font-bold text-blue-700">${s.kcal_promedio ?? '—'}${dKcal != null ? ` <span class="text-[10px]" style="color:${dKcal > 0 ? '#2563eb' : '#d97706'}">${dKcal > 0 ? '+' : ''}${dKcal} vs meta</span>` : ''}</div>
          </div>
          <div class="bg-slate-50 rounded-lg p-2">
            <div class="text-slate-400">Proteína prom.</div>
            <div class="font-bold text-blue-700">${s.proteina_promedio_g != null ? `${s.proteina_promedio_g} g` : '—'}${cliente.meta_proteina_g && s.proteina_promedio_g != null ? ` <span class="text-[10px] text-slate-400">/ ${cliente.meta_proteina_g}</span>` : ''}</div>
          </div>
        </div>

        ${s.avances ? `<div><div class="text-xs font-bold text-slate-500 uppercase mb-1">Avances</div><p class="text-sm text-slate-700 whitespace-pre-line">${textoExpandible(s.avances, 260)}</p></div>` : '<p class="text-xs text-slate-400 italic">Sin avances escritos</p>'}

        ${pendCliente.length ? `
          <div class="bg-amber-50 rounded-lg px-3 py-2">
            <div class="flex items-center justify-between gap-2 flex-wrap mb-1">
              <div class="text-xs font-bold text-amber-800">👥 Le pediste al cliente (${pendCliente.filter(p => p.done).length}/${pendCliente.length} cumplidos)</div>
              ${pendPendientes.length ? `<button type="button" class="btn btn-secondary btn-sm" onclick="traerPendientesPrevios('${s.semana}')" title="Copia a esta semana lo que quedó sin cumplir">↓ Traer ${pendPendientes.length} sin cumplir</button>` : ''}
            </div>
            <div class="space-y-0.5">${pendCliente.map(p => `<div class="text-xs ${p.done ? 'text-slate-400 line-through' : 'text-amber-900'}">${p.done ? '✓' : '○'} ${escapeHtml(p.texto)}</div>`).join('')}</div>
          </div>` : ''}

        ${coachPends.length ? `
          <div class="bg-emerald-50 rounded-lg px-3 py-2">
            <div class="text-xs font-bold text-emerald-800 mb-1">🧢 Tus tareas de esa semana (${coachPends.filter(p => p.estado === 'completado').length}/${coachPends.length} hechas)</div>
            <div class="space-y-0.5">${coachPends.map(p => `<div class="text-xs ${p.estado === 'completado' ? 'text-slate-400 line-through' : 'text-emerald-900'}">${p.estado === 'completado' ? '✓' : '○'} ${escapeHtml(p.descripcion)}</div>`).join('')}</div>
          </div>` : ''}

        ${s.lesion_actualizacion || s.lesion_estado_semana ? `<div class="text-xs text-red-700 bg-red-50 rounded-lg px-3 py-2">🩹 Lesión: <strong>${escapeHtml(s.lesion_estado_semana || '')}</strong> ${escapeHtml(s.lesion_actualizacion || '')}</div>` : ''}
        ${s.notas ? `<div class="text-xs text-slate-500 whitespace-pre-line">📝 ${textoExpandible(s.notas, 160)}</div>` : ''}
      </div>
    </details>`;
}

function semanasAnterioresHTML(cliente, segs, coachPorSeg = {}, opts = {}) {
  const lista = (segs || []).slice(0, opts.max || 6);
  if (!lista.length) return '<p class="text-xs text-slate-500">Es la primera semana registrada de este cliente: no hay historial que revisar todavía.</p>';
  return lista.map((s, i) => semanaAnteriorCardHTML(cliente, s, coachPorSeg[s.id] || [], i === 0)).join('');
}

// Copia a la semana en edición los pendientes que el cliente NO cumplió en la
// semana elegida, sin duplicar los que ya estén escritos.
window.traerPendientesPrevios = (semana) => {
  const s = (window._segPrevios || []).find(x => x.semana === semana);
  const ta = $('#sg-pend');
  if (!s || !ta) return;
  const faltantes = parseChecklist(s.pendientes_semana).filter(p => !p.done);
  if (!faltantes.length) { toast('No quedó nada sin cumplir esa semana'); return; }
  const actuales = parseChecklist(ta.value);
  const yaEstan = new Set(actuales.map(p => p.texto.toLowerCase()));
  const nuevos = faltantes.filter(p => !yaEstan.has(p.texto.toLowerCase()));
  if (!nuevos.length) { toast('Ya están todos en esta semana'); return; }
  ta.value = serializeChecklist([...actuales, ...nuevos.map(p => ({ done: false, texto: p.texto }))]);
  renderPendEditPreview();
  toast(`↓ ${nuevos.length} pendiente(s) traído(s) de ${fmt.labelSemana(semana)}`);
};

// =====================================================
// MODAL: SEGUIMIENTO con panel contexto
// =====================================================
async function abrirModalSeguimiento(clienteId, semana, segExistente = null) {
  const _tok = abrirModalCargando('Semana ' + (semana || ''), { wide: true });
  const [cliente, segsCliente, pendsCliente, medsCliente, metasCliente] = await Promise.all([
    db.clientes.get(clienteId),
    db.seguimientos.listCliente(clienteId),
    db.pendientes.listCliente(clienteId),
    db.mediciones.listCliente(clienteId),
    db.metas.listCliente(clienteId),
  ]);

  if (!modalVigente(_tok)) return;
  const semanaPrev = segsCliente.find(s => s.semana < semana);
  let s = segExistente || {};
  if (!segExistente) {
    const existing = await db.seguimientos.getByClienteSemana(clienteId, semana);
    if (existing) s = existing;
  }

  // Rango lunes-domingo de la semana + si es la semana en curso (no dejar ir al futuro)
  const [wkIni, wkFin] = semanaISOToRange(semana);
  const esSemanaActual = semana >= fmt.semanaISO();

  // Serie para la gráfica de tendencia de cumplimiento (últimas 8 semanas, cronológico)
  const chartSegs = segsCliente.slice().sort((a, b) => a.semana.localeCompare(b.semana)).slice(-8);
  const chartLabels = chartSegs.map(x => fmt.labelSemana(x.semana));
  const chartSerie = (key, color, label) => ({ label, color, points: chartSegs.map(x => x[key] != null ? x[key] : null) });
  const tendenciaChart = chartSegs.length >= 2
    ? lineChart([
        chartSerie('score_entreno', '#3b82f6', 'Entreno'),
        chartSerie('score_alim_metas', '#10b981', 'Alim · metas'),
        chartSerie('score_alim_registro', '#8b5cf6', 'Alim · registro'),
      ], chartLabels, { escalaFija: true, yMin: 0, yMax: 100, unidad: '%', decimales: 0, height: 190, area: false })
    : '<p class="text-xs text-slate-400 text-center py-4">Necesitas 2+ semanas registradas para ver la tendencia.</p>';

  // Semanas ya registradas (sin contar la que se está editando) + las tareas
  // del coach que pertenecen a cada una: es la visual que antes obligaba a
  // salir del modal para consultarla.
  const previas = segsCliente.filter(x => x.semana < semana).sort((a, b) => b.semana.localeCompare(a.semana));
  const coachPorSegModal = {};
  for (const p of pendsCliente) {
    if (p.para !== 'coach' || !p.seguimiento_id) continue;
    (coachPorSegModal[p.seguimiento_id] ||= []).push(p);
  }
  window._segPrevios = previas;

  // Última medición corporal, solo para mostrarla (el registro vive en el perfil)
  const medsAscModal = (medsCliente || []).slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  const ultMedModal = medsAscModal.length ? medsAscModal[medsAscModal.length - 1] : null;
  const prevMedModal = medsAscModal.length >= 2 ? medsAscModal[medsAscModal.length - 2] : null;
  const deltaPesoModal = ultMedModal?.peso != null && prevMedModal?.peso != null
    ? +(ultMedModal.peso - prevMedModal.peso).toFixed(2) : null;

  const html = `
    <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
      <div class="flex items-center gap-3">
        ${helpers.avatar(cliente.nombre, 10)}
        <div>
          <h3 class="font-bold text-slate-900">${s.id ? 'Editar' : 'Nueva'} semana · ${escapeHtml(cliente.nombre)}</h3>
          <div class="flex items-center gap-1.5 mt-1">
            <button type="button" class="seg-wk-nav" title="Semana anterior" onclick="cambiarSemanaSeg('${clienteId}','${semana}',-1)">◀</button>
            <span class="text-xs font-semibold text-slate-600">${fmt.labelSemana(semana)} · ${fmt.fechaCorta(wkIni)}–${fmt.fechaCorta(wkFin)}</span>
            <button type="button" class="seg-wk-nav ${esSemanaActual ? 'seg-wk-nav-off' : ''}" title="${esSemanaActual ? 'No puedes registrar una semana futura' : 'Semana siguiente'}" ${esSemanaActual ? 'disabled' : ''} onclick="cambiarSemanaSeg('${clienteId}','${semana}',1)">▶</button>
            ${s.id ? '<span class="text-xs text-emerald-600 font-semibold ml-1">✎ ya registrada</span>' : ''}
          </div>
        </div>
      </div>
      <button class="btn btn-ghost" onclick="closeModal()">✕</button>
    </div>

    <div class="p-5 space-y-5">

      <!-- SCORES vivos · lo primero: la foto de adherencia de la semana -->
      <div>
        <div class="seg-section-title">📊 Scores de la semana</div>
        <div id="sg-scores" class="grid grid-cols-2 md:grid-cols-4 gap-2"></div>
      </div>

      <!-- CONTEXTO · la película 360, se lee de izquierda a derecha -->
      <div>
        <div class="seg-section-title">📖 Contexto · la película del cliente <span style="text-transform:none;letter-spacing:normal;font-weight:400;color:#94a3b8">(lee de izquierda a derecha)</span></div>
        <div class="ctx-strip">${ctxSeguimientoHTML(cliente, segsCliente.filter(x => x.id !== s.id), pendsCliente)}</div>
      </div>

      <!-- SEMANAS ANTERIORES · toda la visual sin salir de la edición -->
      <div>
        <div class="seg-section-title">🗓 Semanas anteriores <span style="text-transform:none;letter-spacing:normal;font-weight:400;color:#94a3b8">(consistencia, lo que le pediste, tus tareas y comentarios — abre la que necesites)</span></div>
        <div class="bg-slate-50 rounded-xl p-3">${semanasAnterioresHTML(cliente, previas, coachPorSegModal, { max: 6 })}</div>
      </div>

      <!-- HISTORIAL DE METAS Y DE CUERPO · trazabilidad a la mano -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <details class="bg-slate-50 rounded-xl p-3">
          <summary class="cursor-pointer text-xs font-bold text-slate-600 uppercase tracking-wider">🥗 Historial de meta nutricional y macros</summary>
          <div class="mt-3">${historialMetasHTML(cliente, metasCliente, { compacto: true, max: 8 })}</div>
        </details>
        <details class="bg-slate-50 rounded-xl p-3">
          <summary class="cursor-pointer text-xs font-bold text-slate-600 uppercase tracking-wider">📏 Historial de peso y composición corporal</summary>
          <div class="mt-3">${historialCorporalHTML(cliente, medsCliente, { compacto: true })}</div>
        </details>
      </div>

      <!-- REGISTRO · 3 pilares -->
      <div>
        <div class="seg-section-title">✍️ Registro de la semana</div>
        <div class="seg-pillars">

          <!-- PILAR ENTRENAMIENTO -->
          <div class="seg-pillar seg-pillar-ent">
            <div class="seg-pillar-title">🏋️ Entrenamiento</div>
            <div class="text-xs text-slate-500">${metaDiasEntreno(cliente)
              ? `Meta fuerza: <strong>${metaDiasEntreno(cliente)} días</strong>/sem${(cliente.dias_entreno || []).length ? ` (${cliente.dias_entreno.join(' · ')})` : ''}`
              : 'Sin meta de fuerza · defínela en la ficha'}</div>
            <div>
              <label class="text-xs">Fuerza — meta vs hechas</label>
              <div class="flex items-center gap-2">
                <input id="sg-fp" type="number" min="0" class="w-16" value="${s.fuerza_planeados ?? metaDiasEntreno(cliente) ?? ''}" placeholder="3" onchange="recalcScores()">
                <span class="text-slate-400">→</span>
                <input id="sg-fe" type="number" min="0" class="w-16" value="${s.fuerza_ejecutados ?? ''}" placeholder="0" onchange="recalcScores()">
                <span id="sg-f-pct" class="ml-auto text-sm font-bold text-emerald-600"></span>
              </div>
              <!-- Lo que el cliente marcó de verdad en su app. Lo rellena
                   jalarEntrenos() después de abrir el modal. -->
              <div id="sg-entrenos-real" class="text-xs text-slate-400 mt-1"></div>
            </div>
            <div>
              <div class="flex items-baseline justify-between gap-2">
                <label class="text-xs">Complementaria</label>
                <span id="sg-c-pct" class="text-sm font-bold text-violet-600 whitespace-nowrap"></span>
              </div>
              ${cliente.actividades_complementarias ? `<div class="text-xs text-slate-400 -mt-1 mb-1">${escapeHtml(cliente.actividades_complementarias)}</div>` : ''}
              <!-- Un contador por actividad. Cada una suma según lo que
                   cuesta de verdad (METs), no todas +2 como antes. -->
              <div class="sg-act">
                ${(() => {
                  const det = actParse(s.actividad_extra) || {};
                  return ACTIVIDADES_EXTRA.map(a => `
                    <label class="sg-act-fila" title="${escapeHtml(a.met)} · suma ${a.pts} pt${a.pts > 1 ? 's' : ''} por día">
                      <span class="sg-act-nom">${a.label}</span>
                      <span class="sg-act-pts">+${a.pts}</span>
                      <input type="number" min="0" max="7" id="sg-act-${a.id}" data-act="${a.id}"
                             value="${Number(det[a.id]) > 0 ? Number(det[a.id]) : ''}"
                             placeholder="0" onchange="recalcScores()">
                    </label>`).join('');
                })()}
              </div>
              <p class="text-xs text-slate-400 mt-1">Días de cada una. Suman según su exigencia (caminata +1, ciclismo/natación/deporte +2, running +3), con tope de +10 al score.</p>
            </div>
            ${cliente.lesion_actual ? `
            <div class="bg-white rounded-lg p-2 ring-1 ring-red-200">
              <div class="text-xs font-bold text-red-800 mb-1">🩹 Lesión: ${escapeHtml(cliente.lesion_actual)}</div>
              <div class="grid grid-cols-2 gap-2">
                <select id="sg-lesion-est" class="text-xs"><option value="">Estado…</option>${['mejor','igual','peor','resuelta'].map(o => `<option value="${o}" ${s.lesion_estado_semana === o ? 'selected' : ''}>${o}</option>`).join('')}</select>
                <input id="sg-lesion-txt" class="text-xs" value="${escapeHtml(s.lesion_actualizacion || '')}" placeholder="Evolución…">
              </div>
            </div>` : ''}
            <!-- Composición: SOLO lectura aquí. Se registra desde el perfil
                 del cliente, que es donde vive la calculadora de metas y
                 donde se decide si el peso nuevo cambia la meta. -->
            <div class="bg-white rounded-lg p-2 ring-1 ring-slate-200">
              <div class="text-xs font-semibold text-slate-600 mb-1">🧬 Composición corporal</div>
              ${ultMedModal ? `
                <div class="text-xs text-slate-700">
                  <strong>${ultMedModal.peso ?? '—'} kg</strong>${ultMedModal.grasa_pct ? ` · ${ultMedModal.grasa_pct}% grasa` : ''}${ultMedModal.cintura ? ` · ${ultMedModal.cintura} cm cintura` : ''}
                  <span class="text-slate-400">(${fmt.fechaCorta(ultMedModal.fecha)}${fmt.diasDesde(ultMedModal.fecha) != null ? ` · hace ${fmt.diasDesde(ultMedModal.fecha)}d` : ''})</span>
                </div>
                ${deltaPesoModal != null ? `<div class="text-xs mt-0.5" style="color:${deltaPesoModal > 0 ? '#2563eb' : deltaPesoModal < 0 ? '#d97706' : '#94a3b8'}">${deltaPesoModal > 0 ? '+' : ''}${deltaPesoModal} kg vs la medición anterior</div>` : ''}`
                : '<div class="text-xs text-slate-400">Sin mediciones registradas.</div>'}
              <p class="text-xs text-slate-400 mt-1">Se registra desde el perfil del cliente (✎ Editar → 📏 Agregar): allí se ve al instante si el peso nuevo cambia la meta y decides si la actualizas.</p>
            </div>
          </div>

          <!-- PILAR ALIMENTACIÓN -->
          <div class="seg-pillar seg-pillar-alim">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="seg-pillar-title">🥗 Alimentación</div>
              ${mtConfigured() ? `<button type="button" class="btn btn-secondary btn-sm" onclick="jalarMealtrackerAuto('${cliente.id}', '${semana}')">🔄 ${cliente.mealtracker_id ? 'Actualizar' : 'Buscar'} MT</button>` : ''}
            </div>
            <div class="text-xs ${cliente.meta_calorias ? 'text-slate-500' : 'text-amber-600'}">${cliente.meta_calorias ? `Meta: ${cliente.meta_calorias} kcal · ${cliente.meta_proteina_g}g prote` : 'Sin meta definida'}</div>
            <div>
              <label class="text-xs">kcal promedio</label>
              <input id="sg-kcal" type="number" min="0" value="${s.kcal_promedio ?? ''}" placeholder="${cliente.meta_calorias || '—'}" onchange="recalcScores()">
            </div>
            <div>
              <label class="text-xs">Proteína promedio (g)</label>
              <input id="sg-prote" type="number" min="0" value="${s.proteina_promedio_g ?? ''}" placeholder="${cliente.meta_proteina_g || '—'}" onchange="recalcScores()">
            </div>
            <div>
              <label class="text-xs">Días con registro (0-7)</label>
              <input id="sg-dr" type="number" min="0" max="7" value="${s.dias_registro_alim ?? ''}" placeholder="0" onchange="recalcScores()">
            </div>
            <div id="sg-mt-info" class="text-xs text-slate-500 hidden"></div>
          </div>

          <!-- PILAR GENERAL -->
          <div class="seg-pillar seg-pillar-gen">
            <div class="seg-pillar-title">📋 General</div>
            <div>
              <div class="flex items-center justify-between mb-1">
                <label class="text-xs mb-0">Avances</label>
                <div class="flex gap-1">
                  ${semanaPrev ? '<button type="button" class="btn btn-sm" style="background:#e2e8f0;color:#334155;padding:.15rem .5rem" onclick="copiarSemanaAnterior()" title="Copiar de la semana pasada">↻</button>' : ''}
                  <button type="button" class="btn btn-sm" style="background:#d1fae5;color:#065f46;padding:.15rem .5rem" onclick="aplicarPlantilla('alta')" title="Plantilla adherencia alta">A</button>
                  <button type="button" class="btn btn-sm" style="background:#fef3c7;color:#92400e;padding:.15rem .5rem" onclick="aplicarPlantilla('media')" title="Plantilla media">M</button>
                  <button type="button" class="btn btn-sm" style="background:#fee2e2;color:#991b1b;padding:.15rem .5rem" onclick="aplicarPlantilla('baja')" title="Plantilla baja">B</button>
                </div>
              </div>
              <textarea id="sg-avances" rows="4" placeholder="Qué pasó esta semana…">${escapeHtml(s.avances || '')}</textarea>
            </div>
            <div class="bg-amber-50 border border-amber-200 rounded-lg p-2">
              <div class="text-xs font-bold text-amber-800 mb-1">👥 Le pides al cliente</div>
              <div id="sg-pend-check" class="space-y-1 mb-1"></div>
              <div class="flex gap-1">
                <input id="sg-pend-nuevo" class="text-xs" placeholder="Ej: enviar video…" onkeydown="if(event.key==='Enter'){event.preventDefault();agregarPendClienteSeg();}">
                <button type="button" class="btn btn-secondary btn-sm flex-shrink-0" onclick="agregarPendClienteSeg()">+</button>
              </div>
              <textarea id="sg-pend" class="hidden">${escapeHtml(s.pendientes_semana || '')}</textarea>
            </div>
            <div class="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
              <div class="text-xs font-bold text-emerald-800 mb-1">🧢 Tus tareas (coach)</div>
              <div id="sg-coach-list" class="space-y-1 mb-1"></div>
              <div class="flex gap-1">
                <input id="sg-coach-nuevo" class="text-xs" placeholder="Ej: preparar rutina…" onkeydown="if(event.key==='Enter'){event.preventDefault();agregarPendCoachSeg();}">
                <button type="button" class="btn btn-secondary btn-sm flex-shrink-0" onclick="agregarPendCoachSeg()">+</button>
              </div>
            </div>
            <div class="bg-sky-50 border border-sky-200 rounded-lg p-2">
              <div class="text-xs font-bold text-sky-800 mb-1 flex items-center gap-1 flex-wrap" title="Cómo usa su app: instalada, notificaciones, vista y errores.">📲 Su app <span id="sg-mt-device" class="font-normal"></span></div>
              <!-- Las notas sueltas «Recordatorios en su app» se quitaron: el cliente ya no
                   las ve. Lo del coach le llega por la Bandeja (respuestas), los cambios de
                   rutina y los pedidos. Las notas viejas siguen guardadas, sin tocar. -->
              <div id="sg-mt-rem-list" class="space-y-1 mb-1"></div>
            </div>
            <div>
              <label class="text-xs">Notas</label>
              <textarea id="sg-notas" rows="2" placeholder="Otras observaciones…">${escapeHtml(s.notas || '')}</textarea>
            </div>
            <div>
              <label class="text-xs">Fecha del registro</label>
              <input id="sg-fecha" type="date" value="${s.fecha || fmt.hoy()}">
            </div>
          </div>
        </div>
      </div>

      <!-- TENDENCIA de cumplimiento · al final, como cierre de contexto -->
      <div>
        <div class="seg-section-title flex items-center justify-between">
          <span>📈 Tendencia de cumplimiento</span>
          <span class="flex" style="text-transform:none;letter-spacing:normal">${legendDot('#3b82f6', 'Entreno')}${legendDot('#10b981', 'Alim · metas')}${legendDot('#8b5cf6', 'Alim · registro')}</span>
        </div>
        <div class="bg-slate-50 rounded-xl p-3">${tendenciaChart}</div>
      </div>
    </div>

    <div id="sg-error" class="hidden mx-6 mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"></div>

    <div class="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-between gap-2 sticky bottom-0 flex-wrap">
      <div>${s.id ? `<button class="btn btn-danger" onclick="eliminarSeguimiento('${s.id}', '${clienteId}')">Eliminar</button>` : ''}</div>
      <div class="flex gap-2 flex-wrap">
        <button class="btn btn-secondary" onclick="enviarPushManual('${clienteId}')" title="Escribe un mensaje y le llega al teléfono como notificación push (si tiene los recordatorios activados en su app)">📲 Push al teléfono</button>
        <button class="btn btn-secondary" onclick="copiarMensajeWhatsApp('${clienteId}')" title="Genera y copia un borrador de mensaje para pegar en WhatsApp">💬 Copiar mensaje</button>
        <button class="btn btn-secondary" data-dialogos-btn onclick="abrirDialogos('${clienteId}')" title="La galería de diálogos: saludos, técnica, videos, peso, alimentación, análisis…">🗂 Diálogos</button>
        <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
        <button class="btn btn-primary" id="sg-guardar" onclick="guardarSeguimiento('${clienteId}', '${semana}', ${s.id ? `'${s.id}'` : 'null'})">Guardar semana</button>
      </div>
    </div>
  `;

  openModal(html, { wide: true });
  window._segPrev = semanaPrev;
  window._segCliente = cliente;
  window._segId = s.id || null;
  window._segCoach = actParse(s.actividad_extra)?._coach || null;
  setTimeout(() => { recalcScores(); renderPendEditPreview(); renderPendCoachSeg(); }, 0);
  // Recordatorios visibles en la app del cliente (async, no bloquea el modal)
  cargarRemindersMT(cliente);
  // Entrenos que el cliente marcó en su app esa semana (async, no bloquea)
  jalarEntrenos(cliente, semana, !s.id);

  // Auto-resolver y jalar del Mealtracker si aún no hay data
  if (mtConfigured() && !s.kcal_promedio && !s.proteina_promedio_g) {
    setTimeout(async () => {
      const mtId = await resolverMealtrackerId(cliente);
      if (mtId) {
        // Actualizar el objeto cliente en memoria por si volvemos a abrir
        cliente.mealtracker_id = mtId;
        window._segCliente = cliente;
        window.jalarMealtracker(cliente, semana);
      }
    }, 200);
  }
}

// Recalcula scores vivos mientras se llena
// Lee los contadores por actividad del formulario. Devuelve null si no hay
// ninguno: así una semana sin tocar no guarda un objeto de ceros que luego
// haría creer que el desglose existe y vale 0 puntos.
function leerActividadExtra() {
  const out = {};
  let algo = false;
  // Lo del coach programado/marcado que trajo la semana automática se
  // conserva al editarla a mano (es lo que resta poquito).
  const coach = window._segCoach;
  if (coach && coach.programadas) { out._coach = coach; algo = true; }
  ACTIVIDADES_EXTRA.forEach(a => {
    const el = $(`#sg-act-${a.id}`);
    const n = Math.max(0, Math.min(7, Number(el?.value) || 0));
    if (n > 0) { out[a.id] = n; algo = true; }
  });
  return algo ? out : null;
}

window.recalcScores = () => {
  const seg = {
    fuerza_planeados: Number($('#sg-fp')?.value) || null,
    fuerza_ejecutados: Number($('#sg-fe')?.value) || 0,
    cardio_planeados: Number($('#sg-cp')?.value) || null,
    // cardio_ejecutados sigue siendo el TOTAL de días: media docena de
    // pantallas del CRM lo leen (tarjetas, listados, el resumen que se copia
    // al cliente) y no tienen por qué saber del desglose.
    cardio_ejecutados: actDiasTotales(leerActividadExtra()),
    actividad_extra: leerActividadExtra(),
    kcal_promedio: $('#sg-kcal')?.value ? Number($('#sg-kcal').value) : null,
    proteina_promedio_g: $('#sg-prote')?.value ? Number($('#sg-prote').value) : null,
    dias_registro_alim: $('#sg-dr')?.value ? Number($('#sg-dr').value) : null,
  };
  const scores = calcScores(seg, window._segCliente);
  const el = $('#sg-scores');
  if (!el) return;

  // % de fuerza y bono de complementaria en vivo
  const fPct = seg.fuerza_planeados ? Math.min(100, Math.round((seg.fuerza_ejecutados / seg.fuerza_planeados) * 100)) : null;
  const bono = actBono(seg);
  const fLabel = $('#sg-f-pct'); if (fLabel) fLabel.textContent = fPct !== null ? `${fPct}%` : '';
  const cLabel = $('#sg-c-pct');
  if (cLabel) {
    const tope = bono >= ACT_TOPE ? ' (tope)' : '';
    const penal = actPenal(seg);
    cLabel.textContent = [bono ? `+${bono} pts${tope}` : '', penal ? `−${penal} sin marcar` : ''].filter(Boolean).join(' · ');
  }

  const card = (titulo, valor, color) => `
    <div class="rounded-xl p-3 text-center" style="background:${color}15;border:1px solid ${color}40">
      <div class="text-xs text-slate-500">${titulo}</div>
      <div class="text-lg font-bold" style="color:${color}">${valor !== null ? Math.round(valor) + '%' : '—'}</div>
    </div>`;
  el.innerHTML = `
    ${card('Entreno', scores.score_entreno, '#10b981')}
    ${card('Alim · metas', scores.score_alim_metas, '#3b82f6')}
    ${card('Alim · registro', scores.score_alim_registro, '#8b5cf6')}
    ${card('Global', scores.score_global, '#0f172a')}
  `;
};

window.copiarSemanaAnterior = () => {
  const prev = window._segPrev;
  if (!prev) return;
  if ($('#sg-avances').value && !confirm('¿Reemplazar el contenido actual?')) return;
  $('#sg-avances').value = prev.avances || '';
  $('#sg-pend').value = prev.pendientes_semana || '';
  if ($('#sg-fp')) $('#sg-fp').value = prev.fuerza_planeados ?? '';
  if ($('#sg-cp')) $('#sg-cp').value = prev.cardio_planeados ?? '';
  recalcScores();
  renderPendEditPreview();
  toast('Copiado, ajusta ejecutados');
};

window.aplicarPlantilla = (nivel) => {
  const txt = PLANTILLAS[nivel];
  if (!txt) return;
  const cur = $('#sg-avances').value;
  if (cur && !confirm('¿Reemplazar el contenido actual?')) return;
  $('#sg-avances').value = txt;
};

// La marca de las semanas que se registran solas (la misma de
// NOTA_AUTO en api/_semana.js del Meal Tracker).
const NOTA_AUTO_SEMANA = 'Semana registrada sola con lo que marcó en su app. Corrígela si sabes algo que la app no.';

window.guardarSeguimiento = async (cliente_id, semana, id) => {
  const seg = {
    fuerza_planeados: $('#sg-fp')?.value ? Number($('#sg-fp').value) : null,
    fuerza_ejecutados: $('#sg-fe')?.value ? Number($('#sg-fe').value) : null,
    cardio_planeados: $('#sg-cp')?.value ? Number($('#sg-cp').value) : null,
    cardio_ejecutados: actDiasTotales(leerActividadExtra()),
    actividad_extra: leerActividadExtra(),
    kcal_promedio: $('#sg-kcal')?.value ? Number($('#sg-kcal').value) : null,
    proteina_promedio_g: $('#sg-prote')?.value ? Number($('#sg-prote').value) : null,
    dias_registro_alim: $('#sg-dr')?.value ? Number($('#sg-dr').value) : null,
  };
  const scores = calcScores(seg, window._segCliente);
  const row = {
    cliente_id, semana,
    fecha: $('#sg-fecha').value || fmt.hoy(),
    ...seg,
    // Ya no hay calendario en el seguimiento: los días asistidos son las
    // sesiones de fuerza hechas contra la meta (el % del timeline sigue vivo).
    dias_planeados: seg.fuerza_planeados,
    dias_asistidos: seg.fuerza_planeados != null ? (seg.fuerza_ejecutados ?? 0) : null,
    score_entreno: scores.score_entreno,
    score_alim_metas: scores.score_alim_metas,
    score_alim_registro: scores.score_alim_registro,
    score_global: scores.score_global,
    avances: $('#sg-avances').value || null,
    pendientes_semana: $('#sg-pend').value || null,
    estado_animo: $('#sg-animo')?.value || null,
    // Si era una semana registrada sola (api/_semana.js del Meal Tracker),
    // al guardarla se le quita la marca: desde aquí es del coach y el
    // sistema ya no la vuelve a tocar.
    notas: String($('#sg-notas').value || '').replace(NOTA_AUTO_SEMANA, '').trim() || null,
    lesion_estado_semana: $('#sg-lesion-est')?.value || null,
    lesion_actualizacion: $('#sg-lesion-txt')?.value || null,
    estado: 'hecho',
  };
  // Guardar es lo único que importa aquí: si falla, el modal NO se cierra y
  // lo que escribiste sigue en pantalla para reintentar. Cerrar el modal
  // sobre un guardado fallido es perder el trabajo de la semana.
  const boton = $('#sg-guardar');
  const etiqueta = boton ? boton.textContent : '';
  if (boton) { boton.disabled = true; boton.textContent = 'Guardando…'; }
  const aviso = $('#sg-error');
  if (aviso) aviso.classList.add('hidden');
  try {
    const guardada = await db.seguimientos.upsert(row);
    if (!guardada) throw new Error('La base no devolvió la semana guardada.');
  } catch (e) {
    const msg = e.message || String(e);
    if (boton) { boton.disabled = false; boton.textContent = etiqueta || 'Guardar semana'; }
    if (aviso) {
      aviso.classList.remove('hidden');
      aviso.innerHTML = `<b>No pude guardar la semana.</b><br>${escapeHtml(msg)}<br>
        <span class="text-slate-500">Lo que escribiste sigue aquí: corrige y vuelve a darle a Guardar.</span>`;
      aviso.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    toastError('No pude guardar la semana: ' + msg);
    return;
  }
  // Las mediciones corporales ya NO se cargan desde aquí: se registran en el
  // perfil del cliente, donde el peso nuevo se ve contra la calculadora de
  // metas y el coach decide si actualiza la meta y la envía al Mealtracker.
  toast('Semana guardada');
  closeModal();
  refrescarVista('seguimientos', 'pendientes');
};

window.editarSeguimiento = async (id) => {
  const s = await db.seguimientos.get(id);
  await abrirModalSeguimiento(s.cliente_id, s.semana, s);
};

// Wrapper que auto-resuelve el mealtracker_id si no existe
window.jalarMealtrackerAuto = async (clienteId, semana) => {
  const info = $('#sg-mt-info');
  if (info) { info.classList.remove('hidden'); info.textContent = '⏳ Buscando cliente en el Mealtracker…'; }
  const cliente = await db.clientes.get(clienteId);
  const mtId = await resolverMealtrackerId(cliente);
  if (!mtId) {
    if (info) info.innerHTML = '<span class="text-amber-600">⚠️ No encontré un cliente con este nombre en el Mealtracker. Ve a Ajustes → "Sincronizar clientes" para vincular manualmente.</span>';
    return;
  }
  if (window._segCliente) window._segCliente.mealtracker_id = mtId;
  await window.jalarMealtracker(window._segCliente || cliente, semana);
};

// Tarjeta visual del resumen semanal del Mealtracker: días registrados,
// kcal y proteína promedio vs meta, con barras y color por adherencia.
function mtInfoCard(r, cliente) {
  const g = r.goals || {};
  const metaK = cliente?.meta_calorias || Number(g.kcal ?? g.calories) || null;
  const metaP = cliente?.meta_proteina_g || Number(g.p ?? g.protein) || null;
  const regPct = Math.round((r.dias / 7) * 100);
  const regColor = r.dias >= 6 ? '#10b981' : r.dias >= 4 ? '#f59e0b' : '#ef4444';
  const kcalPct = metaK ? Math.max(0, Math.round(100 - Math.abs((r.kcal_avg - metaK) / metaK * 100))) : null;
  const protePct = metaP ? Math.min(100, Math.round((r.prote_avg / metaP) * 100)) : null;
  const cK = kcalPct == null ? '#94a3b8' : kcalPct >= 85 ? '#10b981' : kcalPct >= 65 ? '#f59e0b' : '#ef4444';
  const cP = protePct == null ? '#94a3b8' : protePct >= 90 ? '#10b981' : protePct >= 70 ? '#f59e0b' : '#ef4444';
  const bar = (label, valTxt, pct, color) => `
    <div>
      <div class="flex justify-between text-xs mb-0.5"><span class="text-slate-500">${label}</span><span class="font-bold" style="color:${color}">${valTxt}</span></div>
      <div class="h-1.5 bg-slate-200 rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${pct == null ? 0 : pct}%;background:${color}"></div></div>
    </div>`;
  return `
    <div class="bg-white rounded-lg p-2.5 ring-1 ring-slate-200 space-y-2 mt-1">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold text-slate-700">📊 Mealtracker · ${r.dias}/7 días</span>
        <span class="text-xs" style="color:${regColor};font-weight:700">${regPct}% registro</span>
      </div>
      <div class="h-1.5 bg-slate-200 rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${regPct}%;background:${regColor}"></div></div>
      ${bar('kcal promedio', `${r.kcal_avg}${metaK ? ` / ${metaK}` : ''}`, kcalPct, cK)}
      ${bar('Proteína promedio', `${r.prote_avg}g${metaP ? ` / ${metaP}g` : ''}`, protePct, cP)}
      ${(r.carbos_avg != null || r.grasas_avg != null) ? `<div class="text-xs text-slate-400">Carbos ${r.carbos_avg ?? '—'}g · Grasas ${r.grasas_avg ?? '—'}g promedio</div>` : ''}
      <div class="text-xs text-slate-400">${r.rango[0].slice(5)} → ${r.rango[1].slice(5)} · valores aplicados a los campos de arriba</div>
    </div>`;
}

// Recibe el CLIENTE (no un id): fusiona sus cuentas duplicadas del Mealtracker.
window.jalarMealtracker = async (cliente, semana) => {
  const info = $('#sg-mt-info');
  if (info) { info.classList.remove('hidden'); info.textContent = '⏳ Consultando mealtracker…'; }
  const r = await getMealtrackerWeek(cliente, semana);
  if (!r) {
    if (info) {
      info.innerHTML = '<span class="text-red-600">✗ Sin conexión al Mealtracker, averiguando la causa…</span>';
      const causa = await mtDiagnostico(cliente?.mealtracker_id);
      info.innerHTML = `<span class="text-red-600">✗ ${escapeHtml(causa)}</span>`;
    }
    return;
  }
  if (r.dias === 0) {
    if (info) info.innerHTML = `<span class="text-amber-600">⚠️ Sin registros para esa semana (${r.rango[0]} → ${r.rango[1]}).</span>`;
    return;
  }
  $('#sg-kcal').value = r.kcal_avg;
  $('#sg-prote').value = r.prote_avg;
  $('#sg-dr').value = r.dias;
  recalcScores();
  if (info) info.innerHTML = mtInfoCard(r, cliente);
};

window.abrirNutricionCliente = async (clienteId) => {
  const c = await db.clientes.get(clienteId);
  if (!c) { toast('Cliente no encontrado'); return; }
  const mtId = c.mealtracker_id || await resolverMealtrackerId(c);
  if (!mtId) { toast('Sin conexión a Mealtracker'); return; }

  const d = await getMealtrackerDataMerged(c);   // fusiona cuentas duplicadas
  if (!d) { toast('Sin datos en Mealtracker'); return; }

  const goals = d.goals || {};
  const history = d.history || {};

  const hoy = new Date();
  const ultimas4Sem = [];
  for (let i = 0; i < 4; i++) {
    const ref = new Date(hoy); ref.setDate(hoy.getDate() - i * 7);
    const sem = fmt.semanaISO(ref);
    const r = await getMealtrackerWeek(c, sem);
    if (r) ultimas4Sem.push({ semana: sem, ...r });
  }

  const ultimos14 = [];
  const sortedDates = Object.keys(history).sort().reverse().slice(0, 14);
  for (const fecha of sortedDates) {
    const tot = history[fecha];
    if (tot && Number(tot.kcal) > 0) {
      ultimos14.push({ fecha, kcal: Number(tot.kcal), p: Number(tot.p || 0), c: Number(tot.c || 0), g: Number(tot.g || 0) });
    }
  }
  ultimos14.reverse();

  // Las metas del Mealtracker usan claves kcal/p/c/g (formato viejo: calories/protein/…)
  const metaKcal = c.meta_calorias || Number(goals.kcal ?? goals.calories) || null;
  const metaProte = c.meta_proteina_g || Number(goals.p ?? goals.protein) || null;

  const macroBar = (label, valor, meta, color, unit) => {
    const pct = meta ? Math.min(100, Math.round((valor / meta) * 100)) : null;
    const barColor = pct === null ? 'bg-slate-300' : pct >= 90 && pct <= 110 ? 'bg-emerald-500' : pct >= 75 ? 'bg-amber-500' : 'bg-red-500';
    return `<div class="mb-2">
      <div class="flex justify-between text-xs mb-0.5">
        <span class="text-slate-600 font-semibold">${label}</span>
        <span class="font-bold" style="color:${color}">${valor}${unit} ${meta ? `/ ${meta}${unit}` : ''} ${pct !== null ? `(${pct}%)` : ''}</span>
      </div>
      <div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full rounded-full ${barColor}" style="width:${pct || 50}%"></div></div>
    </div>`;
  };

  const todayData = d.today_totals && Number(d.today_totals?.kcal) > 0 ? d.today_totals : null;

  openModal(modalShell(`Alimentación · ${escapeHtml(c.nombre)}`, `
    <div class="space-y-4">
      ${todayData ? `
      <div class="bg-blue-50 rounded-xl p-4">
        <div class="text-xs font-bold text-blue-800 uppercase mb-2">Hoy (${d.today || 'hoy'})</div>
        ${macroBar('Calorías', Math.round(Number(todayData.kcal)), metaKcal, '#3b82f6', ' kcal')}
        ${macroBar('Proteína', Math.round(Number(todayData.p || 0)), metaProte, '#10b981', 'g')}
        ${macroBar('Carbos', Math.round(Number(todayData.c || 0)), c.meta_carbos_g, '#f59e0b', 'g')}
        ${macroBar('Grasas', Math.round(Number(todayData.g || 0)), c.meta_grasas_g, '#ef4444', 'g')}
      </div>` : '<div class="bg-slate-50 rounded-xl p-3 text-sm text-slate-500">Sin registro hoy.</div>'}

      ${ultimas4Sem.length > 0 ? `
      <div>
        <h4 class="text-xs font-bold text-slate-500 uppercase mb-2">Resumen semanal (últimas 4 semanas)</h4>
        <div class="space-y-2">
          ${ultimas4Sem.map(w => {
            const kcalPct = metaKcal && w.kcal_avg ? Math.round(Math.max(0, 100 - Math.abs((w.kcal_avg - metaKcal) / metaKcal * 100))) : null;
            const protePct = metaProte && w.prote_avg ? Math.min(100, Math.round((w.prote_avg / metaProte) * 100)) : null;
            const regPct = Math.round((w.dias / 7) * 100);
            return `<div class="bg-slate-50 rounded-xl p-3">
              <div class="flex justify-between items-center mb-2">
                <span class="text-xs font-bold text-slate-700">${fmt.labelSemana(w.semana)}</span>
                <span class="text-xs text-slate-500">${w.dias}/7 días registrados (${regPct}%)</span>
              </div>
              <div class="grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <div class="text-slate-400">Kcal prom</div>
                  <div class="font-bold ${kcalPct !== null && kcalPct >= 85 ? 'text-emerald-600' : kcalPct !== null && kcalPct >= 65 ? 'text-amber-600' : 'text-red-600'}">${w.kcal_avg || '—'}</div>
                  ${kcalPct !== null ? `<div class="h-1 bg-slate-200 rounded-full mt-1"><div class="h-full rounded-full ${kcalPct >= 85 ? 'bg-emerald-500' : kcalPct >= 65 ? 'bg-amber-500' : 'bg-red-500'}" style="width:${kcalPct}%"></div></div>` : ''}
                </div>
                <div>
                  <div class="text-slate-400">Prote prom</div>
                  <div class="font-bold ${protePct !== null && protePct >= 90 ? 'text-emerald-600' : protePct !== null && protePct >= 70 ? 'text-amber-600' : 'text-red-600'}">${w.prote_avg || '—'}g</div>
                  ${protePct !== null ? `<div class="h-1 bg-slate-200 rounded-full mt-1"><div class="h-full rounded-full ${protePct >= 90 ? 'bg-emerald-500' : protePct >= 70 ? 'bg-amber-500' : 'bg-red-500'}" style="width:${protePct}%"></div></div>` : ''}
                </div>
                <div>
                  <div class="text-slate-400">Registro</div>
                  <div class="font-bold ${regPct >= 85 ? 'text-emerald-600' : regPct >= 57 ? 'text-amber-600' : 'text-red-600'}">${w.dias}/7</div>
                  <div class="h-1 bg-slate-200 rounded-full mt-1"><div class="h-full rounded-full ${regPct >= 85 ? 'bg-emerald-500' : regPct >= 57 ? 'bg-amber-500' : 'bg-red-500'}" style="width:${regPct}%"></div></div>
                </div>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>` : ''}

      ${ultimos14.length >= 2 ? `
      <div>
        <h4 class="text-xs font-bold text-slate-500 uppercase mb-2">Tendencia diaria (últimos ${ultimos14.length} días)</h4>
        <div class="bg-slate-50 rounded-xl p-3">
          ${lineChart([
            { label: 'Kcal', color: '#3b82f6', points: ultimos14.map(d => d.kcal) },
            ...(metaKcal ? [{ label: 'Meta', color: '#94a3b8', points: ultimos14.map(() => metaKcal) }] : []),
          ], ultimos14.map(d => d.fecha.slice(5)), { height: 230, unidad: 'kcal', spanMin: 400, area: false })}
        </div>
      </div>` : ''}

      ${c.meta_calorias ? `
      <div class="bg-blue-50 rounded-xl p-3 text-sm">
        <div class="text-xs font-bold text-blue-800 mb-1">🥗 Meta nutricional configurada</div>
        <div class="text-blue-900 font-semibold">${c.meta_calorias} kcal · ${c.meta_proteina_g}g prote · ${c.meta_grasas_g}g grasas · ${c.meta_carbos_g}g carbos</div>
        <button class="btn btn-primary btn-sm mt-2" onclick="enviarMetaMealtracker('${c.id}')" title="Cambia la meta en la app Mealtracker del cliente (pide confirmación)">🎯 Enviar meta al Mealtracker</button>
      </div>` : ''}

      ${goals && Object.keys(goals).length > 0 ? `
      <div class="bg-violet-50 rounded-xl p-3 text-sm">
        <div class="text-xs font-bold text-violet-800 mb-1">🎯 Metas en Mealtracker</div>
        <div class="text-violet-900 font-semibold">${goals.kcal ?? goals.calories ?? '—'} kcal · ${goals.p ?? goals.protein ?? '—'}g prote · ${goals.c ?? goals.carbs ?? '—'}g carbos · ${goals.g ?? goals.fat ?? '—'}g grasas</div>
      </div>` : ''}
    </div>
  `));
};

// ===== Enviar la meta nutricional del CRM al Mealtracker =====
// Un solo botón + confirmación: muestra la meta actual de allá vs. la nueva
// y solo escribe si el coach confirma. metaOverride permite mandar una meta
// recién recalculada en el formulario (aún sin guardar en el CRM).
window.enviarMetaMealtracker = async (clienteId, metaOverride = null) => {
  const cliente = await db.clientes.get(clienteId);
  if (!cliente) { toast('Cliente no encontrado'); return; }
  const meta = metaOverride || {
    kcal: cliente.meta_calorias,
    p: cliente.meta_proteina_g,
    c: cliente.meta_carbos_g,
    g: cliente.meta_grasas_g,
  };
  if (!meta.kcal) { toast('Este cliente no tiene meta nutricional calculada. Calcúlala en su ficha (sección 5).'); return; }
  if (!mtConfigured()) { toast('Sin conexión al Mealtracker (config.js o Ajustes)'); return; }

  toast('⏳ Consultando Mealtracker…');
  const mtId = cliente.mealtracker_id || await resolverMealtrackerId(cliente);
  if (!mtId) {
    // Sin match automático: en vez de un callejón sin salida, se abre el
    // selector de vinculación manual con las cuentas ordenadas por parecido.
    toast('⚠️ No lo encontré por nombre — elige su cuenta para vincularlo.');
    vincularMealtrackerMenu(clienteId);
    return;
  }

  const dataActual = await getMealtrackerUserData(mtId);
  const gPrev = dataActual?.goals || {};
  const prevKcal = gPrev.kcal ?? gPrev.calories;
  const prevTxt = prevKcal
    ? `${prevKcal} kcal · ${gPrev.p ?? gPrev.protein ?? '—'}g prote · ${gPrev.c ?? gPrev.carbs ?? '—'}g carbos · ${gPrev.g ?? gPrev.fat ?? '—'}g grasas`
    : 'sin meta definida';
  const nuevaTxt = `${meta.kcal} kcal · ${meta.p ?? '—'}g prote · ${meta.c ?? '—'}g carbos · ${meta.g ?? '—'}g grasas`;

  const okConfirm = confirm(
    `🎯 Cambiar la meta en el Mealtracker de ${cliente.nombre}\n\n` +
    `Meta actual allá: ${prevTxt}\n` +
    `Meta nueva: ${nuevaTxt}\n\n` +
    `El cliente recibirá un ANUNCIO en el chat de su app avisando la meta nueva. ¿Confirmas el cambio?`
  );
  if (!okConfirm) return;

  const r = await setMealtrackerGoals(mtId, meta);
  if (r.ok) {
    // Registrar QUÉ se envió y cuándo: queda en la ficha (columna
    // meta_enviada_mt) y visible en la sección 5, para saber siempre cuál
    // fue la última meta que el cliente efectivamente recibió en su app.
    const registro = { kcal: meta.kcal, p: meta.p, c: meta.c, g: meta.g, at: new Date().toISOString() };
    const { error: eReg } = await sb.from('clientes').update({ meta_enviada_mt: registro }).eq('id', clienteId);
    invalidarCache('clientes');
    // Y queda también en el historial de metas: así la trazabilidad muestra
    // no solo qué se calculó, sino qué recibió de verdad el cliente en su app.
    await registrarMetaHistorial(clienteId, {
      kcal: meta.kcal,
      proteina_g: meta.p ?? null,
      carbos_g: meta.c ?? null,
      grasas_g: meta.g ?? null,
      metodo: cliente.meta_metodo || null,
      origen: 'envio_mt',
      nota: 'Cargada en la app del cliente',
    }, { enviada_mt: true });
    // Si la columna aún no existe (falta migración), el envío igual fue OK.
    const info = $('#mt-enviada-info');
    if (info && !eReg) {
      info.classList.remove('text-slate-400');
      info.classList.add('text-violet-700');
      info.innerHTML = `📤 Último envío al Mealtracker: <strong>${registro.kcal} kcal</strong> · P${registro.p} C${registro.c} G${registro.g} · ahora mismo`;
    }
    toast(`✓ Enviado al Mealtracker de ${cliente.nombre}: ${meta.kcal} kcal · P${meta.p} C${meta.c} G${meta.g} — le llegará el anuncio en su app${eReg ? ' (corre la migración de schema.sql para que quede registrado en la ficha)' : ''}`, 5000);
  } else toast(`✗ ${r.causa}`);
};

// Variante para el formulario de edición: usa la meta recién recalculada
// (_pendingMeta) si existe, si no la guardada.
window.enviarMetaMealtrackerForm = () => {
  const id = window._editingClienteId;
  if (!id) { toast('Guarda el cliente primero para poder enviar su meta'); return; }
  const pm = window._pendingMeta;
  enviarMetaMealtracker(id, pm ? { kcal: pm.meta_calorias, p: pm.meta_proteina_g, c: pm.meta_carbos_g, g: pm.meta_grasas_g } : null);
};

window.copiarMensajeWhatsApp = async (cliente_id) => {
  const seg = {
    fuerza_planeados: $('#sg-fp')?.value ? Number($('#sg-fp').value) : null,
    fuerza_ejecutados: $('#sg-fe')?.value ? Number($('#sg-fe').value) : null,
    cardio_planeados: $('#sg-cp')?.value ? Number($('#sg-cp').value) : null,
    cardio_ejecutados: actDiasTotales(leerActividadExtra()),
    actividad_extra: leerActividadExtra(),
    kcal_promedio: $('#sg-kcal')?.value ? Number($('#sg-kcal').value) : null,
    proteina_promedio_g: $('#sg-prote')?.value ? Number($('#sg-prote').value) : null,
    dias_registro_alim: $('#sg-dr')?.value ? Number($('#sg-dr').value) : null,
  };
  const scores = calcScores(seg, window._segCliente);
  const cliente = window._segCliente;
  const pendientes = await db.pendientes.listCliente(cliente_id);
  const segsDesc = (await db.seguimientos.listCliente(cliente_id)).sort((a, b) => b.semana.localeCompare(a.semana));
  const streaks = {
    fuerza: calcStreakDim(segsDesc, s => s.fuerza_planeados > 0 && (s.fuerza_ejecutados / s.fuerza_planeados) >= 0.75),
    cardio: calcStreakDim(segsDesc, s => s.cardio_planeados > 0 && (s.cardio_ejecutados / s.cardio_planeados) >= 0.75),
  };
  const texto = borradorWhatsApp(cliente, seg, scores, pendientes, streaks);
  try {
    await navigator.clipboard.writeText(texto);
    toast('✓ Mensaje copiado, pégalo en WhatsApp');
  } catch (e) {
    // Fallback: prompt
    prompt('Copia manualmente:', texto);
  }
  if (typeof segRegistrar === 'function') segRegistrar(cliente_id, { origen: 'seguimiento', titulo: 'Seguimiento de la semana', texto });
};

window.eliminarSeguimiento = async (id, clienteId) => {
  if (!confirm('¿Eliminar esta semana?')) return;
  await db.seguimientos.remove(id);
  closeModal();
  refrescarVista('seguimientos', 'pendientes');
};

window.togglePendienteCtx = async (id, estado, clienteId, semana) => {
  await db.pendientes.toggle(id, estado);
  toast('Pendiente actualizado');
};

// =====================================================
// VIEW: PAGOS
// =====================================================
// El día de corte en Pagos se toca para cambiarlo (pagos-corte.js).
const pagosDiaBoton = (c, antes = '') => `<button type="button" class="pc-dia" data-pagos-corte-editar="${c.id}" onclick="pagCambiarCorte('${c.id}')" title="Cambiar su fecha de corte">${c.dia_pago ? antes + c.dia_pago : 'Poner'}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>`;

routes.pagos = async () => {
  cargando();
  if (!_pagosDesde) _pagosDesde = pagSumarMes(fmt.mesActual(), -2);
  const meses = Array.from({ length: 12 }, (_, i) => pagSumarMes(_pagosDesde, i));
  const [clientesTodos, pagos] = await Promise.all([db.clientes.list(), db.pagos.listRango(meses[0], meses[11])]);
  // Los que no generan pagos (familia, cuentas de prueba…) no van en la tabla
  // ni en los totales; se ven aparte, abajo (pagos-sin-cobro.js).
  const clientes = clientesTodos.filter(c => !c.sin_cobro);
  const mesActual = fmt.mesActual();

  // Mapa cliente_id -> { mes -> pago }
  const map = {};
  for (const p of pagos) {
    map[p.cliente_id] ??= {};
    map[p.cliente_id][p.mes] = p;
  }

  // Totales por mes, todo en pesos (USD × tasa): lo pagado siempre suma; lo
  // pendiente solo si el cliente está activo. Total = pagado + falta.
  const cliPorId = porIdDe(clientes);
  const totalesMes = {}, pagadoMesT = {}, faltaMesT = {};
  let totalAnio = 0;
  for (const mes of meses) {
    let pag = 0, fal = 0;
    for (const c of clientes) {
      const p = map[c.id]?.[mes];
      if (!p || Number(p.monto) <= 0) continue;
      if (p.pagado) pag += copPago(p, cliPorId);
      else if (c.estado === 'activo') fal += copPago(p, cliPorId);
    }
    pagadoMesT[mes] = pag; faltaMesT[mes] = fal; totalesMes[mes] = pag + fal;
    totalAnio += pag + fal;
  }

  const mesActualNum = new Date().getMonth() + 1;
  const cobradoMes = pagos.filter(p => p.mes === mesActual && p.pagado).reduce((s, p) => s + copPago(p, cliPorId), 0);
  // Lo que falta este mes: lo pendiente registrado (con su monto) y, de los
  // activos que aún no tienen cobro generado, el monto de su ficha.
  let sinCobroMonto = 0;
  const porCobrarMes = clientes.filter(c => c.estado === 'activo').reduce((s, c) => {
    const p = map[c.id]?.[mesActual];
    if (p && (p.pagado || Number(p.monto) === 0)) return s; // pagado o mes sin cobro
    if (p) return s + copPago(p, cliPorId);
    const v = copConv(c.monto, c.moneda);
    sinCobroMonto += v;
    return s + v;
  }, 0);
  const totalMesActual = cobradoMes + porCobrarMes;

  // RED DE SEGURIDAD DEL MES NUEVO
  // Desde que la tabla es la única fuente de verdad, un mes sin cobros
  // generados es un mes en el que NADIE recibe recordatorio. El día 1 lo hace
  // el cron solo; esto es por si el cron no está configurado todavía, o falló,
  // o alguien entró antes de que corriera. Solo aparece cuando de verdad
  // faltan, y solo en el año en curso.
  const anioActual = meses.includes(mesActual);
  const sinCobro = anioActual
    ? clientes.filter(c => c.estado === 'activo' && !c.sin_cobro && !map[c.id]?.[mesActual]
        && !(String(c.fecha_inicio || '').slice(0, 7) > mesActual))
    : [];
  // Los cobros del mes se crean SOLOS: si faltan (el proceso del día 1 no
  // corrió), se crean ahora mismo, sin preguntarte, y la tabla se refresca.
  // Una vez por visita a Pagos, para no repetir si alguno no tiene monto.
  if (sinCobro.length && !window._cobrosAutoHecho) {
    window._cobrosAutoHecho = true;
    setTimeout(() => window.generarMesActual({ silencioso: true }), 0);
  }

  view.innerHTML = `
    <div class="flex items-baseline justify-between flex-wrap gap-3 mb-5">
      <div>
        <h2 class="text-2xl font-bold text-slate-900">Pagos</h2>
        <p class="text-sm text-slate-500">Estado de cobros</p>
      </div>
      <div class="flex items-center gap-3 flex-wrap">
        <div class="bg-slate-200 rounded-xl p-1 flex gap-1" data-pagos-vistas>
          <button class="toggle-btn ${_pagosView === 'table' ? 'active' : ''}" onclick="switchPagView('table')">Tabla 12 meses</button>
          <button class="toggle-btn ${_pagosView === 'cards' ? 'active' : ''}" onclick="switchPagView('cards')">Cards del mes</button>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="generarMesActual()" title="Crea pagos pendientes del mes actual basado en el último monto de cada cliente">📅 Generar mes</button>
        <button class="btn btn-secondary btn-sm" onclick="enviarRecordatoriosPago()" title="Envía un push de recordatorio de pago a TODOS los clientes en deuda (con push activo). Te muestra la lista antes de enviar.">🔔 Recordatorio de pago</button>
        <button class="btn btn-ghost btn-sm" onclick="verHistorialPago()" title="Ver a quiénes y qué día se enviaron recordatorios de pago">🗒️ Historial</button>
        <div class="flex items-center gap-1" data-pagos-rango>
          <button class="btn btn-ghost" onclick="pagMoverMeses(-3)" title="3 meses atrás">‹</button>
          <span class="font-semibold px-2" data-pagos-rango-texto>${fmt.mesEs(meses[0])} ${meses[0].slice(0, 4)} – ${fmt.mesEs(meses[11])} ${meses[11].slice(0, 4)}</span>
          <button class="btn btn-ghost" onclick="pagMoverMeses(3)" title="3 meses adelante">›</button>
          ${meses[0] !== pagSumarMes(mesActual, -2) ? '<button class="btn btn-secondary btn-sm" onclick="pagMoverMeses(0)">Hoy</button>' : ''}
        </div>
      </div>
    </div>

    ${sinCobro.length ? `
    <div class="card border-l-4 border-amber-400 mb-5 flex items-center justify-between gap-4 flex-wrap">
      <div>
        <div class="font-bold text-slate-900">Faltan los cobros de ${fmt.mesEsLargo(mesActual)}</div>
        <p class="text-sm text-slate-600 mt-0.5">
          ${sinCobro.length} cliente${sinCobro.length > 1 ? 's activos no tienen' : ' activo no tiene'} cobro registrado este mes:
          <span class="text-slate-500">${sinCobro.slice(0, 6).map(c => escapeHtml(c.nombre)).join(', ')}${sinCobro.length > 6 ? ` y ${sinCobro.length - 6} más` : ''}</span>.
        </p>
        <p class="text-xs text-slate-500 mt-1">Mientras no exista el cobro, ${sinCobro.length > 1 ? 'a esos clientes no les llega' : 'a ese cliente no le llega'} ningún recordatorio de pago — ni en la app ni por notificación.</p>
      </div>
      <button class="btn btn-primary flex-shrink-0" onclick="generarMesActual()">📅 Generarlos ahora</button>
    </div>` : ''}

    <div class="bg-gradient-to-br from-slate-900 to-slate-700 text-white rounded-2xl p-6 shadow-md mb-5">
      <div class="grid grid-cols-1 md:grid-cols-4 gap-6" data-pagos-totales>
        <div data-pagos-total-mes>
          <div class="text-xs uppercase tracking-wide text-slate-300 font-semibold">Total a recibir ${fmt.mesEsLargo(mesActual)}</div>
          <div class="text-3xl font-bold mt-1">${fmt.moneyCop(totalMesActual)}</div>
        </div>
        <div data-pagos-cobrado>
          <div class="text-xs uppercase tracking-wide text-slate-300 font-semibold">Ya pagaron</div>
          <div class="text-3xl font-bold mt-1 text-emerald-300">${fmt.moneyCop(cobradoMes)}</div>
          <div class="text-xs text-slate-300 mt-1">${totalMesActual > 0 ? Math.round((cobradoMes / totalMesActual) * 100) : 0}% del mes</div>
        </div>
        <div data-pagos-falta>
          <div class="text-xs uppercase tracking-wide text-slate-300 font-semibold">Falta por pagar</div>
          <div class="text-3xl font-bold mt-1 text-amber-300">${fmt.moneyCop(porCobrarMes)}</div>
          ${sinCobroMonto > 0 ? `<div class="text-xs text-slate-300 mt-1">incluye ${fmt.moneyCop(sinCobroMonto)} de cobros aún sin generar</div>` : ''}
        </div>
        <div>
          <div class="text-xs uppercase tracking-wide text-slate-300 font-semibold">Total de estos 12 meses</div>
          <div class="text-3xl font-bold mt-1">${fmt.moneyCop(totalAnio)}</div>
        </div>
      </div>
      <div class="text-xs text-slate-300 mt-4">Todo en pesos: lo que está en USD se convierte a ${(_settings.usd_cop_rate || 0).toLocaleString('es-CO')} COP por dólar.</div>
    </div>

    <div id="pagos-cobrar"></div>
    <div id="pagos-content"></div>
  `;
  pagPintarCobrar();

  // En el teléfono la tabla anual no cabe: van las tarjetas del mes.
  const vistaPag = enMovil() ? 'cards' : _pagosView;
  if (vistaPag === 'table') renderPagosTabla(clientesTodos, map, meses, totalesMes, totalAnio, mesActualNum, pagadoMesT, faltaMesT);
  else renderPagosCards(clientes, map, mesActual);

  // Lo que ve el cliente en su app se pide DESPUÉS de pintar, no antes: la
  // tabla de pagos es la pantalla que más se abre y no puede quedarse
  // esperando a una llamada a otro servidor. Llega, y la columna se rellena.
  // En el teléfono también: las tarjetas traen el aviso y «Dar más días».
  if ((vistaPag === 'table' || enMovil()) && _avisosApp === null && !_avisosAppError) {
    await cargarAvisosApp(clientes.filter(c => c.estado !== 'finalizado'));
    if (_currentView === 'pagos' && enMovil()) renderPagosCards(clientes, map, mesActual);
    else if (_currentView === 'pagos' && _pagosView === 'table') {
      renderPagosTabla(clientesTodos, map, meses, totalesMes, totalAnio, mesActualNum, pagadoMesT, faltaMesT);
    }
  }
};

// «Para cobrar hoy» (antes en el «Para hoy» de Inicio): los vencidos,
// contando sus días de gracia, y los que vencen hoy, con «Recordar» (copia el
// mensaje para WhatsApp) y «Marcar pagado».
async function pagPintarCobrar() {
  const caja = document.getElementById('pagos-cobrar');
  if (!caja) return;
  let clientes = [], pagosMes = [];
  try { [clientes, pagosMes] = await Promise.all([db.clientes.list(), db.pagos.listMes(fmt.mesActual())]); } catch (e) { return; }
  if (!caja.isConnected) return;
  const diaHoy = new Date().getDate();
  const pagado = (c) => { const p = pagosMes.find(pp => pp.cliente_id === c.id); return !!(p && (p.pagado || Number(p.monto) === 0)); };
  const activos = clientes.filter(c => c.estado === 'activo' && !c.sin_cobro && c.dia_pago && !pagado(c));
  const vencidos = activos.filter(c => c.dia_pago < diaHoy && (diaHoy - c.dia_pago) > (c.dias_gracia || 0));
  const hoy = activos.filter(c => c.dia_pago === diaHoy);
  if (!vencidos.length && !hoy.length) { caja.innerHTML = ''; return; }
  const fila = (c, txt, rojo) => `<div class="flex items-center gap-3" style="border-top:1px solid #F1EFEA;padding:10px 0" data-pagos-cobrar-item="${rojo ? 'vencido' : 'hoy'}">
      <div class="flex-1 min-w-0"><div class="font-bold text-slate-900 truncate" style="font-size:15px">${escapeHtml(c.nombre)}</div>
        <div class="text-[13px] truncate" style="color:${rojo ? '#B2402B' : '#9A5B12'}">${txt} · ${fmt.money(c.monto, c.moneda)}</div></div>
      <button class="btn btn-ghost btn-sm" title="Copiar recordatorio de pago para WhatsApp" onclick="copiarRecordatorioPago('${c.id}')">Recordar</button>
      <button class="btn btn-secondary btn-sm" onclick="marcarPagoRapido('${c.id}')">Marcar pagado</button>
    </div>`;
  caja.innerHTML = `<div class="card mb-5" data-pagos-cobrar>
      <div class="flex items-center justify-between mb-1"><h3 class="em-h3">Para cobrar hoy</h3><span class="text-sm font-semibold text-slate-500">${vencidos.length + hoy.length}</span></div>
      ${vencidos.map(c => fila(c, `Vencido · día ${c.dia_pago}`, true)).join('')}
      ${hoy.map(c => fila(c, 'Vence hoy', false)).join('')}
    </div>`;
}

// Tus tareas y los cumpleaños de la semana (antes en Inicio), para «Hoy».
window.hoyExtrasHTML = async () => {
  let pend = [], clientes = [];
  try { [pend, clientes] = await Promise.all([db.pendientes.listAbiertos(), db.clientes.list()]); } catch (e) { /* sin datos */ }
  const cumples = (clientes || []).filter(c => c.estado !== 'finalizado' && c.fecha_nacimiento && helpers.diasHastaCumple(c.fecha_nacimiento) !== null && helpers.diasHastaCumple(c.fecha_nacimiento) <= 7)
    .sort((a, b) => helpers.diasHastaCumple(a.fecha_nacimiento) - helpers.diasHastaCumple(b.fecha_nacimiento));
  const tareas = (pend || []).slice(0, 8);
  return `${tareas.length ? `<div class="cp-h">Tus tareas · ${pend.length}</div><div class="cp-card" data-hoy-tareas style="display:block">
      ${tareas.map(p => `<div class="flex items-start gap-3" style="padding:8px 0;border-bottom:1px solid #F1EFEA">
        <input type="checkbox" class="mt-1 rounded" onchange="togglePendienteDash('${p.id}', '${p.estado}')">
        <div class="flex-1 min-w-0"><div class="font-medium text-sm">${escapeHtml(p.descripcion || '')}</div>
          <div class="text-xs text-slate-500">${p.para === 'coach' ? 'Tuyo' : escapeHtml(p.clientes?.nombre || '')}${p.fecha_limite ? ' · vence ' + fmt.fechaCorta(p.fecha_limite) : ''}</div></div>
        <span class="tag ${p.prioridad === 'alta' ? 'tag-red' : p.prioridad === 'baja' ? 'tag-gray' : 'tag-yellow'}">${p.prioridad || ''}</span>
      </div>`).join('')}
      ${pend.length > tareas.length ? `<button type="button" class="cp-btn s" style="margin-top:8px" onclick="navigate('pendientes')">Ver las ${pend.length}</button>` : ''}
    </div>` : ''}
    ${cumples.length ? `<div class="cp-h">Cumpleaños esta semana · ${cumples.length}</div><div data-hoy-cumples>${cumples.map(c => { const d = helpers.diasHastaCumple(c.fecha_nacimiento); return `<div class="cp-card cp-rec"><b style="min-width:140px">${escapeHtml(c.nombre)}</b><span class="cp-mot">${d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : `En ${d} días`}</span></div>`; }).join('')}</div>` : ''}`;
};

// Al marcar un pago, lo que ve el cliente cambia: se tira la caché para que la
// columna vuelva a preguntarle a la app en vez de mostrar lo de hace un rato.
function olvidarAvisosApp() { _avisosApp = null; _avisosAppError = null; }
window.olvidarAvisosApp = olvidarAvisosApp;

// ── QUÉ VE EL CLIENTE EN SU APP ──────────────────────────────────────────
// El aviso de pago de la app NO lo decide el CRM: lo calcula el Mealtracker
// con su propia regla (meses vencidos sin cubrir). Por eso aquí no se
// reimplementa esa regla — se le PREGUNTA a la app, que es la única que sabe
// qué está viendo el cliente de verdad. Una copia de la regla en el CRM se
// despegaría de la otra con el primer ajuste, y el coach vería una cosa y su
// cliente otra: justo el problema que esta columna existe para evitar.
async function cargarAvisosApp(clientes) {
  // Basta la URL de la app: /api/payment-status responde por nombre y no pide
  // la contraseña de coach (mtApiBase() sí la exige, y aquí no hace falta).
  const base = (_settings?.mealtracker_app_url || '').trim().replace(/\/+$/, '');
  if (!base) { _avisosAppError = 'sin-conexion'; return; }
  try {
    const r = await fetch(`${base}/api/payment-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ names: clientes.map(c => c.nombre) }),
    });
    if (!r.ok) {
      _avisosAppError = r.status === 403
        ? 'la app rechazó la consulta: falta el dominio del CRM en ALLOWED_ORIGINS del proyecto mealtracker en Vercel'
        : `la app respondió ${r.status}`;
      return;
    }
    const d = await r.json();
    // Si responde pero sin `clientes`, es la versión VIEJA de la app: todavía
    // no sabe contestar por varios clientes de una vez.
    if (!d || typeof d.clientes !== 'object') {
      _avisosAppError = 'tu app todavía no tiene la versión que sabe responder esto (sube api/payment-status.js y espera el deploy)';
      return;
    }
    _avisosApp = d.clientes;
    _avisosAppError = null;
  } catch (e) {
    // "Failed to fetch" no le dice nada a nadie. El navegador lo da tanto si
    // la app no responde como si respondió sin permitir al CRM leerla (CORS),
    // que es lo que pasaba antes de que payment-status.js mandara cabeceras.
    _avisosAppError = 'no pude comunicarme con la app — revisa que api/payment-status.js esté subido y desplegado, y que el dominio del CRM esté en ALLOWED_ORIGINS en Vercel';
  }
}

// La celda "En su app" de un cliente.
function celdaAvisoApp(c) {
  if (_avisosApp === null) {
    return `<td class="px-2 text-center text-slate-300 text-xs">${_avisosAppError ? '—' : '⏳'}</td>`;
  }
  const v = _avisosApp[c.nombre];
  if (!v) {
    return `<td class="px-2 text-center text-xs text-amber-600" title="El Mealtracker no encontró ningún cliente con este nombre. Revisa que el nombre en su app sea igual al del CRM.">sin vincular</td>`;
  }
  const visto = v.visto ? `Lo vio ${fmt.hace(v.visto)}` : 'Todavía no lo ha abierto desde que le aparece';
  if (!v.due) {
    return `<td class="px-2 text-center text-xs text-slate-400" title="${escapeHtml(v.motivo || 'sin aviso')}">—</td>`;
  }
  const meses = (v.meses || []).map(m => fmt.mesEsLargo(m)).join(', ');
  return `<td class="px-2 text-center" style="min-width:150px">
    <span class="inline-flex flex-col items-center leading-tight" title="${escapeHtml(`Le cobra: ${meses}. ${v.motivo || ''}`)}">
      <span class="status-pill status-end" style="background:#fee2e2;color:#991b1b">📣 ${v.meses_deuda || 1} mes${(v.meses_deuda || 1) > 1 ? 'es' : ''}</span>
      ${estadoBloqueoApp(v)}
      <button type="button" data-ver-historial-aviso class="aviso-hist-btn ${v.visto ? '' : 'sin-ver'}" onclick="event.stopPropagation(); verHistorialAviso('${c.id}')" title="Cuándo le salió el aviso, cada vez que lo vio y cuándo se bloqueó">${escapeHtml(v.visto ? `Lo vio ${fmt.hace(v.visto)}` : 'No lo ha visto')} · historial</button>
      <button type="button" class="dar-dias-btn" onclick="event.stopPropagation(); abrirDarDias('${c.id}')">${v.prorroga_hasta ? 'Cambiar días' : 'Dar más días'}</button>
    </span>
  </td>`;
}

// Lo mismo que la columna «En su app», dentro de la tarjeta (teléfono).
function avisoAppTarjeta(c) {
  const v = _avisosApp && _avisosApp[c.nombre];
  if (!v || !v.due) return '';
  const visto = v.visto ? `Lo vio ${fmt.hace(v.visto)}` : 'Todavía no lo ha abierto desde que le aparece';
  return `<div class="rounded-xl p-3 mb-3 flex items-center justify-between gap-2" style="background:#FDF0EE" data-aviso-app-tarjeta>
    <span class="flex flex-col leading-tight min-w-0">
      <span class="text-xs font-bold" style="color:#991b1b">Aviso de pago en su app · ${v.meses_deuda || 1} mes${(v.meses_deuda || 1) > 1 ? 'es' : ''}</span>
      ${estadoBloqueoApp(v)}
      <button type="button" data-ver-historial-aviso class="aviso-hist-btn ${v.visto ? '' : 'sin-ver'}" onclick="event.stopPropagation(); verHistorialAviso('${c.id}')" title="Cuándo le salió el aviso, cada vez que lo vio y cuándo se bloqueó">${escapeHtml(v.visto ? `Lo vio ${fmt.hace(v.visto)}` : 'No lo ha visto')} · historial</button>
    </span>
    <button type="button" class="dar-dias-btn" onclick="event.stopPropagation(); abrirDarDias('${c.id}')">${v.prorroga_hasta ? 'Cambiar días' : 'Dar más días'}</button>
  </div>`;
}

// Bloqueada, con prórroga o solo con el aviso. La regla (cuántos días, si la
// prórroga cuenta) vive en la app: aquí solo se lee lo que la app respondió.
function estadoBloqueoApp(v) {
  const gracia = v.dias_gracia || 8;
  if (v.bloqueo) {
    return `<span class="text-[10px] font-semibold mt-0.5" style="color:#991b1b" title="Pasaron más de ${gracia} días del corte: su app está bloqueada hasta que marques el pago o le des más días.">App bloqueada · ${v.dias_vencido} días</span>`;
  }
  if (v.prorroga_hasta) {
    return `<span class="text-[10px] font-semibold mt-0.5" style="color:#2F6BBF" title="Le diste más días: sigue viendo el aviso de pago, pero su app no se bloquea hasta esa fecha (incluida).">Prórroga hasta ${fechaCortaDia(v.prorroga_hasta)}</span>`;
  }
  return `<span class="text-[10px] text-slate-500 mt-0.5">aviso · día ${v.dias_vencido || 1} de ${gracia}</span>`;
}

// 'YYYY-MM-DD' → '30 oct' (sin pasar por la hora: el día es el día).
function fechaCortaDia(ymd) {
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace('.', '').replace(' de ', ' ');
}
function ymdLocal(fecha) {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

// «Dar más días»: la app no se bloquea hasta HOY + N (incluido), el aviso de
// pago sigue saliendo y la prórroga se vence sola. Si ya estaba bloqueada, se
// desbloquea la próxima vez que el cliente abra su app.
window.abrirDarDias = async (clienteId) => {
  const c = (await db.clientes.list()).find(x => x.id === clienteId);
  if (!c) return;
  const v = (_avisosApp || {})[c.nombre] || {};
  const hoy = new Date();
  const opcion = (n) => {
    const f = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + n);
    return `<button type="button" class="dar-dias-op" onclick="guardarProrroga('${c.id}', '${ymdLocal(f)}')">
      <span class="dar-dias-n">+${n} días</span><span class="dar-dias-f">hasta el ${fechaCortaDia(ymdLocal(f))}</span></button>`;
  };
  openModal(modalShell(`Dar más días · ${escapeHtml(c.nombre)}`, `
    <p class="text-sm text-slate-600 leading-relaxed">Sigue viendo el aviso de pago pendiente, pero su app no se bloquea hasta la fecha que elijas. Se cuenta desde hoy y se vence sola.</p>
    ${v.prorroga_hasta ? `<p class="text-sm mt-2" style="color:#2F6BBF">Ahora tiene prórroga hasta el ${fechaCortaDia(v.prorroga_hasta)}.</p>` : ''}
    <div class="dar-dias-grid">${opcion(3)}${opcion(5)}${opcion(7)}</div>
    ${v.prorroga_hasta ? `<button type="button" class="dar-dias-quitar" onclick="guardarProrroga('${c.id}', null)">Quitar la prórroga</button>` : ''}
  `));
};

window.guardarProrroga = async (clienteId, hasta) => {
  const { error } = await sb.from('clientes').update({ prorroga_hasta: hasta }).eq('id', clienteId);
  if (error) {
    toastError(/prorroga_hasta/.test(error.message || '')
      ? 'Falta correr la SQL «migraciones/prorroga-pago.sql» en Supabase del CRM.'
      : `No se pudo guardar: ${error.message}`);
    return;
  }
  closeModal();
  toast(hasta ? `Listo: su app no se bloquea hasta el ${fechaCortaDia(hasta)}.` : 'Prórroga quitada.');
  invalidarCache('clientes');
  olvidarAvisosApp();
  routes.pagos();
};

window.switchPagView = (which) => { _pagosView = which; routes.pagos(); };
window.cambiarAnio = (d) => { _pagosYear += d; routes.pagos(); };
window.pagMoverMeses = (n) => { _pagosDesde = n === 0 ? pagSumarMes(fmt.mesActual(), -2) : pagSumarMes(_pagosDesde || pagSumarMes(fmt.mesActual(), -2), n); routes.pagos(); };
// Estado del cliente desde la etiqueta de la tabla de Pagos.
window.pagCambiarEstado = async (id, estado, sel) => {
  const c = (await db.clientes.list()).find(x => String(x.id) === String(id));
  if (!c || c.estado === estado) return;
  const nombre = { activo: 'Activo', pausa: 'En pausa', finalizado: 'Finalizado' }[estado] || estado;
  if (estado === 'finalizado' && !confirm(`¿Finalizar a ${c.nombre}?\n\nDeja de salir en Pagos y en las listas de clientes activos. Puedes volver a activarlo desde su ficha.`)) { if (sel) sel.value = c.estado; return; }
  await db.clientes.update(id, { estado });
  toast(`${c.nombre}: ${nombre}`);
  routes.pagos();
};

window.generarMesActual = async (opc = {}) => {
  const silencioso = !!(opc && opc.silencioso);
  const mesActual = fmt.mesActual();
  if (!silencioso && !confirm(`¿Generar pagos pendientes para ${fmt.mesEsLargo(mesActual)}?\n\nSe creará un pago pendiente por cada cliente activo, usando el monto del último mes que pagó (o el monto de su ficha si no tiene historial).`)) return;

  const clientes = await db.clientes.list();
  const activos = clientes.filter(c => c.estado === 'activo' && !c.sin_cobro);

  // Último pago > 0 por cliente
  const { data: ultimos } = await sb.from('pagos').select('cliente_id, monto, moneda, mes').gt('monto', 0).order('mes', { ascending: false });
  const ultPorCliente = {};
  for (const p of (ultimos || [])) {
    if (!ultPorCliente[p.cliente_id]) ultPorCliente[p.cliente_id] = p;
  }
  // Ya existentes para este mes
  const { data: existentes } = await sb.from('pagos').select('cliente_id').eq('mes', mesActual);
  const yaTienen = new Set((existentes || []).map(p => p.cliente_id));

  let creados = 0, omitidos = 0;
  for (const c of activos) {
    if (yaTienen.has(c.id)) { omitidos++; continue; }
    // Nunca un cobro de un mes anterior a que fuera cliente.
    if (String(c.fecha_inicio || '').slice(0, 7) > mesActual) { omitidos++; continue; }
    const ult = ultPorCliente[c.id];
    const monto = ult?.monto || Number(c.monto) || 0;
    const moneda = ult?.moneda || c.moneda || 'COP';
    if (monto <= 0) { omitidos++; continue; }
    // Solo CREA el que falta: nunca toca uno que ya existe (pagado o no).
    const { error } = await sb.from('pagos').insert({ cliente_id: c.id, mes: mesActual, pagado: false, monto, moneda });
    if (error) { omitidos++; continue; }
    creados++;
  }
  invalidarCache('pagos'); olvidarAvisosApp();
  if (silencioso) { if (creados) { toast(`Cobros de ${fmt.mesEsLargo(mesActual)} creados solos: ${creados}`, 3500); refrescarVista('pagos'); } return; }
  toast(`✓ ${creados} pago(s) creado(s) · ${omitidos} ya tenían`, 3500);
  refrescarVista('pagos');
};

const ORDEN_ESTADO = { activo: 0, pausa: 1, finalizado: 2 };
function sortByEstado(a, b) {
  const d = (ORDEN_ESTADO[a.estado] ?? 99) - (ORDEN_ESTADO[b.estado] ?? 99);
  return d !== 0 ? d : a.nombre.localeCompare(b.nombre, 'es');
}

function renderPagosTabla(clientes, map, meses, totalesMes, totalAnio, mesActualNum, pagadoMesT = {}, faltaMesT = {}) {
  // Los que no generan pagos van al final, con una raya: se ven, pero no cuentan.
  const activos = clientes.filter(c => c.estado !== 'finalizado').sort((a, b) => (a.sin_cobro ? 1 : 0) - (b.sin_cobro ? 1 : 0) || sortByEstado(a, b));
  const diaHoy = new Date().getDate();
  const mesHoy = fmt.mesActual();
  $('#pagos-content').innerHTML = `
    <div class="card overflow-hidden p-0">
      <div class="flex items-center justify-between px-5 py-3 border-b border-slate-100 flex-wrap gap-2">
        <h3 class="font-semibold text-slate-900">Tabla de pagos · ${fmt.mesEsLargo(meses[0])} a ${fmt.mesEsLargo(meses[11])}</h3>
        <div class="flex gap-2 text-xs">
          <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded bg-emerald-100"></span><span class="text-slate-500">Pagado</span></span>
          <span class="flex items-center gap-1.5" title="Aún no llega su día de pago (o es hoy)"><span class="w-3 h-3 rounded bg-amber-100"></span><span class="text-slate-500">Pendiente (no llega su día)</span></span>
          <span class="flex items-center gap-1.5" title="Hay un cobro registrado, pasó su día de pago y sigue sin marcarse como pagado. Es lo único que la app le cobra al cliente."><span class="w-3 h-3 rounded bg-red-100"></span><span class="text-slate-500">Vencido (pasó su día)</span></span>
          <span class="flex items-center gap-1.5" title="Sin cobro registrado: esa persona no tuvo coaching ese mes. No es deuda y la app no le cobra nada."><span class="w-3 h-3 rounded bg-slate-100"></span><span class="text-slate-500">— sin coaching</span></span>
        </div>
      </div>
      <div class="overflow-x-auto scrollbar-thin">
        <table class="pay-table">
          <thead>
            <tr>
              <th style="position:sticky; left:0; background:#f8fafc; z-index:3; min-width:200px;">Cliente</th>
              <th>Estado</th>
              <th>Día</th>
              <th title="Lo que la app del cliente le está mostrando AHORA sobre su pago, y si ya lo vio">En su app</th>
              ${meses.map((m, i) => `<th class="${m === mesHoy ? 'pay-th-hoy' : ''}" data-pagos-mes="${m}">${fmt.mesEs(m)}${i === 0 || m.endsWith('-01') ? `<div class="text-[10px] font-normal text-slate-400">${m.slice(0, 4)}</div>` : ''}</th>`).join('')}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            ${activos.length === 0 ? `<tr><td colspan="${meses.length + 5}" class="text-center text-slate-500 py-6">Sin clientes.</td></tr>` :
              activos.map(c => {
                let totalFila = 0;
                const celdas = meses.map((m, i) => {
                  const p = map[c.id]?.[m];
                  const monthNum = i + 1;
                  const monedaCel = (p && p.moneda) || c.moneda || 'COP';
                  const fmtVal = (n) => monedaCel === 'USD' ? `$${Number(n).toFixed(0)}` : Number(n).toLocaleString('es-CO');
                  let cls, val, titleExtra = '';
                  if (p && p.pagado) {
                    cls = 'pay-paid';
                    val = fmtVal(p.monto);
                    totalFila += copConv(p.monto, monedaCel);
                  } else if (c.sin_cobro) {
                    cls = 'pay-nopaga';
                    val = '';
                    titleExtra = ' · no genera pagos';
                  } else if (c.estado === 'pausa') {
                    // Cliente en pausa: rayita neutra salvo que el mes esté
                    // pagado (arriba). Nada de amarillos/rojos que ensucien.
                    cls = 'pay-future';
                    val = '—';
                    titleExtra = ' · en pausa, sin cobro';
                  } else if (p && Number(p.monto) === 0) {
                    // Monto 0 manual = mes sin cobro (premio del reto,
                    // cortesía…): neutro, no cuenta por cobrar, y al cliente
                    // no le sale el recordatorio en su Mealtracker.
                    cls = 'pay-future';
                    val = '0';
                    titleExtra = ' · mes sin cobro (monto 0)';
                  } else if (p && Number(p.monto) > 0) {
                    // Vencido = mes anterior sin pago, O mes en curso cuyo día
                    // de pago YA pasó (desde el día siguiente; el mismo día
                    // aún cuenta como pendiente). Antes el mes en curso nunca
                    // se marcaba vencido aunque la fecha hubiera pasado —
                    // misma convención que las cards y que el recordatorio
                    // que le llega al cliente en su Mealtracker.
                    const vencido = m < mesHoy ||
                      (m === mesHoy && c.dia_pago && diaHoy > c.dia_pago);
                    cls = vencido ? 'pay-overdue' : 'pay-pending';
                    val = fmtVal(p.monto);
                    // Solo sumar pendientes al total anual si el cliente está activo
                    if (c.estado === 'activo') totalFila += copConv(p.monto, monedaCel);
                  } else if (m < mesHoy) {
                    // Mes pasado SIN cobro registrado. No es deuda: es un mes
                    // en el que esta persona no tuvo coaching. Antes se pintaba
                    // rojo como si debiera, y eso era lo que hacía que una
                    // ficha nueva se viera llena de deuda inventada.
                    cls = 'pay-future';
                    val = '—';
                    titleExtra = ' · sin cobro registrado (no tuvo coaching ese mes)';
                  } else if (m === mesHoy) {
                    // Este mes todavía sin cobro generado. Tampoco es deuda —
                    // ámbar de recordatorio, nunca rojo, y sin inventar el
                    // monto: el que manda es el que tú registres.
                    cls = 'pay-pending';
                    val = '—';
                    titleExtra = ' · aún no has generado el cobro de este mes';
                  } else {
                    cls = 'pay-future';
                    val = '—';
                  }
                  return `<td class="pay-cell ${cls}" onclick="abrirPago('${c.id}', '${m}')" title="${fmt.mesEsLargo(m)}${titleExtra}">${val}</td>`;
                }).join('');
                return `
                  <tr class="${c.sin_cobro ? 'pay-row-nopaga' : ''}" ${c.sin_cobro ? 'data-pagos-nopaga' : ''}>
                    <td class="name-cell" style="position:sticky; left:0; background:white; z-index:2;">
                      <a class="text-emerald-700 cursor-pointer hover:underline" onclick="verCliente('${c.id}')">${escapeHtml(c.nombre)}</a>
                      <div class="text-xs text-slate-400 font-normal">${c.sin_cobro ? '<span class="pay-nopaga-tag" title="No genera pagos: no cuenta en los totales ni se le cobra">No paga</span>' : c.moneda}</div>
                    </td>
                    <td class="px-2"><select class="status-pill pay-estado ${c.estado === 'activo' ? 'status-active' : c.estado === 'pausa' ? 'status-hold' : 'status-end'}" data-pagos-estado="${c.id}" onchange="pagCambiarEstado('${c.id}', this.value, this)" title="Cambiar el estado de ${escapeHtml(c.nombre)}">
                      ${[['activo', 'Activo'], ['pausa', 'En pausa'], ['finalizado', 'Finalizado']].map(([v, t]) => `<option value="${v}" ${c.estado === v ? 'selected' : ''}>${t}</option>`).join('')}
                    </select></td>
                    <td class="px-2 text-center text-slate-600" data-pagos-dia="${c.id}">${c.sin_cobro ? '—' : pagosDiaBoton(c)}</td>
                    ${celdaAvisoApp(c)}
                    ${celdas}
                    <td class="total-cell">${c.sin_cobro && !totalFila ? '—' : fmt.moneyCop(totalFila).replace('COP ', '')}</td>
                  </tr>
                `;
              }).join('')}
            ${(() => {
              const fila = (titulo, vals, total, clase, attr) => `
            <tr class="${clase}" ${attr}>
              <td style="position:sticky; left:0; background:inherit; z-index:2; padding:0.65rem 0.8rem;" colspan="4">${titulo}</td>
              ${meses.map(m => `<td class="px-2 py-3 text-right ${vals[m] > 0 ? '' : 'opacity-50'}">${vals[m] > 0 ? Math.round(vals[m]).toLocaleString('es-CO') : '—'}</td>`).join('')}
              <td class="px-3 py-3 text-right">${Math.round(total).toLocaleString('es-CO')}</td>
            </tr>`;
              const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
              return fila('Ya pagaron (COP)', pagadoMesT, sum(pagadoMesT), 'pagos-fila-pagado', 'data-pagos-fila="pagado"')
                + fila('Falta por pagar (COP)', faltaMesT, sum(faltaMesT), 'pagos-fila-falta', 'data-pagos-fila="falta"')
                + fila('Total mes (COP)', totalesMes, totalAnio, 'pagos-fila-total', 'data-pagos-fila="total"');
            })()}
          </tbody>
        </table>
      </div>
      <div class="px-5 py-3 bg-slate-50 border-t border-slate-100 text-xs text-slate-500">
        Click en cualquier celda para registrar o editar el pago. Conversión USD→COP a tasa ${_settings.usd_cop_rate.toLocaleString('es-CO')}.
        Convención: una celda del mes en curso pasa de <strong>Pendiente</strong> a <strong>Vencido</strong> al día siguiente del día de pago del cliente — el mismo día en que le empieza a salir el recordatorio en su Mealtracker.
        <div class="mt-2 pt-2 border-t border-slate-200">
          <strong>En su app</strong>: se lo pregunta a la app del cliente, no lo calcula el CRM — es literalmente lo que él está viendo.
          📣 = le está saliendo el aviso; pasa el mouse por encima y te dice <em>qué meses</em> le cobra y por qué.
          El aviso sale desde el día siguiente al corte y la app se bloquea desde el día 9 (8 días sin pago). Con <strong>Dar más días</strong> no se bloquea hasta la fecha que elijas, y el aviso sigue.
          ${_avisosAppError === 'sin-conexion'
            ? '<span class="text-amber-700">Falta poner la URL de tu app en Ajustes → Conexión Mealtracker.</span>'
            : _avisosAppError
              ? `<span class="text-red-600">⚠️ ${escapeHtml(_avisosAppError)}</span>`
              : ''}
          <br>La app le cobra <strong>solo lo que aquí se ve en rojo con cifra</strong>: un cobro que registraste y sigue sin marcar como pagado.
          Un <strong>—</strong> o un <strong>0</strong> no son deuda — son meses sin coaching o de cortesía, y la app no los menciona.
        </div>
      </div>
    </div>
  `;
}

function renderPagosCards(clientes, map, mesActual) {
  const activos = clientes.filter(c => c.estado === 'activo' && !c.sin_cobro);
  const diaHoy = new Date().getDate();

  const cards = activos.map(c => {
    const p = map[c.id]?.[mesActual];
    let cls = 'pay-pending';
    let banner = 'bg-amber-50';
    let labelClass = 'text-amber-700';
    let label = 'Pendiente';
    let estado = 'pending';
    if (p && p.pagado) {
      cls = 'pay-paid'; banner = 'bg-emerald-50'; labelClass = 'text-emerald-700';
      label = '✓ Pagado'; estado = 'paid';
    } else if (p && Number(p.monto) === 0) {
      banner = 'bg-slate-50'; labelClass = 'text-slate-500';
      label = '🎁 Mes sin cobro'; estado = 'free';
    } else if (c.dia_pago && c.dia_pago < diaHoy) {
      banner = 'bg-red-50'; labelClass = 'text-red-700';
      label = `Vencido hace ${diaHoy - c.dia_pago} días`; estado = 'overdue';
    } else if (c.dia_pago) {
      const dif = c.dia_pago - diaHoy;
      label = dif === 0 ? 'Vence hoy' : `Vence en ${dif} día(s)`;
    }
    return { c, p, banner, labelClass, label, estado };
  });

  $('#pagos-content').innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      ${cards.map(({ c, p, banner, labelClass, label, estado }) => `
        <div class="card card-hover overflow-hidden p-0">
          <div class="h-1.5 ${estado === 'paid' ? 'bg-emerald-500' : estado === 'overdue' ? 'bg-red-500' : estado === 'free' ? 'bg-slate-300' : 'bg-amber-500'}"></div>
          <div class="p-5">
            <div class="flex items-center gap-3 mb-4">
              ${helpers.avatar(c.nombre, 12).replace('rounded-full','rounded-2xl')}
              <div class="flex-1 min-w-0">
                <div class="font-bold text-slate-900 truncate cursor-pointer hover:text-emerald-700" onclick="verCliente('${c.id}')">${escapeHtml(c.nombre)}</div>
                <div class="text-xs text-slate-500">${c.sin_cobro ? '' : `${pagosDiaBoton(c, 'Día ')} · `}${c.moneda}</div>
              </div>
            </div>
            <div class="${banner} rounded-xl p-3 mb-3">
              <div class="text-xs font-bold ${labelClass} uppercase tracking-wide mb-1">${label}</div>
              <div class="text-2xl font-bold text-slate-900">${fmt.money(p?.monto || c.monto, c.moneda)}</div>
              ${p && p.fecha_pago ? `<div class="text-xs text-slate-500 mt-1">${fmt.fecha(p.fecha_pago)}${p.metodo ? ' · ' + p.metodo : ''}</div>` : ''}
            </div>
            ${enMovil() ? avisoAppTarjeta(c) : ''}
            ${(estado === 'paid' || estado === 'free')
              ? `<button class="btn btn-secondary w-full" onclick="abrirPago('${c.id}', '${mesActual}')">Ver / editar</button>`
              : `<div class="flex gap-2">
                  <button class="btn btn-dark flex-1" onclick="abrirPago('${c.id}', '${mesActual}')">Marcar pagado</button>
                  <button class="btn btn-secondary" title="Copiar recordatorio de pago para WhatsApp" onclick="copiarRecordatorioPago('${c.id}')">💬</button>
                </div>`}
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

window.abrirPago = async (cliente_id, mes) => {
  const cliente = await db.clientes.get(cliente_id);
  const { data: p } = await sb.from('pagos').select('*').eq('cliente_id', cliente_id).eq('mes', mes).maybeSingle();

  // Si no hay pago previo y el cliente no tiene monto, sugerir el del último mes
  let montoSug = p?.monto ?? cliente.monto ?? '';
  let monedaSug = p?.moneda || cliente.moneda || 'COP';
  if (!p && !Number(cliente.monto)) {
    const { data: ult } = await sb.from('pagos').select('monto, moneda').eq('cliente_id', cliente_id).gt('monto', 0).order('mes', { ascending: false }).limit(1).maybeSingle();
    if (ult) { montoSug = ult.monto; monedaSug = ult.moneda; }
  }

  openModal(modalShell(`Pago · ${escapeHtml(cliente.nombre)} · ${fmt.mesEsLargo(mes)}`, `
    <div class="space-y-3">
      <div class="flex items-center gap-3 mb-2">
        <input type="checkbox" id="pg-pagado" ${p?.pagado ? 'checked' : ''} class="w-5 h-5 rounded">
        <label for="pg-pagado" class="mb-0 normal-case font-semibold cursor-pointer">Marcar como pagado</label>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div><label>Monto</label><input id="pg-monto" type="number" step="0.01" value="${montoSug || ''}"></div>
        <div><label>Moneda</label>
          <select id="pg-moneda">
            <option value="COP" ${monedaSug === 'COP' ? 'selected' : ''}>COP</option>
            <option value="USD" ${monedaSug === 'USD' ? 'selected' : ''}>USD</option>
          </select>
        </div>
        <div><label>Fecha del pago</label><input id="pg-fecha" type="date" value="${p?.fecha_pago || fmt.hoy()}"></div>
        <div><label>Método</label><input id="pg-metodo" placeholder="Transferencia, Nequi…" value="${escapeHtml(p?.metodo || cliente.metodo_pago_preferido || '')}"></div>
      </div>
      <p class="text-xs text-slate-500">Si guardas sin marcar pagado, queda como pendiente del mes (amarillo) y pasa a vencido al día siguiente de su día de pago. <strong>Monto 0 = mes sin cobro</strong> (🎁 premio del reto, cortesía, pausa): no suma por cobrar, no vence, y al cliente NO le sale el recordatorio en su Mealtracker.</p>
      <div><label>Nota</label><input id="pg-nota" value="${escapeHtml(p?.nota || '')}"></div>
    </div>
  `, `
    ${p?.id ? `<button class="btn btn-danger mr-auto" onclick="eliminarPago('${p.id}')">Eliminar</button>` : ''}
    <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary" onclick="guardarPago('${cliente_id}', '${mes}')">Guardar</button>
  `));
};

window.guardarPago = async (cliente_id, mes) => {
  const pagado = $('#pg-pagado').checked;
  await db.pagos.upsert({
    cliente_id, mes, pagado,
    monto: Number($('#pg-monto').value) || 0,
    moneda: $('#pg-moneda').value,
    fecha_pago: pagado ? ($('#pg-fecha').value || fmt.hoy()) : null,
    metodo: $('#pg-metodo').value || null,
    nota: $('#pg-nota').value || null,
  });
  closeModal();
  toast('Guardado');
  refrescarVista('pagos');
};

window.eliminarPago = async (id) => {
  if (!confirm('¿Eliminar este registro?')) return;
  await db.pagos.remove(id);
  closeModal();
  refrescarVista('pagos');
};

// =====================================================
// VIEW: ACTIVIDADES (agenda del coach + pendientes de clientes y del coach)
// =====================================================
routes.pendientes = async () => {
  cargando();
  const mes = fmt.mesActual();
  const semana = fmt.semanaISO();
  const hoy = fmt.hoy();
  const [lista, clientes, pagosMes, segSemana, allSegs] = await Promise.all([
    db.pendientes.list(),
    db.clientes.list(),
    db.pagos.listMes(mes),
    db.seguimientos.listSemana(semana),
    db.seguimientos.listAll(),
  ]);
  const activos = clientes.filter(c => c.estado === 'activo');

  const pendCoach = lista.filter(p => p.para === 'coach');
  const pendClientes = lista.filter(p => p.para !== 'coach');

  // ---------- 1. Qué atender primero (agenda) ----------
  // nivel 0 = urgente (rojo) · 1 = pronto (ámbar) · 2 = normal
  const agenda = [];
  const diaHoy = new Date().getDate();

  // Pagos vencidos (día de pago pasado + días de gracia, sin pago marcado).
  // Misma convención de todo el CRM: vencido desde el día SIGUIENTE al de pago.
  activos.forEach(c => {
    if (c.sin_cobro || !c.dia_pago || c.dia_pago >= diaHoy) return;
    const p = pagosMes.find(pp => pp.cliente_id === c.id);
    if (p && (p.pagado || Number(p.monto) === 0)) return; // pagado o mes sin cobro
    if ((diaHoy - c.dia_pago) <= (c.dias_gracia || 0)) return;
    agenda.push({
      nivel: 0, icon: '💰',
      texto: `Cobrar a ${c.nombre}`,
      sub: `Venció el día ${c.dia_pago} · ${fmt.money(c.monto, c.moneda)}`,
      acciones: `<button class="btn btn-ghost btn-sm" title="Copiar recordatorio WhatsApp" onclick="copiarRecordatorioPago('${c.id}')">💬</button>
                 <button class="btn btn-dark btn-sm" onclick="marcarPagoRapido('${c.id}')">Pagado</button>`,
    });
  });

  // Pendientes abiertos vencidos o de prioridad alta (tuyos o de clientes)
  lista.filter(p => p.estado === 'abierto').forEach(p => {
    const vencido = p.fecha_limite && p.fecha_limite < hoy;
    if (!vencido && p.prioridad !== 'alta') return;
    agenda.push({
      nivel: vencido ? 0 : 1,
      icon: p.para === 'coach' ? '🧢' : '👤',
      texto: p.descripcion,
      sub: `${p.para === 'coach' ? 'Tarea tuya' : (p.clientes?.nombre || 'Cliente')}${p.fecha_limite ? ` · ${vencido ? 'venció' : 'vence'} ${fmt.fechaCorta(p.fecha_limite)}` : ''} · prioridad ${p.prioridad}`,
      check: `togglePendienteFromList('${p.id}', '${p.estado}')`,
    });
  });

  // Pagos que vencen en los próximos 7 días
  activos.forEach(c => {
    if (c.sin_cobro || !c.dia_pago) return;
    const diff = c.dia_pago - diaHoy;
    if (diff <= 0 || diff > 7) return;
    const p = pagosMes.find(pp => pp.cliente_id === c.id);
    if (p && p.pagado) return;
    agenda.push({
      nivel: 1, icon: '💵',
      texto: `Cobro próximo: ${c.nombre}`,
      sub: `En ${diff} día(s) · ${fmt.money(c.monto, c.moneda)}`,
      acciones: `<button class="btn btn-dark btn-sm" onclick="marcarPagoRapido('${c.id}')">Pagado</button>`,
    });
  });

  // Clientes en riesgo
  const riesgoIds = new Set(clientes.filter(c => helpers.enRiesgo(c, allSegs)).map(c => c.id));
  riesgoIds.forEach(id => {
    const c = clientes.find(x => x.id === id);
    agenda.push({
      nivel: 1, icon: '⚠️',
      texto: `Reactivar contacto con ${c.nombre}`,
      sub: 'Cliente en riesgo',
      acciones: `<button class="btn btn-secondary btn-sm" onclick="verCliente('${c.id}')">Abrir</button>`,
    });
  });

  // Clientes sin seguimiento esta semana (los en riesgo ya salieron arriba)
  const conSeg = new Set(segSemana.map(s => s.cliente_id));
  activos.filter(c => !conSeg.has(c.id) && !riesgoIds.has(c.id)).forEach(c => {
    const segCli = allSegs.filter(s => s.cliente_id === c.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const dias = segCli.length ? fmt.diasDesde(segCli[0].fecha) : null;
    agenda.push({
      nivel: (dias || 0) > 14 ? 1 : 2, icon: '📋',
      texto: `Hacer seguimiento a ${c.nombre}`,
      sub: dias !== null ? `Último hace ${dias} días` : 'Sin seguimientos previos',
      acciones: `<button class="btn btn-primary btn-sm" onclick="abrirNuevoSeguimiento('${c.id}')">Registrar</button>`,
    });
  });

  // Cumpleaños en los próximos 7 días
  clientes.forEach(c => {
    if (!c.fecha_nacimiento) return;
    const d = helpers.diasHastaCumple(c.fecha_nacimiento);
    if (d === null || d > 7) return;
    agenda.push({ nivel: d === 0 ? 1 : 2, icon: '🎂', texto: `Cumpleaños de ${c.nombre}`, sub: d === 0 ? '¡Hoy!' : d === 1 ? 'Mañana' : `En ${d} días` });
  });

  agenda.sort((a, b) => a.nivel - b.nivel);
  const nivelBg = ['bg-red-50', 'bg-amber-50', 'bg-white ring-1 ring-slate-100'];

  // ---------- 2. Checklists semanales "Le pediste" (última semana con pendientes por cliente) ----------
  const checklists = activos.map(c => {
    const segs = allSegs.filter(s => s.cliente_id === c.id && s.pendientes_semana).sort((a, b) => b.semana.localeCompare(a.semana));
    const s = segs[0];
    if (!s) return null;
    const items = parseChecklist(s.pendientes_semana);
    if (!items.length) return null;
    return { c, s, items, abiertos: items.filter(i => !i.done).length };
  }).filter(Boolean).sort((a, b) => b.abiertos - a.abiertos);

  // ---------- 3. Lista de pendientes de clientes (con filtro) ----------
  let f = pendClientes;
  if (_pendientesFilter === 'general') f = pendClientes.filter(p => p.scope === 'general');
  else if (_pendientesFilter === 'semana') f = pendClientes.filter(p => p.scope === 'semana');
  else if (_pendientesFilter === 'abiertos') f = pendClientes.filter(p => p.estado === 'abierto');
  else if (_pendientesFilter === 'completados') f = pendClientes.filter(p => p.estado === 'completado');

  const pendRow = (p, conAvatar = true) => `
    <div class="flex items-center gap-3 py-2.5 px-2 hover:bg-slate-50 rounded-lg">
      <input type="checkbox" ${p.estado === 'completado' ? 'checked' : ''} class="rounded" onchange="togglePendienteFromList('${p.id}', '${p.estado}')">
      ${conAvatar ? helpers.avatar(p.clientes?.nombre || '?', 9) : ''}
      <div class="flex-1 min-w-0">
        <div class="font-medium text-sm ${p.estado === 'completado' ? 'line-through text-slate-400' : 'text-slate-900'}">${escapeHtml(p.descripcion)}</div>
        <div class="text-xs text-slate-500 mt-0.5">
          ${p.clientes?.nombre ? escapeHtml(p.clientes.nombre) + ' · ' : ''}${p.scope === 'semana' ? '<span class="text-violet-600 font-semibold">Semanal</span>' : '<span class="text-emerald-600 font-semibold">📌 General</span>'}
          ${p.fecha_limite ? ' · vence ' + fmt.fechaCorta(p.fecha_limite) : ''}
          ${p.estado === 'completado' && p.completado_en ? ' · ✓ ' + fmt.fechaCorta(p.completado_en) : ''}
        </div>
      </div>
      <span class="tag ${p.prioridad === 'alta' ? 'tag-red' : p.prioridad === 'baja' ? 'tag-gray' : 'tag-yellow'}">${p.prioridad}</span>
      ${p.scope === 'semana' && p.estado === 'abierto' ? `<button class="btn btn-ghost btn-sm" title="Hacer general" onclick="hacerGeneral('${p.id}')">📌</button>` : ''}
      <button class="btn btn-ghost btn-sm" onclick="editarPendiente('${p.id}')">✎</button>
      <button class="btn btn-ghost btn-sm" onclick="eliminarPendiente('${p.id}')">✕</button>
    </div>`;

  view.innerHTML = `
    <div class="flex items-baseline justify-between flex-wrap gap-3 mb-5">
      <div>
        <h2 class="text-2xl font-bold text-slate-900">Panel de actividades</h2>
        <p class="text-sm text-slate-500">Qué atender primero, tus pendientes y los de tus clientes</p>
      </div>
      <button class="btn btn-primary" onclick="nuevoPendiente()">+ Nuevo pendiente</button>
    </div>

    <!-- QUÉ ATENDER PRIMERO -->
    <div class="card mb-6">
      <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h3 class="font-bold text-slate-900 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-red-500"></span>🎯 Qué atender primero</h3>
        <span class="tag ${agenda.some(a => a.nivel === 0) ? 'tag-red' : agenda.length ? 'tag-yellow' : 'tag-green'}">${agenda.length}</span>
      </div>
      ${agenda.length === 0
        ? '<p class="text-sm text-emerald-700 bg-emerald-50 p-3 rounded-xl">✓ ¡Todo al día! No hay nada urgente por atender.</p>'
        : `<div class="space-y-2">
            ${agenda.slice(0, 12).map(a => `
              <div class="flex items-center gap-3 p-3 rounded-xl ${nivelBg[a.nivel]}">
                ${a.check ? `<input type="checkbox" class="rounded" onchange="${a.check}">` : `<span class="text-lg flex-shrink-0">${a.icon}</span>`}
                <div class="flex-1 min-w-0">
                  <div class="font-medium text-sm text-slate-900">${a.check ? a.icon + ' ' : ''}${escapeHtml(a.texto)}</div>
                  <div class="text-xs text-slate-500">${escapeHtml(a.sub)}</div>
                </div>
                <div class="flex gap-1 flex-shrink-0">${a.acciones || ''}</div>
              </div>`).join('')}
            ${agenda.length > 12 ? `<p class="text-xs text-slate-500 text-center pt-1">+ ${agenda.length - 12} más</p>` : ''}
          </div>`}
    </div>

    <!-- PENDIENTES: CLIENTES vs COACH -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
      <div class="card">
        <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 class="font-bold text-slate-900 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-violet-500"></span>👥 Pendientes de tus clientes</h3>
          <span class="tag tag-violet">${pendClientes.filter(p => p.estado === 'abierto').length} abiertos</span>
        </div>
        <div class="flex gap-2 overflow-x-auto pb-2 mb-2 scrollbar-thin">
          <button class="chip ${_pendientesFilter === 'todos' ? 'active' : ''}" onclick="filtrarPend('todos')">Todos · ${pendClientes.length}</button>
          <button class="chip ${_pendientesFilter === 'abiertos' ? 'active' : ''}" onclick="filtrarPend('abiertos')">📌 Abiertos · ${pendClientes.filter(p => p.estado === 'abierto').length}</button>
          <button class="chip ${_pendientesFilter === 'general' ? 'active' : ''}" onclick="filtrarPend('general')">🌿 Generales · ${pendClientes.filter(p => p.scope === 'general').length}</button>
          <button class="chip ${_pendientesFilter === 'semana' ? 'active' : ''}" onclick="filtrarPend('semana')">📅 Semanales · ${pendClientes.filter(p => p.scope === 'semana').length}</button>
          <button class="chip ${_pendientesFilter === 'completados' ? 'active' : ''}" onclick="filtrarPend('completados')">✓ Hechos · ${pendClientes.filter(p => p.estado === 'completado').length}</button>
        </div>
        ${f.length === 0
          ? `<div class="text-sm text-slate-500 text-center py-6">No hay pendientes de clientes en este filtro.<br><span class="text-xs">Créalos con "+ Nuevo pendiente" o desde la ficha del cliente.</span></div>`
          : `<div class="divide-y divide-slate-100">${f.map(p => pendRow(p)).join('')}</div>`}
      </div>

      <div class="card">
        <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 class="font-bold text-slate-900 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-emerald-600"></span>🧢 Pendientes del coach (tuyos)</h3>
          <button class="btn btn-secondary btn-sm" onclick="nuevoPendiente(null, 'coach')">+ Tarea mía</button>
        </div>
        ${pendCoach.length === 0
          ? `<div class="text-sm text-slate-500 text-center py-6">Sin tareas tuyas.<br><span class="text-xs">Ej: "preparar rutina de Juan", "renovar plan de X", "publicar contenido"…</span></div>`
          : `<div class="divide-y divide-slate-100">
              ${pendCoach.filter(p => p.estado === 'abierto').map(p => pendRow(p, false)).join('')}
              ${pendCoach.filter(p => p.estado === 'completado').map(p => pendRow(p, false)).join('')}
            </div>`}
      </div>
    </div>

    <!-- CHECKLISTS SEMANALES GLOBALES -->
    <div class="card">
      <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h3 class="font-bold text-slate-900 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-amber-500"></span>✅ Lo que le pediste a cada cliente (checklist semanal)</h3>
        <span class="tag tag-yellow">${checklists.reduce((s, ch) => s + ch.abiertos, 0)} sin completar</span>
      </div>
      ${checklists.length === 0
        ? '<p class="text-sm text-slate-500 text-center py-6">Ningún cliente tiene checklist semanal. Se crean al escribir "Pendientes que le pediste" en el seguimiento de la semana.</p>'
        : `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            ${checklists.map(({ c, s, items, abiertos }) => `
              <div class="bg-amber-50 rounded-xl p-3 ${abiertos === 0 ? 'opacity-60' : ''}">
                <div class="flex items-center gap-2 mb-2">
                  ${helpers.avatar(c.nombre, 8)}
                  <div class="flex-1 min-w-0">
                    <div class="font-bold text-sm text-slate-900 truncate">${escapeHtml(c.nombre)}</div>
                    <div class="text-xs text-slate-500">${fmt.labelSemana(s.semana)} · ${fmt.fechaCorta(s.fecha)}</div>
                  </div>
                  <button class="btn btn-ghost btn-sm" title="Abrir la semana" onclick="editarSeguimiento('${s.id}')">✎</button>
                </div>
                ${checklistHtml(s.pendientes_semana, s.id)}
              </div>`).join('')}
          </div>`}
    </div>
  `;
};

window.filtrarPend = (f) => { _pendientesFilter = f; routes.pendientes(); };

window.togglePendienteFromList = async (id, estado) => {
  await db.pendientes.toggle(id, estado);
  rerenderView();
};

window.hacerGeneral = async (id) => {
  await db.pendientes.hacerGeneral(id);
  toast('Promovido a general');
  rerenderView();
};

// Campos compartidos del formulario de pendiente (nuevo y editar)
function pendienteFormHtml(p, opcionesClientes) {
  const para = p.para || 'cliente';
  return `
    <div class="space-y-3">
      <div class="grid grid-cols-2 gap-3">
        <div><label>Para quién</label>
          <select id="pn-para">
            <option value="cliente" ${para === 'cliente' ? 'selected' : ''}>👥 Cliente (le pediste algo)</option>
            <option value="coach" ${para === 'coach' ? 'selected' : ''}>🧢 Coach (tarea tuya)</option>
          </select>
        </div>
        <div><label>Cliente</label>
          <select id="pn-cliente"><option value="">— sin cliente —</option>${opcionesClientes}</select>
          <p class="text-xs text-slate-500 mt-1">Opcional si es tarea tuya.</p>
        </div>
      </div>
      <div><label>Descripción *</label><input id="pn-desc" placeholder="Qué hay que hacer…" value="${escapeHtml(p.descripcion || '')}"></div>
      <div class="grid grid-cols-3 gap-3">
        <div><label>Tipo</label><select id="pn-scope"><option value="general" ${(p.scope || 'general') === 'general' ? 'selected' : ''}>📌 General</option><option value="semana" ${p.scope === 'semana' ? 'selected' : ''}>📅 Semanal</option></select></div>
        <div><label>Prioridad</label><select id="pn-prio">${['baja','media','alta'].map(o => `<option ${(p.prioridad || 'media') === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
        <div><label>Vence</label><input id="pn-fecha" type="date" value="${p.fecha_limite || ''}"></div>
      </div>
    </div>`;
}

function leerPendienteForm() {
  const para = $('#pn-para').value;
  const cliente_id = $('#pn-cliente').value || null;
  const descripcion = $('#pn-desc').value.trim();
  if (!descripcion) { toast('Falta la descripción'); return null; }
  if (para === 'cliente' && !cliente_id) { toast('Elige el cliente (o márcalo como tarea del coach)'); return null; }
  return {
    para, cliente_id, descripcion,
    scope: $('#pn-scope').value,
    prioridad: $('#pn-prio').value,
    fecha_limite: $('#pn-fecha').value || null,
  };
}

window.nuevoPendiente = async (clienteId = null, para = 'cliente') => {
  const clientes = await db.clientes.list();
  const opciones = clientes.map(c => `<option value="${c.id}" ${clienteId === c.id ? 'selected' : ''}>${escapeHtml(c.nombre)}</option>`).join('');
  openModal(modalShell('Nuevo pendiente', pendienteFormHtml({ para }, opciones), `
    <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary" onclick="guardarPendiente()">Guardar</button>
  `));
};

window.guardarPendiente = async () => {
  const row = leerPendienteForm();
  if (!row) return;
  await db.pendientes.insert({ ...row, estado: 'abierto' });
  closeModal();
  toast('Guardado');
  refrescarVista('pendientes');
};

window.editarPendiente = async (id) => {
  const { data: p } = await sb.from('pendientes').select('*').eq('id', id).single();
  const clientes = await db.clientes.list();
  const opciones = clientes.map(c => `<option value="${c.id}" ${p.cliente_id === c.id ? 'selected' : ''}>${escapeHtml(c.nombre)}</option>`).join('');
  openModal(modalShell('Editar pendiente', pendienteFormHtml(p, opciones), `
    <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary" onclick="actualizarPendiente('${id}')">Guardar</button>
  `));
};

window.actualizarPendiente = async (id) => {
  const row = leerPendienteForm();
  if (!row) return;
  await db.pendientes.update(id, row);
  closeModal();
  toast('Actualizado');
  rerenderView();
};

window.eliminarPendiente = async (id) => {
  if (!confirm('¿Eliminar?')) return;
  await db.pendientes.remove(id);
  rerenderView();
};

// =====================================================
// VIEW: CLIENTES
// =====================================================
// Misma estrategia anti-parpadeo que Seguimiento: con caché se pinta al
// instante y la data fresca re-pinta solo si algo cambió.
let _cliDataCache = null;
// =====================================================
// 📲 APP EN PANTALLA DE INICIO — listado global (vista Clientes)
// La app del cliente marca data.pwa_installed_at la primera vez que se abre
// instalada (Agregar a inicio); aquí se cruza esa señal con los clientes del
// CRM para ver de un vistazo quién ya la tiene y a quién recordárselo.
// =====================================================
let _pwaInstallCache = null; // { rows, at } — caché corto para no re-pedir en cada re-render

async function fetchInstalacionesMT() {
  if (_pwaInstallCache && Date.now() - _pwaInstallCache.at < 60000) return _pwaInstallCache.rows;
  let filas = null;
  // Modo seguro (API de coach): action=list ya incluye pwa_installed_at/push_enabled_at
  if (mtApiBase()) {
    const res = await mtApiGet('/api/coach-data?action=list');
    if (res && Array.isArray(res.clients)) {
      filas = res.clients.map(c => ({ name: c.name, recorrido: c.recorrido_at || null, pwa: c.pwa_installed_at || null, push: c.push_enabled_at || null, nueva: c.app_nueva_at || null, pwaNueva: c.pwa_nueva_at || null, abreEn: c.abre_en || null, abreEnAt: c.abre_en_at || null, vista: c.vista_app || null }));
    }
  }
  // Modo directo (anon key)
  if (!filas) {
    const mt = mtClient();
    if (mt) {
      const { data } = await mt.from('user_data').select('name,recorrido:data->recorrido_at,pwa:data->pwa_installed_at,push:data->push_enabled_at,nueva:data->app_nueva_at,pwaNueva:data->pwa_nueva_at,abreEn:data->abre_en,abreEnAt:data->abre_en_at');
      if (Array.isArray(data)) filas = data.map(r => ({ name: r.name, recorrido: r.recorrido || null, pwa: r.pwa || null, push: r.push || null, nueva: r.nueva || null, pwaNueva: r.pwaNueva || null, abreEn: r.abreEn || null, abreEnAt: r.abreEnAt || null }));
    }
  }
  if (!filas) return null;
  // Un cliente puede tener varias sesiones/dispositivos con el mismo nombre:
  // basta con que UNA haya marcado la instalación. Se conserva la fecha más antigua.
  const porNombre = new Map();
  for (const f of filas) {
    const n = normalizeName(f.name || '');
    if (!n) continue;
    const prev = porNombre.get(n);
    if (!prev) { porNombre.set(n, { recorrido: f.recorrido || null, pwa: f.pwa, push: f.push, nueva: f.nueva, pwaNueva: f.pwaNueva, abreEn: f.abreEn, abreEnAt: f.abreEnAt, vista: f.vista || null }); continue; }
    // El recorrido: basta con que UN dispositivo lo haya visto (la fecha más antigua).
    if (f.recorrido && (!prev.recorrido || String(f.recorrido) < String(prev.recorrido))) prev.recorrido = f.recorrido;
    // La vista de la app: la elegida más recientemente en cualquiera de sus dispositivos.
    if (f.vista && (!prev.vista || String(f.vista.desde || '') > String(prev.vista.desde || ''))) prev.vista = f.vista;
    // Cómo la abre: la señal MÁS RECIENTE de cualquiera de sus dispositivos.
    if (f.abreEnAt && (!prev.abreEnAt || String(f.abreEnAt) > String(prev.abreEnAt))) { prev.abreEn = f.abreEn; prev.abreEnAt = f.abreEnAt; }
    if (f.nueva && (!prev.nueva || String(f.nueva) < String(prev.nueva))) prev.nueva = f.nueva;
    if (f.pwaNueva && (!prev.pwaNueva || String(f.pwaNueva) < String(prev.pwaNueva))) prev.pwaNueva = f.pwaNueva;
    if (f.pwa && (!prev.pwa || String(f.pwa) < String(prev.pwa))) prev.pwa = f.pwa;
    if (f.push && (!prev.push || String(f.push) < String(prev.push))) prev.push = f.push;
  }
  _pwaInstallCache = { rows: porNombre, at: Date.now() };
  return porNombre;
}

async function cargarPanelInstalaciones(clientes) {
  const el = $('#cli-pwa-panel');
  if (!el) return;
  if (!mtConfigured()) {
    el.innerHTML = '<div class="text-xs text-amber-600">Configura la conexión al Mealtracker en Ajustes para ver quién tiene la app instalada.</div>';
    return;
  }
  const mapa = await fetchInstalacionesMT();
  const el2 = $('#cli-pwa-panel'); // la vista pudo re-renderizarse mientras cargaba
  if (!el2) return;
  if (!mapa) {
    el2.innerHTML = '<div class="text-xs text-amber-600">No se pudo consultar el Mealtracker (revisa la conexión en Ajustes).</div>';
    return;
  }
  const conApp = [], sinApp = [], enNueva = [], sinMudar = [];
  // La cuenta de la APP NUEVA (entrenaconmetodoapp): instalada en la pantalla
  // de inicio desde ahí / la abrió pero no la instaló / sigue en la vieja.
  const nuevaInstalada = [], nuevaSinInstalar = [];
  // El recorrido guiado de la app: quién ya lo vio (lo reporta la app al terminarlo).
  const conRecorrido = [], sinRecorrido = [];
  // La abren en el NAVEGADOR (su última apertura no fue desde el ícono): a
  // estos hay que recordarles instalarla; en su Dash ya les sale la tarjeta.
  const enNavegador = [];
  for (const c of clientes) {
    const d = mapa.get(normalizeName(c.nombre || ''));
    if (d && d.abreEn === 'navegador') enNavegador.push({ c, f: d.abreEnAt });
    if (d && d.pwa) conApp.push({ c, pwa: d.pwa, push: d.push, nueva: d.nueva, pwaNueva: d.pwaNueva });
    else sinApp.push(c);
    if (d && d.nueva) enNueva.push(c); else sinMudar.push(c);
    if (d && d.recorrido) conRecorrido.push({ c, f: /^\d{4}-/.test(String(d.recorrido)) ? d.recorrido : null }); else sinRecorrido.push(c);
    if (d && d.pwaNueva) nuevaInstalada.push({ c, f: d.pwaNueva, push: d.push });
    else if (d && d.nueva) nuevaSinInstalar.push({ c, f: d.nueva });
  }
  conApp.sort((a, b) => String(b.pwa).localeCompare(String(a.pwa)));
  nuevaInstalada.sort((a, b) => String(b.f).localeCompare(String(a.f)));
  const nombres = (l) => l.map(x => `<span class="cursor-pointer hover:underline" onclick="verCliente('${(x.c || x).id}')">${escapeHtml((x.c || x).nombre)}</span>`).join(' · ');
  // La CUENTA de la app (correo + contraseña, clientes.app_clave_hash): quién
  // ya la activó, quién no, y a quién le falta el correo en su ficha (sin
  // correo no puede activarla).
  const conClave = clientes.filter(c => c.app_clave_hash);
  const sinClave = clientes.filter(c => !c.app_clave_hash && (c.email || '').trim());
  const sinCorreo = clientes.filter(c => !c.app_clave_hash && !(c.email || '').trim());
  el2.innerHTML = `
    <div data-cuenta-app-panel class="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3 mb-3">
      <div class="text-sm font-bold text-slate-800">🔐 Cuenta de la app (correo + contraseña):
        <span data-cuenta-con-clave class="text-emerald-700">${conClave.length} de ${clientes.length}</span></div>
      ${conClave.length ? `<div class="text-xs text-slate-600 mt-1"><span class="font-semibold">Ya la activaron (${conClave.length}):</span> ${nombres(conClave)}</div>` : ''}
      ${sinClave.length ? `<div data-cuenta-sin-clave class="text-xs text-slate-600 mt-1"><span class="font-semibold">Aún sin contraseña (${sinClave.length}):</span> ${nombres(sinClave)}<div class="opacity-80">Les sale al abrir la app; si la saltan, vuelve a salir la próxima vez.</div></div>` : ''}
      ${sinCorreo.length ? `<div data-cuenta-sin-correo class="text-xs rounded-lg px-2 py-1.5 mt-1" style="background:#fef3c7;color:#92400e"><span class="font-semibold">Sin correo en su ficha (${sinCorreo.length}), no pueden activarla:</span> ${nombres(sinCorreo)}</div>` : ''}
    </div>
    <div data-app-nueva-panel class="rounded-xl border border-blue-100 bg-blue-50/50 p-3 mb-3">
      <div class="text-sm font-bold text-slate-800">✨ App nueva (entrenaconmetodoapp) en su pantalla de inicio:
        <span data-cuenta-app-nueva class="text-blue-700">${nuevaInstalada.length} de ${clientes.length}</span></div>
      ${nuevaInstalada.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 mt-2">
        ${nuevaInstalada.map(({ c, f, push }) => `
          <div class="flex items-center gap-2 text-xs bg-white border border-blue-100 rounded-lg px-2 py-1.5 cursor-pointer" onclick="verCliente('${c.id}')" title="La abrió instalada desde la dirección nueva el ${fmt.fecha(String(f).slice(0, 10))}">
            <span class="flex-1 min-w-0 font-medium text-slate-700 truncate">📲 ${escapeHtml(c.nombre)}</span>
            <span class="text-slate-400 flex-shrink-0">${fmt.fechaCorta(String(f).slice(0, 10))}</span>
            ${push ? '<span class="flex-shrink-0" title="Recordatorios push activados">🔔</span>' : '<span class="flex-shrink-0 opacity-40" title="Sin recordatorios push">🔕</span>'}
          </div>`).join('')}
      </div>` : ''}
      ${enNavegador.length ? `<div data-app-en-navegador class="text-xs rounded-lg px-2 py-1.5 mt-2" style="background:#fef3c7;color:#92400e"><span class="font-semibold">🌐 La abren en el navegador, no desde su ícono (${enNavegador.length}):</span> ${enNavegador.sort((a, b) => String(b.f).localeCompare(String(a.f))).map(({ c, f }) => `<span class="cursor-pointer hover:underline" onclick="verCliente('${c.id}')">${escapeHtml(c.nombre)}</span> <span class="opacity-70">(${f ? fmt.fechaCorta(String(f).slice(0, 10)) : '—'})</span>`).join(' · ')}<div class="mt-1 opacity-80">A ellos les sale «Instala la app» en su Dash. Si siguen aquí, escríbeles: menú del navegador → Instalar.</div></div>` : ''}
      ${nuevaSinInstalar.length ? `<div data-app-nueva-sin-instalar class="text-xs text-slate-600 mt-2"><span class="font-semibold">Abrieron la app nueva pero aún no la instalan (${nuevaSinInstalar.length}):</span> ${nombres(nuevaSinInstalar)}</div>` : ''}
      ${sinMudar.length ? `<div data-app-vieja class="text-xs text-slate-500 mt-1"><span class="font-semibold">Siguen en la app vieja (${sinMudar.length}):</span> ${nombres(sinMudar)}</div>` : ''}
      <div class="text-[11px] text-slate-400 mt-2">Se actualiza solo: cada cliente cuenta en cuanto abre la app nueva desde su pantalla de inicio (quien ya la tenía instalada, al abrirla la próxima vez).</div>
    </div>
    <div data-recorrido-panel class="rounded-xl border border-violet-100 bg-violet-50/40 p-3 mb-3">
      <div class="text-sm font-bold text-slate-800">🧭 Recorrido guiado de la app:
        <span data-recorrido-visto class="text-violet-700">${conRecorrido.length} de ${clientes.length}</span> lo vieron</div>
      ${conRecorrido.length ? `<div class="text-xs text-slate-600 mt-1"><span class="font-semibold">Lo vieron (${conRecorrido.length}):</span> ${conRecorrido.map(({ c, f }) => `<span class="cursor-pointer hover:underline" onclick="verCliente('${c.id}')">${escapeHtml(c.nombre)}${f ? ` <span class="text-slate-400">${fmt.fechaCorta(String(f).slice(0, 10))}</span>` : ''}</span>`).join(' · ')}</div>` : ''}
      ${sinRecorrido.length ? `<div data-recorrido-sin class="text-xs text-slate-500 mt-1"><span class="font-semibold">Aún no (${sinRecorrido.length}):</span> ${nombres(sinRecorrido)}</div>` : ''}
      <div class="text-[11px] text-slate-400 mt-2">Cuenta en cuanto el cliente termina el recorrido en su app (y la app sincroniza). Puede volver a verlo desde Configuración → Recorrido de la app.</div>
    </div>
    <div class="text-xs text-slate-500 mb-2">${conApp.length} de ${clientes.length} clientes han abierto alguna vez la app desde su pantalla de inicio (vieja o nueva).</div>
    ${conApp.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
      ${conApp.map(({ c, pwa, push, nueva }) => `
        <div class="flex items-center gap-2 text-xs bg-emerald-50/60 border border-emerald-100 rounded-lg px-2 py-1.5 cursor-pointer" onclick="verCliente('${c.id}')" title="Abrió la app instalada por primera vez el ${fmt.fecha(String(pwa).slice(0, 10))}">
          <span class="flex-1 min-w-0 font-medium text-slate-700 truncate">📲 ${escapeHtml(c.nombre)}${c.estado !== 'activo' ? ` <span class="text-slate-400 font-normal">(${c.estado})</span>` : ''}</span>
          ${nueva ? '<span class="flex-shrink-0" title="Ya se pasó a la app nueva">✨</span>' : ''}
          <span class="text-slate-400 flex-shrink-0">${fmt.fechaCorta(String(pwa).slice(0, 10))}</span>
          ${push ? '<span class="flex-shrink-0" title="También tiene los recordatorios push activados">🔔</span>' : '<span class="flex-shrink-0 opacity-40" title="Aún sin activar los recordatorios push">🔕</span>'}
        </div>`).join('')}
    </div>` : '<div class="text-xs text-slate-400">Ningún cliente ha abierto la app desde la pantalla de inicio todavía.</div>'}
    ${sinApp.length ? `<div class="text-xs text-slate-400 mt-2"><span class="font-semibold text-slate-500">Sin instalar aún:</span> ${sinApp.map(c => escapeHtml(c.nombre)).join(' · ')}</div>` : ''}
  `;
}

// Subsección abierta en Clientes. Arranca en Activos: es con quien se
// trabaja el día a día. Los otros dos siguen a un toque de distancia.
let _cliSub = 'activo';   // activo | pausa | finalizado
// Filtro «Vista compacta»: solo los que usan la app en la vista compacta.
let _cliSoloCompacta = false;
window.cliSoloCompacta = () => { _cliSoloCompacta = !_cliSoloCompacta; rerenderView(); };
// Quiénes pueden probar la vista compacta (igual que VISTA_COMPACTA_PRUEBA
// en la app, src/vistaApp.js). Al resto la app no se la muestra todavía.
const VISTA_COMPACTA_PRUEBA = ['mauro moron'];
// Ya para todos (en la app, PRUEBA_TODOS de src/vistaApp.js).
const VISTA_COMPACTA_TODOS = true;
const vistaDe = (c) => { const m = _pwaInstallCache && _pwaInstallCache.rows; const d = m && m.get(normalizeName(c.nombre || '')); return (d && d.vista) || null; };
window.cliSub = (k) => { _cliSub = k; rerenderView(); };

routes.clientes = async () => {
  const renderClientes = (clientes, allSegs) => {
  const activos = clientes.filter(c => c.estado === 'activo');
  const pausa = clientes.filter(c => c.estado === 'pausa');
  const fin = clientes.filter(c => c.estado === 'finalizado');

  // Los que se pintan es la subsección elegida, no todos revueltos. Un
  // cliente en pausa o finalizado ya no aparece en Seguimiento, Nutrición
  // ni Entrenamiento: aquí es donde se le encuentra.
  const enSub = _cliSub === 'pausa' ? pausa : _cliSub === 'finalizado' ? fin : activos;
  const compactas = enSub.filter(c => (vistaDe(c) || {}).modo === 'compacta');
  const enPantalla = _cliSoloCompacta ? compactas : enSub;
  const subs = [
    ['activo', 'Activos', activos.length],
    ['pausa', 'En pausa', pausa.length],
    ['finalizado', 'Finalizados', fin.length],
  ];
  const vacio = {
    activo: 'No tienes clientes activos ahora mismo.',
    pausa: 'Nadie en pausa.',
    finalizado: 'Todavía no has finalizado con nadie.',
  }[_cliSub];

  function calcAdh(c) {
    const segs = allSegs.filter(s => s.cliente_id === c.id).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 4);
    const prom = segs.map(helpers.promedioAdh).filter(v => v !== null);
    return prom.length ? prom.reduce((a, b) => a + b, 0) / prom.length : null;
  }

  view.innerHTML = `
    <div class="flex items-baseline justify-between flex-wrap gap-3 mb-5">
      <div>
        <h2 class="text-2xl font-bold text-slate-900">Clientes</h2>
        <p class="text-sm text-slate-500">${activos.length} activos · ${pausa.length} en pausa · ${fin.length} finalizados</p>
      </div>
      <div class="flex gap-2 flex-wrap">
        <button class="btn btn-secondary" onclick="revisarEntrevistas()" title="Lee las entrevistas iniciales y propone llenar los campos vacíos de las fichas (con tu revisión antes de guardar)">🪄 Completar fichas desde entrevistas</button>
        <button class="btn btn-primary" onclick="nuevoCliente()">+ Nuevo cliente</button>
      </div>
    </div>

    <div class="card mb-5">
      <div class="font-bold text-slate-900 text-sm mb-2" title="La app del cliente lo reporta sola la primera vez que la abre instalada (Agregar a pantalla de inicio)">📲 App en pantalla de inicio</div>
      <div id="cli-pwa-panel" class="text-xs text-slate-400">Cargando…</div>
    </div>

    <div class="flex gap-2 flex-wrap mb-4">
      ${subs.map(([k, lab, n]) => `
        <button class="chip ${_cliSub === k ? 'active' : ''}" onclick="cliSub('${k}')">${lab} · ${n}</button>
      `).join('')}
      <button data-filtro-compacta class="chip ${_cliSoloCompacta ? 'active' : ''}" onclick="cliSoloCompacta()" title="Los que usan la app en la vista compacta (solo Entrenamiento, Alimentación y Más)">▦ Vista compacta · ${compactas.length}</button>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      ${enPantalla.map(c => {
        const adh = calcAdh(c);
        return `
          <div class="card card-hover cursor-pointer" onclick="verCliente('${c.id}')">
            <div class="flex items-start gap-3 mb-3">
              ${helpers.avatar(c.nombre, 12).replace('rounded-full','rounded-2xl')}
              <div class="flex-1 min-w-0">
                <div class="font-bold text-slate-900 truncate">${escapeHtml(c.nombre)}</div>
                <div class="text-xs text-slate-500 truncate">${escapeHtml(c.ciudad || c.profesion || '—')}</div>
              </div>
              <span class="status-pill ${c.estado === 'activo' ? 'status-active' : c.estado === 'pausa' ? 'status-hold' : 'status-end'}" data-estado-cliente="${c.id}"><span class="w-1.5 h-1.5 rounded-full ${c.estado === 'activo' ? 'bg-emerald-500' : c.estado === 'pausa' ? 'bg-orange-500' : 'bg-slate-500'}"></span>${c.estado}</span>
            </div>
            <div class="space-y-1.5 text-sm">
              <div class="flex justify-between"><span class="text-slate-500">Mensualidad</span><span class="font-medium">${fmt.money(c.monto, c.moneda)}</span></div>
              <div class="flex justify-between"><span class="text-slate-500">Día pago</span><span class="font-medium">${c.dia_pago || '—'}</span></div>
              <div class="flex justify-between"><span class="text-slate-500">Adherencia</span><span class="font-medium ${adh === null ? 'text-slate-400' : adh >= 7.5 ? 'text-emerald-600' : adh >= 5 ? 'text-amber-600' : 'text-red-600'}">${adh === null ? '—' : adh.toFixed(1) + '/10'}</span></div>
              <div class="flex justify-between"><span class="text-slate-500">Inicio</span><span class="font-medium">${c.fecha_inicio ? fmt.fechaCorta(c.fecha_inicio) : '—'}</span></div>
              <div class="flex justify-between"><span class="text-slate-500">Canal</span><span class="font-medium capitalize">${c.canal_adquisicion || '—'}</span></div>
              ${(() => {
                const e = typeof jnEtapaNombre === 'function' ? jnEtapaNombre(c) : '—';
                return `<div class="flex justify-between" title="En qué etapa del Journey va"><span class="text-slate-500">Journey</span><span class="font-medium">${e}</span></div>`;
              })()}
              <div class="flex justify-between" data-caps-cell="${c.id}" title="Cápsulas informativas abiertas — abre la ficha para ver cuáles"></div>
              <div class="flex justify-between" data-vista-cell="${c.id}" title="Cómo ve la app: completa o compacta (y desde cuándo)">${celdaVista(c)}</div>
            </div>
            ${(c.tags && c.tags.length) ? `<div class="mt-3 pt-3 border-t border-slate-100">${c.tags.map(t => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
          </div>
        `;
      }).join('')}
      ${enPantalla.length === 0 ? `<div class="col-span-3 card text-center text-slate-500 py-10">${
        clientes.length === 0
          ? 'Aún no hay clientes. <button class="text-emerald-600 font-semibold" onclick="nuevoCliente()">+ Crear el primero</button>'
          : escapeHtml(vacio)
      }</div>` : ''}
    </div>
  `;
  cargarPanelInstalaciones(enPantalla).then(() => {
    // Con lo que trajo la app: la vista de cada uno y el número del filtro.
    enPantalla.forEach(c => { const el = document.querySelector(`[data-vista-cell="${c.id}"]`); if (el) el.innerHTML = celdaVista(c); });
    const chip = document.querySelector('[data-filtro-compacta]');
    if (chip) chip.textContent = `▦ Vista compacta · ${enSub.filter(c => (vistaDe(c) || {}).modo === 'compacta').length}`;
  });
  pintarCapsulasEnCards(enPantalla);
  };

  if (_cliDataCache) {
    renderClientes(_cliDataCache.clientes, _cliDataCache.allSegs);
  } else {
    cargando();
  }
  const [clientes, allSegs] = await Promise.all([db.clientes.list(), db.seguimientos.listAll()]);
  const firma = JSON.stringify([clientes, allSegs]);
  const igual = _cliDataCache && _cliDataCache.firma === firma;
  _cliDataCache = { clientes, allSegs, firma };
  if (!igual) renderClientes(clientes, allSegs);
};

// La fila «App» de la tarjeta del cliente: completa o compacta, y desde cuándo.
function celdaVista(c) {
  const v = vistaDe(c);
  if (!v) return '<span class="text-slate-500">App</span><span class="font-medium text-slate-400">—</span>';
  const desde = v.desde ? fmt.fechaCorta(String(v.desde).slice(0, 10)) : '';
  return v.modo === 'compacta'
    ? `<span class="text-slate-500">App</span><span class="font-medium" style="color:#2D62B0" data-vista="compacta">▦ Compacta${desde ? ` · ${desde}` : ''}</span>`
    : `<span class="text-slate-500">App</span><span class="font-medium text-slate-600" data-vista="completa">Completa</span>`;
}

function clienteForm(c = {}) {
  // Objetivo guardado como texto → qué chips van marcados y qué queda como "otro"
  const objPartes = (c.objetivo || '').split(/[,;·|]/).map(s => s.trim()).filter(Boolean);
  const objSel = objPartes.map(normalizeName);
  const objOtros = objPartes.filter(p => !OBJETIVOS_TAGS.some(([, t]) => normalizeName(t) === normalizeName(p))).join(', ');
  return `
    <div class="space-y-5">
      <!-- 1. IDENTIDAD -->
      <div class="sec sec-slate">
        <div class="sec-title">1 · 👤 Identidad</div>
        <div class="grid grid-cols-2 gap-3">
          <div class="col-span-2"><label>Nombre *</label><input id="cl-nombre" value="${escapeHtml(c.nombre || '')}" required></div>
          <div class="col-span-2"><label>Cómo le digo <span class="text-slate-400 font-normal">(sale en los diálogos de WhatsApp)</span></label><input id="cl-trato" placeholder="Ej.: Andre, Juanse… (vacío = su primer nombre)" value="${escapeHtml(c.trato || '')}"></div>
          <div><label>Fecha de nacimiento</label><input id="cl-nac" type="date" value="${c.fecha_nacimiento || ''}" onchange="actualizarCalcVivo()"></div>
          <div><label>Sexo</label>
            <select id="cl-sexo" onchange="actualizarCalcVivo()">
              <option value="">—</option>
              ${['M','F','otro'].map(o => `<option ${c.sexo === o ? 'selected' : ''}>${o}</option>`).join('')}
            </select>
          </div>
          <div><label>Correo</label><input id="cl-email" type="email" placeholder="cliente@correo.com" value="${escapeHtml(c.email || '')}"></div>
          <div><label>Teléfono / WhatsApp</label><input id="cl-tel" placeholder="+57 300 000 0000" value="${escapeHtml(c.telefono || '')}"></div>
          <div><label>Ciudad</label><input id="cl-ciudad" value="${escapeHtml(c.ciudad || '')}"></div>
        </div>
      </div>

      <!-- 2. OBJETIVO Y FASE -->
      <div class="sec sec-olive">
        <div class="sec-title">2 · 🎯 Objetivo y fase</div>
        <div class="grid grid-cols-2 gap-3">
          <div class="col-span-2">
            <label>Objetivos (marca los que apliquen)</label>
            <div class="flex gap-1.5 flex-wrap" id="cl-obj-tags">
              ${OBJETIVOS_TAGS.map(([emoji, t]) => `
                <label class="obj-chip">
                  <input type="checkbox" value="${t}" class="hidden" ${objSel.includes(normalizeName(t)) ? 'checked' : ''}>
                  <span>${emoji} ${t}</span>
                </label>`).join('')}
            </div>
            <input id="cl-obj-otro" class="mt-2" placeholder="Otro objetivo (opcional, texto libre)…" value="${escapeHtml(objOtros)}">
          </div>
          <div class="col-span-2">
            <label>Meta específica</label>
            <textarea id="cl-meta" rows="2" placeholder="Se llena sola con 🧮 Recalcular (sección 5). Puedes editarla a mano.">${escapeHtml(c.meta_especifica || '')}</textarea>
            <p class="text-xs text-slate-500 mt-1">🧮 Al recalcular la meta nutricional diaria, este campo se actualiza solo (y sigue siendo editable).</p>
          </div>
        </div>
      </div>

      <!-- 3. COMPOSICIÓN CORPORAL -->
      <div class="sec sec-blue">
        <div class="sec-title">3 · 🧬 Composición corporal</div>
        <div class="grid grid-cols-2 gap-3">
          <div><label>Estatura (cm)</label><input id="cl-alt" type="number" min="120" max="230" value="${c.estatura_cm || ''}" oninput="actualizarCalcVivo()"></div>
        </div>
        <p class="text-xs text-slate-500 mt-2">📏 Las mediciones (peso, %grasa) se registran desde el perfil del cliente o desde el seguimiento semanal. Las demás variables (masa muscular, agua corporal, masa ósea) se estiman automáticamente.</p>
      </div>

      <!-- 4. NIVEL DE ACTIVIDAD -->
      <div class="sec sec-teal">
        <div class="sec-title">4 · 🏃 Nivel de actividad</div>
        <div class="grid grid-cols-2 gap-3">
          <div class="col-span-2">
            <label>Nivel de actividad (factor PAL)</label>
            <div class="flex items-center gap-2">
              <select id="cl-nivel-sel" class="flex-1" onchange="actualizarCalcVivo()">
                <option value="">—</option>
                ${Object.entries(PAL_MAP).map(([k, v]) => `<option value="${k}" ${c.nivel_actividad === k ? 'selected' : ''}>${k.replace('_', ' ')} · PAL ${v}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-secondary btn-sm whitespace-nowrap" onclick="abrirEncuestaActividad()" title="5 preguntas rápidas que estiman el nivel por ti">📋 Estimarlo con encuesta</button>
            </div>
            <p class="text-xs text-slate-500 mt-1">Elígelo directo si ya lo conoces, o usa la encuesta (fuerza, cardio, trabajo, pasos, deporte) para estimarlo. Factores PAL de FAO/OMS: 1.2 sedentario → 1.9 muy activo.</p>
          </div>
          <div class="col-span-2"><label>Lugar de entreno</label>
            <select id="cl-lugar">
              <option value="">—</option>
              ${['casa','gym_comercial','parque','aire_libre','mixto'].map(o => `<option value="${o}" ${c.lugar_entreno === o ? 'selected' : ''}>${o.replace('_',' ')}</option>`).join('')}
            </select>
          </div>
          <div><label>Días de fuerza / semana</label><input id="cl-dias-ent" type="number" min="0" max="7" placeholder="5" value="${c.dias_entreno_cantidad ?? ''}"></div>
          <div class="col-span-2">
            <label>Qué días hace fuerza</label>
            <div class="flex gap-1.5 flex-wrap" id="cl-dias-sem">
              ${DIAS_SEMANA.map(d => `
                <label class="day-chip">
                  <input type="checkbox" value="${d}" class="hidden" ${(c.dias_entreno || []).includes(d) ? 'checked' : ''}>
                  <span>${d}</span>
                </label>`).join('')}
            </div>
            <p class="text-xs text-slate-500 mt-1">La fuerza es estructurada: va con días fijos. El seguimiento semanal compara contra esta meta.</p>
          </div>
          <div class="col-span-2"><label>Actividades complementarias (variadas, sin meta fija)</label>
            <input id="cl-acts-comp" placeholder="Ej: correr, tenis, natación, fútbol…" value="${escapeHtml(c.actividades_complementarias || '')}">
            <p class="text-xs text-slate-500 mt-1">No llevan calendario ni meta: cada día que las haga suma puntos al score de entreno (máx +10). Son un complemento, no un compromiso.</p>
          </div>
        </div>
      </div>

      <!-- 5. META NUTRICIONAL -->
      <div class="sec sec-emerald">
        <div class="sec-title">5 · 🥗 Meta nutricional</div>
        <div class="grid grid-cols-2 gap-3">
          <div><label>Peso actual (kg)</label>
            <input id="cl-peso-calc" type="number" step="0.1" min="30" max="250" oninput="actualizarCalcVivo()">
            <p class="text-xs text-slate-500 mt-1">Se precarga de la última medición; edítalo si cambió</p>
          </div>
          <div><label>% grasa corporal (opcional)</label>
            <input id="cl-grasa-corp-calc" type="number" step="0.1" min="3" max="60" oninput="actualizarCalcVivo()">
            <p class="text-xs text-slate-500 mt-1">Con él uso Katch-McArdle (más preciso); sin él, Mifflin-St Jeor</p>
          </div>
          <div id="calc-ultima-med" class="col-span-2 text-xs text-slate-500"></div>
          <div class="col-span-2 bg-white rounded-xl px-3 py-2 ring-1 ring-slate-100">
            ${tablaGrasaHtml()}
          </div>
          <div><label>Objetivo calórico</label>
            <select id="cl-objk" onchange="metaAjusteCero('cl-ajuste-kcal'); actualizarCalcVivo()">
              <option value="">—</option>
              ${OBJETIVOS_KCAL.map(o => `<option value="${o.key}" ${c.objetivo_calorico === o.key ? 'selected' : ''}>${o.label}</option>`).join('')}
            </select>
            <p class="text-xs text-slate-500 mt-1">Elígelo VIENDO el TDEE del panel de abajo — cada % se aplica sobre ese gasto</p>
          </div>
          <div><label>Proteína (g/kg de peso)</label>
            <input id="cl-prote-gkg" type="number" step="0.1" min="1" max="3.5" value="${c.proteina_g_kg ?? 1.8}" oninput="actualizarCalcVivo()">
            <p class="text-xs text-slate-500 mt-1">Déficit 2.0-2.7 · recomp 1.8-2.2 · superávit 1.6-2.2</p>
          </div>
          <div><label>Grasas (% de las kcal)</label>
            <input id="cl-grasa-pct" type="number" step="1" min="15" max="40" value="${c.grasa_pct_kcal ?? 25}" oninput="actualizarCalcVivo()">
            <p class="text-xs text-slate-500 mt-1">AMDR 20-35% · típico 25% · piso 0.5 g/kg</p>
          </div>
          <div class="flex items-end pb-1">
            <p class="text-xs text-slate-500">El carbohidrato no se configura: es el <strong>resto</strong> de las kcal tras proteína y grasa (es el combustible flexible del entreno).</p>
          </div>
          <input type="hidden" id="cl-ajuste-kcal" value="0"><div id="calc-live" class="col-span-2 bg-white rounded-xl p-3 ring-1 ring-emerald-200"></div>
          <details class="col-span-2 bg-emerald-50/60 rounded-xl px-3 py-2 ring-1 ring-emerald-100">
            <summary class="text-xs font-bold text-emerald-800 cursor-pointer">📚 Guía de rangos por objetivo (respaldo científico)</summary>
            <div class="mt-2 space-y-3 text-xs">
              ${[['Proteína (g por kg de peso corporal)', GUIA_MACROS.proteina], ['Grasa (% de las kcal)', GUIA_MACROS.grasa], ['Carbohidrato (referencia, no se configura)', GUIA_MACROS.carbo]].map(([titulo, filas]) => `
                <div>
                  <div class="font-bold text-slate-700 mb-1">${titulo}</div>
                  <table class="w-full">
                    ${filas.map(([caso, rango, nota]) => `<tr class="border-b border-emerald-100/70"><td class="py-1 pr-2 text-slate-600">${caso}</td><td class="py-1 pr-2 font-semibold text-emerald-800 whitespace-nowrap">${rango}</td><td class="py-1 text-slate-500">${nota}</td></tr>`).join('')}
                  </table>
                </div>`).join('')}
              <div class="font-bold text-slate-700 mt-2 mb-1">🎚️ ¿Cómo elegir DENTRO del rango? (no siempre el tope)</div>
              <div class="space-y-1 text-slate-600">
                <p><strong>Proteína en déficit:</strong> parte de 2.0-2.2 g/kg y súbela hacia 2.4-2.7 solo si el cliente es MAGRO (más riesgo de perder músculo), el déficit es agresivo (-20% o más), tiene mucha hambre (la proteína sacia) o es 40+. Bájala a 1.8-2.0 si su %grasa es ALTO (H >25% · M >32%): en sobrepeso, dosificar 2.7 sobre el peso total sobredosifica — la necesidad la marca la masa magra, no la grasa.</p>
                <p><strong>Grasa:</strong> 20-25% cuando entrena mucho volumen (libera kcal para carbo) o prefiere platos voluminosos; 28-35% si la comida baja en grasa no lo sacia, por preferencia cultural o señales hormonales. Nunca bajo 0.5 g/kg.</p>
                <p><strong>Carbo (se valida, no se elige):</strong> mira su g/kg en el panel en vivo contra su entreno — 3-5 g/kg moderado, 5-7 g/kg volumen alto. Si queda corto para lo que entrena: baja el % de grasa, modera la proteína o suaviza el déficit.</p>
                <p class="text-slate-500">Regla general: el rango existe para ajustarse al CLIENTE (composición, hambre, adherencia, volumen de entreno) — no para usar siempre el máximo.</p>
              </div>
              <p class="text-slate-500 mt-2">La proteína se dosifica por kg (depende de la masa corporal); la grasa por % de kcal (depende de la energía total); el cliente siempre la ve en gramos. Referencias completas en el recuadro "Bases científicas" de abajo.</p>
            </div>
          </details>
          <div class="col-span-2 bg-white rounded-xl px-3 py-2.5 ring-1 ring-emerald-100">
            <div class="text-xs font-bold text-emerald-800 mb-2">🔬 Bases científicas del cálculo — siempre a la vista</div>
            <div class="space-y-2">
              ${FORMULAS_META.map(([nombre, explicacion, formula]) => `
                <div class="text-xs border-b border-emerald-50 pb-2">
                  <div class="font-bold text-slate-700">${nombre}</div>
                  <div class="text-slate-600 mt-0.5">${explicacion}</div>
                  <div class="font-mono text-[11px] text-emerald-700 mt-0.5 bg-emerald-50/70 rounded px-1.5 py-0.5 inline-block">${formula}</div>
                </div>`).join('')}
            </div>
            <details class="mt-2">
              <summary class="text-xs text-emerald-700 cursor-pointer font-semibold">📖 Referencias bibliográficas completas (${BIBLIOGRAFIA_META.length})</summary>
              <ol class="mt-1.5 space-y-1 list-decimal list-inside">
                ${BIBLIOGRAFIA_META.map(ref => `<li class="text-[11px] text-slate-500">${ref}</li>`).join('')}
              </ol>
            </details>
          </div>
          <div class="col-span-2 bg-white rounded-xl p-3 ring-1 ring-emerald-100">
            <div class="flex items-baseline justify-between mb-2 flex-wrap gap-1">
              <div class="text-xs font-bold text-slate-600 uppercase">Meta nutricional diaria</div>
              <div class="flex gap-1.5">
                <button type="button" class="btn btn-primary btn-sm" onclick="recalcularMeta()" title="Toma lo que muestra el panel en vivo y lo deja listo para Guardar">📌 Fijar esta meta</button>
                <button type="button" class="btn btn-secondary btn-sm" onclick="enviarMetaMealtrackerForm()" title="Cambia la meta en la app Mealtracker del cliente (pide confirmación)">🎯 Enviar al Mealtracker</button>
              </div>
            </div>
            <div id="meta-preview" class="text-sm">
              ${c.meta_calorias ? `
                <div class="font-bold text-emerald-700 text-base">${c.meta_calorias} kcal · ${c.meta_proteina_g}g prote · ${c.meta_grasas_g}g grasas · ${c.meta_carbos_g}g carbos</div>
                <div class="text-xs text-slate-500 mt-1">${c.meta_metodo || ''} · Recalculada ${c.meta_calculada_en ? new Date(c.meta_calculada_en).toLocaleDateString('es-CO') : ''}</div>
                ${c.meta_argumento ? `<details class="mt-2"><summary class="text-xs text-emerald-700 cursor-pointer">Ver argumento del cálculo</summary><pre class="text-xs text-slate-600 mt-1 whitespace-pre-wrap">${escapeHtml(c.meta_argumento)}</pre></details>` : ''}
              ` : '<div class="text-xs text-slate-500">Sin meta fijada. Ajusta las perillas viendo el panel en vivo de arriba y dale "📌 Fijar esta meta".</div>'}
            </div>
            <div id="mt-enviada-info" class="text-xs mt-2 pt-2 border-t border-emerald-50 ${c.meta_enviada_mt?.kcal ? 'text-violet-700' : 'text-slate-400'}">
              ${c.meta_enviada_mt?.kcal
                ? `📤 Último envío al Mealtracker: <strong>${c.meta_enviada_mt.kcal} kcal</strong> · P${c.meta_enviada_mt.p} C${c.meta_enviada_mt.c} G${c.meta_enviada_mt.g} · ${c.meta_enviada_mt.at ? new Date(c.meta_enviada_mt.at).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}`
                : '📤 Aún no has enviado ninguna meta al Mealtracker de este cliente.'}
            </div>
          </div>
          ${c.id && typeof metaAgenteHTML === 'function' ? metaAgenteHTML(c.id) : ''}
        </div>
      </div>

      <!-- 6. CONDICIONES MÉDICAS / LESIONES -->
      <div class="sec sec-red">
        <div class="sec-title">6 · ⚕️ Condiciones médicas / lesiones</div>
        <div class="grid grid-cols-2 gap-3">
          <div class="col-span-2"><label>Condiciones de salud / patologías</label><textarea id="cl-pat" rows="2" placeholder="Ej: prediabético, hipertensión, hipotiroidismo…">${escapeHtml(c.patologias || '')}</textarea></div>
          <div class="col-span-2"><label>💊 Suplementos que toma</label><textarea id="cl-sup" rows="2" placeholder="Ej: creatina 5g/día, proteína whey, omega 3, vitamina D… (vacío = no toma)">${escapeHtml(c.suplementos || '')}</textarea></div>
          <div class="col-span-2"><label>Restricciones o lesiones (base)</label><textarea id="cl-rest" rows="2" placeholder="Ej: hernia lumbar L4-L5, rodilla derecha…">${escapeHtml(c.restricciones_lesiones || '')}</textarea></div>
          <div class="col-span-2"><label>Lesión actual (activa hoy)</label><input id="cl-lesion" placeholder="Ej: tendinitis hombro derecho" value="${escapeHtml(c.lesion_actual || '')}"></div>
          <div><label>Estado de la lesión</label>
            <select id="cl-lesion-est">
              <option value="">—</option>
              ${['activa','en_mejora','resuelta','recaida'].map(o => `<option value="${o}" ${c.lesion_estado === o ? 'selected' : ''}>${o.replace('_',' ')}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      <!-- 7. ANTECEDENTES DEPORTIVOS -->
      <div class="sec sec-violet">
        <div class="sec-title">7 · 🏅 Antecedentes deportivos</div>
        <textarea id="cl-ant" rows="2" placeholder="Deportes previos, nivel, años…">${escapeHtml(c.antecedentes_deportivos || '')}</textarea>
      </div>

      <!-- 8. COMERCIAL -->
      <div class="sec sec-emerald">
        <div class="sec-title">8 · 💰 Comercial</div>
        <div class="grid grid-cols-2 gap-3">
          <div><label>Monto mensual</label><input id="cl-monto" type="number" step="0.01" value="${c.monto || ''}"></div>
          <div><label>Moneda</label>
            <select id="cl-moneda">
              <option value="COP" ${(c.moneda || 'COP') === 'COP' ? 'selected' : ''}>COP</option>
              <option value="USD" ${c.moneda === 'USD' ? 'selected' : ''}>USD</option>
            </select>
          </div>
          <div><label>Día de pago (1-31)</label><input id="cl-dia" type="number" min="1" max="31" value="${c.dia_pago || ''}"></div>
          <div class="sm:col-span-2"><label class="flex items-center gap-2 cursor-pointer" style="font-weight:600;text-transform:none;letter-spacing:0;font-size:14px"><input id="cl-sin-cobro" type="checkbox" ${c.sin_cobro ? 'checked' : ''} style="width:auto"> No genera pagos <span class="text-xs text-slate-500" style="font-weight:400">(familia, cuentas de prueba: no sale en Pagos ni le llegan cobros)</span></label></div>
          <div><label>Fecha inicio</label><input id="cl-inicio" type="date" value="${c.fecha_inicio || fmt.hoy()}"></div>
          <div><label>Estado</label>
            <select id="cl-estado">
              ${['activo','pausa','finalizado'].map(o => `<option value="${o}" ${(c.estado || 'activo') === o ? 'selected' : ''}>${o}</option>`).join('')}
            </select>
          </div>
          <div><label>Canal de adquisición</label>
            <select id="cl-canal">
              <option value="">—</option>
              ${['instagram','referido','web','otro'].map(o => `<option ${c.canal_adquisicion === o ? 'selected' : ''}>${o}</option>`).join('')}
            </select>
          </div>
          <div><label>Método de pago</label>
            <select id="cl-mpago">
              <option value="">—</option>
              <option value="paypal" ${c.metodo_pago_preferido === 'paypal' ? 'selected' : ''}>PayPal</option>
              <option value="transferencia" ${c.metodo_pago_preferido === 'transferencia' ? 'selected' : ''}>Transferencia bancaria nacional</option>
            </select>
          </div>
          <div><label>Días de gracia</label><input id="cl-gracia" type="number" value="${c.dias_gracia ?? 3}"></div>
        </div>
      </div>

      <!-- 9. ENTREVISTA INICIAL Y TAGS -->
      <div class="sec sec-amber">
        <div class="sec-title">9 · 📋 Entrevista inicial y tags</div>
        <div class="space-y-3">
          <div>
            <div class="flex items-baseline justify-between flex-wrap gap-1">
              <label>Entrevista inicial / notas (registro largo)</label>
              <button type="button" class="btn btn-secondary btn-sm" onclick="extraerEntrevistaForm()" title="Lee la entrevista y llena los campos vacíos de la ficha (estatura, correo, fecha de nacimiento, sexo, condiciones médicas…)">🪄 Extraer datos de la entrevista</button>
            </div>
            <textarea id="cl-notas" rows="8" placeholder="Descripción completa de la primera entrevista: hábitos, historia, contexto, expectativas, y cualquier nota permanente sobre el cliente…">${escapeHtml(c.notas || '')}</textarea>
            <p class="text-xs text-slate-500 mt-1">💡 Todo lo que captaste en la entrevista inicial + notas permanentes. Sirve como referencia del contexto del cliente.</p>
            <div id="cl-extract-res" class="hidden bg-emerald-50 ring-1 ring-emerald-200 rounded-xl p-3 mt-2 text-xs text-emerald-900"></div>
          </div>
          <div>
            <label>Tags (separa con comas)</label>
            <input id="cl-tags" placeholder="viajero, principiante, motivado…" value="${(c.tags || []).join(', ')}">
          </div>
        </div>
      </div>
    </div>
  `;
}

window.nuevoCliente = () => {
  window._editingClienteId = null;
  window._pendingEncuesta = null;
  window._pendingMeta = null;
  window._pendingMetaCtx = null;
  openModal(modalShell('Nuevo cliente', clienteForm(), `
    <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary" onclick="guardarCliente()">Guardar</button>
  `), { wide: true });
  actualizarCalcVivo();
};

window.editarCliente = async (id) => {
  const _tok = abrirModalCargando('Editar cliente');
  const c = await db.clientes.get(id);
  if (!modalVigente(_tok)) return;
  window._editingClienteId = id;
  window._pendingEncuesta = c.nivel_actividad ? { nivel: c.nivel_actividad, pal: c.pal_factor || PAL_MAP[c.nivel_actividad], respuestas: c.nivel_actividad_encuesta } : null;
  window._pendingMeta = null;
  window._pendingMetaCtx = null;
  openModal(modalShell(`Editar · ${escapeHtml(c.nombre)}`, clienteForm(c), `
    <button class="btn btn-danger mr-auto" onclick="eliminarCliente('${id}')">Eliminar</button>
    <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary" onclick="guardarCliente('${id}')">Guardar</button>
  `), { wide: true });
  // Meta guardada actual: referencia para comparar "lo que había" vs. "lo
  // nuevo que voy ajustando" (el panel en vivo muestra el delta contra esta).
  window._metaGuardada = c.meta_calorias ? {
    kcal: c.meta_calorias, p: c.meta_proteina_g, ca: c.meta_carbos_g, g: c.meta_grasas_g,
    en: c.meta_calculada_en,
  } : null;
  actualizarCalcVivo();
  // Precargar peso y %grasa desde la última medición (editables): así el
  // panel en vivo arranca con datos reales sin escribir nada. El recuadro
  // #calc-ultima-med SIEMPRE dice algo: la última medición si existe, o un
  // aviso claro de que no hay — antes quedaba vacío y parecía que faltaba.
  const info = $('#calc-ultima-med');
  try {
    const meds = await db.mediciones.listCliente(id);
    const ult = meds[meds.length - 1];
    if (ult) {
      const pe = $('#cl-peso-calc');
      if (pe && !pe.value && ult.peso) pe.value = ult.peso;
      const gr = $('#cl-grasa-corp-calc');
      if (gr && !gr.value && ult.grasa_pct) gr.value = ult.grasa_pct;
      if (info) {
        const partes = [];
        if (ult.peso) partes.push(`<strong>${ult.peso} kg</strong>`);
        if (ult.grasa_pct) partes.push(`<strong>${ult.grasa_pct}%</strong> grasa`);
        if (ult.cintura) partes.push(`${ult.cintura} cm cintura`);
        info.innerHTML = `📏 Última medición registrada: ${partes.join(' · ')}${ult.fecha ? ` · ${fmt.fechaCorta(ult.fecha)}` : ''} — los campos de arriba arrancan con estos valores.`;
      }
    } else if (info) {
      info.innerHTML = `📏 <span class="text-amber-700">Este cliente aún no tiene mediciones registradas</span> — escribe peso y %grasa a mano (se usan solo para el cálculo; la medición formal se registra desde el seguimiento semanal o el perfil).`;
    }
  } catch (e) {
    if (info) info.innerHTML = '📏 No pude leer las mediciones ahora; escribe peso y %grasa a mano.';
  }
  actualizarCalcVivo();
};

window.guardarCliente = async (id = null) => {
  const tagsRaw = $('#cl-tags').value;
  const tags = tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : [];
  const row = {
    nombre: $('#cl-nombre').value.trim(),
    trato: ($('#cl-trato')?.value || '').trim() || null,
    fecha_nacimiento: $('#cl-nac').value || null,
    sexo: $('#cl-sexo').value || null,
    email: $('#cl-email').value.trim() || null,
    telefono: $('#cl-tel').value.trim() || null,
    ciudad: $('#cl-ciudad').value.trim() || null,
    objetivo: [...$$('#cl-obj-tags input:checked').map(i => i.value), $('#cl-obj-otro').value.trim()].filter(Boolean).join(', ') || null,
    meta_especifica: $('#cl-meta').value.trim() || null,
    lugar_entreno: $('#cl-lugar').value || null,
    dias_entreno_cantidad: $('#cl-dias-ent').value ? Number($('#cl-dias-ent').value) : null,
    dias_entreno: $$('#cl-dias-sem input:checked').map(i => i.value),
    estatura_cm: $('#cl-alt').value ? Number($('#cl-alt').value) : null,
    restricciones_lesiones: $('#cl-rest').value.trim() || null,
    patologias: $('#cl-pat').value.trim() || null,
    suplementos: $('#cl-sup').value.trim() || null,
    actividades_complementarias: $('#cl-acts-comp').value.trim() || null,
    lesion_actual: $('#cl-lesion').value.trim() || null,
    lesion_estado: $('#cl-lesion-est').value || null,
    antecedentes_deportivos: $('#cl-ant').value.trim() || null,
    objetivo_calorico: $('#cl-objk').value || null,
    proteina_g_kg: $('#cl-prote-gkg').value ? Number($('#cl-prote-gkg').value) : null,
    grasa_pct_kcal: $('#cl-grasa-pct')?.value ? Number($('#cl-grasa-pct').value) : null,
    // Nivel de actividad: manda lo elegido en el select (manual o puesto por
    // la encuesta). Las respuestas de la encuesta solo se guardan si el nivel
    // seleccionado sigue siendo el que la encuesta arrojó.
    ...(($('#cl-nivel-sel')?.value) ? {
      nivel_actividad: $('#cl-nivel-sel').value,
      // Siempre el PAL canónico del nivel (FAO/OMS)
      pal_factor: PAL_MAP[$('#cl-nivel-sel').value] || null,
      ...(window._pendingEncuesta && window._pendingEncuesta.nivel === $('#cl-nivel-sel').value
        ? { nivel_actividad_encuesta: window._pendingEncuesta.respuestas } : {}),
    } : {}),
    ...(window._pendingMeta || {}),
    monto: Number($('#cl-monto').value) || 0,
    moneda: $('#cl-moneda').value,
    dia_pago: $('#cl-dia').value ? Number($('#cl-dia').value) : null,
    fecha_inicio: $('#cl-inicio').value || null,
    estado: $('#cl-estado').value,
    canal_adquisicion: $('#cl-canal').value || null,
    metodo_pago_preferido: $('#cl-mpago').value || null,
    dias_gracia: $('#cl-gracia').value ? Number($('#cl-gracia').value) : 3,
    sin_cobro: !!$('#cl-sin-cobro')?.checked,
    tags,
    notas: $('#cl-notas').value.trim() || null,
  };
  if (!row.nombre) { toast('Falta el nombre'); return; }
  const pendingMeta = window._pendingMeta;
  const pendingCtx = window._pendingMetaCtx || {};
  const r = await guardarClienteSeguro(id, row);
  if (!r.ok) return;
  // Trazabilidad: cada meta que se fija deja su punto en el historial, con el
  // peso y el objetivo con que se calculó.
  if (pendingMeta && r.id) {
    await registrarMetaHistorial(r.id, {
      kcal: pendingMeta.meta_calorias,
      proteina_g: pendingMeta.meta_proteina_g,
      carbos_g: pendingMeta.meta_carbos_g,
      grasas_g: pendingMeta.meta_grasas_g,
      metodo: pendingMeta.meta_metodo || null,
      argumento: pendingMeta.meta_argumento || null,
      origen: 'calculo',
      ...pendingCtx,
    });
  }
  window._pendingEncuesta = null;
  window._pendingMeta = null;
  window._pendingMetaCtx = null;
  closeModal();
  toast(r.sinColumnas ? '⚠️ Guardado, pero a la tabla le falta alguna columna: corre migraciones/cliente-columnas.sql en Supabase' : 'Guardado');
  refrescarVista('clientes');
};

// Guarda un cliente tolerando que la BD aún no tenga las columnas nuevas
// (email/telefono): si Supabase las rechaza, reintenta sin ellas y avisa.
const COLS_NUEVAS_CLIENTE = ['email', 'telefono', 'suplementos', 'actividades_complementarias', 'grasa_pct_kcal', 'nombres_alternos', 'trato', 'sin_cobro'];
async function guardarClienteSeguro(id, row) {
  // ── RENOMBRAR SIN ROMPER NADA ─────────────────────────────────────────
  // El nombre del cliente NO es solo una etiqueta: es la llave con la que
  // entra a su app y con la que se cruzan sus lecturas del Centro de
  // Recursos. Cambiarlo, tal cual, lo dejaba fuera de su propia app
  // (authorize.js compara el nombre tecleado contra `clientes.nombre`) y,
  // peor, en un teléfono nuevo el Mealtracker no encontraba su cuenta y le
  // abría una vacía — el clásico "se me borró todo".
  //
  // La solución es no perder el nombre viejo: se guarda como alias en
  // `nombres_alternos` y todo el ecosistema acepta cualquiera de ellos. Así
  // corregir un apellido mal escrito es lo que debe ser: un cambio de
  // etiqueta, no una mudanza de identidad.
  if (id && row && row.nombre) {
    try {
      const { data: antes } = await sb.from('clientes')
        .select('nombre, nombres_alternos').eq('id', id).maybeSingle();
      if (antes && antes.nombre && normalizeName(antes.nombre) !== normalizeName(row.nombre)) {
        const alias = Array.isArray(antes.nombres_alternos) ? [...antes.nombres_alternos] : [];
        // Sin duplicados y sin meter como alias el nombre nuevo.
        const yaEsta = (n) => alias.some(a => normalizeName(a) === normalizeName(n));
        if (!yaEsta(antes.nombre)) alias.push(antes.nombre);
        row = { ...row, nombres_alternos: alias.filter(a => normalizeName(a) !== normalizeName(row.nombre)) };
      }
    } catch (e) {
      // Si la columna todavía no existe, el guardado sigue igual: solo se
      // pierde el alias, y el aviso de columna que falta ya lo cuenta.
    }
  }

  // Devuelve el id (el que venía, o el que asigna Supabase al insertar) para
  // poder colgar el punto del historial de metas del cliente recién creado.
  const q = (r) => id
    ? sb.from('clientes').update(r).eq('id', id).select('id').maybeSingle()
    : sb.from('clientes').insert(r).select('id').single();
  let { data, error } = await q(row);
  let sinColumnas = false;
  // Si a la tabla le falta alguna columna nueva, se quita SOLO esa y se
  // reintenta (hasta agotar la lista). Antes se quitaban todas de golpe: con
  // una sola que faltara («trato»), el correo y el teléfono tampoco se
  // guardaban, sin que nada lo dijera claro.
  let r2 = { ...row };
  for (let intento = 0; error && intento < COLS_NUEVAS_CLIENTE.length; intento++) {
    const falta = COLS_NUEVAS_CLIENTE.find(col => col in r2 && (error.message || '').includes(`'${col}'`));
    if (!falta) break;
    sinColumnas = true;
    delete r2[falta];
    ({ data, error } = Object.keys(r2).length ? await q(r2) : { data: null, error: null });
  }
  if (error) { toast(error.message); return { ok: false, sinColumnas }; }
  invalidarCache('clientes');
  return { ok: true, sinColumnas, id: id || data?.id || null };
}

// =====================================================
// EXTRACCIÓN DE DATOS DESDE LA ENTREVISTA INICIAL
// Lee el texto libre de la entrevista (campo notas) y propone valores SOLO
// para campos de identidad/salud que estén vacíos. Nunca propone ni toca:
// seguimientos semanales, días de calendario, ni datos comerciales.
// =====================================================
const MESES_ES = { enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06', julio: '07', agosto: '08', septiembre: '09', setiembre: '09', octubre: '10', noviembre: '11', diciembre: '12' };
const KW_PATOLOGIAS = ['hipotiroidismo', 'hipertiroidismo', 'hipertensión', 'hipertension', 'prediabetes', 'prediabético', 'prediabetico', 'diabetes', 'resistencia a la insulina', 'colesterol alto', 'colesterol elevado', 'triglicéridos', 'trigliceridos', 'hígado graso', 'higado graso', 'gastritis', 'colon irritable', 'asma', 'ansiedad', 'depresión', 'depresion', 'ovario poliquístico', 'ovario poliquistico', 'sop', 'apnea', 'migraña', 'migrana', 'anemia', 'artritis', 'artrosis', 'fibromialgia', 'tiroides'];
const KW_LESIONES = ['hernia', 'lumbalgia', 'escoliosis', 'tendinitis', 'tendinopatía', 'tendinopatia', 'menisco', 'ligamento cruzado', 'manguito rotador', 'fascitis', 'condromalacia', 'esguince', 'fractura', 'luxación', 'luxacion', 'ciática', 'ciatica', 'pinzamiento', 'bursitis', 'túnel carpiano', 'tunel carpiano', 'dolor lumbar', 'dolor de rodilla', 'dolor de hombro', 'dolor de espalda', 'dolor de cadera', 'lesión', 'lesion'];
const KW_SUPLEMENTOS = ['creatina', 'whey', 'proteína en polvo', 'proteina en polvo', 'omega 3', 'omega-3', 'magnesio', 'vitamina d', 'vitamina c', 'multivitamínico', 'multivitaminico', 'colágeno', 'colageno', 'melatonina', 'zinc', 'pre-entreno', 'preentreno', 'bcaa', 'glutamina', 'ashwagandha', 'cafeína en cápsulas'];

function extraerDatosEntrevista(texto, c = {}) {
  const props = [];   // { campo, label, valor, fuente }
  if (!texto || !texto.trim()) return props;
  const t = texto;
  const tLow = t.toLowerCase();

  const snippet = (idx, largo = 70) => {
    if (idx == null) return '';
    const ini = Math.max(0, idx - 20);
    return (ini > 0 ? '…' : '') + t.slice(ini, idx + largo).replace(/\s+/g, ' ').trim() + (idx + largo < t.length ? '…' : '');
  };
  const add = (campo, label, valor, idx, nota = '') => {
    if (valor == null || valor === '') return;
    if (c[campo]) return;                                 // nunca pisar lo ya diligenciado
    if (props.some(p => p.campo === campo)) return;       // primera coincidencia gana
    props.push({ campo, label, valor: String(valor), fuente: snippet(idx), nota });
  };

  // --- Correo ---
  const mEmail = t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/);
  if (mEmail) add('email', 'Correo', mEmail[0].toLowerCase(), mEmail.index);

  // --- Teléfono: con etiqueta (tel/cel/whatsapp) o formato internacional +XX ---
  let mTel = t.match(/(?:tel[eé]fono|tel|cel(?:ular)?|whatsapp|wpp|contacto)\s*[:.]?\s*(\+?[\d][\d\s().-]{7,18}\d)/i);
  if (!mTel) {
    const mIntl = t.match(/\+\d[\d\s().-]{8,17}\d/);
    if (mIntl) mTel = { 1: mIntl[0], index: mIntl.index };
  }
  if (mTel) {
    const digitos = (mTel[1] || '').replace(/[^\d+]/g, '');
    if (digitos.replace('+', '').length >= 10) add('telefono', 'Teléfono', digitos, mTel.index);
  }

  // --- Estatura (a cm) ---
  let mEst = tLow.match(/(?:estatura|altura|mide|mido)\D{0,12}(\d{3}|\d[.,]\d{1,2})\s*(m|mts|mt|metros|cm)?\b/);
  if (!mEst) mEst = tLow.match(/\b(1[.,]\d{2})\s*(m|mts|mt|metros)\b/) || tLow.match(/\b(1[2-9]\d|2[0-2]\d)\s*(cm)\b/);
  if (mEst) {
    let est = Number(String(mEst[1]).replace(',', '.'));
    if (est < 3) est = Math.round(est * 100);   // 1.70 m → 170 cm
    if (est >= 120 && est <= 225) add('estatura_cm', 'Estatura (cm)', est, mEst.index);
  }

  // --- Fecha de nacimiento (dd/mm/aaaa, dd-mm-aaaa o "15 de marzo de 1990") ---
  const aaaaOk = (y) => y >= 1940 && y <= 2012;   // año plausible de nacimiento
  const norm2 = (n) => String(n).padStart(2, '0');
  let fnac = null, idxNac = null;
  let mNac = t.match(/(?:naci[oó]|nacimiento|f\.?\s*(?:de\s*)?nac\w*)\D{0,20}?(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/i);
  if (mNac) {
    let y = Number(mNac[3]); if (y < 100) y += y > 25 ? 1900 : 2000;
    if (aaaaOk(y)) { fnac = `${y}-${norm2(mNac[2])}-${norm2(mNac[1])}`; idxNac = mNac.index; }
  }
  if (!fnac) {
    mNac = t.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (mNac && aaaaOk(Number(mNac[3])) && Number(mNac[2]) <= 12 && Number(mNac[1]) <= 31) {
      fnac = `${mNac[3]}-${norm2(mNac[2])}-${norm2(mNac[1])}`; idxNac = mNac.index;
    }
  }
  if (!fnac) {
    mNac = tLow.match(/(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s+(?:de\s+|del\s+)?(\d{4})/);
    if (mNac && aaaaOk(Number(mNac[3]))) { fnac = `${mNac[3]}-${MESES_ES[mNac[2]]}-${norm2(mNac[1])}`; idxNac = mNac.index; }
  }
  if (fnac) add('fecha_nacimiento', 'Fecha de nacimiento', fnac, idxNac);
  else {
    // Solo edad → fecha aproximada (la edad alimenta el cálculo de la meta)
    const mEdad = tLow.match(/(?:tiene|tengo|edad\s*[:=]?)\s*(\d{1,2})\s*años/) || tLow.match(/(?<!hace\s)(\b\d{1,2})\s*años\b/);
    if (mEdad) {
      const edad = Number(mEdad[1]);
      if (edad >= 14 && edad <= 85 && !c.fecha_nacimiento) {
        const y = new Date().getFullYear() - edad;
        add('fecha_nacimiento', 'Fecha de nacimiento', `${y}-01-01`, mEdad.index, `aproximada: solo dice "${edad} años"`);
      }
    }
  }

  // --- Sexo ---
  let mSexo = tLow.match(/sexo\s*[:=]?\s*(m\b|f\b|masculino|femenino|hombre|mujer)/);
  if (!mSexo) mSexo = tLow.match(/\b(masculino|femenino|hombre|mujer|varón|varon)\b/);
  if (mSexo) {
    const v = mSexo[1] || mSexo[0];
    const sexo = /^(f|femenin|mujer)/.test(v) ? 'F' : 'M';
    add('sexo', 'Sexo', sexo, mSexo.index);
  }

  // --- Ciudad ---
  const mCiudad = t.match(/(?:ciudad|vive en|vivo en|reside en|radicad[oa] en|ubicad[oa] en|desde)\s*[:=]?\s*([A-ZÁÉÍÓÚÑ][a-záéíóúñü]+(?:\s+(?:de|del|la|las|los)?\s*[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+)?)/);
  if (mCiudad) add('ciudad', 'Ciudad', mCiudad[1].trim(), mCiudad.index);

  // --- Profesión ---

  // --- Condiciones médicas / patologías ---
  let mPat = t.match(/(?:condici[oó]n(?:es)?\s+m[eé]dica(?:s)?|patolog[ií]a(?:s)?|diagn[oó]stico|enfermedad(?:es)?)\s*[:=]\s*([^\n]{3,150})/i);
  if (mPat) add('patologias', 'Condiciones médicas', mPat[1].trim(), mPat.index);
  else {
    const encontradas = [];
    let primerIdx = null;
    for (const kw of KW_PATOLOGIAS) {
      const idx = tLow.indexOf(kw);
      if (idx === -1) continue;
      if (/\b(sin|no tiene|no presenta|niega|descarta)\b[^.\n]{0,30}$/.test(tLow.slice(Math.max(0, idx - 40), idx))) continue;  // "sin diabetes"
      if (!encontradas.some(e => kw.includes(e) || e.includes(kw))) encontradas.push(kw);
      if (primerIdx === null) primerIdx = idx;
    }
    if (encontradas.length) add('patologias', 'Condiciones médicas', encontradas.join(', '), primerIdx);
  }

  // --- Restricciones / lesiones ---
  let mLes = t.match(/(?:lesi[oó]n(?:es)?|restricci[oó]n(?:es)?)\s*[:=]\s*([^\n]{3,150})/i);
  if (mLes) add('restricciones_lesiones', 'Restricciones / lesiones', mLes[1].trim(), mLes.index);
  else {
    const frases = [];
    let primerIdx = null;
    const oraciones = t.split(/(?<=[.;\n])/);
    for (const kw of KW_LESIONES) {
      const idx = tLow.indexOf(kw);
      if (idx === -1) continue;
      if (/\b(sin|no tiene|no presenta|niega|ninguna)\b[^.\n]{0,30}$/.test(tLow.slice(Math.max(0, idx - 40), idx))) continue;
      const oracion = oraciones.find(o => o.toLowerCase().includes(kw));
      const frase = (oracion || kw).replace(/\s+/g, ' ').trim().replace(/[.;\s]+$/, '');
      if (frase && !frases.some(f => f.includes(frase) || frase.includes(f))) frases.push(frase.length > 90 ? kw : frase);
      if (primerIdx === null) primerIdx = idx;
      if (frases.join('; ').length > 200) break;
    }
    if (frases.length) add('restricciones_lesiones', 'Restricciones / lesiones', frases.join('; '), primerIdx);
  }

  // --- Antecedentes deportivos ---
  let mAnt = t.match(/antecedentes\s+deportivos?\s*[:=]?\s*([^\n]{3,150})/i);
  if (!mAnt) mAnt = t.match(/(?:practic(?:ó|aba|a)|jug(?:ó|aba)|entren(?:ó|aba)|compet[ií]a)\s+([^\n,.;]{3,80})/i);
  if (mAnt) add('antecedentes_deportivos', 'Antecedentes deportivos', mAnt[1].trim(), mAnt.index);

  // --- Suplementos ---
  let mSup = t.match(/suplement(?:os|ación|acion)?\s*[:=]\s*([^\n]{3,150})/i);
  if (!mSup) mSup = t.match(/(?<!no\s)(?<!no)toma\s+(?:suplementos?\s*[:=]?\s*)?((?:[^\n,.;]*\b(?:creatina|whey|omega|magnesio|vitamina|colágeno|colageno|melatonina)\b)[^\n.;]{0,80})/i);
  if (mSup) add('suplementos', 'Suplementos', mSup[1].trim(), mSup.index);
  else {
    const sups = [];
    let primerIdxSup = null;
    for (const kw of KW_SUPLEMENTOS) {
      const idx = tLow.indexOf(kw);
      if (idx === -1) continue;
      if (/\b(sin|no toma|no usa|no consume)\b[^.\n]{0,30}$/.test(tLow.slice(Math.max(0, idx - 40), idx))) continue;
      if (!sups.some(e => kw.includes(e) || e.includes(kw))) sups.push(kw);
      if (primerIdxSup === null) primerIdxSup = idx;
    }
    if (sups.length) add('suplementos', 'Suplementos', sups.join(', '), primerIdxSup);
  }

  return props;
}

// --- Botón del formulario: llena los campos vacíos con lo extraído ---
const CAMPO_A_INPUT = {
  email: 'cl-email', telefono: 'cl-tel', fecha_nacimiento: 'cl-nac', sexo: 'cl-sexo',
  ciudad: 'cl-ciudad', estatura_cm: 'cl-alt',
  patologias: 'cl-pat', restricciones_lesiones: 'cl-rest', antecedentes_deportivos: 'cl-ant',
  suplementos: 'cl-sup', actividades_complementarias: 'cl-acts-comp',
};
window.extraerEntrevistaForm = () => {
  const texto = $('#cl-notas')?.value || '';
  if (!texto.trim()) { toast('La entrevista está vacía: pega primero el texto en el recuadro'); return; }
  // "Vacío" se evalúa contra lo que hay AHORA en el formulario
  const actual = {};
  for (const [campo, inputId] of Object.entries(CAMPO_A_INPUT)) actual[campo] = $(`#${inputId}`)?.value?.trim() || '';
  const props = extraerDatosEntrevista(texto, actual);
  const res = $('#cl-extract-res');
  if (!props.length) {
    if (res) { res.classList.remove('hidden'); res.innerHTML = 'No encontré datos nuevos que falten en la ficha. Los campos ya llenos no se tocan.'; }
    return;
  }
  for (const p of props) {
    const el = $(`#${CAMPO_A_INPUT[p.campo]}`);
    if (el) el.value = p.valor;
  }
  if (res) {
    res.classList.remove('hidden');
    res.innerHTML = `
      <div class="font-bold mb-1">🪄 Llené ${props.length} campo(s) desde la entrevista:</div>
      ${props.map(p => `<div>✓ <strong>${p.label}:</strong> ${escapeHtml(p.valor)}${p.nota ? ` <span class="text-amber-700">(${escapeHtml(p.nota)})</span>` : ''}</div>`).join('')}
      <div class="text-emerald-700 mt-1">Revisa y corrige lo que haga falta. Nada se guarda hasta que des "Guardar".</div>`;
  }
  toast(`🪄 ${props.length} campo(s) diligenciados · revisa antes de guardar`);
};

// --- Revisión masiva: extrae de las entrevistas de TODOS los clientes ---
window.revisarEntrevistas = async () => {
  const clientes = await db.clientes.refresh();
  const packs = clientes
    .filter(c => c.notas && c.notas.trim())
    .map(c => ({ clienteId: c.id, nombre: c.nombre, props: extraerDatosEntrevista(c.notas, c) }))
    .filter(p => p.props.length);
  if (!packs.length) { toast('Nada por diligenciar: no encontré en las entrevistas datos que falten en las fichas'); return; }
  window._entrevistaProps = packs;
  const total = packs.reduce((a, p) => a + p.props.length, 0);
  openModal(modalShell('🪄 Completar fichas desde entrevistas', `
    <div class="text-sm text-slate-600 mb-3">Encontré <strong>${total} dato(s)</strong> en las entrevistas de <strong>${packs.length} cliente(s)</strong> que faltan en sus fichas. Solo se llenan campos vacíos: no se tocan seguimientos, calendario de entreno ni datos comerciales. Desmarca lo que no quieras y edita el valor si hace falta.</div>
    <div class="space-y-4 max-h-[55vh] overflow-y-auto pr-1">
      ${packs.map((pk, ci) => `
        <div class="bg-slate-50 rounded-xl p-3">
          <div class="font-bold text-slate-800 text-sm mb-2">${escapeHtml(pk.nombre)}</div>
          <div class="space-y-2">
            ${pk.props.map((p, pi) => `
              <div class="bg-white rounded-lg p-2 ring-1 ring-slate-200">
                <div class="flex items-center gap-2">
                  <input type="checkbox" id="ext-${ci}-${pi}" class="rounded" checked>
                  <label for="ext-${ci}-${pi}" class="!mb-0 !text-xs whitespace-nowrap">${p.label}</label>
                  <input id="extv-${ci}-${pi}" class="!py-1 !text-xs flex-1" value="${escapeHtml(p.valor)}">
                </div>
                ${p.nota ? `<div class="text-xs text-amber-700 mt-1 ml-6">⚠️ ${escapeHtml(p.nota)}</div>` : ''}
                ${p.fuente ? `<div class="text-xs text-slate-400 mt-1 ml-6">«${escapeHtml(p.fuente)}»</div>` : ''}
              </div>`).join('')}
          </div>
        </div>`).join('')}
    </div>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
    <button class="btn btn-primary" onclick="aplicarEntrevistas()">Aplicar seleccionados</button>
  `), { wide: true });
};

window.aplicarEntrevistas = async () => {
  const packs = window._entrevistaProps || [];
  const updates = [];
  packs.forEach((pk, ci) => {
    const row = {};
    pk.props.forEach((p, pi) => {
      if (!$(`#ext-${ci}-${pi}`)?.checked) return;
      let val = ($(`#extv-${ci}-${pi}`)?.value || '').trim();
      if (!val) return;
      if (p.campo === 'estatura_cm') { const n = Number(val); if (!n) return; val = n; }
      row[p.campo] = val;
    });
    if (Object.keys(row).length) updates.push({ id: pk.clienteId, nombre: pk.nombre, row });
  });
  if (!updates.length) { toast('No hay datos seleccionados'); return; }
  const totalCampos = updates.reduce((a, u) => a + Object.keys(u.row).length, 0);
  if (!confirm(`Vas a diligenciar ${totalCampos} dato(s) en ${updates.length} cliente(s).\nSolo se llenan campos vacíos de la ficha.\n\n¿Confirmas?`)) return;
  let ok = 0, sinCols = false;
  for (const u of updates) {
    const r = await guardarClienteSeguro(u.id, u.row);
    if (r.ok) ok++;
    if (r.sinColumnas) sinCols = true;
  }
  window._entrevistaProps = null;
  closeModal();
  toast(`✓ ${ok}/${updates.length} fichas actualizadas${sinCols ? ' · correo/teléfono requieren la migración de schema.sql' : ''}`);
  refrescarVista('clientes');
};

// ===== Encuesta nivel de actividad =====
// innerHTML no conserva lo tecleado en inputs (son propiedades, no atributos):
// guardar/restaurar los valores aparte para no perder el formulario a medio llenar.
function guardarValoresModalCliente() {
  const vals = {};
  $$('input, textarea, select', modalContent).forEach(el => {
    if (el.id) vals[el.id] = el.type === 'checkbox' ? el.checked : el.value;
  });
  window._modalClienteValores = vals;
  window._modalClienteDias = $$('#cl-dias-sem input:checked').map(i => i.value);
  window._modalClienteObj = $$('#cl-obj-tags input:checked').map(i => i.value);
}
function restaurarModalCliente() {
  modalContent.innerHTML = window._modalClienteHTML || '';
  const vals = window._modalClienteValores || {};
  for (const [id, v] of Object.entries(vals)) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = v; else el.value = v;
  }
  $$('#cl-dias-sem input').forEach(i => { i.checked = (window._modalClienteDias || []).includes(i.value); });
  $$('#cl-obj-tags input').forEach(i => { i.checked = (window._modalClienteObj || []).includes(i.value); });
}

window.abrirEncuestaActividad = () => {
  const modalActual = modalContent.innerHTML;  // guardo estado del modal cliente
  guardarValoresModalCliente();
  openModal(modalShell('Encuesta · nivel de actividad', `
    <div class="space-y-4 text-sm">
      ${ENCUESTA_ACTIVIDAD.map(q => `
        <div>
          <label class="mb-1">${q.label}</label>
          <div class="flex gap-2 flex-wrap">
            ${q.opts.map(([lbl, val]) => `
              <label class="flex items-center gap-1.5 bg-slate-50 rounded-lg px-3 py-1.5 cursor-pointer hover:bg-slate-100">
                <input type="radio" name="${q.key}" value="${val}"> ${lbl}
              </label>
            `).join('')}
          </div>
        </div>
      `).join('')}
      <div id="enc-result" class="hidden bg-emerald-50 rounded-xl p-3 text-emerald-900 text-sm"></div>
    </div>
  `, `
    <button class="btn btn-secondary" onclick="cerrarEncuesta()">Cancelar</button>
    <button class="btn btn-primary" onclick="calcularEncuesta()">Calcular</button>
  `), { wide: false });
  window._modalClienteHTML = modalActual;
};

window.calcularEncuesta = () => {
  const respuestas = {};
  for (const q of ENCUESTA_ACTIVIDAD) {
    const el = document.querySelector(`input[name="${q.key}"]:checked`);
    if (!el) { toast(`Falta responder: ${q.label}`); return; }
    respuestas[q.key] = Number(el.value);
  }
  const r = nivelDesdeEncuesta(respuestas);
  window._pendingEncuesta = { nivel: r.nivel, pal: r.pal, respuestas };
  const el = $('#enc-result');
  el.classList.remove('hidden');
  el.innerHTML = `<strong>Resultado:</strong> nivel <strong>${r.nivel.replace('_',' ')}</strong> · PAL <strong>${r.pal}</strong>${r.desglose ? `<br><span class="text-[11px] text-emerald-700">${r.desglose}</span>` : ` · puntaje ${r.total}`}. Click "Aplicar" para guardarlo en la ficha.`;
  el.insertAdjacentHTML('afterend', `<div class="flex justify-end mt-3"><button class="btn btn-primary" onclick="aplicarEncuesta()">Aplicar</button></div>`);
};

window.aplicarEncuesta = () => {
  // Volver al modal del cliente con el nivel puesto (y lo tecleado intacto)
  restaurarModalCliente();
  if (window._pendingEncuesta) {
    const el = $('#cl-nivel-sel');
    if (el) el.value = window._pendingEncuesta.nivel;
  }
  actualizarCalcVivo();
  toast('Nivel de actividad aplicado');
};

window.cerrarEncuesta = () => {
  restaurarModalCliente();
  actualizarCalcVivo();
};

// ===== Ajuste fino de la meta: de 50 en 50 kcal =====
// Cada escalón de objetivo (5 %) mueve ~100 kcal: 1400 → 1500. Con esto el
// coach la deja en 1350 · 1400 · 1450 sin cambiar el objetivo. El ajuste vive
// en un campo escondido junto al panel en vivo; al cambiar el objetivo
// vuelve a 0.
function metaAjusteHTML(id, valor, repintar) {
  const v = Number(valor) || 0;
  const b = (d, t) => `<button type="button" class="btn btn-secondary btn-sm" style="padding:2px 10px;min-height:0;height:26px" data-meta-ajuste-btn="${d}" onclick="metaAjustar('${id}', ${d}, '${repintar}')">${t}</button>`;
  return `<span class="inline-flex items-center gap-1.5" data-meta-ajuste>${b(-50, '−50')}<span class="text-xs text-slate-500" data-meta-ajuste-valor>${v ? `ajuste <b class="text-slate-800">${v > 0 ? '+' : ''}${v}</b>` : 'ajuste fino'}</span>${b(50, '+50')}</span>`;
}
window.metaAjustar = (id, d, repintar) => {
  const el = document.getElementById(id); if (!el) return;
  el.value = Math.max(-500, Math.min(500, (Number(el.value) || 0) + d));
  if (typeof window[repintar] === 'function') window[repintar]();
};
window.metaAjusteCero = (id) => { const el = document.getElementById(id); if (el) el.value = 0; };

// ===== Calculadora de meta EN VIVO =====
// Lee del formulario todo lo que alimenta el cálculo. El peso y el %grasa
// viven en campos visibles de la sección 5 (precargados de la última
// medición): el coach ve y controla TODAS las variables, nada de prompts.
function leerInputsCalc() {
  const peso = Number($('#cl-peso-calc')?.value);
  const estatura = Number($('#cl-alt')?.value);
  const fnac = $('#cl-nac')?.value;
  const sexo = $('#cl-sexo')?.value;
  const nivel = $('#cl-nivel-sel')?.value;
  const grasaRaw = $('#cl-grasa-corp-calc')?.value;
  const faltan = [];
  if (!peso) faltan.push('peso');
  if (!estatura) faltan.push('estatura (sección 3)');
  if (!fnac) faltan.push('fecha de nacimiento (sección 1)');
  if (!sexo) faltan.push('sexo (sección 1)');
  if (!nivel) faltan.push('nivel de actividad (sección 4)');
  return {
    faltan, peso, estatura, sexo,
    edad: fnac ? helpers.edadDe(fnac) : null,
    grasa: grasaRaw ? Number(grasaRaw) : null,
    // PAL: siempre el factor canónico de la bibliografía para el nivel
    // (la encuesta refinada solo mejora la CLASIFICACIÓN del nivel).
    pal: nivel ? PAL_MAP[nivel] : null,
    objetivoK: $('#cl-objk')?.value || '',
    gkg: $('#cl-prote-gkg')?.value,
    fatPct: $('#cl-grasa-pct')?.value,
    ajuste: Number($('#cl-ajuste-kcal')?.value) || 0,
  };
}

// Panel 360 en tiempo real: BMR y TDEE apenas hay datos (ANTES de elegir el
// % de objetivo, para elegirlo con criterio), y al mover cualquier perilla
// (objetivo, g/kg de proteína, % de grasa, peso…) se ve al instante cómo
// queda la meta, cómo se reparte (barra + tabla g · % · g/kg), el ritmo
// esperado en kg/semana y los avisos de seguridad. Nada se guarda hasta
// "Fijar esta meta" + Guardar.
window.actualizarCalcVivo = () => {
  const el = $('#calc-live');
  if (!el) return;
  const i = leerInputsCalc();
  if (i.faltan.length) {
    el.innerHTML = `<div class="text-xs text-slate-500">🧮 <strong>Cálculo en vivo:</strong> faltan datos → <strong class="text-amber-700">${i.faltan.join(' · ')}</strong>. Al completarlos verás aquí BMR, TDEE y la meta al instante.</div>`;
    return;
  }
  const base = calcMetaNutricional({
    peso: i.peso, altura: i.estatura, edad: i.edad, sexo: i.sexo, grasa_pct: i.grasa,
    pal: i.pal, objetivo_pct: 0, proteina_g_kg: i.gkg, grasa_pct_kcal: i.fatPct,
  });
  if (!base) { el.innerHTML = '<div class="text-xs text-slate-500">Datos insuficientes.</div>'; return; }

  // El gasto SIEMPRE visible: es la referencia para elegir el % con criterio
  const gastoHtml = `
    <div class="flex items-baseline gap-3 flex-wrap">
      <span class="text-xs font-bold text-slate-600 uppercase">🧮 En vivo</span>
      <span class="text-sm"><span class="text-slate-500">BMR</span> <strong>${base.bmr}</strong></span>
      <span class="text-sm"><span class="text-slate-500">TDEE (mantenimiento)</span> <strong class="text-emerald-700">${base.tdee} kcal</strong></span>
      <span class="text-xs text-slate-400">${base.metodo} · PAL ${i.pal}</span>
    </div>`;

  const objData = OBJETIVOS_KCAL.find(o => o.key === i.objetivoK);
  if (!objData) {
    el.innerHTML = gastoHtml + `<div class="text-xs text-slate-500 mt-2">Ese TDEE es tu referencia: elige ahora el <strong>objetivo calórico</strong> arriba y verás aquí la meta resultante, el reparto de macros y el ritmo esperado.</div>`;
    return;
  }

  const meta = calcMetaNutricional({
    peso: i.peso, altura: i.estatura, edad: i.edad, sexo: i.sexo, grasa_pct: i.grasa,
    pal: i.pal, objetivo_pct: objData.pct, proteina_g_kg: i.gkg, grasa_pct_kcal: i.fatPct, ajuste_kcal: i.ajuste,
  });
  const d = meta.detalle;
  const rd = meta.redondeo;
  const barSeg = (pct, color) => `<div style="width:${pct}%; background:${color};" class="h-full"></div>`;
  const fila = (nombre, dd, redond, color) => `
    <tr class="border-b border-slate-100">
      <td class="py-0.5 pr-2 font-semibold" style="color:${color}">${nombre}</td>
      <td class="py-0.5 pr-2 text-right text-slate-400">${dd.g} g</td>
      <td class="py-0.5 pr-2 font-bold text-right">${redond} g</td>
      <td class="py-0.5 pr-2 text-right text-slate-500">${dd.pct}%</td>
      <td class="py-0.5 text-right text-slate-500">${dd.gkg} g/kg</td>
    </tr>`;
  el.innerHTML = `
    ${gastoHtml}
    <div class="mt-2 flex items-baseline gap-3 flex-wrap">
      <span class="text-lg font-bold text-emerald-700">Meta: ${rd.kcal} kcal</span>
      ${metaAjusteHTML('cl-ajuste-kcal', i.ajuste, 'actualizarCalcVivo')}
      <span class="text-xs text-slate-400">(exacta: ${meta.kcal})</span>
      <span class="text-xs text-slate-500">= TDEE ${objData.pct >= 0 ? '+' : ''}${Math.round(objData.pct * 100)}% (${meta.kcal - meta.tdee >= 0 ? '+' : ''}${meta.kcal - meta.tdee} kcal/día)</span>
      <span class="text-xs font-semibold ${meta.cambioSemanalKg <= 0 ? 'text-blue-700' : 'text-orange-700'}">ritmo ≈ ${meta.cambioSemanalKg > 0 ? '+' : ''}${meta.cambioSemanalKg} kg/semana</span>
      ${window._metaGuardada?.kcal ? `<span class="text-xs text-violet-700 bg-violet-50 rounded px-1.5 py-0.5">vs guardada (${window._metaGuardada.kcal} kcal): ${rd.kcal - window._metaGuardada.kcal >= 0 ? '+' : ''}${rd.kcal - window._metaGuardada.kcal} kcal</span>` : ''}
    </div>
    <div class="flex h-2.5 rounded-full overflow-hidden mt-2 mb-1" title="Reparto de las kcal: proteína / carbos / grasas">
      ${barSeg(d.proteina.pct, '#2563eb')}${barSeg(d.carbos.pct, '#d97706')}${barSeg(d.grasas.pct, '#dc2626')}
    </div>
    <table class="w-full text-sm">
      <tr class="text-[10px] uppercase text-slate-400"><td></td><td class="text-right pr-2">Exacto</td><td class="text-right pr-2">Cliente ve</td><td class="text-right pr-2">% kcal</td><td class="text-right">g/kg</td></tr>
      ${fila('Proteína', d.proteina, rd.proteina, '#2563eb')}
      ${fila('Carbos', d.carbos, rd.carbos, '#d97706')}
      ${fila('Grasas', d.grasas, rd.grasas, '#dc2626')}
    </table>
    <div class="text-[10px] text-slate-400 mt-0.5">"Cliente ve" = redondeo direccional (kcal a 50: ↓ en déficit / ↑ en superávit · proteína a 5 ↑ · grasa a 5 ↓ · carbo = resto): es lo que se fija y se envía. La precisión decimal es falsa: fórmula ±10%, etiquetado ±20%, registro ±10-20%.</div>
    <div class="text-[11px] text-emerald-800 bg-emerald-50/70 rounded-lg px-2 py-1 mt-1">💬 Para comunicárselo como rango (más honesto y mejor adherencia): <strong>${rd.kcal - 50}–${rd.kcal + 50} kcal · mínimo ${rd.proteina} g de proteína</strong> · carbos ~${rd.carbos} g · grasas ~${rd.grasas} g</div>
    ${meta.avisos.map(a => `<div class="text-xs text-amber-700 bg-amber-50 rounded-lg px-2 py-1 mt-1">⚠️ ${escapeHtml(a)}</div>`).join('')}
    <div class="text-[11px] text-slate-400 mt-2">Juega con objetivo, proteína y grasa viendo cómo cambia todo. Cuando te convenza: "📌 Fijar esta meta" y luego Guardar.</div>
  `;
};

// ===== Fijar la meta calculada (la deja lista para Guardar) =====
window.recalcularMeta = async () => {
  const i = leerInputsCalc();
  if (i.faltan.length) { toast(`Faltan datos: ${i.faltan.join(', ')}`); return; }
  if (!i.objetivoK) { toast('Falta el objetivo calórico (elígelo viendo el TDEE del panel en vivo)'); return; }
  const objData = OBJETIVOS_KCAL.find(o => o.key === i.objetivoK);

  const meta = calcMetaNutricional({
    peso: i.peso, altura: i.estatura, edad: i.edad, sexo: i.sexo, grasa_pct: i.grasa,
    pal: i.pal, objetivo_pct: objData.pct,
    proteina_g_kg: i.gkg,
    grasa_pct_kcal: i.fatPct,
    ajuste_kcal: i.ajuste,
  });
  if (!meta) { toast('Datos insuficientes'); return; }

  // Se fija la versión REDONDEADA (kcal a 50, macros a 5 g): es la que ve el
  // cliente y la que viaja al Mealtracker. La exacta queda en el argumento.
  window._pendingMeta = {
    meta_calorias: meta.redondeo.kcal,
    meta_proteina_g: meta.redondeo.proteina,
    meta_grasas_g: meta.redondeo.grasas,
    meta_carbos_g: meta.redondeo.carbos,
    meta_metodo: meta.metodo,
    meta_argumento: meta.argumento,
    meta_calculada_en: new Date().toISOString(),
  };
  // Contexto del cálculo: NO va en la fila del cliente (rompería el update
  // con columnas que no existen), va al historial de metas para poder
  // releer meses después con qué peso y qué objetivo se fijó esta meta.
  window._pendingMetaCtx = {
    peso_kg: i.peso || null,
    grasa_pct: i.grasa ?? null,
    objetivo: objData.label,
    objetivo_pct: objData.pct,
    proteina_g_kg: i.gkg ? Number(i.gkg) : null,
    grasa_pct_kcal: meta.grasa_pct_kcal ?? null,
    pal: i.pal || null,
    bmr: meta.bmr,
    tdee: meta.tdee,
    cambio_semanal_kg: meta.cambioSemanalKg,
  };

  // Meta específica (sección 2): se toma del cálculo, editable a mano después.
  // Si el coach escribió algo propio (no empieza con "#### kcal"), se conserva y
  // la línea calculada se agrega al final.
  const cm = $('#cl-meta');
  if (cm) {
    const linea = `${meta.redondeo.kcal} kcal: ${meta.redondeo.proteina}P / ${meta.redondeo.carbos}C / ${meta.redondeo.grasas}G (${meta.detalle.proteina.pct}% / ${meta.detalle.carbos.pct}% / ${meta.detalle.grasas.pct}%)`;
    const actual = cm.value.trim();
    if (!actual || /^\d{3,4}\s*\.?\s*kcal/i.test(actual)) cm.value = linea;
    else cm.value = actual.split('\n').filter(l => !/^\d{3,4}\s*\.?\s*kcal/i.test(l.trim())).join('\n').trim() + '\n' + linea;
  }

  const filaMacro = (nombre, d, redond, color) => `
    <tr class="border-b border-slate-100">
      <td class="py-1 pr-2 font-semibold" style="color:${color}">${nombre}</td>
      <td class="py-1 pr-2 text-right text-slate-400">${d.g} g</td>
      <td class="py-1 pr-2 font-bold text-right">${redond} g</td>
      <td class="py-1 pr-2 text-right text-slate-500">${d.pct}% kcal</td>
      <td class="py-1 text-right text-slate-500">${d.gkg} g/kg</td>
    </tr>`;
  $('#meta-preview').innerHTML = `
    ${window._metaGuardada?.kcal ? `
      <div class="text-xs text-slate-500 bg-slate-50 rounded-lg px-2 py-1 mb-2">
        📋 Anterior (guardada${window._metaGuardada.en ? ` ${new Date(window._metaGuardada.en).toLocaleDateString('es-CO')}` : ''}): ${window._metaGuardada.kcal} kcal · P${window._metaGuardada.p} C${window._metaGuardada.ca} G${window._metaGuardada.g}
        <span class="text-violet-700 font-semibold">→ Nueva: ${meta.redondeo.kcal} kcal (${meta.redondeo.kcal - window._metaGuardada.kcal >= 0 ? '+' : ''}${meta.redondeo.kcal - window._metaGuardada.kcal})</span>
      </div>` : ''}
    <div class="font-bold text-emerald-700 text-base">${meta.redondeo.kcal} kcal / día <span class="text-xs font-normal text-slate-400">(exacta: ${meta.kcal})</span></div>
    <div class="text-xs text-slate-500 mb-2">BMR ${meta.bmr} · TDEE ${meta.tdee} (${meta.metodo}) · ritmo esperado ${meta.cambioSemanalKg > 0 ? '+' : ''}${meta.cambioSemanalKg} kg/semana</div>
    <table class="w-full text-sm mb-1">
      <tr class="text-[10px] uppercase text-slate-400"><td></td><td class="text-right pr-2">Exacto</td><td class="text-right pr-2">Cliente ve</td><td class="text-right pr-2">% kcal</td><td class="text-right">g/kg</td></tr>
      ${filaMacro('Proteína', meta.detalle.proteina, meta.redondeo.proteina, '#2563eb')}
      ${filaMacro('Carbos', meta.detalle.carbos, meta.redondeo.carbos, '#d97706')}
      ${filaMacro('Grasas', meta.detalle.grasas, meta.redondeo.grasas, '#dc2626')}
    </table>
    ${meta.avisos.map(a => `<div class="text-xs text-amber-700 bg-amber-50 rounded-lg px-2 py-1 mt-1">⚠️ ${escapeHtml(a)}</div>`).join('')}
    <details class="mt-2"><summary class="text-xs text-emerald-700 cursor-pointer">Ver argumento del cálculo (métodos y fuentes)</summary><pre class="text-xs text-slate-600 mt-1 whitespace-pre-wrap">${escapeHtml(meta.argumento)}</pre></details>
    <p class="text-xs text-amber-700 mt-2">⚠️ Aún no guardada. Click en "Guardar" abajo para persistir, y luego "🎯 Enviar al Mealtracker" si quieres cargarla al cliente.</p>
  `;
};

window.eliminarCliente = async (id) => {
  const c = await db.clientes.get(id);
  if (!c) return;
  // Confirmación fuerte: borra en cascada seguimientos, pagos, mediciones y pendientes
  const resp = prompt(`⚠️ Esto elimina a "${c.nombre}" y TODO su historial (seguimientos, pagos, mediciones, pendientes). No se puede deshacer.\n\nEscribe el nombre del cliente para confirmar:`);
  if (resp === null) return;
  if (normalizeName(resp) !== normalizeName(c.nombre)) { toast('El nombre no coincide · no se eliminó'); return; }
  await db.clientes.remove(id);
  closeModal();
  toast('Cliente eliminado');
  refrescarVista('clientes');
};

// Si un cliente olvida su contraseña de la app: se borra (nadie la puede
// ver, solo existe cifrada) y la vuelve a crear al abrir la app con el
// correo de su ficha. No toca ningún dato; su sesión vieja deja de valer.
window.reiniciarClaveApp = async (id) => {
  invalidarCache('clientes');
  const c = await db.clientes.get(id);
  if (!c) return;
  const correo = c.email ? `\n\nPara crear la nueva le pedirá su correo: ${c.email}` : '';
  if (!confirm(`¿Reiniciar la contraseña de la app de ${c.nombre}?\n\nNo se borra nada de su información. Al abrir la app creará una contraseña nueva.${correo}`)) return;
  const { error } = await sb.from('clientes').update({ app_clave_hash: null, app_clave_at: null }).eq('id', id);
  if (error) { toast('⚠️ No se pudo reiniciar la contraseña'); return; }
  invalidarCache('clientes');
  toast(`🔑 Listo: ${c.nombre.split(' ')[0]} ya puede crear su contraseña nueva`);
  verCliente(id);
};

window.verCliente = async (id) => {
  // Si refrescas con la ficha abierta, se vuelve a abrir (ver volverDondeEstaba).
  try { sessionStorage.setItem('crm:fichaCliente', id); } catch (e) {}
  const _tok = abrirModalCargando('Cliente');
  const [c, segs, pends, pagos, meds, metas] = await Promise.all([
    db.clientes.get(id),
    db.seguimientos.listCliente(id),
    db.pendientes.listCliente(id),
    sb.from('pagos').select('*').eq('cliente_id', id).order('mes', { ascending: false }),
    db.mediciones.listCliente(id),
    db.metas.listCliente(id),
  ]);
  if (!modalVigente(_tok)) return;
  const edad = helpers.edadDe(c.fecha_nacimiento);

  // Adherencia promedio en escala 0-10: score_global (0-100) ÷ 10, fallback a promedioAdh
  const adhVals = segs.slice(0, 4).map(s => s.score_global != null ? s.score_global / 10 : helpers.promedioAdh(s)).filter(v => v !== null);
  const promAdh = adhVals.length ? adhVals.reduce((a, b) => a + b, 0) / adhVals.length : null;

  // Streaks
  const segsDesc = segs.slice().sort((a, b) => b.semana.localeCompare(a.semana));
  const streakF = calcStreakDim(segsDesc, s => s.fuerza_planeados > 0 && (s.fuerza_ejecutados / s.fuerza_planeados) >= 0.75);
  const streakC = calcStreakDim(segsDesc, s => s.cardio_planeados > 0 && (s.cardio_ejecutados / s.cardio_planeados) >= 0.75);
  const streakGlobal = calcStreakDim(segsDesc, s => (s.score_global ?? 0) >= 75);

  // Composición corporal: última medición + estimaciones. Las gráficas y la
  // tabla completa del historial las arma historialCorporalHTML (compartido
  // con la vista de Seguimiento y con el modal de la semana).
  const medsAsc = meds.slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  const ultMed = medsAsc.length ? medsAsc[medsAsc.length - 1] : null;
  const comp = ultMed ? calcComposicionCorporal({
    peso: ultMed.peso,
    grasa_pct: ultMed.grasa_pct,
    edad,
    sexo: c.sexo,
    altura_cm: c.estatura_cm,
  }) : null;

  // El quick view se llena async cuando el modal ya está en el DOM
  setTimeout(() => quickAdherencia3Sem(c, 'quick3-modal', segs), 60);
  // Journey: pinta lo guardado ya, y los pasos auto se completan async
  _journeyCtx = { id: c.id, journey: (c.journey && typeof c.journey === 'object') ? { ...c.journey } : {} };
  setTimeout(() => { renderJourneyList(); autollenarJourney(c, segs, meds); cargarPanelCentro(c); }, 80);
  setTimeout(() => { if (typeof asiPintarCompara === 'function') asiPintarCompara(c, 'tz-compara-ficha', segs); }, 90);
  // La ficha: cabecera con su nombre y cómo le dices, lo principal a la mano
  // (Diálogos y WhatsApp) y lo demás en «Más». Las secciones van por pestañas
  // (fichaPestanas, abajo): Resumen · Entrenamiento · Alimentación · Cuerpo ·
  // Pagos · Journey · Perfil.
  const telWa = String(c.telefono || '').replace(/[^\d]/g, '');
  const pagoTxt = c.dia_pago ? `Pago el ${c.dia_pago} de cada mes` : 'Sin día de pago';
  setTimeout(() => { fichaPestanas(c); if (typeof pfPanel === 'function') pfPanel('#ficha-pf', c.id); }, 40);
  openModal(modalShell('Ficha del cliente', `
    <div class="space-y-4" data-ficha>
      <div class="flex items-center gap-4 flex-wrap" data-ficha-cabecera>
        ${typeof entAvatar === 'function' ? entAvatar(c.nombre).replace('width:40px;height:40px;font-size:14px', 'width:64px;height:64px;font-size:22px') : helpers.avatar(c.nombre, 14)}
        <div class="flex-1 min-w-0">
          <div class="font-extrabold text-slate-900" style="font-size:30px;letter-spacing:-.03em;line-height:1.1">${escapeHtml(c.nombre)}</div>
          <div class="text-slate-500" style="font-size:14.5px;margin-top:2px">${[c.trato ? `Le dices «${escapeHtml(c.trato)}»` : '', c.objetivo ? escapeHtml(String(c.objetivo).slice(0, 60)) : '', c.fecha_inicio ? `cliente desde ${fmt.fecha(c.fecha_inicio)}` : ''].filter(Boolean).join(' · ')}</div>
          <div class="flex gap-1.5 flex-wrap mt-2">
            <span class="em-pill ${c.estado === 'activo' ? 'em-pill-ok' : 'em-pill-gris'}" style="text-transform:capitalize">${escapeHtml(c.estado || '—')}</span>
            <span class="em-pill em-pill-gris" data-ficha-ciclo hidden></span>
            <span class="em-pill em-pill-naranja">${pagoTxt}</span>
            ${streakF > 1 ? `<span class="em-pill em-pill-ok">${streakF} sem de fuerza seguidas</span>` : ''}
            ${streakC > 1 ? `<span class="em-pill em-pill-ok">${streakC} sem de cardio seguidas</span>` : ''}
            ${streakGlobal > 1 ? `<span class="em-pill em-pill-azul">${streakGlobal} sem cumpliendo</span>` : ''}
          </div>
        </div>
        <div class="flex gap-2 items-center flex-wrap">
          <button class="btn btn-secondary" data-dialogos-btn onclick="abrirDialogos('${c.id}')" title="Mensajes listos para copiar en WhatsApp, con su nombre">Diálogos</button>
          <details class="relative" data-ficha-mas>
            <summary class="btn btn-secondary" style="list-style:none;cursor:pointer" title="Más acciones">⋯</summary>
            <div class="em-menu">
              <button onclick="editarCliente('${c.id}')">Editar datos</button>
              <button onclick="abrirNuevoSeguimiento('${c.id}')">Nueva semana de seguimiento</button>
              <button onclick="nuevoPendiente('${c.id}')">Nuevo pendiente</button>
              <button onclick="nuevaMedicion('${c.id}')">Nueva medición corporal</button>
              <button onclick="enviarPushManual('${c.id}')">Mandar aviso a su teléfono</button>
              <button data-ver-como onclick="verComoClienteId('${c.id}')" title="Abre su app en otra pestaña, tal como la ve él. Solo lectura. El pase dura 15 minutos.">Ver su app como la ve</button>
              ${c.app_clave_hash ? `<button data-reiniciar-clave onclick="reiniciarClaveApp('${c.id}')">Reiniciar contraseña de la app</button>` : ''}
            </div>
          </details>
        </div>
      </div>

      <div class="em-seg" data-ficha-tabs>
        ${[['resumen', 'Resumen'], ['entreno', 'Entrenamiento'], ['comida', 'Alimentación'], ['cuerpo', 'Cuerpo'], ['pagos', 'Pagos'], ['journey', 'Journey'], ['perfil', 'Perfil']]
          .map(([k, t], n) => `<button class="chip ${n ? '' : 'active'}" data-ficha-tab="${k}" onclick="fichaVerPestana('${k}')">${t}</button>`).join('')}
      </div>

      ${esFichaHTML(c)}

      <div class="sec sec-slate" data-ficha-sec="perfil">
        <div class="sec-title">Datos</div>
        <div class="em-datos">
          <div><span>Estado</span><b>${escapeHtml(c.estado || '—')}</b></div>
          <div><span>Mensualidad</span><b>${fmt.money(c.monto, c.moneda)}</b></div>
          <div><span>Día de pago</span><b>${c.dia_pago || '—'}</b></div>
          <div><span>Adherencia 4 semanas</span><b class="${promAdh === null ? '' : promAdh >= 7.5 ? 'text-emerald-600' : promAdh >= 5 ? 'text-amber-600' : 'text-red-600'}">${promAdh === null ? '—' : promAdh.toFixed(1) + '/10'}</b></div>
          <div><span>Inició</span><b>${c.fecha_inicio ? fmt.fecha(c.fecha_inicio) : '—'}</b></div>
          <div><span>Canal</span><b class="capitalize">${escapeHtml(c.canal_adquisicion || '—')}</b></div>
          <div data-clave-app><span>Contraseña de la app</span><b>${c.app_clave_hash
            ? `creada${c.app_clave_at ? ` el ${fmt.fecha(String(c.app_clave_at).slice(0, 10))}` : ''}`
            : 'aún no la crea (la crea él al abrir la app, con su correo de aquí)'}</b></div>
        </div>
      </div>

      <!-- Adherencia rápida · últimas 3 semanas (entreno + alimentación) -->
      <div class="sec sec-slate">
        <div class="sec-title">⚡ Adherencia rápida · últimas 3 semanas</div>
        <div id="quick3-modal"><div class="text-xs text-slate-400">Cargando…</div></div>
      </div>

      <!-- Journey del cliente: del onboarding a la rutina. Lo automático se
           llena solo (mediciones, seguimientos, señales de su app); el resto
           lo marca el coach. -->
      <div class="sec sec-violet">
        <div class="sec-title">Journey del cliente</div>
        <div class="flex items-center gap-3 flex-wrap text-sm" data-ficha-journey><span>Va en <strong>${typeof jnEtapaNombre === 'function' ? jnEtapaNombre(c) : '—'}</strong></span>
          <button type="button" class="btn btn-secondary btn-sm" onclick="closeModal(); jnElegir('${c.id}')">Ver su camino</button></div>
      </div>

      <!-- Centro de recursos: qué material ha consumido, pieza por pieza.
           Se llena solo con lo que registra el propio centro. -->
      <div class="sec sec-blue">
        <div class="sec-title">📚 Centro de recursos · qué ha visto</div>
        <div id="centro-panel"><div class="text-xs text-slate-400">Consultando el centro…</div></div>
      </div>

      <!-- 1. IDENTIDAD -->
      ${edad || c.ciudad || c.profesion || c.email || c.telefono ? `
        <div class="sec sec-slate space-y-1">
          <div class="sec-title">1 · 👤 Identidad</div>
          ${edad ? `<div><span class="text-slate-500">Edad:</span> <strong>${edad} años</strong> ${c.sexo ? `(${c.sexo})` : ''}</div>` : ''}
          ${c.email ? `<div><span class="text-slate-500">Correo:</span> <strong>${escapeHtml(c.email)}</strong></div>` : ''}
          ${c.telefono ? `<div><span class="text-slate-500">Teléfono:</span> <strong>${escapeHtml(c.telefono)}</strong></div>` : ''}
          ${c.ciudad ? `<div><span class="text-slate-500">Ciudad:</span> <strong>${escapeHtml(c.ciudad)}</strong></div>` : ''}
          ${c.profesion ? `<div><span class="text-slate-500">Profesión:</span> <strong>${escapeHtml(c.profesion)}</strong></div>` : ''}
        </div>` : ''}

      <!-- 2. OBJETIVO Y FASE -->
      ${c.objetivo || c.meta_especifica || c.fase_programa ? `
        <div class="sec sec-olive">
          <div class="sec-title">2 · 🎯 Objetivo y fase</div>
          ${c.objetivo ? `<div class="text-slate-800">${textoExpandible(c.objetivo, 140)}</div>` : ''}
          ${c.meta_especifica ? `<div class="text-slate-600 text-xs mt-1">${textoExpandible(c.meta_especifica, 140)}</div>` : ''}
          ${c.fase_programa ? `<div class="text-slate-600 text-xs mt-1"><span class="text-slate-500">Fase:</span> ${FASES_PROGRAMA.find(f => f.key === c.fase_programa)?.label || c.fase_programa}</div>` : ''}
        </div>` : ''}

      <!-- 3. COMPOSICIÓN CORPORAL -->
      <div class="sec sec-blue">
        <div class="flex items-center justify-between">
          <div class="sec-title" style="margin-bottom:0">3 · 🧬 Composición corporal</div>
          <button class="text-xs text-blue-700 font-semibold hover:underline" onclick="nuevaMedicion('${c.id}')">+ Nueva medición</button>
        </div>
        <div class="mt-3">
        ${!comp ? `<p class="text-xs text-slate-500">Sin mediciones. ${c.estatura_cm ? '' : 'Falta estatura en el perfil. '}Registra la primera para ver estimaciones.</p>` : `
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
            <div><div class="text-xs text-slate-500">Peso</div><div class="font-bold text-lg text-slate-900">${comp.peso_kg} kg</div></div>
            ${comp.masa_grasa_kg != null ? `<div><div class="text-xs text-slate-500">Masa grasa</div><div class="font-bold text-lg" style="color:#f59e0b">${comp.masa_grasa_kg} kg <span class="text-xs text-slate-400">(${ultMed.grasa_pct}%)</span></div></div>` : ''}
            ${comp.masa_magra_kg != null ? `<div><div class="text-xs text-slate-500">Masa magra</div><div class="font-bold text-lg" style="color:#10b981">${comp.masa_magra_kg} kg</div></div>` : ''}
            ${comp.masa_muscular_smm_kg != null ? `<div><div class="text-xs text-slate-500">Músculo esquelético <span class="text-slate-400" title="Estimado con fórmula de Lee 2000">ℹ️</span></div><div class="font-bold text-lg" style="color:#3b82f6">${comp.masa_muscular_smm_kg} kg</div></div>` : ''}
            ${comp.masa_osea_kg != null ? `<div><div class="text-xs text-slate-500">Masa ósea <span class="text-slate-400" title="Estimado con fórmula de Wagner & Heyward 2000">ℹ️</span></div><div class="font-bold text-lg" style="color:#8b5cf6">${comp.masa_osea_kg} kg</div></div>` : ''}
            ${comp.agua_corporal_L != null ? `<div><div class="text-xs text-slate-500">Agua corporal <span class="text-slate-400" title="Estimado con fórmula de Watson 1980">ℹ️</span></div><div class="font-bold text-lg" style="color:#0ea5e9">${comp.agua_corporal_L} L</div></div>` : ''}
            ${comp.masa_residual_kg != null ? `<div><div class="text-xs text-slate-500">Masa residual <span class="text-slate-400" title="Órganos, tejido conectivo, líquidos no incluidos en agua libre. Calculado por resta (modelo 5-compartimentos)">ℹ️</span></div><div class="font-bold text-lg" style="color:#64748b">${comp.masa_residual_kg} kg</div></div>` : ''}
          </div>
          <details class="mt-3">
            <summary class="text-xs text-slate-500 cursor-pointer">Ver fórmulas usadas</summary>
            <div class="text-xs text-slate-600 mt-2 space-y-1">
              <div><strong>Masa magra/grasa:</strong> peso × (%grasa/100) — exacta dado %grasa correcto</div>
              <div><strong>Músculo esquelético (SMM):</strong> Lee et al. (2000) J Appl Physiol 89:465-471. Validado vs. MRI (R²=0.86)</div>
              <div><strong>Masa ósea:</strong> Wagner & Heyward (2000) Med Sci Sports Exerc 32(9). Estimación por peso corporal</div>
              <div><strong>Agua corporal:</strong> Watson et al. (1980) Am J Clin Nutr 33:27-39. Estándar clínico</div>
              <div><strong>Masa residual:</strong> peso − (grasa + músculo + hueso). Modelo 5-compartimentos</div>
              <div class="text-amber-700 mt-2">⚠️ Son ESTIMACIONES basadas en fórmulas científicamente validadas. No reemplazan un DEXA scan. Útiles para trackear tendencias, no para diagnóstico clínico.</div>
            </div>
          </details>
        `}
        </div>
      </div>

      <!-- 4. NIVEL DE ACTIVIDAD Y ENTRENO -->
      ${c.nivel_actividad || c.lugar_entreno || metaDiasEntreno(c) ? `
        <div class="sec sec-teal space-y-1">
          <div class="sec-title">4 · 🏃 Nivel de actividad y entreno</div>
          ${c.nivel_actividad ? `<div><span class="text-slate-500">Nivel:</span> <strong class="capitalize">${c.nivel_actividad.replace('_',' ')}</strong> · PAL ${c.pal_factor || '—'}</div>` : ''}
          ${c.lugar_entreno ? `<div><span class="text-slate-500">Lugar entreno:</span> <strong class="capitalize">${c.lugar_entreno.replace('_',' ')}</strong></div>` : ''}
          ${metaDiasEntreno(c) ? `<div><span class="text-slate-500">Fuerza:</span> <strong>${metaDiasEntreno(c)} días/semana</strong>${(c.dias_entreno || []).length ? ` (${c.dias_entreno.join(' · ')})` : ''}</div>` : ''}
          ${c.actividades_complementarias ? `<div><span class="text-slate-500">Complementarias:</span> <strong>${escapeHtml(c.actividades_complementarias)}</strong> <span class="text-xs text-slate-400">(suman bonus al score, sin meta fija)</span></div>` : ''}
        </div>` : ''}

      <!-- 6. CONDICIONES MÉDICAS / LESIONES -->
      ${c.restricciones_lesiones || c.patologias || c.lesion_actual || c.suplementos ? `
        <div class="sec sec-red">
          <div class="sec-title">6 · ⚕️ Condiciones médicas / lesiones</div>
          ${campoColapsable('Patologías', c.patologias, 'text-red-700')}
          ${campoColapsable('Restricciones', c.restricciones_lesiones, 'text-red-700')}
          ${campoColapsable('Lesión actual', c.lesion_actual, 'text-red-700', c.lesion_estado ? ` (${c.lesion_estado.replace('_', ' ')})` : '')}
          ${c.suplementos ? campoColapsable('💊 Suplementos', c.suplementos, 'text-slate-700') : '<div class="text-slate-400 text-xs mt-1">💊 Sin suplementos registrados</div>'}
        </div>` : ''}

      <!-- 7. ANTECEDENTES DEPORTIVOS -->
      ${c.antecedentes_deportivos ? `
        <div class="sec sec-slate">
          <div class="sec-title">7 · 🏅 Antecedentes deportivos</div>
          ${campoColapsable('Historial', c.antecedentes_deportivos)}
        </div>` : ''}

      ${(c.tags && c.tags.length) ? `<div>${c.tags.map(t => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}</div>` : ''}

      <div class="sec sec-violet">
        <div class="sec-title">✅ Pendientes (${pends.filter(p => p.estado === 'abierto').length} abiertos)</div>
        ${pends.length === 0 ? '<p class="text-xs text-slate-500">Sin pendientes.</p>' : pends.slice(0, 6).map(p => `
          <div class="flex items-center gap-2 py-1 text-sm">
            <input type="checkbox" class="rounded" ${p.estado === 'completado' ? 'checked' : ''} onchange="togglePendienteFicha('${p.id}', '${p.estado}', '${c.id}')">
            <span class="${p.estado === 'completado' ? 'line-through text-slate-400' : ''}">${p.para === 'coach' ? '🧢 ' : ''}${escapeHtml(p.descripcion)}</span>
            <span class="text-xs ${p.scope === 'general' ? 'text-emerald-600' : 'text-violet-600'} font-semibold">${p.scope === 'general' ? '📌' : '📅'}</span>
          </div>`).join('')}
      </div>

      ${typeof pfPanel === 'function' ? `<div class="sec sec-slate">
        <div class="sec-title">📈 Progreso de fuerza</div>
        <div id="ficha-pf"></div>
      </div>` : ''}

      <div class="sec sec-slate">
        <div class="sec-title">🗓 Últimas semanas (${segs.length})</div>
        ${segs.length === 0 ? '<p class="text-xs text-slate-500">Sin registros.</p>' :
          segs.slice(0, 4).map(s => {
            const p = helpers.promedioAdh(s);
            return `<div class="border-l-2 ${p === null ? 'border-slate-200' : p >= 7.5 ? 'border-emerald-400' : p >= 5 ? 'border-amber-400' : 'border-red-400'} pl-3 py-1 mb-2">
              <div class="text-xs text-slate-500">${fmt.labelSemana(s.semana)} · ${fmt.fechaCorta(s.fecha)} · ${p !== null ? p.toFixed(1) + '/10' : '—'}</div>
              <div class="text-sm">${escapeHtml((s.avances || '').slice(0, 120))}${(s.avances || '').length > 120 ? '…' : ''}</div>
            </div>`;
          }).join('')}
      </div>

      ${(() => {
        const sEnt4 = segs.slice(0, 4).map(s => s.score_entreno).filter(v => v != null);
        const sAlimM4 = segs.slice(0, 4).map(s => s.score_alim_metas).filter(v => v != null);
        const sAlimR4 = segs.slice(0, 4).map(s => s.score_alim_registro).filter(v => v != null);
        const avg = arr => arr.length ? arr.reduce((a,b)=>a+b,0)/arr.length : null;
        const avgEnt = avg(sEnt4), avgAlimM = avg(sAlimM4), avgAlimR = avg(sAlimR4);
        const hasScores = avgEnt !== null || avgAlimM !== null || avgAlimR !== null;
        if (!hasScores) return '';
        const scoreBar = (label, val, color) => {
          const pct = val !== null ? Math.round(val) : 0;
          const barColor = pct >= 75 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-500' : 'bg-red-500';
          return `<div>
            <div class="flex justify-between text-xs mb-1"><span class="text-slate-600 font-semibold">${label}</span><span class="font-bold" style="color:${color}">${val !== null ? pct + '%' : '—'}</span></div>
            <div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full rounded-full ${barColor}" style="width:${pct}%"></div></div>
          </div>`;
        };
        return `<div class="sec sec-emerald space-y-2">
          <div class="sec-title">📊 Alineación 4 semanas</div>
          ${scoreBar('Entrenamiento', avgEnt, '#10b981')}
          ${scoreBar('Alimentación · metas', avgAlimM, '#3b82f6')}
          ${scoreBar('Alimentación · registro', avgAlimR, '#8b5cf6')}
        </div>`;
      })()}

      ${c.meta_calorias ? `
        <div class="sec sec-blue">
          <div class="sec-title">5 · 🥗 Meta nutricional diaria</div>
          <div class="text-blue-900 font-semibold">${c.meta_calorias} kcal · ${c.meta_proteina_g}g prote · ${c.meta_grasas_g}g grasas · ${c.meta_carbos_g}g carbos</div>
          <div class="text-xs text-blue-700 mt-1">${c.meta_metodo || ''} · Nivel: ${c.nivel_actividad?.replace('_',' ') || '—'} · PAL ${c.pal_factor || '—'}</div>
          ${c.meta_enviada_mt?.kcal ? `<div class="text-xs text-violet-700 mt-1">📤 Último envío al Mealtracker: <strong>${c.meta_enviada_mt.kcal} kcal</strong> · P${c.meta_enviada_mt.p} C${c.meta_enviada_mt.c} G${c.meta_enviada_mt.g} · ${c.meta_enviada_mt.at ? new Date(c.meta_enviada_mt.at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : ''}</div>` : ''}
          ${c.meta_argumento ? `<details class="mt-2"><summary class="text-xs text-blue-700 cursor-pointer">Ver argumento del cálculo</summary><pre class="text-xs text-slate-600 mt-1 whitespace-pre-wrap">${escapeHtml(c.meta_argumento)}</pre></details>` : ''}
          <div class="flex gap-2 flex-wrap mt-2">
            ${mtConfigured() ? `<button class="btn btn-primary btn-sm" onclick="enviarMetaMealtracker('${c.id}')" title="Cambia la meta en la app Mealtracker del cliente (pide confirmación)">🎯 Enviar meta al Mealtracker</button>` : ''}
            ${mtConfigured() ? `<button class="btn btn-secondary btn-sm" onclick="verNutricionCliente('${c.id}')" title="Semana completa: gráficas, alimentos y oportunidades de mejora">🥗 Ver su alimentación de la semana</button>` : ''}
            ${c.mealtracker_id ? `<button class="text-xs text-blue-700 font-semibold hover:underline" onclick="abrirNutricionCliente('${c.id}')">📊 Resumen rápido</button>` : ''}
          </div>
          <details class="mt-3 bg-white/70 rounded-lg p-2" open>
            <summary class="text-xs text-blue-700 font-semibold cursor-pointer">📜 Historial de metas y macros cargadas · trazabilidad</summary>
            <div class="mt-2">${historialMetasHTML(c, metas, { max: 12 })}</div>
          </details>
        </div>` : `
        <div class="sec sec-blue">
          <div class="sec-title">5 · 🥗 Meta nutricional diaria</div>
          <p class="text-xs text-slate-500">Sin meta definida. Calcúlala en "✎ Editar" (sección 5) y desde ahí queda el historial.</p>
          ${(metas || []).length ? `<details class="mt-2 bg-white/70 rounded-lg p-2"><summary class="text-xs text-blue-700 font-semibold cursor-pointer">📜 Metas anteriores</summary><div class="mt-2">${historialMetasHTML(c, metas, { max: 12 })}</div></details>` : ''}
        </div>`}

      <div class="sec sec-teal">
        <div class="flex items-baseline justify-between mb-2">
          <div class="sec-title" style="margin-bottom:0">📏 Historial de peso y composición corporal (${meds.length})</div>
          <button class="text-xs text-teal-700 font-semibold hover:underline" onclick="nuevaMedicion('${c.id}')">+ Agregar</button>
        </div>
        ${historialCorporalHTML(c, meds, { editable: true })}
      </div>

      <div class="sec sec-slate">
        <div class="sec-title">💰 Últimos pagos</div>
        ${(pagos.data || []).length === 0 ? '<p class="text-xs text-slate-500">Sin pagos.</p>' :
          `<table><thead><tr><th>Mes</th><th>Estado</th><th>Monto</th><th>Fecha</th></tr></thead>
          <tbody>${pagos.data.slice(0, 6).map(p => `
            <tr>
              <td>${fmt.mesEsLargo(p.mes)}</td>
              <td><span class="tag ${p.pagado ? 'tag-green' : 'tag-yellow'}">${p.pagado ? 'Pagado' : 'Pendiente'}</span></td>
              <td>${fmt.money(p.monto, p.moneda)}</td>
              <td>${p.fecha_pago ? fmt.fechaCorta(p.fecha_pago) : '—'}</td>
            </tr>`).join('')}</tbody></table>`}
      </div>

      ${c.notas ? `
        <div class="sec sec-amber">
          <div class="sec-title">9 · 📋 Entrevista inicial / notas</div>
          <details ${c.notas.length < 400 ? 'open' : ''}>
            <summary class="text-xs text-amber-700 cursor-pointer mb-2">${c.notas.length < 400 ? 'Ocultar' : 'Ver registro completo'} (${c.notas.length} caracteres)</summary>
            <div class="text-slate-700 whitespace-pre-line text-xs bg-white rounded-lg p-3 mt-2 max-h-96 overflow-y-auto">${escapeHtml(c.notas)}</div>
          </details>
        </div>` : ''}

      <!-- Historial de la app anterior: Trainerize al lado de lo tuyo, guardado
           al final de la pestaña Entreno y cerrado (entreno-asistencia.js) -->
      <div id="tz-compara-ficha"></div>
    </div>
  `, `<button class="btn btn-secondary" onclick="closeModal()">Cerrar</button>`), { wide: true });
};

// ── La ficha por pestañas ───────────────────────────────────────────────
// Cada sección sabe a qué pestaña va por su título; lo nuevo que no esté en
// la lista se queda en «Perfil». Solo cambia qué se ve: todo sigue ahí.
const FICHA_SECCIONES = [
  ['Adherencia rápida', 'resumen'], ['Alineación', 'resumen'], ['Pendientes', 'resumen'],
  ['Nivel de actividad', 'entreno'], ['Últimas semanas', 'entreno'], ['Progreso de fuerza', 'entreno'],
  ['Meta nutricional', 'comida'],
  ['Composición corporal', 'cuerpo'], ['Historial de peso', 'cuerpo'],
  ['Últimos pagos', 'pagos'],
  ['Journey', 'journey'], ['Centro de recursos', 'journey'],
];
let _fichaTab = 'resumen';
function fichaPestanas(c) {
  const raiz = document.querySelector('[data-ficha]');
  if (!raiz) return;
  [...raiz.children].forEach(el => {
    if (el.dataset.fichaSec || el.matches('[data-ficha-cabecera], [data-ficha-tabs]')) return;
    if (el.id === 'tz-compara-ficha') { el.dataset.fichaSec = 'entreno'; return; }
    const t = (el.querySelector('.sec-title') || {}).textContent || '';
    const m = FICHA_SECCIONES.find(([k]) => t.includes(k));
    el.dataset.fichaSec = m ? m[1] : 'perfil';
  });
  _fichaTab = 'resumen';
  fichaVerPestana(_fichaTab);
  fichaCiclo(c).catch(() => {});
}
window.fichaVerPestana = (k) => {
  _fichaTab = k;
  document.querySelectorAll('[data-ficha] [data-ficha-sec]').forEach(el => { el.style.display = el.dataset.fichaSec === k ? '' : 'none'; });
  document.querySelectorAll('[data-ficha-tab]').forEach(b => b.classList.toggle('active', b.dataset.fichaTab === k));
};
// Su ciclo vigente: la píldora de arriba y el aro de entrenamiento del resumen.
async function fichaCiclo(c) {
  if (typeof cicEstado !== 'function' || typeof entResumenCiclos !== 'function') return;
  const { data } = await sb.from('fases').select('id, cliente_id, nombre, fecha_inicio, semanas, estado, visible_cliente, orden').eq('cliente_id', c.id);
  const e = cicEstado((data || []).filter(f => f.estado !== 'archivada'), fmt.hoy());
  const r = (await entResumenCiclos({ [c.id]: e }))[c.id];
  const pill = document.querySelector('[data-ficha-ciclo]');
  const det = document.getElementById('ficha-aro-entreno');
  if (r) {
    const semana = Math.min(Number(r.fase.semanas) || 99, Math.floor((r.lleva - 1) / 7) + 1);
    if (pill) { pill.textContent = `${r.fase.nombre || 'Ciclo'} · semana ${semana}${r.fase.semanas ? ` de ${r.fase.semanas}` : ''}`; pill.hidden = false; }
    const aro = document.querySelector('#ficha-aros .em-aro-card');
    if (aro && typeof entAro === 'function') aro.firstElementChild.outerHTML = entAro(r.pct, '', 72);
    if (det) det.textContent = r.planeadas ? `${r.hechas} de ${r.planeadas} entrenos del ciclo` : 'Su ciclo aún no tiene entrenos que tocaran';
  } else if (det) det.textContent = 'Sin ciclo vigente';
}

// ===== Mediciones corporales =====
// Registrar peso/%grasa es el momento en que la meta puede quedar vieja: el
// gasto se calcula sobre el peso. Por eso el modal recalcula la meta EN VIVO
// con los mismos ajustes del cliente (objetivo, g/kg de proteína, % de grasa)
// y muestra el delta contra la meta guardada — el coach decide si la actualiza
// y si la manda al Mealtracker. Nada se cambia sin que él lo pida.
function metaSugeridaDesdeMedicion(c, peso, grasaPct) {
  const objData = OBJETIVOS_KCAL.find(o => o.key === c.objetivo_calorico);
  const faltan = [];
  if (!peso) faltan.push('peso');
  if (!c.estatura_cm) faltan.push('estatura');
  if (!c.fecha_nacimiento) faltan.push('fecha de nacimiento');
  if (!c.sexo) faltan.push('sexo');
  if (!c.pal_factor && !c.nivel_actividad) faltan.push('nivel de actividad');
  if (!objData) faltan.push('objetivo calórico');
  if (faltan.length) return { faltan };
  const meta = calcMetaNutricional({
    peso,
    altura: c.estatura_cm,
    edad: helpers.edadDe(c.fecha_nacimiento),
    sexo: c.sexo,
    grasa_pct: grasaPct,
    pal: c.pal_factor || PAL_MAP[c.nivel_actividad],
    objetivo_pct: objData.pct,
    proteina_g_kg: c.proteina_g_kg,
    grasa_pct_kcal: c.grasa_pct_kcal,
  });
  return meta ? { meta, objetivo: objData } : { faltan: ['datos suficientes'] };
}

window.nuevaMedicion = async (clienteId) => {
  const _tok = abrirModalCargando('Nueva medición corporal');
  const [c, meds] = await Promise.all([db.clientes.get(clienteId), db.mediciones.listCliente(clienteId)]);
  if (!modalVigente(_tok)) return;
  const ult = meds.length ? meds[meds.length - 1] : null;
  window._medCliente = c;
  window._medUltima = ult;
  window._medMetaSugerida = null;
  openModal(modalShell('Nueva medición corporal', `
    ${ult ? `<div class="text-xs text-slate-500 mb-3">Última medición: <strong>${ult.peso ?? '—'} kg</strong>${ult.grasa_pct ? ` · ${ult.grasa_pct}% grasa` : ''}${ult.cintura ? ` · ${ult.cintura} cm cintura` : ''} · ${fmt.fechaCorta(ult.fecha)}</div>` : ''}
    <div class="grid grid-cols-2 gap-3">
      <div><label>Fecha</label><input id="me-fecha" type="date" value="${fmt.hoy()}"></div>
      <div><label>Peso (kg)</label><input id="me-peso" type="number" step="0.1" placeholder="${ult?.peso ?? '78.5'}" oninput="recalcComp()"></div>
      <div><label>% Grasa</label><input id="me-grasa" type="number" step="0.1" placeholder="${ult?.grasa_pct ?? '18.5'}" oninput="recalcComp()"></div>
      <div><label>Cintura (cm)</label><input id="me-cin" type="number" step="0.1" placeholder="${ult?.cintura ?? ''}"></div>
      <div><label>Cadera (cm)</label><input id="me-cad" type="number" step="0.1"></div>
      <div><label>Pecho (cm)</label><input id="me-pec" type="number" step="0.1"></div>
      <div><label>Brazo (cm)</label><input id="me-bra" type="number" step="0.1"></div>
      <div><label>Pierna (cm)</label><input id="me-pie" type="number" step="0.1"></div>
      <div class="col-span-2"><label>Notas</label><textarea id="me-notas" rows="2"></textarea></div>
    </div>
    <div id="me-comp-preview" class="mt-4 hidden bg-slate-50 rounded-xl p-3 text-xs">
      <div class="font-bold text-slate-700 mb-2">🧬 Estimaciones de composición corporal</div>
      <div id="me-comp-body"></div>
      <div class="text-slate-500 mt-2">Basado en peso + %grasa + edad + sexo + estatura del perfil. Estimaciones, no diagnóstico.</div>
      <div class="mt-2 pt-2 border-t border-slate-200">${tablaGrasaHtml()}</div>
    </div>
    <div id="me-meta-impacto" class="mt-3 hidden rounded-xl p-3 text-xs" style="background:#eff6ff;border:1px solid #bfdbfe"></div>
  `, `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn btn-secondary" onclick="guardarMedicion('${clienteId}', false)">Guardar solo la medición</button>
      <button id="me-btn-meta" class="btn btn-primary hidden" onclick="guardarMedicion('${clienteId}', true)">Guardar y actualizar meta</button>`));
};

// Panel de impacto: meta guardada vs meta recalculada con el peso nuevo.
window.renderImpactoMetaMedicion = () => {
  const c = window._medCliente;
  const box = $('#me-meta-impacto');
  const btn = $('#me-btn-meta');
  if (!c || !box) return;
  window._medMetaSugerida = null;
  btn?.classList.add('hidden');

  const peso = Number($('#me-peso')?.value);
  if (!peso) { box.classList.add('hidden'); return; }
  // Si no escriben %grasa, se usa el de la última medición: el método del
  // cálculo (Katch-McArdle vs Mifflin) depende de tenerlo o no.
  const grasaInput = $('#me-grasa')?.value;
  const grasa = grasaInput ? Number(grasaInput) : (window._medUltima?.grasa_pct ?? null);
  const grasaHeredada = !grasaInput && grasa != null;

  const r = metaSugeridaDesdeMedicion(c, peso, grasa);
  box.classList.remove('hidden');
  if (r.faltan) {
    box.innerHTML = `<div class="text-amber-700">Para ver si esta medición cambia la meta falta en el perfil: <strong>${r.faltan.join(', ')}</strong>. Complétalo en "✎ Editar" y vuelve a intentar.</div>`;
    return;
  }
  const nueva = r.meta.redondeo;
  const act = { kcal: c.meta_calorias, p: c.meta_proteina_g, ca: c.meta_carbos_g, g: c.meta_grasas_g };
  const hayActual = !!act.kcal;
  const dK = hayActual ? nueva.kcal - act.kcal : null;
  const igual = hayActual && dK === 0 && nueva.proteina === act.p && nueva.carbos === act.ca && nueva.grasas === act.g;
  window._medMetaSugerida = { meta: r.meta, objetivo: r.objetivo, peso, grasa };

  const dLine = (label, nuevo, actual, color) => {
    const d = actual != null ? nuevo - actual : null;
    return `<div class="flex justify-between gap-2"><span style="color:${color};font-weight:600">${label}</span><span>${actual != null ? `<span class="text-slate-400">${actual}</span> → ` : ''}<strong>${nuevo}</strong>${d ? ` <span style="color:${d > 0 ? '#2563eb' : '#d97706'}">(${d > 0 ? '+' : ''}${d})</span>` : ''}</span></div>`;
  };

  box.innerHTML = `
    <div class="font-bold text-blue-900 mb-1">🎯 ¿Cambia la meta con este peso?</div>
    ${igual
      ? '<div class="text-emerald-700 font-semibold">No. Con este peso la meta da exactamente lo mismo que la guardada — no hace falta tocarla.</div>'
      : hayActual
        ? `<div class="text-blue-900 mb-2">Sí: recalculada con <strong>${peso} kg</strong>${grasa != null ? ` y ${grasa}% grasa${grasaHeredada ? ' (de la medición anterior)' : ''}` : ''} da <strong>${dK > 0 ? '+' : ''}${dK} kcal</strong> respecto a la guardada.</div>`
        : `<div class="text-blue-900 mb-2">Este cliente no tiene meta guardada. Con <strong>${peso} kg</strong> saldría así:</div>`}
    <div class="space-y-0.5 bg-white/70 rounded-lg p-2">
      ${dLine('Calorías', nueva.kcal, act.kcal, '#059669')}
      ${dLine('Proteína (g)', nueva.proteina, act.p, '#2563eb')}
      ${dLine('Carbos (g)', nueva.carbos, act.ca, '#d97706')}
      ${dLine('Grasas (g)', nueva.grasas, act.g, '#dc2626')}
    </div>
    <div class="text-blue-700 mt-2">${r.meta.metodo} · ${escapeHtml(r.objetivo.label)} · TDEE ${r.meta.tdee} · ritmo esperado ${r.meta.cambioSemanalKg > 0 ? '+' : ''}${r.meta.cambioSemanalKg} kg/semana</div>
    ${r.meta.avisos.map(a => `<div class="text-amber-700 bg-amber-50 rounded px-2 py-1 mt-1">⚠️ ${escapeHtml(a)}</div>`).join('')}
    <div class="text-slate-500 mt-2">${igual ? 'Guarda solo la medición.' : 'Tú decides: "Guardar solo la medición" deja la meta como está · "Guardar y actualizar meta" la cambia en el CRM y te pregunta si la mandas al Mealtracker.'}</div>`;
  if (!igual) btn?.classList.remove('hidden');
};

window.recalcComp = () => {
  const c = window._medCliente;
  if (!c) return;
  renderImpactoMetaMedicion();
  const peso = Number($('#me-peso')?.value);
  const grasa = Number($('#me-grasa')?.value);
  if (!peso) { $('#me-comp-preview')?.classList.add('hidden'); return; }
  const edad = helpers.edadDe(c.fecha_nacimiento);
  const comp = calcComposicionCorporal({ peso, grasa_pct: grasa || null, edad, sexo: c.sexo, altura_cm: c.estatura_cm });
  if (!comp) { $('#me-comp-preview')?.classList.add('hidden'); return; }
  const body = $('#me-comp-body');
  if (!body) return;
  body.innerHTML = `
    <div class="grid grid-cols-2 gap-2">
      ${comp.masa_grasa_kg != null ? `<div><span class="text-slate-500">Masa grasa:</span> <strong style="color:#f59e0b">${comp.masa_grasa_kg} kg</strong></div>` : ''}
      ${comp.masa_magra_kg != null ? `<div><span class="text-slate-500">Masa magra:</span> <strong style="color:#10b981">${comp.masa_magra_kg} kg</strong></div>` : ''}
      ${comp.masa_muscular_smm_kg != null ? `<div><span class="text-slate-500">Músculo esquel.:</span> <strong style="color:#3b82f6">${comp.masa_muscular_smm_kg} kg</strong></div>` : ''}
      ${comp.masa_osea_kg != null ? `<div><span class="text-slate-500">Masa ósea:</span> <strong style="color:#8b5cf6">${comp.masa_osea_kg} kg</strong></div>` : ''}
      ${comp.agua_corporal_L != null ? `<div><span class="text-slate-500">Agua corporal:</span> <strong style="color:#0ea5e9">${comp.agua_corporal_L} L</strong></div>` : ''}
      ${comp.masa_residual_kg != null ? `<div><span class="text-slate-500">Residual:</span> <strong style="color:#64748b">${comp.masa_residual_kg} kg</strong></div>` : ''}
    </div>`;
  $('#me-comp-preview')?.classList.remove('hidden');
};

window.guardarMedicion = async (clienteId, actualizarMeta = false) => {
  const num = (sel) => { const v = $(sel).value; return v ? Number(v) : null; };
  const fecha = $('#me-fecha').value || fmt.hoy();
  await db.mediciones.insert({
    cliente_id: clienteId,
    fecha,
    peso: num('#me-peso'),
    grasa_pct: num('#me-grasa'),
    cintura: num('#me-cin'),
    cadera: num('#me-cad'),
    pecho: num('#me-pec'),
    brazo: num('#me-bra'),
    pierna: num('#me-pie'),
    notas: $('#me-notas').value || null,
  });

  // Actualizar la meta es SIEMPRE decisión del coach: solo pasa si pulsó el
  // botón que lo dice, y aun así se le confirma el cambio exacto.
  const sug = window._medMetaSugerida;
  let metaCambiada = false;
  if (actualizarMeta && sug) {
    const r = sug.meta.redondeo;
    const ok = confirm(
      `Actualizar la meta nutricional con el peso nuevo (${sug.peso} kg)\n\n` +
      `Meta guardada: ${window._medCliente?.meta_calorias ? `${window._medCliente.meta_calorias} kcal · P${window._medCliente.meta_proteina_g} C${window._medCliente.meta_carbos_g} G${window._medCliente.meta_grasas_g}` : 'sin meta'}\n` +
      `Meta nueva:    ${r.kcal} kcal · P${r.proteina} C${r.carbos} G${r.grasas}\n\n` +
      `Esto cambia la meta en el CRM. ¿Confirmas?`
    );
    if (ok) {
      const { error } = await sb.from('clientes').update({
        meta_calorias: r.kcal,
        meta_proteina_g: r.proteina,
        meta_grasas_g: r.grasas,
        meta_carbos_g: r.carbos,
        meta_metodo: sug.meta.metodo,
        meta_argumento: sug.meta.argumento,
        meta_calculada_en: new Date().toISOString(),
      }).eq('id', clienteId);
      if (error) toastError(error.message);
      else {
        metaCambiada = true;
        invalidarCache('clientes');
        await registrarMetaHistorial(clienteId, {
          kcal: r.kcal, proteina_g: r.proteina, carbos_g: r.carbos, grasas_g: r.grasas,
          metodo: sug.meta.metodo,
          argumento: sug.meta.argumento,
          origen: 'calculo',
          nota: `Recalculada al registrar la medición del ${fecha}`,
          fecha,
          peso_kg: sug.peso,
          grasa_pct: sug.grasa ?? null,
          objetivo: sug.objetivo.label,
          objetivo_pct: sug.objetivo.pct,
          proteina_g_kg: window._medCliente?.proteina_g_kg ?? null,
          grasa_pct_kcal: sug.meta.grasa_pct_kcal ?? null,
          pal: window._medCliente?.pal_factor ?? null,
          bmr: sug.meta.bmr,
          tdee: sug.meta.tdee,
          cambio_semanal_kg: sug.meta.cambioSemanalKg,
        });
      }
    }
  }

  closeModal();
  toast(metaCambiada ? '✓ Medición guardada y meta actualizada' : 'Medición guardada');
  // Si la meta cambió, se ofrece mandarla al cliente (con su propia
  // confirmación mostrando la meta vieja y la nueva de su app).
  if (metaCambiada && mtConfigured()) await enviarMetaMealtracker(clienteId);
  await volverTrasGuardarCliente(clienteId, 'mediciones', 'metas');
};

window.eliminarMedicion = async (id, clienteId) => {
  if (!confirm('¿Eliminar esta medición?')) return;
  await db.mediciones.remove(id);
  await volverTrasGuardarCliente(clienteId, 'mediciones');
};

window.togglePendienteFicha = async (id, estado, clienteId) => {
  await db.pendientes.toggle(id, estado);
  await volverTrasGuardarCliente(clienteId, 'pendientes');
};

// =====================================================
// VIEW: MI NEGOCIO
// =====================================================
routes.negocio = async () => {
  cargando();
  const [clientes, allSegs, pagosAnio, pagadosHist] = await Promise.all([
    db.clientes.list(),
    db.seguimientos.listAll(),
    db.pagos.listAnio(_pagosYear),
    // Todos los pagos históricos (todos los años) para LTV e ingreso por canal reales
    sb.from('pagos').select('cliente_id, monto, moneda').eq('pagado', true).then(r => r.data || []),
  ]);

  const activos = clientes.filter(c => c.estado === 'activo');
  const finalizados = clientes.filter(c => c.estado === 'finalizado');
  const mesActual = fmt.mesActual();
  const mesAnt = (() => {
    // setMonth(-1) sobre un día 31 se desborda al mismo mes; calcular desde el día 1
    const [y, m] = mesActual.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  })();

  // Cobrado mes / mes anterior
  const cliPorId = porIdDe(clientes);
  const cobradoMesActual = pagosAnio.filter(p => p.mes === mesActual && p.pagado).reduce((s, p) => s + copPago(p, cliPorId), 0);
  const cobradoMesAnterior = pagosAnio.filter(p => p.mes === mesAnt && p.pagado).reduce((s, p) => s + copPago(p, cliPorId), 0);
  const cobradoAnio = pagosAnio.filter(p => p.pagado).reduce((s, p) => s + copPago(p, cliPorId), 0);
  const crecMes = cobradoMesAnterior > 0 ? Math.round(((cobradoMesActual - cobradoMesAnterior) / cobradoMesAnterior) * 100) : 0;

  // Retención: clientes que pagaron en mes anterior y también en mes actual
  const pagaronAnt = new Set(pagosAnio.filter(p => p.mes === mesAnt && p.pagado).map(p => p.cliente_id));
  const pagaronAct = new Set(pagosAnio.filter(p => p.mes === mesActual && p.pagado).map(p => p.cliente_id));
  const retenidos = [...pagaronAnt].filter(id => pagaronAct.has(id)).length;
  const retencion = pagaronAnt.size > 0 ? Math.round((retenidos / pagaronAnt.size) * 100) : null;

  // LTV (de finalizados): suma HISTÓRICA de pagos por cliente (todos los años)
  const ltvPorCliente = {};
  for (const p of pagadosHist) {
    ltvPorCliente[p.cliente_id] = (ltvPorCliente[p.cliente_id] || 0) + copPago(p, cliPorId);
  }
  const ltvVals = finalizados.map(c => ltvPorCliente[c.id] || 0).filter(v => v > 0);
  const ltv = ltvVals.length ? ltvVals.reduce((a, b) => a + b, 0) / ltvVals.length : null;

  // Adherencia global últimas 4 sem
  const adhUltimas = allSegs.filter(s => {
    const dias = fmt.diasDesde(s.fecha);
    return dias <= 28;
  }).map(helpers.promedioAdh).filter(v => v !== null);
  const adhGlobal = adhUltimas.length ? adhUltimas.reduce((a, b) => a + b, 0) / adhUltimas.length : null;

  // Conversión por canal
  const porCanal = {};
  for (const c of clientes) {
    const ch = c.canal_adquisicion || 'sin canal';
    if (!porCanal[ch]) porCanal[ch] = { count: 0, ingreso: 0 };
    porCanal[ch].count++;
    porCanal[ch].ingreso += ltvPorCliente[c.id] || 0;
  }
  const canalesOrdenados = Object.entries(porCanal).sort((a, b) => b[1].ingreso - a[1].ingreso);

  // Plateau: clientes con 4 semanas seguidas con adherencia ±1 punto
  const plateau = activos.filter(c => {
    const segs = allSegs.filter(s => s.cliente_id === c.id).sort((a, b) => b.semana.localeCompare(a.semana)).slice(0, 4);
    if (segs.length < 4) return false;
    const proms = segs.map(helpers.promedioAdh).filter(v => v !== null);
    if (proms.length < 4) return false;
    const min = Math.min(...proms), max = Math.max(...proms);
    return (max - min) < 1.5;
  });

  // Próximos a renovar (próximos 7 días)
  const diaHoy = new Date().getDate();
  const proxRenovar = activos.filter(c => {
    if (c.sin_cobro || !c.dia_pago) return false;
    const diff = c.dia_pago - diaHoy;
    return diff > 0 && diff <= 7;
  });

  // Nuevos este mes
  const nuevosMes = clientes.filter(c => c.fecha_inicio && c.fecha_inicio.slice(0, 7) === mesActual).length;

  // «Cómo va tu equipo» y la encuesta de la app (antes en Inicio): se pintan
  // al terminar de armar la pantalla.
  setTimeout(() => {
    if (typeof inicioEquipo === 'function') inicioEquipo('inicio-equipo');
    if (typeof encPintarInicio === 'function') encPintarInicio(activos, clientes);
    // La página de venta: visitas, hasta dónde bajan y cuántos tocan «Escríbeme».
    if (typeof landingPintar === 'function') { if (typeof landingRefrescar === 'function') landingRefrescar(); landingPintar('negocio-landing'); }
  }, 0);
  view.innerHTML = `
    <div class="mb-5">
      <h2 class="text-2xl font-bold text-slate-900">Mi negocio</h2>
      <p class="text-sm text-slate-500">Indicadores del coaching · ${_pagosYear}</p>
    </div>
    <div class="em-inicio-fila mb-4" data-negocio-equipo>
      <div class="card" data-equipo>
        <h3 class="em-h3" style="margin-bottom:12px">Cómo va tu equipo</h3>
        <div id="inicio-equipo" class="text-sm text-slate-500">Calculando…</div>
      </div>
      <div class="card" data-inicio-encuesta>
        <h3 class="em-h3" style="margin-bottom:4px">Encuesta de la app</h3>
        <div id="inicio-encuesta" class="text-sm text-slate-500">Calculando…</div>
      </div>
    </div>
    <div class="card mb-4" data-negocio-landing>
      <h3 class="em-h3" style="margin-bottom:2px">Tu página de venta</h3>
      <div id="negocio-landing" class="text-sm text-slate-500">Calculando…</div>
    </div>

    <div class="em-par-kpis">
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
      <div class="card">
        <div class="text-xs font-semibold text-slate-500 uppercase mb-1">Cobrado este mes</div>
        <div class="text-2xl font-bold text-emerald-600">${fmt.moneyCop(cobradoMesActual)}</div>
        <div class="text-xs mt-1 ${crecMes >= 0 ? 'text-emerald-600' : 'text-red-600'}">${crecMes >= 0 ? '+' : ''}${crecMes}% vs mes ant.</div>
      </div>
      <div class="card">
        <div class="text-xs font-semibold text-slate-500 uppercase mb-1">Acumulado año</div>
        <div class="text-2xl font-bold">${fmt.moneyCop(cobradoAnio)}</div>
        <div class="text-xs text-slate-500 mt-1">${pagosAnio.filter(p => p.pagado).length} pagos</div>
      </div>
      <div class="card">
        <div class="text-xs font-semibold text-slate-500 uppercase mb-1">Retención mensual</div>
        <div class="text-2xl font-bold ${retencion === null ? 'text-slate-400' : retencion >= 80 ? 'text-emerald-600' : retencion >= 60 ? 'text-amber-600' : 'text-red-600'}">${retencion === null ? '—' : retencion + '%'}</div>
        <div class="text-xs text-slate-500 mt-1">${retenidos} de ${pagaronAnt.size} siguen</div>
      </div>
      <div class="card">
        <div class="text-xs font-semibold text-slate-500 uppercase mb-1">Adherencia global</div>
        <div class="text-2xl font-bold ${adhGlobal === null ? 'text-slate-400' : adhGlobal >= 7.5 ? 'text-emerald-600' : adhGlobal >= 5 ? 'text-amber-600' : 'text-red-600'}">${adhGlobal === null ? '—' : adhGlobal.toFixed(1) + '/10'}</div>
        <div class="text-xs text-slate-500 mt-1">${adhUltimas.length} registros</div>
      </div>
    </div>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
      <div class="card">
        <div class="text-xs font-semibold text-slate-500 uppercase mb-1">Activos</div>
        <div class="text-3xl font-bold">${activos.length}</div>
        <div class="text-xs text-slate-500 mt-1">+${nuevosMes} este mes</div>
      </div>
      <div class="card">
        <div class="text-xs font-semibold text-slate-500 uppercase mb-1">En pausa</div>
        <div class="text-3xl font-bold text-orange-600">${clientes.filter(c => c.estado === 'pausa').length}</div>
      </div>
      <div class="card">
        <div class="text-xs font-semibold text-slate-500 uppercase mb-1">LTV promedio</div>
        <div class="text-2xl font-bold">${ltv === null ? '—' : fmt.moneyCop(ltv)}</div>
        <div class="text-xs text-slate-500 mt-1">histórico · ${ltvVals.length} finalizados</div>
      </div>
      <div class="card">
        <div class="text-xs font-semibold text-slate-500 uppercase mb-1">Renuevan en 7d</div>
        <div class="text-3xl font-bold text-amber-600">${proxRenovar.length}</div>
        <div class="text-xs text-slate-500 mt-1">próximos pagos</div>
      </div>
    </div>
    </div>

    ${(() => {
      // Compliance global últimas 8 semanas
      const sems = [];
      for (let i = 7; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i * 7);
        sems.push(fmt.semanaISO(d));
      }
      const labelsSem = sems.map(s => fmt.labelSemana(s));
      // Score 0-100 por semana; fallback a adherencia subjetiva ×10 para registros viejos
      const promPorSem = (scoreCampo, adhCampo) => sems.map(sem => {
        const regs = allSegs.filter(s => s.semana === sem);
        const vals = regs.map(s => s[scoreCampo] != null ? s[scoreCampo] : (s[adhCampo] != null ? s[adhCampo] * 10 : null)).filter(v => v !== null);
        return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      });
      // Solo cuentan los ACTIVOS: un cliente en pausa que igual reportó
      // empujaba el porcentaje por encima de 100 %.
      const idsActivos = new Set(activos.map(c => c.id));
      const pctCumplimiento = sems.map(sem => {
        const con = new Set(allSegs.filter(s => s.semana === sem && idsActivos.has(s.cliente_id)).map(s => s.cliente_id)).size;
        return activos.length > 0 ? Math.round((con / activos.length) * 100) : 0;
      });
      return `
      <div class="em-par-graficas">
      <div class="card mb-6">
        <div class="flex items-baseline justify-between mb-3 flex-wrap gap-2">
          <h3 class="font-bold text-slate-900">Tendencia de cumplimiento · 8 semanas (%)</h3>
          <div>
            ${legendDot('#3b82f6', 'Entreno')}
            ${legendDot('#10b981', 'Alimentación')}
          </div>
        </div>
        ${lineChart([
          { label: 'Entreno', color: '#3b82f6', points: promPorSem('score_entreno', 'adherencia_entreno') },
          { label: 'Alimentación', color: '#10b981', points: promPorSem('score_alim_metas', 'adherencia_alimentacion') },
        ], labelsSem, { width: 640, height: 220, escalaFija: true, yMin: 0, yMax: 100, unidad: '%', decimales: 0, area: false })}
      </div>

      <div class="card mb-6">
        <div class="flex items-baseline justify-between mb-3 flex-wrap gap-2">
          <h3 class="font-bold text-slate-900">% de clientes con seguimiento semanal</h3>
          <span class="text-xs text-slate-500">cuántos de tus ${activos.length} activos tuvieron registro cada semana</span>
        </div>
        ${lineChart([
          { label: 'Cumplimiento', color: '#f59e0b', points: pctCumplimiento },
        ], labelsSem, { width: 640, height: 210, escalaFija: true, yMin: 0, yMax: 100, unidad: '%', decimales: 0 })}
      </div>
      </div>
      `;
    })()}

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="card">
        <h3 class="font-bold text-slate-900 mb-4">Conversión por canal <span class="text-xs font-normal text-slate-400">(ingreso histórico)</span></h3>
        ${canalesOrdenados.length === 0 ? '<p class="text-sm text-slate-500">Sin datos.</p>' :
          canalesOrdenados.map(([canal, info]) => {
            const pct = clientes.length > 0 ? Math.round((info.count / clientes.length) * 100) : 0;
            return `
              <div class="mb-3">
                <div class="flex justify-between text-sm mb-1">
                  <span class="font-medium capitalize">${canal}</span>
                  <span class="text-slate-500"><strong>${info.count}</strong> clientes · ${fmt.moneyCop(info.ingreso)}</span>
                </div>
                <div class="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div class="h-full bg-gradient-to-r from-emerald-400 to-emerald-600 rounded-full" style="width:${pct}%"></div>
                </div>
              </div>
            `;
          }).join('')}
      </div>

      ${plateau.length > 0 ? `
      <div class="card">
        <h3 class="font-bold text-slate-900 mb-4 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-amber-500"></span>Clientes en plateau (4 sem)</h3>
        <div class="space-y-2">
          ${plateau.map(c => `
            <div class="flex items-center gap-3 p-2 hover:bg-slate-50 rounded-xl cursor-pointer" onclick="verCliente('${c.id}')">
              ${helpers.avatar(c.nombre, 9)}
              <div class="flex-1"><div class="font-medium text-sm">${escapeHtml(c.nombre)}</div></div>
              <button class="btn btn-secondary btn-sm">Ver</button>
            </div>`).join('')}
        </div>
      </div>` : ''}

      ${proxRenovar.length > 0 ? `
      <div class="card">
        <h3 class="font-bold text-slate-900 mb-4 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-emerald-500"></span>Próximos a renovar (7 días)</h3>
        <div class="space-y-2">
          ${proxRenovar.map(c => `
            <div class="flex items-center gap-3 p-2 hover:bg-slate-50 rounded-xl">
              ${helpers.avatar(c.nombre, 9)}
              <div class="flex-1">
                <div class="font-medium text-sm">${escapeHtml(c.nombre)}</div>
                <div class="text-xs text-slate-500">Día ${c.dia_pago} · ${fmt.money(c.monto, c.moneda)}</div>
              </div>
            </div>`).join('')}
        </div>
      </div>` : ''}
    </div>
  `;
};

// =====================================================
// GUÍAS DE LOS AGENTES
// =====================================================
// Un agente genérico da consejos genéricos. Estos dos ya leen bien los datos;
// lo que no pueden adivinar es CÓMO decide este coach: si prioriza adherencia
// o precisión, si odia los ejercicios de máquina, si a su gente le habla de
// usted. Eso se escribe una vez y se aplica siempre.
//
// Los ejemplos NO se guardan solos: viven de placeholder y hay un botón para
// copiarlos al campo si quieres arrancar desde ahí y editarlo.
const GUIA_EJEMPLO_ALIM = `Trabajo con gente de oficina en Colombia; la comida real es arepa, arroz, huevo, pollo, fríjol.
Priorizo adherencia sobre precisión: prefiero un cambio que sí van a hacer.
La proteína es lo primero que miro; las calorías van después.
Nunca les pongo alimentos que no aparezcan ya en su registro.
Háblales de tú, corto, sin regaños. Nada de "deberías".`;

const GUIA_EJEMPLO_MT = `Háblales de tú, corto y cálido. Nunca los regañes por lo que comieron.
Si preguntan por una comida típica colombiana, respóndeles con esa, no con una versión "fit".
Cuando pidan ideas, propón cosas que se consigan en tienda de barrio.
Si alguien dice que no llegó a la proteína, dale UNA solución concreta, no una lista de cinco.
No hables de dietas de moda ni de suplementos.`;

const GUIA_EJEMPLO_ENT = `Entreno fuerza con base en patrones, no en músculos sueltos.
Prefiero barra y mancuerna; la máquina solo si hay lesión o es accesorio final.
Progresión: primero repeticiones dentro del rango, después peso.
Nunca más de 6 ejercicios por sesión ni más de 60 minutos.
Si hay una lesión anotada en la ficha, esa manda sobre cualquier progresión.`;

const GUIA_CAMPOS = {
  alim: { sel: '#st-guia-alim', ejemplo: () => GUIA_EJEMPLO_ALIM },
  ent:  { sel: '#st-guia-ent',  ejemplo: () => GUIA_EJEMPLO_ENT },
  mt:   { sel: '#st-guia-mt',   ejemplo: () => GUIA_EJEMPLO_MT },
};

window.usarEjemploGuia = (cual) => {
  const campo = $(GUIA_CAMPOS[cual]?.sel);
  if (!campo) return;
  if (campo.value.trim() && !confirm('Ya escribiste algo ahí. ¿Lo reemplazo por el ejemplo?')) return;
  campo.value = GUIA_CAMPOS[cual].ejemplo();
  campo.focus();
};

// Atajo desde el panel de cada agente: te lleva a Ajustes y te deja el cursor
// en SU campo, resaltado. Sin esto, "configúralo en Ajustes" es una caminata.
window.abrirGuiaAgente = async (cual) => {
  await navigate('ajustes');
  setTimeout(() => {
    const caja = $('#ajustes-agentes');
    const campo = $(GUIA_CAMPOS[cual]?.sel);
    if (caja) caja.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (campo) {
      campo.focus();
      campo.style.transition = 'box-shadow .3s';
      campo.style.boxShadow = '0 0 0 3px rgba(16,185,129,0.35)';
      setTimeout(() => { campo.style.boxShadow = ''; }, 1800);
    }
  }, 120);
};

// =====================================================
// VIEW: AJUSTES
// =====================================================
routes.ajustes = async () => {
  view.innerHTML = `
    <h2 class="text-2xl font-bold text-slate-900 mb-5">Ajustes</h2>

    <!-- En el computador, dos columnas: lo corto a la izquierda y los agentes
         (lo largo) a la derecha. En el teléfono, una debajo de la otra. -->
    <div class="em-ajustes">
    <div class="em-ajustes-col">
    <div class="card max-w-xl mb-4">
      <h3 class="font-bold text-slate-900 mb-4">Conversión USD → COP</h3>
      <div>
        <label>Tasa actual</label>
        <div class="flex items-center gap-2">
          <span class="text-sm text-slate-500">1 USD =</span>
          <input id="st-rate" type="number" class="w-40 font-bold" value="${_settings.usd_cop_rate}">
          <span class="text-sm text-slate-500">COP</span>
        </div>
        <p class="text-xs text-slate-500 mt-2">Se usa para sumar pagos en USD a los totales en COP.</p>
      </div>
    </div>

    <div class="card max-w-xl mb-4">
      <h3 class="font-bold text-slate-900 mb-4">Tu cuenta</h3>
      <div>
        <label>Tu nombre (para el saludo)</label>
        <input id="st-nombre" value="${escapeHtml(_settings.nombre_coach)}">
      </div>
    </div>

    <div class="card max-w-xl mb-4">
      <h3 class="font-bold text-slate-900 mb-1">Conexión Mealtracker</h3>
      ${mtApiBase()
        ? `<div class="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 mb-3">🔒 Conectado por la <strong>API segura de coach</strong>. Puedes activar RLS en el Supabase del Mealtracker (ver <code>docs/mealtracker_rls.sql</code>) para cerrar el acceso público.</div>`
        : (window.MEALTRACKER_URL && window.MEALTRACKER_ANON_KEY
          ? `<div class="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 mb-3">⚠️ Conectado en <strong>modo directo</strong> (anon key de <code>config.js</code>). Funciona, pero cualquiera con esa key pública puede leer los datos. Recomendado: llena los campos de abajo para pasar a la API segura.</div>`
          : `<div class="bg-slate-50 rounded-xl p-3 text-xs text-slate-600 mb-3">Sin conexión configurada. Llena los campos de abajo (recomendado) o pon la anon key en <code>config.js</code>.</div>`)}

      <div class="text-xs font-bold text-slate-600 uppercase mb-2">🔒 Conexión segura por API (recomendada)</div>
      <div class="grid grid-cols-2 gap-3">
        <div><label>URL de la app Mealtracker</label><input id="st-mt-url" autocomplete="off" placeholder="https://tu-mealtracker.vercel.app" value="${escapeHtml(_settings.mealtracker_app_url || '')}"></div>
        <div><label>Contraseña del coach</label><input id="st-mt-pass" type="password" autocomplete="new-password" value="${escapeHtml(_settings.mealtracker_coach_password || '')}"></div>
      </div>
      <p class="text-xs text-slate-500 mt-2">Es la misma contraseña del dashboard de coach del Mealtracker (COACH_PASSWORD). Requiere que el dominio del CRM esté en <code>ALLOWED_ORIGINS</code> del proyecto mealtracker en Vercel.</p>

      ${mtConfigured() ? `
      <div class="mt-4 pt-4 border-t border-slate-100">
        <p class="text-xs text-slate-500 mb-2">Los clientes se vinculan solos cuando el nombre coincide. Si algún nombre no coincide 100%, puedes vincularlos a mano:</p>
        <button class="btn btn-secondary" onclick="abrirSyncMealtracker()">🔗 Revisar / vincular manualmente</button>
      </div>` : ''}
    </div>
    </div>

    <div class="em-ajustes-col">
    <div class="card max-w-xl mb-4" id="ajustes-agentes">
      <h3 class="font-bold text-slate-900 mb-1">🤖 Cómo quieres que trabajen tus agentes</h3>
      <p class="text-xs text-slate-500 mb-4">
        Los tres ya saben hacer su trabajo. Aquí les dices <strong>tu método</strong>: con qué criterio
        decides, qué miras primero, cómo le hablas a tu gente. Los dos primeros trabajan para ti;
        el tercero le contesta a tu cliente en su app.
        Es opcional — si los dejas vacíos siguen funcionando igual que hoy.
        No cambia el formato de lo que entregan ni les da permiso para escribir solos.
      </p>

      <div class="mb-4">
        <label>🥗 Agente de alimentación <span class="font-normal text-slate-400">— el análisis semanal de Nutrición</span></label>
        <textarea id="st-guia-alim" rows="6" placeholder="${escapeHtml(GUIA_EJEMPLO_ALIM)}">${escapeHtml(_settings.guia_alimentacion || '')}</textarea>
        <div class="flex items-center justify-between mt-1">
          <p class="text-xs text-slate-500">Se aplica cuando pides el análisis con IA de una semana.</p>
          <button class="text-xs text-emerald-700 font-semibold" onclick="usarEjemploGuia('alim')">Ver un ejemplo</button>
        </div>
      </div>

      <div class="mb-4">
        <label>🏋️ Agente de entrenamiento <span class="font-normal text-slate-400">— el que arma y ajusta rutinas</span></label>
        <textarea id="st-guia-ent" rows="6" placeholder="${escapeHtml(GUIA_EJEMPLO_ENT)}">${escapeHtml(_settings.guia_entrenamiento || '')}</textarea>
        <div class="flex items-center justify-between mt-1">
          <p class="text-xs text-slate-500">Se aplica cuando le pides algo al agente dentro de Entrenamiento.</p>
          <button class="text-xs text-emerald-700 font-semibold" onclick="usarEjemploGuia('ent')">Ver un ejemplo</button>
        </div>
      </div>

      <div class="pt-4 border-t border-slate-100">
        <label>📱 Asistente de la app del cliente <span class="font-normal text-slate-400">— el que le contesta a él en el Mealtracker</span></label>
        <textarea id="st-guia-mt" rows="6" placeholder="${escapeHtml(GUIA_EJEMPLO_MT)}">${escapeHtml(_settings.guia_mealtracker || '')}</textarea>
        <div class="flex items-start justify-between gap-3 mt-1">
          <p class="text-xs text-slate-500">
            Este lo lee <strong>el cliente</strong>, no tú: es el asistente de su app. Se aplica cuando pide consejo,
            ideas de comida o un plan. <strong>No toca el registro de comidas</strong> — esos gramos y calorías salen de
            la base de alimentos, no de una opinión, y ahí no se negocia.
          </p>
          <button class="text-xs text-emerald-700 font-semibold flex-shrink-0" onclick="usarEjemploGuia('mt')">Ver un ejemplo</button>
        </div>
        <p class="text-[11px] text-slate-400 mt-2">
          Vive aquí porque es tu voz, no la de la app. El Mealtracker la lee de este CRM cada pocos minutos:
          la guardas y a los 5 minutos ya la están usando tus clientes, sin volver a desplegar nada.
        </p>
      </div>
    </div>

    </div>
    </div>

    <div class="flex gap-2 max-w-xl em-ajustes-botones">
      <button class="btn btn-primary" onclick="guardarAjustes()">Guardar ajustes</button>
      <button class="btn btn-danger ml-auto" id="lo">Cerrar sesión</button>
    </div>
  `;
  $('#lo').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });
};

window.guardarAjustes = async () => {
  const s = {
    usd_cop_rate: Number($('#st-rate').value) || 4000,
    nombre_coach: $('#st-nombre').value.trim() || 'Coach',
  };
  if ($('#st-guia-alim')) s.guia_alimentacion = $('#st-guia-alim').value.trim() || null;
  if ($('#st-guia-ent')) s.guia_entrenamiento = $('#st-guia-ent').value.trim() || null;
  if ($('#st-guia-mt')) s.guia_mealtracker = $('#st-guia-mt').value.trim() || null;
  if ($('#st-mt-url')) {
    s.mealtracker_app_url = $('#st-mt-url').value.trim() || null;
    s.mealtracker_coach_password = $('#st-mt-pass').value || null;
    // Forzar re-login y refrescar caches con las nuevas credenciales
    localStorage.removeItem('mt_coach_token');
    _mtUsersCache = null;
  }
  await db.settings.save(s);
  toast('Guardado');
  routes.ajustes();
};

// ===== Sincronización con Mealtracker =====
window.abrirSyncMealtracker = async () => {
  openModal(modalShell('🔗 Sincronizar clientes con Mealtracker', `
    <div class="text-sm text-slate-600 mb-4">Buscando usuarios en el Mealtracker…</div>
    <div id="sync-loading" class="text-center py-6">
      <div class="text-slate-400">⏳ Cargando…</div>
    </div>
    <div id="sync-content" class="hidden"></div>
  `, `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
      <button id="sync-save-btn" class="btn btn-primary hidden" onclick="guardarSyncMealtracker()">Guardar vínculos</button>`), { wide: true });

  const [clientes, mtUsers] = await Promise.all([
    db.clientes.list(),
    listarClientesMealtracker(true), // force refresh
  ]);

  if (mtUsers.length === 0) {
    $('#sync-loading').innerHTML = '<div class="text-red-600 text-sm">No se pudo conectar al Mealtracker o no hay usuarios. Verifica las credenciales en Ajustes.</div>';
    return;
  }

  // Agrupar usuarios del mealtracker por nombre normalizado (uso el más reciente si hay dupes)
  const mtPorNombre = {};
  for (const u of mtUsers) {
    const n = normalizeName(u.name);
    if (!mtPorNombre[n]) mtPorNombre[n] = [];
    mtPorNombre[n].push(u);
  }

  // Matching por cada cliente CRM
  const matches = clientes.map(c => {
    const opciones = mtUsers.map(u => ({
      user_id: u.user_id,
      name: u.name,
      score: similitudNombre(c.nombre, u.name),
    })).sort((a, b) => b.score - a.score);
    const top = opciones[0];
    const sugerido = top && top.score >= 60 ? top : null;
    return { cliente: c, sugerido, opciones: opciones.slice(0, 5), yaVinculado: c.mealtracker_id };
  });

  window._syncMatches = matches;

  $('#sync-loading').classList.add('hidden');
  $('#sync-save-btn').classList.remove('hidden');
  $('#sync-content').classList.remove('hidden');
  $('#sync-content').innerHTML = `
    <p class="text-xs text-slate-500 mb-3">
      Encontré <strong>${mtUsers.length}</strong> usuarios en el Mealtracker.
      Confirma o corrige los matches sugeridos.
    </p>
    <div class="space-y-2 max-h-[60vh] overflow-y-auto scrollbar-thin">
      ${matches.map((m, i) => {
        const c = m.cliente;
        const s = m.sugerido;
        const yaOK = c.mealtracker_id && m.opciones.find(o => o.user_id === c.mealtracker_id);
        return `
          <div class="flex items-center gap-3 p-3 rounded-xl ${yaOK ? 'bg-emerald-50' : (s ? 'bg-white ring-1 ring-slate-200' : 'bg-amber-50')}">
            <div class="w-40 shrink-0 font-semibold text-sm">${escapeHtml(c.nombre)}</div>
            <div class="flex-1">
              <select id="sync-sel-${i}" class="text-xs" data-cliente-id="${c.id}">
                <option value="">— sin vincular —</option>
                ${m.opciones.map(o => {
                  const preSel = c.mealtracker_id === o.user_id || (s && s.user_id === o.user_id && !c.mealtracker_id);
                  return `<option value="${o.user_id}" ${preSel ? 'selected' : ''}>${escapeHtml(o.name)} · ${o.score}% · ${o.user_id.slice(0, 8)}…</option>`;
                }).join('')}
              </select>
            </div>
            <div class="w-16 text-right text-xs ${yaOK ? 'text-emerald-700 font-semibold' : (s?.score >= 90 ? 'text-emerald-700 font-semibold' : s?.score >= 70 ? 'text-amber-700' : 'text-slate-500')}">
              ${yaOK ? '✓ vinculado' : (s ? s.score + '% match' : 'sin match')}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
};

window.guardarSyncMealtracker = async () => {
  const matches = window._syncMatches || [];
  let vinculados = 0, desvinculados = 0;
  for (let i = 0; i < matches.length; i++) {
    const sel = $(`#sync-sel-${i}`);
    if (!sel) continue;
    const nuevoId = sel.value || null;
    const clienteId = sel.dataset.clienteId;
    const yaTenia = matches[i].cliente.mealtracker_id;
    if (nuevoId !== yaTenia) {
      await sb.from('clientes').update({ mealtracker_id: nuevoId }).eq('id', clienteId);
      if (nuevoId) vinculados++;
      else desvinculados++;
    }
  }
  invalidarCache('clientes');
  closeModal();
  toast(`✓ ${vinculados} vinculado(s) · ${desvinculados} desvinculado(s)`);
  routes.ajustes();
};

// =====================================================
// BOOT
// =====================================================
if (!window.SUPABASE_URL || window.SUPABASE_URL.includes('TU-PROYECTO')) {
  bootScreen.innerHTML = `
    <div class="card max-w-md text-center">
      <h2 class="font-bold text-lg mb-2">⚠️ Falta configuración</h2>
      <p class="text-sm text-slate-600">Edita el archivo <code class="bg-slate-100 px-1.5 py-0.5 rounded">config.js</code> y pon ahí la URL y la "anon key" de tu proyecto Supabase.</p>
    </div>`;
} else {
  checkSession();
}

// PWA: service worker para instalar en el celular y carga rápida / respaldo offline
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// =====================================================
// NIVELES DE ANÁLISIS · los mismos en todo el CRM
// =====================================================
// Espejo de api/_niveles.js. Está duplicado porque el CRM es un script plano
// y no puede importar del lado del servidor; si cambias uno, cambia el otro.
//
// El costo: después de 3 preguntas en un nivel se muestra el PROMEDIO REAL
// de tus últimas preguntas en ese lugar (registrarCostoIa lo anota al
// terminar cada una). Antes, un rango estimado con los precios actuales.
//
// Espejo de api/_niveles.js (modelos) y ESFUERZO_RUTINAS (el agente de
// rutinas y del calendario piensa un escalón más en cada nivel).
const NIVELES_IA = {
  rapido: {
    etiqueta: '⚡ Rápido',
    modelo: 'claude-sonnet-5-5',
    ayuda: 'Consultar datos y cambios sencillos. Responde en segundos.',
    // Rangos estimados en COP (se reemplazan por el promedio real).
    costo: { insight: [250, 400], chat: [30, 60], rutinas: [2, 5] },
  },
  profundo: {
    etiqueta: '🧠 Profundo',
    modelo: 'claude-opus-5-5',
    ayuda: 'Le pides criterio: qué ajustar, qué falta, cómo adaptar.',
    costo: { insight: [320, 560], chat: [70, 130], rutinas: [120, 240] },
  },
  muy_profundo: {
    etiqueta: '🔬 Muy profundo',
    modelo: 'claude-opus-5-5',
    ayuda: 'Lo máximo. Piensa largo antes de responder; también tarda más.',
    costo: { insight: [480, 1000], chat: [120, 240], rutinas: [200, 450] },
  },
};
const NIVEL_IA_DEFECTO = 'profundo';

// Lo que puede hacer cada nivel según dónde estás. Sale al pasar el mouse
// por encima del botón, para elegir con ese marco de referencia.
const NIVEL_QUE_HACE = {
  rutinas: {
    rapido: { titulo: 'Rápido · consultas y cambios chicos', puede: ['Buscar ejercicios y alternativas', 'Ver pesos, días y lo que ha entrenado', 'Agregar, quitar o cambiar un ejercicio', 'Mover un día en el calendario'], ojo: 'No arma rutinas completas ni revisa el ciclo.' },
    profundo: { titulo: 'Profundo · armar y ajustar con tu método', puede: ['Crear una rutina o un ciclo completo', 'Ajustar volumen, orden y descansos', 'Revisar el calendario antes de entregar', 'Variantes: más desafiante, sin peso, en casa'], ojo: 'El recomendado para crear rutinas.' },
    muy_profundo: { titulo: 'Muy profundo · casos difíciles', puede: ['Lesiones o limitaciones a respetar', 'Rediseñar el ciclo entero', 'Equilibrar varias rutinas y días a la vez'], ojo: 'Piensa más: tarda y cuesta más.' },
  },
  chat: {
    rapido: { titulo: 'Rápido · preguntas de datos', puede: ['Quién no ha pagado o está por vencer', 'Cuántos días entrenó o registró alguien', 'Qué comió ayer, su peso, sus mediciones'], ojo: 'Responde en segundos.' },
    profundo: { titulo: 'Profundo · análisis con criterio', puede: ['Por qué un cliente no avanza', 'Qué le ajustarías esta semana', 'Comparar clientes o semanas'], ojo: 'Para pedirle opinión, no solo datos.' },
    muy_profundo: { titulo: 'Muy profundo · análisis largo', puede: ['Varios meses de un cliente', 'Muchos clientes a la vez', 'Preguntas con varias partes'], ojo: 'Piensa más: tarda y cuesta más.' },
  },
  insight: {
    rapido: { titulo: 'Rápido · lectura corta', puede: ['Lo principal de su semana', 'Una o dos cosas a ajustar'], ojo: 'Para revisar muchos clientes rápido.' },
    profundo: { titulo: 'Profundo · revisión completa', puede: ['Oportunidades concretas por comida', 'Proteína, calorías y adherencia de la semana', 'Qué decirle y cómo'], ojo: 'El recomendado.' },
    muy_profundo: { titulo: 'Muy profundo · lo más detallado', puede: ['Patrones de varias semanas', 'Propuestas paso a paso', 'Casos con condiciones de salud'], ojo: 'Piensa más: tarda y cuesta más.' },
  },
};

// La elección se recuerda por pantalla: el nivel que quieres para las
// oportunidades no tiene por qué ser el que quieres para preguntar "cuántos
// días entrena Fulano".
function nivelIaGuardado(donde) {
  try {
    const v = localStorage.getItem(`crm_nivel_${donde}`);
    if (NIVELES_IA[v]) return v;
  } catch (e) { /* navegador sin storage: se usa el de por defecto */ }
  return donde === 'chat' ? 'rapido' : NIVEL_IA_DEFECTO;
}
function guardarNivelIa(donde, nivel) {
  if (!NIVELES_IA[nivel]) return;
  try { localStorage.setItem(`crm_nivel_${donde}`, nivel); } catch (e) {}
}

// El costo real: se anota lo que costó cada pregunta (en COP) por lugar y
// nivel; se guardan las últimas 20 en este navegador.
function registrarCostoIa(donde, nivel, cop) {
  if (!NIVELES_IA[nivel] || !(cop >= 0)) return;
  try {
    const k = `crm_costo_${donde}_${nivel}`;
    const l = JSON.parse(localStorage.getItem(k) || '[]');
    l.push(Math.round(cop));
    localStorage.setItem(k, JSON.stringify(l.slice(-20)));
  } catch (e) { /* sin storage: queda el estimado */ }
}
function costoRealIa(donde, nivel) {
  try {
    const l = JSON.parse(localStorage.getItem(`crm_costo_${donde}_${nivel}`) || '[]').filter(n => n >= 0);
    if (l.length < 3) return null;
    return { prom: Math.round(l.reduce((a, b) => a + b, 0) / l.length), n: l.length };
  } catch (e) { return null; }
}
window.registrarCostoIa = registrarCostoIa;
window.costoRealIa = costoRealIa;

// El selector de tres botones. `donde` decide qué costo y qué ayuda se
// muestran ('insight', 'chat' o 'rutinas') y bajo qué llave se recuerda.
function selectorNivelHTML(donde, nivelActual, alCambiar) {
  const lugar = NIVEL_QUE_HACE[donde] || NIVEL_QUE_HACE.chat;
  return `
    <div class="nivel-sel" data-nivel-donde="${donde}">
      ${Object.entries(NIVELES_IA).map(([k, n]) => {
        const real = costoRealIa(donde, k);
        const [min, max] = n.costo[donde] || n.costo[donde === 'chat' ? 'chat' : 'insight'];
        const costo = real ? `≈ ${real.prom.toLocaleString('es-CO')} COP` : `${min}-${max} COP`;
        const q = lugar[k] || {};
        const costoTxt = real ? `Promedio real de tus últimas ${real.n} preguntas aquí.` : 'Costo estimado por pregunta; con 3 preguntas aquí verás tu promedio real.';
        return `
          <button type="button" class="nivel-btn ${k === nivelActual ? 'active' : ''}" data-nivel="${k}"
                  onclick="${alCambiar}('${k}')" aria-describedby="nivel-ayuda-${donde}-${k}">
            <span class="nivel-nombre">${n.etiqueta}</span>
            <span class="nivel-costo" data-nivel-costo>${costo}${real ? ' <span class="nivel-real">prom.</span>' : ''}</span>
            <span class="nivel-ayuda" role="tooltip" id="nivel-ayuda-${donde}-${k}" data-nivel-ayuda>
              <b>${escapeHtml(q.titulo || n.ayuda)}</b>
              ${(q.puede || []).length ? `<span class="nivel-ayuda-t">Puede:</span><ul>${q.puede.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>` : ''}
              ${q.ojo ? `<span class="nivel-ayuda-ojo">${escapeHtml(q.ojo)}</span>` : ''}
              <span class="nivel-ayuda-costo">${costoTxt}</span>
            </span>
          </button>`;
      }).join('')}
    </div>`;
}
window.selectorNivelHTML = selectorNivelHTML;
window.nivelIaGuardado = nivelIaGuardado;
window.guardarNivelIa = guardarNivelIa;

// ── Trabajo largo en curso ──────────────────────────────────────────────
// Lo consultan el auto-actualizador (para no recargar encima) y cualquier
// otra cosa que no deba interrumpir una generación de varios segundos.
// Es un CONTADOR, no un booleano: si dos cosas corren a la vez, la primera en
// terminar no debe desbloquear a la otra.
let _trabajosEnCurso = 0;
window.marcarTrabajo = (activo) => {
  _trabajosEnCurso = Math.max(0, _trabajosEnCurso + (activo ? 1 : -1));
};
window.hayTrabajoEnCurso = () => _trabajosEnCurso > 0;
// Aviso del navegador si intentas cerrar la pestaña a media generación.
window.addEventListener('beforeunload', (e) => {
  if (_trabajosEnCurso > 0) { e.preventDefault(); e.returnValue = ''; }
});

// ── Auto-actualización del CRM ──────────────────────────────────────────
// El CRM es una SPA que el coach deja abierta días: sin esto, una versión
// nueva no se veía hasta recargar a mano. Pero recargar EN LA CARA (al volver
// a la pestaña) es molesto: la página se pone gris y vuelve a cargar.
// Ahora:
//   · La firma son las versiones (?v=…) de los archivos que pide la página.
//     Solo cambian cuando se publica algo de verdad (la ETag del servidor
//     podía variar sin que cambiara nada y recargaba sin motivo).
//   · Se revisa cada 5 minutos y al salir o volver a la pestaña; si hay
//     versión nueva, la recarga se hace SOLO mientras la pestaña no se ve
//     (estás en otra). Al volver, ya está la nueva, en la misma sección.
//   · Nunca con una ventana abierta ni a mitad de una generación con IA.
(() => {
  let firma = null;
  let nueva = false;
  let recargado = false;
  const leerFirma = async () => {
    try {
      const r = await fetch('/', { cache: 'no-store' });
      if (!r.ok) return null;
      const html = await r.text();
      const v = (html.match(/[\w-]+\.(?:js|css)\?v=[\w.-]+/g) || []).sort().join('|');
      return v || null;
    } catch (e) { return null; }
  };
  leerFirma().then(f => { firma = f; });
  const sePuede = () => !(modal && !modal.classList.contains('hidden'))
    && !(typeof hayTrabajoEnCurso === 'function' && hayTrabajoEnCurso());
  const recargarSiNoSeVe = () => {
    if (!nueva || recargado || document.visibilityState !== 'hidden' || !sePuede()) return;
    recargado = true;
    try { if (typeof recordarVista === 'function') recordarVista(); } catch (e) { /* nada */ }
    location.reload();
  };
  const chequear = async () => {
    if (recargado || !firma) return;
    if (!nueva) {
      const f = await leerFirma();
      if (f && f !== firma) nueva = true;
    }
    recargarSiNoSeVe();
  };
  document.addEventListener('visibilitychange', () => { chequear(); });
  setInterval(chequear, 5 * 60 * 1000);
})();

// =====================================================
// CONSUMO DE IA · Tablero de tokens y costo por cliente
// Lee la tabla ia_uso (la llena api/chat.js del Mealtracker). Muestra
// totales del período, tabla por cliente y detalle de mensajes.
// =====================================================
let _iaPeriod = 'mes'; // 'dia' | 'semana' | 'mes'
let _iaTab = 'consumo'; // 'consumo' | 'mensajes' — qué sub-vista de IA se muestra
let _iaMsgCliente = ''; // filtro de cliente en la sub-vista de mensajes ('' = todos)

function _iaDesde(period) {
  const d = new Date();
  if (period === 'dia') { d.setHours(0, 0, 0, 0); return d.toISOString(); }
  if (period === 'semana') { d.setDate(d.getDate() - 7); return d.toISOString(); }
  // mes: primer día del mes en curso
  const m = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0);
  return m.toISOString();
}

const _usd = (n) => `$${(Number(n) || 0).toFixed(Math.abs(Number(n) || 0) < 1 ? 3 : 2)}`;
const _cop = (n) => `COP ${Math.round((Number(n) || 0) * (Number(_settings.usd_cop_rate) || 4000)).toLocaleString('es-CO')}`;
const _fmtDateTime = (s) => { try { return new Date(s).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return s; } };

routes.ia = async () => {
  cargando('Cargando consumo…');
  const desde = _iaDesde(_iaPeriod);
  const { data, error } = await sb.from('ia_uso')
    .select('cliente_nombre,modelo,accion,input_tokens,output_tokens,cache_read,cache_write,costo_usd,creado_en,mensaje')
    .gte('creado_en', desde)
    .order('creado_en', { ascending: false });

  if (error) {
    view.innerHTML = `<div class="card text-red-600">No se pudo leer el consumo: ${error.message}.<br><span class="text-slate-500 text-sm">Si la tabla no existe aún, corre el bloque <code>ia_uso</code> del schema.sql en Supabase.</span></div>`;
    return;
  }

  const rows = data || [];
  // Agregado por cliente
  const porCliente = {};
  let totCosto = 0, totTokens = 0, totMsgs = 0, totCacheRead = 0, totInputAll = 0;
  for (const r of rows) {
    const nombre = r.cliente_nombre || '(sin nombre)';
    const tk = (r.input_tokens || 0) + (r.output_tokens || 0) + (r.cache_read || 0) + (r.cache_write || 0);
    // Entrada total y qué parte vino del caché (al ~10% del precio): el
    // termómetro del ahorro del prompt compartido.
    const inputAll = (r.input_tokens || 0) + (r.cache_read || 0) + (r.cache_write || 0);
    if (!porCliente[nombre]) porCliente[nombre] = { nombre, msgs: 0, tokens: 0, costo: 0, planes: 0, cacheRead: 0, inputAll: 0 };
    porCliente[nombre].msgs++;
    porCliente[nombre].tokens += tk;
    porCliente[nombre].costo += Number(r.costo_usd || 0);
    porCliente[nombre].cacheRead += (r.cache_read || 0);
    porCliente[nombre].inputAll += inputAll;
    if (r.accion === 'plan') porCliente[nombre].planes++;
    totCosto += Number(r.costo_usd || 0); totTokens += tk; totMsgs++;
    totCacheRead += (r.cache_read || 0); totInputAll += inputAll;
  }
  const pctCache = (cr, ia) => ia > 0 ? Math.round(cr / ia * 100) : 0;
  const lista = Object.values(porCliente).sort((a, b) => b.costo - a.costo);
  const activos = lista.length;
  const proyMes = _iaPeriod === 'dia' ? totCosto * 30 : _iaPeriod === 'semana' ? totCosto * 4.3 : totCosto;

  const periodoLabel = { dia: 'Hoy', semana: 'Últimos 7 días', mes: 'Este mes' }[_iaPeriod];
  const tab = (k, txt) => `<button class="toggle-btn ${_iaPeriod === k ? 'active' : ''}" onclick="switchIaPeriod('${k}')">${txt}</button>`;
  const vtab = (k, txt) => `<button class="toggle-btn ${_iaTab === k ? 'active' : ''}" onclick="switchIaTab('${k}')">${txt}</button>`;

  // ── Sub-vista MENSAJES: qué le escriben los clientes al chat, tal cual ──
  // (la columna `mensaje` la llena api/chat.js del Mealtracker en cada envío;
  // recortada a 500 caracteres). Sirve para analizar CÓMO usan la app.
  if (_iaTab === 'mensajes') {
    // Se excluyen las filas de prueba Y las filas viejas que guardaron el
    // bloque de CONTEXTO interno en vez del texto del cliente (bug corregido
    // en api/chat.js del Mealtracker: se veía "lo mismo" en todos). El texto
    // viejo puede empezar con salto de línea, por eso el trim().
    const conTexto = rows.filter(r => r.mensaje &&
      !String(r.mensaje).trim().startsWith('CONTEXTO DEL CLIENTE') &&
      r.cliente_nombre !== '__PRUEBA__' && r.cliente_nombre !== '__PING_CHAT__');
    const nombres = Array.from(new Set(conTexto.map(r => r.cliente_nombre || '(sin nombre)'))).sort((a, b) => a.localeCompare(b));
    if (_iaMsgCliente && !nombres.includes(_iaMsgCliente)) _iaMsgCliente = '';
    const filtradas = _iaMsgCliente ? conTexto.filter(r => (r.cliente_nombre || '(sin nombre)') === _iaMsgCliente) : conTexto;
    const esc = (t) => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    view.innerHTML = `
      <div class="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div>
          <h2 class="text-xl font-bold text-slate-900">Mensajes de los clientes</h2>
          <p class="text-xs text-slate-500 mt-1">Todo lo que escriben (o dictan) al chat del Mealtracker · ${periodoLabel}</p>
        </div>
        <div class="flex gap-2 flex-wrap items-center">
          <div class="flex gap-1">${vtab('consumo', '📊 Consumo')}${vtab('mensajes', '💬 Mensajes')}</div>
          <div class="flex gap-1">${tab('dia', 'Hoy')}${tab('semana', 'Semana')}${tab('mes', 'Mes')}</div>
        </div>
      </div>
      <div class="card">
        <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div class="text-sm text-slate-600">${filtradas.length} mensaje(s) · ${_iaMsgCliente ? escapeHtml(_iaMsgCliente) : `${nombres.length} cliente(s)`}</div>
          <select class="text-sm border border-slate-200 rounded-lg px-2 py-1.5 bg-white" onchange="filtrarIaMsgs(this.value)">
            <option value="">Todos los clientes</option>
            ${nombres.map(n => `<option value="${esc(n)}" ${n === _iaMsgCliente ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}
          </select>
        </div>
        ${filtradas.length === 0 ? '<div class="text-slate-500 text-sm py-6 text-center">Sin mensajes en este período. En cuanto los clientes escriban al chat, aparecerán aquí.</div>' : `
        <div>
          ${filtradas.slice(0, 500).map(r => `
            <div class="py-2 border-b border-slate-50">
              <div class="text-xs text-slate-400 mb-0.5"><strong class="text-slate-600">${escapeHtml(r.cliente_nombre || '(sin nombre)')}</strong> · ${_fmtDateTime(r.creado_en)} · ${r.accion === 'plan' ? '🍽 plan' : '💬 chat'}</div>
              <div class="text-sm text-slate-700">${escapeHtml(r.mensaje)}</div>
            </div>`).join('')}
          ${filtradas.length > 500 ? `<div class="text-xs text-slate-400 pt-2">Mostrando los 500 más recientes de ${filtradas.length}.</div>` : ''}
        </div>`}
        <p class="text-xs text-slate-400 mt-3">Cada mensaje queda recortado a 500 caracteres. Útil para ver cómo le hablan a la app, qué piden y dónde se traban.</p>
      </div>`;
    return;
  }

  view.innerHTML = `
    <div class="flex items-center justify-between mb-4 flex-wrap gap-2">
      <div>
        <h2 class="text-xl font-bold text-slate-900">Consumo de IA</h2>
        <p class="text-xs text-slate-500 mt-1">Tokens y costo del chat del Mealtracker · ${periodoLabel}</p>
      </div>
      <div class="flex gap-2 flex-wrap items-center">
        <div class="flex gap-1">${vtab('consumo', '📊 Consumo')}${vtab('mensajes', '💬 Mensajes')}</div>
        <div class="flex gap-1">${tab('dia', 'Hoy')}${tab('semana', 'Semana')}${tab('mes', 'Mes')}</div>
      </div>
    </div>

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
      <div class="card"><div class="text-xs text-slate-500">Costo ${periodoLabel.toLowerCase()}</div><div class="text-2xl font-bold text-slate-900 mt-1">${_usd(totCosto)}</div><div class="text-xs text-slate-400">${_cop(totCosto)}</div></div>
      <div class="card"><div class="text-xs text-slate-500">${_iaPeriod === 'mes' ? 'Costo del mes' : 'Proyección a 30 días'}</div><div class="text-2xl font-bold text-slate-900 mt-1">${_usd(proyMes)}</div><div class="text-xs text-slate-400">${_cop(proyMes)}</div></div>
      <div class="card"><div class="text-xs text-slate-500">Mensajes</div><div class="text-2xl font-bold text-slate-900 mt-1">${totMsgs.toLocaleString('es-CO')}</div><div class="text-xs text-slate-400">${activos} cliente(s) activo(s)</div></div>
      <div class="card"><div class="text-xs text-slate-500">Tokens</div><div class="text-2xl font-bold text-slate-900 mt-1">${(totTokens / 1000).toFixed(0)}K</div><div class="text-xs ${pctCache(totCacheRead, totInputAll) >= 40 ? 'text-emerald-600' : 'text-slate-400'}" title="Porcentaje de la entrada servido desde el caché (cuesta ~10% del precio normal). Más alto = más ahorro.">${pctCache(totCacheRead, totInputAll)}% servido de caché</div></div>
    </div>

    <div class="card">
      ${lista.length === 0 ? '<div class="text-slate-500 text-sm py-6 text-center">Sin actividad en este período. En cuanto los clientes usen el chat, aparecerá aquí.</div>' : `
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead><tr class="text-left text-slate-400 border-b border-slate-100">
            <th class="py-2 pr-3 font-medium">Cliente</th>
            <th class="py-2 px-3 font-medium text-right">Mensajes</th>
            <th class="py-2 px-3 font-medium text-right">Planes</th>
            <th class="py-2 px-3 font-medium text-right">Tokens</th>
            <th class="py-2 px-3 font-medium text-right" title="Parte de la entrada servida desde caché (~10% del precio). Más alto = más barato.">% caché</th>
            <th class="py-2 px-3 font-medium text-right">Costo</th>
            <th class="py-2 pl-3 font-medium text-right">≈ COP</th>
          </tr></thead>
          <tbody>
            ${lista.map(c => `
              <tr class="border-b border-slate-50 hover:bg-slate-50 cursor-pointer" onclick="verClienteIA(${JSON.stringify(c.nombre).replace(/"/g, '&quot;')})">
                <td class="py-2 pr-3 font-medium text-slate-800">${c.nombre}</td>
                <td class="py-2 px-3 text-right text-slate-600">${c.msgs}</td>
                <td class="py-2 px-3 text-right text-slate-600">${c.planes || '·'}</td>
                <td class="py-2 px-3 text-right text-slate-600">${(c.tokens / 1000).toFixed(0)}K</td>
                <td class="py-2 px-3 text-right ${pctCache(c.cacheRead, c.inputAll) >= 40 ? 'text-emerald-600 font-semibold' : 'text-slate-500'}">${pctCache(c.cacheRead, c.inputAll)}%</td>
                <td class="py-2 px-3 text-right font-semibold text-slate-900">${_usd(c.costo)}</td>
                <td class="py-2 pl-3 text-right text-slate-400">${_cop(c.costo)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p class="text-xs text-slate-400 mt-3">Toca un cliente para ver sus mensajes y en qué se fue el gasto.</p>`}
    </div>`;
};

window.switchIaPeriod = (k) => { _iaPeriod = k; routes.ia(); };
window.switchIaTab = (k) => { _iaTab = k; routes.ia(); };
window.filtrarIaMsgs = (nombre) => { _iaMsgCliente = nombre; routes.ia(); };

// ── Recordatorio de pago manual: lista los deudores, confirma y envía ──
window.enviarRecordatoriosPago = async () => {
  toast('Buscando deudores…');
  const lista = await mtApiPost('/api/push-send', { mode: 'list_debtors' });
  if (!lista || !lista.ok) { toast('No se pudo consultar (revisa la conexión con el Mealtracker en Ajustes).'); return; }
  const deudores = lista.deudores || [];
  if (deudores.length === 0) { openModal('<div class="text-center py-4"><p class="text-slate-700">🎉 Nadie está en deuda hoy — no hay a quién recordarle.</p><button class="btn btn-secondary btn-sm mt-4" onclick="closeModal()">Cerrar</button></div>'); return; }
  const conPush = deudores.filter(d => d.tiene_push);
  const sinPush = deudores.filter(d => !d.tiene_push);
  const esc = (t) => String(t).replace(/"/g, '&quot;');
  // Los que tienen push: fila CON checkbox (marcado por defecto) para elegir
  // a quién sí y a quién no.
  const filaChk = (d) => `<label class="flex items-center justify-between py-2 border-b border-slate-50 text-sm cursor-pointer">
      <span class="flex items-center gap-2 min-w-0">
        <input type="checkbox" class="pago-chk" data-nombre="${esc(d.nombre)}" checked onchange="actualizarConteoPago()" style="width:16px;height:16px;flex-shrink:0">
        <span class="text-slate-800 truncate">${d.nombre}</span>
      </span>
      <span class="text-xs text-emerald-600 flex-shrink-0">${d.dias_vencido}d vencido</span>
    </label>`;
  const filaInfo = (d) => `<div class="flex items-center justify-between py-1.5 border-b border-slate-50 text-sm">
      <span class="text-slate-500">${d.nombre}</span>
      <span class="text-xs text-slate-400">sin push · no le llega</span>
    </div>`;
  openModal(`
    <div class="flex items-center justify-between mb-3">
      <h3 class="font-bold text-slate-900">Enviar recordatorio de pago</h3>
      <button class="btn btn-ghost btn-sm" onclick="closeModal()">✕</button>
    </div>
    <p class="text-sm text-slate-600 mb-1">Marca a quién enviarle (destildá a quien NO quieras molestar hoy):</p>
    <div class="overflow-y-auto mb-3" style="max-height:45vh">
      ${conPush.map(filaChk).join('') || '<p class="text-slate-500 text-sm py-2">Ninguno de los deudores tiene el push activo.</p>'}
      ${sinPush.length ? `<p class="text-xs text-slate-400 mt-3 mb-1">${sinPush.length} deudor(es) SIN push activo (no les llega — que lo activen en su app):</p>${sinPush.map(filaInfo).join('')}` : ''}
    </div>
    <div class="flex gap-2 justify-end items-center">
      <button class="btn btn-secondary btn-sm" onclick="closeModal()">Cancelar</button>
      <button id="btn-enviar-pago" class="btn btn-primary btn-sm" ${conPush.length ? '' : 'disabled'} onclick="confirmarEnvioPago()">Enviar a <span id="cnt-pago">${conPush.length}</span></button>
    </div>`, { wide: true });
};

// Actualiza el número del botón según los checkboxes marcados.
window.actualizarConteoPago = () => {
  const n = document.querySelectorAll('.pago-chk:checked').length;
  const cnt = document.getElementById('cnt-pago');
  const btn = document.getElementById('btn-enviar-pago');
  if (cnt) cnt.textContent = n;
  if (btn) btn.disabled = n === 0;
};

window.confirmarEnvioPago = async () => {
  const names = Array.from(document.querySelectorAll('.pago-chk:checked')).map(el => el.dataset.nombre);
  if (names.length === 0) { toast('No marcaste a nadie.'); return; }
  toast('Enviando…');
  const res = await mtApiPost('/api/push-send', { mode: 'send_payment_all', names });
  if (!res) { toast('No hubo respuesta del servidor.'); return; }
  openModal(`
    <div class="text-center py-3">
      <div class="text-3xl mb-2">${res.enviados > 0 ? '✅' : '⚠️'}</div>
      <p class="text-slate-800 font-semibold mb-1">${res.enviados > 0 ? `Enviado a ${res.enviados} cliente(s)` : 'No se envió a nadie'}</p>
      ${res.destinatarios && res.destinatarios.length ? `<p class="text-xs text-slate-500 mb-4">${res.destinatarios.join(', ')}</p>` : ''}
      ${res.causa ? `<p class="text-xs text-amber-700 mb-4">${res.causa}</p>` : ''}
      <button class="btn btn-secondary btn-sm" onclick="closeModal()">Listo</button>
    </div>`);
};

window.verHistorialPago = async () => {
  openModal('<div class="card">Cargando…</div>', { wide: true });
  const { data, error } = await sb.from('push_pago_log')
    .select('creado_en,enviados,destinatarios')
    .order('creado_en', { ascending: false })
    .limit(90);
  if (error) { modalContent.innerHTML = `<div class="text-red-600 text-sm">No se pudo leer el historial: ${error.message}.<br>Si la tabla no existe aún, corre el bloque <code>push_pago_log</code> del schema.sql.</div>`; return; }
  const rows = data || [];
  openModal(`
    <div class="flex items-center justify-between mb-3">
      <h3 class="font-bold text-slate-900">Historial de recordatorios de pago</h3>
      <button class="btn btn-secondary btn-sm" onclick="closeModal()">Cerrar</button>
    </div>
    ${rows.length === 0 ? '<p class="text-slate-500 text-sm py-4">Todavía no has enviado ningún recordatorio de pago.</p>' : `
    <div class="overflow-y-auto" style="max-height:60vh">
      <table class="w-full text-sm">
        <thead><tr class="text-left text-slate-400 border-b border-slate-100">
          <th class="py-2 pr-3 font-medium">Fecha</th>
          <th class="py-2 px-3 font-medium text-right">Enviados</th>
          <th class="py-2 pl-3 font-medium">A quiénes</th>
        </tr></thead>
        <tbody>
          ${rows.map(r => `<tr class="border-b border-slate-50 align-top">
            <td class="py-2 pr-3 text-slate-600 whitespace-nowrap">${_fmtDateTime(r.creado_en)}</td>
            <td class="py-2 px-3 text-right font-semibold text-slate-900">${r.enviados || 0}</td>
            <td class="py-2 pl-3 text-slate-600">${Array.isArray(r.destinatarios) ? r.destinatarios.join(', ') : '—'}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`}`, { wide: true });
};

window.verClienteIA = async (nombre) => {
  openModal('<div class="card">Cargando…</div>', { wide: true });
  const desde = _iaDesde(_iaPeriod);
  const { data, error } = await sb.from('ia_uso')
    .select('creado_en,accion,modelo,input_tokens,output_tokens,cache_read,cache_write,costo_usd,mensaje')
    .eq('cliente_nombre', nombre)
    .gte('creado_en', desde)
    .order('creado_en', { ascending: false })
    .limit(200);
  if (error) { modalContent.innerHTML = `<div class="card text-red-600">${error.message}</div>`; return; }
  const rows = data || [];
  const totCosto = rows.reduce((s, r) => s + Number(r.costo_usd || 0), 0);
  openModal(`
    <div class="flex items-center justify-between mb-3">
      <div><h3 class="font-bold text-slate-900">${nombre}</h3><p class="text-xs text-slate-500">${rows.length} mensaje(s) · ${_usd(totCosto)} · ${_cop(totCosto)}</p></div>
      <button class="btn btn-secondary btn-sm" onclick="closeModal()">Cerrar</button>
    </div>
    <div class="overflow-y-auto" style="max-height:60vh">
      ${rows.length === 0 ? '<div class="text-slate-500 text-sm py-4">Sin mensajes en este período.</div>' : rows.map(r => `
        <div class="py-2 border-b border-slate-50">
          <div class="flex items-center justify-between text-xs text-slate-400 mb-0.5">
            <span>${_fmtDateTime(r.creado_en)} · ${r.accion === 'plan' ? '🍽 plan' : '💬 registro'}</span>
            <span class="font-semibold text-slate-600">${_usd(r.costo_usd)} · ${((r.input_tokens||0)+(r.output_tokens||0)+(r.cache_read||0)+(r.cache_write||0)).toLocaleString('es-CO')} tk</span>
          </div>
          <div class="text-sm text-slate-700">${(String(r.mensaje || '').trim().startsWith('CONTEXTO DEL CLIENTE')
            ? '(texto no capturado — registro de una versión anterior de la app)'
            : (r.mensaje || '(sin texto)')).replace(/</g, '&lt;')}</div>
        </div>`).join('')}
    </div>`, { wide: true });
};

// Inyecta el botón "IA" en la barra de navegación clonando uno existente,
// así no hace falta editar el HTML del shell (que vive fuera de app.js).
(function addIaNav() {
  try {
    const anchor = document.querySelector('.nav-item');
    if (!anchor || document.querySelector('.nav-item[data-view="ia"]')) return;
    const btn = anchor.cloneNode(true);
    btn.dataset.view = 'ia';
    btn.classList.remove('active');
    btn.textContent = '🤖 IA';
    anchor.parentNode.appendChild(btn);
    btn.addEventListener('click', () => navigate('ia'));
  } catch (e) { /* si el shell cambia, no rompe nada */ }
})();

// =====================================================
// VIEW: NUTRICIÓN — qué comió el cliente esta semana
// =====================================================
// Lee EN VIVO el Mealtracker del cliente (history + historyDetail fusionados
// de todas sus cuentas) y arma, para una semana ISO:
//   · el resumen global graficado (kcal y macros día a día vs. su meta),
//   · el detalle de alimentos agregados de la semana,
//   · los que más calorías aportaron y los de mejor/peor densidad nutricional,
//   · patrones (horarios, entre semana vs. fin de semana, variabilidad),
//   · y las OPORTUNIDADES DE MEJORA que genera Claude para que el coach se
//     las diga al cliente (api/coach-insight.js).
//
// Todo el cálculo es local: acá no se inventan números, solo se agregan los
// que el cliente registró. La IA recibe ese análisis ya hecho, nunca la data
// cruda, y su trabajo es la LECTURA experta, no la aritmética.

// ─── Micronutrientes estimados ──────────────────────────────────────────
// Misma tabla y misma lógica que usa el Mealtracker en su panel de
// rendimiento: si el registro ya trae fibra/omega3/azúcar (los estima el LLM
// al registrar la comida) se usan tal cual; si es un registro viejo, se
// estima por palabra clave sobre los gramos del item.
// Valores por 1 g de alimento.
const NUT_MICRO_DB = {
  'arroz': { fiber: 0.004, omega3: 0, sugar: 0 },
  'pollo': { fiber: 0, omega3: 0.0001, sugar: 0 },
  'pechuga': { fiber: 0, omega3: 0.0001, sugar: 0 },
  'pescado': { fiber: 0, omega3: 0.012, sugar: 0 },
  'salmon': { fiber: 0, omega3: 0.022, sugar: 0 },
  'atun': { fiber: 0, omega3: 0.013, sugar: 0 },
  'sardina': { fiber: 0, omega3: 0.015, sugar: 0 },
  'huevo': { fiber: 0, omega3: 0.001, sugar: 0 },
  'avena': { fiber: 0.1, omega3: 0.0014, sugar: 0 },
  'banana': { fiber: 0.026, omega3: 0, sugar: 0 },
  'platano': { fiber: 0.026, omega3: 0, sugar: 0 },
  'manzana': { fiber: 0.024, omega3: 0, sugar: 0 },
  'palta': { fiber: 0.067, omega3: 0.0011, sugar: 0 },
  'aguacate': { fiber: 0.067, omega3: 0.0011, sugar: 0 },
  'arepa': { fiber: 0.03, omega3: 0, sugar: 0 },
  'pan': { fiber: 0.07, omega3: 0, sugar: 0 },
  'yogur': { fiber: 0, omega3: 0, sugar: 0 },
  'leche': { fiber: 0, omega3: 0, sugar: 0 },
  'queso': { fiber: 0, omega3: 0.001, sugar: 0 },
  'almendra': { fiber: 0.13, omega3: 0.0001, sugar: 0 },
  'mantequilla mani': { fiber: 0.06, omega3: 0.0001, sugar: 0 },
  'espinaca': { fiber: 0.022, omega3: 0.0014, sugar: 0 },
  'brocoli': { fiber: 0.026, omega3: 0.001, sugar: 0 },
  'lenteja': { fiber: 0.079, omega3: 0.001, sugar: 0 },
  'frijol': { fiber: 0.06, omega3: 0.001, sugar: 0 },
  'tomate': { fiber: 0.012, omega3: 0, sugar: 0 },
  'aceite oliva': { fiber: 0, omega3: 0.008, sugar: 0 },
  'nuez': { fiber: 0.067, omega3: 0.09, sugar: 0 },
  'nueces': { fiber: 0.067, omega3: 0.09, sugar: 0 },
  'chia': { fiber: 0.34, omega3: 0.178, sugar: 0 },
  'linaza': { fiber: 0.27, omega3: 0.228, sugar: 0 },
  'gaseosa': { fiber: 0, omega3: 0, sugar: 0.106 },
  'refresco': { fiber: 0, omega3: 0, sugar: 0.106 },
  'coca': { fiber: 0, omega3: 0, sugar: 0.106 },
  'jugo': { fiber: 0.002, omega3: 0, sugar: 0.09 },
  'chocolate': { fiber: 0.07, omega3: 0, sugar: 0.47 },
  'galleta': { fiber: 0.02, omega3: 0, sugar: 0.30 },
  'helado': { fiber: 0, omega3: 0, sugar: 0.21 },
  'postre': { fiber: 0.01, omega3: 0, sugar: 0.30 },
  'torta': { fiber: 0.01, omega3: 0, sugar: 0.35 },
  'pastel': { fiber: 0.01, omega3: 0, sugar: 0.35 },
  'dulce': { fiber: 0, omega3: 0, sugar: 0.55 },
  'miel': { fiber: 0, omega3: 0, sugar: 0.82 },
  'panela': { fiber: 0, omega3: 0, sugar: 0.95 },
  'azucar': { fiber: 0, omega3: 0, sugar: 1.0 },
  'mermelada': { fiber: 0.01, omega3: 0, sugar: 0.49 },
  'arequipe': { fiber: 0, omega3: 0, sugar: 0.50 },
  // Fruta y verdura: aquí están por su FIBRA. Todas con azúcar añadida 0 —
  // la fructosa de la fruta entera no es azúcar añadida.
  'mango': { fiber: 0.016, omega3: 0, sugar: 0 },
  'papaya': { fiber: 0.017, omega3: 0, sugar: 0 },
  'pina': { fiber: 0.014, omega3: 0, sugar: 0 },
  'sandia': { fiber: 0.004, omega3: 0, sugar: 0 },
  'melon': { fiber: 0.009, omega3: 0, sugar: 0 },
  'uva': { fiber: 0.009, omega3: 0, sugar: 0 },
  'fresa': { fiber: 0.02, omega3: 0, sugar: 0 },
  'mora': { fiber: 0.053, omega3: 0, sugar: 0 },
  'arandano': { fiber: 0.024, omega3: 0, sugar: 0 },
  'naranja': { fiber: 0.024, omega3: 0, sugar: 0 },
  'mandarina': { fiber: 0.018, omega3: 0, sugar: 0 },
  'pera': { fiber: 0.031, omega3: 0, sugar: 0 },
  'kiwi': { fiber: 0.03, omega3: 0.0004, sugar: 0 },
  'durazno': { fiber: 0.015, omega3: 0, sugar: 0 },
  'guayaba': { fiber: 0.054, omega3: 0, sugar: 0 },
  'zanahoria': { fiber: 0.028, omega3: 0, sugar: 0 },
  'lechuga': { fiber: 0.013, omega3: 0.0001, sugar: 0 },
  'pepino': { fiber: 0.005, omega3: 0, sugar: 0 },
  'ahuyama': { fiber: 0.011, omega3: 0, sugar: 0 },
  'papa': { fiber: 0.018, omega3: 0, sugar: 0 },
  'yuca': { fiber: 0.018, omega3: 0, sugar: 0 },
  'garbanzo': { fiber: 0.076, omega3: 0.001, sugar: 0 },
  'quinua': { fiber: 0.028, omega3: 0.0009, sugar: 0 },
};

// ── AZÚCAR AÑADIDA: la capa determinística ──────────────────────────────
// Gemela de la de src/foods.js del Mealtracker (misma regla, mismo
// resultado: los dos tableros tienen que decir el mismo número).
//
// El problema que resuelve: el campo `sugar` de cada item lo estima el
// modelo al registrar la comida, y devolvía la fructosa de la fruta entera
// — un banano entraba con 12-14 g y encabezaba "🍬 Azúcar añadida", con lo
// que el coach terminaba señalándole la fruta al cliente. La fructosa de la
// fruta entera NO es azúcar añadida: viene con fibra y agua, y ni la OMS ni
// la AHA la cuentan en el techo de azúcares libres. Lo que cuenta es lo que
// alguien le AGREGA a la comida.
const nutNormTxt = (s) => String(s || '')
  .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();

// Marcas que delatan azúcar agregada aunque la base sea fruta.
const NUT_MARCAS_AZUCAR = ['con azucar', 'azucarad', 'endulzad', 'almibar', 'confitad',
  'cristalizad', 'caramelizad', 'acaramelad', 'glasead', 'con miel', 'con panela',
  'con arequipe', 'leche condensada', 'sirope', 'jarabe', 'melao', 'melaza',
  'con mermelada', 'con chocolate', 'con nutella', 'con dulce', 'con helado'];
// Y las que confirman lo contrario (van primero: "café sin azúcar" contiene
// la palabra "azucar").
const NUT_MARCAS_SIN_AZUCAR = ['sin azucar', 'sin azucares', 'sin endulzar', 'cero azucar', 'zero'];

// Comida entera: nada de esto lleva azúcar añadida por definición.
const NUT_ENTEROS = new Set([
  'banano', 'banana', 'bananos', 'guineo', 'platano', 'maduro', 'manzana', 'manzanas',
  'pera', 'peras', 'naranja', 'naranjas', 'mandarina', 'mandarinas', 'limon', 'lima',
  'toronja', 'pomelo', 'mango', 'mangos', 'papaya', 'pina', 'sandia', 'melon',
  'uva', 'uvas', 'fresa', 'fresas', 'frutilla', 'frutillas', 'mora', 'moras',
  'arandano', 'arandanos', 'frambuesa', 'frambuesas', 'kiwi', 'kiwis', 'durazno',
  'duraznos', 'melocoton', 'ciruela', 'ciruelas', 'cereza', 'cerezas', 'granadilla',
  'maracuya', 'lulo', 'guayaba', 'guanabana', 'curuba', 'feijoa', 'mamey', 'nispero',
  'chirimoya', 'higo', 'higos', 'datil', 'datiles', 'coco', 'aguacate', 'palta',
  'fruta', 'frutas', 'macedonia',
  'tomate', 'tomates', 'lechuga', 'espinaca', 'espinacas', 'acelga', 'kale', 'rucula',
  'brocoli', 'coliflor', 'repollo', 'col', 'zanahoria', 'zanahorias', 'pepino',
  'calabacin', 'zapallo', 'ahuyama', 'auyama', 'calabaza', 'berenjena', 'pimenton',
  'pimiento', 'cebolla', 'ajo', 'apio', 'esparragos', 'habichuela', 'habichuelas',
  'arveja', 'arvejas', 'champinon', 'champinones', 'hongos', 'remolacha', 'rabano',
  'verdura', 'verduras', 'vegetales', 'ensalada',
  'papa', 'papas', 'yuca', 'batata', 'camote', 'name', 'arracacha', 'arroz', 'quinua',
  'quinoa', 'avena', 'maiz', 'mazorca', 'pasta', 'espagueti', 'fideos', 'macarrones',
  'frijol', 'frijoles', 'lenteja', 'lentejas', 'garbanzo', 'garbanzos', 'haba', 'habas',
  'soya', 'edamame',
  'pollo', 'pechuga', 'muslo', 'pavo', 'carne', 'res', 'lomo', 'cerdo', 'pescado',
  'salmon', 'atun', 'tilapia', 'mojarra', 'trucha', 'sardina', 'camaron', 'camarones',
  'huevo', 'huevos', 'clara', 'claras',
  'almendra', 'almendras', 'nuez', 'nueces', 'mani', 'cacahuate', 'pistacho',
  'pistachos', 'avellana', 'avellanas', 'chia', 'linaza', 'ajonjoli', 'semillas',
  'leche', 'yogur', 'yogurt', 'kefir', 'queso', 'quesito', 'cuajada', 'requeson',
  'aceite', 'mantequilla', 'ghee', 'agua', 'cafe', 'tinto', 'te', 'aromatica',
].map(nutNormTxt));

// Productos donde el azúcar añadida es la regla, aunque el nombre mencione
// una fruta ("jugo de mango", "torta de banano").
const NUT_VETO = new Set([
  'jugo', 'zumo', 'batido', 'smoothie', 'malteada', 'gaseosa', 'refresco', 'soda',
  'coca', 'pepsi', 'limonada', 'torta', 'pastel', 'ponque', 'galleta', 'galletas',
  'helado', 'postre', 'dulce', 'dulces', 'bombon', 'chocolatina', 'chocolate',
  'mermelada', 'arequipe', 'manjar', 'compota', 'nectar', 'cereal', 'granola',
  'barra', 'barrita', 'panela', 'azucar', 'miel', 'flan', 'gelatina', 'brownie',
  'muffin', 'donut', 'dona', 'churro', 'bocadillo', 'obleas', 'ketchup', 'salsa',
].map(nutNormTxt));
const NUT_VETO_FRASES = ['empanada dulce', 'avena en leche', 'arroz con leche',
  'leche condensada', 'cereal de caja', 'leche saborizada'].map(nutNormTxt);
const NUT_VETO_REGEX = [/\byogur(?:t)?\s+de\s+(?!cabra|oveja|bufala|vaca)/, /\bleche\s+de\s+sabor/];
// Excepciones: llevan palabra vetada pero son comida entera ("maíz dulce"),
// o son jugo sin azúcar agregada.
const NUT_PESE_AL_VETO = ['maiz dulce', 'mazorca dulce', 'batata dulce', 'papa dulce',
  'camote dulce', 'aji dulce', 'pimenton dulce', 'pimiento dulce', 'limon dulce',
  'jugo natural', 'zumo natural', 'jugo exprimido', 'jugo recien exprimido',
  'jugo de limon'].map(nutNormTxt);

// ¿Es comida entera sin azúcar agregada? Solo devuelve true cuando estamos
// SEGUROS: ante la duda, false y se respeta lo que estimó el modelo.
function nutEsComidaEntera(nombre) {
  const n = nutNormTxt(nombre);
  if (!n) return false;
  if (NUT_MARCAS_SIN_AZUCAR.some(m => n.includes(m))) return true;
  if (NUT_MARCAS_AZUCAR.some(m => n.includes(m))) return false;
  if (NUT_PESE_AL_VETO.some(f => n.includes(f))) return true;
  if (NUT_ENTEROS.has(n)) return true;
  if (NUT_VETO_FRASES.some(f => n.includes(f))) return false;
  if (NUT_VETO_REGEX.some(re => re.test(n))) return false;
  const palabras = n.split(' ').filter(Boolean);
  if (!palabras.length) return false;
  if (palabras.some(p => NUT_VETO.has(p))) return false;
  return palabras.some(p => NUT_ENTEROS.has(p));
}

// Antes comparaba con `toLowerCase()` a secas y con includes(): "café sin
// azucar" caía en la llave 'azucar' (1 g de azúcar por gramo de café) y
// "maíz dulce" en 'dulce'. Ahora normaliza tildes, va de la llave más larga
// a la más corta y exige que calce en límite de palabra.
const NUT_MICRO_KEYS = Object.keys(NUT_MICRO_DB).sort((a, b) => b.length - a.length);
function nutMicroKey(name) {
  const n = nutNormTxt(name);
  if (!n) return null;
  for (const key of NUT_MICRO_KEYS) {
    if (new RegExp(`(^| )${key}( |$)`).test(n)) return key;
  }
  return null;
}

// Gramos de un item a partir de su texto de cantidad ("120 g", "1 unidad (~50g)").
// Si no hay gramos declarados, se aproxima por calorías (1,5 kcal/g de mezcla).
function nutGramos(it) {
  const amt = String(it.amount || '').toLowerCase();
  const m = amt.match(/(\d+(?:[.,]\d+)?)\s*g\b/);
  if (m) return parseFloat(m[1].replace(',', '.'));
  const kcal = Number(it.kcal) || 0;
  return kcal > 0 ? kcal / 1.5 : 0;
}

function nutMicrosItem(it) {
  // La azúcar AÑADIDA se recalcula SIEMPRE, también sobre lo ya guardado:
  // las semanas viejas traen el número del modelo (un banano con 14 g) y son
  // justo las que el coach está mirando cuando lee la semana.
  const entera = nutEsComidaEntera(it.name);
  if (it.fiber != null || it.omega3 != null || it.sugar != null) {
    return {
      fiber: Number(it.fiber) > 0 ? Number(it.fiber) : 0,
      omega3: Number(it.omega3) > 0 ? Number(it.omega3) : 0,
      sugar: entera ? 0 : (Number(it.sugar) > 0 ? Number(it.sugar) : 0),
      estimado: false,
    };
  }
  const key = nutMicroKey(it.name);
  const grams = nutGramos(it);
  if (!key || grams <= 0) return { fiber: 0, omega3: 0, sugar: 0, estimado: true };
  const db = NUT_MICRO_DB[key];
  return {
    fiber: db.fiber * grams,
    omega3: db.omega3 * grams,
    sugar: entera ? 0 : db.sugar * grams,
    estimado: true,
  };
}

// ─── Utilidades de la semana ────────────────────────────────────────────
const NUT_DOW = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function nutFechasSemana(semanaISO) {
  const [ini] = semanaISOToRange(semanaISO);
  const out = [];
  const base = new Date(ini + 'T00:00:00');
  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

const nutR0 = (n) => Math.round(Number(n) || 0);
const nutR1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const nutPct = (v, meta) => (meta ? Math.round((v / meta) * 100) : null);

// Hora ("07:35") → número decimal, para promediar
function nutHoraNum(t) {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) + Number(m[2]) / 60;
}
function nutHoraTxt(h) {
  if (h == null) return '—';
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
}

// ─── EL ANÁLISIS ────────────────────────────────────────────────────────
// Devuelve un objeto plano y autoexplicado: lo pinta la vista y lo lee la IA.
function analizarNutricionSemana(d, semanaISO, cliente, pesoKg) {
  const [ini, fin] = semanaISOToRange(semanaISO);
  const goalsMT = goalsDeSemanaMT(d, semanaISO) || {};
  const meta = {
    kcal: goalsMT.kcal || Number(cliente?.meta_calorias) || null,
    p: goalsMT.p || Number(cliente?.meta_proteina_g) || null,
    c: goalsMT.c || Number(cliente?.meta_carbos_g) || null,
    g: goalsMT.g || Number(cliente?.meta_grasas_g) || null,
    // De dónde salió: la del Mealtracker manda (es la que ve el cliente en su
    // app); la de la ficha del CRM solo se usa si allá no hay ninguna.
    origen: goalsMT.kcal ? 'mealtracker' : (cliente?.meta_calorias ? 'crm' : null),
  };

  const fechas = nutFechasSemana(semanaISO);
  const history = d.history || {};
  const detalle = d.historyDetail || {};
  const wellbeing = d.wellbeing || {};

  // Agregado por alimento de TODA la semana
  const foods = new Map();
  // Agregado por tipo de comida (desayuno/almuerzo/…)
  const comidas = new Map();
  // Agregado por PLATO: la combinación de alimentos de una misma comida.
  // "Pollo + arroz + ensalada" repetido cuatro veces dice muchísimo más que
  // ver pollo, arroz y ensalada cada uno por su lado en tres rankings
  // distintos: es el plato que el cliente de verdad come, y es lo que hay
  // que tocar si algo hay que cambiar.
  const platos = new Map();

  const dias = fechas.map((fecha, i) => {
    const tot = history[fecha] || null;
    const det = Array.isArray(detalle[fecha]) ? detalle[fecha] : [];
    const kcal = nutR0(tot?.kcal);
    // Mismo criterio que resumenSemanaDeData() y que el Mealtracker.
    const registrado = diaRegistradoMT(tot, det);
    const micros = { fiber: 0, omega3: 0, sugar: 0 };
    let nItems = 0;
    const horas = [];

    for (const e of det) {
      const h = nutHoraNum(e.time);
      if (h != null) horas.push(h);
      const tipo = String(e.meal || 'sin tipo').toLowerCase();
      const cm = comidas.get(tipo) || { tipo, veces: 0, kcal: 0, p: 0, c: 0, g: 0, dias: new Set(), horas: [] };
      cm.veces++; cm.kcal += Number(e.kcal) || 0;
      cm.p += Number(e.p) || 0; cm.c += Number(e.c) || 0; cm.g += Number(e.g) || 0;
      cm.dias.add(fecha);
      if (h != null) cm.horas.push(h);
      comidas.set(tipo, cm);

      for (const it of (e.items || [])) {
        nItems++;
        const m = nutMicrosItem(it);
        micros.fiber += m.fiber; micros.omega3 += m.omega3; micros.sugar += m.sugar;
        const nombre = String(it.name || '').trim();
        if (!nombre) continue;
        const key = normalizeName(nombre);
        const f = foods.get(key) || {
          nombre, veces: 0, kcal: 0, p: 0, c: 0, g: 0, fiber: 0, sugar: 0, dias: new Set(), gramos: 0,
        };
        f.veces++;
        f.kcal += Number(it.kcal) || 0;
        f.p += Number(it.p) || 0;
        f.c += Number(it.c) || 0;
        f.g += Number(it.g) || 0;
        f.fiber += m.fiber;
        f.sugar += m.sugar;
        f.gramos += nutGramos(it);
        f.dias.add(fecha);
        foods.set(key, f);
      }

      // El plato: la firma es el conjunto de alimentos de esta comida,
      // ordenado alfabéticamente para que "arroz + pollo" y "pollo + arroz"
      // sean el mismo plato. Se piden 2 alimentos como mínimo: con uno solo
      // esto sería el ranking de alimentos otra vez.
      const nombresPlato = (e.items || [])
        .map(it => String(it.name || '').trim()).filter(Boolean);
      if (nombresPlato.length >= 2) {
        const firma = [...new Set(nombresPlato.map(normalizeName))].sort().join(' | ');
        const pl = platos.get(firma) || {
          firma, nombres: nombresPlato, veces: 0, kcal: 0, p: 0, c: 0, g: 0,
          fibra: 0, azucar: 0, dias: new Set(), tipos: new Map(), horas: [],
        };
        pl.veces++;
        for (const it of (e.items || [])) {
          pl.kcal += Number(it.kcal) || 0;
          pl.p += Number(it.p) || 0;
          pl.c += Number(it.c) || 0;
          pl.g += Number(it.g) || 0;
          const mm = nutMicrosItem(it);
          pl.fibra += mm.fiber; pl.azucar += mm.sugar;
        }
        pl.dias.add(fecha);
        pl.tipos.set(tipo, (pl.tipos.get(tipo) || 0) + 1);
        if (h != null) pl.horas.push(h);
        // El nombre legible se queda con la versión que tenga más alimentos
        // escritos (a veces la misma comida se registra más completa un día).
        if (nombresPlato.length > pl.nombres.length) pl.nombres = nombresPlato;
        platos.set(firma, pl);
      }
    }

    const wb = wellbeing[fecha] || null;
    // La meta que regía ESE día (no la de hoy): es contra la que se pinta el
    // calendario y las barras, igual que en el Mealtracker.
    const metaDia = goalsMTEnFecha(d, fecha);
    return {
      fecha,
      dow: NUT_DOW[i],
      finde: i >= 5,
      registrado,
      meta_dia: (metaDia.kcal || metaDia.p || metaDia.c || metaDia.g) ? metaDia : null,
      kcal,
      p: nutR0(tot?.p),
      c: nutR0(tot?.c),
      g: nutR0(tot?.g),
      agua: nutR0(tot?.water),
      comidas: det.length,
      items: nItems,
      primera: horas.length ? nutHoraTxt(Math.min(...horas)) : null,
      ultima: horas.length ? nutHoraTxt(Math.max(...horas)) : null,
      fibra: nutR1(micros.fiber),
      omega3: nutR1(micros.omega3),
      azucar: nutR1(micros.sugar),
      energia: wb?.energy ?? null,
      hambre: wb?.hunger ?? null,
      animo: wb?.mood ?? null,
    };
  });

  const reg = dias.filter(x => x.registrado);
  const nReg = reg.length;
  const prom = (k) => (nReg ? nutR0(reg.reduce((s, x) => s + (x[k] || 0), 0) / nReg) : null);

  // Fibra, omega3, azúcar y número de comidas solo existen si ese día trae el
  // DETALLE de alimentos. Promediarlos sobre todos los días registrados los
  // diluía a la mitad y hacía leer "casi no come fibra" donde en realidad
  // faltaba el detalle. Se promedian sobre los días que sí lo tienen.
  const conDetalle = dias.filter(x => x.comidas > 0);
  const nDet = conDetalle.length;
  const promDet = (k) => (nDet ? nutR1(conDetalle.reduce((s, x) => s + (x[k] || 0), 0) / nDet) : null);
  // Lo mismo con el agua: solo cuentan los días en que la registró.
  const conAgua = reg.filter(x => x.agua > 0);

  const promedio = {
    kcal: prom('kcal'), p: prom('p'), c: prom('c'), g: prom('g'),
    fibra: promDet('fibra'), omega3: promDet('omega3'), azucar: promDet('azucar'),
    comidas: promDet('comidas'), items: promDet('items'),
    agua: conAgua.length ? nutR0(conAgua.reduce((s, x) => s + x.agua, 0) / conAgua.length) : null,
    dias_agua: conAgua.length,
    base_detalle: nDet,
  };

  // Desviación estándar de kcal: mide qué tan parejo comió la semana.
  let sd = null;
  if (nReg >= 2) {
    const m = promedio.kcal;
    sd = nutR0(Math.sqrt(reg.reduce((s, x) => s + Math.pow(x.kcal - m, 2), 0) / nReg));
  }

  const laborables = reg.filter(x => !x.finde);
  const finde = reg.filter(x => x.finde);
  const promDe = (arr, k) => (arr.length ? nutR0(arr.reduce((s, x) => s + (x[k] || 0), 0) / arr.length) : null);

  const horasPrimera = reg.map(x => nutHoraNum(x.primera)).filter(v => v != null);
  const horasUltima = reg.map(x => nutHoraNum(x.ultima)).filter(v => v != null);

  // ── Alimentos ──
  // Denominador honesto: las calorías que vienen desglosadas en alimentos.
  // Con el total de la semana, un día sin detalle hundía todos los porcentajes.
  const totalKcalDetalle = [...foods.values()].reduce((s, f) => s + f.kcal, 0);
  const alimentos = [...foods.values()].map(f => {
    const kcal = nutR0(f.kcal);
    // Densidad nutricional simple y honesta: qué parte de esas calorías vino
    // acompañada de proteína y fibra. No es un "score de salud", es el dato
    // que de verdad mueve saciedad y composición corporal.
    const densidadProte = kcal > 0 ? Math.round((f.p * 4 / kcal) * 100) : 0;
    const fibraPor100 = kcal > 0 ? nutR1((f.fiber / kcal) * 100) : 0;
    return {
      nombre: f.nombre,
      veces: f.veces,
      dias: f.dias.size,
      kcal,
      kcal_por_vez: f.veces ? nutR0(f.kcal / f.veces) : 0,
      pct_kcal_detalle: totalKcalDetalle ? Math.round((f.kcal / totalKcalDetalle) * 100) : 0,
      p: nutR1(f.p), c: nutR1(f.c), g: nutR1(f.g),
      fibra: nutR1(f.fiber),
      azucar: nutR1(f.sugar),
      densidad_proteica_pct: densidadProte,
      fibra_por_100kcal: fibraPor100,
      // Calidad = proteína + fibra por caloría, penalizando azúcar añadida.
      calidad: Math.round(densidadProte + fibraPor100 * 4 - (kcal > 0 ? (f.sugar * 4 / kcal) * 100 : 0)),
    };
  }).sort((a, b) => b.kcal - a.kcal);

  // "Significativos": lo que de verdad pesa en la semana. Sin este filtro el
  // top de mejores/peores se llena de una pizca de sal y un té.
  const signif = alimentos.filter(a => a.kcal >= 150);

  // ── Los platos, ya promediados ──
  const totalKcalComidas = [...comidas.values()].reduce((s2, c) => s2 + c.kcal, 0);
  const totalProteComidas = [...comidas.values()].reduce((s2, c) => s2 + c.p, 0);
  const platosLista = [...platos.values()].map(pl => ({
    firma: pl.firma,
    nombre: pl.nombres.join(' + '),
    alimentos: pl.nombres,
    n_alimentos: pl.nombres.length,
    veces: pl.veces,
    dias: pl.dias.size,
    // El tipo de comida en el que más aparece ("almuerzo")
    tipo: [...pl.tipos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    hora_prom: pl.horas.length ? nutHoraTxt(pl.horas.reduce((a, b) => a + b, 0) / pl.horas.length) : null,
    kcal_prom: nutR0(pl.kcal / pl.veces),
    p_prom: nutR1(pl.p / pl.veces),
    c_prom: nutR1(pl.c / pl.veces),
    g_prom: nutR1(pl.g / pl.veces),
    fibra_prom: nutR1(pl.fibra / pl.veces),
    azucar_prom: nutR1(pl.azucar / pl.veces),
    kcal_total: nutR0(pl.kcal),
    // Qué parte de las calorías de ese plato es proteína: el mismo criterio
    // que se usa para los alimentos, para poder compararlos.
    densidad_proteica_pct: pl.kcal > 0 ? Math.round((pl.p * 4 / pl.kcal) * 100) : 0,
  })).sort((a, b) => b.veces - a.veces || b.kcal_total - a.kcal_total);

  // ── Variedad: de cuántos alimentos distintos vive ──
  // Una dieta de 8 alimentos es fácil de sostener y fácil de aburrir; una de
  // 60 casi nunca se registra bien. El número por sí solo no es bueno ni
  // malo, pero explica media conversación.
  const top5Kcal = alimentos.slice(0, 5).reduce((s2, f) => s2 + f.kcal, 0);
  const variedad = {
    alimentos_distintos: alimentos.length,
    platos_distintos: platosLista.length,
    // Concentración: qué parte de lo que comió sale de solo 5 alimentos.
    pct_kcal_top5: totalKcalDetalle ? Math.round((top5Kcal / totalKcalDetalle) * 100) : null,
    // Los que aparecieron una sola vez: ruido, no dieta.
    una_sola_vez: alimentos.filter(f => f.veces === 1).length,
    // Alimentos que están en 5 días o más: el esqueleto real de su semana.
    columna_vertebral: alimentos.filter(f => f.dias >= 5).map(f => f.nombre),
  };

  // ── Comparativa con la semana anterior ──
  // Es la pregunta que el coach hace siempre ("¿mejoró o no?") y hasta ahora
  // tocaba cambiar de semana en el selector y acordarse de los números.
  const comparativa = (() => {
    const prev = [];
    const base = new Date(ini + 'T00:00:00');
    for (let k = 7; k >= 1; k--) {
      const dd = new Date(base);
      dd.setDate(base.getDate() - k);
      prev.push(`${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, '0')}-${String(dd.getDate()).padStart(2, '0')}`);
    }
    const regPrev = prev.map(f => history[f]).filter(t => t && (Number(t.kcal) || 0) > 0);
    if (!regPrev.length || !nReg) return null;
    const pr = (k) => nutR0(regPrev.reduce((s2, t) => s2 + (Number(t[k]) || 0), 0) / regPrev.length);
    return {
      dias_registrados: regPrev.length,
      kcal: pr('kcal'), p: pr('p'), c: pr('c'), g: pr('g'),
      delta_dias: nReg - regPrev.length,
      delta_kcal: promedio.kcal != null ? nutR0(promedio.kcal - pr('kcal')) : null,
      delta_p: promedio.p != null ? nutR0(promedio.p - pr('p')) : null,
    };
  })();

  const resultado = {
    cliente: {
      nombre: cliente?.nombre || '',
      objetivo: cliente?.objetivo || cliente?.meta_especifica || null,
      peso_kg: pesoKg || null,
      restricciones: cliente?.restricciones_lesiones || null,
      patologias: cliente?.patologias || null,
      preferencias: cliente?.preferencias_dieteticas || null,
    },
    semana: semanaISO,
    rango: [ini, fin],
    meta,
    registro: {
      dias_registrados: nReg,
      de: 7,
      pct: Math.round((nReg / 7) * 100),
      dias_sin_registro: dias.filter(x => !x.registrado).map(x => x.dow),
      // Días con el desglose de alimentos (no solo los totales del día): es la
      // base real de todo lo que se dice sobre ALIMENTOS y micros.
      dias_con_detalle: nDet,
      kcal_con_detalle: nutR0(totalKcalDetalle),
    },
    promedio,
    cumplimiento: {
      kcal_pct: nutPct(promedio.kcal, meta.kcal),
      prote_pct: nutPct(promedio.p, meta.p),
      carbos_pct: nutPct(promedio.c, meta.c),
      grasas_pct: nutPct(promedio.g, meta.g),
      // Balance semanal: lo que de verdad manda en un déficit/superávit.
      balance_kcal_semana: (meta.kcal && nReg) ? nutR0(reg.reduce((s, x) => s + (x.kcal - meta.kcal), 0)) : null,
      dias_en_rango_kcal: meta.kcal ? reg.filter(x => Math.abs(x.kcal - meta.kcal) <= meta.kcal * 0.1).length : null,
      dias_sobre_meta: meta.kcal ? reg.filter(x => x.kcal > meta.kcal * 1.1).length : null,
      dias_bajo_meta: meta.kcal ? reg.filter(x => x.kcal < meta.kcal * 0.9).length : null,
      prote_g_por_kg: (pesoKg && promedio.p) ? nutR1(promedio.p / pesoKg) : null,
    },
    consistencia: {
      desviacion_kcal: sd,
      dia_mas_alto: reg.length ? reg.reduce((a, b) => (b.kcal > a.kcal ? b : a)) : null,
      dia_mas_bajo: reg.length ? reg.reduce((a, b) => (b.kcal < a.kcal ? b : a)) : null,
      entre_semana_kcal: promDe(laborables, 'kcal'),
      fin_de_semana_kcal: promDe(finde, 'kcal'),
      entre_semana_prote: promDe(laborables, 'p'),
      fin_de_semana_prote: promDe(finde, 'p'),
      primera_comida_prom: horasPrimera.length ? nutHoraTxt(horasPrimera.reduce((a, b) => a + b, 0) / horasPrimera.length) : null,
      ultima_comida_prom: horasUltima.length ? nutHoraTxt(horasUltima.reduce((a, b) => a + b, 0) / horasUltima.length) : null,
    },
    dias,
    // Por tipo de comida, ahora con MACROS y hora: sin esto se veía cuántas
    // calorías lleva el almuerzo pero no si ahí está o no la proteína, que
    // es lo que de verdad se corrige.
    comidas_por_tipo: [...comidas.values()].sort((a, b) => b.veces - a.veces).map(c => ({
      tipo: c.tipo,
      veces: c.veces,
      dias: c.dias.size,
      kcal: nutR0(c.kcal),
      kcal_prom: nutR0(c.kcal / c.veces),
      p_prom: nutR1(c.p / c.veces),
      c_prom: nutR1(c.c / c.veces),
      g_prom: nutR1(c.g / c.veces),
      pct_kcal: totalKcalComidas ? Math.round((c.kcal / totalKcalComidas) * 100) : 0,
      pct_prote: totalProteComidas ? Math.round((c.p / totalProteComidas) * 100) : 0,
      hora_prom: c.horas.length ? nutHoraTxt(c.horas.reduce((a, b) => a + b, 0) / c.horas.length) : null,
    })),
    // Los PLATOS que repite: la combinación completa, no el alimento suelto.
    platos: platosLista,
    variedad,
    comparativa,
    alimentos,
    top_calorias: alimentos.slice(0, 8),
    top_frecuentes: [...alimentos].sort((a, b) => b.veces - a.veces).slice(0, 8),
    mas_nutritivos: [...signif].sort((a, b) => b.calidad - a.calidad).slice(0, 5),
    menos_nutritivos: [...signif].sort((a, b) => a.calidad - b.calidad).slice(0, 5),
    bienestar: {
      energia: nReg ? nutR1(reg.filter(x => x.energia != null).reduce((s, x, _, arr) => s + x.energia / arr.length, 0)) || null : null,
      hambre: nReg ? nutR1(reg.filter(x => x.hambre != null).reduce((s, x, _, arr) => s + x.hambre / arr.length, 0)) || null : null,
      animo: nReg ? nutR1(reg.filter(x => x.animo != null).reduce((s, x, _, arr) => s + x.animo / arr.length, 0)) || null : null,
    },
  };
  return resultado;
}

// ─── Gráficas de la sección ─────────────────────────────────────────────
// SVG inline, sin librerías (el CRM es estático y así se mantiene).

// Barras por día contra la meta. Verde = dentro de ±10% de la meta,
// ámbar = por encima, azul = por debajo, gris = sin registro.
// Barras día a día contra la meta. El semáforo se evalúa contra la meta que
// regía ESE día (meta_dia), no la de hoy: si le cambiaste los macros el
// miércoles, el lunes no se pinta en rojo por una meta que aún no existía.
// Es el mismo criterio del panel del coach en el Mealtracker.
function nutBarras(dias, key, meta, colorBajo, unidad = '', opts = {}) {
  const alto = opts.compacta ? 150 : 190;
  const w = 640, h = alto, pad = { t: 22, r: 10, b: 30, l: 40 };
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const valores = dias.map(d => d[key] || 0);
  const maxV = Math.max(meta || 0, ...valores, 1);
  const top = maxV * 1.18;
  const y = (v) => pad.t + ih - (v / top) * ih;
  const bw = iw / dias.length;
  const metaDe = (d) => (d.meta_dia && d.meta_dia[key]) || meta || 0;

  let svg = `<svg viewBox="0 0 ${w} ${h}" class="w-full h-auto" preserveAspectRatio="xMidYMid meet">`;
  for (let i = 0; i <= 3; i++) {
    const v = (top / 3) * i, yy = y(v);
    svg += `<line x1="${pad.l}" y1="${yy}" x2="${w - pad.r}" y2="${yy}" stroke="#F1EFEA" stroke-width="1"/>`;
    svg += `<text x="${pad.l - 5}" y="${yy + 3}" text-anchor="end" font-size="9" fill="#9A9AA0">${Math.round(v)}</text>`;
  }
  dias.forEach((d, i) => {
    const v = d[key] || 0;
    const md = metaDe(d);
    const x = pad.l + i * bw + bw * 0.18;
    const bwidth = bw * 0.64;
    // Colores de la app: verde = en meta, naranja = por encima, azul = por debajo.
    const bajo = /^#(3b82f6|2563eb|60a5fa)$/i.test(colorBajo) ? '#3C7BD6' : colorBajo;
    let color = '#E4E2DC';
    if (d.registrado && v > 0) {
      if (!md) color = bajo;
      else if (v >= md * 0.9 && v <= md * 1.1) color = '#46965A';
      else if (v > md * 1.1) color = '#EE8434';
      else color = bajo;
    }
    const altoB = v > 0 ? Math.max(3, ih - (y(v) - pad.t)) : 3;
    const yy = v > 0 ? y(v) : pad.t + ih - 3;
    const pct = md ? Math.round((v / md) * 100) : null;
    const tip = `${d.dow} · ${Math.round(v)}${unidad}${pct != null ? ` (${pct}% de la meta de ese día)` : ''}`;
    const clic = opts.clic && d.registrado
      ? ` style="cursor:pointer" onclick="nutAbrirDia('${d.fecha}')"` : '';
    svg += `<g${clic}><title>${tip}</title>`;
    // Zona de toque de toda la columna: en el teléfono la barra sola es
    // demasiado delgada para acertarle con el dedo.
    if (clic) svg += `<rect x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${ih}" fill="transparent"/>`;
    svg += `<rect x="${x}" y="${yy}" width="${bwidth}" height="${altoB}" rx="${Math.min(7, bwidth / 2).toFixed(1)}" fill="${color}"/>`;
    if (v > 0) svg += `<text x="${x + bwidth / 2}" y="${yy - 5}" text-anchor="middle" font-size="9" font-weight="600" fill="${color}">${Math.round(v)}</text>`;
    svg += `<text x="${x + bwidth / 2}" y="${h - 12}" text-anchor="middle" font-size="10" fill="${d.registrado ? '#475569' : '#cbd5e1'}">${d.dow}</text>`;
    if (!d.registrado) svg += `<text x="${x + bwidth / 2}" y="${h - 2}" text-anchor="middle" font-size="8" fill="#cbd5e1">sin dato</text>`;
    svg += `</g>`;
  });
  if (meta) {
    const ym = y(meta);
    svg += `<line x1="${pad.l}" y1="${ym}" x2="${w - pad.r}" y2="${ym}" stroke="#1F1F1F" stroke-opacity=".55" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round"/>`;
    svg += `<text x="${w - pad.r}" y="${ym - 6}" text-anchor="end" font-size="9.5" font-weight="800" fill="#1F1F1F">meta ${meta}${unidad}</text>`;
  }
  svg += '</svg>';
  return svg;
}

// Las cuatro barras de la semana —calorías, proteína, carbohidratos y
// grasas— igual que en el panel del coach del Mealtracker, para que los dos
// tableros cuenten lo mismo. Toca una barra y se abre ese día en "Día a día".
const NUT_MACROS = [
  { key: 'kcal', label: 'Calorías',      color: '#3b82f6', unidad: ' kcal' },
  { key: 'p',    label: 'Proteína',      color: '#3b82f6', unidad: ' g' },
  { key: 'c',    label: 'Carbohidratos', color: '#3b82f6', unidad: ' g' },
  { key: 'g',    label: 'Grasas',        color: '#3b82f6', unidad: ' g' },
];

function nutBarrasMacros(a) {
  const m = a.meta || {}, p = a.promedio || {};
  const bloques = NUT_MACROS.map(x => {
    const meta = m[x.key];
    const prom = p[x.key];
    return `
    <div class="nut-macro">
      <div class="nut-macro-head">
        <div class="nut-macro-tit">${x.label}</div>
        <div class="nut-macro-sub">
          ${prom != null ? `prom <strong class="text-slate-700">${prom}${x.unidad}</strong>` : 'sin registro'}
          ${meta ? ` · meta ${meta}${x.unidad}` : ' · sin meta'}
        </div>
      </div>
      ${nutBarras(a.dias, x.key, meta, x.color, x.unidad, { clic: true, compacta: true })}
    </div>`;
  }).join('');

  return `<div class="card mb-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="sec-title mb-0">Día por día vs. meta</div>
      <div class="text-[11px] text-slate-400">Toca una barra para ver ese día</div>
    </div>
    <div class="nut-macros">${bloques}</div>
    <div class="text-[11px] text-slate-400 mt-3">Verde = dentro de ±10% de su meta · ámbar = por encima · azul = por debajo · gris = sin registro. El semáforo usa la meta que tenía ese día, no la de hoy.</div>
  </div>`;
}

// Salta a "Día a día" y despliega el día que tocó en la gráfica.
window.nutAbrirDia = async (fecha) => {
  _nut.tab = 'detalle';
  // La sección Nutrición la pinta nutricion-plus.js, que lleva SU propio
  // estado de pestañas. Sin esto el click en la barra no abría nada.
  try { if (_np) _np.tab = 'detalle'; } catch (e) { /* aún no cargó */ }
  _nut.diaAbierto = fecha;
  // rerenderView es asíncrono: hay que esperarlo o se busca el día antes de
  // que la pestaña exista y el scroll no hace nada.
  await rerenderView();
  const el = document.getElementById('nut-dia-' + fecha);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

// Anillo de distribución de macros (% de las calorías). Real vs. meta.
function nutAnillo(p, c, g, titulo) {
  const kp = p * 4, kc = c * 4, kg = g * 9;
  const tot = kp + kc + kg;
  if (!tot) return `<div class="text-xs text-slate-400 text-center py-6">Sin datos</div>`;
  const segs = [
    { v: kp / tot, color: '#EE8434', label: 'Proteína', g: Math.round(p) },
    { v: kc / tot, color: '#E3B341', label: 'Carbos', g: Math.round(c) },
    { v: kg / tot, color: '#3C7BD6', label: 'Grasas', g: Math.round(g) },
  ];
  const r = 42, cx = 60, cy = 60, circ = 2 * Math.PI * r;
  let off = 0;
  let svg = `<svg viewBox="0 0 120 120" class="w-28 h-28"><g transform="rotate(-90 60 60)">`;
  for (const s of segs) {
    const len = s.v * circ;
    svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${s.color}" stroke-width="16" stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-off}"/>`;
    off += len;
  }
  svg += `</g><text x="60" y="58" text-anchor="middle" font-size="15" font-weight="700" fill="#0f172a">${Math.round(tot)}</text>`;
  svg += `<text x="60" y="72" text-anchor="middle" font-size="9" fill="#94a3b8">kcal</text></svg>`;
  return `<div class="flex flex-col items-center gap-1">
    <div class="text-[10px] uppercase font-bold tracking-wider text-slate-400">${titulo}</div>
    ${svg}
    <div class="text-[11px] space-y-0.5 mt-1">
      ${segs.map(s => `<div class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full" style="background:${s.color}"></span><span class="text-slate-500">${s.label}</span> <span class="font-bold text-slate-700">${Math.round(s.v * 100)}%</span> <span class="text-slate-400">· ${s.g}g</span></div>`).join('')}
    </div>
  </div>`;
}

// Barra de progreso contra la meta (verde en rango, ámbar arriba, rojo lejos)
function nutBarraMeta(label, valor, meta, unidad) {
  const pct = meta ? Math.round((valor / meta) * 100) : null;
  const ancho = pct == null ? 0 : Math.min(140, pct);
  const color = pct == null ? 'bg-slate-300'
    : pct >= 90 && pct <= 110 ? 'bg-emerald-500'
    : pct > 110 ? 'bg-amber-500'
    : pct >= 75 ? 'bg-sky-500' : 'bg-red-500';
  return `<div>
    <div class="flex justify-between items-baseline text-xs mb-1">
      <span class="text-slate-600 font-semibold">${label}</span>
      <span class="text-slate-500"><span class="font-bold text-slate-800">${valor ?? '—'}${unidad}</span>${meta ? ` / ${meta}${unidad}` : ''}${pct != null ? ` · <span class="font-bold">${pct}%</span>` : ''}</span>
    </div>
    <div class="h-2 bg-slate-100 rounded-full overflow-hidden relative">
      ${meta ? '<div class="absolute inset-y-0" style="left:71.4%;width:1px;background:#94a3b8"></div>' : ''}
      <div class="h-full rounded-full ${color}" style="width:${(ancho / 140) * 100}%"></div>
    </div>
  </div>`;
}

function nutKpi(label, valor, sub, color = 'text-slate-900') {
  return `<div class="bg-white rounded-xl border border-slate-200 p-3">
    <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">${label}</div>
    <div class="text-xl font-bold ${color} leading-tight mt-0.5">${valor}</div>
    ${sub ? `<div class="text-[11px] text-slate-500 mt-0.5">${sub}</div>` : ''}
  </div>`;
}

function nutColorPct(p, ideal = 100) {
  if (p == null) return 'text-slate-400';
  const dif = Math.abs(p - ideal);
  return dif <= 10 ? 'text-emerald-600' : dif <= 25 ? 'text-amber-600' : 'text-red-600';
}

// ─── Estado de la vista ─────────────────────────────────────────────────
let _nut = {
  nivel: null,          // nivel de análisis elegido (se rellena al pintar)
  clienteId: null,
  semana: null,
  cliente: null,
  data: null,        // blob del Mealtracker fusionado
  analisis: null,
  ia: null,          // { texto, at, modelo } — oportunidades generadas
  cargando: false,
  error: null,
  tab: 'resumen',    // resumen | alimentos | detalle | ia
  diaAbierto: null,  // día señalado desde las barras, para abrirlo en "Día a día"
};

// Historial de la IA en Supabase. La tabla es opcional: si el coach todavía no
// corrió la migración, la sección funciona igual, solo que no recuerda.
async function nutCargarIaGuardada(clienteId, semana) {
  try {
    const { data, error } = await sb.from('nutricion_insights')
      .select('contenido, modelo, created_at')
      .eq('cliente_id', clienteId).eq('semana', semana)
      .order('created_at', { ascending: false }).limit(1);
    if (error || !data || !data.length) return null;
    return { texto: data[0].contenido, at: data[0].created_at, modelo: data[0].modelo };
  } catch (e) { return null; }
}

async function nutGuardarIa(clienteId, semana, texto, modelo) {
  try {
    await sb.from('nutricion_insights').insert({ cliente_id: clienteId, semana, contenido: texto, modelo });
  } catch (e) { /* sin tabla: no pasa nada */ }
}

// ─── Carga de una semana ────────────────────────────────────────────────
async function nutCargar(clienteId, semana, { forzar = false } = {}) {
  _nut.cargando = true; _nut.error = null;
  _nut.clienteId = clienteId; _nut.semana = semana; _nut.diaAbierto = null;
  rerenderView();
  try {
    const cliente = await db.clientes.get(clienteId);
    if (!cliente) throw new Error('Cliente no encontrado');
    _nut.cliente = cliente;

    if (!mtConfigured()) throw new Error('No hay conexión al Mealtracker. Configúrala en config.js o en Ajustes.');

    if (forzar) _mtMergedCache = { key: null, at: 0, data: null };
    const d = await getMealtrackerDataMerged(cliente);
    if (!d) {
      const causa = await mtDiagnostico(cliente.mealtracker_id || await resolverMealtrackerId(cliente));
      throw new Error(causa);
    }
    _nut.data = d;

    // Peso más reciente, para poder leer la proteína en g/kg
    let peso = null;
    try {
      const meds = await db.mediciones.listCliente(clienteId);
      const conPeso = (meds || []).filter(m => m.peso != null);
      if (conPeso.length) peso = Number(conPeso[conPeso.length - 1].peso);
    } catch (e) { /* sin mediciones */ }

    _nut.analisis = analizarNutricionSemana(d, semana, cliente, peso);
    _nut.ia = await nutCargarIaGuardada(clienteId, semana);
  } catch (e) {
    _nut.error = e.message || String(e);
    _nut.analisis = null;
    _nut.ia = null;
  }
  _nut.cargando = false;
  rerenderView();
}

window.nutElegirCliente = (id) => { _nut.ia = null; nutCargar(id, _nut.semana || fmt.semanaISO()); };
window.nutSemana = (dir) => {
  const s = dir < 0 ? fmt.semanaPrev(_nut.semana) : fmt.semanaNext(_nut.semana);
  if (dir > 0 && s > fmt.semanaISO()) { toast('Esa semana todavía no empieza'); return; }
  nutCargar(_nut.clienteId, s);
};
window.nutRefrescar = () => nutCargar(_nut.clienteId, _nut.semana, { forzar: true });
window.nutTab = (t) => { _nut.tab = t; _nut.diaAbierto = null; rerenderView(); };

// ─── Vista ──────────────────────────────────────────────────────────────
routes.nutricion = async () => {
  // Solo ACTIVOS (más el que venga abierto desde la ficha). Los de pausa y
  // los finalizados están en Clientes, en su subsección.
  const clientes = (await db.clientes.list()).filter(c => c.estado === 'activo'
    || (_nut.clienteId && c.id === _nut.clienteId));

  if (!_nut.semana) _nut.semana = fmt.semanaISO();
  if (!_nut.clienteId && clientes.length) {
    // Arranca en el primero que ya esté vinculado al Mealtracker
    const pref = clientes.find(c => c.mealtracker_id) || clientes[0];
    _nut.clienteId = pref.id;
    nutCargar(pref.id, _nut.semana);
    cargando('Cargando alimentación…');
    return;
  }

  const selector = `
    <div class="flex flex-wrap items-center gap-2">
      <select class="text-sm !w-auto min-w-[200px]" onchange="nutElegirCliente(this.value)">
        ${clientes.map(c => `<option value="${c.id}" ${c.id === _nut.clienteId ? 'selected' : ''}>${escapeHtml(c.nombre)}${c.mealtracker_id ? '' : ' (sin vincular)'}</option>`).join('')}
      </select>
      <div class="flex items-center gap-1 bg-slate-100 rounded-xl p-1">
        <button class="btn btn-secondary btn-sm !py-1" onclick="nutSemana(-1)" title="Semana anterior">←</button>
        <span class="text-sm font-bold text-slate-700 px-2 whitespace-nowrap">${fmt.labelSemana(_nut.semana)}</span>
        <button class="btn btn-secondary btn-sm !py-1" onclick="nutSemana(1)" title="Semana siguiente">→</button>
      </div>
      <button class="btn btn-secondary btn-sm" onclick="nutRefrescar()" title="Volver a leer el Mealtracker">🔄 Actualizar</button>
    </div>`;

  const cabecera = `
    <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
      <div>
        <h2 class="text-lg font-bold text-slate-900">🥗 Alimentación por cliente</h2>
        <p class="text-xs text-slate-500">Lo que registró en su app, semana a semana · datos en vivo</p>
      </div>
      ${selector}
    </div>`;

  if (_nut.cargando) { view.innerHTML = `${cabecera}<div class="card">Leyendo el Mealtracker…</div>`; return; }
  if (_nut.error) {
    view.innerHTML = `${cabecera}<div class="card border-l-4 border-amber-400"><div class="font-bold text-slate-800 mb-1">No pude leer la alimentación</div><p class="text-sm text-slate-600">${escapeHtml(_nut.error)}</p></div>`;
    return;
  }
  const a = _nut.analisis;
  if (!a) { view.innerHTML = `${cabecera}<div class="card">Sin datos.</div>`; return; }

  const tabs = [
    ['resumen', '📊 Resumen'],
    ['alimentos', '🍽 Alimentos'],
    ['detalle', '📅 Día a día'],
    ['ia', '🧠 Oportunidades'],
  ].map(([k, l]) => `<button class="px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap ${_nut.tab === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}" onclick="nutTab('${k}')">${l}</button>`).join('');

  view.innerHTML = `${cabecera}
    <div class="bg-slate-100 rounded-xl p-1 flex gap-1 mb-4 overflow-x-auto">${tabs}</div>
    ${_nut.tab === 'resumen' ? nutVistaResumen(a)
      : _nut.tab === 'alimentos' ? nutVistaAlimentos(a)
      : _nut.tab === 'detalle' ? nutVistaDetalle(a, _nut.data)
      : nutVistaIA(a)}`;
};

// ── Pestaña: resumen global graficado ──
function nutVistaResumen(a) {
  const c = a.cumplimiento, m = a.meta, p = a.promedio;
  const balance = c.balance_kcal_semana;
  const balanceTxt = balance == null ? '—' : `${balance > 0 ? '+' : ''}${balance.toLocaleString('es-CO')} kcal`;
  const promP = a.promedio.p, promC = a.promedio.c, promG = a.promedio.g;

  return `
  <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
    ${nutKpi('Días registrados', `${a.registro.dias_registrados}/7`,
      a.registro.dias_sin_registro.length ? `Faltó: ${a.registro.dias_sin_registro.join(', ')}` : 'Semana completa',
      a.registro.pct >= 85 ? 'text-emerald-600' : a.registro.pct >= 57 ? 'text-amber-600' : 'text-red-600')}
    ${nutKpi('Kcal promedio', p.kcal ?? '—', m.kcal ? `meta ${m.kcal} · ${c.kcal_pct}%` : 'sin meta', nutColorPct(c.kcal_pct))}
    ${nutKpi('Proteína promedio', p.p != null ? `${p.p} g` : '—',
      c.prote_g_por_kg ? `${c.prote_g_por_kg} g/kg${m.p ? ` · ${c.prote_pct}% de meta` : ''}` : (m.p ? `meta ${m.p} g · ${c.prote_pct}%` : 'sin meta'),
      nutColorPct(c.prote_pct))}
    ${nutKpi('Balance de la semana', balanceTxt,
      balance == null ? 'sin meta' : (balance > 0 ? 'por encima de su meta' : 'por debajo de su meta'),
      balance == null ? 'text-slate-400' : Math.abs(balance) < (m.kcal || 2000) * 0.5 ? 'text-emerald-600' : 'text-amber-600')}
  </div>

  ${a.registro.dias_registrados < 4 ? `
  <div class="card border-l-4 border-amber-400 mb-4">
    <div class="font-bold text-slate-800 text-sm">⚠️ Solo ${a.registro.dias_registrados} día(s) registrados</div>
    <p class="text-xs text-slate-600 mt-1">Con menos de 4 días, los promedios de esta semana no representan cómo come. Antes de ajustarle macros, el trabajo es que registre.</p>
  </div>` : ''}

  ${a.registro.dias_con_detalle < a.registro.dias_registrados ? `
  <div class="card border-l-4 border-slate-300 mb-4">
    <div class="text-xs text-slate-600">De los ${a.registro.dias_registrados} días registrados, <strong>${a.registro.dias_con_detalle}</strong> traen el desglose de alimentos. Las calorías y macros de arriba salen de los ${a.registro.dias_registrados}; los alimentos, la fibra y el azúcar solo de esos ${a.registro.dias_con_detalle}.</div>
  </div>` : ''}

  ${nutBarrasMacros(a)}

  <div class="grid md:grid-cols-2 gap-4 mb-4">
    <div class="card">
      <div class="sec-title">Promedio vs. meta</div>
      <div class="space-y-3 mt-2">
        ${nutBarraMeta('Calorías', p.kcal, m.kcal, ' kcal')}
        ${nutBarraMeta('Proteína', p.p, m.p, ' g')}
        ${nutBarraMeta('Carbohidratos', p.c, m.c, ' g')}
        ${nutBarraMeta('Grasas', p.g, m.g, ' g')}
      </div>
      <div class="text-[11px] text-slate-400 mt-3">La marca gris es el 100% de la meta.</div>
    </div>
    <div class="card">
      <div class="sec-title">Reparto de macros</div>
      <div class="flex items-center justify-around gap-4 mt-2">
        ${nutAnillo(promP || 0, promC || 0, promG || 0, 'Lo que comió')}
        ${m.p && m.c && m.g ? nutAnillo(m.p, m.c, m.g, 'Su meta') : '<div class="text-xs text-slate-400 self-center">Sin meta configurada</div>'}
      </div>
    </div>
  </div>

  <div class="grid gap-4 mb-4">
    <div class="card">
      <div class="sec-title">Calidad estimada (por día con detalle)</div>
      <div class="grid grid-cols-3 gap-2 mt-2 text-center">
        <div class="bg-slate-50 rounded-xl p-3">
          <div class="text-[10px] uppercase text-slate-400 font-bold">Fibra</div>
          <div class="text-lg font-bold ${p.fibra >= 25 ? 'text-emerald-600' : p.fibra >= 15 ? 'text-amber-600' : 'text-red-500'}">${p.fibra ?? '—'} g</div>
          <div class="text-[10px] text-slate-400">referencia 25-35</div>
        </div>
        <div class="bg-slate-50 rounded-xl p-3">
          <div class="text-[10px] uppercase text-slate-400 font-bold">Omega 3</div>
          <div class="text-lg font-bold ${p.omega3 >= 1.5 ? 'text-emerald-600' : 'text-amber-600'}">${p.omega3 ?? '—'} g</div>
          <div class="text-[10px] text-slate-400">referencia 1,5-3</div>
        </div>
        <div class="bg-slate-50 rounded-xl p-3">
          <div class="text-[10px] uppercase text-slate-400 font-bold">Azúcar añadida</div>
          <div class="text-lg font-bold ${p.azucar <= 25 ? 'text-emerald-600' : p.azucar <= 50 ? 'text-amber-600' : 'text-red-500'}">${p.azucar ?? '—'} g</div>
          <div class="text-[10px] text-slate-400">referencia &lt;25</div>
        </div>
      </div>
      <div class="text-[11px] text-slate-400 mt-2">Promedio de los <strong>${a.registro.dias_con_detalle}</strong> día(s) que traen el desglose de alimentos. Estimado a partir de lo que registró: exacto cuando la app calculó los micros del alimento, aproximado en registros viejos.</div>
      ${p.agua ? `<div class="text-xs text-slate-600 mt-2">💧 Agua: <strong>${p.agua}</strong> ml/día promedio (${p.dias_agua} día(s) con registro de agua)</div>` : ''}
    </div>
  </div>

  <div class="card mb-4">
    <div class="sec-title">Patrones de la semana</div>
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mt-2 text-sm">
      <div><div class="text-[10px] uppercase text-slate-400 font-bold">Entre semana</div><div class="font-bold text-slate-800">${a.consistencia.entre_semana_kcal ?? '—'} kcal</div><div class="text-[11px] text-slate-500">${a.consistencia.entre_semana_prote ?? '—'} g prote</div></div>
      <div><div class="text-[10px] uppercase text-slate-400 font-bold">Fin de semana</div><div class="font-bold ${a.consistencia.fin_de_semana_kcal && a.consistencia.entre_semana_kcal && a.consistencia.fin_de_semana_kcal > a.consistencia.entre_semana_kcal * 1.15 ? 'text-amber-600' : 'text-slate-800'}">${a.consistencia.fin_de_semana_kcal ?? '—'} kcal</div><div class="text-[11px] text-slate-500">${a.consistencia.fin_de_semana_prote ?? '—'} g prote</div></div>
      <div><div class="text-[10px] uppercase text-slate-400 font-bold">Variabilidad</div><div class="font-bold text-slate-800">±${a.consistencia.desviacion_kcal ?? '—'} kcal</div><div class="text-[11px] text-slate-500">entre sus días</div></div>
      <div><div class="text-[10px] uppercase text-slate-400 font-bold">Ventana de comida</div><div class="font-bold text-slate-800">${a.consistencia.primera_comida_prom ?? '—'} → ${a.consistencia.ultima_comida_prom ?? '—'}</div><div class="text-[11px] text-slate-500">primera y última</div></div>
    </div>
    ${a.comidas_por_tipo.length ? `
    <div class="mt-4 pt-3 border-t border-slate-100">
      <div class="text-[10px] uppercase text-slate-400 font-bold mb-2">Comidas registradas por tipo</div>
      <div class="flex flex-wrap gap-2">
        ${a.comidas_por_tipo.map(t => `<span class="text-xs bg-slate-100 rounded-lg px-2.5 py-1"><strong class="text-slate-700">${escapeHtml(t.tipo)}</strong> · ${t.veces}× · ${t.kcal_prom} kcal prom</span>`).join('')}
      </div>
    </div>` : ''}
  </div>

  ${nutTarjetaMetas(a)}`;
}

function nutTarjetaMetas(a) {
  const c = _nut.cliente || {};
  return `<div class="grid md:grid-cols-2 gap-4">
    <div class="card bg-violet-50 border-violet-100">
      <div class="text-xs font-bold text-violet-800 uppercase mb-1">🎯 Meta vigente en su app esta semana</div>
      <div class="text-violet-900 font-semibold text-sm">${a.meta.kcal ?? '—'} kcal · ${a.meta.p ?? '—'} g prote · ${a.meta.c ?? '—'} g carbos · ${a.meta.g ?? '—'} g grasas</div>
      <div class="text-[11px] text-violet-700/70 mt-1">Se compara cada semana contra la meta que regía ESA semana, no contra la de hoy.</div>
    </div>
    <div class="card bg-blue-50 border-blue-100">
      <div class="text-xs font-bold text-blue-800 uppercase mb-1">🥗 Meta calculada en el CRM</div>
      <div class="text-blue-900 font-semibold text-sm">${c.meta_calorias ? `${c.meta_calorias} kcal · ${c.meta_proteina_g} g prote · ${c.meta_carbos_g} g carbos · ${c.meta_grasas_g} g grasas` : 'Sin calcular — hazlo en la ficha del cliente (sección 5).'}</div>
      ${c.meta_calorias ? `<button class="btn btn-primary btn-sm mt-2" onclick="enviarMetaMealtracker('${c.id}')">🎯 Enviar meta al Mealtracker</button>` : ''}
    </div>
  </div>`;
}

// ── Pestaña: alimentos ──
function nutVistaAlimentos(a) {
  if (!a.alimentos.length) {
    return '<div class="card">Esta semana no hay comidas registradas con detalle de alimentos.</div>';
  }
  const fila = (f, extra = '') => `
    <tr class="border-b border-slate-50">
      <td class="py-2 pr-2"><div class="font-semibold text-slate-800 text-sm">${escapeHtml(f.nombre)}</div><div class="text-[11px] text-slate-400">${f.veces}× en ${f.dias} día(s)</div></td>
      <td class="text-right whitespace-nowrap"><span class="font-bold text-slate-800">${f.kcal.toLocaleString('es-CO')}</span><div class="text-[11px] text-slate-400">${f.pct_kcal_detalle}% del detalle</div></td>
      <td class="text-right text-xs text-slate-600 whitespace-nowrap">${f.p} / ${f.c} / ${f.g}</td>
      <td class="text-right whitespace-nowrap"><span class="font-bold ${f.densidad_proteica_pct >= 30 ? 'text-emerald-600' : f.densidad_proteica_pct >= 15 ? 'text-amber-600' : 'text-slate-400'}">${f.densidad_proteica_pct}%</span><div class="text-[11px] text-slate-400">${f.fibra} g fibra</div></td>
      ${extra}
    </tr>`;

  const mini = (titulo, lista, nota, color) => `
    <div class="card">
      <div class="sec-title">${titulo}</div>
      <div class="text-[11px] text-slate-400 mb-2 -mt-1">${nota}</div>
      ${lista.length ? lista.map(f => `
        <div class="flex items-center justify-between py-1.5 border-b border-slate-50 last:border-0">
          <div class="min-w-0">
            <div class="font-semibold text-slate-800 text-sm truncate">${escapeHtml(f.nombre)}</div>
            <div class="text-[11px] text-slate-400">${f.veces}× · ${f.kcal.toLocaleString('es-CO')} kcal · ${f.p} g prote${f.azucar > 1 ? ` · ${f.azucar} g azúcar` : ''}</div>
          </div>
          <div class="text-right pl-2 whitespace-nowrap">
            <div class="text-sm font-bold ${color}">${f.densidad_proteica_pct}%</div>
            <div class="text-[10px] text-slate-400">prote/kcal</div>
          </div>
        </div>`).join('') : '<div class="text-xs text-slate-400 py-2">Sin alimentos con peso suficiente esta semana.</div>'}
    </div>`;

  return `
  <div class="grid md:grid-cols-2 gap-4 mb-4">
    <div class="card">
      <div class="sec-title">Los que más calorías aportaron</div>
      <div class="text-[11px] text-slate-400 mb-2 -mt-1">Dónde está de verdad su semana. El top 3 suele explicar más que toda la lista.</div>
      ${a.top_calorias.map(f => `
        <div class="py-1.5 border-b border-slate-50 last:border-0">
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-slate-800 text-sm truncate">${escapeHtml(f.nombre)}</span>
            <span class="text-sm font-bold text-slate-800 whitespace-nowrap">${f.kcal.toLocaleString('es-CO')} kcal</span>
          </div>
          <div class="h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden"><div class="h-full rounded-full bg-blue-500" style="width:${Math.min(100, f.pct_kcal_detalle * 3)}%"></div></div>
          <div class="text-[11px] text-slate-400 mt-0.5">${f.pct_kcal_detalle}% de las calorías desglosadas · ${f.veces}× · ${f.kcal_por_vez} kcal por vez</div>
        </div>`).join('')}
    </div>
    <div class="card">
      <div class="sec-title">Los que más repite</div>
      <div class="text-[11px] text-slate-400 mb-2 -mt-1">Su dieta real. Un cambio acá pesa más que cualquier alimento nuevo.</div>
      ${a.top_frecuentes.map(f => `
        <div class="flex items-center justify-between py-1.5 border-b border-slate-50 last:border-0">
          <span class="font-semibold text-slate-800 text-sm truncate">${escapeHtml(f.nombre)}</span>
          <span class="text-xs text-slate-500 whitespace-nowrap"><strong class="text-slate-700">${f.veces}×</strong> · ${f.dias} día(s)</span>
        </div>`).join('')}
    </div>
  </div>

  <div class="grid md:grid-cols-2 gap-4 mb-4">
    ${mini('Mejor densidad nutricional', a.mas_nutritivos, 'Más proteína y fibra por caloría: lo que conviene proteger y repetir.', 'text-emerald-600')}
    ${mini('Menor densidad nutricional', a.menos_nutritivos, 'Muchas calorías con poca proteína o fibra (o con azúcar añadida): el terreno donde hay margen.', 'text-amber-600')}
  </div>

  <div class="card">
    <div class="sec-title">Todo lo que comió esta semana (${a.alimentos.length} alimentos)</div>
    <div class="overflow-x-auto -mx-1 mt-2">
      <table class="w-full text-sm">
        <thead><tr class="text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-200">
          <th class="text-left pb-2">Alimento</th><th class="text-right pb-2">Calorías</th>
          <th class="text-right pb-2">P / C / G</th><th class="text-right pb-2">Prote/kcal</th>
        </tr></thead>
        <tbody>${a.alimentos.map(f => fila(f)).join('')}</tbody>
      </table>
    </div>
  </div>`;
}

// ── Pestaña: día a día, con las comidas tal cual las registró ──
function nutVistaDetalle(a, d) {
  const detalle = d?.historyDetail || {};
  return `<div class="space-y-3">
    ${a.dias.map(dia => {
      const entradas = Array.isArray(detalle[dia.fecha]) ? detalle[dia.fecha] : [];
      const pct = a.meta.kcal ? Math.round((dia.kcal / a.meta.kcal) * 100) : null;
      const abierto = _nut.diaAbierto === dia.fecha;
      return `<details class="card" id="nut-dia-${dia.fecha}" ${abierto ? 'open' : ''}>
        <summary class="cursor-pointer list-none">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span class="font-bold text-slate-800">${dia.dow}</span>
              <span class="text-xs text-slate-400 ml-1">${fmt.fechaCorta(dia.fecha)}</span>
              ${dia.primera ? `<span class="text-[11px] text-slate-400 ml-2">${dia.primera} → ${dia.ultima}</span>` : ''}
            </div>
            ${dia.registrado ? `
            <div class="flex items-center gap-3 text-xs">
              <span class="font-bold ${nutColorPct(pct)}">${dia.kcal.toLocaleString('es-CO')} kcal${pct != null ? ` (${pct}%)` : ''}</span>
              <span class="text-slate-500">P ${dia.p} · C ${dia.c} · G ${dia.g}</span>
              <span class="text-slate-400">${dia.comidas} comida(s)</span>
            </div>` : '<span class="text-xs text-slate-400">Sin registro</span>'}
          </div>
        </summary>
        ${entradas.length ? `
        <div class="mt-3 pt-3 border-t border-slate-100 space-y-2">
          ${entradas.map(e => `
            <div class="bg-slate-50 rounded-xl p-3">
              <div class="flex items-center justify-between text-xs mb-1.5">
                <span class="font-bold text-slate-700 uppercase tracking-wide">${escapeHtml(String(e.meal || 'comida'))}${e.time ? ` · ${escapeHtml(e.time)}` : ''}</span>
                <span class="text-slate-500 font-semibold">${nutR0(e.kcal)} kcal · P ${nutR1(e.p)} · C ${nutR1(e.c)} · G ${nutR1(e.g)}</span>
              </div>
              ${(e.items || []).length ? `<div class="space-y-0.5">${e.items.map(it => `
                <div class="flex items-center justify-between text-xs">
                  <span class="text-slate-700">${escapeHtml(String(it.name || ''))}${it.amount ? ` <span class="text-slate-400">(${escapeHtml(String(it.amount))})</span>` : ''}</span>
                  <span class="text-slate-500 whitespace-nowrap pl-2">${nutR0(it.kcal)} kcal${it.p ? ` · ${nutR1(it.p)} g P` : ''}</span>
                </div>`).join('')}</div>` : ''}
              ${e.rawInput ? `<div class="text-[11px] text-slate-400 mt-1.5 italic">“${escapeHtml(String(e.rawInput).slice(0, 160))}”</div>` : ''}
            </div>`).join('')}
          ${(dia.energia != null || dia.hambre != null || dia.animo != null) ? `
          <div class="text-[11px] text-slate-500 pt-1">Ese día reportó: ${[dia.energia != null ? `energía ${dia.energia}/5` : '', dia.hambre != null ? `hambre ${dia.hambre}/5` : '', dia.animo != null ? `ánimo ${dia.animo}/5` : ''].filter(Boolean).join(' · ')}</div>` : ''}
        </div>` : (dia.registrado ? '<div class="mt-2 text-xs text-slate-400">Registró totales pero sin el detalle de alimentos.</div>' : '')}
      </details>`;
    }).join('')}
  </div>`;
}

// ─── Oportunidades de mejora (Claude) ───────────────────────────────────
// El navegador manda SOLO el análisis ya calculado; el prompt de coach y la
// API key viven en /api/coach-insight.js. La respuesta llega por streaming y
// se pinta a medida que se genera.

// Parser del formato @@BLOQUE. Tolera respuestas a medio llegar: lo que ya
// está completo se pinta, lo que falta simplemente todavía no aparece.
function nutParseIa(txt) {
  const out = { diagnostico: '', oportunidades: [], noTocar: '', preguntas: [], alerta: '' };
  if (!txt) return out;
  const partes = String(txt).split(/\n?@@/g).filter(s => s.trim());
  for (const parte of partes) {
    const nl = parte.indexOf('\n');
    const head = (nl === -1 ? parte : parte.slice(0, nl)).trim().toUpperCase();
    const body = (nl === -1 ? '' : parte.slice(nl + 1)).trim();
    if (head === 'DIAGNOSTICO' || head === 'DIAGNÓSTICO') out.diagnostico = body;
    else if (head === 'OPORTUNIDAD') {
      const o = { titulo: '', impacto: '', dato: '', porque: '', accion: '', mensaje: '' };
      let campo = null;
      for (const linea of body.split('\n')) {
        const m = linea.match(/^\s*(titulo|título|impacto|dato|porque|por qué|porqué|accion|acción|mensaje)\s*:\s*(.*)$/i);
        if (m) {
          const k = m[1].toLowerCase();
          campo = k.startsWith('tit') ? 'titulo'
            : k.startsWith('imp') ? 'impacto'
            : k.startsWith('dat') ? 'dato'
            : k.startsWith('por') ? 'porque'
            : k.startsWith('acc') ? 'accion' : 'mensaje';
          o[campo] = m[2].trim();
        } else if (campo) {
          o[campo] += (o[campo] ? '\n' : '') + linea.trim();
        }
      }
      if (o.titulo || o.accion || o.mensaje) out.oportunidades.push(o);
    }
    else if (head === 'NO_TOCAR') out.noTocar = body;
    else if (head === 'PREGUNTAS') out.preguntas = body.split('\n').map(s => s.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
    else if (head === 'ALERTA') out.alerta = /^ningun/i.test(body) ? '' : body;
  }
  return out;
}

const NUT_IMPACTO = {
  alto: ['bg-red-50', 'text-red-700', 'border-red-200'],
  medio: ['bg-amber-50', 'text-amber-700', 'border-amber-200'],
  bajo: ['bg-slate-50', 'text-slate-600', 'border-slate-200'],
};

function nutRenderIa(txt) {
  const r = nutParseIa(txt);
  if (!r.diagnostico && !r.oportunidades.length) {
    return `<div class="text-sm text-slate-500 whitespace-pre-wrap">${escapeHtml(txt || '')}</div>`;
  }
  return `
    ${r.diagnostico ? `<div class="card bg-slate-900 text-white border-0 mb-4">
      <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold mb-1">Diagnóstico de la semana</div>
      <div class="text-sm leading-relaxed whitespace-pre-wrap">${escapeHtml(r.diagnostico)}</div>
    </div>` : ''}

    ${r.oportunidades.map((o, i) => {
      const imp = NUT_IMPACTO[(o.impacto || 'medio').toLowerCase()] || NUT_IMPACTO.medio;
      return `<div class="card mb-3 border-l-4 ${imp[2].replace('border-', 'border-l-')}">
        <div class="flex items-start justify-between gap-3 mb-2">
          <div class="font-bold text-slate-900">${i + 1}. ${escapeHtml(o.titulo || 'Oportunidad')}</div>
          ${o.impacto ? `<span class="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${imp[0]} ${imp[1]} whitespace-nowrap">impacto ${escapeHtml(o.impacto)}</span>` : ''}
        </div>
        ${o.dato ? `<div class="text-xs bg-slate-50 rounded-lg px-3 py-2 mb-2 font-mono text-slate-700">📊 ${escapeHtml(o.dato)}</div>` : ''}
        ${o.porque ? `<div class="text-sm text-slate-600 mb-2"><span class="font-semibold text-slate-700">Por qué importa:</span> ${escapeHtml(o.porque)}</div>` : ''}
        ${o.accion ? `<div class="text-sm text-slate-800 mb-2"><span class="font-semibold">Qué hacer:</span> ${escapeHtml(o.accion)}</div>` : ''}
        ${o.mensaje ? `<div class="bg-emerald-50 border border-emerald-100 rounded-xl p-3 mt-2">
          <div class="flex items-center justify-between mb-1">
            <span class="text-[10px] uppercase tracking-wider font-bold text-emerald-800">Para copiarle al cliente</span>
            <button class="text-[11px] font-semibold text-emerald-700 hover:underline" onclick="nutCopiar(${i})">📋 Copiar</button>
          </div>
          <div class="text-sm text-emerald-900 whitespace-pre-wrap" id="nut-msg-${i}">${escapeHtml(o.mensaje)}</div>
        </div>` : ''}
      </div>`;
    }).join('')}

    ${r.noTocar ? `<div class="card bg-emerald-50 border-emerald-100 mb-3">
      <div class="text-[10px] uppercase tracking-wider font-bold text-emerald-800 mb-1">✅ Esto NO se toca esta semana</div>
      <div class="text-sm text-emerald-900 whitespace-pre-wrap">${escapeHtml(r.noTocar)}</div>
    </div>` : ''}

    ${r.preguntas.length ? `<div class="card mb-3">
      <div class="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-2">❓ Pregúntale antes de ajustar</div>
      <ul class="text-sm text-slate-700 space-y-1 list-disc pl-5">${r.preguntas.map(q => `<li>${escapeHtml(q)}</li>`).join('')}</ul>
    </div>` : ''}

    ${r.alerta ? `<div class="card bg-amber-50 border-amber-200">
      <div class="text-[10px] uppercase tracking-wider font-bold text-amber-800 mb-1">⚠️ Para vigilar o derivar</div>
      <div class="text-sm text-amber-900">${escapeHtml(r.alerta)}</div>
    </div>` : ''}`;
}

// Lo que costó DE VERDAD esta generación. El selector da un rango; esto da
// el número. Sin esto el coach solo se entera a fin de mes.
function nutCostoHTML(uso, modelo, nivel, segundos) {
  const p = ASIS_PRECIOS?.[modelo] || { entrada: 5, salida: 25 };
  const usd = ((uso.entrada - uso.cache) * p.entrada + uso.cache * (p.cache ?? p.entrada / 10) + uso.salida * p.salida) / 1e6;
  const cop = Math.round(usd * (Number(_settings.usd_cop_rate) || 4000));
  const etq = NIVELES_IA[nivel]?.etiqueta || nivel;
  return `
    <div class="text-[11px] text-slate-400 mt-2 text-right">
      ${escapeHtml(etq)} · ${(uso.entrada + uso.salida).toLocaleString('es-CO')} tokens
      ${uso.cache ? `(${uso.cache.toLocaleString('es-CO')} reusados)` : ''}
      · ${segundos} s · <strong>≈ ${cop.toLocaleString('es-CO')} COP</strong>
    </div>`;
}

window.nutCopiar = (i) => {
  const el = document.getElementById(`nut-msg-${i}`);
  if (!el) return;
  navigator.clipboard.writeText(el.textContent.trim())
    .then(() => toast('✓ Mensaje copiado'))
    .catch(() => toast('No pude copiar'));
};

function nutVistaIA(a) {
  const yaHay = !!_nut.ia?.texto;
  if (!NIVELES_IA[_nut.nivel]) _nut.nivel = nivelIaGuardado('insight');
  return `
  <div class="card mb-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="max-w-xl">
        <h3 class="font-bold text-slate-900">🧠 Oportunidades de mejora</h3>
        <p class="text-xs text-slate-500 mt-1">Claude lee el análisis completo de esta semana (registro, macros, alimentos, patrones, su objetivo y sus restricciones) y te devuelve las 3-5 palancas que de verdad mueven la aguja, con el mensaje listo para enviarle.</p>
        ${yaHay ? `<p class="text-[11px] text-slate-400 mt-1">Última generación: ${_fmtDateTime(_nut.ia.at)}</p>` : ''}
      </div>
      <button class="btn btn-primary" id="nut-ia-btn" onclick="nutGenerarIA()">${yaHay ? '🔄 Volver a generar' : '✨ Generar oportunidades'}</button>
    </div>

    <div class="mt-3" id="nut-nivel-caja">
      <div class="text-[11px] font-semibold text-slate-500 mb-1.5">¿Qué tan a fondo quieres que lo analice?</div>
      ${selectorNivelHTML('insight', _nut.nivel, 'nutNivel')}
      <div class="text-[11px] text-slate-400 mt-1.5">${escapeHtml(NIVELES_IA[_nut.nivel].ayuda)}</div>
    </div>

    <details class="mt-3">
      <summary class="cursor-pointer text-xs font-semibold text-slate-500">➕ Agregar contexto que la data no ve (opcional)</summary>
      <textarea id="nut-ia-nota" rows="2" class="text-sm mt-2" placeholder="Ej: viajó jueves y viernes · está con gastritis · dijo que el gym le queda lejos esta semana"></textarea>
      <p class="text-[11px] text-slate-400 mt-1">Esto es solo para ESTA semana. Lo que aplica siempre —tu método— va en la guía del agente.</p>
    </details>

    <div class="text-[11px] text-slate-500 mt-3 pt-3 border-t border-slate-100">
      ${(_settings.guia_alimentacion || '').trim()
        ? '✅ Está usando <strong>tu guía</strong> de alimentación.'
        : 'Todavía no le has dicho cómo trabajas tú.'}
      <button class="text-emerald-700 font-semibold ml-1" onclick="abrirGuiaAgente('alim')">Ajustar cómo trabaja este agente →</button>
    </div>
    ${a.registro.dias_registrados < 3 ? '<div class="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mt-3">Con menos de 3 días registrados, lo único que la IA puede recomendar honestamente es que registre. Igual puedes generarlo.</div>' : ''}
  </div>
  <div id="nut-ia-out">${yaHay ? nutRenderIa(_nut.ia.texto) : '<div class="card text-sm text-slate-400">Todavía no has generado las oportunidades de esta semana.</div>'}</div>`;
}

// Cambiar de nivel repinta SOLO la caja del selector: repintar la vista
// entera borraría lo que hayas escrito en "contexto que la data no ve".
window.nutNivel = (nivel) => {
  if (!NIVELES_IA[nivel]) return;
  _nut.nivel = nivel;
  guardarNivelIa('insight', nivel);
  const caja = document.getElementById('nut-nivel-caja');
  if (caja) {
    caja.innerHTML = `
      <div class="text-[11px] font-semibold text-slate-500 mb-1.5">¿Qué tan a fondo quieres que lo analice?</div>
      ${selectorNivelHTML('insight', nivel, 'nutNivel')}
      <div class="text-[11px] text-slate-400 mt-1.5">${escapeHtml(NIVELES_IA[nivel].ayuda)}</div>`;
  }
};

window.nutGenerarIA = async () => {
  const a = _nut.analisis;
  if (!a) { toast('Primero carga una semana'); return; }
  const btn = document.getElementById('nut-ia-btn');
  const out = document.getElementById('nut-ia-out');
  const nota = (document.getElementById('nut-ia-nota')?.value || '').trim();
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Analizando…'; }
  if (out) out.innerHTML = '<div class="card text-sm text-slate-500">Leyendo la semana y buscando las palancas…</div>';

  let texto = '';
  const uso = { entrada: 0, salida: 0, cache: 0 };
  const modeloUsado = NIVELES_IA[_nut.nivel]?.modelo || 'claude-opus-5-5';
  const arranque = Date.now();
  marcarTrabajo(true);
  try {
    const r = await fetch('/api/coach-insight', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ analisis: a, extra: nota, guia: _settings.guia_alimentacion || '', nivel: _nut.nivel }),
    });
    if (!r.ok || !r.body) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.code === 'no_api_key'
        ? 'Falta la variable ANTHROPIC_API_KEY en el proyecto del CRM en Vercel (Settings → Environment Variables) y volver a desplegar.'
        : (err.error || `El servidor respondió ${r.status}`));
    }
    // SSE de Anthropic: solo nos interesan los text_delta del bloque de texto.
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let ultimoPintado = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lineas = buf.split('\n');
      buf = lineas.pop() || '';
      for (const linea of lineas) {
        if (!linea.startsWith('data:')) continue;
        const raw = linea.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        let ev; try { ev = JSON.parse(raw); } catch (e) { continue; }
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') texto += ev.delta.text;
        if (ev.type === 'error') throw new Error(ev.error?.message || 'Error de la API');
        // El gasto real llega en el propio stream: message_start trae la
        // entrada, message_delta la salida acumulada. Así el costo que se
        // muestra es el de verdad, no la estimación del selector.
        if (ev.type === 'message_start' && ev.message?.usage) {
          uso.entrada = ev.message.usage.input_tokens || 0;
          uso.cache = ev.message.usage.cache_read_input_tokens || 0;
        }
        if (ev.type === 'message_delta' && ev.usage) uso.salida = ev.usage.output_tokens || 0;
      }
      // Repintar como mucho 4 veces por segundo: el parser corre sobre todo
      // el texto y no vale la pena hacerlo en cada chunk.
      if (out && Date.now() - ultimoPintado > 250) {
        ultimoPintado = Date.now();
        out.innerHTML = nutRenderIa(texto) + '<div class="text-xs text-slate-400 mt-2">✍️ escribiendo…</div>';
      }
    }
    // El corte por tiempo de la función de Vercel se ve exactamente igual que
    // un final normal: el stream termina y ya. Si acabó sospechosamente cerca
    // del límite y sin cerrar el análisis, se dice — callarlo deja al coach
    // pensando que la IA "no tiene nada que decir".
    const segundos = Math.round((Date.now() - arranque) / 1000);
    if (!texto.trim()) {
      throw new Error(segundos >= 55
        ? `Se cortó a los ${segundos} s sin devolver nada. Es el límite de tiempo de la función en Vercel: el análisis tardó más de 60 s. Vuelve a intentarlo, o baja el esfuerzo del modelo (CRM_INSIGHT_EFFORT=medium en Vercel).`
        : 'La respuesta llegó vacía. Intenta de nuevo.');
    }
    if (segundos >= 55 && !/@@FIN|@@ALERTA|@@PREGUNTAS/.test(texto)) {
      texto += `\n\n_(⚠️ El análisis se cortó a los ${segundos} s por el límite de tiempo de Vercel. Lo de arriba está completo hasta donde alcanzó.)_`;
    }
    _nut.ia = { texto, at: new Date().toISOString(), modelo: modeloUsado, nivel: _nut.nivel, uso };
    if (out) out.innerHTML = nutRenderIa(texto) + nutCostoHTML(uso, modeloUsado, _nut.nivel, segundos);
    try {
      const p = ASIS_PRECIOS?.[modeloUsado] || { entrada: 5, salida: 25 };
      const usd = ((uso.entrada - uso.cache) * p.entrada + uso.cache * (p.cache ?? p.entrada / 10) + uso.salida * p.salida) / 1e6;
      registrarCostoIa('insight', _nut.nivel, usd * (Number(_settings.usd_cop_rate) || 4000));
    } catch (e) { /* el costo es informativo */ }
    await nutGuardarIa(_nut.clienteId, _nut.semana, texto, modeloUsado);
    toast('✓ Oportunidades listas');
  } catch (e) {
    if (out) out.innerHTML = `<div class="card border-l-4 border-red-400">
      <div class="font-bold text-slate-800 mb-1">No pude generar las oportunidades</div>
      <p class="text-sm text-slate-600">${escapeHtml(e.message || String(e))}</p>
      ${texto ? `<div class="mt-3 pt-3 border-t border-slate-100">${nutRenderIa(texto)}</div>` : ''}
    </div>`;
  } finally {
    marcarTrabajo(false);
    if (btn) { btn.disabled = false; btn.textContent = _nut.ia?.texto ? '🔄 Volver a generar' : '✨ Generar oportunidades'; }
  }
};

// Botón "Nutrición" en la barra de navegación (mismo truco que el de IA:
// se clona un botón existente para no depender del HTML del shell).
(function addNutricionNav() {
  try {
    const anchor = document.querySelector('.nav-item');
    if (!anchor || document.querySelector('.nav-item[data-view="nutricion"]')) return;
    const btn = anchor.cloneNode(true);
    btn.dataset.view = 'nutricion';
    btn.classList.remove('active');
    btn.textContent = '🥗 Nutrición';
    const negocio = document.querySelector('.nav-item[data-view="negocio"]');
    anchor.parentNode.insertBefore(btn, negocio || null);
    btn.addEventListener('click', () => navigate('nutricion'));
  } catch (e) { /* si el shell cambia, no rompe nada */ }
})();

// Atajo desde la ficha del cliente: abre la sección ya parada en ese cliente.
window.verNutricionCliente = (clienteId) => {
  _nut.clienteId = clienteId;
  _nut.semana = _nut.semana || fmt.semanaISO();
  _nut.ia = null;
  closeModal();
  navigate('nutricion');
  nutCargar(clienteId, _nut.semana);
};
