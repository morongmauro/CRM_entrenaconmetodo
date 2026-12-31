// =====================================================
// CRM EntrenaConMétodo · MÓDULO CENTRO DE APRENDIZAJE
// =====================================================
// Qué contenido del Centro de Recursos ha visto CADA CLIENTE, y quién ha
// visto CADA CONTENIDO. Las dos direcciones de la misma pregunta.
//
// Hasta ahora esto solo existía cliente por cliente, dentro de su ficha:
// para saber quién no ha abierto las cápsulas había que entrar a doce
// fichas y acordarse. Aquí está de una vez, y desde los dos lados:
//
//   Por cliente   — una fila por persona: onboarding, guía, cápsulas y
//                   podcast, con su porcentaje y su última señal de vida.
//                   Se despliega y muestra pieza por pieza qué vio y qué
//                   le falta, con un botón para copiar lo que le falta y
//                   pegárselo por chat.
//   Por contenido — una fila por pieza publicada: cuántos la vieron, y
//                   quiénes NO. Es la vista para decidir qué recordar esta
//                   semana: si el 80% no abrió una cápsula, el problema es
//                   la cápsula, no el cliente.
//   Matriz        — la cuadrícula completa, clientes × contenido. Para
//                   verlo todo de un golpe y para exportarlo.
//
// ─── DE DÓNDE SALEN LOS DATOS ───────────────────────────────────────
// De la vista `reading_state` del Supabase del Centro de Recursos, que es
// lo que ya lee app.js (`cargarLecturasCentro` / `fetchLecturasCentro`).
// Aquí NO se consulta nada nuevo: se reusa la misma carga, que se pide una
// sola vez por sesión y queda en cache. El botón ↻ la vacía.
//
// Los catálogos (qué hay publicado) viven en app.js, junto a la carga:
// CENTRO_HUB_SECCIONES, CENTRO_GUIA, CENTRO_CAPSULAS y CENTRO_PODCASTS.
// Si publicas algo nuevo en el otro repo, se añade allí.
//
// ─── CÓMO SE INSTALA ────────────────────────────────────────────────
// Igual que Entrenamiento y Composición: se auto-registra en el router y
// clona su propio botón en la barra. En index.html, DESPUÉS de app.js:
//     <script src="/centro-aprendizaje.js"></script>
//
// ─── LO QUE ESTE MÓDULO NO PUEDE SABER ──────────────────────────────
// El centro registra la lectura con el NOMBRE que el cliente escribió al
// entrar. Si escribió "Juan" y en el CRM está como "Juan Sebastián
// Mariño", aquí aparece como si no hubiera abierto nada. Por eso la
// pestaña "Por cliente" avisa cuando hay lecturas cuyo nombre no cuadra
// con ningún cliente: casi siempre es eso, no un cliente inactivo.
// =====================================================

const _ap = {
  tab: 'clientes',      // clientes | contenido | matriz
  q: '',                // búsqueda por nombre
  soloActivos: true,
  abierto: null,        // id del cliente desplegado
  bloque: 'todo',       // todo | hub | guia | capsula | podcast (filtro de contenido)
  cargando: false,
  datos: null,          // [{ cliente, lec }]
  huerfanos: [],        // nombres del centro que no cuadran con ningún cliente
};

// Los cuatro bloques de contenido, con su catálogo y sus llaves.
function apBloques() {
  return [
    { k: 'hub',     label: 'Onboarding', icono: '🚀',
      catalogo: (typeof CENTRO_HUB_SECCIONES !== 'undefined' ? CENTRO_HUB_SECCIONES : [])
        .map(([id, title]) => ({ id, title, cat: 'Onboarding' })),
      lee: (lec) => (lec.hub || []).map(id => ({ id, vista: true, ...((lec.hubFechas || {})[id] || { fecha: null }) })) },
    { k: 'guia',    label: 'Guía de alimentación', icono: '📖',
      catalogo: typeof CENTRO_GUIA !== 'undefined' ? CENTRO_GUIA : [],
      lee: (lec) => lec.guiaDetalle || [] },
    { k: 'capsula', label: 'Cápsulas', icono: '🖼️',
      catalogo: typeof CENTRO_CAPSULAS !== 'undefined' ? CENTRO_CAPSULAS : [],
      lee: (lec) => lec.capsulas || [] },
    { k: 'podcast', label: 'Podcast', icono: '🎧',
      catalogo: typeof CENTRO_PODCASTS !== 'undefined' ? CENTRO_PODCASTS : [],
      lee: (lec) => lec.podcastDetalle || [] },
  ];
}

