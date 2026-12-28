// =====================================================
// CRM EntrenaConMétodo · BANDEJA DEL COACH
// =====================================================
// Todo lo que tus clientes hacen en la app, en UN sitio y ordenado, para
// saber cómo va el día a día sin abrir ficha por ficha:
//
//   1. NECESITA TU ATENCIÓN — lo que pide que hagas algo: una nota que te
//      dejaron, un entreno saltado, una medida nueva, alguien que lleva días
//      sin registrar, proteína corta la semana entera, un ejercicio que no se
//      mueve, tres sesiones seguidas al límite. Cada cosa se marca «Listo» y
//      desaparece.
//   2. PARA FELICITAR — récords, semanas cumplidas. Lo que se le dice.
//   3. DÍA A DÍA — los últimos 7 días, cliente por cliente: qué entrenó, cómo
//      se sintió, cuánto comió frente a su meta, su cardio, sus medidas, sus
//      notas. Una fila por cliente y día; tocarla abre su ficha.
//
// Todo sale de lo que ya se guarda (sesiones, series, notas, mediciones,
// actividades, y la comida del mealtracker). Nada se escribe salvo marcar
// una nota como leída.
//
// ─── CÓMO SE INSTALA ────────────────────────────────────────────────
// Como entrenamiento.js: se auto-registra (ruta + botón en la barra). En
// index.html, una línea DESPUÉS de entrenamiento.js:
//     <script src="/bandeja.js"></script>
// Necesita carga/migracion-bandeja.sql para las notas; sin ella funciona con
// todo lo demás.
// =====================================================

const BDJ_DIAS_VISTA = 7;          // el «día a día» enseña una semana
const BDJ_DIAS_DATOS = 14;         // lo que se lee (para comparar semanas)
const BDJ_DIAS_SERIES = 56;
const BDJ_DIAS_NOTAS = 30;         // notas: pendientes y listas de un mes        // para el estancamiento: ocho semanas
const BDJ_CLAVE_VISTOS = 'bdj:vistos:v1';

const _bdj = { filtro: 'todo', datos: null, cargando: null, cargadoEn: 0, sel: null, casos: [], borrador: {}, cuentas: {} };

// ── El video del ejercicio del que te escribió ──────────────────────────
// En «Mensajes por responder», si el mensaje es de un ejercicio, su preview
// (la misma foto que ve el cliente en la app). Al tocarla se reproduce ahí
// mismo, sin salir de la Bandeja.
function bdjVideoDe(e) {
  if (!e) return null;
  const yt = e.video_fuente === 'youtube' && e.video_ref ? String(e.video_ref) : null;
  const mini = typeof entMiniatura === 'function' ? entMiniatura(e) : (yt ? `https://i.ytimg.com/vi/${yt}/mqdefault.jpg` : null);
  if (!yt && !mini) return null;
  return { yt, mini, inicio: Number(e.video_inicio_seg) > 0 ? Math.round(Number(e.video_inicio_seg)) : 0 };
}
function bdjVideoHTML(a) {
  const v = a.video;
  const play = v.yt ? `bdjVerVideo(this, '${escapeHtml(v.yt)}', ${v.inicio})`
    : (a.ejercicio_id && typeof entVideoRapido === 'function' ? `entVideoRapido('${a.ejercicio_id}')` : '');
  return `
    <div class="mt-2" data-bdj-video onclick="event.stopPropagation()" style="cursor:default">
      <button type="button" class="relative block rounded-lg overflow-hidden" style="width:168px;aspect-ratio:16/9;background:#E9E7E1" ${play ? `onclick="${play}"` : ''}
              title="Ver el video${a.ejercicio ? ` de ${escapeHtml(a.ejercicio)}` : ''}" aria-label="Ver el video del ejercicio">
        ${v.mini ? `<img src="${escapeHtml(v.mini)}" class="w-full h-full object-cover" alt="" loading="lazy" onerror="this.remove()">` : ''}
        <span class="absolute inset-0 flex items-center justify-center">
          <span class="flex items-center justify-center" style="width:34px;height:34px;border-radius:99px;background:rgba(31,31,31,.72)">
            <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true"><path d="M1 1.2v11.6c0 .6.7 1 1.2.6l9-5.8c.5-.3.5-1 0-1.3l-9-5.8C1.7.2 1 .6 1 1.2z" fill="#fff"/></svg>
          </span>
        </span>
      </button>
    </div>`;
}
window.bdjVerVideo = (btn, ref, inicio) => {
  const caja = btn.closest('[data-bdj-video]');
  if (!caja) return;
  caja.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(ref)}?autoplay=1&rel=0&playsinline=1${inicio ? `&start=${inicio}` : ''}"
    class="rounded-lg" style="width:min(360px,100%);aspect-ratio:16/9;border:0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen data-bdj-video-play></iframe>`;
};
// Mensaje = lo que el cliente te ESCRIBIÓ (una nota en la app o al terminar un
// entreno). Solo eso cuenta como pendiente en el número de la Bandeja: los
// avisos (medidas, entrenos saltados, comida, estancados…) y las victorias
// son para revisar, no mensajes por responder.
const bdjEsMensaje = (a) => /^(nota|cierre):/.test(String(a && a.id));
// Lo que el cliente REGISTRÓ en su app: peso, composición (medición) y fotos
// de progreso. También llega a la Bandeja y suma en su número.
const bdjEsRegistro = (a) => /^(medida|registro|fotos):/.test(String(a && a.id));

