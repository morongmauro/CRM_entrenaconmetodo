// =====================================================
// CRM EntrenaConMétodo · COMUNIDAD
// =====================================================
// Lo que publicas para TODO el equipo y les sale en «Comunidad» de su app
// (visual nueva). Solo tú publicas; ellos reaccionan con un toque (fuego,
// fuerza, aplauso, corazón) y comentan. Sus comentarios los lee todo el
// equipo, pero el aviso solo te llega a ti: aquí, en «Lo nuevo», y con el
// numerito rojo en el menú. Aquí publicas, editas, fijas arriba lo
// importante, respondes, borras el comentario que no te guste y ves el
// alcance: a cuántos les llegó y cómo reaccionaron.
//
// Necesita carga/migracion-comunidad.sql (repo entrenamientoecm). Sin ella
// la sección lo dice y no se rompe nada.
//
// Se auto-registra como bandeja.js. En index.html, después de bandeja.js:
//     <script src="/comunidad.js"></script>
// =====================================================

const COM_REACCIONES = [['fuego', '🔥', 'Fuego'], ['fuerza', '💪', 'Fuerza'], ['aplauso', '👏', 'Aplauso'], ['corazon', '❤️', 'Corazón']];
const COM_CLAVE_VISTO = 'com:vistoEn:v1';
const _com = { publicando: false, editando: null };

// Desde cuándo es «nuevo»: la última vez que abriste Comunidad (la primera
// vez, la última semana).
function comVistoEn() {
  try { const v = localStorage.getItem(COM_CLAVE_VISTO); if (v) return v; } catch (e) {}
  return new Date(Date.now() - 7 * 86400000).toISOString();
}
function comMarcarVisto() {
  try { localStorage.setItem(COM_CLAVE_VISTO, new Date().toISOString()); } catch (e) {}
  comPintarAviso(0);
}

async function comCargar() {
  let { data: posts, error } = await sb.from('comunidad_posts')
    .select('id,texto,imagen_url,enlace_url,fijado,publicado_en,editado_en')
    .is('borrado_en', null).order('fijado', { ascending: false }).order('publicado_en', { ascending: false }).limit(60);
  if (error && /editado_en/.test(error.message || '')) {
    ({ data: posts, error } = await sb.from('comunidad_posts').select('id,texto,imagen_url,enlace_url,fijado,publicado_en')
      .is('borrado_en', null).order('fijado', { ascending: false }).order('publicado_en', { ascending: false }).limit(60));
  }
  if (error) return { error };
  const ids = (posts || []).map(p => p.id);
  let reacciones = [], vistas = [], comentarios = [];
  if (ids.length) {
    reacciones = (await sb.from('comunidad_reacciones').select('post_id,cliente_id,tipo,creado_en').in('post_id', ids)).data || [];
    vistas = (await sb.from('comunidad_vistas').select('post_id,cliente_id').in('post_id', ids)).data || [];
    comentarios = (await sb.from('comunidad_comentarios').select('id,post_id,cliente_id,texto,creado_en,borrado_en').in('post_id', ids).order('creado_en', { ascending: true })).data || [];
    comentarios = comentarios.filter(c => !c.borrado_en);
  }
  const { data: clientes } = await sb.from('clientes').select('id,nombre,estado');
  // La bienvenida (comunidad_bienvenida): sin la tabla, la tarjeta lo dice.
  const bv = await sb.from('comunidad_bienvenida').select('titulo,texto,activa,editado_en').limit(1);
  return { posts: posts || [], reacciones, vistas, comentarios, clientes: clientes || [],
    bienvenida: bv.error ? { sinTabla: true } : ((bv.data || [])[0] || null) };
}

