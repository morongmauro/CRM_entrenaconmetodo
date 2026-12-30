// LA APP DE TUS CLIENTES (dic 2026) ─ Clientes
// Un tema por fila: cuántos van, en una barra, y al lado a quién le falta.
// Quiénes ya están, con su fecha y sus avisos, queda a un toque («Ver…»).
// Lo llama cargarPanelInstalaciones (app.js) con lo que reporta la app.
(() => {
  const fecha = (f) => (f ? fmt.fechaCorta(String(f).slice(0, 10)) : '');
  const uno1 = (c) => String(c.nombre || '').trim().split(/\s+/)[0];
  const TOPE = 12;

  window.clientesAppHTML = (clientes, mapa) => {
    const total = clientes.length, veces = {};
    clientes.forEach(c => { const n = uno1(c); veces[n] = (veces[n] || 0) + 1; });
    // Solo el primer nombre, salvo que haya dos iguales.
    const link = (c) => `<button type="button" class="ca-l" title="${escapeHtml(c.nombre)}" onclick="verCliente('${c.id}')">${escapeHtml(veces[uno1(c)] > 1 ? c.nombre : uno1(c))}</button>`;
    const uno = (x) => (x.c ? `${link(x.c)}${x.nota ? ` <span class="ca-g">${x.nota}</span>` : ''}` : link(x));
    const nombres = (l) => { const a = l.slice(0, l.length > TOPE + 1 ? TOPE : l.length), b = l.slice(a.length);
      return a.map(uno).join(', ') + (b.length ? ` y <button type="button" class="ca-l" data-ca-mas onclick="this.nextElementSibling.hidden=false;this.previousSibling.data=', ';this.remove()">${b.length} más</button><span hidden>${b.map(uno).join(', ')}</span>` : ''); };
    const grupo = (l, titulo, attrs = '', nota = '', tono = 'ca-g') => (l.length ? `<p ${attrs}><span class="${tono}">${titulo}:</span> ${nombres(l)}${nota ? `<span class="ca-nota">${nota}</span>` : ''}</p>` : '');
    const ver = (titulo, html) => (html ? `<details class="ca-ver"><summary><span class="ca-l" style="color:#2F6CC4 !important">${titulo}</span></summary>${html}</details>` : '');
    const fila = (attrs, titulo, n, color, cuenta, cuerpo) => `<div class="ca-f" ${attrs}><div class="ca-i"><b>${titulo}</b>
        <div class="ca-b"><span><i style="width:${total ? Math.round((n / total) * 100) : 0}%;background:${color}"></i></span><b ${cuenta}>${n} de ${total}</b></div></div>
      <div class="ca-d">${cuerpo || '<p class="ca-g">Todos al día.</p>'}</div></div>`;
    const ficha = ({ c, f, push, extra }) => `<div class="ca-p">${link(c)}<span class="ca-g">${[c.estado && c.estado !== 'activo' ? c.estado : '', extra, fecha(f), push ? 'con avisos' : 'sin avisos'].filter(Boolean).join(', ')}</span></div>`;
    const fichas = (l) => `<div class="ca-ps">${l.map(ficha).join('')}</div>`;

    const conApp = [], sinApp = [], sinMudar = [], conRecorrido = [], sinRecorrido = [], nuevaInstalada = [], nuevaSinInstalar = [], enNavegador = [];
    for (const c of clientes) {
      const d = mapa.get(normalizeName(c.nombre || '')) || {};
      // Su última apertura no fue desde el ícono: hay que recordarle instalarla.
      if (d.abreEn === 'navegador') enNavegador.push({ c, f: d.abreEnAt, nota: d.abreEnAt ? `(${fecha(d.abreEnAt)})` : '' });
      if (d.pwa) conApp.push({ c, f: d.pwa, push: d.push, extra: d.nueva ? 'app nueva' : '' }); else sinApp.push(c);
      if (!d.nueva) sinMudar.push(c);
      if (d.recorrido) { const f = /^\d{4}-/.test(String(d.recorrido)) ? d.recorrido : null; conRecorrido.push({ c, nota: f ? `(${fecha(f)})` : '' }); } else sinRecorrido.push(c);
      if (d.pwaNueva) nuevaInstalada.push({ c, f: d.pwaNueva, push: d.push }); else if (d.nueva) nuevaSinInstalar.push(c);
    }
    const reciente = (a, b) => String(b.f || '').localeCompare(String(a.f || ''));
    [conApp, nuevaInstalada, enNavegador].forEach(l => l.sort(reciente));
    // Su cuenta (correo y contraseña): sin correo en la ficha no la pueden activar.
    const correo = (c) => (c.email || '').trim(), conClave = clientes.filter(c => c.app_clave_hash), sinClave = clientes.filter(c => !c.app_clave_hash && correo(c)), sinCorreo = clientes.filter(c => !c.app_clave_hash && !correo(c));
    const tel = window.telefonosDatos ? telefonosDatos(clientes, mapa) : null;

    const frase = [`<b>${nuevaInstalada.length} de ${total}</b> ya tienen la app nueva en su pantalla de inicio.`, sinCorreo.length ? (sinCorreo.length === 1 ? 'A 1 le falta el correo.' : `A ${sinCorreo.length} les falta el correo.`) : '', enNavegador.length ? `${enNavegador.length} la ${enNavegador.length === 1 ? 'abre' : 'abren'} en el navegador.` : ''].filter(Boolean).join(' ');
    return `<p class="ca-frase">${frase}</p>
      ${tel ? fila('', 'Con qué teléfono la abren', tel.con, '#454B54', '', telefonosHTML(clientes, mapa)) : ''}
      ${fila('data-cuenta-app-panel', 'Cuenta de la app', conClave.length, '#46965A', 'data-cuenta-con-clave', `${grupo(sinCorreo, 'Sin correo en su ficha, no pueden activarla', 'data-cuenta-sin-correo', '', 'ca-n')}
        ${grupo(sinClave, 'Aún sin contraseña', 'data-cuenta-sin-clave', 'Les sale al abrir la app. Si la saltan, vuelve a salir la próxima vez.')}
        ${ver(`Ver quiénes ya la activaron (${conClave.length})`, conClave.length ? `<p>${conClave.map(uno).join(', ')}</p>` : '')}`.trim())}
      ${fila('data-app-nueva-panel', 'App nueva', nuevaInstalada.length, '#3C7BD6', 'data-cuenta-app-nueva', `${grupo(enNavegador, 'La abren en el navegador, no desde su ícono', 'data-app-en-navegador', 'A ellos les sale «Instala la app» en su Dash. Si siguen aquí, escríbeles: menú del navegador, Instalar.', 'ca-n')}
        ${grupo(nuevaSinInstalar, 'La abrieron pero no la han instalado', 'data-app-nueva-sin-instalar')}
        ${grupo(sinMudar, 'Siguen en la app vieja', 'data-app-vieja')}
        ${ver(`Ver quiénes ya la tienen (${nuevaInstalada.length})`, nuevaInstalada.length ? fichas(nuevaInstalada) : '')}
        ${ver(`Ver quiénes la han abierto desde su pantalla de inicio, vieja o nueva (${conApp.length})`, conApp.length ? `${fichas(conApp)}${sinApp.length ? `<p><span class="ca-g">Sin instalar aún:</span> ${sinApp.map(uno).join(', ')}</p>` : ''}` : '')}`.trim())}
      ${fila('data-recorrido-panel', 'Recorrido guiado', conRecorrido.length, '#EE8434', 'data-recorrido-visto', `${grupo(sinRecorrido, 'Aún no lo ven', 'data-recorrido-sin')}
        ${ver(`Ver quiénes ya lo vieron (${conRecorrido.length})`, conRecorrido.length ? `<p>${conRecorrido.map(uno).join(', ')}</p>` : '')}`.trim())}
      <p class="ca-pie">Se actualiza solo: cada cliente cuenta cuando abre su app.</p>`;
  };
})();