// Qué vio un cliente de un bloque: {vistas, total, pct, ids}
function apAvanceBloque(lec, b) {
  const leido = b.lee(lec);
  const ids = new Set(leido.filter(x => x.vista !== false).map(x => x.id));
  const total = b.catalogo.length;
  const vistas = b.catalogo.filter(c => ids.has(c.id)).length;
  return { vistas, total, pct: total ? Math.round((vistas / total) * 100) : 0, ids };
}

// El avance global de un cliente: todas las piezas publicadas sobre el total.
function apAvanceTotal(lec) {
  const bs = apBloques();
  let v = 0, t = 0;
  for (const b of bs) { const a = apAvanceBloque(lec, b); v += a.vistas; t += a.total; }
  return { vistas: v, total: t, pct: t ? Math.round((v / t) * 100) : 0 };
}

// ── Carga ──────────────────────────────────────────────────────────────
// Una sola petición al centro (la de app.js, cacheada) y el cruce con los
// clientes del CRM. `fetchLecturasCentro` no vuelve a pedir nada: filtra
// sobre las filas que ya están en memoria.
async function apCargar() {
  _ap.cargando = true;
  try {
    const todos = await db.clientes.list();
    const filas = await cargarLecturasCentro();
    if (!filas) { _ap.datos = null; return; }
    const datos = [];
    for (const c of todos) {
      const lec = await fetchLecturasCentro(c);
      if (lec) datos.push({ cliente: c, lec });
    }
    _ap.datos = datos;

    // Nombres que el centro registró y que no cuadran con ningún cliente:
    // casi siempre es alguien que escribió su nombre distinto al entrar.
    const conocidos = new Set(todos.map(c => normalizeName(c.nombre)));
    const vistos = new Map();
    for (const f of filas) {
      const n = normalizeName(f.client_name);
      if (!n || conocidos.has(n)) continue;
      vistos.set(n, (vistos.get(n) || 0) + 1);
    }
    _ap.huerfanos = [...vistos.entries()]
      .map(([nombre, piezas]) => ({ nombre, piezas }))
      .sort((a, b) => b.piezas - a.piezas);
  } finally {
    _ap.cargando = false;
  }
}

// Los clientes que se están mirando, ya filtrados.
function apFiltrados() {
  const q = normalizeName(_ap.q);
  return (_ap.datos || [])
    .filter(d => !_ap.soloActivos || d.cliente.estado === 'activo')
    .filter(d => !q || normalizeName(d.cliente.nombre).includes(q))
    .sort((a, b) => apAvanceTotal(a.lec).pct - apAvanceTotal(b.lec).pct
                 || a.cliente.nombre.localeCompare(b.cliente.nombre));
}

// ── Piezas de interfaz ─────────────────────────────────────────────────
function apBarra(pct, vistas, total) {
  const color = pct >= 100 ? '#0E8060' : pct >= 50 ? '#d97706' : pct > 0 ? '#94a3b8' : '#e2e8f0';
  return `<div class="flex items-center gap-2">
    <div class="flex-1 h-1.5 rounded-full overflow-hidden bg-slate-100" style="min-width:50px">
      <div style="width:${Math.min(100, pct)}%;height:100%;background:${color};border-radius:999px"></div>
    </div>
    <span class="text-[11px] font-semibold whitespace-nowrap ${pct >= 100 ? 'text-emerald-700' : pct > 0 ? 'text-slate-600' : 'text-slate-400'}">${vistas}/${total}</span>
  </div>`;
}

function apPunto(vista) {
  return `<span class="inline-flex items-center justify-center w-4 h-4 rounded-full text-[9px] font-bold ${vista ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-300'}">${vista ? '✓' : '○'}</span>`;
}