const comFecha = (iso) => {
  const f = iso ? new Date(iso) : null;
  if (!f || isNaN(f)) return 'recién';
  return f.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
};
const comCorto = (txt, n = 60) => { const t = String(txt || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

// ¿La leen? Lo que dicen las últimas cinco publicaciones, en una frase. Solo
// tus clientes activos, y solo las que ya llevan dos días afuera.
function comAlcanceHTML(d, activos) {
  const ids = new Set(activos.map(c => c.id)), dos = new Date(Date.now() - 2 * 864e5).toISOString();
  const ps = d.posts.filter(p => p.publicado_en && p.publicado_en < dos).sort((a, b) => (a.publicado_en < b.publicado_en ? 1 : -1)).slice(0, 5);
  if (!ps.length || !ids.size) return '';
  const gente = (lista, p) => new Set(lista.filter(x => x.post_id === p.id && ids.has(x.cliente_id)).map(x => x.cliente_id)).size;
  const prom = (f) => Math.round(ps.reduce((a, p) => a + f(p), 0) / ps.length / ids.size * 100);
  const ven = prom(p => gente(d.vistas, p)), resp = prom(p => gente([...d.reacciones, ...d.comentarios], p));
  return `<p class="mc-frase" data-com-frase>${ps.length === 1 ? 'Tu última publicación la vio' : `Tus últimas ${ps.length} publicaciones las vio en promedio`} el <b>${ven}%</b> de tus clientes activos, y el <b>${resp}%</b> reaccionó o comentó.</p>`;
}

routes.comunidad = async () => {
  cargando('Leyendo tu comunidad…');
  const d = await comCargar();
  const activos = d.clientes ? d.clientes.filter(c => c.estado === 'activo') : [];
  _com.activos = activos.map(c => c.nombre).filter(Boolean);
  const avisoDias = comDiasDesdeAviso();
  const nombre = (id) => (d.clientes.find(c => c.id === id) || {}).nombre || 'Alguien';
  // Durante la misma visita (borrar, responder, editar), «lo nuevo» se
  // mantiene: se mide desde la entrada, no desde el último refresco.
  if (!_com.desde || Date.now() - _com.desdeEn > 10 * 60000) _com.desde = comVistoEn();
  _com.desdeEn = Date.now();
  const desde = _com.desde;
  const esNuevo = (iso) => !!iso && iso > desde;

  // Lo nuevo desde tu última visita: comentarios y reacciones, lo último primero.
  const tituloDe = (id) => comCorto((d.posts.find(p => p.id === id) || {}).texto, 48);
  const nuevos = d.error ? [] : [
    ...d.comentarios.filter(c => c.cliente_id && esNuevo(c.creado_en)).map(c => ({ cuando: c.creado_en, html:
      `<div class="flex items-start justify-between gap-3" data-com-nuevo="comentario">
        <div class="text-sm"><strong>${escapeHtml(nombre(c.cliente_id))}</strong> comentó en «${escapeHtml(tituloDe(c.post_id))}»:
          <div class="text-slate-700 mt-0.5" style="white-space:pre-wrap">${escapeHtml(c.texto)}</div></div>
        <button type="button" class="ca-l flex-shrink-0" onclick="comBorrarComentario('${c.id}')">Borrar</button>
      </div>` })),
    ...d.reacciones.filter(r => esNuevo(r.creado_en)).map(r => ({ cuando: r.creado_en, html:
      `<div class="text-sm" data-com-nuevo="reaccion"><strong>${escapeHtml(nombre(r.cliente_id))}</strong> reaccionó ${(COM_REACCIONES.find(x => x[0] === r.tipo) || ['', '·'])[1]} a «${escapeHtml(tituloDe(r.post_id))}»</div>` })),
  ].sort((a, b) => (a.cuando < b.cuando ? 1 : -1));

  view.innerHTML = `
    <div class="tb-h"><h2>Comunidad</h2></div>
    ${d.error ? '' : comAlcanceHTML(d, activos)}
    ${d.error ? `<div class="card text-sm text-slate-600">Falta preparar la base: corre <strong>carga/migracion-comunidad.sql</strong> en Supabase (SQL Editor) y vuelve a entrar.</div>` : `
    <div class="em-com-grid">
      <div class="space-y-3" id="com-izq">
        <div class="card" id="com-lo-nuevo">
          <div class="flex items-center justify-between mb-2">
            <h3 class="em-h3">Lo nuevo</h3>
            <span class="mn-g">desde tu última visita</span>
          </div>
          ${nuevos.length ? `<div>${nuevos.slice(0, 30).map(n => `<div class="mc-li">${n.html}</div>`).join('')}</div>`
            : '<div class="text-sm text-slate-500">Nada nuevo. Cuando alguien comente o reaccione, te aparece aquí.</div>'}
        </div>
        <div class="card" id="com-nuevo">
          <h3 class="em-h3 mb-3">Nueva publicación</h3>
          <textarea id="com-texto" rows="4" class="w-full border border-slate-200 rounded-xl p-3 text-sm" placeholder="Ej.: Esta semana el reto es dormir 7 horas. Lo demás se acomoda."></textarea>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
            <input id="com-imagen" class="border border-slate-200 rounded-xl px-3 py-2 text-sm" placeholder="Imagen (enlace, opcional)">
            <input id="com-enlace" class="border border-slate-200 rounded-xl px-3 py-2 text-sm" placeholder="Enlace para abrir (opcional)">
          </div>
          <label class="flex items-center gap-2 mt-3 text-sm"><input type="checkbox" id="com-fijar"> Fijar arriba</label>
          <label class="flex items-start gap-2 mt-2 text-sm" data-com-avisar-caja><input type="checkbox" id="com-avisar" class="mt-0.5" ${avisoDias != null && avisoDias < 7 ? 'disabled' : ''}>
            <span>Avisar por notificación<span class="block text-xs text-slate-500">${avisoDias != null && avisoDias < 7
              ? `Ya avisaste hace ${avisoDias === 0 ? 'menos de un día' : avisoDias === 1 ? '1 día' : `${avisoDias} días`}. Para que no se cansen, máximo una vez por semana: de nuevo en ${7 - avisoDias} ${7 - avisoDias === 1 ? 'día' : 'días'}.`
              : 'Solo para lo importante, máximo una vez por semana. Les llega «Nuevo en la comunidad» al teléfono a quien tenga los avisos activos.'}</span></span></label>
          ${typeof prCuandoHTML === 'function' ? prCuandoHTML('com') : ''}
          <div class="flex items-center gap-3 mt-4">
            <button class="btn btn-primary" id="com-publicar" onclick="comPublicar()">Publicar</button>
            <span class="text-xs text-slate-500">Le llega a tus ${activos.length} clientes activos.</span>
          </div>
        </div>
        ${typeof ccalCajaHTML === 'function' ? ccalCajaHTML() : ''}
        <details class="card cmz-mas-info mc-bv" id="com-bienvenida" ${d.bienvenida && !d.bienvenida.sinTabla ? '' : 'open'}>
          <summary><h3 class="em-h3">Mensaje de bienvenida</h3></summary>
          <p class="mn-g mt-1 mb-3">Le sale a cada persona la primera vez que entra a la app nueva (una sola vez), en una ventana con el fondo de la marca y el botón «Ver la comunidad».</p>
          ${d.bienvenida && d.bienvenida.sinTabla ? `<div class="text-sm text-slate-600">Falta preparar la base: corre <strong>carga/migracion-comunidad-bienvenida.sql</strong> en Supabase (SQL Editor) y vuelve a entrar.</div>` : `
          <input id="com-bv-titulo" maxlength="80" class="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-semibold" placeholder="Título (ej.: Bienvenido a la comunidad)" value="${escapeHtml((d.bienvenida && d.bienvenida.titulo) || '')}">
          <textarea id="com-bv-texto" rows="5" maxlength="1200" class="w-full border border-slate-200 rounded-xl p-3 text-sm mt-2" placeholder="Lo que quieres decirles al entrar por primera vez.">${escapeHtml((d.bienvenida && d.bienvenida.texto) || '')}</textarea>
          <label class="flex items-center gap-2 mt-2 text-sm"><input type="checkbox" id="com-bv-activa" ${!d.bienvenida || d.bienvenida.activa !== false ? 'checked' : ''}> Mostrarla a quien entre por primera vez</label>
          <div class="flex items-center gap-3 mt-3">
            <button class="btn btn-primary btn-sm" id="com-bv-guardar" onclick="comGuardarBienvenida()">${d.bienvenida ? 'Guardar cambios' : 'Guardar bienvenida'}</button>
            ${d.bienvenida ? `<span class="text-xs text-slate-500">Última edición: ${comFecha(d.bienvenida.editado_en)}</span>` : ''}
          </div>`}
        </details>
      </div>
      <div class="space-y-3" id="com-lista">
        ${d.posts.length ? d.posts.map(p => {
          const rx = d.reacciones.filter(r => r.post_id === p.id);
          const vistos = new Set(d.vistas.filter(v => v.post_id === p.id).map(v => v.cliente_id));
          const quienes = [...new Set(rx.map(r => r.cliente_id))].map(nombre);
          const coms = d.comentarios.filter(c => c.post_id === p.id);
          const pct = activos.length ? Math.round((vistos.size / activos.length) * 100) : 0;
          const editando = _com.editando === p.id;
          return `
          <div class="card" data-com-post="${p.id}">
            <div class="flex items-start justify-between gap-3">
              <div class="mn-g">${p.fijado ? '<b class="mc-fijado">Fijada</b>' : ''}${comFecha(p.publicado_en)}${p.editado_en ? ', editada' : ''}</div>
              <div class="flex gap-4 flex-shrink-0">
                ${editando ? '' : `<button type="button" class="ca-l" data-com-editar onclick="comEditar('${p.id}')">Editar</button>`}
                <button type="button" class="ca-l" onclick="comFijar('${p.id}', ${!p.fijado})">${p.fijado ? 'Desfijar' : 'Fijar'}</button>
                <button type="button" class="ca-l" onclick="comBorrar('${p.id}')">Borrar</button>
              </div>
            </div>
            ${editando ? `
              <textarea id="com-edit-${p.id}" rows="5" class="w-full border border-slate-200 rounded-xl p-3 text-sm mt-2">${escapeHtml(p.texto)}</textarea>
              <div class="flex gap-2 mt-2"><button class="btn btn-primary btn-sm" data-com-guardar onclick="comGuardarEdicion('${p.id}')">Guardar</button>
                <button class="btn btn-secondary btn-sm" onclick="comEditar(null)">Cancelar</button></div>`
              : `<div class="mc-texto" data-com-texto>${escapeHtml(p.texto)}</div>`}
            ${p.imagen_url ? `<img src="${escapeHtml(p.imagen_url)}" alt="" class="mt-3 rounded-xl max-h-60">` : ''}
            ${p.enlace_url ? `<div class="mt-2 text-xs"><a class="underline" target="_blank" rel="noopener" href="${escapeHtml(p.enlace_url)}">${escapeHtml(p.enlace_url)}</a></div>` : ''}
            <div class="mc-cifras">
              <span data-com-alcance><i class="mc-barra"><u style="width:${Math.min(100, pct)}%"></u></i><strong>${vistos.size}</strong> de ${activos.length} la vieron (${pct}%)</span>
              ${COM_REACCIONES.map(([t, e]) => { const n = rx.filter(r => r.tipo === t).length; return `<span class="${n ? '' : 'cero'}">${e} <strong>${n}</strong></span>`; }).join('')}
              <span class="${coms.length ? '' : 'cero'}">💬 <strong>${coms.length}</strong></span>
              ${quienes.length ? `<span class="mn-g">Reaccionaron: ${escapeHtml(quienes.join(', '))}</span>` : ''}
            </div>
            <div data-com-comentarios>
              ${coms.map(c => `
                <div class="mc-li mc-com" data-com-comentario="${c.id}">
                  <div class="flex-1 min-w-0"><b>${c.cliente_id ? escapeHtml(nombre(c.cliente_id)) : 'Tú (coach)'}</b> <span class="mn-g">${comFecha(c.creado_en)}</span>${c.cliente_id && esNuevo(c.creado_en) ? ' <b class="mc-nuevo">Nuevo</b>' : ''}
                    <div style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(c.texto)}</div></div>
                  <button type="button" class="ca-l" title="Borrar el comentario" onclick="comBorrarComentario('${c.id}')">Borrar</button>
                </div>`).join('')}
              <div class="flex items-center gap-2 mt-3">
                <input id="com-resp-${p.id}" data-com-responder class="flex-1 min-w-0 border border-slate-200 rounded-xl px-3 py-2 text-sm" maxlength="600" placeholder="Responder en esta publicación…"
                  onkeydown="if(event.key==='Enter'){event.preventDefault();comResponder('${p.id}')}">
                <button class="btn btn-secondary btn-sm" onclick="comResponder('${p.id}')">Responder</button>
              </div>
            </div>
          </div>`;
        }).join('') : '<div class="card text-sm text-slate-500 text-center py-8">Todavía no has publicado nada.</div>'}
      </div>
    </div>
    <div class="tb-pie"><p>Lo que publicas aquí le sale a todo tu equipo en su app. Solo tú publicas; ellos reaccionan y comentan. Los comentarios los lee todo el equipo, pero el aviso solo te llega a ti. «La vieron» cuenta a quien la tuvo en pantalla en Comunidad.</p></div>`}
  `;
  if (!d.error) comMarcarVisto();
  if (!d.error && typeof ccalPintar === 'function') ccalPintar();
};

window.comPublicar = async () => {
  if (_com.publicando) return;
  const texto = (document.getElementById('com-texto').value || '').trim();
  if (!texto) { toast('Escribe algo para publicar'); return; }
  const cu = typeof prLeer === 'function' ? prLeer('com') : { on: false };
  if (cu.error) { toast(cu.error); return; }
  _com.publicando = true;
  const fila = {
    texto,
    imagen_url: (document.getElementById('com-imagen').value || '').trim() || null,
    enlace_url: (document.getElementById('com-enlace').value || '').trim() || null,
    fijado: document.getElementById('com-fijar').checked,
  };
  if (cu.on) {
    const av = document.getElementById('com-avisar'), bien = await prGuardar('comunidad', cu.iso, { ...fila, avisar: !!(av && av.checked && !av.disabled) }).catch(() => false);
    _com.publicando = false;
    if (bien) routes.comunidad();
    return;
  }
  const { error } = await sb.from('comunidad_posts').insert(fila);
  _com.publicando = false;
  if (error) { toastError('No se pudo publicar: ' + (error.message || 'error')); return; }
  // «Avisar por notificación» (desmarcado por defecto, máximo 1 por semana).
  const avisar = document.getElementById('com-avisar');
  if (avisar && avisar.checked && !avisar.disabled && (_com.activos || []).length && typeof mtApiPost === 'function') {
    const resumen = texto.replace(/\s+/g, ' ').slice(0, 120) + (texto.length > 120 ? '…' : '');
    const r = await mtApiPost('/api/push-send', { mode: 'comunidad', title: 'Nuevo en la comunidad', body: resumen, names: _com.activos }).catch(() => null);
    if (r && r.ok) {
      try { localStorage.setItem(COM_CLAVE_AVISO, new Date().toISOString()); } catch (e) {}
      toast(`Publicado. El aviso le llegó a ${r.enviados} de ${r.total} (${r.con_push} tienen los avisos activos).`);
    } else toastError('Publicado, pero el aviso no salió' + (r && r.causa ? `: ${r.causa}` : '.'));
  } else toast('Publicado. Ya le sale a tu equipo.');
  routes.comunidad();
};
// El último aviso por notificación (en este navegador): para no pasar de uno por semana.
const COM_CLAVE_AVISO = 'crm:comunidadAvisoEn';
function comDiasDesdeAviso() {
  try { const t = Date.parse(localStorage.getItem(COM_CLAVE_AVISO) || ''); return Number.isFinite(t) ? Math.floor((Date.now() - t) / 86400000) : null; } catch (e) { return null; }
}
window.comEditar = (id) => { _com.editando = id; routes.comunidad(); };
// La bienvenida: una por coach (se crea la primera vez y después se edita).
window.comGuardarBienvenida = async () => {
  const titulo = (document.getElementById('com-bv-titulo').value || '').trim() || 'Bienvenido a la comunidad';
  const texto = (document.getElementById('com-bv-texto').value || '').trim();
  if (!texto) { toast('Escribe el mensaje de bienvenida'); return; }
  const { data: { user } } = await sb.auth.getUser();
  const { error } = await sb.from('comunidad_bienvenida').upsert({
    user_id: user && user.id, titulo, texto, activa: document.getElementById('com-bv-activa').checked, editado_en: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) { toastError('No se pudo guardar: ' + (error.message || 'error')); return; }
  toast('Bienvenida guardada. Le sale a quien entre por primera vez.');
  routes.comunidad();
};
window.comGuardarEdicion = async (id) => {
  const el = document.getElementById('com-edit-' + id);
  const texto = ((el && el.value) || '').trim();
  if (!texto) { toast('La publicación no puede quedar vacía'); return; }
  const { error } = await sb.from('comunidad_posts').update({ texto, editado_en: new Date().toISOString() }).eq('id', id);
  if (error) { toastError('No se pudo guardar: ' + (error.message || 'error')); return; }
  _com.editando = null;
  toast('Guardada. Ya se ve así en la app.');
  routes.comunidad();
};
window.comFijar = async (id, fijar) => {
  await sb.from('comunidad_posts').update({ fijado: fijar }).eq('id', id);
  routes.comunidad();
};
window.comBorrar = async (id) => {
  if (!confirm('¿Borrar esta publicación? Deja de verse en la app de todos.')) return;
  await sb.from('comunidad_posts').update({ borrado_en: new Date().toISOString() }).eq('id', id);
  routes.comunidad();
};
// Responder: tu comentario sale como «Mauro · coach» en la app.
window.comResponder = async (postId) => {
  const el = document.getElementById('com-resp-' + postId);
  const texto = ((el && el.value) || '').trim();
  if (!texto) return;
  const { error } = await sb.from('comunidad_comentarios').insert({ post_id: postId, texto });
  if (error) { toastError('No se pudo responder: ' + (error.message || 'error')); return; }
  routes.comunidad();
};
// Borrar un comentario: deja de verse en la app de todos.
window.comBorrarComentario = async (id) => {
  if (!confirm('¿Borrar este comentario? Deja de verse en la app de todos.')) return;
  const { error } = await sb.from('comunidad_comentarios').update({ borrado_en: new Date().toISOString() }).eq('id', id);
  if (error) { toastError('No se pudo borrar: ' + (error.message || 'error')); return; }
  toast('Comentario borrado.');
  routes.comunidad();
};

// El numerito rojo del menú: comentarios y reacciones desde tu última visita.
function comPintarAviso(n) {
  const btn = document.querySelector('#main-nav .nav-item[data-view="comunidad"]');
  if (!btn) return;
  let b = btn.querySelector('.em-com-aviso');
  if (!n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('span'); b.className = 'em-com-aviso'; btn.appendChild(b); }
  b.textContent = n > 99 ? '99+' : String(n);
  b.setAttribute('aria-label', `${n} nuevos en Comunidad`);
}
async function comContarNuevos() {
  try {
    const desde = comVistoEn();
    const [c, r] = await Promise.all([
      sb.from('comunidad_comentarios').select('id,cliente_id,borrado_en').gte('creado_en', desde),
      sb.from('comunidad_reacciones').select('post_id').gte('creado_en', desde),
    ]);
    if (c.error && r.error) return;
    const n = (c.data || []).filter(x => x.cliente_id && !x.borrado_en).length + (r.data || []).length;
    // Si estás en Comunidad, ya lo estás viendo.
    const activa = document.querySelector('#main-nav .nav-item[data-view="comunidad"].active');
    comPintarAviso(activa ? 0 : n);
  } catch (e) { /* sin sesión todavía o sin tabla: se reintenta */ }
}
setTimeout(comContarNuevos, 2500);
setInterval(comContarNuevos, 120000);

// =====================================================
// REGISTRO EN EL CRM · como bandeja.js
// =====================================================
(function addComunidadNav() {
  try {
    const anchor = document.querySelector('.nav-item');
    if (!anchor || document.querySelector('.nav-item[data-view="comunidad"]')) return;
    const btn = anchor.cloneNode(true);
    btn.dataset.view = 'comunidad';
    btn.classList.remove('active');
    btn.textContent = 'Comunidad';
    // Después de la Bandeja (o de Inicio, si no está).
    const antes = document.querySelector('.nav-item[data-view="bandeja"]') || document.querySelector('.nav-item[data-view="dashboard"]');
    anchor.parentNode.insertBefore(btn, (antes && antes.nextSibling) || null);
    btn.addEventListener('click', () => navigate('comunidad'));
  } catch (e) { /* si el shell cambia, no rompe nada */ }
})();
