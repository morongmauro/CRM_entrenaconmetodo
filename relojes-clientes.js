// QUÉ RELOJ USA CADA CLIENTE (dic 2026) ─ Clientes
// Lo llena el coach a mano; puede llevar más de uno (reloj y anillo). Sirve
// para saber cuántos usan cada marca y por dónde conviene conectar primero.
// Se guarda en clientes.relojes (migraciones/relojes-clientes.sql).
(() => {
  const CON_GOOGLE = 'Se conecta con la app gratis Google Health.', DIRECTO = 'Se conecta directo con su marca.';
  const MARCAS = [
    ['garmin', 'Garmin', 'Falta que Garmin apruebe la solicitud.'], ['apple', 'Apple Watch', CON_GOOGLE], ['samsung', 'Samsung', CON_GOOGLE],
    ['fitbit', 'Fitbit o Pixel', 'Se conecta directo con Google Health.'], ['whoop', 'WHOOP', DIRECTO], ['oura', 'Oura', DIRECTO], ['polar', 'Polar', DIRECTO],
    ['xiaomi', 'Xiaomi', 'Quizás con Google Health: falta comprobarlo.'], ['huawei', 'Huawei', 'Todavía sin una forma de conectarlo.'],
    ['otro', 'Otro', 'Anota la marca en su ficha.'], ['ninguno', 'No usa', ''],
  ];
  const NOMBRE = Object.fromEntries(MARCAS);
  let lista = [], filtro = 'todos';
  const de = (c) => (Array.isArray(c.relojes) ? c.relojes : []).filter(k => NOMBRE[k]);
  const pasa = (c) => filtro === 'todos' || (filtro === 'falta' ? !de(c).length : de(c).includes(filtro));

  const fila = (c) => {
    const r = de(c);
    return `<div data-reloj-cliente="${c.id}" class="rl-fila">
      <button type="button" class="rl-nombre" onclick="verCliente('${c.id}')">${escapeHtml(c.nombre)}</button>
      ${r.map(k => `<span class="rl-marca">${NOMBRE[k]}<button type="button" aria-label="Quitar ${NOMBRE[k]} a ${escapeHtml(c.nombre)}" onclick="relojQuitar('${c.id}','${k}')">×</button></span>`).join('')}
      ${r.includes('ninguno') ? '' : `<select${r.length ? ' class="rl-mas" title="Añadir otro reloj"' : ''} aria-label="${r.length ? 'Añadir otro reloj a' : 'Reloj de'} ${escapeHtml(c.nombre)}" onchange="relojPoner('${c.id}',this.value)"><option value="">${r.length ? '+' : 'Elegir reloj'}</option>${MARCAS.filter(([k]) => !r.includes(k) && !(r.length && k === 'ninguno')).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>`}
    </div>`;
  };
  const html = () => {
    if (lista.length && !lista.some(c => 'relojes' in c)) return '<div data-relojes-sql class="rl-nota">Para llenarla, corre una vez el SQL relojes-clientes.sql en Supabase.</div>';
    const n = (k) => lista.filter(c => de(c).includes(k)).length, falta = lista.filter(c => !de(c).length).length;
    const chips = [['todos', 'Todos', lista.length], ...(falta ? [['falta', 'Sin anotar', falta]] : []), ...MARCAS.map(([k, t]) => [k, t, n(k)]).filter(x => x[2])];
    if (!chips.some(x => x[0] === filtro)) filtro = 'todos';
    const nota = (MARCAS.find(m => m[0] === filtro) || [])[2];
    return `<div class="rl-chips">${chips.map(([k, t, x]) => `<button type="button" class="chip ${filtro === k ? 'active' : ''}" aria-pressed="${filtro === k}" data-reloj-filtro="${k}" onclick="relojFiltro('${k}')">${t} ${x}</button>`).join('')}</div>
      ${nota ? `<div class="rl-nota">${nota}</div>` : ''}
      <div class="rl-lista">${lista.filter(pasa).map(fila).join('')}</div>`;
  };
  const pintar = () => { const el = document.querySelector('#cli-relojes'); if (el) el.innerHTML = html(); if (window.cmzRepintar) cmzRepintar(); };
  // Para la matriz de Clientes.
  window.relojDe = de; window.relojMarcas = () => MARCAS; window.relojNombre = (k) => NOMBRE[k] || k; window.relojNota = (k) => (MARCAS.find(m => m[0] === k) || [])[2] || '';

  window.relojesClientes = (clientes) => { lista = [...clientes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')); pintar(); };
  window.relojFiltro = (k) => { filtro = k; pintar(); };
  const guardar = async (id, nuevo) => {
    const c = lista.find(x => String(x.id) === String(id)); if (!c) return;
    const antes = c.relojes; c.relojes = nuevo(de(c)); pintar();
    const { error } = await sb.from('clientes').update({ relojes: c.relojes }).eq('id', c.id);
    // Si no se guardó, vuelve a como estaba: nunca se ve algo que no quedó.
    if (error) { c.relojes = antes; pintar(); toastError(`No se guardó el reloj: ${error.message}`); return; }
    invalidarCache('clientes');
  };
  window.relojPoner = (id, k) => { if (NOMBRE[k] !== undefined && k) guardar(id, r => (k === 'ninguno' ? ['ninguno'] : [...r.filter(x => x !== 'ninguno' && x !== k), k])); };
  window.relojQuitar = (id, k) => guardar(id, r => r.filter(x => x !== k));

  const css = document.createElement('style');
  css.textContent = `.rl-chips{display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 12px}
.rl-nota{font-size:15px;color:#5F5F64;margin:0 0 10px}
.rl-lista{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,430px),1fr));column-gap:36px}
.rl-fila{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:52px;padding:7px 0;border-top:1px solid #EFECE4;font-size:15px;color:#1F1F1F}
.rl-nombre{flex:1 1 90px;min-width:0;text-align:left;background:none;border:0;padding:6px 0;font:inherit;font-weight:600;color:#2F6CC4;cursor:pointer;overflow-wrap:anywhere}
.rl-marca{display:inline-flex;align-items:center;gap:2px;background:#F1EFE9;border-radius:7px;padding:2px 2px 2px 9px;font-weight:600}
.rl-marca button{width:28px;height:28px;border:0;background:none;font-size:18px;line-height:1;color:#5F5F64;cursor:pointer}
.rl-fila select{width:auto!important;flex:none;height:36px;padding:0 10px!important;border:1px solid #D9D5CA;border-radius:999px;background:#fff;font:inherit;color:#1F1F1F;cursor:pointer}
.rl-fila select.rl-mas{appearance:none;-webkit-appearance:none;background-image:none!important;width:36px!important;padding:0!important;text-align:center;text-align-last:center;font-size:18px}`;
  document.head.appendChild(css);
})();