// ── Pestaña: POR CLIENTE ───────────────────────────────────────────────
function apVistaClientes(soloActivos = '') {
  const lista = apFiltrados();
  if (!lista.length) {
    return `<div class="tb-filtros">${soloActivos}</div><div class="card text-sm text-slate-500">Ningún cliente coincide con el filtro.</div>`;
  }
  const bs = apBloques();
  const filas = lista.map(({ cliente, lec }) => {
    const leidas = apLeidas(lec), porTema = new Map();
    leidas.forEach(x => { const t = apTema(x); if (t) porTema.set(t, (porTema.get(t) || 0) + 1); });
    const temas = [...porTema].sort((a, b) => b[1] - a[1]);
    return { c: cliente, lec, leidas, temas, tot: apAvanceTotal(lec), av: Object.fromEntries(bs.map(b => [b.k, apAvanceBloque(lec, b)])) };
  });
  const tono = (p) => (p >= 70 ? 'verde' : p >= 30 ? 'amarillo' : p > 0 ? 'rojo' : 'gris');
  const estado = (c) => (c.estado === 'activo' ? '' : c.estado === 'pausa' ? 'En pausa' : 'Finalizado');
  _tb.tab.ap = 'aprende';
  _tb.cols.ap = [
    { k: 'cli', t: 'Cliente', orden: f => f.c.nombre, html: f => viCelda('ap', `${f.c.id}|todo`, tbClienteHTML(f.c, estado(f.c) || (f.lec.ultima ? `entró el ${apFecha(f.lec.ultima)}` : f.lec.piezas ? '' : 'nunca lo ha abierto'))) },
    { k: 'com', t: 'Comentario', ayuda: 'Lo que quieres recordar. Solo lo ves tú.', html: f => cmCelda(f.c.id, 'aprendizaje') },
    ...bs.map(b => ({ k: b.k, t: b.label, sub: `de ${b.catalogo.length}`, orden: f => f.av[b.k].pct, html: f => { const a = f.av[b.k]; return viCelda('ap', `${f.c.id}|${b.k}`, tbCelda(String(a.vistas), a.vistas ? `${a.pct} %` : 'nada aún', tono(a.pct))); } })),
    { k: 'foco', t: 'Lo que más lee', sub: 'tema', ayuda: 'El tema del que más contenidos ha visto', orden: f => (f.temas[0] ? f.temas[0][0] : null), html: f => viCelda('ap', `${f.c.id}|todo`, f.temas[0] ? tbCelda(escapeHtml(f.temas[0][0]), `${f.temas[0][1]} vista${f.temas[0][1] === 1 ? '' : 's'}`, 'blanco') : tbCelda('—', 'sin lecturas')) },
    { k: 'ult', t: 'Lo último que vio', orden: f => f.lec.ultima || null, html: f => { const u = f.leidas[0]; return viCelda('ap', `${f.c.id}|todo`, u ? `<div class="ap-ult"><b>${escapeHtml(u.title)}</b><small>${apCuando(u, false)}</small></div>` : tbCelda('—', 'nada aún')); } },
    { k: 'tot', t: 'Total', sub: `de ${filas[0].tot.total}`, orden: f => f.tot.pct, html: f => tbCelda(`${f.tot.pct} %`, f.tot.vistas ? `${f.tot.vistas} vista${f.tot.vistas === 1 ? '' : 's'}` : 'nada aún', tono(f.tot.pct)) },
  ];
  _tb.filas.ap = filas;
  if (!_tb.orden.ap) _tb.orden.ap = { k: 'tot', asc: true };
  const ab = filas.find(f => f.c.id === _ap.abierto);
  const hace7 = evtSumarDias(fmt.hoy(), -6);
  _tb.defs.ap = [['todos', 'Todos', () => true],
    ['semana', 'Leyeron esta semana', f => f.lec.ultimaLectura && f.lec.ultimaLectura >= hace7, '', 'En los últimos 7 días'],
    ['hace', 'Hace más de 7 días', f => f.tot.vistas > 0 && !(f.lec.ultimaLectura && f.lec.ultimaLectura >= hace7), '#9A5B12', 'Han leído, pero no esta semana'],
    ['nada', 'Sin abrir nada', f => f.tot.vistas === 0, '#B2402B']];
  return `${ab ? apDetalle(ab.c, ab.lec) : ''}<div class="tb-linea">${tbFiltrosHTML('ap')}${soloActivos}</div><div data-tb-cuerpo="ap">${tbTablaHTML('ap')}</div>`;
}

