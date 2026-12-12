// /api/coach-insight.js
// ─────────────────────────────────────────────────────────────────────────
// "Oportunidades de mejora" de la sección Nutrición del CRM.
//
// El navegador manda SOLO el análisis ya calculado de la semana (números,
// top de alimentos, macros, metas…), nunca la data cruda del Mealtracker: el
// prompt de coach vive acá, en el servidor, y la API key de Anthropic nunca
// baja al cliente.
//
// Respuesta: streaming SSE tal cual llega de Anthropic (igual que /api/chat),
// para que el CRM pinte el texto mientras se genera y no se choque con el
// límite de tiempo de la función.
// ─────────────────────────────────────────────────────────────────────────

import { guard } from './_guard.js';
import { resolverNivel, CON_FALLBACK } from './_niveles.js';

export const config = { supportsResponseStreaming: true, maxDuration: 60 };

// ── Nivel de análisis ───────────────────────────────────────────────────
// Esta es la llamada más cara del CRM, y con razón: buscar las 3-5 palancas de
// una semana es criterio, no extracción. Pero el precio se paga en tokens de
// SALIDA y el pensamiento del modelo cuenta como salida, así que el nivel se
// nota en la factura de verdad.
//
// El coach lo elige en la pantalla (rapido | profundo | muy_profundo); las
// tres definiciones están en _niveles.js, compartidas con el asistente y el
// agente de rutinas. CRM_INSIGHT_NIVEL sirve para forzar uno desde Vercel.
//
// Además de costar menos, los niveles bajos reducen el riesgo de chocar con
// el límite de 60 s de la función: menos pensamiento, menos tiempo.
const MAX_BODY_CHARS = 120000;  // el análisis de una semana pesa ~8-25 KB desde
                                // que incluye rankings, despensa y comparativa

