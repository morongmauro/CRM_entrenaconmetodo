// LA MATRIZ DE CLIENTES (dic 2026) ─ Clientes
// Una fila por persona: su app, su celular con el navegador que usa, su reloj, cuánto lleva
// en el programa, su salud y su meta nutricional. Al pararse sobre una celda
// sale el detalle (ventana-info.js). Lo de las tarjetas sigue: está en la
// ventana del nombre y en la vista «Tarjetas».
(() => {
  const M = { lista: [], segs: [], mapa: null, leyo: false, meds: null, metas: null, filtro: 'activo', todos: [], tabla: true };
  const esc = (s) => escapeHtml(String(s == null ? '' : s));
  const corta = (s, n = 34) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
  const dia = (f) => (f ? fmt.fecha(String(f).slice(0, 10)) : '');
  const mes = (f) => { const [y, m, d] = String(f).slice(0, 10).split('-').map(Number); return `${d} ${CM_MES[m - 1]} ${y}`; };
  const cap = (s) => String(s || '').replace(/^./, x => x.toUpperCase());
  const deApp = (c) => (M.mapa && M.mapa.get(normalizeName(c.nombre || ''))) || {};
  const uno = (id) => M.lista.find(c => String(c.id) === String(id));
  const leyendo = () => tbCelda('…', 'leyendo');

  // Cuánto lleva: «3 semanas», «8 meses», «1 año y 2 meses».
  const lleva = (f) => {
    if (!f) return null;
    const a = new Date(`${String(f).slice(0, 10)}T12:00:00Z`), h = new Date(`${fmt.hoy()}T12:00:00Z`), d = Math.round((h - a) / 864e5);
    if (isNaN(d)) return null;
    if (d < 0) return { d, t: `Empieza en ${-d} día${d === -1 ? '' : 's'}` };
    if (d < 14) return { d, t: d === 0 ? 'Empieza hoy' : `${d} día${d === 1 ? '' : 's'}` };
    let m = (h.getUTCFullYear() - a.getUTCFullYear()) * 12 + h.getUTCMonth() - a.getUTCMonth(); if (h.getUTCDate() < a.getUTCDate()) m--;
    if (m < 2) return { d, t: `${Math.floor(d / 7)} semanas` };
    const y = Math.floor(m / 12), r = m % 12;
    return { d, t: y ? `${y} año${y === 1 ? '' : 's'}${r ? ` y ${r} mes${r === 1 ? '' : 'es'}` : ''}` : `${m} meses` };
  };

  // ── Su app ──
  const app = (c) => {
    const d = deApp(c);
    if (d.pwaNueva) return d.abreEn === 'navegador' ? { n: 2, tono: 'amarillo', v: 'En el navegador', s: 'la tiene, pero no abre el ícono' } : { n: 4, tono: 'verde', v: 'Instalada', s: d.push ? 'con avisos' : 'sin avisos' };
    if (d.nueva) return { n: 1, tono: 'amarillo', v: 'Sin instalar', s: 'la usa en la web' };
    if (d.pwa) return { n: 1, tono: 'amarillo', v: 'App vieja', s: 'no ha abierto la nueva' };
    return { n: 0, tono: 'rojo', v: 'Sin la app', s: (c.email || '').trim() ? 'no la ha abierto' : 'le falta el correo' };
  };
  // ── Su celular y su navegador ── (telefonos.js sabe cuáles oscurecen)
  const equipo = (c) => { const e = deApp(c).equipo; return e && e.marca ? e : null; };
  const nav = (c) => {
    const e = equipo(c); if (!e) return { n: 3, tono: 'gris', v: '—', s: 'sale al abrir su app' };
    const r = telefonoRiesgo(e), en = `en ${esc(e.navegador || 'su navegador')}`;
    if (r.reinstalar) return { n: 0, tono: 'rojo', v: esc(e.marca), s: 'reinstalar en Chrome', pedir: true };
    if (r.riesgo) return { n: 1, tono: 'amarillo', v: esc(e.marca), s: 'revisa cómo la ve' };
    return { n: 2, tono: 'verde', v: esc(e.marca), s: en };
  };
  // ── Su salud ──
  const salud = (c) => {
    const viva = c.lesion_actual && c.lesion_estado !== 'resuelta', no = (s) => /^(no|ningun[ao]?|n\/?a|sin|-+)\b[\s.]*((patolog|condici|lesi|restric)\S*)?[\s.]*$/i.test(String(s || '').trim());
    const pat = no(c.patologias) ? '' : c.patologias, res = no(c.restricciones_lesiones) ? '' : c.restricciones_lesiones;
    if (viva && !no(c.lesion_actual)) return { n: 0, tono: 'rojo', v: esc(corta(c.lesion_actual, 26)), s: `lesión ${String(c.lesion_estado || 'activa').replace('_', ' ')}`, hay: true };
    if (pat) return { n: 1, tono: 'amarillo', v: esc(corta(pat, 26)), s: res ? 'y una restricción' : 'condición de salud', hay: true };
    if (res) return { n: 2, tono: 'amarillo', v: esc(corta(res, 26)), s: 'restricción', hay: true };
    return c.patologias || c.restricciones_lesiones ? { n: 3, tono: 'verde', v: 'Ninguna', s: 'nada que cuidar' } : { n: 4, tono: 'gris', v: '—', s: 'sin anotar' };
  };
  // ── Su meta ── la misma cuenta de Composición (tbMeta)
  const meta = (c) => {
    if (!M.meds) return null;
    const suyas = M.metas && M.metas.filter(x => String(x.cliente_id) === String(c.id)), m = tbMeta(c, M.meds.filter(x => String(x.cliente_id) === String(c.id) && x.fecha), suyas);
    // La de su ficha o, si no la tiene ahí, la última de su historial (la que usa la cuenta).
    const k = Number(c.meta_calorias) || Number(suyas && suyas[0] && suyas[0].kcal) || null;
    return m && { ...m, val: k ? `${tbNum(k)} kcal` : 'Sin meta', nota: !k ? m.sub.replace(' primero', '') : m.n === 6 ? 'al día' : m.v === `${tbNum(k)} kcal` ? 'cuadra con su peso' : m.v === 'No se sabe' ? 'falta medirse' : m.v.replace(/^./, x => x.toLowerCase()), ajustar: m.n <= 2 };
  };
  const reloj = (c) => {
    if (!('relojes' in c) && !M.lista.some(x => 'relojes' in x)) return tbCelda('—', 'falta correr el SQL');
    const r = relojDe(c), n = r.map(k => relojNombre(k));
    const op = relojMarcas().filter(([k]) => !r.includes(k) && (k !== 'ninguno' || !r.length));
    return `<div class="cmz-reloj" onclick="event.stopPropagation()">${n.length ? `<b>${esc(n.join(', '))}</b>` : ''}${r.includes('ninguno') ? '' : `<select${n.length ? ' class="cmz-mas" title="Añadir otro"' : ''} aria-label="${n.length ? 'Añadir otro reloj a' : 'Reloj de'} ${esc(c.nombre)}" onchange="relojPoner('${c.id}',this.value)"><option value="">${n.length ? '+' : 'Elegir'}</option>${op.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>`}</div>`;
  };

  // ── Las ventanas ──
  const cab = (c, t) => `<div class="vi-h"><b>${t}</b><span>${esc(c.nombre)}</span></div>`;
  const pie = (...b) => `<div class="vi-pie">${b.filter(Boolean).join('')}</div>`;
  const bt = (t, f, p) => `<button type="button" class="btn ${p ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="${f}">${t}</button>`;
  const V = (tipo, f) => viRegistrar(tipo, (id) => { const c = uno(id); return c ? f(c) : ''; });
  V('cli', (c) => {
    const xs = M.segs.filter(s => s.cliente_id === c.id).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 4).map(helpers.promedioAdh).filter(v => v !== null), adh = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    const edad = helpers.edadDe(c.fecha_nacimiento), v = deApp(c).vista;
    return `${cab(c, 'Su perfil')}${viDatos([
      ['Edad', edad ? `${edad} años` : ''], ['Ciudad', esc(c.ciudad)], ['Correo', esc(c.email) || '<i>falta</i>'], ['Teléfono', esc(c.telefono)],
      ['Objetivo', esc(c.objetivo)], ['Journey', typeof jnEtapaNombre === 'function' ? esc(jnEtapaNombre(c)) : ''],
      ['Mensualidad', c.sin_cobro ? 'Sin cobro' : c.monto ? fmt.money(c.monto, c.moneda) : ''], ['Día de pago', c.dia_pago], ['Adherencia', adh === null ? '' : `${adh.toFixed(1)} de 10`],
      ['Llegó por', cap(esc(c.canal_adquisicion))], ['Vista de la app', v ? (v.modo === 'compacta' ? 'Compacta' : 'Completa') : ''], ['Etiquetas', (c.tags || []).map(esc).join(', ')],
    ])}${pie(bt('Abrir ficha', `verCliente('${c.id}')`, 1), bt('Editar datos', `editarCliente('${c.id}')`))}`;
  });
  V('app', (c) => {
    const d = deApp(c), a = app(c);
    const que = { 0: (c.email || '').trim() ? 'Mándale el link de la app.' : 'Pon su correo en la ficha: sin él no puede activar su cuenta.', 1: 'Pídele instalarla: abre el link y toca «Instala la app».', 2: 'Pídele abrirla desde el ícono de su pantalla de inicio.' }[a.n];
    return `${cab(c, a.v)}${que ? `<p class="vi-que">${que}</p>` : ''}${viDatos([
      ['Instaló la app nueva', dia(d.pwaNueva) || 'no'], ['Abrió la app nueva', dia(d.nueva) || 'no'], ['Última vez que la abrió', d.abreEnAt ? `${dia(d.abreEnAt)}, ${d.abreEn === 'navegador' ? 'en el navegador' : 'desde su ícono'}` : ''],
      ['Avisos', d.push ? `activos desde el ${dia(d.push)}` : 'sin activar'], ['Contraseña', c.app_clave_hash ? 'creada' : 'sin crear'], ['Recorrido guiado', d.recorrido ? 'visto' : 'sin ver'],
    ])}${pie(!(c.email || '').trim() && bt('Poner su correo', `editarCliente('${c.id}')`, 1), bt('Abrir ficha', `verCliente('${c.id}')`))}`;
  });
  V('cel', (c) => {
    const e = equipo(c), x = nav(c);
    if (!e) return `${cab(c, 'Celular y navegador')}<p class="vi-que">Todavía no se sabe. Se llena solo la próxima vez que abra su app.</p>`;
    const r = telefonoRiesgo(e);
    return `${cab(c, r.reinstalar ? `${esc(e.marca)}, con el navegador de ${esc(e.navegador)}` : `${esc(e.marca)}, en ${esc(e.navegador || 'su navegador')}`)}<p class="vi-que">${x.pedir ? 'Este navegador puede oscurecer la app. Pídele borrar el ícono, abrir el link en Chrome e instalarla desde ahí. No pierde nada de lo registrado.' : r.riesgo ? 'Su celular está en modo oscuro y puede cambiar los colores. Pídele una captura para confirmar cómo la ve.' : 'La ve clara, como debe ser. No hay que pedirle nada.'}</p>${viDatos([['Modo oscuro del celular', e.oscuro ? 'encendido' : 'apagado'], ['Versión', r.version]])}`;
  });
  V('reloj', (c) => {
    const r = relojDe(c); if (!r.length) return '';
    return `${cab(c, 'Su reloj')}${viDatos(r.map(k => [relojNombre(k), esc(relojNota(k)) || 'anotado']))}${pie(...r.map(k => bt(`Quitar ${relojNombre(k)}`, `relojQuitar('${c.id}','${k}')`)))}`;
  });
  V('prog', (c) => { const l = lleva(c.fecha_inicio); return `${cab(c, l ? l.t : 'En el programa')}${viDatos([['Empezó el', dia(c.fecha_inicio) || '<i>falta</i>'], ['Van', l && l.d >= 0 ? `${tbNum(Math.floor(l.d / 7) + 1)} semanas` : ''], ['Journey', typeof jnEtapaNombre === 'function' ? esc(jnEtapaNombre(c)) : ''], ['Estado', cap(esc(c.estado))]])}${pie(typeof jnElegir === 'function' && bt('Ver su camino', `jnElegir('${c.id}')`), !c.fecha_inicio && bt('Poner la fecha', `editarCliente('${c.id}')`, 1))}`; });
  V('salud', (c) => `${cab(c, 'Su salud')}${viDatos([['Condiciones', esc(c.patologias) || 'sin anotar'], ['Lesión actual', c.lesion_actual ? `${esc(c.lesion_actual)}${c.lesion_estado ? ` (${esc(c.lesion_estado.replace('_', ' '))})` : ''}` : ''], ['Restricciones', esc(c.restricciones_lesiones) || 'sin anotar'], ['Suplementos', esc(c.suplementos)]])}${pie(bt('Editar', `editarCliente('${c.id}')`))}`);
  V('meta', (c) => {
    const m = meta(c); if (!m) return '';
    const g = (x) => (x ? `${tbNum(x)} g` : ''), e = c.meta_enviada_mt;
    return `${cab(c, m.val)}<p class="vi-que">${esc(m.v === m.val ? cap(m.sub) : `${m.v}: ${m.sub}`)}</p>${viDatos([['Proteína', g(c.meta_proteina_g)], ['Carbohidratos', g(c.meta_carbos_g)], ['Grasas', g(c.meta_grasas_g)], ['Calculada el', c.meta_calculada_en ? dia(c.meta_calculada_en) : ''], ['Enviada a su app', e && e.kcal ? `${tbNum(e.kcal)} kcal${e.at ? `, ${dia(e.at)}` : ''}` : 'no consta']])}${pie(typeof mtRevisar === 'function' && bt(m.boton || 'Revisar meta', `mtRevisar('${c.id}')`, m.ajustar))}`;
  });

  // ── La tabla ──
  const fila = (c) => ({ c, app: app(c), nav: nav(c), salud: salud(c), meta: meta(c), lleva: lleva(c.fecha_inicio) });
  // Una sola línea: los activos y lo que les falta; al final, los que no están activos.
  const FILTROS = [['activo', 'Activos', () => true],
    ['reinstalar', 'Reinstalar', f => f.nav.pedir, '#B2402B', 'Pedirles que reinstalen desde Chrome: su navegador puede oscurecer la app', 'app'],
    ['sinapp', 'Sin la app', f => f.app.n < 4, '#9A5B12', 'Todavía no la tienen instalada en su inicio', 'app'],
    ['salud', 'Condición de salud', f => f.salud.hay, '#9A5B12', 'Con algo que cuidar'],
    ['meta', 'Meta por ajustar', f => f.meta && f.meta.ajustar, '#9A5B12', 'Sus calorías no cuadran con su peso u objetivo', 'meds'],
    ['reloj', 'Sin reloj', f => !relojDe(f.c).length, '', 'No has anotado qué reloj usa'],
    ['compacta', 'Vista compacta', f => (vistaDe(f.c) || {}).modo === 'compacta', '', 'Los que usan la app en la vista compacta (solo Entrenamiento, Alimentación y Más)', 'app']];
  const FUERA = [['pausa', 'En pausa'], ['finalizado', 'Finalizados']];
  const ambito = (k) => (FUERA.some(x => x[0] === k) ? k : 'activo');
  const pinta = () => {
    const barra = document.querySelector('#cli-filtros'), caja = document.querySelector('#cli-matriz'), pie = document.querySelector('#cli-pie'); if (!barra) return;
    const c2 = (x) => tbCelda(x.v, x.s, x.tono), listo = M.leyo && M.mapa;
    const todas = M.lista.map(fila), f0 = FILTROS.find(x => x[0] === M.filtro) || FILTROS[0], act = M.filtro === ambito(M.filtro) && M.filtro !== 'activo' ? M.todos.filter(c => c.estado === 'activo').map(fila) : todas;
    _tb.cols.cli = [
      { k: 'cli', t: 'Cliente', orden: f => f.c.nombre, html: f => viCelda('cli', f.c.id, tbClienteHTML(f.c, esc(String(f.c.objetivo || f.c.ciudad || '').split(',')[0]))) },
      { k: 'com', t: 'Comentario', ayuda: 'Lo que quieres recordar. Solo lo ves tú.', html: f => cmCelda(f.c.id, 'clientes') },
      { k: 'app', t: 'Su app', orden: f => f.app.n, html: f => (listo ? viCelda('app', f.c.id, c2(f.app)) : M.leyo ? tbCelda('—', 'no se pudo leer') : leyendo()) },
      { k: 'cel', t: 'Celular y navegador', ayuda: 'Los navegadores de Samsung, Xiaomi y Huawei pueden oscurecer la app: a ellos pídeles reinstalarla desde Chrome', orden: f => f.nav.n, html: f => (listo ? viCelda('cel', f.c.id, tbCelda(f.nav.v, f.nav.s, f.nav.tono)) : leyendo()) },
      { k: 'rel', t: 'Reloj', ayuda: 'Lo marcas tú', orden: f => relojDe(f.c).map(relojNombre).join() || null, html: f => viCelda('reloj', f.c.id, reloj(f.c)) },
      { k: 'pro', t: 'En el programa', orden: f => f.lleva && f.lleva.d, html: f => viCelda('prog', f.c.id, tbCelda(f.lleva ? f.lleva.t : '—', f.c.fecha_inicio ? mes(f.c.fecha_inicio) : 'falta la fecha', f.lleva ? 'blanco' : 'gris')) },
      { k: 'sal', t: 'Salud', orden: f => f.salud.n, html: f => viCelda('salud', f.c.id, c2(f.salud)) },
      { k: 'met', t: 'Meta nutricional', orden: f => f.meta && f.meta.n, html: f => (f.meta ? viCelda('meta', f.c.id, tbCelda(f.meta.val, esc(f.meta.nota), f.meta.tono)) : leyendo()) },
    ];
    _tb.filas.cli = todas.filter(f0[2]);
    if (!_tb.orden.cli) _tb.orden.cli = { k: 'cli', asc: true };
    const n = (f) => todas.filter(f).length, T = todas.length, sinDato = listo ? n(f => !equipo(f.c)) : 0;
    const sabe = { app: listo, meds: !!M.meds };
    barra.innerHTML = FILTROS.map(d => tbChip(d, d[5] && !sabe[d[5]] ? '…' : act.filter(d[2]).length, M.filtro === d[0], `cmzFiltro('${d[0]}')`, 'data-cmz-filtro')).join('')
      + '<span class="tb-raya" aria-hidden="true"></span>' + FUERA.map(d => tbChip(d, M.todos.filter(c => c.estado === d[0]).length, M.filtro === d[0], `cmzFiltro('${d[0]}')`, 'data-cmz-filtro')).join('');
    const nadie = { activo: 'No tienes clientes activos ahora mismo.', pausa: 'Nadie en pausa.', finalizado: 'Todavía no has finalizado con nadie.' }[M.filtro] || 'Nadie en este filtro.';
    if (M.tabla && caja) caja.innerHTML = `<div data-tb-cuerpo="cli">${tbTablaHTML('cli', nadie)}</div>`;
    // En «Tarjetas», el mismo filtro: se quedan las de ese grupo.
    if (!M.tabla) {
      const van = new Set(_tb.filas.cli.map(f => String(f.c.id)));
      document.querySelectorAll('[data-cli-card]').forEach(e => { e.style.display = van.has(e.dataset.cliCard) ? '' : 'none'; });
      const v = document.querySelector('[data-cli-vacio]'); if (v) { v.style.display = van.size ? 'none' : ''; if (M.todos.length) v.textContent = nadie; }
    }
    if (pie) pie.innerHTML = tbPieHTML(T ? `${listo ? `App instalada en su inicio: <b>${n(f => f.app.n === 4 || f.app.n === 2)} de ${T}</b>. ${sinDato ? `Falta saber qué celular ${sinDato === 1 ? 'usa' : 'usan'} <b>${sinDato}</b>. ` : ''}` : ''}Reloj anotado: <b>${n(f => relojDe(f.c).length)} de ${T}</b>.` : '', M.tabla ? 'Párate sobre una celda para ver el detalle; toca una fila para abrir su ficha. El reloj lo marcas tú; el celular sale solo cuando el cliente abre su app.' : 'Toca una tarjeta para abrir su ficha.');
  };
  window.cmzFiltro = (k) => {
    const antes = ambito(M.filtro); M.filtro = M.filtro === k ? 'activo' : k; viCerrar();
    if (ambito(M.filtro) !== antes) rerenderView(); else pinta();
  };
  window.cmzAmbito = () => ambito(M.filtro);
  window.cmzRepintar = pinta;
  _tb.tab.cli = 'ficha';

  window.cmzMontar = async (lista, segs, todos, tabla) => {
    M.lista = lista; M.todos = todos || lista; M.tabla = tabla !== false; M.segs = segs || []; M.leyo = false;
    if (typeof _pwaInstallCache !== 'undefined' && _pwaInstallCache) { M.mapa = _pwaInstallCache.rows; M.leyo = true; }
    pinta();
    const una = async (f, q) => { try { q(await f()); } catch (e) { q(null); } if (M.lista === lista) pinta(); };
    await Promise.all([
      una(() => fetchInstalacionesMT(), (m) => { if (m) M.mapa = m; M.leyo = true; }),
      una(async () => { const [a, b] = await Promise.all([sb.from('mediciones_corporales').select('*').order('fecha', { ascending: true }), sb.from('metas_historial').select('*').order('fecha', { ascending: false }).order('created_at', { ascending: false })]); return { a: a.data || [], b: b.error ? null : b.data || [] }; }, (r) => { M.meds = r ? r.a : []; M.metas = r ? r.b : null; }),
    ]);
  };
})();
