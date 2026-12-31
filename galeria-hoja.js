// =====================================================
// GALERÍA · la hoja (dic 2026)
// =====================================================
// La misma galería, con la estructura de la hoja: arriba cuántos videos están
// listos y cuántos faltan, UNA línea de pestañas (cada una con su número), los
// filtros en un renglón y tarjetas que dicen el estado de su video:
//   · Listo: lo usan tus clientes hoy, o ya elegiste su video.
//   · Falta revisar: no lo usa nadie y aún no confirmas su video. Se confirma
//     desde la tarjeta («Está bien») o se cambia.
//   · No se ve en la app / Sin video: hay que ponerle otro.
// Y «Por agregar»: ejercicios de Functional Bodybuilding que NO están en tu
// galería (se compara al abrir, con tu lista de ese momento).
//
// La columna de la galería dentro del constructor no cambia.
// Carga DESPUÉS de entrenamiento.js, functional-bodybuilding.js y ejercicio-nuevo.js.

const _gh = { grupo: '', tipo: '', q: '', hechos: new Set(), arch: null, agregados: new Set() };

// [video, nombre, nombre en español, tipo], por grupo. Sacados de fb-videos.json;
// revisado que existen y que YouTube deja verlos en otra página.
const GH_FALTAN = [
  ["Parada de manos y empuje vertical", [
    ["JsGNOjxsu9A", "Wall Walks", "Caminata en la pared", "fuerza"],
    ["hUC_f45ZStI", "Wall Facing Handstand Hold", "Parada de manos mirando la pared", "core"],
    ["ksWW0q78GhU", "Handstand Hold", "Parada de manos con apoyo", "core"],
    ["vYgSTidua9A", "Feet On Box Pike Handstand Hold", "Parada en pica con pies en cajón", "core"],
    ["4-Xl07LZlVs", "Pike Shoulder Taps", "Toques de hombro en pica", "core"],
    ["GN_Ruf8tMhc", "Handstand Scapular Push Ups", "Empuje escapular en parada de manos", "fuerza"],
    ["Ik96TaLARCs", "Pike Strict Handstand Push Up", "Flexión en pica", "fuerza"],
    ["RKlbLQVEYyA", "Handstand Push Up Negatives", "Bajada lenta de flexión en parada de manos", "fuerza"],
    ["ic8cg0SQ8A4", "Strict Handstand Push Ups", "Flexión en parada de manos", "fuerza"],
    ["QgydbGkTZSE", "Wall Facing Strict Handstand Push Up", "Flexión en parada de manos mirando la pared", "fuerza"],
    ["89MRSj5bc_4", "Deficit Handstand Push Ups", "Flexión en parada de manos con déficit", "fuerza"],
    ["8rziRrOVRuo", "Kipping Handstand Push Up", "Flexión en parada de manos con impulso", "fuerza"],
    ["rzqT4FZjd3g", "Handstand Walk", "Caminar en parada de manos", "core"],
    ["CvOt6OYQms4", "1-1/4 Barbell Z Press", "Press sentado en el piso con barra", "fuerza"],
    ["v2DbiAqKAAc", "Bradford Z Press", "Press Bradford sentado en el piso", "fuerza"]
  ]],
  ["Rotadores del hombro y escápula", [
    ["HbR4zHvuLaM", "Prone Shoulder External Rotation", "Rotación externa boca abajo", "fuerza"],
    ["WwyuTrmFPKY", "Dumbbell External Rotation Elbow on Knee", "Rotación externa con codo en la rodilla", "fuerza"],
    ["_qPQKid-LRs", "Side Lying Dumbbell External Rotation", "Rotación externa acostado de lado", "fuerza"],
    ["q3GXuR51od4", "Standing Cable External Rotation", "Rotación externa de pie en polea", "fuerza"],
    ["h6RPi2nD78k", "Banded Shoulder External Rotation", "Rotación externa con banda", "fuerza"],
    ["rNFCM9XgCho", "Banded External Rotation Face Pull", "Face pull con rotación externa", "fuerza"],
    ["mWRUeVBl9sk", "Banded ER to Press", "Rotación externa y press con banda", "fuerza"],
    ["KR8Q4-eGAlg", "Ring Plank External Rotation", "Rotación externa en plancha con anillas", "core"],
    ["S28iGLAH2OE", "Dumbbell Bent Over Row to External Rotation", "Remo inclinado con rotación externa", "fuerza"],
    ["XsV_KH5Xrng", "Single Arm Cuban Press", "Press cubano a un brazo", "fuerza"],
    ["65EftOLOIuE", "Cuban Press", "Press cubano", "fuerza"],
    ["7qkZ-bQA-ek", "Side Lying Powell Raise", "Elevación Powell acostado de lado", "fuerza"],
    ["ymsVeVBHkUA", "Cable Powell Raise", "Elevación Powell en polea", "fuerza"],
    ["bKvC61A9ghw", "Incline Bench Trap 3 Raise", "Elevación trap 3 en banco inclinado", "fuerza"],
    ["OEbfWVKSpZc", "Prone Trap 3 Raise", "Elevación trap 3 boca abajo", "fuerza"],
    ["pE8PJsWEV7k", "Scapular Pull Ups", "Dominada escapular", "fuerza"],
    ["XjgtsFXeOkk", "Dip Support Scapular Push Up", "Empuje escapular en paralelas", "fuerza"],
    ["tjCRkXxrDSc", "Incline Bench Dumbbell Y Raise", "Elevación en Y en banco inclinado", "fuerza"]
  ]],
  ["Dominadas y agarre", [
    ["mbJLjLAsV_w", "Active Bar Hang", "Colgado activo en barra", "core"],
    ["md15xSvubO0", "Pronated Pull Up Isometric", "Dominada prona sostenida", "fuerza"],
    ["R4K-84xkA7Y", "Lean Away Pull Up", "Dominada inclinada hacia atrás", "fuerza"],
    ["MTpg2fM-_F4", "Commando Pull Up", "Dominada comando", "fuerza"],
    ["H49htfRg6Tw", "Archer Ring Pull Ups", "Dominada arquero en anillas", "fuerza"],
    ["kTSjhPcgQH8", "Towel Pull Ups", "Dominada con toalla", "fuerza"],
    ["ksaZ853AE9w", "L Pull Up", "Dominada en L", "fuerza"],
    ["3E1nu4n_weI", "Strict Chest to Bar Pull Up", "Dominada estricta al pecho", "fuerza"],
    ["cLqkGqiva1M", "Ring Pull Up", "Dominada en anillas", "fuerza"],
    ["Dnw_1fh1frk", "Archer Ring Row", "Remo arquero en anillas", "fuerza"],
    ["-r3HGqNpzT4", "False Grip Ring Row", "Remo en anillas con agarre falso", "fuerza"]
  ]],
  ["Flexiones y fondos", [
    ["_Qbz_54_9Sw", "Archer Push Up", "Flexión arquero", "fuerza"],
    ["ajzdgPJomM8", "Feet Elevated Ring Push Ups", "Flexión en anillas con pies elevados", "fuerza"],
    ["6BLFmg923w8", "Depth Push Ups", "Flexión con caída", "pliometrico"],
    ["EVOWEhbJGGY", "Bar Dip Negatives", "Bajada lenta de fondos en paralelas", "fuerza"],
    ["txAxDtzVd7I", "Bulgarian Ring Dip", "Fondos búlgaros en anillas", "fuerza"],
    ["FwdcSV0vY9o", "Bottom Of Ring Dip Hold", "Fondo en anillas sostenido abajo", "fuerza"]
  ]],
  ["Isquios, glúteo y aductores", [
    ["vBgP7bJlgMs", "Nordic Hamstring Curl Negatives", "Curl nórdico, solo la bajada", "fuerza"],
    ["uAnjJyLvq5c", "Band Assisted Nordic Hamstring Curl", "Curl nórdico con ayuda de banda", "fuerza"],
    ["NDE5VvnCyTU", "Nordic Hip Hinge", "Bisagra nórdica", "fuerza"],
    ["W4RrM1qOfbQ", "Glute Ham Raise", "Elevación glúteo-isquio", "fuerza"],
    ["iBtFSldCceE", "Ring Hamstring Curl", "Curl de isquios en anillas", "fuerza"],
    ["8fpuf0xxqLs", "Slide Board Hamstring Curls", "Curl de isquios deslizante", "fuerza"],
    ["JGS8ZWHFO2Y", "Bent Knee Copenhagen Plank", "Plancha Copenhague con rodilla doblada", "core"],
    ["JTZKB_-n_RY", "Copenhagen Plank", "Plancha Copenhague", "core"],
    ["0Cwk_wwL6uM", "Copenhagen Raise", "Elevación Copenhague", "fuerza"],
    ["zdNGaoB4CEs", "GHD Reverse Hypers", "Hiperextensión inversa en GHD", "fuerza"],
    ["RbkVHCMU3xU", "Bent Leg Reverse Hyper on Bench", "Hiperextensión inversa en banco", "fuerza"],
    ["mqSuyvXIWgU", "B Stance Hip Thrust", "Hip thrust en apoyo B", "fuerza"]
  ]],
  ["Rodilla y una pierna", [
    ["43WbFlCA224", "Band Assisted Reverse Nordic", "Nórdico inverso con ayuda de banda", "fuerza"],
    ["M8kSJPE8kLA", "Reverse Nordic Bodyweight", "Nórdico inverso", "fuerza"],
    ["bfmQ2JzzVsI", "Banded Sissy Squats", "Sentadilla sissy con banda", "fuerza"],
    ["hYgPazbG3GA", "Bodyweight Poliquin Step Up Level 1", "Subida Poliquin, nivel 1", "fuerza"],
    ["026KIiWlRl4", "Back Rack Petersen Step Up", "Subida Petersen con barra", "fuerza"],
    ["1YpHOaOFpu8", "Box Pistol", "Sentadilla a una pierna al cajón", "fuerza"],
    ["JS5HxlkWZzU", "Goblet Pistol Squat", "Sentadilla a una pierna con peso", "fuerza"],
    ["fhkFo0BxF5k", "Foot Elevated Goblet Cossack Squat", "Sentadilla cosaca con pie elevado", "fuerza"],
    ["H2Zzn5YJvOk", "Goblet Curtsy Squat", "Sentadilla en reverencia con peso", "fuerza"],
    ["2P7NbJt4U7U", "Landmine Hack Squat", "Hack squat con landmine", "fuerza"]
  ]],
  ["Tibial, pantorrilla y tobillo", [
    ["uUcthh4P8Z0", "Bodyweight Tibialis Raises", "Elevación de tibial", "fuerza"],
    ["pAma08vv620", "Tibialis Bar Raise", "Elevación de tibial con barra", "fuerza"],
    ["hTBT95m0dh0", "Knees Over Toes Single Leg Calf Raise", "Pantorrilla a una pierna con rodilla adelante", "fuerza"],
    ["qBwq__JFhTg", "Slantboard KOT Calf Raise", "Pantorrilla en rampa con rodilla adelante", "fuerza"],
    ["8GNzIWQqm7k", "Toes Elevated Donkey Calf Raise", "Pantorrilla burro con puntas elevadas", "fuerza"]
  ]],
  ["Core y estabilidad", [
    ["rM8Tm6mcXQM", "Hanging L Sit", "L sostenida colgado", "core"],
    ["luJZeOFxSDA", "Dip Support Tuck L Sit", "L recogida en paralelas", "core"],
    ["zddZZtPjbts", "Ring Body Saw", "Sierra en anillas", "core"],
    ["oI6HFdKvN-c", "Slide Board Body Saw", "Sierra deslizante", "core"],
    ["9OlHE5GqNfQ", "Adduction Bias Side Plank", "Plancha lateral con énfasis en aductor", "core"],
    ["FkvKR3nkQts", "Chinese Plank Face Up", "Plancha china boca arriba", "core"],
    ["IWAsmK7Clqg", "Chinese Plank Face Down", "Plancha china boca abajo", "core"],
    ["zFcEXItRh6s", "Bird Dog Row", "Remo en bird dog", "core"],
    ["Psmkt_Tft5E", "Half Kneeling Kettlebell Chop and Lift", "Corte y elevación en media rodilla", "core"],
    ["fMoFdVEIcY8", "Extended Plank", "Plancha extendida", "core"]
  ]],
  ["Kettlebell", [
    ["8nvR3LUgD7A", "One Half Turkish Get Up", "Medio levantamiento turco", "fuerza"],
    ["nDPyKTZH0v4", "Bottoms Up Kettlebell Turkish Get Up", "Levantamiento turco con pesa invertida", "fuerza"],
    ["3rtUK_jUv4s", "Kettlebell Windmill", "Molino con kettlebell", "fuerza"],
    ["wjYNzITBDqg", "Half Kneeling Kettlebell Windmill", "Molino en media rodilla", "fuerza"],
    ["l96klHelfd8", "Dual Bottoms Up Kettlebell Press", "Press doble con pesa invertida", "fuerza"],
    ["5bGrus6fixs", "Bottoms Up Kettlebell Arm Bar Rotation", "Arm bar con pesa invertida", "movilidad"],
    ["PgAfycuKJyg", "KB Rotational Snatch", "Arranque rotacional con kettlebell", "pliometrico"],
    ["PYxOcU1Hrk4", "Half Kneeling Kettlebell Snatch", "Arranque en media rodilla", "pliometrico"],
    ["89FXfcegIvk", "Dual KB Gorilla Row", "Remo gorila con dos kettlebells", "fuerza"]
  ]],
  ["Cargas y trineo", [
    ["1_wihlv5rfI", "Kettlebell Filly Carry", "Caminata mixta: una arriba, otra abajo", "core"],
    ["A__v5JdSn44", "Bottoms Up Kettlebell Cross Body Carry", "Caminata cruzada con pesa invertida", "core"],
    ["dpVFicHv1PY", "Dual Dumbbell Overhead Carry", "Caminata con mancuernas arriba", "core"],
    ["jb9Ge6SP8IA", "Sandbag Bear Hug Carry", "Caminata abrazando saco", "core"],
    ["wBluWi6BYQg", "Sled Drag Face Pull", "Face pull arrastrando trineo", "fuerza"],
    ["ofwpNdE8yZU", "Barbell Front Rack Carry", "Caminata con barra al frente", "core"]
  ]],
  ["Saltos y potencia", [
    ["y7jslpiVKtc", "Depth to Broad Jump", "Caída y salto largo", "pliometrico"],
    ["QjGUJG1cX0w", "Continuous Broad Jump", "Saltos largos seguidos", "pliometrico"],
    ["7BUiwUFxNSQ", "Box Jump Single Leg Landing", "Salto al cajón, caída a una pierna", "pliometrico"],
    ["3APnGYt4aak", "Diagonal Skater Jump", "Salto patinador en diagonal", "pliometrico"],
    ["suC_M5HqOeo", "Front Foot Elevated Split Jump", "Salto en zancada con pie elevado", "pliometrico"],
    ["oCRbRG3w84A", "Drop Jumps", "Salto con caída", "pliometrico"]
  ]],
  ["Movilidad", [
    ["1GjmF3oZvu0", "Shoulder CARs", "Rotación articular controlada de hombro", "movilidad"],
    ["aOItARpIaPk", "Hip CARs", "Rotación articular controlada de cadera", "movilidad"],
    ["sAEYmDyI6SE", "Scapular CARs", "Rotación articular controlada de escápula", "movilidad"],
    ["p_WjMVOyDew", "T Spine CARs", "Rotación articular controlada torácica", "movilidad"],
    ["BBfuLVObt2E", "Ankle CARs", "Rotación articular controlada de tobillo", "movilidad"],
    ["nM747P0_OwM", "Bodyweight Jefferson Curl", "Curl Jefferson sin peso", "movilidad"],
    ["PrgluYOA5bk", "Shinbox Rear Leg ER", "Shinbox con pierna de atrás", "movilidad"],
    ["Yrgx959kdME", "Under Switch To Crab Reach", "Cambio por debajo a alcance de cangrejo", "movilidad"],
    ["LebYo9n9YHo", "Inchworm Spiderman Walk", "Gusano con zancada araña", "movilidad"]
  ]]
];