// ─── Utilidades de fecha (en local, como todo el CRM) ────────────────
function bdjSumarDias(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
function bdjDiasEntre(a, b) {
  return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
}
const bdjNum = (n, dec = 0) => Number(n).toLocaleString('es-CO', { maximumFractionDigits: dec });
const bdjFecha = (ymd) => new Date(ymd + 'T00:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

// Lo que te escriben va primero; después lo que pide actuar; al final los
// patrones que conviene mirar con calma.
// Los eventos del calendario que el cliente REGISTRA (tipo del evento → cómo
// se cuenta en la bandeja). `medicion` es el tipo viejo, antes de separarlos.
const BDJ_REGISTRO = {
  medidas:  { icono: '📏', titulo: 'Hizo su medición corporal', corto: 'Medición corporal', detalle: 'pídele los números si no te los mandó' },
  medicion: { icono: '📏', titulo: 'Hizo su medición', corto: 'Medición', detalle: null },
  peso:     { icono: '⚖️', titulo: 'Se pesó', corto: 'Peso', detalle: null },
  fotos:    { icono: '📸', titulo: 'Envió su registro fotográfico', corto: 'Fotos', detalle: 'míralas en tu WhatsApp' },
};

const BDJ_POSE = { frente: 'De frente', lado: 'De lado', espalda: 'De espalda', otra: 'Otra pose' };

const BDJ_PRIORIDAD = { nota: 0, cierre: 0, salto: 1, medida: 1, rpe: 2, sinentreno: 2, sincomida: 3, prot: 3, estanc: 4 };

// ═════════════════════════════════════════════════════════════════════
// LA LÓGICA  ·  pura: recibe datos, devuelve la bandeja. Sin DOM ni red.
// (pruebas/bandeja.mjs la prueba tal cual)
// ═════════════════════════════════════════════════════════════════════
//
// d = { hoy, clientes, fases, rutinas, sesiones, series, notas, mediciones,
//       actividades, comida: { [cliente_id]: { last_active, recent_days } },
//       lecturas: (sesiones, series) => entLecturasDatos(...) }
function bdjArmar(d) {
  const hoy = d.hoy;
  const desdeVista = bdjSumarDias(hoy, -(BDJ_DIAS_VISTA - 1));
  const clientes = (d.clientes || []).filter(c => (c.estado || 'activo') === 'activo');
  const nombreDe = Object.fromEntries((d.clientes || []).map(c => [c.id, c.nombre]));
  const rutinaDe = Object.fromEntries((d.rutinas || []).map(r => [r.id, r.nombre]));
  const deCliente = (lista, id) => (lista || []).filter(x => x.cliente_id === id);

  const atencion = [];
  const felicitar = [];
  const notasListas = [];   // las que ya marcaste «Listo»: se guardan aparte
  const add = (lista, item) => lista.push({ ...item, cliente: nombreDe[item.cliente_id] || 'Cliente' });

  // Sesiones que cuentan: las del cliente (lo importado de Trainerize no es
  // actividad nueva).
  const sesiones = (d.sesiones || []).filter(s => (s.origen || 'cliente') === 'cliente');

  // ── 1. Notas que te dejó en la app ──
  (d.notas || []).forEach(n => {
    add(n.leida_en ? notasListas : atencion, {
      id: `nota:${n.id}`, tipo: 'nota', cliente_id: n.cliente_id, fecha: n.fecha || String(n.created_at || '').slice(0, 10),
      icono: '💬', titulo: `Te escribió${n.rutina_id && rutinaDe[n.rutina_id] ? ` sobre ${rutinaDe[n.rutina_id]}` : ''}`,
      detalle: n.texto, nota_id: n.id, ejercicio: n.ejercicio_nombre || null, listo_en: n.leida_en || null,
      video: n.ejercicio_video || null, ejercicio_id: n.ejercicio_id || null,
      // Para responder desde aquí, en la conversación de ese ejercicio.
      responder: n.ejercicio_id ? { cliente_id: n.cliente_id, ejercicio_id: n.ejercicio_id, rutina_id: n.rutina_id || '', rutina_ejercicio_id: n.rutina_ejercicio_id || '' } : null,
    });
  });

  sesiones.forEach(s => {
    if (s.fecha < bdjSumarDias(hoy, -6)) return;
    const rutina = rutinaDe[s.rutina_id] || 'su rutina';
    // ── 2. Entreno saltado ──
    if (s.estado === 'saltada') {
      add(atencion, {
        id: `salto:${s.id}`, tipo: 'salto', cliente_id: s.cliente_id, fecha: s.fecha,
        icono: '✕', titulo: `No pudo entrenar ${rutina}`,
        detalle: s.notas_cliente || 'No dejó motivo.',
      });
      return;
    }
    // ── 3. Nota al cerrar un entreno («me molestó el hombro») ──
    if (s.estado === 'completada' && s.notas_cliente && String(s.notas_cliente).trim()) {
      add(atencion, {
        id: `cierre:${s.id}`, tipo: 'nota', cliente_id: s.cliente_id, fecha: s.fecha,
        icono: '💬', titulo: `Al terminar ${rutina} te dijo`, detalle: s.notas_cliente,
      });
    }
    // ── Récords: para felicitar ──
    if (Array.isArray(s.records) && s.records.length) {
      add(felicitar, {
        id: `record:${s.id}`, tipo: 'record', cliente_id: s.cliente_id, fecha: s.fecha, icono: '🏆',
        titulo: s.records.length === 1 ? 'Batió un récord' : `Batió ${s.records.length} récords`,
        detalle: s.records.map(r => `${r.nombre || 'Ejercicio'} ${r.peso ? `${bdjNum(r.peso, 1)} ${r.unidad || 'kg'} × ${r.reps}` : `${r.reps} reps`}`).join(' · '),
      });
    }
  });

  // ── 4. Medida nueva que registró él ──
  const medsPorCliente = {};
  (d.mediciones || []).forEach(m => { (medsPorCliente[m.cliente_id] ||= []).push(m); });
  Object.values(medsPorCliente).forEach(l => l.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))));
  (d.mediciones || []).forEach(m => {
    if (m.origen !== 'cliente' || m.fecha < bdjSumarDias(hoy, -13)) return;
    const l = medsPorCliente[m.cliente_id];
    const prev = l[l.indexOf(m) - 1] || null;
    const dif = (a, b, u) => (a != null && b != null ? ` (${Number(a) - Number(b) > 0 ? '+' : ''}${bdjNum(Number(a) - Number(b), 1)} ${u})` : '');
    add(atencion, {
      id: `medida:${m.id}`, tipo: 'medida', cliente_id: m.cliente_id, fecha: m.fecha, icono: '📏',
      titulo: 'Registró su medida',
      detalle: [
        m.peso != null ? `${bdjNum(m.peso, 1)} kg${dif(m.peso, prev && prev.peso, 'kg')}` : null,
        m.grasa_pct != null ? `${bdjNum(m.grasa_pct, 1)}% grasa${dif(m.grasa_pct, prev && prev.grasa_pct, 'pts')}` : null,
      ].filter(Boolean).join(' · ') + ' — mira en Composición si la meta sigue vigente.',
    });
  });

  // ── 4b. Lo que le pusiste en el calendario y marcó hecho: medición
  //        corporal, peso, registro fotográfico ──
  (d.registros || []).forEach(r => {
    const tipo = r.eventos?.tipo;
    if (!BDJ_REGISTRO[tipo] || r.estado === 'saltado' || r.fecha < bdjSumarDias(hoy, -13)) return;
    const q = BDJ_REGISTRO[tipo];
    add(atencion, {
      id: `registro:${r.id}`, tipo: 'medida', cliente_id: r.cliente_id, fecha: r.fecha, icono: q.icono,
      titulo: q.titulo,
      detalle: [r.valor != null && tipo === 'peso' ? `${bdjNum(r.valor, 1)} kg` : null, r.nota ? `«${r.nota}»` : null, q.detalle]
        .filter(Boolean).join(' · '),
    });
  });

  // ── 4c. Fotos de progreso que subió desde su app: una entrada por
  //        cliente y día, con las poses (y el peso, si lo había registrado) ──
  const fotosDia = {};
  (d.fotos || []).forEach(f => {
    if (f.fecha < bdjSumarDias(hoy, -13)) return;
    (fotosDia[`${f.cliente_id}:${f.fecha}`] ||= []).push(f);
  });
  Object.entries(fotosDia).forEach(([k, l]) => {
    const [cliente_id, fecha] = [k.slice(0, k.lastIndexOf(':')), k.slice(k.lastIndexOf(':') + 1)];
    const poses = [...new Set(l.map(f => BDJ_POSE[f.pose] || f.pose))];
    const peso = l.find(f => f.peso_kg != null);
    add(atencion, {
      id: `fotos:${cliente_id}:${fecha}:${l.length}`, tipo: 'medida', cliente_id, fecha, icono: '📸',
      titulo: l.length > 1 ? `Subió ${l.length} fotos de progreso` : 'Subió una foto de progreso',
      detalle: [poses.join(' · '), peso ? `${bdjNum(peso.peso_kg, 1)} kg` : null].filter(Boolean).join(' · ') + ' — míralas en Composición.',
    });
  });

  // ── Avisó que va a estar fuera (lo marcó en su app): para que le escribas tú ──
  const activos = new Set(clientes.map(c => c.id));
  // Si pide pausar su plan (7 días o más), sale hasta que decidas, con lo que cambiaría.
  (d.ausencias || []).filter(a => a.origen === 'cliente' && (!a.vista_en || a.pausa === 'pendiente') && !a.anulada_en && activos.has(a.cliente_id)).forEach(a => {
    const cuando = String(a.updated_at || a.created_at || hoy).slice(0, 10);
    const motivo = typeof ausMotivo === 'function' ? ausMotivo(a.motivo) : a.motivo;
    const rango = typeof ausRango === 'function' ? ausRango(a) : `${a.desde} al ${a.hasta}`;
    if (a.pausa === 'pendiente') {
      const dias = Math.round((Date.parse(a.hasta + 'T12:00:00Z') - Date.parse(a.desde + 'T12:00:00Z')) / 864e5) + 1;
      add(atencion, {
        id: `aus:${a.id}:${cuando}`, tipo: 'nota', cliente_id: a.cliente_id, fecha: cuando,
        icono: typeof AUS_ICONO === 'string' ? AUS_ICONO : '', aus_id: a.id, pausa_id: a.id,
        titulo: `Pide pausar su plan · ${motivo} · ${dias} días`,
        detalle: `${rango}${a.nota ? ` · «${a.nota}»` : ''}.`,
      });
      return;
    }
    add(atencion, {
      id: `aus:${a.id}:${cuando}`, tipo: 'nota', cliente_id: a.cliente_id, fecha: cuando,
      icono: typeof AUS_ICONO === 'string' ? AUS_ICONO : '', aus_id: a.id, escribir: true,
      titulo: `Avisó que va a estar fuera · ${motivo}`,
      detalle: `${rango}${a.nota ? ` · «${a.nota}»` : ''}. Esos días no cuentan en su adherencia ni en las alertas.`,
    });
  });

  // ── Por cliente: lo que no es un evento suelto sino un patrón ──
  const semana = hoy.slice(0, 4) + '-' + bdjSemanaNum(hoy);
  clientes.forEach(c => {
    // Estuvo o está fuera (viaje, enfermedad…) en la última semana: sin
    // alertas de «no entrena» ni «no registra comida».
    const fuera = (d.ausencias || []).some(a => a.cliente_id === c.id && !a.anulada_en && a.hasta >= bdjSumarDias(hoy, -7) && a.desde <= hoy);
    // Bienestar: una de las tres bajó dos veces seguidas.
    const caida = typeof bienCaida === 'function' ? bienCaida((d.bienestar || []).filter(b => b.cliente_id === c.id).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))) : null;
    if (caida) {
      add(atencion, {
        id: `bien:${c.id}:${caida.fecha}:${caida.k}`, tipo: 'bienestar', cliente_id: c.id, fecha: caida.fecha,
        icono: typeof BIEN_ICONO === 'string' ? BIEN_ICONO : '', escribir: true,
        titulo: `${caida.frase}: ${caida.t.toLowerCase()} ${caida.vals.join(' → ')} de 5`,
        detalle: 'En sus últimos 3 check-ins de bienestar. Vale preguntarle cómo viene.',
      });
    }
    const suyas = deCliente(sesiones, c.id);
    const completadas = suyas.filter(s => s.estado === 'completada').sort((a, b) => b.fecha.localeCompare(a.fecha));
    const fase = (d.fases || []).find(f => f.cliente_id === c.id);

    // 5. Tres seguidas al límite
    const ult3 = completadas.slice(0, 3);
    if (ult3.length === 3 && ult3.every(s => Number(s.rpe) >= 9)) {
      add(atencion, {
        id: `rpe:${c.id}:${ult3[0].id}`, tipo: 'entreno', cliente_id: c.id, fecha: ult3[0].fecha, icono: '🔥',
        titulo: 'Tres entrenos seguidos al límite', detalle: `Esfuerzo ${ult3.map(s => s.rpe).join(', ')}/10. Sostenido, deja de ser intensidad y pasa a ser fatiga.`,
      });
    }

    // 6. Tiene rutina enviada y no entrenó en 7 días
    if (fase) {
      const ultima = completadas[0] ? completadas[0].fecha : null;
      const dias = ultima ? bdjDiasEntre(ultima, hoy) : null;
      if (!fuera && (dias == null ? (fase.fecha_inicio && bdjDiasEntre(fase.fecha_inicio, hoy) >= 7) : dias >= 7)) {
        add(atencion, {
          id: `sinentreno:${c.id}:${semana}`, tipo: 'entreno', cliente_id: c.id, fecha: hoy, icono: '⏸',
          titulo: dias == null ? 'Aún no completa ningún entreno en la app' : `Lleva ${dias} días sin registrar un entreno`,
          detalle: 'Puede que entrene y no lo marque, o que no esté entrenando. Vale preguntar antes de asumir.',
        });
      }
      // Semana cumplida: para felicitar
      const lunes = bdjLunes(hoy);
      const estaSemana = completadas.filter(s => s.fecha >= lunes).length;
      const plan = (fase.dias_semana || []).length;
      if (plan > 0 && estaSemana >= plan) {
        add(felicitar, {
          id: `semana:${c.id}:${semana}`, tipo: 'entreno', cliente_id: c.id, fecha: hoy, icono: '✅',
          titulo: 'Semana de entreno cumplida', detalle: `${estaSemana} de ${plan} días.`,
        });
      }
    }

    // 7. Estancado (misma lectura que la ficha de Entrenamiento)
    if (d.lecturas) {
      const sesCli = deCliente(d.sesiones, c.id);
      const idsCli = new Set(sesCli.map(s => s.id));
      const serCli = (d.series || []).filter(s => idsCli.has(s.sesion_id));
      if (serCli.length) {
        const lec = d.lecturas(sesCli, serCli);
        const e = lec.estancados && lec.estancados[0];
        if (e) {
          add(atencion, {
            id: `estanc:${c.id}:${e.id}:${e.desde}`, tipo: 'entreno', cliente_id: c.id, fecha: hoy, icono: '🟰',
            titulo: `${e.nombre}: ${e.diasEnMax} días sin superar su mejor marca`,
            detalle: `${e.marca} desde el ${bdjFecha(e.desde)}, en ${e.sesionesDesde} sesiones.${lec.estancados.length > 1 ? ` Hay ${lec.estancados.length} ejercicios así.` : ''}`,
          });
        }
      }
    }

    // 8 y 9. Comida: días sin registrar y proteína de la semana
    const com = d.comida && d.comida[c.id];
    if (com) {
      if (com.last_active) {
        const sin = bdjDiasEntre(com.last_active, hoy);
        if (sin >= 3 && !fuera) {
          add(atencion, {
            id: `sincomida:${c.id}:${com.last_active}`, tipo: 'comida', cliente_id: c.id, fecha: hoy, icono: '🍽',
            titulo: `Lleva ${sin} días sin registrar comida`, detalle: `Último registro: ${bdjFecha(com.last_active)}.`,
          });
        }
      }
      const semanaCom = Object.entries(com.recent_days || {})
        .filter(([f]) => f >= bdjSumarDias(hoy, -6) && f < hoy)   // hoy aún no termina
        .map(([, v]) => v);
      const conMetaP = semanaCom.filter(v => v.goal_p > 0);
      if (conMetaP.length >= 3) {
        const pct = conMetaP.reduce((a, v) => a + v.p / v.goal_p, 0) / conMetaP.length;
        if (pct < 0.8) {
          add(atencion, {
            id: `prot:${c.id}:${semana}`, tipo: 'comida', cliente_id: c.id, fecha: hoy, icono: '🥩',
            titulo: `Proteína al ${Math.round(pct * 100)}% de su meta esta semana`,
            detalle: `Promedio de ${conMetaP.length} días registrados.`,
          });
        }
        const enMeta = semanaCom.filter(v => v.goal_kcal > 0 && Math.abs(v.kcal - v.goal_kcal) <= v.goal_kcal * 0.1).length;
        if (enMeta >= 5) {
          add(felicitar, {
            id: `metas:${c.id}:${semana}`, tipo: 'comida', cliente_id: c.id, fecha: hoy, icono: '🎯',
            titulo: `Cumplió su meta de calorías ${enMeta} de 7 días`, detalle: 'Constancia en la cocina: eso también se le dice.',
          });
        }
      }
    }
  });

  // ── DÍA A DÍA ── una fila por cliente y día, con todo lo que hizo
  const filas = {};   // fecha → cliente_id → { chips }
  const fila = (fecha, cid) => ((filas[fecha] ||= {})[cid] ||= { cliente_id: cid, cliente: nombreDe[cid] || 'Cliente', chips: [] });
  const enVista = (f) => f && f >= desdeVista && f <= hoy;

  sesiones.forEach(s => {
    if (!enVista(s.fecha)) return;
    const rutina = rutinaDe[s.rutina_id] || 'Entreno';
    const min = s.duracion_seg ? Math.round(s.duracion_seg / 60) : null;
    if (s.estado === 'completada') {
      fila(s.fecha, s.cliente_id).chips.push({
        tipo: 'entreno', tono: 'ok', icono: '🏋️',
        texto: `${rutina} ✓${min ? ` · ${min} min` : ''}${s.rpe ? ` · esfuerzo ${s.rpe}/10` : ''}${s.cerrada_auto ? ' · no pulsó «Terminar»' : ''}`,
      });
      if (Array.isArray(s.records) && s.records.length) {
        fila(s.fecha, s.cliente_id).chips.push({ tipo: 'entreno', tono: 'ok', icono: '🏆', texto: `${s.records.length} récord${s.records.length > 1 ? 's' : ''}` });
      }
    } else if (s.estado === 'saltada') {
      fila(s.fecha, s.cliente_id).chips.push({ tipo: 'entreno', tono: 'ojo', icono: '✕', texto: `${rutina}: no pudo` });
    } else {
      fila(s.fecha, s.cliente_id).chips.push({ tipo: 'entreno', tono: 'neutro', icono: '◐', texto: `${rutina} a medias` });
    }
    if (s.notas_cliente) fila(s.fecha, s.cliente_id).chips.push({ tipo: 'nota', tono: 'neutro', icono: '💬', texto: `«${s.notas_cliente}»` });
  });
  (d.actividades || []).forEach(a => {
    if (!enVista(a.fecha)) return;
    fila(a.fecha, a.cliente_id).chips.push({
      tipo: 'entreno', tono: 'neutro', icono: '🏃',
      texto: `${a.titulo || a.tipo}${a.duracion_min ? ` · ${a.duracion_min} min` : ''}${a.distancia_km ? ` · ${bdjNum(a.distancia_km, 1)} km` : ''}`,
    });
  });
  (d.mediciones || []).forEach(m => {
    if (!enVista(m.fecha)) return;
    fila(m.fecha, m.cliente_id).chips.push({
      tipo: 'medida', tono: 'neutro', icono: '📏',
      texto: [m.peso != null ? `${bdjNum(m.peso, 1)} kg` : null, m.grasa_pct != null ? `${bdjNum(m.grasa_pct, 1)}%` : null].filter(Boolean).join(' · ')
        + (m.origen === 'cliente' ? ' (desde su app)' : ''),
    });
  });
  (d.registros || []).forEach(r => {
    const q = BDJ_REGISTRO[r.eventos?.tipo];
    if (!q || r.estado === 'saltado' || !enVista(r.fecha)) return;
    fila(r.fecha, r.cliente_id).chips.push({ tipo: 'medida', tono: 'neutro', icono: q.icono, texto: q.corto + (r.valor != null && r.eventos.tipo === 'peso' ? ` · ${bdjNum(r.valor, 1)} kg` : '') });
  });
  (d.fotos || []).forEach(f => {
    if (!enVista(f.fecha)) return;
    fila(f.fecha, f.cliente_id).chips.push({ tipo: 'medida', tono: 'neutro', icono: '📸', texto: `Foto ${String(BDJ_POSE[f.pose] || f.pose).toLowerCase()}` });
  });
  (d.notas || []).forEach(n => {
    const f = n.fecha || String(n.created_at || '').slice(0, 10);
    if (!enVista(f)) return;
    fila(f, n.cliente_id).chips.push({ tipo: 'nota', tono: 'neutro', icono: '💬', texto: `«${n.texto}»${n.ejercicio_nombre ? ` — ${n.ejercicio_nombre}` : ''}` });
  });
  clientes.forEach(c => {
    const com = d.comida && d.comida[c.id];
    if (!com) return;
    Object.entries(com.recent_days || {}).forEach(([f, v]) => {
      if (!enVista(f) || !(v.kcal > 0)) return;
      const kcalOk = v.goal_kcal > 0 && Math.abs(v.kcal - v.goal_kcal) <= v.goal_kcal * 0.1;
      const pBaja = v.goal_p > 0 && v.p < v.goal_p * 0.8;
      fila(f, c.id).chips.push({
        tipo: 'comida', tono: f === hoy ? 'neutro' : pBaja ? 'ojo' : kcalOk ? 'ok' : 'neutro', icono: '🍽',
        texto: `${bdjNum(v.kcal)}${v.goal_kcal ? ` / ${bdjNum(v.goal_kcal)}` : ''} kcal · proteína ${bdjNum(v.p)}${v.goal_p ? ` / ${bdjNum(v.goal_p)}` : ''} g${f === hoy ? ' (en curso)' : ''}`,
      });
    });
  });

  const orden = (a, b) => String(b.fecha).localeCompare(String(a.fecha)) || a.cliente.localeCompare(b.cliente);
  const prio = (a) => BDJ_PRIORIDAD[a.id.split(':')[0]] ?? 5;
  atencion.sort((a, b) => prio(a) - prio(b) || orden(a, b));
  felicitar.sort(orden);
  const dias = Object.keys(filas).sort().reverse().map(fecha => ({
    fecha,
    filas: Object.values(filas[fecha]).sort((a, b) => a.cliente.localeCompare(b.cliente)),
  }));
  notasListas.sort((a, b) => String(b.listo_en || b.fecha).localeCompare(String(a.listo_en || a.fecha)));
  return { atencion, felicitar, dias, notasListas };
}

