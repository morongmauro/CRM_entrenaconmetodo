// =====================================================
// MEMORIA DE LECTURAS · que cada clic sea inmediato
//
// Antes lo leído valía 15 segundos: pasado ese rato, abrir un cliente en
// Seguimiento volvía a esperar 80 consultas (4 a 7 s) y volver al que acababas
// de ver, otras 50. Ahora:
//  · lo que ya se leyó alguna vez se muestra AL INSTANTE, y por detrás se
//    pregunta si cambió. Si cambió, la pantalla se actualiza sola; si estás
//    escribiendo o tienes una ventana abierta, espera a que termines;
//  · al guardar algo, lo de ESA tabla se olvida y se lee de nuevo antes de
//    mostrarse: nunca ves viejo lo que acabas de cambiar. El resto se muestra
//    y se vuelve a comprobar;
//  · se guarda en este navegador (IndexedDB), por usuario, para que también
//    abra rápido al recargar. Se borra al cerrar sesión y a los 3 días;
//  · los clientes, los pagos y los ajustes son otra cosa: con ellos se decide
//    (cobros, cortes, estados), así que nunca salen con más de 2 minutos ni se
//    guardan en el navegador. Para que igual sea inmediato, se refrescan solos
//    mientras usas el CRM.
//
//  Antes de calcular algo que se va a escribir, llama
//  `lecturasFrescas('pagos', 'clientes')` y esas tablas se leen de la base.
//
// Va antes que app.js: es el `fetch` que usa supabase-js.
// =====================================================
(function () {
  const FRESCA_MS = 15000, GUARDADA_MS = 3 * 86400000, TOPE = 1500;
  const base = window.fetch.bind(window);
  const M = new Map();            // clave → { en, r, p, url }
  let usuario = '', epoca = 0;

  const metodo = (u, o) => String((o && o.method) || (u && u.method) || 'GET').toUpperCase();
  const dir = (u) => (typeof u === 'string' ? u : (u && u.url) || String(u));
  const DECIDE = /\/rest\/v1\/(clientes|pagos|settings)\?|action=reminders/, DECIDE_MS = 120000;
  // Escrituras que no cambian ningún dato: entrar, firmar una foto, preguntarle a la IA.
  const INOCUA = /\/auth\/v1\/|\/storage\/v1\/object\/(sign|list)|\/api\/(coach-auth|coach-insight|coach-ask|payment-status)/;

  function alEscribir(url) {
    if (INOCUA.test(url)) return;
    epoca++;
    const t = (url.match(/\/rest\/v1\/(?!rpc\/)([a-z_0-9]+)/) || [])[1];
    for (const [k, x] of M) {
      if (!t || x.url.includes(t)) { M.delete(k); borrar(k); } else x.en = 0;
    }
  }
  window.fetch = (u, o) => {
    const m = metodo(u, o);
    if (m === 'GET' || m === 'HEAD') return base(u, o);
    const url = dir(u);
    alEscribir(url);
    return base(u, o).finally(() => alEscribir(url));
  };
  window.lecturasFrescas = (...tablas) => { epoca++; for (const [k, x] of M) if (tablas.some(t => x.url.includes(`/rest/v1/${t}?`))) { M.delete(k); borrar(k); } };
  window.olvidarLecturas = () => { epoca++; M.clear(); vaciar(); };

  // ── Una lectura: lo que haya, ya; y si no es de ahora, se comprueba ──
  // `pedir` devuelve { ok, … , cuerpo } (cuerpo = texto, para comparar).
  async function leer(k, url, pedir) {
    await listo;
    let x = M.get(k);
    if (x) { x.uso = Date.now(); x.pedir = pedir; }
    if (x && x.r) {
      const edad = Date.now() - x.en;
      if (edad > DECIDE_MS && DECIDE.test(url)) return x.p || traer(k, x, pedir, true);
      if (!x.p && edad > FRESCA_MS) traer(k, x, pedir, true).catch(() => {});
      return x.r;
    }
    if (x && x.p) return x.p;
    x = { en: 0, r: null, p: null, url, uso: Date.now(), pedir };
    M.set(k, x);
    if (M.size > TOPE) { const v = M.keys().next().value; M.delete(v); borrar(v); }
    return traer(k, x, pedir, false);
  }
  function traer(k, x, pedir, callada) {
    const e = epoca;
    x.p = Promise.resolve().then(pedir).then((r) => {
      x.p = null;
      if (!r || !r.ok) { if (!x.r && M.get(k) === x) M.delete(k); return r; }
      // Se guardó algo mientras venía: esta respuesta puede ser de antes.
      if (e !== epoca && M.get(k) !== x) return r;
      const cambio = callada && x.r && x.r.cuerpo !== r.cuerpo;
      x.r = r; x.en = e === epoca ? Date.now() : 0;
      guardar(k, x);
      if (cambio) novedad();
      return r;
    }, (err) => { x.p = null; if (!x.r && M.get(k) === x) M.delete(k); throw err; });
    return x.p;
  }

  const deQuien = (auth) => {
    try { return JSON.parse(atob(auth.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || ''; } catch (e) { return ''; }
  };
  // El fetch de supabase-js.
  window.fetchLecturas = async (u, o) => {
    const url = dir(u);
    if (metodo(u, o) !== 'GET' || !url.includes('/rest/v1/') || url.includes('/rpc/')) return window.fetch(u, o);
    const h = new Headers((o && o.headers) || (u && u.headers) || {});
    const quien = deQuien(h.get('authorization') || '');
    if (quien !== usuario) { if (usuario) window.olvidarLecturas(); usuario = quien; }
    const k = [quien, url, h.get('range'), h.get('accept'), h.get('prefer')].join('|');
    // Sin la señal de cancelar de quien pregunta primero: la respuesta es de todos.
    const { signal, ...op } = o || {};
    const r = await leer(k, url, () => base(u, op).then(async r => ({ ok: r.ok, status: r.status, statusText: r.statusText, headers: [...r.headers.entries()], cuerpo: await r.text() })));
    return new Response([204, 205, 304].includes(r.status) ? null : r.cuerpo, { status: r.status, statusText: r.statusText, headers: r.headers.filter(([n]) => !/^content-(encoding|length)$/i.test(n)) });
  };
  // Lo que viene de la app (coach-data): `pedir` devuelve el texto, o null si falló.
  window.memoriaTexto = async (ruta, pedir) => {
    const r = await leer('app|' + ruta, 'app:' + ruta, async () => { const t = await pedir(); return t == null ? { ok: false, cuerpo: null } : { ok: true, cuerpo: t }; });
    return r && r.ok ? r : null;
  };
  window.memoriaOlvidarApp = () => { epoca++; for (const [k] of M) if (k.startsWith('app|')) { M.delete(k); borrar(k); } };

  // ── Llegó algo distinto: repintar sin estorbar ───────────────────────
  let tNov = null, hay = false, repintados = 0, repintadoEn = 0;
  const libre = () => {
    if (document.hidden) return false;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return false;
    if (document.querySelector('.modal, [role="dialog"], dialog[open], [data-modal]')) return false;
    const v = document.getElementById('view');
    if (v && [...v.querySelectorAll('textarea')].some(t => t.value.trim() && t.value !== t.defaultValue)) return false;
    return Date.now() - tocado > 1200;
  };
  let tocado = 0;
  ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(ev => document.addEventListener(ev, () => { tocado = Date.now(); if (ev === 'pointerdown') repintados = 0; }, { capture: true, passive: true }));
  function novedad() { hay = true; clearTimeout(tNov); tNov = setTimeout(intentar, 350); }
  function intentar() {
    if (!hay) return;
    if ([...M.values()].some(x => x.p) || !libre()) { tNov = setTimeout(intentar, 500); return; }
    hay = false;
    if (typeof window.seccionesAlDia === 'function') window.seccionesAlDia();
    // Tope por clic o por minuto: si una respuesta cambiara siempre, no se
    // repinta sin fin; y si dejas el CRM quieto, se sigue poniendo al día.
    if (Date.now() - repintadoEn > 60000) repintados = 0;
    repintadoEn = Date.now();
    if (repintados++ < 2 && typeof window.repintarSeccion === 'function') window.repintarSeccion();
  }

  // Clientes, pagos y ajustes al día mientras usas el CRM, y al volver a él.
  function alDia() {
    if (document.hidden || Date.now() - tocado > 600000) return;
    for (const [k, x] of M) if (x.r && !x.p && x.pedir && !k.startsWith('app|') && DECIDE.test(x.url) && Date.now() - x.uso < 1800000 && Date.now() - x.en > 45000) traer(k, x, x.pedir, true).catch(() => {});
  }
  setInterval(alDia, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tocado = tocado || Date.now(); alDia(); } });

  // ── Guardado en el navegador ─────────────────────────────────────────
  let db = null; const porGuardar = new Map(); let tG = null;
  const abrir = () => new Promise((ok) => {
    try {
      const q = indexedDB.open('crm-memoria', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('lecturas');
      q.onsuccess = () => { db = q.result; ok(); }; q.onerror = () => ok(); q.onblocked = () => ok();
    } catch (e) { ok(); }
  });
  const listo = Promise.race([(async () => {
    await abrir(); if (!db) return;
    await new Promise((ok) => {
      const s = db.transaction('lecturas').objectStore('lecturas'), ks = s.getAllKeys(), vs = s.getAll();
      vs.onsuccess = () => {
        const ya = Date.now();
        ks.result.forEach((k, i) => { const v = vs.result[i]; if (ya - v.en > GUARDADA_MS) borrar(k); else if (!M.has(k)) M.set(k, { en: 0, r: v.r, p: null, url: v.url }); });
        ok();
      };
      vs.onerror = () => ok();
    });
  })().catch(() => {}), new Promise(r => setTimeout(r, 700))]);
  function guardar(k, x) { if (DECIDE.test(x.url)) return; porGuardar.set(k, { en: x.en || Date.now(), r: x.r, url: x.url }); clearTimeout(tG); tG = setTimeout(bajar, 1500); }
  function borrar(k) { porGuardar.set(k, null); clearTimeout(tG); tG = setTimeout(bajar, 300); }
  function bajar() {
    if (!db || !porGuardar.size) return;
    try {
      const s = db.transaction('lecturas', 'readwrite').objectStore('lecturas');
      for (const [k, v] of porGuardar) v ? s.put(v, k) : s.delete(k);
      porGuardar.clear();
    } catch (e) { porGuardar.clear(); }
  }
  function vaciar() { porGuardar.clear(); try { if (db) db.transaction('lecturas', 'readwrite').objectStore('lecturas').clear(); } catch (e) { /* sin guardado */ } }
  window.addEventListener('pagehide', bajar);
})();
