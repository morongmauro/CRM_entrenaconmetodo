// =====================================================
// LAS TRES PARTES DE UNA RUTINA · calentamiento, trabajo principal y
// enfriamiento. Las decide el coach en el constructor (columna
// `rutina_ejercicios.momento`, migraciones/rutina-secciones.sql) y el cliente
// ve exactamente lo mismo en su app.
//
// Una rutina que nadie ha tocado desde que existe esto no tiene `momento`:
// ahí se usa la MISMA regla de siempre de la app (por el tipo de ejercicio y
// dónde cae), así que lo que se ve aquí es lo que el cliente ya veía. Al
// primer cambio de orden se guarda la parte de cada ejercicio.
// La regla es gemela de src/momentos.js en la app: si cambia una, cambia la otra.
// =====================================================
const SEC_ORDEN = ['calentamiento', 'principal', 'enfriamiento'];
window.SEC_ORDEN = SEC_ORDEN;
const SEC_PREPARA = new Set(['cardio', 'movilidad', 'pliometrico', 'agilidad', 'estiramiento_pasivo']);
const SEC_CIERRA = new Set(['cardio', 'movilidad', 'estiramiento_pasivo']);
const SEC_TXT = {
  calentamiento: { titulo: 'Calentamiento', vacio: 'Arrastra aquí la movilidad, el cardio suave y la activación.' },
  principal: { titulo: 'Fuerza', vacio: 'Arrastra aquí el trabajo principal: fuerza, potencia o agilidad.' },
  enfriamiento: { titulo: 'Enfriamiento', vacio: 'Arrastra aquí los estiramientos y el cardio de cierre.' },
};
const secTipo = (re) => re.ejercicios?.tipo || (_ent.ejercicios || []).find(x => x.id === re.ejercicio_id)?.tipo || null;
const secVale = (m) => SEC_ORDEN.includes(m);

// Tramos seguidos: un circuito junto; los sueltos, partidos en preparación y fuerza.
function secTramos(lista) {
  const out = [];
  lista.forEach(re => {
    const b = re.bloque_id || null, clase = b ? 'b:' + b : (SEC_PREPARA.has(secTipo(re)) ? 'prep' : 'fuerza');
    const u = out[out.length - 1];
    if (u && u.clase === clase) u.items.push(re); else out.push({ clase, items: [re] });
  });
  return out;
}

// { idDeLaFila: 'calentamiento' | 'principal' | 'enfriamiento' }
function secMomentos(lista) {
  const m = {};
  if (lista.some(re => secVale(re.momento))) {
    // Guardada: si a alguno le falta (lo añadió el agente), la del anterior.
    lista.forEach((re, i) => { m[re.id] = secVale(re.momento) ? re.momento : (i ? m[lista[i - 1].id] : lista.find(x => secVale(x.momento)).momento); });
    return m;
  }
  const mayoria = (l, set) => l.filter(re => set.has(secTipo(re))).length * 2 >= l.length;
  const tr = secTramos(lista), fuerza = tr.map(t => !mayoria(t.items, SEC_PREPARA));
  const primera = fuerza.indexOf(true), ultima = fuerza.lastIndexOf(true);
  tr.forEach((t, i) => {
    const s = primera < 0 || i < primera ? 'calentamiento' : i > ultima && mayoria(t.items, SEC_CIERRA) ? 'enfriamiento' : 'principal';
    t.items.forEach(re => { m[re.id] = s; });
  });
  return m;
}

// «Fuerza», «Fuerza y potencia», «Potencia y agilidad»…: según lo que lleva.
function secTituloPrincipal(items) {
  const hay = new Set(items.map(re => entFamilia(secTipo(re) || 'fuerza')));
  const n = [['fuerza', 'fuerza'], ['potencia', 'potencia'], ['agilidad', 'agilidad']].filter(([k]) => hay.has(k)).map(x => x[1]);
  if (!n.length) return items.length ? 'Trabajo principal' : 'Fuerza, potencia o agilidad';
  const t = n.length > 1 ? n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1] : n[0];
  return t[0].toUpperCase() + t.slice(1);
}
const secTitulo = (s, items) => (s === 'principal' ? secTituloPrincipal(items) : SEC_TXT[s].titulo);

// ¿La base ya tiene la columna? Se pregunta una vez. Sin ella, las partes se
// ven igual (por el tipo) pero no se pueden cambiar.
async function secHayColumna() {
  if (_ent.secColumna != null) return _ent.secColumna;
  if ((_ent.rutina?.ejercicios || []).some(re => 'momento' in re)) return (_ent.secColumna = true);
  const { error } = await sb.from('rutina_ejercicios').select('momento').limit(1);
  if (!error) return (_ent.secColumna = true);
  if (/momento/i.test(error.message || '') || error.code === '42703') return (_ent.secColumna = false);
  return false;   // un corte de red no cuenta: se vuelve a preguntar
}
const SEC_FALTA = 'Para mover ejercicios entre partes falta correr migraciones/rutina-secciones.sql en Supabase';

// A dónde va lo que se añade con «+ Añadir»: la parte elegida o, en
// automático, la de su tipo (lo suave va a calentar mientras no haya trabajo
// principal; después, a enfriar).
function secParaNuevo(ej) {
  const m = secMomentos(_ent.rutina.ejercicios), hayPrincipal = Object.values(m).includes('principal');
  if (!['resistencia', 'movilidad'].includes(entFamilia(ej?.tipo || 'fuerza'))) return 'principal';
  return hayPrincipal ? 'enfriamiento' : 'calentamiento';
}
const secParteDe = (id) => secMomentos(_ent.rutina?.ejercicios || [])[id] || 'principal';
const secDestino = () => (String(_ent.bloqueDestino || '').startsWith('m:') ? _ent.bloqueDestino.slice(2) : '');

function secCabHTML(s, items, tiempos) {
  const seg = items.reduce((a, re) => a + (tiempos.porRE[re.id] || 0), 0);
  const n = items.length, aqui = secDestino() === s;
  return `<div class="rs-cab" data-seccion-cab="${s}">
      <h4>${escapeHtml(secTitulo(s, items))}</h4>
      <span class="rs-n">${n ? `${n} ejercicio${n === 1 ? '' : 's'}` : 'Vacío'}<span data-tiempo-sec="${s}">${seg ? ` · ≈ ${entMin(seg)}` : ''}</span></span>
      <button type="button" class="btn btn-sm ${aqui ? 'btn-primary' : 'btn-secondary'}" data-sec-aqui="${s}" aria-pressed="${aqui}" onclick="secAnadirAqui('${s}')"
        title="Lo que añadas desde la galería entra en esta parte">${aqui ? 'Añadiendo aquí' : 'Añadir aquí'}</button>
    </div>`;
}
window.secAnadirAqui = (s) => { _ent.bloqueDestino = secDestino() === s ? '' : 'm:' + s; entRepintarRutina(); };

// Cambiar de parte sin arrastrar (en «Más», para el teléfono). Un circuito va entero.
window.secMover = async (id, s) => {
  if (!secVale(s)) return;
  if (!(await secHayColumna())) { toast(SEC_FALTA); return entRepintarRutina(); }
  const lista = _ent.rutina.ejercicios.slice(), re = lista.find(x => x.id === id);
  if (!re) return;
  const van = re.bloque_id ? lista.filter(x => x.bloque_id === re.bloque_id) : [re];
  await entGuardarOrden(lista, {}, Object.fromEntries(van.map(x => [x.id, s])));
};