function bdjLunes(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  return bdjSumarDias(ymd, -((t.getDay() + 6) % 7));
}
function bdjSemanaNum(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return 'W' + String(Math.ceil((((date - yearStart) / 86400000) + 1) / 7)).padStart(2, '0');
}

// Lo que ya marcaste «Listo». En el navegador (las notas, además, en la base).
function bdjVistos() {
  try { return new Set(JSON.parse(localStorage.getItem(BDJ_CLAVE_VISTOS) || '[]')); } catch (e) { return new Set(); }
}
function bdjMarcarVisto(id) {
  const v = bdjVistos(); v.add(id);
  try { localStorage.setItem(BDJ_CLAVE_VISTOS, JSON.stringify([...v].slice(-800))); } catch (e) {}
}
function bdjQuitarVisto(id) {
  const v = bdjVistos(); v.delete(id);
  try { localStorage.setItem(BDJ_CLAVE_VISTOS, JSON.stringify([...v])); } catch (e) {}
}

// ═════════════════════════════════════════════════════════════════════
// LOS DATOS
// ═════════════════════════════════════════════════════════════════════
async function bdjCargar(forzar = false) {
  if (!forzar && _bdj.datos && Date.now() - _bdj.cargadoEn < 60000) return _bdj.datos;
  if (_bdj.cargando) return _bdj.cargando;
  _bdj.cargando = (async () => {
    const hoy = fmt.hoy();
    const desde = bdjSumarDias(hoy, -(BDJ_DIAS_DATOS - 1));
    // Las notas, un mes: así las pendientes no se pierden y las listas se pueden repasar.
    const desdeNotas = bdjSumarDias(hoy, -(BDJ_DIAS_NOTAS - 1));
    const desdeSeries = bdjSumarDias(hoy, -BDJ_DIAS_SERIES);
    const avisos = [];
    // Cada lectura por su cuenta: si falta una tabla (migración sin correr),
    // la bandeja sale con lo demás y dice qué falta.
    const leer = async (nombre, q) => {
      try { const { data, error } = await q; if (error) { avisos.push(nombre); return []; } return data || []; }
      catch (e) { avisos.push(nombre); return []; }
    };

    // Por páginas: Supabase corta cada respuesta en 1.000 filas sin avisar, y
    // con 30 clientes las sesiones de ocho semanas ya pasan de eso.
    const leerTodo = async (nombre, consulta) => {
      const out = [];
      for (let i = 0; ; i += 1000) {
        const r = await leer(nombre, consulta().range(i, i + 999));
        out.push(...r);
        if (r.length < 1000) return out;
      }
    };

    const [clientes, fases, sesiones, notas, mediciones, actividades, registros, fotos] = await Promise.all([
      db.clientes.list(),
      leer('fases', sb.from('fases').select('id,cliente_id,nombre,fecha_inicio,semanas,dias_semana,estado,visible_cliente').eq('estado', 'activa').eq('visible_cliente', true)),
      leerTodo('sesiones', () => sb.from('sesiones').select('*').gte('fecha', desdeSeries).order('fecha', { ascending: false }).order('id')),
      leer('notas_entreno', sb.from('notas_entreno').select('*, ejercicios(nombre, alias, video_fuente, video_ref, video_inicio_seg, poster_url)').gte('fecha', desdeNotas).order('created_at', { ascending: false }).limit(500)),
      leerTodo('mediciones', () => sb.from('mediciones_corporales').select('*').gte('fecha', bdjSumarDias(hoy, -120)).order('fecha').order('id')),
      leerTodo('actividades', () => sb.from('actividades').select('*').gte('fecha', desde).order('fecha').order('id')),
      leer('evento_registros', sb.from('evento_registros').select('*, eventos(tipo,titulo)').gte('fecha', desde).order('fecha')),
      // Fotos de progreso que subió desde su app (sin la tabla, la bandeja sigue).
      leer('fotos_progreso', sb.from('fotos_progreso').select('id,cliente_id,fecha,pose,peso_kg,created_at').gte('fecha', desde).order('fecha')),
    ]);
    const rutIds = [...new Set(sesiones.map(s => s.rutina_id).concat(notas.map(n => n.rutina_id)).filter(Boolean))];
    const rutinas = [];
    for (let i = 0; i < rutIds.length; i += 80) {
      rutinas.push(...await leer('rutinas', sb.from('rutinas').select('id,nombre').in('id', rutIds.slice(i, i + 80))));
    }
    // Series solo de lo completado: es lo que dice si un ejercicio se mueve.
    const completadas = sesiones.filter(s => s.estado === 'completada');
    const series = typeof entDb !== 'undefined' ? await entDb.seriesDeSesiones(completadas.map(s => s.id)) : [];

    // Comida: del mealtracker, emparejada por nombre como el resto del CRM.
    const comida = {};
    try {
      let lista = null;
      if (typeof mtApiBase === 'function' && mtApiBase()) {
        const r = await mtApiGet('/api/coach-data?action=list');
        lista = r && Array.isArray(r.clients) ? r.clients : null;
      }
      if (lista) {
        const porNombre = {};
        lista.forEach(u => {
          const k = normalizeName(u.name);
          // Varias cuentas con el mismo nombre (otro teléfono): gana la más reciente por día.
          const prev = porNombre[k];
          if (!prev) { porNombre[k] = { last_active: u.last_active, recent_days: { ...(u.recent_days || {}) } }; return; }
          if ((u.last_active || '') > (prev.last_active || '')) prev.last_active = u.last_active;
          Object.entries(u.recent_days || {}).forEach(([f, v]) => { if (!prev.recent_days[f]) prev.recent_days[f] = v; });
        });
        clientes.forEach(c => {
          const k = [c.nombre, ...(c.nombres_alternos || [])].map(normalizeName).find(n => porNombre[n]);
          if (k) comida[c.id] = porNombre[k];
        });
      } else {
        avisos.push('comida');
      }
    } catch (e) { avisos.push('comida'); }

    // Ausencias y bienestar (ausencias-crm.js): sin la tabla, nada.
    let aus = { lista: [], bien: [] };
    try { if (typeof ausCargar === 'function') aus = await ausCargar(forzar); } catch (e) { /* sin tabla */ }
    _bdj.datos = bdjArmar({
      hoy, clientes, fases, rutinas, sesiones, series, ausencias: aus.lista || [], bienestar: aus.bien || [],
      notas: notas.map(n => ({ ...n, ejercicio_nombre: n.ejercicios ? entNombres(n.ejercicios).grande : null, ejercicio_video: bdjVideoDe(n.ejercicios) })),
      mediciones, actividades, comida, registros, fotos,
      lecturas: typeof entLecturasDatos === 'function' ? entLecturasDatos : null,
    });
    _bdj.datos.avisos = avisos;
    _bdj.clientes = clientes;
    _bdj.fases = fases;
    _bdj.cargadoEn = Date.now();
    bdjPintarContador();
    return _bdj.datos;
  })();
  try { return await _bdj.cargando; } finally { _bdj.cargando = null; }
}