const apFecha = (f) => (f ? `${fmt.fechaCorta(f)}${String(f).slice(0, 4) !== fmt.hoy().slice(0, 4) ? ` de ${String(f).slice(0, 4)}` : ''}` : '');
// Cuándo leyó una pieza: su día y su hora. «o antes»: su celular la subió ese
// día junto con otras, así que la leyó ese día o antes.
const apCuando = (x, hora = true) => (x && x.fecha ? `${apFecha(x.fecha)}${x.aprox ? ' o antes' : hora && x.hora ? `<small>${x.hora}</small>` : ''}` : 'sin fecha');
// De qué tema es. El onboarding no tiene tema: es la bienvenida.
const apTema = (x) => (x.k === 'hub' || !x.cat || x.cat === 'Otras' ? '' : x.k === 'guia' ? 'Nutrición' : x.cat);
// Todo lo que vio, lo más reciente primero, con su bloque, su tema y su fecha.
function apLeidas(lec, bloque = 'todo') {
  return apBloques().filter(b => bloque === 'todo' || b.k === bloque).flatMap(b => {
    const nom = new Map(b.catalogo.map(c => [c.id, c]));
    return b.lee(lec).filter(x => x.vista !== false).map(x => ({ ...(nom.get(x.id) || {}), ...x, title: (nom.get(x.id) || {}).title || x.title || x.id, k: b.k, bloque: b.label }));
  }).sort((a, b) => String(b.iso || b.fecha || '').localeCompare(String(a.iso || a.fecha || '')) || a.title.localeCompare(b.title));
}
// La ventana al pararse sobre una celda: qué leyó, de qué tema y cuándo.
viRegistrar('ap', (id) => {
  const [cid, k] = id.split('|'), d = (_ap.datos || []).find(x => String(x.cliente.id) === cid); if (!d) return '';
  const b = apBloques().find(x => x.k === k), xs = apLeidas(d.lec, k), falta = b ? b.catalogo.length - apAvanceBloque(d.lec, b).vistas : 0;
  return `<div class="vi-h"><b>${b ? b.label : 'Todo lo que ha visto'}</b><span>${escapeHtml(d.cliente.nombre)}</span></div>
    ${xs.length ? `<ol class="vi-lista" data-ap-leidas>${xs.map(x => `<li><span><b>${escapeHtml(x.title)}</b><small>${escapeHtml([b ? '' : x.bloque, apTema(x)].filter(Boolean).filter((t, i, a) => a.indexOf(t) === i).join(', '))}</small></span><time>${apCuando(x)}</time></li>`).join('')}</ol>` : '<p class="vi-que">Todavía no ha visto nada de aquí.</p>'}
    ${falta ? `<div class="vi-pie"><span>Le ${falta === 1 ? 'falta 1' : `faltan ${falta}`}</span><button type="button" class="btn btn-secondary btn-sm" onclick="apCopiarPendientes('${cid}','${k}')">Copiar lo que falta</button></div>` : ''}`;
});

// Pieza por pieza, de un cliente: se abre al tocar su fila.
function apDetalle(cliente, lec) {
  const avances = apBloques().map(b => ({ b, a: apAvanceBloque(lec, b), f: new Map(b.lee(lec).map(x => [x.id, x])) }));
  return `<div class="ap-det" data-ap-detalle="${cliente.id}">
    <div class="ap-det-h"><h3>${escapeHtml(cliente.nombre)}</h3>
      <button class="btn btn-secondary btn-sm" onclick="apCopiarPendientes('${cliente.id}','todo')">Copiar todo lo que le falta</button>
      <button class="btn btn-secondary btn-sm" onclick="verCliente('${cliente.id}')">Abrir su ficha</button>
      <button class="btn btn-secondary btn-sm" onclick="apAbrir('${cliente.id}')">Cerrar</button></div>
    <div class="ap-det-g">${avances.map(({ b, a, f }) => `<section><h4>${escapeHtml(b.label)} <span>${a.vistas} de ${a.total}</span></h4>
      ${b.catalogo.map(c => { const v = a.ids.has(c.id); return `<div class="ap-pz${v ? ' si' : ''}"><i>${v ? '✓' : ''}</i><span>${escapeHtml(c.title)}</span><time>${v ? apCuando(f.get(c.id)) : ''}</time></div>`; }).join('')}
      ${a.vistas < a.total ? `<button type="button" class="ca-l" onclick="apCopiarPendientes('${cliente.id}','${b.k}')">Copiar lo que le falta (${a.total - a.vistas})</button>` : '<small class="ap-todo">Lo vio todo</small>'}</section>`).join('')}</div>
  </div>`;
}

