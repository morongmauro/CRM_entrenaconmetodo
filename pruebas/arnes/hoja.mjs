// La lista y el detalle de las secciones con hoja (hoja.js): el detalle de un
// cliente se abre tocando su fila; en el teléfono sale encima de la lista.
export const cerrarDetalle = (p) => p.evaluate(() => { if (typeof hjCerrar === 'function') hjCerrar(); });
// Toques: el detalle (derecha) del cliente `c`.
export const detalleDe = async (p, c) => {
  const d = p.locator(`[data-tq-det="${c}"]`);
  if (await d.count() && await d.isVisible()) return d;
  await cerrarDetalle(p);
  await p.locator(`tr[data-tq-cliente="${c}"] .tq-nom`).click();
  await d.waitFor({ timeout: 5000 });
  return d;
};
// Bandeja: el detalle de un caso (`nota:id`, `cliente|día`, `cumple:…`).
export const casoBdj = async (p, k) => {
  const d = p.locator(`[data-bdj-det="${k}"]`);
  if (await d.count() && await d.isVisible()) return d;
  await cerrarDetalle(p);
  await p.locator(`[data-bdj-k="${k}"]`).first().click();
  await d.waitFor({ timeout: 5000 });
  return d;
};
// Rutinas: la lista muestra el detalle al tocar la fila; de ahí se abren sus rutinas.
export const abrirEnRutinas = async (p, c) => {
  await p.locator(`[data-cliente-ent="${c}"]`).first().click();
  await p.locator(`[data-ent-abrir="${c}"]`).click();
};
