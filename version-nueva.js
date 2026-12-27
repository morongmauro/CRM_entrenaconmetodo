// ── Aviso de versión nueva ───────────────────────────────────────────────
// El CRM se queda abierto días enteros en una pestaña o instalado, y seguía
// mostrando la versión vieja hasta recargar: lo publicado «no aparecía».
// Cada 5 minutos, y al volver a la pestaña, compara los archivos de la página
// abierta con los publicados. Si cambiaron:
//  · si vuelves después de 10 minutos y no tienes nada abierto ni escrito,
//    se recarga sola (quedas en la misma sección);
//  · si estás trabajando, sale un aviso con el botón «Actualizar».
(function () {
  const firma = (doc) => [...doc.querySelectorAll('script[src*="?v="], link[href*="?v="]')].map(e => e.getAttribute('src') || e.getAttribute('href')).filter(u => u.startsWith('/')).sort().join('|');
  let mia = null, hay = false, ultima = Date.now(), oculto = 0;
  const ocupado = () => {
    const m = document.getElementById('modal');
    if (m && !m.classList.contains('hidden')) return true;
    if (document.querySelector('#tp-panel.abierto')) return true;
    return [...document.querySelectorAll('textarea, input[type="text"], input:not([type])')].some(e => e.offsetParent && e.value && e.value !== e.defaultValue);
  };
  function aviso() {
    if (document.querySelector('[data-version-nueva]')) return;
    const d = document.createElement('div');
    d.dataset.versionNueva = ''; d.setAttribute('role', 'status');
    d.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9998;display:flex;align-items:center;gap:12px;background:#fff;color:#1F1F1F;border-radius:999px;padding:7px 8px 7px 18px;font-size:15px;font-weight:600;box-shadow:0 10px 34px rgba(31,31,31,.22);white-space:nowrap';
    d.innerHTML = '<span>Hay una versión nueva del CRM</span><button type="button" style="border:0;border-radius:999px;background:#1F1F1F;color:#fff;font:inherit;padding:8px 16px;cursor:pointer">Actualizar</button>';
    d.querySelector('button').onclick = () => location.reload();
    document.body.appendChild(d);
  }
  async function mirar() {
    ultima = Date.now();
    if (hay) return true;
    try {
      const r = await fetch('/', { cache: 'no-store' });
      if (!r.ok) return false;
      const f = firma(new DOMParser().parseFromString(await r.text(), 'text/html'));
      if (f && mia && f !== mia) hay = true;
    } catch (e) { /* sin conexión: después */ }
    return hay;
  }
  window.versionMirar = async () => { if (await mirar()) aviso(); return hay; };
  function empezar() {
    mia = firma(document);
    setInterval(() => { if (!document.hidden) versionMirar(); }, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden) { oculto = Date.now(); return; }
      const fuera = oculto ? Date.now() - oculto : 0;
      if (Date.now() - ultima < 60000 && !hay) return;
      if (await mirar()) { if (fuera > 10 * 60 * 1000 && !ocupado()) location.reload(); else aviso(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', empezar); else empezar();
})();