// ── Pestaña: POR CONTENIDO ─────────────────────────────────────────────
// La misma pregunta al revés: de cada pieza publicada, quién la vio y
// quién no. Es lo que sirve para decidir qué recordar esta semana.
function apVistaContenido() {
  const lista = apFiltrados();
  if (!lista.length) return `<div class="card text-sm text-slate-500">Ningún cliente coincide con el filtro.</div>`;
  const total = lista.length;
  const bs = apBloques().filter(b => _ap.bloque === 'todo' || _ap.bloque === b.k);

  const bloques = bs.map(b => {
    const avances = lista.map(d => ({ nombre: d.cliente.nombre, ids: apAvanceBloque(d.lec, b).ids }));
    const piezas = b.catalogo.map(c => {
      const vieron = avances.filter(a => a.ids.has(c.id)).map(a => a.nombre);
      const faltan = avances.filter(a => !a.ids.has(c.id)).map(a => a.nombre);
      return { ...c, vieron, faltan, pct: total ? Math.round((vieron.length / total) * 100) : 0 };
    }).sort((a, b2) => a.pct - b2.pct);

    const cats = [];
    piezas.forEach(p => {
      const g = cats.find(x => x.cat === p.cat);
      if (g) g.items.push(p); else cats.push({ cat: p.cat, items: [p] });
    });

    return `
      <div class="card mb-3">
        <h3 class="ca-t">${escapeHtml(b.label)}</h3>
        <div class="text-xs text-slate-500 mb-3 mt-0.5">
          ${b.catalogo.length} piezas publicadas · sobre ${total} ${total === 1 ? 'cliente' : 'clientes'} del filtro. Lo menos visto va primero.
        </div>
        ${cats.map(g => `
          ${cats.length > 1 ? `<div class="text-[10px] text-slate-400 uppercase tracking-wide mt-2 mb-1">${escapeHtml(g.cat)}</div>` : ''}
          ${g.items.map(p => `
            <div class="py-1.5" style="border-bottom:1px solid #f1f5f9">
              <div class="flex items-baseline justify-between gap-2">
                <span class="text-sm text-slate-800 truncate" title="${escapeHtml(p.title)}">${escapeHtml(p.title)}</span>
                <span class="text-sm font-bold whitespace-nowrap ${p.pct >= 70 ? 'text-emerald-600' : p.pct >= 30 ? 'text-amber-600' : 'text-slate-400'}">${p.vieron.length}/${total}</span>
              </div>
              <div class="h-1.5 rounded-full mt-1 overflow-hidden bg-slate-100">
                <div style="width:${p.pct}%;height:100%;background:${p.pct >= 70 ? '#0E8060' : p.pct >= 30 ? '#d97706' : '#94a3b8'};border-radius:999px"></div>
              </div>
              ${p.faltan.length ? `
                <div class="text-[11px] text-slate-400 mt-0.5">
                  No la ${p.faltan.length === 1 ? 'ha visto' : 'han visto'}: <span class="text-slate-500">${escapeHtml(p.faltan.slice(0, 8).join(', '))}${p.faltan.length > 8 ? ` y ${p.faltan.length - 8} más` : ''}</span>
                </div>`
              : `<div class="text-[11px] text-emerald-700 mt-0.5">La vieron todos</div>`}
            </div>`).join('')}
        `).join('')}
      </div>`;
  }).join('');

  return bloques;
}