// ═════════════════════════════════════════════════════════════════════
// LA PANTALLA
// ═════════════════════════════════════════════════════════════════════
const BDJ_FILTROS = [
  ['todo', 'Todo'],
  ['entreno', 'Entreno'],
  ['comida', 'Comida'],
  ['medida', 'Medidas'],
  ['nota', 'Notas'],
  ['historial', 'Historial'],
];
const bdjCuando = (f) => (f === fmt.hoy() ? 'hoy' : f === bdjSumarDias(fmt.hoy(), -1) ? 'ayer' : fmt.fechaCorta(f));
const bdjPrimer = (n) => escapeHtml(String(n || '').trim().split(/\s+/)[0]);

// Cada cosa que te espera es un «caso»: una fila a la izquierda y su detalle a
// la derecha. `k` lo identifica (el id de siempre; en los registros, cliente|día).
function bdjGrupos(d, vistos, clientes) {
  const libre = (a) => !vistos.has(a.id);
  const caso = (a, clase) => ({ k: a.id, clase, a, cliente_id: a.cliente_id, cliente: a.cliente, fecha: a.listo_en ? String(a.listo_en).slice(0, 10) : a.fecha,
    linea: bdjEsMensaje(a) ? `«${a.detalle}»` : a.titulo });
  // Peso, composición y fotos: una fila por cliente y día (todo junto).
  const registros = [];
  d.atencion.filter(a => bdjEsRegistro(a) && libre(a)).forEach(a => {
    const k = `${a.cliente_id}|${a.fecha}`;
    let g = registros.find(x => x.k === k);
    if (!g) { g = { k, clase: 'registro', cliente_id: a.cliente_id, cliente: a.cliente, fecha: a.fecha, items: [] }; registros.push(g); }
    g.items.push(a);
  });
  registros.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).forEach(g => {
    const tipos = [...new Set(g.items.map(a => /^fotos:/.test(a.id) || /fotogr/i.test(a.titulo) ? 'fotos' : /^registro:/.test(a.id) && /pes[oó]/i.test(a.titulo) ? 'peso' : 'composición'))];
    g.linea = 'Registró ' + (tipos.length > 1 ? tipos.slice(0, -1).join(', ') + ' y ' + tipos[tipos.length - 1] : tipos[0]);
  });
  // Notas: pendientes y las que ya marcaste «Listo» (en la base o en este navegador).
  const notas = d.atencion.filter(a => a.tipo === 'nota');
  const c = typeof bdcCasos === 'function' ? bdcCasos(clientes, vistos) : { ahora: [], vienen: [], pie: '' };
  return {
    pausas: d.atencion.filter(a => a.pausa_id).map(a => caso(a, 'pausa')),
    mensajes: d.atencion.filter(a => bdjEsMensaje(a) && libre(a)).map(a => caso(a, 'mensaje')),
    registros,
    cumples: [...c.ahora, ...c.vienen], cumplesAhora: c.ahora.length, cumplesPie: c.pie,
    notasPend: notas.filter(a => libre(a) || a.pausa_id).map(a => caso(a, a.pausa_id ? 'pausa' : bdjEsMensaje(a) ? 'mensaje' : 'aviso')),
    notasListas: [...notas.filter(a => !libre(a) && !a.pausa_id), ...(d.notasListas || [])]
      .sort((a, b) => String(b.listo_en || b.fecha).localeCompare(String(a.listo_en || a.fecha))).map(a => caso(a, 'lista')),
  };
}