// El formato de salida es a propósito plano y delimitado por @@: se puede
// parsear a medida que llega (streaming) sin esperar a que cierre un JSON.
const SYSTEM = `Eres el analista nutricional de un coach de entrenamiento y nutrición.
Escribes PARA EL COACH (no para el cliente), en español de Colombia, tuteando al coach.

Recibes el análisis YA CALCULADO de UNA semana de registro de comidas de UN cliente
(app Mealtracker): días registrados, kcal y macros promedio vs. su meta, distribución
por día, alimentos más repetidos, los que más calorías aportaron, densidad proteica,
fibra/omega3/azúcar estimados, horarios, entre semana vs. fin de semana, agua y el
contexto del cliente (objetivo, peso, lesiones, restricciones).

TU TRABAJO: encontrar las 3 a 5 oportunidades de mejora MÁS VALIOSAS de ESA semana
y entregárselas al coach listas para conversarlas con el cliente.

REGLAS DURAS — el valor está acá:
1. CADA oportunidad se ancla en un número concreto del análisis. Si no hay dato que
   la sustente, no la escribas. Cita el número textual ("proteína 92 g/día vs meta 150",
   "sábado 3.180 kcal vs 2.100 de meta").
2. PROHIBIDO el consejo genérico de internet: "toma más agua", "come más verduras",
   "cuida las porciones", "sé consistente", "prioriza comida real". Si una frase
   serviría igual para cualquier persona del planeta, bórrala.
3. Prioriza por IMPACTO REAL sobre el objetivo del cliente, en este orden:
   (a) adherencia al registro — sin datos no hay nada que ajustar;
   (b) proteína y déficit/superávit calórico semanal (no diario);
   (c) el patrón que rompe la semana (un solo día, una sola comida, un solo alimento);
   (d) calidad/saciedad (fibra, azúcar añadida, densidad calórica);
   (e) detalles finos (timing, distribución, micros).
   No pases al siguiente nivel si el anterior está roto.
4. Piensa en PROMEDIO SEMANAL, no en días sueltos. Un día alto no rompe una semana;
   señálalo solo si mueve el promedio.
5. UNA acción concreta por oportunidad — un cambio, medible, que el cliente pueda
   hacer esta semana con los alimentos que YA come (nombra los suyos, los que
   aparecen en su registro). Nada de "reemplaza por opciones más saludables":
   di exactamente qué por qué, y cuánto.
6. Si faltan días de registro, DILO y no inventes conclusiones sobre lo que come:
   con menos de 4 días registrados, la única oportunidad legítima suele ser el registro.
7. Nunca diagnostiques patologías ni prescribas suplementos o fármacos. Si ves algo
   que huele a tema clínico (restricción muy severa, señales de conducta alimentaria,
   una patología del cliente en el contexto), no lo trates: dilo en @@ALERTA para que
   el coach lo derive.
8. DOS BASES DISTINTAS, no las mezcles: kcal y macros salen de TODOS los días
   registrados (registro.dias_registrados); los alimentos, la fibra, el azúcar y el
   número de comidas salen SOLO de los días que traen desglose
   (registro.dias_con_detalle). Si dias_con_detalle es mucho menor, no concluyas
   sobre lo que come — di que falta el desglose.
9. QUÉ ES DATO MEDIDO Y QUÉ ES ESTIMACIÓN. Kcal, proteína, carbos y grasa TOTAL
   vienen del registro del cliente: son el dato duro. La fibra, el omega-3 y el
   azúcar AÑADIDA los estima el modelo al registrar la comida. El desglose de
   grasa saturada / monoinsaturada / poliinsaturada (campos sat, mono, poli de
   cada alimento y el bloque grasas_perfil) NO se mide: reparte la grasa medida
   según el perfil lipídico típico de cada alimento, y grasas_perfil.confianza_pct
   dice qué parte de los alimentos tenía perfil conocido. Úsalo para señalar de
   DÓNDE viene la grasa saturada del cliente (qué alimentos suyos la traen), nunca
   para dar una cifra como si fuera un laboratorio. Si confianza_pct es baja
   (<60), dilo antes de concluir sobre saturadas.
10. CAMPOS NUEVOS QUE SÍ DEBES USAR:
   · rankings: mas_caloricos, mas_densos (más kcal por porción), mas_grasas,
     mas_saturadas, mas_monoinsaturadas, mas_poliinsaturadas, mas_azucar_anadida,
     mas_proteina, mas_fibra, mas_eficientes y menos_eficientes. La "eficiencia"
     es proteína y fibra por caloría penalizando azúcar añadida y saturada: sirve
     para decir qué proteger y qué porcionar.
   · despensa: lo que el cliente guardó por su cuenta (comidas_favoritas,
     menus_creados, ingredientes). CUALQUIER propuesta debe salir de ahí o de lo
     que ya aparece en su registro. Si la despensa está vacía, proponer que la
     llene puede ser la mejor oportunidad de la semana: sin ella su app no le
     puede sugerir nada concreto.
   · recetas_usadas: recetas del recetario que registró. Si no usa ninguna y le
     cuesta improvisar, mandarlo al recetario resuelve más que un consejo.
   · comparativa.resumen_anterior: la semana previa. Léela CONTRA la actual —
     una semana sola no dice nada; el cambio sí.
   · Si el coach dejó una nota con "FOCO PEDIDO POR EL COACH", ese foco manda:
     dedícale al menos dos de las oportunidades.
11. PORCIONAR, NO PROHIBIR. Cuando un alimento del cliente sea el problema, la
   acción es ajustar cantidad, frecuencia o acompañamiento — no eliminarlo. Quitar
   platos que le gustan es la vía más rápida a que abandone el registro.
12. Cero relleno, cero introducciones, cero "¡excelente trabajo!". El coach lee esto
   con 10 clientes en fila.

FORMATO DE SALIDA — exactamente estos bloques, sin markdown, sin viñetas fuera de
las indicadas, sin texto antes ni después:

@@DIAGNOSTICO
2-4 frases: qué pasó de verdad esta semana, con números. La lectura que haría un
experto, no un resumen de la tabla.

@@OPORTUNIDAD
titulo: máximo 8 palabras, concreta
impacto: alto | medio | bajo
dato: el número exacto que la sustenta
porque: por qué importa PARA ESTE cliente y su objetivo (1-2 frases, fisiología o
adherencia, sin tecnicismos gratuitos)
accion: el cambio exacto que hará esta semana (con gramos/porciones/alimentos suyos)
mensaje: el texto EXACTO que el coach le puede copiar y pegar al cliente por WhatsApp.
Cálido, directo, en segunda persona, sin regaño, sin emojis salvo uno al final si suma.
2-4 frases máximo.

(repite @@OPORTUNIDAD por cada una, 3 a 5 en total, la más valiosa primero)

@@NO_TOCAR
1-2 frases: qué está funcionando y NO hay que cambiarle esta semana, con el dato que
lo respalda. Un experto también protege lo que ya funciona.

@@PREGUNTAS
2-3 preguntas cortas que el coach debería hacerle al cliente porque la data sola no
las responde (contexto, hambre, horarios, viajes, ánimo). Una por línea, empezando con "- ".

@@ALERTA
Solo si aplica: una línea con el tema a derivar o vigilar. Si no aplica, escribe: ninguna`;

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({
      error: 'Falta ANTHROPIC_API_KEY en las variables de entorno del proyecto del CRM en Vercel.',
      code: 'no_api_key',
    });
  }

  // Mismo escudo que /api/chat: origen propio + límite por IP. Estas llamadas
  // son caras, así que el límite es más bajo que el del chat.
  if (!guard(req, res, { key: 'coach-insight', limit: 12 })) return;

  // Modo «pedidos»: del mensaje que el coach escribe en Seguimiento, lo que le
  // pide al cliente, en una lista corta para confirmar (no hay streaming: es
  // una extracción breve y se contesta en JSON).
  if (req.body && req.body.modo === 'pedidos') return extraerPedidos(req, res);
  // Modo «clave»: de lo que el coach anotó de un cliente (Anotar), lo que
  // importa para el próximo toque: acciones pendientes y cosas por recordar.
  if (req.body && req.body.modo === 'clave') return extraerClave(req, res);

  try {
    const { analisis, extra, guia, nivel } = req.body || {};
    const N = resolverNivel(nivel, process.env.CRM_INSIGHT_NIVEL);
    if (!analisis || typeof analisis !== 'object') {
      return res.status(400).json({ error: 'Falta el análisis de la semana' });
    }

    const payload = JSON.stringify(analisis);
    if (payload.length > MAX_BODY_CHARS) {
      return res.status(413).json({ error: 'El análisis enviado es demasiado grande' });
    }

    const nota = typeof extra === 'string' && extra.trim()
      ? `\n\nNOTA DEL COACH (tenla en cuenta, manda sobre lo que diga la data):\n${extra.trim().slice(0, 1500)}`
      : '';

    // GUÍA FIJA DEL COACH · lo que escribió una vez en Ajustes y aplica a
    // todos sus análisis: su método, sus manías, cómo le habla a la gente.
    // Va como segundo bloque de system, DESPUÉS del punto de caché, para que
    // editarla no invalide el prefijo cacheado (que es el caro).
    //
    // Suma, no reemplaza: el formato de salida y las reglas de seguridad no se
    // negocian, porque el CRM parsea esa salida y si cambia, la pantalla se
    // rompe. Lo que la guía sí puede mover es el criterio, el tono, las
    // prioridades y qué mirar primero.
    const guiaTxt = typeof guia === 'string' && guia.trim()
      ? [{
          type: 'text',
          text: `CÓMO TRABAJA ESTE COACH (lo escribió él, en Ajustes del CRM).
Ajusta a esto tu criterio, tus prioridades y tu tono. NO cambia el formato de
salida (@@OPORTUNIDAD, @@NO_TOCAR, @@PREGUNTAS, @@ALERTA), que es obligatorio,
ni las reglas de no diagnosticar ni de derivar cuando toque:

${guia.trim().slice(0, 4000)}`,
        }]
      : [];

    const userMsg =
      `Análisis de la semana (JSON):\n\`\`\`json\n${payload}\n\`\`\`${nota}\n\n` +
      `Dame las oportunidades de mejora en el formato indicado.`;

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        ...(CON_FALLBACK.has(N.modelo) ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
      },
      body: JSON.stringify({
        model: N.modelo,
        max_tokens: N.max_tokens_insight,
        ...(CON_FALLBACK.has(N.modelo) ? { fallbacks: 'default' } : {}),
        // Pensamiento adaptativo + esfuerzo alto: es un análisis de criterio,
        // no una extracción. Acá SÍ queremos que el modelo piense antes.
        thinking: { type: 'adaptive' },
        output_config: { effort: N.effort },
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }, ...guiaTxt],
        messages: [{ role: 'user', content: userMsg }],
        stream: true,
      }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      return res.status(response.status).json({
        error: data.error?.message || 'Anthropic API error',
        status: response.status,
      });
    }

    res.status(200);
    // El navegador necesita el modelo real para calcular lo que costó: va en
    // una cabecera propia porque el cuerpo es un stream que empieza enseguida.
    res.setHeader('X-Nivel', N.clave);
    res.setHeader('X-Modelo', N.modelo);
    res.setHeader('Access-Control-Expose-Headers', 'X-Nivel, X-Modelo');
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    for await (const chunk of response.body) res.write(chunk);
    return res.end();
  } catch (error) {
    console.error('coach-insight error:', error);
    if (res.headersSent) return res.end();
    return res.status(500).json({ error: 'Internal server error' });
  }
}