// ── Pestaña: MATRIZ ────────────────────────────────────────────────────
// Todo de un golpe. Con muchos clientes y 60 piezas no cabe en pantalla,
// así que va con scroll horizontal y la primera columna fija.
function apVistaMatriz() {
  const lista = apFiltrados();
  if (!lista.length) return `<div class="card text-sm text-slate-500">Ningún cliente coincide con el filtro.</div>`;
  const bs = apBloques().filter(b => _ap.bloque === 'todo' || _ap.bloque === b.k);
  const piezas = bs.flatMap(b => b.catalogo.map(c => ({ ...c, bloque: b })));

  return `
    <div class="card">
      <div class="overflow-x-auto">
        <table class="text-xs" style="border-collapse:separate;border-spacing:0">
          <thead>
            <tr>
              <th class="text-left font-semibold text-slate-500 py-1 pr-3 sticky left-0 bg-white" style="z-index:2">Cliente</th>
              ${piezas.map(p => `
                <th class="font-normal text-slate-400 px-0.5" style="height:130px;white-space:nowrap">
                  <div style="transform:rotate(-60deg);transform-origin:left bottom;width:18px">
                    <span title="${escapeHtml(p.bloque.label + ' · ' + p.title)}">${escapeHtml(p.title.length > 26 ? p.title.slice(0, 26) + '…' : p.title)}</span>
                  </div>
                </th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${lista.map(({ cliente, lec }) => {
              const ids = new Set();
              bs.forEach(b => apAvanceBloque(lec, b).ids.forEach(i => ids.add(i)));
              return `
              <tr>
                <td class="py-1 pr-3 sticky left-0 bg-white whitespace-nowrap font-medium text-slate-700" style="z-index:1">${escapeHtml(cliente.nombre)}</td>
                ${piezas.map(p => `<td class="text-center px-0.5">${apPunto(ids.has(p.id))}</td>`).join('')}
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      <div class="flex items-center justify-between gap-2 mt-2">
        <div class="text-[11px] text-slate-400">${piezas.length} piezas × ${lista.length} clientes. Se desliza a los lados.</div>
        <button class="btn btn-secondary btn-sm" onclick="apExportarCSV()">Exportar CSV</button>
      </div>
    </div>`;
}

// ── La vista ───────────────────────────────────────────────────────────
routes.aprendizaje = async () => {
  if (!_ap.datos && !_ap.cargando) {
    view.innerHTML = `<div class="card">Consultando el Centro de Recursos…</div>`;
    await apCargar();
  }

  const tabs = `<div class="tb-per">${[['clientes', 'Por cliente'], ['contenido', 'Por contenido'], ['matriz', 'Matriz']].map(([k, l]) => `<button type="button" class="${_ap.tab === k ? 'on' : ''}" data-ap-tab="${k}" onclick="apTab('${k}')">${l}</button>`).join('')}</div>`;
  const cabecera = `<div class="tb-h"><h2>Aprendizaje</h2>
      <div class="tb-hr">
        ${_ap.datos === null ? '' : tabs}
        <input type="search" class="ap-busca" placeholder="Buscar cliente" aria-label="Buscar cliente" value="${escapeHtml(_ap.q)}" oninput="apBuscar(this.value)">
        <button class="btn btn-secondary btn-sm" onclick="apRefrescar()" title="Volver a consultar el centro">Actualizar</button>
      </div>
    </div>`;

  if (_ap.datos === null) {
    view.innerHTML = `${cabecera}
      <div class="card border-l-4 border-amber-400">
        <div class="font-bold text-slate-800 mb-1">No pude consultar el Centro de Recursos</div>
        <p class="text-sm text-slate-600">Puede ser algo temporal de la conexión. Vuelve a intentarlo en un momento.</p>
        <button class="btn btn-primary btn-sm mt-2" onclick="apRefrescar()">Reintentar</button>
      </div>`;
    return;
  }

  const lista = apFiltrados();
  const conAlgo = lista.filter(d => apAvanceTotal(d.lec).vistas > 0).length;
  const promedio = lista.length
    ? Math.round(lista.reduce((s, d) => s + apAvanceTotal(d.lec).pct, 0) / lista.length) : 0;
  const totalPiezas = lista.length ? apAvanceTotal(lista[0].lec).total : 0;

  const hace7 = evtSumarDias(fmt.hoy(), -6), semana = lista.filter(d => d.lec.ultimaLectura && d.lec.ultimaLectura >= hace7).length;
  const pie = tbPieHTML(`Leyeron en los últimos 7 días: <b>${semana} de ${lista.length}</b>. Han abierto algo alguna vez: <b>${conAlgo} de ${lista.length}</b>. En promedio han visto el <b>${promedio} %</b> de ${totalPiezas} contenidos.`,
    `${_ap.tab === 'clientes' ? 'Párate sobre un número para ver qué leyó y cuándo. Toca la fila para ver pieza por pieza y copiar lo que le falta. ' : ''}Se registra solo, con el día y la hora de la primera vez que lo leyó. «O antes»: su celular subió varias lecturas juntas ese día.`);

  // Aviso de nombres que no cuadran. Es la causa número uno de "aparece en
  // cero y yo sé que sí lo vio".
  const aviso = _ap.huerfanos.length ? `
    <details class="card cmz-mas-info" style="margin:0 0 14px">
      <summary class="ca-t">${_ap.huerfanos.length === 1 ? 'Hay 1 nombre' : `Hay ${_ap.huerfanos.length} nombres`} sin cliente en el CRM</summary>
      <div class="font-bold text-slate-800 text-sm mb-1">Hay lecturas a nombre de alguien que no está en el CRM</div>
      <p class="text-xs text-slate-600">
        El centro guarda la lectura con el nombre que la persona escribió al entrar. Estos no cuadran con ningún cliente,
        así que su avance no se le está sumando a nadie:
        <strong>${escapeHtml(_ap.huerfanos.slice(0, 8).map(h => `${h.nombre} (${h.piezas})`).join(' · '))}</strong>${_ap.huerfanos.length > 8 ? ` y ${_ap.huerfanos.length - 8} más` : ''}.
      </p>
      <p class="text-[11px] text-slate-400 mt-1">Se arregla pidiéndole que entre al centro escribiendo su nombre igual que como está en el CRM.</p>
    </details>` : '';


  // Una sola línea: en «Por cliente» se filtran personas; en las otras dos, contenidos.
  const soloActivos = `<span class="tb-raya" aria-hidden="true"></span><button type="button" class="chip ${_ap.soloActivos ? 'active' : ''}" aria-pressed="${_ap.soloActivos}" data-ap-activos onclick="apSoloActivos(${!_ap.soloActivos})">Solo activos</button>`;
  const filtroBloque = _ap.tab === 'clientes' ? '' : `<div class="tb-filtros">${[['todo', 'Todo'], ...apBloques().map(b => [b.k, b.label])].map(([k, l]) => `<button type="button" class="chip ${_ap.bloque === k ? 'active' : ''}" onclick="apBloque('${k}')">${escapeHtml(l)}</button>`).join('')}${soloActivos}</div>`;

  view.innerHTML = `${cabecera}${filtroBloque}
    ${_ap.tab === 'clientes' ? apVistaClientes(soloActivos)
      : _ap.tab === 'contenido' ? apVistaContenido()
      : apVistaMatriz()}${pie}${aviso}`;
};

// ── Acciones ───────────────────────────────────────────────────────────
window.apTab = (t) => { _ap.tab = t; routes.aprendizaje(); };
window.apBloque = (b) => { _ap.bloque = b; routes.aprendizaje(); };
window.apAbrir = async (id) => { _ap.abierto = _ap.abierto === id ? null : id; viCerrar(); await routes.aprendizaje(); const d = document.querySelector('[data-ap-detalle]'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
window.apSoloActivos = (v) => { _ap.soloActivos = v; routes.aprendizaje(); };

// La búsqueda no repinta en cada tecla (perdería el foco del input): repinta
// con un respiro y devuelve el cursor a su sitio.
let _apTimer = null;
window.apBuscar = (v) => {
  _ap.q = v;
  clearTimeout(_apTimer);
  _apTimer = setTimeout(async () => {
    await routes.aprendizaje();
    const inp = $('#view input[type="search"]');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }, 250);
};

window.apRefrescar = async () => {
  _centroLecturas = null;   // vacía la cache de app.js
  _ap.datos = null;
  await routes.aprendizaje();
};

// Lo que le falta, en texto plano y listo para pegar por WhatsApp.
window.apCopiarPendientes = async (clienteId, bloqueK) => {
  const d = (_ap.datos || []).find(x => x.cliente.id === clienteId);
  if (!d) return;
  const bs = apBloques().filter(b => bloqueK === 'todo' || b.k === bloqueK);
  const partes = [];
  for (const b of bs) {
    const a = apAvanceBloque(d.lec, b);
    const pend = b.catalogo.filter(c => !a.ids.has(c.id));
    if (pend.length) partes.push(`${b.icono} ${b.label}:\n` + pend.map(c => `• ${c.title}`).join('\n'));
  }
  const texto = partes.length
    ? `Te falta por ver en el Centro de Recursos:\n\n${partes.join('\n\n')}`
    : 'Ya vio todo el material publicado 🎉';
  try {
    await navigator.clipboard.writeText(texto);
    toast('📋 Copiado');
  } catch (e) {
    // Sin permiso de portapapeles (Safari en http, por ejemplo): se muestra
    // para copiar a mano en vez de dejar al coach sin nada.
    openModal(`<div class="p-5">
      <h3 class="font-bold text-slate-900 mb-2">Lo que le falta a ${escapeHtml(d.cliente.nombre)}</h3>
      <textarea class="w-full text-sm" rows="12" readonly>${escapeHtml(texto)}</textarea>
    </div>`);
  }
};

// Exporta la matriz tal cual se ve: una fila por cliente, una columna por
// pieza. Se abre en Excel o en Sheets sin tocar nada.
window.apExportarCSV = () => {
  const lista = apFiltrados();
  const bs = apBloques().filter(b => _ap.bloque === 'todo' || _ap.bloque === b.k);
  const piezas = bs.flatMap(b => b.catalogo.map(c => ({ ...c, bloque: b.label })));
  const esc = (s) => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
  const filas = [
    ['Cliente', 'Estado', 'Avance %', ...piezas.map(p => `${p.bloque} · ${p.title}`)].map(esc).join(','),
    ...lista.map(({ cliente, lec }) => {
      const ids = new Set();
      bs.forEach(b => apAvanceBloque(lec, b).ids.forEach(i => ids.add(i)));
      return [cliente.nombre, cliente.estado, apAvanceTotal(lec).pct,
        ...piezas.map(p => (ids.has(p.id) ? 'visto' : ''))].map(esc).join(',');
    }),
  ].join('\n');
  // BOM para que Excel no se coma las tildes.
  const blob = new Blob(['﻿' + filas], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `centro-aprendizaje-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('⬇ CSV descargado');
};

// Atajo desde la ficha del cliente: abre el módulo con esa persona ya
// desplegada.
window.verAprendizajeCliente = async (clienteId) => {
  _ap.abierto = clienteId;
  _ap.tab = 'clientes';
  _ap.soloActivos = false;   // que no desaparezca si está en pausa
  closeModal();
  navigate('aprendizaje');
};

// =====================================================
// REGISTRO EN EL CRM
// =====================================================
(function addAprendizajeNav() {
  try {
    const anchor = document.querySelector('.nav-item');
    if (!anchor || document.querySelector('.nav-item[data-view="aprendizaje"]')) return;
    const btn = anchor.cloneNode(true);
    btn.dataset.view = 'aprendizaje';
    btn.classList.remove('active');
    btn.textContent = '📚 Aprendizaje';
    // Después de Nutrición y Composición: las tres son "cómo va el cliente".
    const composicion = document.querySelector('.nav-item[data-view="composicion"]');
    const nutricion = document.querySelector('.nav-item[data-view="nutricion"]');
    const negocio = document.querySelector('.nav-item[data-view="negocio"]');
    const ref = (composicion && composicion.nextSibling)
      || (nutricion && nutricion.nextSibling) || negocio || null;
    anchor.parentNode.insertBefore(btn, ref);
    btn.addEventListener('click', () => navigate('aprendizaje'));
  } catch (e) { /* si el shell cambia, no rompe nada */ }
})();