// La frase de arriba: por dónde empezar, con lo que hay de verdad.
const BDJ_DOLOR = /\b(duele|dolor|dolió|molest\w*|lesi\w*|pinchaz\w*|lastim\w*)\b/i;
function bdjFrase(G) {
  const out = [], n = G.mensajes.length;
  if (n) {
    const dolor = G.mensajes.find(x => BDJ_DOLOR.test(x.a.detalle || ''));
    const viejo = G.mensajes.slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))[0];
    const dias = bdjDiasEntre(viejo.fecha, fmt.hoy());
    out.push(`<b>${n} mensaje${n === 1 ? '' : 's'} por responder</b>.`);
    if (dolor) out.push(`${n > 1 ? `Empieza por <b>${bdjPrimer(dolor.cliente)}</b>, que` : `<b>${bdjPrimer(dolor.cliente)}</b>`} habla de dolor o molestia.`);
    else if (n > 1) out.push(`Empieza por <b>${bdjPrimer(viejo.cliente)}</b>${dias > 0 ? `, que lleva ${dias} día${dias === 1 ? '' : 's'} esperando` : ''}.`);
  }
  if (G.pausas.length) out.push(G.pausas.length === 1 ? `<b>${bdjPrimer(G.pausas[0].cliente)}</b> pidió pausar su plan: falta que decidas.` : `<b>${G.pausas.length} pausas</b> esperan que decidas.`);
  const hoy = G.cumples.filter(x => x.dias === 0);
  if (hoy.length) out.push(`Hoy cumple${hoy.length === 1 ? '' : 'n'} años <b>${hoy.map(x => bdjPrimer(x.cliente)).join(' y ')}</b>.`);
  if (!out.length) return G.registros.length ? `Nadie espera respuesta. ${G.registros.length === 1 ? 'Hay un registro' : `Hay ${G.registros.length} registros`} de peso, composición o fotos por mirar.` : 'Nadie espera respuesta. Estás al día.';
  return out.join(' ');
}

const bdjFilaHTML = (x, on) => `<button type="button" class="hj-row ${on ? 'on' : ''}" data-bdj-k="${escapeHtml(x.k)}" data-bdj-cliente="${escapeHtml(x.cliente_id)}" ${x.clase === 'registro' ? `data-bdj-registro="${escapeHtml(x.k)}"` : ''} ${x.attrs || ''} onclick="bdjElegir(this.dataset.bdjK)">
    ${typeof entAvatar === 'function' ? entAvatar(x.cliente) : ''}<span class="m"><b>${escapeHtml(x.cliente)}</b><small>${escapeHtml(x.linea || '')}</small></span><small>${escapeHtml(x.cuando || bdjCuando(x.fecha))}</small></button>`;

// La semana de su ciclo, para ubicarte al responder.
function bdjCicloDe(id) {
  const f = (_bdj.fases || []).find(x => x.cliente_id === id);
  if (!f || !f.fecha_inicio || !f.semanas) return '';
  const s = Math.floor(bdjDiasEntre(f.fecha_inicio, fmt.hoy()) / 7) + 1;
  return s >= 1 && s <= f.semanas ? `${f.nombre ? `${escapeHtml(f.nombre)}, ` : ''}semana ${s} de ${f.semanas}` : '';
}
const bdjVerSeg = (id) => (typeof segIr === 'function' ? `<button type="button" class="hj-b" data-bdj-ver-seg onclick="segIr('${id}')">Ver su seguimiento</button>` : '');

// La conversación de ese ejercicio (comentarios-coach.js), sin marcarla leída.
function bdjHilo(a) {
  const mio = { t: null, de: 'cliente', texto: a.detalle, cuando: bdjCuando(a.fecha) };
  if (!a.responder || typeof ccDe !== 'function') return [mio];
  const d = ccDe(a.cliente_id, a.responder.ejercicio_id);
  const h = [...d.coach.map(c => ({ t: c.creado_en, de: 'coach', texto: c.texto, cuando: ccFecha(c.creado_en) })),
    ...d.cliente.map(n => ({ t: n.created_at, de: 'cliente', texto: n.texto, cuando: ccFecha(n.created_at) }))].sort((x, y) => String(x.t).localeCompare(String(y.t)));
  return h.length ? h.slice(-5) : [mio];
}
const bdjBurbujas = (a) => bdjHilo(a).map(m => `<div class="bdj-m ${m.de}"><small>${m.de === 'coach' ? 'Tú' : bdjPrimer(a.cliente)}, ${m.cuando}</small><p>${escapeHtml(m.texto || '')}</p></div>`).join('');

// Una nota sobre un ejercicio se puede responder ahí mismo o en su inicio.
const BDJ_DONDE = { ejercicio: ['En ese ejercicio', 'La ve al abrir el ejercicio, en la conversación de siempre.'], inicio: ['En su inicio', 'Le sale arriba en el Dash, con su nota y tu respuesta, hasta que toque «Entendido».'] };
const bdjDondeDe = (id) => (_bdj.donde || {})[id] || 'ejercicio';
const bdjDondeHTML = (id) => `<div data-bdj-donde style="margin-top:10px"><div role="radiogroup" aria-label="Dónde le sale" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="font-size:15px;color:#55565B">Le sale</span>${Object.entries(BDJ_DONDE).map(([k, t]) => `<button type="button" role="radio" class="hj-b c${bdjDondeDe(id) === k ? ' n' : ''}" aria-checked="${bdjDondeDe(id) === k}" data-bdj-donde-op="${k}" onclick="bdjDonde('${id}','${k}')">${t[0]}</button>`).join('')}</div><p data-bdj-donde-ayuda style="font-size:14px;color:#6B6862;margin-top:6px">${BDJ_DONDE[bdjDondeDe(id)][1]}</p></div>`;
window.bdjDonde = (id, k) => { (_bdj.donde ||= {})[id] = k; const c = document.querySelector('[data-bdj-donde]'); if (c) c.outerHTML = bdjDondeHTML(id); };