const ghUso = (e) => (_ent.enUso && _ent.enUso.get(e.id)) || 0;
// En qué va el video de una ficha: 'roto' | 'sin' | 'elegido' | 'uso' | 'falta'.
function ghEstado(e) {
  if ((e.video_fuente || 'ninguno') === 'ninguno') return 'sin';
  if (window.entYtProblema && entYtProblema(e)) return 'roto';
  if (entVideoElegido(e)) return 'elegido';
  return ghUso(e) ? 'uso' : 'falta';
}
window.ghEstado = ghEstado;

// ── La tarjeta ───────────────────────────────────────────────────────────
function ghTarjeta(e) {
  const n = entNombres(e), foto = entMiniatura(e), est = ghEstado(e), uso = ghUso(e);
  const mus = (l) => (l || []).map(s => { const f = (_ent.musculos || []).find(x => x.slug === s); return f ? f.corto : s; });
  const prim = mus(e.musculos_primarios), sec = mus(e.musculos_secundarios);
  const TXT = {
    elegido: ['ok', '✓ Video revisado', 'Tú confirmaste este video'],
    uso: ['ok', '✓ Listo, en uso', 'Tus clientes lo tienen hoy: su video se da por bueno'],
    falta: ['falta', 'Falta revisar el video', 'Míralo y toca «Está bien», o cámbialo'],
    roto: ['mal', 'No se ve en la app', 'YouTube no lo deja ver fuera de YouTube: cámbialo'],
    sin: ['mal', 'Sin video', 'Ponle uno'],
  };
  const [tono, txt, dice] = TXT[est];
  const ver = est !== 'sin';
  return `<article class="gh-t" data-gh-ej="${e.id}" data-gh-estado="${est}">
    <button type="button" class="gh-f" ${ver ? `onclick="ghVer('${e.id}')" aria-label="Ver el video de ${escapeHtml(n.grande)}"` : 'disabled'}>${foto ? `<img src="${escapeHtml(foto)}" alt="" loading="lazy">` : `<span>${ver ? 'Sin foto' : 'Sin video'}</span>`}${ver ? '<i aria-hidden="true">▶</i>' : ''}</button>
    <div class="gh-m">
      <h5>${escapeHtml(n.grande)}</h5>
      ${n.chico ? `<p class="gh-es">${escapeHtml(n.chico)}</p>` : ''}
      <p class="gh-e gh-${tono}" data-gh-txt title="${dice}">${txt}${est === 'roto' && window.entYtEtiqueta ? `<span hidden>${entYtEtiqueta(e.video_ref)}</span>` : ''}</p>
      <p class="gh-d">${escapeHtml([entLabel(ENT_TIPOS, e.tipo), entLabel(ENT_SEGMENTOS, e.segmento)].filter((x, i, l) => x && l.indexOf(x) === i).map((x, i) => (i ? x.toLowerCase() : x)).join(', '))}${prim.length ? `. <b>${escapeHtml(prim.join(', '))}</b>${sec.length ? `, y ${escapeHtml(sec.join(', ').toLowerCase())}` : ''}` : ''}</p>
      <div class="gh-a">
        ${est === 'falta' ? `<button type="button" class="gh-b" data-gh-bien onclick="ghBien('${e.id}', this)">Está bien</button>` : ''}
        <button type="button" class="gh-l" onclick="entVideoRapido('${e.id}')" title="Propuestas o tu link">${est === 'sin' ? 'Poner video' : 'Cambiar video'}</button>
        <button type="button" class="gh-l" onclick="entVerFicha('${e.id}')" title="Como la recibe el cliente">Ficha</button>
        <button type="button" class="gh-l" onclick="entEditarEjercicio('${e.id}')">Editar</button>
        ${uso ? `<button type="button" class="gh-l" data-quien-usa="${e.id}" title="Quién lo tiene, en qué ciclo y en qué rutina" onclick="entQuienUsa('${e.id}')">${uso} ${uso === 1 ? 'cliente' : 'clientes'} ›</button>` : _ent.usados && _ent.usados.has(e.id) ? '<span class="gh-antes" title="Lo usó algún cliente en un ciclo anterior; hoy nadie lo tiene">Usado antes</span>' : ''}
      </div>
    </div>
    ${entHtmlDuplicado(e)}${_ent.filtros.uso === 'ingles' && window.grHtmlSugerencia ? grHtmlSugerencia(e) : ''}
  </article>`;
}
window.ghVer = (id) => { const e = (_ent.ejercicios || []).find(x => x.id === id); if (e) videoGrande({ yt: e.video_fuente === 'youtube' ? e.video_ref : '', path: e.video_fuente === 'archivo' ? e.video_path : '', titulo: entNombres(e).grande }); };

