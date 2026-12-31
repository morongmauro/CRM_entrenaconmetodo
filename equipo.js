// =====================================================
// EQUIPO · una sola lista de clientes, con vistas
// =====================================================
// Antes había tres listas de clientes, una fila por cliente cada una:
// Cartera (estado y por qué), Listado (ángulos: tiempo, cumplimiento, ciclo,
// pago…) y Enganche (uso de la app). Ahora es una sola sección, «Equipo», con
// las tres como vistas arriba:
//   · Estado         → lo de Cartera
//   · Ángulos        → lo de Listado
//   · Uso de la app  → lo de Enganche
// «Clientes» queda para dar de alta y editar datos.
//
// No se reescribe ninguna de las tres: se usan tal cual (sus filtros, el 1 a
// 1 de Enganche…) y aquí solo se pone la barra de vistas encima. Las rutas
// viejas (cartera, listado, enganche) llevan a Equipo en su vista.
//
// Carga DESPUÉS de listado.js, enganche.js y crm-prueba.js.
// =====================================================

const EQ_VISTAS = [
  ['estado', 'Estado', 'cartera', 'Cómo va cada uno y por qué, y lo que toca.'],
  ['angulos', 'Ángulos', 'listado', 'Ordénalos por el ángulo que quieras: cumplimiento, ciclo, pago, meta, composición…'],
  ['app', 'Uso de la app', 'enganche', 'Quién usa la app, qué usa y quién se está enfriando.'],
];
const _eq = { vista: 'estado', orig: {} };
try { const v = localStorage.getItem('crm:equipoVista'); if (EQ_VISTAS.some(x => x[0] === v)) _eq.vista = v; } catch (e) { /* sin almacenamiento */ }

EQ_VISTAS.forEach(([, , ruta]) => { if (routes[ruta]) _eq.orig[ruta] = routes[ruta]; });

routes.equipo = async () => {
  const v = EQ_VISTAS.find(x => x[0] === _eq.vista) || EQ_VISTAS[0];
  const fn = _eq.orig[v[2]];
  if (fn) await fn();
  eqBarra();
};
// Las rutas viejas: a Equipo, en su vista (los filtros de cada una las llaman).
EQ_VISTAS.forEach(([k, , ruta]) => {
  if (!_eq.orig[ruta]) return;
  routes[ruta] = async () => {
    _eq.vista = k;
    if (_currentView !== 'equipo') {
      _currentView = 'equipo';
      document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === 'equipo'));
    }
    return routes.equipo();
  };
});

window.eqVer = (k) => {
  _eq.vista = k;
  try { localStorage.setItem('crm:equipoVista', k); } catch (e) { /* sin almacenamiento */ }
  if (k === 'app' && typeof _eng !== 'undefined') { _eng.abierto = null; }
  routes.equipo();
};

// La barra de vistas, arriba. Cada vista repinta la pantalla entera cuando
// cambias un filtro: por eso se vuelve a poner cada vez que cambia.
function eqBarra() {
  if (_currentView !== 'equipo' || !view) return;
  const v = EQ_VISTAS.find(x => x[0] === _eq.vista) || EQ_VISTAS[0];
  let b = view.querySelector(':scope > [data-eq-barra]');
  if (!b) {
    b = document.createElement('div');
    b.dataset.eqBarra = ''; b.className = 'tb-h';
    view.prepend(b);
  }
  const html = `<h2>Equipo</h2><div class="tb-per">${EQ_VISTAS.map(([k, t]) => `<button type="button" class="${k === _eq.vista ? 'on' : ''}" data-eq-vista="${k}" onclick="eqVer('${k}')">${t}</button>`).join('')}</div>`;
  if (b.innerHTML !== html) b.innerHTML = html;
  // El título de cada vista vieja sobra (ya dice «Equipo»).
  view.querySelectorAll('h2').forEach(h => { if (/^(Cartera|Listado|Enganche)$/.test(h.textContent.trim())) { let c = h; while (c.parentElement && c.parentElement !== view) c = c.parentElement; c.style.display = 'none'; } });
  // Qué es cada vista: al pie, como en las demás tablas.
  if (!view.querySelector(':scope > [data-eq-pie]') && !view.querySelector('[data-eng-mapas]') && view.querySelector('table')) {
    const p = document.createElement('div'); p.dataset.eqPie = ''; p.className = 'tb-pie'; p.innerHTML = `<p>${v[3]}</p>`; view.append(p);
  }
}
(function () {
  const raiz = typeof VIEW_ROOT !== 'undefined' ? VIEW_ROOT : document.getElementById('view');
  if (raiz && 'MutationObserver' in window) {
    new MutationObserver(() => { if (_currentView === 'equipo' && !view.querySelector(':scope > [data-eq-barra]')) eqBarra(); })
      .observe(raiz, { childList: true });
  }
  // El botón del menú (los demás módulos hacen lo mismo: clonan uno).
  try {
    const anchor = document.querySelector('.nav-item');
    if (anchor && !document.querySelector('.nav-item[data-view="equipo"]')) {
      const btn = anchor.cloneNode(true);
      btn.dataset.view = 'equipo';
      btn.classList.remove('active');
      btn.removeAttribute('hidden');
      btn.style.removeProperty('display');
      btn.textContent = 'Equipo';
      anchor.parentNode.appendChild(btn);
      btn.addEventListener('click', () => navigate('equipo'));
    }
  } catch (e) { /* si el menú cambia, no rompe nada */ }
  const s = document.createElement('style');
  s.textContent = '[data-eq-barra]+*+[data-eq-pie]{margin-top:12px}';
  document.head.appendChild(s);
})();