function bdjDetalle(x) {
  if (!x) return '<p class="hj-nada">Nada por atender aquí.</p>';
  const a = x.a, id = x.cliente_id;
  const cab = (tag, sub) => `<div class="hj-t-h"><b><button type="button" class="hj-nom" title="Abrir su ficha" onclick="verCliente('${id}')">${escapeHtml(x.cliente)}</button></b>${tag}${sub ? `<small>${sub}</small>` : ''}</div>`;
  const listo = (t = 'Listo') => `<button type="button" class="hj-b" data-bdj-listo onclick="bdjListo('${a.id}'${a.nota_id ? `, '${a.nota_id}'` : ''})">${t}</button>`;
  let h = '';
  if (x.clase === 'cumple') {
    h = `${cab(hjTag(x.dias === 0 ? 'Cumple hoy' : x.dias < 0 ? 'Ya pasó' : 'Se acerca', x.dias <= 0 ? 'n' : 'g'))}
      <p class="bdj-p">${escapeHtml(x.linea)}</p>
      <div class="hj-ac">${x.dias <= 0 ? `<button type="button" class="hj-b n" data-bdc-copiar onclick="bdcCopiar('${id}')">Copiar felicitación</button>
        <button type="button" class="hj-b" data-bdc-listo onclick="bdjListo('${x.k}')">Ya felicité</button>` : ''}${bdjVerSeg(id)}</div>`;
  } else if (x.clase === 'registro') {
    h = `${cab(hjTag('Nuevo', 'v'), bdjCuando(x.fecha))}
      <p class="bdj-p">${escapeHtml(x.linea)} en su app.</p>
      ${x.items.map(i => hjDato(escapeHtml(i.titulo.replace(/^(Hizo su|Registró su|Subió|Envió su)\s+/, '').replace(/^./, l => l.toUpperCase())), escapeHtml(String(i.detalle || '').replace(/\s*—\s*(mira|míralas|pídele)[^]*$/, '') || '—'))).join('')}
      <div class="hj-ac"><button type="button" class="hj-b n" data-bdj-ver-comp onclick="bdjVerComp('${id}')">Ver en Composición</button>
        <button type="button" class="hj-b" data-bdj-registro-listo onclick="bdjListoVarios('${escapeHtml(x.items.map(i => i.id).join(','))}')">Listo</button>${bdjVerSeg(id)}</div>`;
  } else if (x.clase === 'pausa') {
    h = `${cab(hjTag('Por aprobar', 'n'), bdjCuando(a.fecha))}
      <p class="bdj-p"><b>${escapeHtml(a.titulo)}</b><br>${escapeHtml(a.detalle || '')}</p>
      <div data-pausa-impacto="${a.pausa_id}"><p class="hj-nada">Calculando qué cambiaría…</p></div>
      <div class="hj-ac">${bdjVerSeg(id)}</div>`;
  } else {
    const esLista = x.clase === 'lista', ciclo = bdjCicloDe(id);
    const responde = !esLista && x.clase === 'mensaje' && !!(a.responder ? typeof ccEnviarA === 'function' : true);
    h = `${cab(esLista ? hjTag('Lista', 'v') : x.clase === 'aviso' ? hjTag('Aviso', 'n') : hjTag('Por responder', 'r'), ciclo)}
      ${a.video ? `<div class="bdj-vid">${bdjVideoHTML(a)}<div><b>${escapeHtml(a.ejercicio || '')}</b><small>El ejercicio sobre el que te escribió. Tócalo para ver el video.</small></div></div>` : ''}
      <p class="bdj-p"><small>${escapeHtml(a.titulo)}${a.ejercicio && !a.video ? ` · ${escapeHtml(a.ejercicio)}` : ''}${esLista && a.listo_en ? ` · listo el ${fmt.fechaCorta(String(a.listo_en).slice(0, 10))}` : ''}</small></p>
      ${x.clase === 'aviso' ? `<p class="bdj-p">${escapeHtml(a.detalle || '')}</p>` : `<div class="bdj-hilo" data-bdj-hilo>${bdjBurbujas(a)}</div>`}
      ${responde ? `<textarea id="${a.responder ? 'bdj-resp-ej' : 'bdj-resp'}" class="bdj-caja" rows="3" maxlength="${a.responder ? 600 : 1000}" data-bdj-caja placeholder="Escribe tu respuesta. Le llega a su app." oninput="_bdj.borrador['${a.id}']=this.value">${escapeHtml(_bdj.borrador[a.id] || '')}</textarea>${a.responder ? bdjDondeHTML(a.id) : '<p data-bdj-donde-fijo style="font-size:14px;color:#6B6862;margin-top:6px">Le sale en su inicio, arriba en el Dash, con su nota y tu respuesta. Su mensaje no es de un ejercicio.</p>'}` : ''}
      <div class="hj-ac">
        ${responde ? (a.responder
          ? `<button type="button" class="hj-b n" data-nota-responder onclick="bdjResponderEj('${a.id}')">Responder</button>`
          : `<button type="button" class="hj-b n" data-bdj-resp-app onclick="bdjEnviarRespuesta('${a.id}', false)">Responder</button>`) : ''}
        ${a.escribir && typeof segIr === 'function' ? `<button type="button" class="hj-b n" data-bdj-escribir onclick="segIr('${id}')">Escribirle</button>` : ''}
        ${esLista ? `<button type="button" class="hj-b" data-nota-deshacer title="Volver a pendientes" onclick="bdjDeshacer('${a.id}'${a.nota_id ? `, '${a.nota_id}'` : ''})">Deshacer</button>` : listo()}
        ${a.escribir ? '' : bdjVerSeg(id)}
        ${!esLista && a.responder && typeof ccAbrirDesdeNota === 'function' ? `<button type="button" class="hj-b" data-bdj-conversacion title="Toda la conversación de este ejercicio, y dejarle algo «Siempre presente»" onclick='ccAbrirDesdeNota(${escapeHtml(JSON.stringify(a.responder))})'>Ver la conversación</button>` : ''}
        ${responde && !a.responder ? `<button type="button" class="hj-b" data-bdj-resp-wa onclick="bdjEnviarRespuesta('${a.id}', true)">Por WhatsApp</button>` : ''}
      </div>`;
  }
  return `<div data-bdj-det="${escapeHtml(x.k)}">${h}</div>`;
}
// Lo que el detalle trae de la base al abrirse (una vez por ejercicio).
async function bdjDetalleLlenar(x) {
  if (!x) return;
  if (x.clase === 'pausa') { if (typeof ausPausaLlenar === 'function') ausPausaLlenar(); return; }
  const r = x.a && x.a.responder;
  if (!r || typeof ccCargar !== 'function' || _cc.cache[ccClave(r.cliente_id, r.ejercicio_id)]) return;
  await ccCargar(r.cliente_id, [r.ejercicio_id]).catch(() => {});
  const caja = document.querySelector(`[data-bdj-det="${CSS.escape(x.k)}"] [data-bdj-hilo]`);
  if (caja) caja.innerHTML = bdjBurbujas(x.a);
}
window.bdjElegir = (k) => {
  const x = (_bdj.casos || []).find(c => c.k === k);
  if (!x) return;
  _bdj.sel = k;
  document.querySelectorAll('[data-bdj-k]').forEach(b => b.classList.toggle('on', b.dataset.bdjK === k));
  hjPintarDetalle('bandeja', bdjDetalle(x));
  hjAbrir('bandeja');
  bdjDetalleLlenar(x);
};

// Lo que hicieron en su app: un resumen por cliente y, plegado, día por día.
function bdjHicieronHTML(d, pasa) {
  const hoyYmd = fmt.hoy();
  const diaTitulo = (f) => f === hoyYmd ? 'Hoy' : f === bdjSumarDias(hoyYmd, -1) ? 'Ayer'
    : new Date(f + 'T00:00:00').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' });
  const dias = d.dias.map(dia => ({ ...dia, filas: dia.filas.map(f => ({ ...f, chips: f.chips.filter(ch => pasa(ch.tipo)) })).filter(f => f.chips.length) })).filter(x => x.filas.length);
  if (!dias.length) return '<p class="hj-nada">Sin actividad en estos días.</p>';
  const por = {};
  dias.forEach(dia => dia.filas.forEach(f => {
    const o = (por[f.cliente_id] ||= { cliente_id: f.cliente_id, cliente: f.cliente, ent: 0, com: 0, med: 0, not: 0, otros: 0 });
    f.chips.forEach(ch => {
      if (ch.tipo === 'entreno') { if (/✓/.test(ch.texto)) o.ent++; else if (!/récord|no pudo/.test(ch.texto)) o.otros++; }
      else if (ch.tipo === 'comida') o.com++; else if (ch.tipo === 'medida') o.med++; else if (ch.tipo === 'nota') o.not++;
    });
  }));
  const n = (k, uno, varios) => (k ? `${k} ${k === 1 ? uno : varios}` : null);
  return `<div class="bdj-tres" data-bdj-resumen-app>${Object.values(por).sort((a, b) => (b.ent + b.com) - (a.ent + a.com) || a.cliente.localeCompare(b.cliente)).map(o => `
      <button type="button" class="hj-row" onclick="verCliente('${o.cliente_id}')">${typeof entAvatar === 'function' ? entAvatar(o.cliente) : ''}<span class="m"><b>${escapeHtml(o.cliente)}</b><small>${[n(o.ent, 'entreno', 'entrenos'), n(o.otros, 'actividad', 'actividades'), n(o.com, 'día de comida', 'días de comida'), n(o.med, 'registro de cuerpo', 'registros de cuerpo'), n(o.not, 'nota', 'notas')].filter(Boolean).join(', ') || 'no pudo entrenar'}</small></span></button>`).join('')}</div>
    <details class="hj-ver" data-bdj-dia-a-dia ${_bdj.diaAbierto ? 'open' : ''} ontoggle="_bdj.diaAbierto=this.open"><summary>Ver día por día</summary>
      ${dias.map(dia => `<div class="hj-gr">${escapeHtml(diaTitulo(dia.fecha))}</div>
        ${dia.filas.map(f => `<div class="bdj-dia" onclick="verCliente('${f.cliente_id}')"><b>${escapeHtml(f.cliente)}</b><div>${f.chips.map(ch => `<span class="${ch.tono}">${escapeHtml(ch.texto)}</span>`).join('')}</div></div>`).join('')}`).join('')}
    </details>`;
}