// La galería usa esta tarjeta; «+ Añadir» a una rutina sigue con la suya.
const _ghTarjetaVieja = entTarjetaEjercicio;
// eslint-disable-next-line no-func-assign
entTarjetaEjercicio = (e, opts = {}) => (opts.agregar ? _ghTarjetaVieja(e, opts) : ghTarjeta(e));

// «Está bien»: confirma el video sin salir de la lista. La tarjeta se queda en
// su lugar, con «Deshacer», hasta que cambias de pestaña o de filtro.
async function ghMarcar(id, valor) {
  const { error } = await sb.from('ejercicios').update({ video_elegido_at: valor, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) { toastError(/video_elegido_at/.test(error.message || '') ? 'Falta la columna video_elegido_at en Supabase' : 'No se guardó. Inténtalo otra vez.'); return false; }
  const e = (_ent.ejercicios || []).find(x => x.id === id); if (e) e.video_elegido_at = valor;
  return true;
}
window.ghBien = async (id, b) => {
  const t = b.closest('[data-gh-ej]'); b.disabled = true; b.textContent = 'Guardando…';
  if (!await ghMarcar(id, new Date().toISOString())) { b.disabled = false; b.textContent = 'Está bien'; return; }
  t.dataset.ghEstado = 'elegido'; const x = t.querySelector('[data-gh-txt]'); x.className = 'gh-e gh-ok'; x.textContent = '✓ Video revisado';
  b.outerHTML = `<button type="button" class="gh-l" data-gh-deshacer onclick="ghDeshacer('${id}', this)">Deshacer</button>`;
  ghResumenPintar();
};
window.ghDeshacer = async (id, b) => { b.disabled = true; if (await ghMarcar(id, null)) { const e = _ent.ejercicios.find(x => x.id === id), t = b.closest('[data-gh-ej]'); t.outerHTML = ghTarjeta(e); ghResumenPintar(); } else b.disabled = false; };

// ── Arriba: cómo van los videos, y las pestañas ──────────────────────────
window.ghIr = (uso, video = '') => {
  _ent.filtros.uso = uso; _ent.filtros.video = video;
  document.querySelectorAll('select[data-sel="video"]').forEach(s => { s.value = video; });
  entRepintarGaleria();
};
function ghResumen() {
  const c = entNivelesCuenta();
  if (!c.clientes) return '';
  const f = _ent.filtros, todos = c[''].n, listos = todos - c.decidir.n, faltan = c.decidir.n;
  const es = (u, v = '') => (f.uso || '') === u && (f.video || '') === v;
  const rotos = window.entYtProblema ? (_ent.ejercicios || []).filter(entYtProblema).length : 0;
  const nuevos = ghPorAgregar().length;
  const tab = (u, t, n, v = '', at = '') => ({ t, n, on: es(u, v), fn: `ghIr('${u}','${v}')`, attrs: `data-nivel="${u}" ${at}` });
  const fila = (u, t, dice, accion, extra = '') => `<div class="gh-fila"><span><b>${t}</b> <span>${dice}</span></span><button type="button" class="gh-l" data-nivel="${u}" onclick="ghIr('${u}')" ${extra}>${accion}</button></div>`;
  const s = (n, a, b) => (n === 1 ? a : b);
  const otras = [
    c.fbHoy ? fila('fb-hoy', c.fbHoy.n, `en uso por revisar contra Functional Bodybuilding${c.fbHoy.rev ? `; ${c.fbHoy.rev} ya ${s(c.fbHoy.rev, 'revisado', 'revisados')}` : ''}`, 'Comparar') : '',
    c.fbAnalisis ? fila('fb-analisis', c.fbAnalisis.n, `sin uso por revisar contra Functional Bodybuilding${c.fbAnalisis.rev ? `; ${c.fbAnalisis.rev} ya ${s(c.fbAnalisis.rev, 'revisado', 'revisados')}` : ''}${c.fbAnalisis.exactos ? `; ${c.fbAnalisis.exactos} con el mismo nombre` : ''}`, 'Comparar') : '',
    c.ingles ? fila('ingles', c.ingles.n, s(c.ingles.n, 'ejercicio sin nombre en inglés', 'ejercicios sin nombre en inglés'), 'Ponerlo') : '',
    c.fichas ? fila('fichas', c.fichas.n, s(c.fichas.n, 'ejercicio con la ficha incompleta', 'ejercicios con la ficha incompleta'), 'Completar') : '',
    c.duplicados ? fila('duplicados', c.duplicados.n, s(c.duplicados.n, 'duplicado para decidir', 'duplicados para decidir'), 'Decidir') : '',
    c.repetidos ? fila('repetidos', c.repetidos.n, s(c.repetidos.n, 'grupo de repetidos', 'grupos de repetidos'), 'Elegir') : '',
  ].join('');
  return `${f.uso === 'faltan' ? '' : `<section class="se gh-res" data-seleccion><div class="se-s gh-2">
      <div class="gh-i">${hjAro(todos ? listos / todos : 1, faltan ? '#1F1F1F' : '#46965A', `${todos ? Math.floor(listos / todos * 100) : 100} %`, 92, 9, 21)}
        <div><h4>${faltan ? `Te ${s(faltan, 'falta', 'faltan')} ${faltan} por revisar` : 'Todos los videos están listos'}</h4>
          <p><b>${listos} de ${todos}</b> listos: <button type="button" class="gh-l" onclick="ghIr('clientes')">${c.clientes.n} en uso hoy</button> y <button type="button" class="gh-l" data-nivel="elegidos" onclick="ghIr('elegidos')">${c.elegidos.n} que elegiste tú</button></p>
          ${faltan ? `<button type="button" class="gh-b" data-sel-revisar onclick="entRevisarDecidir()">Revisar ${faltan === 1 ? 'el que falta' : `los ${faltan}, uno a uno`}</button>` : ''}</div></div>
      ${otras ? `<div class="gh-otras" data-niveles-revision><h5>También puedes mejorar</h5>${otras}</div>` : ''}
    </div></section>`}
    ${hjTabs([
      tab('', 'Todos', todos), tab('decidir', 'Falta revisar', faltan), tab('listos', 'Listos', listos), tab('clientes', 'En uso hoy', c.clientes.n),
      c.antes ? tab('antes', 'Usados antes', c.antes.n) : null, c.analisis ? tab('analisis', 'Sin uso hoy', c.analisis.n) : null,
      c[''].sin ? tab('', 'Sin video', c[''].sin, 'sin') : null, rotos ? tab('', 'No se ven en la app', rotos, 'yt') : null,
      nuevos ? tab('faltan', 'Por agregar', nuevos) : null,
    ], 'data-niveles')}`;
}
const _ghNiveles = entNivelesResumen;
// eslint-disable-next-line no-func-assign
entNivelesResumen = (compacto = false) => (compacto ? _ghNiveles(true) : ghResumen());
function ghResumenPintar() { const n = document.getElementById('flt-niveles'); if (n) n.innerHTML = ghResumen(); }

// ── Los filtros, en un renglón ───────────────────────────────────────────
const _ghBarra = entBarraFiltros;
// eslint-disable-next-line no-func-assign
entBarraFiltros = (prefijo = 'flt') => {
  if (prefijo !== 'flt') return _ghBarra(prefijo);
  const f = _ent.filtros, mus = (_ent.musculos || []).map(m => [m.slug, m.corto]);
  return `<div class="hj gh" data-gh><div id="flt-niveles">${ghResumen()}</div>
    <div class="gh-fil" data-gh-filtros ${f.uso === 'faltan' ? 'hidden' : ''}>
      <input id="flt-q" type="search" placeholder="Buscar por nombre" aria-label="Buscar por nombre" value="${escapeHtml(f.q || '')}" oninput="entSetFiltro('q', this.value)">
      ${entMulti('tipo', ENT_TIPOS, 'Tipo')}${entMulti('segmento', ENT_SEGMENTOS, 'Segmento')}${entMulti('patron', ENT_PATRONES, 'Patrón')}${entMulti('musculo', mus, 'Músculo')}${entMulti('equipo', ENT_EQUIPO, 'Equipo')}
      <select data-sel="video" aria-label="Video" onchange="entSetFiltro('video', this.value)">${entOpciones([['sin', 'Sin video'], ['con', 'Con video'], ['yt', 'Con problemas en YouTube']], f.video || '', 'Con y sin video')}</select>
      <span id="flt-count" class="gh-cuenta"></span><button type="button" class="gh-l" data-gh-limpiar onclick="entLimpiarFiltros()">Limpiar</button>
    </div></div>`;
};

// ── La vista completa ────────────────────────────────────────────────────
// eslint-disable-next-line no-func-assign
entVistaEjercicios = async function () {
  const body = $('#ent-body'); if (!body) return;
  await entDb.ejercicios();
  if (window.entYtCargar) await entYtCargar().catch(() => {});
  await entDb.niveles();
  if (window.grCargarDiccionario && !_gr.listo) grCargarDiccionario().then(ok => { if (ok && document.getElementById('flt-lista')) entVistaEjercicios(); });
  if (window.fbCargar && !_fb.lista) fbCargar().then(l => { if (l.length && document.getElementById('flt-lista')) entRepintarGaleria(); });
  const h = (fn, t, dice, at = '') => `<button type="button" class="gh-l" onclick="${fn}" title="${dice}" ${at}>${t}</button>`;
  body.innerHTML = `${window.aeuCajaHTML ? aeuCajaHTML() : ''}
    <div class="hj gh gh-h">
      <button type="button" class="gh-b" data-crear-ejercicio onclick="enAbrir('galeria')" title="Buscas su video, la IA llena la ficha y tú la revisas antes de crearlo">+ Crear ejercicio con IA</button>
      ${h('entEditarEjercicio()', '+ Crear a mano', 'Llenas tú toda la ficha')}
      <span class="gh-raya"></span>
      ${h('entRevisarVideos()', 'Revisar videos uno a uno', 'Recorre los ejercicios filtrados, con sus propuestas de video')}
      ${h('entRevisarFotos()', 'Revisar fotos', 'La foto que ve tu cliente en cada ejercicio', 'data-revisar-fotos-btn')}
      ${h('entYtAbrir()', 'Revisar YouTube', 'Encuentra los videos que YouTube no deja ver en la app', 'data-revisar-youtube')}
      ${h('entReporteSinVideo()', 'Sin video por cliente', 'Qué clientes tienen hoy ejercicios sin video', 'data-reporte-sin-video')}
      ${h('entReporteSinHistorial()', 'Sin historial por cliente', 'Qué ejercicios de hoy salen sin «última vez», y por qué', 'data-reporte-sin-historial')}
    </div>
    ${entBarraFiltros('flt')}<div id="flt-lista" class="hj gh"></div>`;
  if (window.aeuPintar) aeuPintar();
  await entPintarListaGaleria();
};
const _ghLista = entPintarListaGaleria;
// eslint-disable-next-line no-func-assign
entPintarListaGaleria = async function () {
  const fil = document.querySelector('[data-gh-filtros]'), falta = _ent.filtros.uso === 'faltan';
  if (fil) fil.hidden = falta;
  if (!falta) return _ghLista();
  _ent.seqGal = (_ent.seqGal || 0) + 1;
  ghResumenPintar(); await ghArchivados(); ghFaltanPintar();
};

// ── «Por agregar»: lo de Functional Bodybuilding que no tienes ───────────
const ghFrase = (t) => [...new Set(fbTokens(t))].sort().join(' ');
const ghNombres = (e) => [...new Set([typeof grIngles === 'function' ? grIngles(e) : '', e.alias, e.nombre].filter(Boolean))];
function ghMios() {
  const l = _ent.ejercicios || [];
  if (_gh.mios && _gh.mios.l === l && _gh.mios.n === l.length) return _gh.mios;
  const frases = new Set(), refs = new Set(), toks = [];
  l.forEach(e => { if (e.video_fuente === 'youtube' && e.video_ref) refs.add(e.video_ref); ghNombres(e).forEach(n => { frases.add(ghFrase(n)); const k = fbTokens(n); if (k.length) toks.push([n, k, ghBase(k)]); }); });
  return (_gh.mios = { l, n: l.length, frases, refs, toks });
}
const ghLoTengo = (ref, en) => { const m = ghMios(); return m.refs.has(ref) || m.frases.has(ghFrase(en)); };
function ghPorAgregar() {
  if (typeof fbTokens !== 'function') return [];
  return GH_FALTAN.flatMap(([g, l]) => l.filter(x => !ghLoTengo(x[0], x[1])).map(x => ({ ref: x[0], en: x[1], es: x[2], tipo: x[3], grupo: g })));
}
window.ghPorAgregar = ghPorAgregar;
// El más parecido de los tuyos, si lo hay: el mismo movimiento con otra
// posición o implemento (rotación externa en polea ↔ boca abajo), o casi el
// mismo nombre. Una parada de manos no es variante de una flexión.
const GH_MODO = new Set('dumbbell barbell kettlebell cable banded band ring rings bench incline decline single arm leg dual double alternating half tall kneeling standing seated prone supine side lying elevated feet foot heel toe goblet weighted bodyweight hold isometric negative strict deficit assisted hand supported shoulder elbow knee bent narrow wide close grip contralateral ipsilateral'.split(' '));
const GH_PROPIAS = ['handstand', 'pike', 'nordic', 'copenhagen'];
const ghBase = (k) => [...new Set(k.filter(w => !GH_MODO.has(w)))].sort().join(' ');
function ghParecido(en) {
  const k = fbTokens(en), base = ghBase(k); let p = 0, q = '';
  ghMios().toks.forEach(([n, kk, b]) => {
    if (GH_PROPIAS.some(w => k.includes(w) !== kk.includes(w))) return;
    const x = fbParecido(k, kk) + (base && base === b ? 1 : 0); if (x > p) { p = x; q = n; }
  });
  return p >= 0.6 ? q : '';
}
// Las archivadas de la librería: si está ahí, se trae con su ficha ya hecha.
async function ghArchivados() {
  if (_gh.arch) return;
  const out = [];
  for (let i = 0; i < 6; i++) { const { data, error } = await sb.from('ejercicios').select('id, nombre, alias').eq('archivado', true).order('id').range(i * 1000, i * 1000 + 999); if (error) return; out.push(...(data || [])); if (!data || data.length < 1000) break; }
  _gh.arch = new Map(); out.forEach(e => [e.alias, e.nombre].filter(Boolean).forEach(n => { const f = ghFrase(n); if (f && !_gh.arch.has(f)) _gh.arch.set(f, e.id); }));
}
const ghNoEs = /#|\?|!|\||\bday\b|week|workout|podcast|episode|how to|minute|challenge|\bwhy\b|review|\bmy\b|\byour?\b|coaches|breakdown|demo|explanation|tips|setup|\bvs\b|\bcopy\b/i;
function ghFaltanLista() {
  const q = fbTokens(_gh.q);
  if (q.length) {
    const ya = new Set(), out = [];
    for (const v of (_fb.lista || [])) {
      if (ghNoEs.test(v.t) || !q.every(w => v.k.some(x => x.startsWith(w))) || ghLoTengo(v.id, v.t)) continue;
      const f = ghFrase(v.t); if (ya.has(f)) continue; ya.add(f); out.push({ ref: v.id, en: v.t, es: '', tipo: '', grupo: 'En todo el canal' }); if (out.length >= 60) break;
    }
    return out.map(x => ({ ...x, de: ghParecido(x.en) }));
  }
  return ghPorAgregar().map(x => ({ ...x, de: ghParecido(x.en) })).filter(x => (!_gh.grupo || x.grupo === _gh.grupo) && (!_gh.tipo || (_gh.tipo === 'nuevo') === !x.de));
}
function ghFaltanPintar() {
  const caja = document.getElementById('flt-lista'); if (!caja) return;
  const todos = ghPorAgregar(), grupos = [...new Set(todos.map(x => x.grupo))];
  if (_gh.grupo && !grupos.includes(_gh.grupo)) _gh.grupo = '';
  if (!caja.querySelector('[data-gh-faltan]')) caja.innerHTML = `<div data-gh-faltan>
      <p class="hj-msj gh-msj"><b>Ejercicios de Functional Bodybuilding que no están en tu galería.</b> <span>Mira el video y agrega los que te sirvan. Nada se agrega solo.</span></p>
      <div class="gh-fil"><input type="search" data-gh-q placeholder="Buscar en todo el canal, en inglés" aria-label="Buscar en todo el canal" oninput="ghBuscar(this.value)">
        <select data-gh-grupo aria-label="Grupo" onchange="ghGrupo(this.value)"></select><span class="se-fil" data-gh-tipos></span></div>
      <div data-gh-res></div></div>`;
  caja.querySelector('[data-gh-grupo]').innerHTML = `<option value="">Todos los grupos</option>${grupos.map(g => `<option ${g === _gh.grupo ? 'selected' : ''}>${g}</option>`).join('')}`;
  caja.querySelector('[data-gh-tipos]').innerHTML = [['', 'Todos'], ['nuevo', 'Nuevos'], ['var', 'Variantes de lo que tienes']].map(([k, t]) => `<button type="button" class="${_gh.tipo === k ? 'on' : ''}" data-gh-tipo="${k}" onclick="ghTipo('${k}')">${t}</button>`).join('');
  const l = ghFaltanLista(), porG = new Map(); l.forEach(x => { if (!porG.has(x.grupo)) porG.set(x.grupo, []); porG.get(x.grupo).push(x); });
  caja.querySelector('[data-gh-res]').innerHTML = l.length ? [...porG].map(([g, xs]) => `<h5 class="gh-g">${g} <i>${xs.length}${g === 'En todo el canal' && xs.length === 60 ? ' o más' : ''}</i></h5><div class="gh-n">${xs.map(ghNuevaTarjeta).join('')}</div>`).join('')
    : `<p class="hj-nada">${_gh.q ? 'No encontré uno que no tengas ya. Prueba otra palabra en inglés.' : 'Ya tienes todos los de este grupo.'}</p>`;
}
const ghNuevaTarjeta = (x) => `<article class="gh-t" data-gh-nuevo="${x.ref}">
    <button type="button" class="gh-f" onclick="ghVerNuevo('${x.ref}')" aria-label="Ver el video de ${escapeHtml(x.en)}"><img src="https://i.ytimg.com/vi/${x.ref}/mqdefault.jpg" alt="" loading="lazy"><i aria-hidden="true">▶</i></button>
    <div class="gh-m"><h5>${escapeHtml(x.en)}</h5>${x.es ? `<p class="gh-es">${escapeHtml(x.es)}</p>` : ''}
      <p class="gh-d">${x.de ? `Variante de <b>${escapeHtml(x.de)}</b>, que ya tienes` : '<b class="gh-nuevo">Nuevo</b> en tu galería'}</p>
      <div class="gh-a"><button type="button" class="gh-b" data-gh-agregar onclick="ghAgregar('${x.ref}', this)">Agregar</button></div></div></article>`;
const ghNuevo = (ref) => { const x = ghPorAgregar().find(y => y.ref === ref); if (x) return x; const v = (_fb.lista || []).find(y => y.id === ref); return v && { ref, en: v.t, es: '', tipo: '' }; };
window.ghVerNuevo = (ref) => { const x = ghNuevo(ref); videoGrande({ yt: ref, titulo: x ? x.en : '' }); };
window.ghGrupo = (g) => { _gh.grupo = g; ghFaltanPintar(); };
window.ghTipo = (t) => { _gh.tipo = t; ghFaltanPintar(); };
window.ghBuscar = (q) => { _gh.q = q; clearTimeout(_gh.t); _gh.t = setTimeout(ghFaltanPintar, 180); };
// Si la ficha está archivada, vuelve con este video. Si no existe, se abre
// «Crear ejercicio» con el nombre y el video puestos: tú revisas y creas.
window.ghAgregar = async (ref, b) => {
  const x = ghNuevo(ref); if (!x) return;
  const arch = _gh.arch && _gh.arch.get(ghFrase(x.en)), url = `https://www.youtube.com/watch?v=${ref}`;
  if (arch) {
    b.disabled = true; b.textContent = 'Agregando…';
    const ahora = new Date().toISOString();
    const { error } = await sb.from('ejercicios').update({ archivado: false, video_fuente: 'youtube', video_url: url, video_ref: ref, video_elegido_at: ahora, updated_at: ahora }).eq('id', arch);
    if (error) { b.disabled = false; b.textContent = 'Agregar'; return toastError('No se agregó. Inténtalo otra vez.'); }
    _gh.arch = null; await entDb.ejercicios(true); toast(`«${x.en}» ya está en tu galería, con su ficha`);
    return entPintarListaGaleria();
  }
  enAbrir('galeria', x.en);
  _en.nombres = { es: x.es || null, en: x.en }; _en.videos = [{ ref, url, titulo: x.en, canal: 'Functional Bodybuilding' }];
  const t = document.getElementById('en-tipo'); if (t && x.tipo) t.value = x.tipo;
  enElegir(0); enLlenarFicha();
};

(() => {
  const s = document.createElement('style'); s.id = 'gh-css';
  const V = 'html body.estilo-p #view .gh';
  s.textContent = `
  .gh-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px 20px;margin:0 0 14px}.gh-raya{width:1px;height:22px;background:#D9D5CA}
  ${V} .gh-b{border:0!important;border-radius:99px!important;background:#1F1F1F!important;color:#fff!important;font:inherit;font-size:15px!important;font-weight:700!important;padding:8px 17px!important;min-height:38px;cursor:pointer;box-shadow:none!important}${V} .gh-b:hover{background:#000!important}${V} .gh-b:disabled{opacity:.6;cursor:default}
  ${V} .gh-l{border:0!important;background:none!important;box-shadow:none!important;padding:5px 0!important;min-height:0;font:inherit;font-size:15px!important;font-weight:600!important;color:#2F6CC4!important;cursor:pointer;text-align:left}${V} .gh-l:hover{text-decoration:underline;text-underline-offset:3px}
  .gh-res{margin-bottom:18px}.gh-2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:20px 44px;align-items:center}.gh-2>*+*{border-left:1px solid #DEDACF;padding-left:36px}
  .gh-i{display:flex;gap:22px;align-items:center}.gh-i svg{flex:none}${V} .gh-i h4{font-size:23px!important;font-weight:800!important;letter-spacing:-.02em;margin:0 0 2px;color:#1F1F1F}.gh-i p{margin:0 0 10px;font-size:15.5px;color:#55534E}
  ${V} .gh-otras h5{font-size:15.5px!important;font-weight:800!important;margin:0 0 4px}.gh-fila{display:flex;justify-content:space-between;align-items:baseline;gap:18px;padding:4px 0;font-size:15.5px;color:#55534E}.gh-fila+.gh-fila{border-top:1px solid rgba(31,31,31,.08)}.gh-fila b{color:#1F1F1F;font-weight:800;font-variant-numeric:tabular-nums}
  .gh-fil{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 16px}.gh-fil[hidden]{display:none}
  ${V} .gh-fil input[type=search]{flex:1 1 220px;max-width:330px;height:40px;border:0!important;background:#EAE7DF!important;border-radius:12px!important;padding:0 14px!important;font:inherit;font-size:15px!important;color:#1F1F1F;box-shadow:none!important}${V} .gh-fil input[type=search]:focus{background:#fff!important;box-shadow:0 0 0 2px #1F1F1F!important}
  ${V} .gh-fil .ent-multi{flex:0 0 auto}${V} .gh-fil .ent-multi>summary,${V} .gh-fil>select{height:40px;box-sizing:border-box;border:1px solid rgba(31,31,31,.2)!important;background-color:#fff!important;border-radius:99px!important;padding:0 14px!important;font-size:15px!important;font-weight:600!important;color:#1F1F1F!important;width:auto;gap:8px;display:flex;align-items:center;cursor:pointer;box-shadow:none!important}
  ${V} .gh-fil .ent-multi>summary{padding-right:32px!important;position:relative}${V} .gh-fil .ent-multi>summary::after{position:absolute;right:15px}${V} .gh-fil input::placeholder{color:#6E6A63;opacity:1}
  ${V} .gh-fil>select{padding-right:32px!important;field-sizing:content}${V} .gh-fil .ent-multi>summary.ent-multi-on{border-color:#1F1F1F!important;box-shadow:inset 0 0 0 1px #1F1F1F!important}
  ${V} .gh-fil .ent-multi-panel{min-width:230px;border-radius:14px}.gh-cuenta{margin-left:6px;font-size:15px;color:#55534E;font-variant-numeric:tabular-nums}.gh-fil .se-fil{margin:0 0 0 10px}
  #flt-lista .grid,.gh-n{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(400px,1fr))!important;gap:14px!important}
  .gh-t{display:grid;grid-template-columns:148px minmax(0,1fr);gap:4px 16px;background:#fff;border:1px solid rgba(31,31,31,.07);border-radius:18px;padding:14px;color:#1F1F1F;font-size:15px;line-height:1.35;align-content:start}
  .gh-t>*:nth-child(n+3){grid-column:1/-1}
  .gh-f{position:relative;display:grid;place-items:center;width:148px;aspect-ratio:4/3;border:0;border-radius:12px;overflow:hidden;background:#EAE7DF;padding:0;cursor:pointer;color:#55534E;font:600 14px Figtree,sans-serif;align-self:start}.gh-f:disabled{cursor:default}.gh-f img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .gh-f i{position:absolute;inset:0;margin:auto;width:36px;height:36px;border-radius:99px;background:rgba(31,31,31,.72);color:#fff;font-style:normal;font-size:13px;display:grid;place-items:center;padding-left:3px;transition:transform .16s cubic-bezier(.2,.8,.2,1)}.gh-f:hover i{transform:scale(1.14)}
  .gh-m{min-width:0;display:flex;flex-direction:column;align-items:flex-start}${V} .gh-m h5{font-size:16.5px!important;font-weight:800!important;line-height:1.22;margin:0;letter-spacing:-.01em;color:#1F1F1F}
  .gh-m p{margin:0}.gh-es{color:#55534E}.gh-e{font-weight:700;margin:6px 0 1px!important}.gh-ok{color:#2F7A43}.gh-falta{color:#A24F0E}.gh-mal{color:#B2402B}.gh-d{color:#55534E;margin-top:3px!important}.gh-d b{color:#1F1F1F;font-weight:600}.gh-d .gh-nuevo{color:#2F7A43;font-weight:700}
  .gh-a{display:flex;flex-wrap:wrap;align-items:center;gap:2px 16px;margin-top:auto;padding-top:8px}${V} .gh-a .gh-b{min-height:34px;padding:5px 15px!important}.gh-antes{color:#6E6A63}
  ${V} .gh-g{font-size:19px!important;font-weight:800!important;letter-spacing:-.01em;margin:26px 0 10px}${V} .gh-g:first-child{margin-top:4px}.gh-g i{font-style:normal;font-weight:600;color:#6E6A63}.gh-msj{margin:0 0 16px}
  @media (max-width:1000px){.gh-2{grid-template-columns:1fr}.gh-2>*+*{border-left:0;padding-left:0;border-top:1px solid #DEDACF;padding-top:14px}}
  @media (max-width:760px){#flt-lista .grid,.gh-n{grid-template-columns:minmax(0,1fr)!important}.gh-t{grid-template-columns:112px minmax(0,1fr);gap:4px 12px;padding:12px}.gh-f{width:112px}.gh .hj-tb{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.gh .hj-tb button{flex:none}.gh-raya{display:none}.gh-fila{align-items:center}${V} .gh-fila .gh-l{flex:none}${V} .gh-fil input[type=search]{max-width:none;flex-basis:100%}.gh-fil .se-fil{margin:0}}
  @media (prefers-reduced-motion:reduce){.gh-f i{transition:none}.gh-f:hover i{transform:none}}`;
  document.head.append(s);
})();
