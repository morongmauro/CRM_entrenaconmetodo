// =====================================================
// BANDEJA · CUMPLEAÑOS
// =====================================================
// Los que cumplen hoy, los que ya pasaron y no felicitaste (hasta 7 días) y
// los que vienen en 7 días. Hoy y los pasados cuentan en el número de la
// Bandeja hasta que tocas «Ya felicité». Con ninguno cerca, dice quién es el
// próximo y a quién le falta la fecha de nacimiento.
// Sale de clientes.fecha_nacimiento. Lo marcado se guarda como lo demás de la
// Bandeja (bdjMarcarVisto). Carga DESPUÉS de bandeja.js.
// =====================================================

const BDC_DIAS = 7;

// Puro (con prueba): cada cumpleaños con su fecha más cercana y a cuántos días
// está (negativo = ya pasó). 29 de febrero, en año normal: 28.
function bdcLista(clientes, hoy) {
  const T = (f) => Date.parse(f + 'T12:00:00Z');
  const enAnio = (y, m, d) => `${y}-${m}-${d === '29' && m === '02' && new Date(Date.UTC(y, 2, 0)).getUTCDate() < 29 ? '28' : d}`;
  const anio = Number(hoy.slice(0, 4));
  return (clientes || []).filter(c => c.estado !== 'finalizado' && /^\d{4}-\d{2}-\d{2}/.test(String(c.fecha_nacimiento || ''))).map(c => {
    const [y0, m, d] = String(c.fecha_nacimiento).slice(0, 10).split('-');
    const ops = [anio - 1, anio, anio + 1].map(y => { const f = enAnio(y, m, d); return { fecha: f, y, dias: Math.round((T(f) - T(hoy)) / 864e5) }; });
    const o = ops.find(x => x.dias >= -BDC_DIAS);
    const edad = o.y - Number(y0);
    return { id: `cumple:${c.id}:${o.y}`, c, fecha: o.fecha, dias: o.dias, edad: edad > 9 && edad < 100 ? edad : null };
  }).sort((a, b) => a.dias - b.dias);
}
const bdcPorFelicitar = (clientes, vistos) => bdcLista(clientes, fmt.hoy()).filter(x => x.dias <= 0 && !vistos.has(x.id));

const bdcNombre = (c) => String(c.trato || '').trim() || String(c.nombre || '').trim().split(/\s+/)[0];
function bdcCuando(x) {
  const dia = new Date(x.fecha + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  if (x.dias === 0) return 'Hoy';
  if (x.dias === 1) return `Mañana, ${dia}`;
  if (x.dias === -1) return `Fue ayer, ${dia}`;
  return x.dias < 0 ? `Fue el ${dia}, hace ${-x.dias} días` : `El ${dia}, en ${x.dias} días`;
}

// Los de ahora (hoy y los que se te pasaron), los que vienen y, debajo de la
// lista, quién sigue o a quién le falta la fecha. Lo pinta la Bandeja.
function bdcCasos(clientes, vistos) {
  const lista = bdcLista(clientes, fmt.hoy());
  const caso = (x) => ({ k: x.id, clase: 'cumple', cliente_id: x.c.id, cliente: x.c.nombre, dias: x.dias, fecha: x.fecha,
    linea: `${bdcCuando(x)}${x.edad ? ` · ${x.dias < 0 ? 'cumplió' : 'cumple'} ${x.edad}` : ''}`,
    cuando: new Date(x.fecha + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }), attrs: `data-bdc="${x.c.id}" data-bdc-dias="${x.dias}"` });
  // Primero los de hoy; después los que se te pasaron.
  const ahora = lista.filter(x => x.dias <= 0 && !vistos.has(x.id)).sort((a, b) => b.dias - a.dias).map(caso);
  const vienen = lista.filter(x => x.dias > 0 && x.dias <= BDC_DIAS).map(caso);
  const prox = lista.find(x => x.dias > BDC_DIAS);
  const sin = (clientes || []).filter(c => c.estado !== 'finalizado' && !c.fecha_nacimiento);
  const pie = `${!ahora.length && !vienen.length ? `<p class="hj-nada">${prox ? `Nadie en los próximos ${BDC_DIAS} días. El próximo es ${escapeHtml(prox.c.nombre)}, el ${new Date(prox.fecha + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'long' })}.` : 'Ningún cliente tiene su fecha de nacimiento.'}</p>` : ''}
      ${sin.length ? `<details class="bdc-s" data-bdc-sin><summary>A ${sin.length} ${sin.length === 1 ? 'le' : 'les'} falta la fecha de nacimiento</summary>
        <div>${sin.map(c => `<button type="button" class="hj-b c" onclick="editarCliente('${c.id}')">${escapeHtml(c.nombre)}</button>`).join('')}</div></details>` : ''}`;
  return { ahora, vienen, pie: pie.trim() };
}

window.bdcCopiar = async (id) => {
  const c = (await db.clientes.list()).find(x => String(x.id) === String(id));
  if (!c) return;
  const x = bdcLista([c], fmt.hoy())[0];
  const n = bdcNombre(c);
  const texto = x && x.dias < 0
    ? `¡Feliz cumpleaños atrasado, ${n}! 🎉 Espero que lo hayas pasado muy bien. Que este año venga con mucha salud, energía y cosas buenas. ¡Un abrazo!`
    : `¡Feliz cumpleaños, ${n}! 🎉 Que este año venga con mucha salud, energía y cosas buenas. Disfruta tu día, te lo mereces. ¡Un abrazo!`;
  try { await navigator.clipboard.writeText(texto); toast('Copiada. Pégala en tu WhatsApp.'); }
  catch (e) { toast('No se pudo copiar. Inténtalo de nuevo.'); }
};

(function () {
  const s = document.createElement('style');
  s.textContent = `
  .bdc-s{margin-top:8px;font-size:15px;color:#55534E}.bdc-s summary{cursor:pointer;color:#2F6CC4;font-weight:600}
  .bdc-s div{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  `;
  document.head.appendChild(s);
})();