routes.bandeja = async () => {
  const tabs = (n = {}) => hjTabs(BDJ_FILTROS.map(([id, t]) => ({ t, n: n[id] || null, on: _bdj.filtro === id, fn: `bdjFiltro('${id}')`, attrs: `data-bdj-filtro="${id}"` })), 'data-bdj-filtros');
  const cab = `<div class="hj-h"><h2>Bandeja</h2>
      <button type="button" class="hj-b n" data-bdj-nuevo onclick="msjAbrir()">Escribir mensaje</button>
      <button type="button" class="hj-b" data-bdj-historial onclick="navigate('mensajes')">Historial de mensajes enviados</button>
      <button type="button" class="hj-b" data-bdj-actualizar onclick="bdjRecargar()">Actualizar</button></div>`;
  // «Historial»: todo lo que te escribieron y lo que respondiste (bandeja-historial.js).
  if (_bdj.filtro === 'historial' && typeof bdhPintar === 'function') {
    view.innerHTML = `<div class="hj" data-bdj-vista>${cab}${tabs(_bdj.cuentas)}
      <div class="se"><section class="se-s">${hjCab('Historial', 'todo lo que te escribieron en su app y lo que les respondiste')}<div data-bdh></div></section></div></div>`;
    bdhPintar(view.querySelector('[data-bdh]'));
    return;
  }
  cargando('Leyendo lo que hicieron tus clientes…');
  const [d, clientes] = [await bdjCargar(), await db.clientes.list()];
  const f = _bdj.filtro, G = bdjGrupos(d, bdjVistos(), clientes);
  const pasa = (tipo) => f === 'todo' || tipo === f;
  _bdj.cuentas = { todo: G.pausas.length + G.mensajes.length + G.registros.length + G.cumplesAhora, medida: G.registros.length, nota: G.notasPend.length };

  // Los grupos de la lista, según la pestaña.
  const grupo = (titulo, casos, attrs, vacio = '', pie = '', cuenta = casos.length) => ({ casos, html: (on) => (casos.length || vacio || pie ? `<div ${attrs}><div class="hj-gr">${titulo} <i>${cuenta}</i></div>${casos.map(x => bdjFilaHTML(x, x.k === on)).join('') || (vacio ? `<p class="hj-nada">${vacio}</p>` : '')}${pie}</div>` : '') });
  const gReg = grupo('Peso, composición y fotos', G.registros, 'data-bdj-registros', 'Nada nuevo registrado.');
  const gCum = grupo('Cumpleaños', G.cumples, 'data-bdj-cumples', '', G.cumplesPie);
  const grupos = f === 'nota' ? [grupo('Pendientes', G.notasPend, 'data-notas-pendientes', 'Ninguna nota pendiente.'),
      grupo('Listas', G.notasListas, `data-notas-listas title="Las que ya marcaste «Listo» en los últimos ${BDJ_DIAS_NOTAS} días"`, 'Todavía ninguna.')]
    : f === 'medida' ? [gReg]
    : f === 'todo' ? [G.cumplesAhora ? gCum : null, grupo('Pausas por aprobar', G.pausas, 'data-bdj-pausas'), grupo('Mensajes por responder', G.mensajes, 'data-bdj-mensajes', 'Ningún mensaje por responder.'), gReg, G.cumplesAhora ? null : gCum].filter(Boolean)
    : [];
  _bdj.casos = grupos.flatMap(g => g.casos);
  // Se abre en lo que tenías; si ya no está, en lo primero que te espera.
  const primero = f === 'todo' ? (G.mensajes.find(x => BDJ_DOLOR.test(x.a.detalle || '')) || G.mensajes[0] || G.pausas[0] || _bdj.casos[0]) : _bdj.casos[0];
  const sel = _bdj.casos.find(x => x.k === _bdj.sel) || primero || null;
  if (sel && _bdj.sel !== sel.k) _hj.abierto = null;
  _bdj.sel = sel ? sel.k : null;

  const faltan = (d.avisos || []).filter(x => x !== 'comida');
  const lista = grupos.map(g => g.html(_bdj.sel)).join('');
  view.innerHTML = `<div class="hj" data-bdj-vista>${cab}${tabs(_bdj.cuentas)}
    <div class="se">
      ${faltan.length || (d.avisos || []).includes('comida') ? `<section class="se-s" data-bdj-avisos>
        ${faltan.length ? `<p class="hj-nada"><span class="hj-n">No pude leer: ${faltan.join(', ')}.</span> Si dice <code>notas_entreno</code>, corre <code>carga/migracion-bandeja.sql</code> en Supabase.</p>` : ''}
        ${(d.avisos || []).includes('comida') ? '<p class="hj-nada">La comida no aparece porque el CRM no está conectado por la API segura del Mealtracker (Ajustes → Conexión Mealtracker).</p>' : ''}</section>` : ''}
      ${grupos.length ? `<section class="se-s">${hjCab(f === 'nota' ? 'Lo que te escribieron' : f === 'medida' ? 'Lo que registraron de su cuerpo' : 'Lo que te espera', f === 'medida' ? 'últimas 2 semanas' : f === 'nota' ? `último mes` : '',
          f === 'todo' ? bdjFrase(G) : f === 'nota' ? (G.notasPend.length ? `${G.notasPend.length} nota${G.notasPend.length === 1 ? '' : 's'} pendiente${G.notasPend.length === 1 ? '' : 's'}. ${G.notasPend.length === 1 ? 'Es' : 'La más nueva es'} de <b>${bdjPrimer(G.notasPend[0].cliente)}</b>.` : 'No tienes notas pendientes.')
            : (G.registros.length ? `<b>${bdjPrimer(G.registros[0].cliente)}</b> fue quien registró de último. Revísalo en Composición y márcalo «Listo».` : 'Nada nuevo por revisar.'))}
        ${hjDos('bandeja', lista, bdjDetalle(sel))}</section>` : ''}
      <section class="se-s" data-bdj-hicieron>${hjCab('Lo que hicieron en su app', `últimos ${BDJ_DIAS_VISTA} días${f === 'todo' ? '. Los avisos (entrenos saltados, comida, estancados) están en «Hoy»' : ''}`)}${bdjHicieronHTML(d, pasa)}</section>
    </div></div>`;
  bdjPintarContador();
  bdjDetalleLlenar(sel);
};

window.bdjFiltro = (f) => { _bdj.filtro = f; _bdj.sel = null; hjCerrar(); return routes.bandeja(); };
window.bdjRecargar = async () => {
  // Las conversaciones también se vuelven a leer (al abrir cada una).
  if (typeof _cc !== 'undefined') (_bdj.casos || []).forEach(x => { if (x.a && x.a.responder) delete _cc.cache[ccClave(x.cliente_id, x.a.responder.ejercicio_id)]; });
  await bdjCargar(true); return routes.bandeja();
};
window.bdjListo = async (id, notaId) => {
  bdjMarcarVisto(id);
  // «Listo» en un mensaje suyo cuenta como toque tuyo en Toques (queda en su
  // historial como «Bandeja: mensaje atendido»).
  const it = bdjEsMensaje({ id }) && _bdj.datos ? _bdj.datos.atencion.find(a => a.id === id) : null;
  if (it && typeof segRegistrar === 'function') {
    try { await segRegistrar(it.cliente_id, { origen: 'nota', titulo: 'Bandeja: mensaje atendido', texto: `Atendiste su mensaje: «${String(it.detalle || '').slice(0, 200)}»` }); } catch (e) { /* sin tabla: no pasa nada */ }
    if (typeof _tq !== 'undefined') _tq.datos = null;
  }
  // Un aviso de ausencia: queda visto en la base (si lo cambia, vuelve a llegar).
  const aus = /^aus:([^:]+):/.exec(String(id));
  if (aus && typeof ausVista === 'function') await ausVista(aus[1]);
  if (notaId) {
    // La nota se marca en la base: así queda leída también en el teléfono.
    try { await sb.from('notas_entreno').update({ leida_en: new Date().toISOString() }).eq('id', notaId); } catch (e) {}
  }
  bdjPintarContador();
  routes.bandeja();
};
// Peso, composición y fotos de un mismo día: «Listo» los marca todos.
window.bdjListoVarios = (ids) => {
  String(ids).split(',').filter(Boolean).forEach(id => bdjMarcarVisto(id));
  bdjPintarContador();
  routes.bandeja();
};
window.bdjVerComp = (id) => {
  navigate('composicion');
  setTimeout(() => { if (typeof compAbrirCliente === 'function') compAbrirCliente(id); }, 400);
};
// Una nota marcada «Listo» por error vuelve a pendientes.
window.bdjDeshacer = async (id, notaId) => {
  bdjQuitarVisto(id);
  if (notaId) {
    try { await sb.from('notas_entreno').update({ leida_en: null }).eq('id', notaId); } catch (e) {}
    await bdjCargar(true);
  }
  bdjPintarContador();
  routes.bandeja();
};