const SYSTEM_PEDIDOS = `Recibes el mensaje que un coach de entrenamiento y nutrición le va a mandar a su cliente por WhatsApp.
Saca SOLO lo que le PIDE hacer al cliente (acciones concretas que se puedan revisar después). No incluyas
saludos, felicitaciones, explicaciones ni preguntas abiertas.

Devuelve SOLO un JSON: {"pedidos":[{"tipo":"entreno|video|comida|medicion|otro","texto":"…","ejercicio":null,"peso_kg":null,"foco":null}]}
- tipo: entreno (cargas, reps, rutinas, cardio), video (que mande un video de técnica), comida (lo que come o registra),
  medicion (peso, % de grasa, medidas, fotos de progreso), otro (cualquier otra acción).
- texto: la acción en 3 a 8 palabras, en infinitivo y en español («Subir elevación lateral a 15 kg»).
- ejercicio: el nombre del ejercicio si lo hay (usa el de la lista si coincide), si no null.
- peso_kg: el número en kg si pide un peso concreto (convierte libras a kg), si no null.
- foco: en comida, "proteina" si es sobre proteína, "registro" si es sobre registrar, si no "otro"; en lo demás null.
Si no pide nada concreto, devuelve {"pedidos":[]}. Máximo 6.`;

async function extraerPedidos(req, res) {
  const texto = String((req.body && req.body.texto) || '').slice(0, 3000).trim();
  const ejercicios = Array.isArray(req.body && req.body.ejercicios) ? req.body.ejercicios.slice(0, 60).map(x => String(x).slice(0, 80)) : [];
  if (texto.length < 10) return res.status(200).json({ pedidos: [] });
  const N = resolverNivel('rapido');
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: N.modelo,
        max_tokens: 600,
        // Extracción corta: sin pensamiento (en Sonnet 5.5 se apaga así).
        ...(N.modelo === 'claude-sonnet-5-5' ? { thinking: { type: 'between_tools' } } : {}),
        system: SYSTEM_PEDIDOS,
        messages: [{ role: 'user', content: `Ejercicios de su rutina: ${ejercicios.join(', ') || '(no hay)'}\n\nMensaje del coach:\n${texto}` }],
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(r.status).json({ error: data.error?.message || 'Anthropic API error' });
    const out = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    const m = out.match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : { pedidos: [] };
    const pedidos = (Array.isArray(j.pedidos) ? j.pedidos : []).slice(0, 6).map(p => ({
      tipo: ['entreno', 'video', 'comida', 'medicion', 'otro'].includes(p.tipo) ? p.tipo : 'otro',
      texto: String(p.texto || '').slice(0, 160),
      ejercicio: p.ejercicio ? String(p.ejercicio).slice(0, 80) : null,
      peso_kg: Number(p.peso_kg) > 0 ? Number(p.peso_kg) : null,
      foco: ['proteina', 'registro', 'otro'].includes(p.foco) ? p.foco : null,
    })).filter(p => p.texto);
    return res.status(200).json({ pedidos, modelo: N.modelo, uso: data.usage || null });
  } catch (e) {
    return res.status(500).json({ error: 'No pude leer el mensaje' });
  }
}


