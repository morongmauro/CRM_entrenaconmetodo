// =====================================================
// CALENTAR · que la primera vez también sea inmediata
//
// memoria.js hace instantáneo lo que ya se leyó. Esto lee ANTES de que lo
// abras lo que probablemente vas a abrir:
//  · el cliente sobre el que pasas el mouse (o tocas);
//  · con el CRM quieto, las demás secciones y los clientes activos, de a dos.
// Solo lee, y se detiene mientras estás usando la pantalla.
// =====================================================
(function () {
  const TOPE = 25, hechos = new Set();
  let uso = 0;
  ['pointerdown', 'keydown', 'wheel'].forEach(ev => document.addEventListener(ev, () => { uso = Date.now(); }, { capture: true, passive: true }));
  const espera = (ms) => new Promise(r => setTimeout(r, ms));
  const quieto = async () => { while (document.hidden || Date.now() - uso < 1500) await espera(700); };
  const si = (f) => Promise.resolve().then(f).catch(() => {});

  // Lo que pide Seguimiento al abrir a un cliente, en el mismo orden.
  async function cliente(id) {
    if (!id || hechos.has(id) || typeof db === 'undefined') return;
    hechos.add(id);
    const c = ((await db.clientes.list().catch(() => [])) || []).find(x => String(x.id) === String(id));
    if (!c) return;
    await Promise.all([
      si(() => esSemanaDe(c, esLunesInicial(fmt.hoy()))),
      si(async () => { const cs = await smCiclos(c); await Promise.all(cs.slice(-2).map(f => smLeer(c, f))); }),
      si(() => asiDatos(c.id)), si(() => anLeer(c.id)),
      si(() => db.mediciones.listCliente(c.id)), si(() => db.metas.listCliente(c.id)),
      si(() => getMealtrackerDataMerged(c)),
    ]);
  }
  window.calentarCliente = cliente;
  // Sus ciclos y sus rutinas, para construir en Rutinas.
  const conRutinas = new Set();
  async function rutinas(id) {
    if (!id || conRutinas.has(id)) return; conRutinas.add(id);
    const fs = (await entDb.fases(id)) || [];
    const rs = (await Promise.all(fs.map(f => entDb.rutinasDeFase(f.id)))).flat();
    const vig = entCicloVigente(fs), ids = rs.filter(x => vig && x.fase_id === vig.id).map(x => x.id);
    if (ids.length) await entDb.ejerciciosDeRutinas(ids);
  }
  const pagos = async () => {
    const mes = fmt.mesActual(), ini = pagSumarMes(mes, -2);
    await Promise.all([db.clientes.list(), db.pagos.listRango(ini, pagSumarMes(ini, 11)), db.pagos.listMes(mes)]);
  };
  const ciclos = async () => { await entDb.musculos(); await entResumenCiclos(Object.fromEntries((await cicDatos()).map(f => [f.cliente.id, f]))); };

  // El puntero sobre una sección del menú: se lee ya lo que va a pedir.
  const SECCION = {
    toques: () => tqDatos(), bandeja: () => bdjCargar(), journey: () => jnCargar(), pagos, entrenamiento: ciclos,
    seguimiento: () => cliente(_selectedClienteId), clientes: () => db.clientes.list(),
  };
  const deMenu = (e) => { const b = e.target && e.target.closest && e.target.closest('[data-view]'), f = b && b.dataset.view !== _currentView && SECCION[b.dataset.view]; if (f) si(f); };
  document.addEventListener('pointerover', deMenu, { passive: true });

  const idDe = (el) => {
    const x = el && el.closest && el.closest('[data-tq-cliente],[data-cli],[data-seg-cli],[data-cliente],[onclick*="segIr("],[onclick*="entVerCliente("]');
    if (!x) return null;
    return x.dataset.tqCliente || x.dataset.segCli || x.dataset.cli || x.dataset.cliente || ((x.getAttribute('onclick') || '').match(/(?:segIr|entVerCliente)\('([^']+)'/) || [])[1] || null;
  };
  const leer = (id) => (_currentView === 'entrenamiento' ? si(() => rutinas(id)) : si(() => cliente(id)));
  let t = null, sobre = null;
  document.addEventListener('pointerover', (e) => { const id = idDe(e.target); if (id === sobre) return; sobre = id; clearTimeout(t); if (id) t = setTimeout(() => leer(id), 90); }, { passive: true });
  document.addEventListener('pointerdown', (e) => { const id = idDe(e.target); if (id) leer(id); }, { capture: true, passive: true });

  // Al abrirlo por código (un botón, la Bandeja): se pide todo a la vez en
  // vez de que cada tarjeta espere a la anterior.
  for (const n of ['segIr', 'seleccionarCliente', 'entVerCliente']) {
    const f = window[n]; if (typeof f !== 'function') continue;
    window[n] = function (id) { if (id) si(() => (n === 'entVerCliente' ? rutinas(id) : cliente(id))); return f.apply(this, arguments); };
  }

  async function todo() {
    while (typeof _currentView === 'undefined' || !document.getElementById('app-screen') || document.getElementById('app-screen').offsetParent === null && !view.firstElementChild) await espera(1000);
    await espera(3500);
    for (const f of [() => tqDatos(), () => bdjCargar(), () => jnCargar(), () => db.seguimientos.listAll(), pagos, ciclos]) { await quieto(); await si(f); await espera(150); }
    const cs = ((await db.clientes.list().catch(() => [])) || []).filter(c => c.estado === 'activo').slice(0, TOPE);
    // Primero el que tienes abierto en Seguimiento.
    cs.sort((a, b) => (b.id === _selectedClienteId) - (a.id === _selectedClienteId));
    // De a dos, con un respiro.
    for (let i = 0; i < cs.length; i += 2) { await quieto(); await Promise.all(cs.slice(i, i + 2).map(async c => { await cliente(c.id); await si(() => rutinas(c.id)); })); await espera(400); }
  }
  si(todo);
})();