// El número en el botón de la barra: los MENSAJES y lo que REGISTRARON (peso,
// composición, fotos) y los cumpleaños de hoy que aún no marcaste (no los demás avisos ni las victorias).
function bdjPintarContador() {
  const btn = document.querySelector('.nav-item[data-view="bandeja"]');
  if (!btn || !_bdj.datos) return;
  const vistos = bdjVistos();
  const n = _bdj.datos.atencion.filter(a => (bdjEsMensaje(a) || bdjEsRegistro(a)) && !vistos.has(a.id)).length
    + (typeof bdcPorFelicitar === 'function' ? bdcPorFelicitar(_clientesCache || [], vistos).length : 0);
  btn.textContent = n ? `📥 Bandeja (${n})` : '📥 Bandeja';
}

// =====================================================
// REGISTRO EN EL CRM  ·  mismo truco que entrenamiento.js
// =====================================================
(function addBandejaNav() {
  try {
    const anchor = document.querySelector('.nav-item');
    if (!anchor || document.querySelector('.nav-item[data-view="bandeja"]')) return;
    const btn = anchor.cloneNode(true);
    btn.dataset.view = 'bandeja';
    btn.classList.remove('active');
    btn.textContent = '📥 Bandeja';
    // Justo después de Inicio: es lo primero que se mira cada día.
    const inicio = document.querySelector('.nav-item[data-view="dashboard"]');
    anchor.parentNode.insertBefore(btn, (inicio && inicio.nextSibling) || null);
    btn.addEventListener('click', () => navigate('bandeja'));
  } catch (e) { /* si el shell cambia, no rompe nada */ }
})();

// El contador se llena solo al rato de entrar, y cada 10 minutos, sin que
// tengas que abrir la bandeja. Solo con sesión iniciada.
setTimeout(function bdjSondeo() {
  try {
    if (typeof sb !== 'undefined') {
      sb.auth.getSession().then(({ data }) => { if (data && data.session) bdjCargar().catch(() => {}); });
    }
  } catch (e) {}
  setTimeout(bdjSondeo, 10 * 60 * 1000);
}, 4000);


// ═════════════════════════════════════════════════════════════════════
// RESPONDER UNA NOTA DE SESIÓN («Al terminar … te dijo», o una nota sin
// ejercicio). «A su app»: queda en respuestas_coach (migraciones/
// respuestas-notas.sql), le llega el aviso al teléfono y en su inicio sale
// «Te respondió» con su nota y la respuesta. «Por WhatsApp»: abre el chat.
// Las dos quedan en su Seguimiento y la nota pasa a «Listo».
// ═════════════════════════════════════════════════════════════════════
function bdjNotaDe(clave) {
  return ((_bdj.datos && _bdj.datos.atencion) || []).find(x => x.id === clave) || null;
}
// Una nota sobre un ejercicio: tu respuesta va a la conversación de ese
// ejercicio, «Para la próxima vez» (lo mismo que «Comentario del coach»).
window.bdjResponderEj = async (clave) => {
  const a = bdjNotaDe(clave), t = document.getElementById('bdj-resp-ej');
  const texto = String((t && t.value) || '').trim();
  if (!a || !a.responder) return toast('No encuentro esa nota');
  if (!texto) return toast('Escribe la respuesta');
  if (bdjDondeDe(clave) === 'inicio') return bdjEnviarRespuesta(clave, false);
  const b = document.querySelector('[data-nota-responder]'); if (b) b.disabled = true;
  const { data } = await sb.from('ejercicios').select('*').eq('id', a.responder.ejercicio_id).maybeSingle().then(r => r, () => ({ data: null }));
  const bien = await ccEnviarA({ ...a.responder, ejercicio_id: String(a.responder.ejercicio_id), e: data || { id: a.responder.ejercicio_id } }, texto, 'puntual');
  if (!bien) { if (b) b.disabled = false; return; }
  delete _bdj.borrador[clave];
  if (a.nota_id) { try { await sb.from('notas_entreno').update({ leida_en: new Date().toISOString() }).eq('id', a.nota_id); } catch (e) { /* queda en este navegador */ } }
  bdjMarcarVisto(clave);
  await bdjRecargar();
};
// «Al terminar Upper Body Training te dijo» → «Al terminar Upper Body Training».
const bdjContexto = (a) => String(a.titulo || '').replace(/\s+te dijo$/, '').replace(/^Te escribió\s*/, '').trim() || null;
window.bdjResponder = (clave, alTerminar = null) => {
  const a = bdjNotaDe(clave);
  const c = a && (_bdj.clientes || []).find(x => x.id === a.cliente_id);
  if (!a || !c) return toast('No encuentro esa nota');
  _bdj.alResponder = alTerminar;
  const primer = escapeHtml(String(c.nombre || '').split(' ')[0]);
  openModal(modalShell(`Responderle a ${primer}`, `
    <div class="text-sm text-slate-600 mb-2" data-bdj-resp-cita>${escapeHtml(bdjContexto(a) || 'Su nota')}: <em>«${escapeHtml(a.detalle || '')}»</em></div>
    <textarea id="bdj-resp" rows="4" maxlength="1000" placeholder="Tu respuesta" style="width:100%"></textarea>
    <p class="text-xs text-slate-500 mt-2">«A su app»: le llega un aviso al teléfono y le sale en el inicio de su app, debajo de su nota. Queda guardado en su Seguimiento.<br>«Por WhatsApp»: para lo que necesita conversación.</p>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Cancelar</button>
     <button class="btn btn-secondary" data-bdj-resp-wa onclick="bdjEnviarRespuesta('${clave}', true)">Por WhatsApp</button>
     <button class="btn btn-primary" data-bdj-resp-app onclick="bdjEnviarRespuesta('${clave}', false)">A su app</button>`));
  setTimeout(() => document.getElementById('bdj-resp')?.focus(), 50);
};
window.bdjEnviarRespuesta = async (clave, wa) => {
  const a = bdjNotaDe(clave);
  const c = a && (_bdj.clientes || []).find(x => x.id === a.cliente_id);
  const txt = ((document.getElementById('bdj-resp') || document.getElementById('bdj-resp-ej'))?.value || '').trim();
  if (!a || !c) return toast('No encuentro esa nota');
  if (!txt) return toast('Escribe la respuesta');
  const contexto = a.ejercicio ? `Sobre ${a.ejercicio}` : bdjContexto(a);
  const rutina = /^Al terminar\s+/.test(contexto || '') ? contexto.replace(/^Al terminar\s+/, '') : null;
  const conTema = rutina ? `Sobre tu ${rutina}: ${txt}` : a.ejercicio ? `${contexto}: ${txt}` : txt;
  let aviso = '';
  if (wa) {
    const tel = String(c.telefono || '').replace(/[^\d]/g, '');
    if (!tel) return toast('No tiene teléfono en su ficha');
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(conTema)}`, '_blank', 'noopener');
  } else {
    const { error } = await sb.from('respuestas_coach').insert({ cliente_id: c.id, nota_clave: clave, contexto, nota: String(a.detalle || '').slice(0, 1000), texto: txt });
    if (error) {
      return toastError(/respuestas_coach|relation|schema cache/i.test(error.message || '')
        ? 'Falta correr migraciones/respuestas-notas.sql en Supabase. Mientras, respóndele por WhatsApp.'
        : 'No se pudo guardar: ' + (error.message || 'error'));
    }
    // El aviso al teléfono (si tiene los avisos del coach activos).
    if (typeof mtApiPost === 'function') {
      const mtId = typeof resolverMealtrackerId === 'function' ? await resolverMealtrackerId(c).catch(() => null) : null;
      const r = await mtApiPost('/api/push-send', { user_id: mtId || undefined, name: c.nombre, tipo: 'coach', title: 'Tu coach te respondió', body: conTema.slice(0, 180), url: '/?ir=dash' }).catch(() => null);
      aviso = r && r.ok ? ' y le llegó el aviso' : ' (el aviso al teléfono no salió: lo verá al abrir la app)';
    }
  }
  if (typeof segRegistrar === 'function') await segRegistrar(c.id, { origen: 'nota', titulo: wa ? 'Respuesta por WhatsApp' : 'Respuesta en su app', texto: conTema }).catch(() => {});
  bdjMarcarVisto(clave); delete _bdj.borrador[clave];
  if (a.nota_id) { try { await sb.from('notas_entreno').update({ leida_en: new Date().toISOString() }).eq('id', a.nota_id); } catch (e) { /* queda en este navegador */ } }
  closeModal();
  toast(wa ? 'Abierto en WhatsApp y guardado' : `Le llegó a su app${aviso}`);
  bdjPintarContador();
  const fn = _bdj.alResponder; _bdj.alResponder = null;
  if (typeof fn === 'function') fn(); else routes.bandeja();
};