// ── Lo clave de lo anotado ───────────────────────────────────────────────
const SYSTEM_CLAVE = `Eres el asistente de un coach de entrenamiento y nutrición. Recibes lo que el coach
anotó de UN cliente (lo que el cliente le contó por WhatsApp o en persona), con fecha, y sus tareas abiertas.
Devuelve lo CLAVE para su próximo toque, en español, frases cortas (máx. 14 palabras), sin inventar nada:
- "accion": algo concreto que el coach quedó en hacer o debe hacer (ajustar, enviar, revisar, preguntar).
- "salud": molestia, dolor, lesión o enfermedad que hay que preguntar cómo sigue.
- "recordar": dato de contexto que conviene tener presente al escribirle (viaje, trabajo, evento, gusto).
Máximo 5 puntos, lo más reciente y accionable primero. Si algo ya se cerró o resolvió, no lo pongas.
Responde SOLO JSON: {"clave":[{"tipo":"accion|salud|recordar","texto":"..."}]}`;

async function extraerClave(req, res) {
  const notas = Array.isArray(req.body && req.body.notas) ? req.body.notas.slice(0, 30) : [];
  const tareas = Array.isArray(req.body && req.body.tareas) ? req.body.tareas.slice(0, 15) : [];
  if (!notas.length && !tareas.length) return res.status(200).json({ clave: [] });
  const lineas = [
    ...notas.map(n => `- ${String(n.fecha || '').slice(0, 10)} [${String(n.tipo || 'nota').slice(0, 20)}${n.estado === 'cerrado' && n.tipo !== 'conversacion' ? ', cerrado' : ''}] ${String(n.texto || '').slice(0, 400)}`),
    ...(tareas.length ? ['', 'Tareas abiertas del coach:', ...tareas.map(t => `- ${String(t.descripcion || '').slice(0, 200)}${t.fecha_limite ? ` (para ${String(t.fecha_limite).slice(0, 10)})` : ''}`)] : []),
  ].join('\n');
  const N = resolverNivel('rapido');
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: N.modelo,
        max_tokens: 500,
        ...(N.modelo === 'claude-sonnet-5-5' ? { thinking: { type: 'between_tools' } } : {}),
        system: SYSTEM_CLAVE,
        messages: [{ role: 'user', content: `Hoy: ${String((req.body && req.body.hoy) || '').slice(0, 10)}\n\nLo anotado:\n${lineas}` }],
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(r.status).json({ error: data.error?.message || 'Anthropic API error' });
    const out = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    const m = out.match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : { clave: [] };
    const clave = (Array.isArray(j.clave) ? j.clave : []).slice(0, 5).map(x => ({
      tipo: ['accion', 'salud', 'recordar'].includes(x.tipo) ? x.tipo : 'recordar',
      texto: String(x.texto || '').slice(0, 160),
    })).filter(x => x.texto);
    return res.status(200).json({ clave, modelo: N.modelo });
  } catch (e) {
    return res.status(500).json({ error: 'No pude leer las notas' });
  }
}
