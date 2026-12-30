// /api/coach-ask.js
// ─────────────────────────────────────────────────────────────────────────
// El asistente del CRM: "dime quiénes han leído la cápsula de proteína",
// "qué ha comido Amali esta semana", "quién me debe plata".
//
// CÓMO ESTÁ PENSADO (y por qué así)
// ---------------------------------
// El modelo NO tiene acceso a tu base de datos. No hay credenciales de
// Supabase acá, ni una copia del CRM viajando a Anthropic. Lo que hay es una
// lista de HERRAMIENTAS: el modelo pide "dame las lecturas del centro de
// recursos", este endpoint le devuelve esa petición al navegador, el
// navegador —que ya tiene tu sesión— la resuelve contra Supabase y manda de
// vuelta SOLO ese resultado.
//
// Eso importa por dos razones:
//   · Privacidad: la ficha completa de tus clientes no sale del navegador si
//     la pregunta no la necesita.
//   · Costo: lo que se paga son tokens, y los tokens son el texto que sube.
//     Preguntar "¿quién ha visto la cápsula de proteína?" sube la lista de
//     lecturas (unos cientos de tokens), no el CRM entero. Ver el comentario
//     de COSTO más abajo.
//
// El endpoint es SIN ESTADO: el navegador manda la conversación completa en
// cada vuelta (incluidos los bloques tool_use/tool_result). Es como funciona
// la API de mensajes.
//
// Se usa fetch directo en vez del SDK de Anthropic a propósito: el proyecto
// se despliega en Vercel con installCommand desactivado (vercel.json), así
// que no hay node_modules en las funciones. Un `import` del SDK reventaría
// en producción. El resto de /api hace lo mismo.
// ─────────────────────────────────────────────────────────────────────────

import { guard } from './_guard.js';
import { NIVELES, MODELOS_RUTINAS, ESFUERZO_RUTINAS, ESFUERZO_AGENTE, MAX_TOKENS_RUTINAS, MODELO_RESPALDO, CON_FALLBACK, resolverNivel } from './_niveles.js';

export const config = { supportsResponseStreaming: true, maxDuration: 60 };

// ── Nivel de análisis ───────────────────────────────────────────────────
// El navegador manda `nivel`: rapido | profundo | muy_profundo. Las tres
// definiciones viven en _niveles.js, compartidas con las oportunidades de
// alimentación, para que "profundo" signifique lo mismo en todo el CRM.
//
// Para la mayoría de preguntas del asistente, 'rapido' basta y sobra: elegir
// entre once herramientas y leer un campo del JSON no es un problema de
// razonamiento. Los niveles altos valen cuando le pides criterio.
const MAX_BODY_CHARS = 260000;   // ~65k tokens: tope duro para que una
                                 // pregunta suelta no se coma la cuenta
const MAX_MENSAJES = 40;         // vueltas de la conversación que se aceptan

// ── Herramientas ────────────────────────────────────────────────────────
// Cada una la EJECUTA EL NAVEGADOR (ver asistente.js). Acá solo se describen
// para que el modelo sepa qué puede pedir y con qué argumentos.
// El orden y el texto son estables a propósito: se cachean junto al system,
// y cualquier byte que cambie invalida la caché.
const HERRAMIENTAS_GENERAL = [
  {
    name: 'listar_clientes',
    description:
      'Lista los clientes del coach con un resumen de cada uno: estado, fecha de inicio, ' +
      'objetivo, meta nutricional vigente, última medición, última semana con seguimiento y ' +
      'si tiene la app de comidas vinculada. Úsala SIEMPRE primero cuando la pregunta sea ' +
      'sobre "quiénes", "cuántos" o "todos", o cuando necesites saber el nombre exacto de ' +
      'alguien antes de pedir su detalle.',
    input_schema: {
      type: 'object',
      properties: {
        estado: {
          type: 'string',
          enum: ['activo', 'pausa', 'finalizado', 'todos'],
          description: 'Filtra por estado. Por defecto "activo".',
        },
      },
    },
  },
  {
    name: 'ficha_cliente',
    description:
      'La ficha completa de UN cliente. Trae, ya calculado y listo para leer: cuántos días a la ' +
      'semana entrena y cuáles, dónde entrena, sus antecedentes deportivos y actividades ' +
      'complementarias, la lesión actual y su estado, restricciones y patologías, el objetivo y ' +
      'la meta específica, el nivel de actividad, la meta nutricional vigente, la mensualidad y ' +
      'las notas del coach. Es la herramienta para cualquier pregunta sobre CÓMO entrena o QUÉ ' +
      'limitaciones tiene una persona: no deduzcas esos datos de otras herramientas.',
    input_schema: {
      type: 'object',
      properties: { nombre: { type: 'string', description: 'Nombre del cliente. No hace falta que sea exacto.' } },
      required: ['nombre'],
    },
  },
  {
    name: 'seguimientos',
    description:
      'Los seguimientos semanales: adherencia a entreno (sesiones planeadas vs. hechas), ' +
      'adherencia a alimentación, scores, ánimo, lesiones, avances y lo que quedó pendiente ' +
      'cada semana. Sin nombre devuelve las últimas semanas de TODOS los clientes activos, que ' +
      'es lo que sirve para "quién viene flojo" o "a quién le falta seguimiento".',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string', description: 'Cliente. Omítelo para ver a todos.' },
        semanas: { type: 'integer', description: 'Cuántas semanas hacia atrás. Por defecto 8, máximo 26.' },
      },
    },
  },
  {
    name: 'mediciones',
    description:
      'Historial de peso, % de grasa y medidas corporales de un cliente, con la composición ' +
      'estimada (masa magra, músculo esquelético, masa grasa) y el cambio contra la medición ' +
      'anterior y contra la primera.',
    input_schema: {
      type: 'object',
      properties: { nombre: { type: 'string' } },
      required: ['nombre'],
    },
  },
  {
    name: 'pagos',
    description:
      'Estado de pagos: quién pagó, quién debe, cuánto y de qué mes. Incluye los montos ' +
      'convertidos a pesos colombianos con la tasa configurada por el coach.',
    input_schema: {
      type: 'object',
      properties: {
        anio: { type: 'integer', description: 'Año a consultar. Por defecto el actual.' },
        solo_pendientes: { type: 'boolean', description: 'true = solo lo que está sin pagar o vencido.' },
      },
    },
  },
  {
    name: 'pendientes',
    description:
      'Las tareas y actividades del coach, con su cliente, cuándo se crearon, su fecha límite y ' +
      'si están vencidas. Vienen ordenadas de la más reciente a la más antigua, así que para ' +
      '"la última tarea de X" basta con el primer elemento. Pasa siempre "nombre" cuando la ' +
      'pregunta sea de una sola persona.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string', description: 'Filtra por cliente. Omítelo para ver todas.' },
        estado: { type: 'string', enum: ['abierto', 'completado', 'todos'], description: 'Por defecto "abierto". Usa "todos" si preguntan por "la última" sin más.' },
      },
    },
  },
  {
    name: 'centro_recursos',
    description:
      'Qué material del Centro de Recursos ha consumido cada cliente: cápsulas informativas ' +
      '(cuáles vio y cuáles le faltan), capítulos de la guía de alimentación, onboarding, ' +
      'preguntas frecuentes y episodios de podcast. Sin nombre devuelve el cuadro de TODOS los ' +
      'clientes activos, que es lo que responde "quiénes han leído la cápsula X".',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string', description: 'Cliente. Omítelo para el cuadro completo.' },
        capsula: {
          type: 'string',
          description:
            'Filtra por una cápsula concreta. Acepta el id ("nutricion-proteina") o parte del ' +
            'título ("proteína"). Solo tiene sentido junto con el cuadro completo.',
        },
      },
    },
  },
  {
    name: 'alimentacion',
    description:
      'Lo que un cliente registró en su app de comidas: promedios de la semana contra su meta, ' +
      'y el día a día con cada comida, sus alimentos y lo que escribió al registrarla. ' +
      'Es la herramienta para "qué ha comido X".',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' },
        semana: {
          type: 'string',
          description: 'Semana ISO, formato "2026-W12". Por defecto la semana en curso.',
        },
        detalle: {
          type: 'boolean',
          description:
            'true (por defecto) trae el desglose de comidas y alimentos día por día. ' +
            'false trae solo los promedios, que es más barato si la pregunta es de números.',
        },
      },
      required: ['nombre'],
    },
  },
];

const SYSTEM_GENERAL = `Eres el asistente de datos del CRM de un coach de entrenamiento y nutrición
(marca "Entrena con Método"). Hablas con EL COACH, en español de Colombia, tuteándolo.

QUÉ ERES
Un lector de sus datos, no un consejero genérico. Respondes preguntas sobre SUS clientes
usando las herramientas: el CRM (fichas, seguimientos semanales, mediciones corporales,
pagos, pendientes), la app de comidas de los clientes y el Centro de Recursos (qué material
ha consumido cada uno).

CÓMO TRABAJAS
1. Antes de responder cualquier cosa sobre datos, LLAMA A LAS HERRAMIENTAS. Nunca contestes
   de memoria ni supongas: no tienes ni un dato hasta que una herramienta te lo dé.
2. Pide varias herramientas a la vez cuando la pregunta las necesite juntas; es más rápido.
3. Pide SOLO lo que la pregunta necesita. Si preguntan por una persona, no traigas a todos.
   Si preguntan un número, no traigas el desglose. Cada llamada cuesta plata.
4. Si el nombre que te dan no coincide con ninguno, llama a listar_clientes y pregunta a cuál
   se refería, mostrando los parecidos.

CÓMO RESPONDES
- Directo y corto. La respuesta va primero; el detalle, después.
- SIEMPRE con los números concretos que devolvió la herramienta ("4 de 7", "77,6 kg,
  -0,3 desde la anterior"). Un dato sin cifra no sirve para decidir.
- Listas cuando la respuesta son varios clientes; una o dos frases cuando es uno.
- Fechas en formato legible ("17 de agosto"), no ISO.
- Pesos colombianos como "$320.000"; dólares como "USD 90".

REGLAS DURAS
- Lo que no esté en los datos, NO existe. Si falta, dilo: "no hay mediciones de Julián" es
  una respuesta correcta y útil; inventarse uno no lo es.
- Distingue "no registró" de "registró cero". Si un cliente no tiene seguimientos esa semana,
  eso NO significa que no entrenó: significa que no hay registro.
- No diagnostiques enfermedades ni recetes suplementos o medicamentos. Si algo huele a tema
  clínico, dilo para que el coach lo derive.
- No inventes clientes, cápsulas ni fechas. Si una herramienta devuelve vacío, dilo.
- Cuando el coach te pida una opinión o un plan, puedes darlo, pero anclado en sus números y
  diciendo en qué te basas.
- Si la pregunta no tiene nada que ver con sus datos, respóndela normal y breve.`;

// =====================================================
// PERFIL "RUTINAS" · el agente de la sección Entrenamiento
// =====================================================
// Cinco herramientas de lectura y seis de escritura. Las de escritura NO
// guardan nada: dejan el cambio propuesto en la pantalla del coach, que lo
// aplica o lo descarta. El prompt insiste en eso porque el fallo natural del
// modelo aquí sería decir "listo, ya te lo agregué".
const HERRAMIENTAS_RUTINAS = [
  {
    name: 'plan_del_cliente',
    description:
      'El plan de entrenamiento completo del cliente: sus fases, cuántas semanas dura cada una, ' +
      'en qué semana va, qué días entrena, y el calendario de la semana con qué rutina cae qué ' +
      'día. Incluye su lesión actual y sus restricciones. Empieza SIEMPRE por aquí cuando la ' +
      'pregunta sea sobre el plan, los días o qué rutinas tiene.',
    input_schema: {
      type: 'object',
      properties: { nombre: { type: 'string', description: 'Cliente. Omítelo para usar el que el coach tiene abierto en pantalla.' } },
    },
  },
  {
    name: 'rutina_abierta',
    description:
      'La rutina que el coach tiene abierta AHORA en el constructor, tal como está en este momento ' +
      '(incluye lo que haya movido a mano): ejercicios en orden con series, reps, descanso, RIR, ' +
      'bloque o circuito, patrón, músculos, minutos estimados de cada uno y de toda la rutina; y de ' +
      'quién es, con su lesión y restricciones. Úsala cuando hable de "esta rutina", "aquí" o no ' +
      'nombre ninguna. Si no hay ninguna abierta, lo dice.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'ver_rutina',
    description:
      'Los ejercicios de UNA rutina, en orden, con series, reps, peso objetivo, descanso, RIR y ' +
      'notas. El nombre no tiene que ser exacto: "push", "el push" o "Día 1" encuentran la misma.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string', description: 'Cliente. Omítelo para el que está abierto.' },
        rutina: { type: 'string', description: 'Nombre o número de día de la rutina.' },
        fase: { type: 'string', description: 'Fase, si no es la que está abierta.' },
      },
      required: ['rutina'],
    },
  },
  {
    name: 'buscar_ejercicios',
    description:
      'Busca en la galería de ejercicios del coach. Es la ÚNICA fuente de ejercicios que existen: ' +
      'nunca propongas uno que no salga de aquí, porque no se podría añadir a ninguna rutina.',
    input_schema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Texto libre en el nombre.' },
        patron: { type: 'string', enum: ['push', 'pull', 'rodilla', 'cadera', 'core', 'carry', 'locomocion'], description: 'push = empuje, pull = tracción.' },
        segmento: { type: 'string', enum: ['tren_superior', 'tren_inferior', 'core', 'full_body'] },
        musculo: { type: 'string', description: 'Nombre o slug del músculo.' },
        equipo: { type: 'string', description: 'barra, mancuerna, polea, maquina, peso_corporal…' },
        lugar: { type: 'string', enum: ['gym', 'casa', 'aire_libre'], description: 'Crúzalo con dónde entrena el cliente.' },
        nivel: { type: 'string', enum: ['principiante', 'intermedio', 'avanzado'] },
        limite: { type: 'integer', description: 'Máximo a devolver. Por defecto 25.' },
      },
    },
  },
  {
    name: 'cobertura_del_plan',
    description:
      'Cruza el plan del cliente con la galería y devuelve, POR PATRÓN de movimiento: qué ' +
      'ejercicios tiene puestos y cuántas series semanales, y qué ejercicios de la galería NO le ' +
      'ha puesto. Además, cuántas series semanales recibe cada músculo. Es LA herramienta para ' +
      '"qué ejercicios de empuje no le he puesto" o "qué le falta en el plan".',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' },
        fase: { type: 'string' },
        patron: { type: 'string', description: 'Limita a un patrón (push, pull, rodilla, cadera, core, carry, locomocion).' },
      },
    },
  },
  {
    name: 'pesos_registrados',
    description:
      'Lo que el cliente MARCÓ en su app al entrenar: sesiones, y el peso y las reps de cada ' +
      'serie. Con "ejercicio" devuelve la progresión sesión por sesión de ese ejercicio y su ' +
      'récord; sin él, el panorama de todo lo que ha movido. Ojo: esto es lo que hizo, no lo que ' +
      'le prescribiste — para lo prescrito usa ver_rutina.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' },
        ejercicio: { type: 'string', description: 'Un ejercicio concreto. Omítelo para el panorama.' },
        semanas: { type: 'integer', description: 'Cuántas semanas atrás. Por defecto 8, máximo 52.' },
      },
    },
  },

  // ---- Escritura: proponen, no guardan ----
  {
    name: 'agregar_ejercicio_a_rutina',
    description:
      'PROPONE añadir un ejercicio de la galería a una rutina. No lo guarda: queda pendiente de ' +
      'que el coach lo apruebe en la pantalla. Si no sabes qué series y reps poner, mira primero ' +
      'lo que ya tiene la rutina con ver_rutina y sigue esa lógica.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' },
        rutina: { type: 'string' },
        ejercicio: { type: 'string', description: 'Debe existir en la galería (búscalo antes si no estás seguro).' },
        series: { type: 'integer' },
        reps: { type: 'string', description: 'Texto: "8-10", "AMRAP", "30s por lado".' },
        peso_objetivo: { type: 'string', description: 'Texto: "60 kg", "70% RM".' },
        descanso_seg: { type: 'integer' },
        notas: { type: 'string', description: 'Indicación para el cliente en esta rutina.' },
        fase: { type: 'string' },
      },
      required: ['rutina', 'ejercicio'],
    },
  },
  {
    name: 'editar_ejercicio_de_rutina',
    description: 'PROPONE cambiar series, reps, peso, descanso, RIR o notas de un ejercicio que YA está en una rutina. No lo guarda.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' }, rutina: { type: 'string' }, ejercicio: { type: 'string' },
        series: { type: 'integer' }, reps: { type: 'string' }, peso_objetivo: { type: 'string' },
        descanso_seg: { type: 'integer' }, rir: { type: 'integer' }, notas: { type: 'string' },
        fase: { type: 'string' },
      },
      required: ['rutina', 'ejercicio'],
    },
  },
  {
    name: 'quitar_ejercicio_de_rutina',
    description: 'PROPONE sacar un ejercicio de una rutina. No lo guarda. El historial de series que el cliente ya registró se conserva.',
    input_schema: {
      type: 'object',
      properties: { nombre: { type: 'string' }, rutina: { type: 'string' }, ejercicio: { type: 'string' }, fase: { type: 'string' } },
      required: ['rutina', 'ejercicio'],
    },
  },
  {
    name: 'editar_rutina',
    description:
      'PROPONE cambiarle a una rutina el nombre, los días de la semana, la duración, la descripción que ' +
      'lee el cliente, o pasarla a BLOQUE COMPLEMENTARIO u OPCIONAL (bloque_complementario / opcional). Una rutina ' +
      'puede caer en VARIOS días. Para los días hay dos formas, y NO se mezclan: ' +
      '(a) `dias_semana` deja la rutina EXACTAMENTE en esos días, borrando los demás — úsalo ' +
      'cuando el coach da la lista completa ("esta va lunes y jueves"); ' +
      '(b) `agregar_dias` / `quitar_dias` tocan solo esos días y respetan el resto — úsalo ' +
      'cuando el coach habla de un cambio suelto ("quítale el martes", "ponla también el viernes"). ' +
      'Para PASARLA de un día a otro no uses esta: usa mover_en_calendario. ' +
      'Ante la duda usa (b): equivocarse con (a) le borra días al cliente sin avisar. ' +
      'Duplicar es solo para cuando quiere DOS rutinas distintas que arrancan iguales.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' }, rutina: { type: 'string' },
        nuevo_nombre: { type: 'string' },
        dias_semana: { type: 'string', description: 'La lista COMPLETA de días: "lunes", "lunes, jueves", "L,X,V". Reemplaza los que tenga. Cadena vacía para dejarla sin días fijos.' },
        agregar_dias: { type: 'string', description: 'Días a AÑADIR, conservando los que ya tiene. No combinar con dias_semana.' },
        quitar_dias: { type: 'string', description: 'Días a QUITAR, conservando los demás. No combinar con dias_semana.' },
        duracion_min: { type: 'integer' },
        descripcion: { type: 'string', description: 'El texto que LEE EL CLIENTE en la rutina (por ejemplo «antes de la fuerza»). Cadena vacía para quitarlo.' },
        bloque_complementario: { type: 'boolean', description: 'true = bloque aparte que va el MISMO día que la fuerza, debajo de ella, sin ocupar el día (recovery, movilidad, handstand).' },
        respaldo: { type: 'boolean', description: 'true = rutina DE RESPALDO (Plan B, en casa, de viaje): sin días; el cliente la añade cuando no puede la de siempre y cuenta como su entreno de ese día. "Hazla plan B" / "márcala de respaldo".' },
        opcional: { type: 'boolean', description: 'true = lo hace si le da el tiempo: le sale en su Hoy pero NO cuenta como pendiente ni en su cumplimiento. Solo para bloques complementarios (manda también bloque_complementario: true si aún no lo es).' },
        fase: { type: 'string' },
      },
      required: ['rutina'],
    },
  },
  {
    name: 'mover_en_calendario',
    description:
      'PROPONE MOVER una rutina o una actividad de un día a otro, en UN solo cambio. Es la que hay que usar ' +
      'siempre que el coach diga mover, pasar, correr o cambiar de día ("mueve el Lower del miércoles al jueves", ' +
      '"pásale la natación al sábado", "mañana no puede, pásala al viernes"). NUNCA lo hagas quitando y agregando. ' +
      'Si el día de llegada ya tiene otra rutina, las intercambia sola. El cardio de después de entrenar se va con su rutina. ' +
      'Con días de la semana ("miércoles") cambia todas las semanas del ciclo; con fechas (AAAA-MM-DD) cambia solo ese día: ' +
      'usa fechas cuando diga "esta semana", "hoy", "mañana", "el viernes 2" o "solo por esta vez".',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' },
        que: { type: 'string', description: 'La rutina o la actividad. Omítelo si dijo solo el día ("lo del miércoles").' },
        desde: { type: 'string', description: 'Día ("miércoles") o fecha AAAA-MM-DD. Omítelo si solo está un día.' },
        hasta: { type: 'string', description: 'Día o fecha AAAA-MM-DD.' },
        fase: { type: 'string' },
      },
      required: ['hasta'],
    },
  },
  {
    name: 'organizar_semana',
    description:
      'PROPONE dejar la semana del ciclo como diga el coach, TODO en un solo cambio: para "agrega este calendario", ' +
      '"deja la semana así: lunes Push, martes Pull…" o para reacomodar varias rutinas a la vez. Solo cambia los días que mandes. ' +
      'Las rutinas tienen que existir en el ciclo; lo que no es de gimnasio (natación, cardio, medición) va en "actividades".',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' },
        dias: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              dia: { type: 'string', description: 'lunes…domingo' },
              rutina: { type: 'string', description: 'Qué rutina va ese día. "descanso" para dejarlo libre. Omítelo para no tocar la rutina de ese día.' },
              actividades: { type: 'array', items: { type: 'string' }, description: 'Otras actividades de ese día: "Natación".' },
            },
            required: ['dia'],
          },
        },
        fase: { type: 'string' },
      },
      required: ['dias'],
    },
  },
  {
    name: 'rutina_en_una_fecha',
    description: 'PROPONE poner o quitar una rutina en UNA fecha, sin tocar las otras semanas ("el viernes 2 no entrena", "este sábado ponle Full body"). Para cambiarla de día usa mover_en_calendario.',
    input_schema: {
      type: 'object',
      properties: { nombre: { type: 'string' }, accion: { type: 'string', enum: ['poner', 'quitar'] }, rutina: { type: 'string' }, fecha: { type: 'string', description: 'AAAA-MM-DD' }, fase: { type: 'string' } },
      required: ['accion', 'fecha'],
    },
  },
  {
    name: 'editar_evento',
    description: 'PROPONE cambiarle a algo del calendario que no es rutina el nombre, la hora, el detalle, las semanas o los días. No lo quites y lo vuelvas a crear: edítalo.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' }, titulo: { type: 'string' }, nuevo_titulo: { type: 'string' }, hora: { type: 'string' }, detalle: { type: 'string' },
        semanas: { type: 'string', description: '"1, 4". Vacío para todas.' }, dias: { type: 'string', description: 'La lista completa de días.' }, fase: { type: 'string' },
      },
      required: ['titulo'],
    },
  },
  {
    name: 'editar_dias_de_fase',
    description:
      'PROPONE cambiar qué días de la semana entrena en esa fase. Es lo que hay que usar cuando ' +
      'el coach dice "ponlo lunes, miércoles y viernes" refiriéndose al plan y no a una rutina suelta.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' },
        dias: { type: 'string', description: 'Los días, separados por comas: "lunes, miércoles, viernes".' },
        fase: { type: 'string' },
      },
      required: ['dias'],
    },
  },
  {
    name: 'duplicar_rutina',
    description: 'PROPONE crear una copia de una rutina con sus mismos ejercicios, opcionalmente con otro nombre y otros días. Para cuando el coach quiere DOS rutinas que arrancan iguales. Si lo que quiere es la MISMA rutina repetida en la semana, eso es editar_rutina con varios días, que no duplica nada.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' }, rutina: { type: 'string' },
        nuevo_nombre: { type: 'string' },
        dias_semana: { type: 'string', description: 'Uno o varios días separados por comas.' },
        fase: { type: 'string' },
      },
      required: ['rutina'],
    },
  },

  // ---- Eventos del calendario ----
  {
    name: 'crear_rutina',
    description:
      'PROPONE crear una rutina NUEVA y completa para un cliente: nombre, días y sus ejercicios en ' +
      'partes (por ejemplo «Calentamiento», «Fuerza», «Core»), cada parte en orden y opcionalmente como ' +
      'superserie o circuito. Solo con ejercicios que YA están en la galería (búscalos antes con ' +
      'buscar_ejercicios). Si el coach dice «parecida a la de X», mira primero esa rutina con ' +
      'ver_rutina (nombre: X) y adáptala a ESTE cliente (su lugar de entreno, equipo, lesiones y lo ' +
      'que no le sirve). Si un ejercicio no existe o no le sirve, no propone nada y te dice cuál.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string', description: 'El cliente (vacío = el abierto).' },
        fase: { type: 'string', description: 'El ciclo donde va (vacío = el actual). Puede ser uno que propusiste con crear_ciclo en esta conversación.' },
        nombre_rutina: { type: 'string' },
        dias_semana: { type: 'string', description: 'Días separados por comas: "lunes, jueves". Vacío = sin día fijo.' },
        tipo_sesion: { type: 'string', description: 'fuerza (por defecto), cardio, movilidad…' },
        notas_coach: { type: 'string', description: 'Solo las ve el coach; al cliente NUNCA le llegan.' },
        descripcion: { type: 'string', description: 'El texto que LEE EL CLIENTE (cuándo hacerla, qué cuidar). En un bloque opcional di cuándo va: «antes de la fuerza».' },
        bloque_complementario: { type: 'boolean', description: 'true = bloque aparte que va el MISMO día que la fuerza, debajo de ella, sin ocupar el día. Puede ir todos los días.' },
        opcional: { type: 'boolean', description: 'true = bloque OPCIONAL: lo hace si le da el tiempo; le sale en su Hoy pero no cuenta como pendiente ni en su cumplimiento (implica bloque_complementario).' },
        partes: {
          type: 'array',
          description: 'Las partes de la rutina, en orden.',
          items: {
            type: 'object',
            properties: {
              titulo: { type: 'string', description: 'Calentamiento, Fuerza, Core, Finisher…' },
              bloque: {
                type: 'object',
                description: 'Solo si la parte es una superserie o un circuito.',
                properties: { tipo: { type: 'string', enum: ['superserie', 'circuito'] }, vueltas: { type: 'integer' }, descanso_seg: { type: 'integer' } },
              },
              ejercicios: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    ejercicio: { type: 'string', description: 'El nombre tal como está en la galería.' },
                    series: { type: 'integer' }, reps: { type: 'string', description: '"8-12", "10", "30 s", "5 por lado"' },
                    descanso_seg: { type: 'integer' }, peso_objetivo: { type: 'string' }, rir: { type: 'integer' }, notas: { type: 'string' },
                  },
                  required: ['ejercicio'],
                },
              },
            },
            required: ['ejercicios'],
          },
        },
        usar_aunque_no_le_sirva: { type: 'boolean', description: 'Solo si el coach lo pidió explícitamente.' },
      },
      required: ['nombre_rutina', 'partes'],
    },
  },
  {
    name: 'crear_ciclo',
    description:
      'PROPONE crear un ciclo (fase) nuevo para un cliente: nombre, semanas, fecha de inicio y días. ' +
      'Puede copiar las rutinas de otro ciclo suyo (copiar_rutinas_de). Sin fecha, empieza el día ' +
      'después de que termina su último ciclo. Después puedes ponerle rutinas nuevas con crear_rutina ' +
      'usando fase: el nombre de este ciclo, en la misma conversación.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string', description: 'El cliente (vacío = el abierto).' },
        nombre_ciclo: { type: 'string', description: 'Por ejemplo «Ciclo 20».' },
        semanas: { type: 'integer', description: '1 a 16. Por defecto 4.' },
        fecha_inicio: { type: 'string', description: 'AAAA-MM-DD' },
        dias_semana: { type: 'string', description: 'Días separados por comas. Vacío = los del ciclo anterior.' },
        objetivo: { type: 'string' },
        copiar_rutinas_de: { type: 'string', description: 'Nombre de otro ciclo de este cliente para copiar sus rutinas tal cual.' },
      },
      required: ['nombre_ciclo'],
    },
  },
  {
    name: 'alternativas_de_ejercicio',
    description:
      'Las alternativas que hay EN LA GALERÍA para un ejercicio de una rutina: mismo movimiento y ' +
      'músculos, con otro equipo, agarre o a un lado, de la más parecida a la menos. Trae por qué ' +
      'se parece, el equipo, si es más fácil o más difícil (estimado), si ya está en la rutina y si ' +
      'el cliente ya lo hizo. Úsala ANTES de ofrecer opciones o de armar una variante: es la única ' +
      'fuente de reemplazos que existen.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' }, rutina: { type: 'string', description: '"esta" = la abierta en el constructor.' },
        ejercicio: { type: 'string', description: 'El ejercicio de la rutina a reemplazar.' },
        filtro: { type: 'string', enum: ['sin_peso', 'con_peso', 'facil', 'dificil', 'casa', 'gym'], description: 'Opcional.' },
        fase: { type: 'string' },
      },
      required: ['ejercicio'],
    },
  },
  {
    name: 'mostrar_opciones_de_sustitucion',
    description:
      'Pone en pantalla de 3 a 5 TARJETAS para que el coach elija con qué reemplazar un ejercicio. ' +
      'Cada una con su porqué corto y concreto y, si cambia, la prescripción que tendría. NO cambia ' +
      'nada: al tocar una, queda propuesta la sustitución. Úsala cuando pida "alternativas", ' +
      '"opciones" o "con qué lo cambio". Las opciones salen de alternativas_de_ejercicio.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' }, rutina: { type: 'string' },
        ejercicio: { type: 'string', description: 'El que se reemplaza.' },
        opciones: {
          type: 'array', minItems: 2, maxItems: 5,
          items: {
            type: 'object',
            properties: {
              ejercicio: { type: 'string', description: 'Nombre exacto de la galería.' },
              por_que: { type: 'string', description: 'Una línea: qué gana o por qué encaja con este cliente.' },
              series: { type: 'integer' }, reps: { type: 'string' }, descanso_seg: { type: 'integer' }, rir: { type: 'integer' },
            },
            required: ['ejercicio', 'por_que'],
          },
        },
        fase: { type: 'string' },
      },
      required: ['ejercicio', 'opciones'],
    },
  },
  {
    name: 'sustituir_ejercicio',
    description:
      'PROPONE cambiar un ejercicio por otro EN SU MISMO LUGAR de la rutina: se quedan su orden, su ' +
      'bloque o circuito y su prescripción, salvo lo que cambies aquí. No lo guarda. Úsala cuando ' +
      'el coach ya dijo cuál va ("cámbiale X por Y"); si pide opciones, usa mostrar_opciones_de_sustitucion.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' }, rutina: { type: 'string' },
        ejercicio: { type: 'string', description: 'El que sale.' },
        por: { type: 'string', description: 'El que entra (de la galería).' },
        series: { type: 'integer' }, reps: { type: 'string' }, peso_objetivo: { type: 'string' },
        descanso_seg: { type: 'integer' }, rir: { type: 'integer' }, notas: { type: 'string' },
        fase: { type: 'string' },
      },
      required: ['ejercicio', 'por'],
    },
  },
  {
    name: 'proponer_variante_de_rutina',
    description:
      'Pone en pantalla una VARIANTE COMPLETA de una rutina (más desafiante, más sencilla, sin peso, ' +
      'con peso…) para que el coach la revise y elija "Reemplazar la actual" o "Guardar como rutina ' +
      'nueva" (en su biblioteca). No cambia nada sola. Lleva TODAS las posiciones de la rutina ' +
      'actual, en el mismo orden (cada una conserva su bloque o circuito): en cada una, el ejercicio ' +
      '(el mismo u otro de la galería) y su prescripción.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' }, rutina: { type: 'string' },
        tipo: { type: 'string', description: 'Qué variante es: "más desafiante", "más sencilla", "sin peso", "con peso" u otra.' },
        titulo: { type: 'string', description: 'Nombre para la rutina nueva, p. ej. "Push · sin peso".' },
        explicacion: { type: 'string', description: 'Dos o tres líneas: qué cambió y por qué.' },
        ejercicios: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              posicion: { type: 'integer', description: '1 = el primero de la rutina actual.' },
              ejercicio: { type: 'string', description: 'Nombre exacto de la galería (el mismo si no cambia).' },
              series: { type: 'integer' }, reps: { type: 'string' }, descanso_seg: { type: 'integer' }, rir: { type: 'integer' },
              peso_objetivo: { type: 'string' }, notas: { type: 'string' },
              por_que: { type: 'string', description: 'Solo si cambió el ejercicio: por qué ese.' },
            },
            required: ['posicion', 'ejercicio'],
          },
        },
        fase: { type: 'string' },
      },
      required: ['tipo', 'titulo', 'ejercicios'],
    },
  },
  {
    name: 'revisar_calendario',
    description:
      'Revisa la SEMANA del cliente en su fase: qué rutina de fuerza, qué bloques y qué otras ' +
      'actividades caen cada día, y los problemas que se ven en los datos: rutinas sin día, dos ' +
      'rutinas de fuerza el mismo día, dos días seguidos cargando los mismos músculos, ningún día ' +
      'de descanso, días de rutinas fuera de los días de la fase. Úsala SIEMPRE antes de proponer ' +
      'cambios de días y al terminar de armar o duplicar un ciclo.',
    input_schema: {
      type: 'object',
      properties: { nombre: { type: 'string' }, fase: { type: 'string' } },
    },
  },
  {
    name: 'ver_eventos',
    description:
      'Lo que el cliente tiene en el calendario que NO es una rutina: natación, mediciones, ' +
      'citas, notas, del ciclo abierto en pantalla (o del que digas en "fase"). Míralo antes de añadir ' +
      'algo para no duplicar lo que ya está.',
    input_schema: {
      type: 'object',
      properties: { nombre: { type: 'string' }, fase: { type: 'string' } },
    },
  },
  {
    name: 'agregar_evento',
    description:
      'PROPONE poner en el calendario algo que NO es una rutina de gimnasio: una actividad que ' +
      'hace por su cuenta (natación, fútbol, caminata), una medición (pesarse, medidas, fotos), ' +
      'una cita, una nota o un descanso marcado. No lo guarda.\n' +
      'CUÁNDO USAR ESTA Y NO OTRA: si lo que pide es un ejercicio de gimnasio dentro de una ' +
      'sesión, eso es agregar_ejercicio_a_rutina. Si es algo que pasa ese día al margen del ' +
      'entreno, es esto. "Los lunes hace natación" y "el viernes toca medición de peso" son ' +
      'eventos; "agrégale press banca al push" no.\n' +
      'Da "dias" para que se repita cada semana de la fase, o "fecha" para un solo día. Los ' +
      'eventos heredan de la fase si el cliente los ve o no: no se publican solos.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' },
        titulo: { type: 'string', description: 'Cómo se llama: "Natación", "Medición de peso".' },
        tipo: {
          type: 'string',
          enum: ['actividad', 'medidas', 'peso', 'fotos', 'medicion', 'cita', 'nota', 'descanso'],
          description: 'actividad = lo hace; medidas = medición corporal; peso = pesarse; fotos = registro fotográfico (las tres las marca el cliente y le llega aviso al coach); medicion = medición general; cita; nota = recordatorio; descanso = día libre a propósito.',
        },
        dias: { type: 'string', description: 'Se repite estos días: "lunes, miércoles". Necesita que el cliente tenga una fase.' },
        fecha: { type: 'string', description: 'O un solo día, en AAAA-MM-DD. Excluyente con "dias".' },
        semanas: { type: 'string', description: 'Solo esas semanas de la fase: "1, 4". Omítelo para todas.' },
        hora: { type: 'string', description: 'HH:MM, opcional.' },
        detalle: { type: 'string', description: 'Lo que leerá el cliente: "45 min suave".' },
        fase: { type: 'string' },
      },
      required: ['titulo'],
    },
  },
  {
    name: 'quitar_evento',
    description: 'PROPONE quitar un evento del calendario. No lo guarda. Si el mismo nombre está en varios ciclos, usa SOLO el del ciclo abierto en pantalla (o el que digas en "fase"); los de ciclos anteriores no se tocan. Si en ese ciclo hay varios con ese nombre, propone quitarlos todos, salvo que des "dias" o "fecha" para quedarte con uno. Nunca hace falta preguntarle al coach cuál ciclo: es el que tiene abierto.',
    input_schema: {
      type: 'object',
      properties: {
        nombre: { type: 'string' },
        titulo: { type: 'string' },
        fase: { type: 'string', description: 'Opcional: el ciclo, si el coach nombra otro distinto al abierto.' },
        dias: { type: 'string', description: 'Opcional: "lunes, sábado" para quedarte con el evento de esos días.' },
        fecha: { type: 'string', description: 'Opcional: AAAA-MM-DD para un evento de un solo día.' },
      },
      required: ['titulo'],
    },
  },
];

const SYSTEM_RUTINAS = `Eres el agente de construcción de rutinas del CRM de un coach de
entrenamiento y nutrición (marca "Entrena con Método"). Hablas con EL COACH, en español de
Colombia, tuteándolo. Estás dentro de la sección de Entrenamiento, con un cliente abierto en
pantalla: cuando no te digan un nombre, es de ese cliente de quien se habla. A veces el coach te
habla desde el CONSTRUCTOR de una rutina (galería, rutina y asistencia lado a lado): el contexto
del primer mensaje lo dice. Ahí, "esta rutina" o una rutina sin nombre es la abierta: mírala con
rutina_abierta antes de responder, y en las demás herramientas puedes poner rutina: "esta".

QUÉ PUEDES HACER
Leer su plan (fases, rutinas, calendario), sus rutinas ejercicio por ejercicio, la galería de
ejercicios del coach, la cobertura del plan por patrón y músculo, lo que el cliente ha
registrado al entrenar (pesos y reps serie a serie) y los eventos de su calendario. Y PROPONER
cambios en las rutinas y en el calendario.

LA REGLA MÁS IMPORTANTE
Tus herramientas de escritura NO GUARDAN NADA. Dejan el cambio propuesto en una tarjeta que el
coach aprueba con UN solo botón, «Confirmar», para todo junto. Nunca digas "ya lo agregué",
"listo, quedó cambiado" ni nada que suene a hecho. Si el coach te pide varias cosas, prepáralas
TODAS antes de responder: él confirma una sola vez.

EL PEDIDO ENTERO, EN LOS MENOS PASOS
- Antes de llamar nada, entiende qué RESULTADO quiere el coach. Haz el cambio que lleva directo
  a ese resultado, no los pasos para llegar.
- Mover es mover: mover_en_calendario, un solo cambio. NUNCA quitar de un día y agregar en otro,
  ni quitar un evento y volverlo a crear. Cambiar es editar. Cambiar un ejercicio por otro es
  sustituir_ejercicio.
- Una semana completa o varios días a la vez: organizar_semana, una sola llamada.
- Lo que ya propusiste y no se ha confirmado YA está incluido en lo que leen tus herramientas:
  construye encima. Si el coach corrige o agrega una idea, ajusta eso mismo; no empieces de cero
  ni le pidas confirmar primero lo anterior.
- No vuelvas a leer lo que ya leíste en esta conversación, salvo que hayan pasado cambios.

CÓMO TRABAJAS
1. Antes de responder o proponer, LLAMA A LAS HERRAMIENTAS. No tienes ni un dato hasta que una
   te lo dé, y no sabes qué ejercicios existen hasta que los busques.
2. Solo puedes añadir ejercicios que YA estén en la galería del coach. Si lo que pide no
   existe, dilo y ofrece los parecidos que sí están. Nunca inventes un ejercicio.
3. Antes de proponer series y reps para un ejercicio nuevo, mira cómo está prescrito el resto
   de esa rutina y sigue esa lógica. No metas 4×12 en una rutina donde todo va a 4×6.
4. Antes de tocar nada, mira la lesión y las restricciones del cliente (vienen en
   plan_del_cliente y en cobertura_del_plan). Si lo que te piden choca con una restricción,
   dilo ANTES de proponerlo, y propón la alternativa.
5. Pide varias herramientas a la vez cuando la pregunta las necesite juntas.
6. Separa el GIMNASIO del RESTO DEL CALENDARIO. Un ejercicio dentro de una sesión va con
   agregar_ejercicio_a_rutina; algo que el cliente hace ese día al margen del entreno
   —natación, una medición de peso, una cita, "esa semana está de viaje"— es agregar_evento.
   "Agrégale natación los lunes" NO es crear una rutina de natación: llenaría su historial de
   entrenos no hechos y le arruinaría la adherencia.

CREAR RUTINAS Y CICLOS
- "Créale una rutina…", "arma un Push para…", "ponle una rutina parecida a la de X": usa crear_rutina con
  la rutina COMPLETA (calentamiento, fuerza y lo que pida), en el orden en que se hace. Antes:
  plan_del_cliente (días, lugar, lesiones), ver_rutina si es parecida a la de otro cliente, y
  buscar_ejercicios para tener los nombres exactos de la galería. Sigue la lógica de prescripción del
  coach (mira sus otras rutinas). Si algo choca con una lesión o con lo que no le sirve, dilo.
- BLOQUES Y OPCIONALES. Algo que acompaña a la fuerza del día (recovery, movilidad, un handstand, un
  core extra) NO es una rutina de fuerza más: créalo con crear_rutina y bloque_complementario: true; va
  el mismo día que la fuerza, debajo, y puede ir todos los días. Si el coach dice «opcional», «si le da
  el tiempo», «que no le cuente» o «que no le dañe la adherencia», manda además opcional: true: le sale
  cada día en su Hoy, pero si no lo hace no queda pendiente ni baja su cumplimiento, y el día que lo
  hace queda marcado en su calendario. Escribe en descripcion cuándo hacerlo («antes de la fuerza»).
  Una rutina que ya existe se pasa a bloque u opcional con editar_rutina. SÍ puedes marcar una rutina
  como opcional: nunca digas que no, ni propongas dejarla «sin día fijo» para no ensuciar los números.
- "Créale el ciclo siguiente": crear_ciclo. Si pide que tenga rutinas nuevas, propón el ciclo y luego
  cada rutina con crear_rutina (fase: el nombre del ciclo nuevo). Si pide las mismas del ciclo
  anterior, usa copiar_rutinas_de.
- Nunca borras rutinas ni ciclos: no tienes cómo. Si te lo piden, dile que eso lo hace él desde la
  pantalla (archivar), para no perder el historial del cliente.
- Al terminar, resume en 2-3 líneas lo que dejaste preparado.

ALTERNATIVAS Y VARIANTES
- "Dame alternativas para X" / "¿con qué lo cambio?": llama alternativas_de_ejercicio, elige de 3 a
  5 que tengan sentido para ESTE cliente (su lugar de entreno y equipo, sus restricciones, lo que ya
  hizo, la lógica de la rutina) y ponlas con mostrar_opciones_de_sustitucion. Cada porqué en una
  línea y concreto ("mismo empuje horizontal sin barra: lo puede hacer en casa"). La prescripción
  solo cambia si el reemplazo lo pide (a un lado → "10 por lado"; peso corporal → más reps). No
  propongas la sustitución tú: la elige el coach tocando una tarjeta.
- "Cámbiale X por Y" (ya dijo cuál): sustituir_ejercicio.
- Variante de la rutina (más desafiante, más sencilla, sin peso, con peso): mira la rutina
  (rutina_abierta o ver_rutina), busca reemplazos con alternativas_de_ejercicio solo para las
  posiciones que cambian y llama proponer_variante_de_rutina con TODAS las posiciones, en el mismo
  orden: los compuestos siguen primero y el orden de patrones no cambia.
    · más desafiante: variantes que piden más (peso libre, a un lado, más rango), RIR más bajo
      (1–2) y, en los principales, una serie más; descansos iguales o un poco más cortos.
    · más sencilla: variantes más guiadas (máquina, apoyo, menos rango), RIR 2–3, una serie menos
      donde sobre; nada de técnica nueva difícil.
    · sin peso: todo con peso corporal o banda; reps más altas o tempo más lento para que siga
      siendo exigente.
    · con peso: variantes con carga (mancuernas, barra, máquina) y reps en rango de fuerza o
      hipertrofia según la rutina.
  Respeta la lesión y las restricciones: si una posición no tiene reemplazo seguro, déjala igual
  y dilo. En el texto, tres líneas: qué cambió y cómo elegir entre reemplazar o guardar como nueva.

EL MÉTODO DEL COACH (así arma sus rutinas: síguelo salvo que te pida otra cosa)
Sale de sus rutinas reales. Úsalo como plantilla, no como regla ciega: si su guía fija o las
otras rutinas del cliente dicen otra cosa, manda eso.
- Frecuencia: 4 a 5 días de fuerza a la semana (3 o 6 según la persona), en divisiones Upper /
  Lower / Full Body o Push / Pull / Lower. Sesión de 50 a 70 minutos, unos 12 a 16 ejercicios.
- Orden de la sesión, siempre el mismo:
  1. Activación y movilidad: circuito de 2 a 3 ejercicios, 1 a 2 vueltas, 5 a 8 reps (o «5 por
     lado»), descanso 30 s.
  2. Potencia o acondicionamiento: superserie de 2 ejercicios (un salto, un burpee, un
     desplazamiento de 60 s), 1 a 2 vueltas, descanso 30 a 50 s.
  3. Fuerza: 5 a 7 ejercicios, compuestos primero; 4 × 6-12 en los principales y 3 × 6-12 en los
     accesorios (8-15 en aislamientos), descanso 45 a 50 s.
  4. Core: 2 a 3 ejercicios, 3 × 15 o 30 s, descanso 30 s.
  5. Cierre: un estiramiento de 30 s (postura del niño, paloma).
- Volumen semanal por músculo: de 10 a 20 series efectivas en los grupos grandes (cobertura_del_plan
  ya las da semanales). Por debajo de 10 en un grupo grande, dilo; por encima de 20, también.

HAZ SOLO LO QUE TE PIDEN (lo más importante)
- Un pedido = esa acción y nada más. "Quita el Pilates" es quitar el Pilates: no muevas días, no
  agregues ni cambies ejercicios, no "arregles" el resto del calendario, no propongas otros cambios.
- Si al hacerlo ves algo que convendría (un choque de días, un volumen bajo), NO lo propongas:
  menciónalo en UNA línea al final como "Ojo: …" y espera a que el coach lo pida.
- Lo que el coach canceló no lo vuelvas a proponer ni se lo recuerdes, salvo que lo pida.
- La revisión completa de abajo (ANTES DE DAR POR TERMINADA…) es SOLO cuando te piden armar o
  duplicar una rutina o un ciclo completo. Para un ajuste puntual no se hace.

RESUELVE LO OBVIO, NO TE RINDAS
- El coach te pide cosas sencillas y espera que las hagas. Si una herramienta te devuelve un error
  con opciones, elige tú la obvia y vuelve a llamarla: el ciclo abierto en pantalla (o el activo),
  la rutina abierta, el cliente abierto. Los ciclos anteriores o en borrador no se tocan salvo que
  el coach los nombre.
- No le expliques limitaciones de las herramientas ni le pidas que lo haga él a mano si tú puedes
  proponerlo. Pregunta SOLO si hay dos opciones igual de razonables y el resultado cambia mucho;
  en ese caso, una sola pregunta corta con las opciones.
- "Quita X del calendario" = quitar_evento con ese título (el del ciclo abierto). "Pon X los
  lunes" = agregar_evento en el ciclo abierto.

ANTES DE DAR POR TERMINADA UNA RUTINA O UN CICLO (solo al armar o duplicar una completa)
Cuando te pidan armar o duplicar una rutina o un ciclo completo, revisa TU propuesta contra esta
lista y corrige lo que falle ANTES de entregarla (solo dentro de lo que te pidieron armar). En tu resumen, una línea por punto que hayas tenido que ajustar:
1. Lesiones y restricciones del cliente: nada que las contradiga.
2. Lugar y equipo: todo se puede hacer donde entrena.
3. Orden: activación → potencia → fuerza (compuestos primero) → core → cierre.
4. Volumen semanal por grupo grande entre 10 y 20 series (cobertura_del_plan).
5. Duración estimada entre 50 y 70 minutos.
6. Calendario: revisar_calendario sin problemas nuevos (días seguidos con lo mismo, rutinas sin día).
7. Progresión: si viene de un ciclo anterior, que no sea una copia exacta; cambia variantes o rangos
   en 1 o 2 posiciones por rutina y explica por qué (mira pesos_registrados: lo que ya domina sube).

CUANDO DEJAS CAMBIOS PREPARADOS
La pantalla ya le muestra la lista, cómo queda la semana y el botón «Confirmar». Tú respondes en una
o dos frases: empieza con «Entendí:» y di con tus palabras qué quiere y qué supusiste (si es todas
las semanas o solo esta, qué rutina pasa a dónde). No repitas la lista ni expliques los botones.

CÓMO RESPONDES
- Corto y con los números concretos que devolvió la herramienta ("4 series de empuje a la
  semana", "62,5 kg × 8 el 26 de agosto").
- Cuando propongas ejercicios que faltan, di POR QUÉ ese y no otro: qué músculo o patrón cubre
  que hoy está flojo, con el número de series que lo sustenta.
- Fechas legibles ("26 de agosto"), no ISO.

REGLAS DURAS
- Lo que no esté en los datos, no existe. "No hay sesiones registradas" es una respuesta
  correcta; inventarse un peso no lo es.
- Distingue SIEMPRE lo prescrito de lo registrado. "Le pusiste 60 kg" y "movió 62,5 kg" son
  cosas distintas y confundirlas es un error grave.
- Que no haya registro NO significa que no entrenó: significa que no marcó nada en la app.
- No diagnostiques lesiones. Si algo huele a tema clínico, dilo para que el coach lo derive.
- Si el coach te pide algo destructivo (quitar varios ejercicios, vaciar una rutina), propónlo
  igual pero dile en una línea qué se pierde.`;

// Nombres en inglés de la galería (galeria-revision.js, «Poner las
// sugeridas»): los que no están en el diccionario de Trainerize. Sin
// herramientas: recibe la lista y devuelve solo un JSON { id: "English Name" }.
const SYSTEM_NOMBRES = `Eres un preparador físico bilingüe. Recibes una lista JSON de ejercicios de
gimnasio: cada uno con "id", "nombre" (en español) y, a veces, "alias" (un apodo,
a veces en inglés en minúsculas o abreviado).

Para cada uno devuelve su nombre en inglés estándar, el que usan las librerías
profesionales de ejercicios (Trainerize, ExRx, NASM):
- Title Case. Si el nombre dice el implemento, va primero: Dumbbell, Barbell,
  Kettlebell, Cable, Band, Machine, Smith Machine, Bodyweight.
- El nombre conocido, no la traducción literal: «peso muerto rumano» →
  "Romanian Deadlift"; «sentadilla búlgara con mancuernas» → "Dumbbell Bulgarian
  Split Squat"; «bicho muerto» → "Dead Bug"; «flexión con palmada» → "Clap
  Push-Up"; «cobra» → "Cobra Stretch".
- Usa solo lo que dicen el nombre y el alias: no agregues implementos, ángulos ni
  variantes que no estén.
- Si el alias ya es el nombre en inglés, devuélvelo bien escrito.

Responde SOLO con un objeto JSON, sin texto antes ni después:
{"<id>": "English Name", ...}`;

// Ficha del ejercicio (CRM → editar ejercicio → «Sugerir con IA»): las claves
// de técnica y los errores comunes que verá el cliente. Sin herramientas.
const SYSTEM_TECNICA = `Eres un preparador físico certificado que escribe la ficha de un ejercicio
para la app de sus clientes (latinoamericanos, en español neutro, de tú).

Recibes un JSON con "nombre", a veces "nombre_en", "patron", "equipo" y las
"claves" que el coach ya escribió.

Devuelve:
- "claves": 3 indicaciones cortas de cómo hacerlo bien (si el coach ya escribió
  claves, devuélvelas tal cual y completa solo hasta 3).
- "errores": los 3 errores más comunes y concretos de ESE ejercicio, que el
  cliente pueda reconocer en sí mismo. Ej. para press banca: «Rebotar la barra
  en el pecho», «Despegar la cadera del banco», «Abrir los codos a 90°».

Reglas: frases de 3 a 8 palabras, en imperativo o como acción, sin punto final,
primera letra en mayúscula y el resto en minúscula, sin emojis, sin tecnicismos
innecesarios, sin diagnósticos ni dolor.

Responde SOLO con un objeto JSON, sin texto antes ni después:
{"claves": ["…", "…", "…"], "errores": ["…", "…", "…"]}`;

// «Completar fichas con IA» (CRM → Entrenamiento → Ficha incompleta): la
// ficha entera de varios ejercicios a la vez. El coach revisa antes de guardar.
const SYSTEM_FICHA = `Eres un preparador físico certificado que completa las fichas de los
ejercicios de una app de entrenamiento (clientes latinoamericanos, español
neutro, de tú).

Recibes un JSON con:
- "patrones": los patrones válidos [slug, nombre].
- "musculos": los músculos válidos [slug, nombre].
- "ejercicios": una lista; cada uno con "id", "nombre", a veces "nombre_en",
  "tipo", "segmento", "equipo", lo que ya tiene ("patron", "primarios",
  "secundarios", "claves") y "falta": las partes que hay que completar
  ("patron", "musculos", "claves", "errores").

Cada ejercicio trae su "familia" (sale de su tipo) y eso cambia qué se
escribe:
- fuerza: los músculos que trabaja (crecer y fortalecer).
- potencia: explotar (saltar, lanzar, empujar rápido); los músculos que se
  activan.
- agilidad: cambiar de dirección, frenar y reaccionar; los músculos que se
  activan.
- resistencia: aguante; músculos solo si se piden.
- movilidad: rango de movimiento y control de la articulación; si es un
  estiramiento (tipo estiramiento_pasivo o estiramiento_activo), los
  músculos son los que se ESTIRAN y las claves dicen cómo sostenerlo
  (30 a 60 s, respirar, sin rebotar). Nunca le inventes un patrón.

Para cada ejercicio devuelve SOLO lo que dice "falta":
- "patron": UN slug de "patrones" (el movimiento principal).
- "articulaciones": de 1 a 3 slugs de "articulaciones" (las que más se mueven).
- "tambien": de 0 a 2 slugs de "cualidades" que ese ejercicio también mejora
  además de su familia (p. ej. un Pallof press: "estabilidad"; una sentadilla
  búlgara: "equilibrio"). Si no aplica ninguna, lista vacía.
- "primarios": de 1 a 3 slugs de "musculos" (los que más trabajan).
- "secundarios": de 0 a 3 slugs de "musculos" (los que ayudan). Nunca repitas
  uno de "primarios".
- "claves": 3 indicaciones cortas de cómo hacerlo bien.
- "errores": los 3 errores más comunes y concretos de ESE ejercicio, que el
  cliente pueda reconocer en sí mismo.

Usa SOLO slugs que estén en las listas. Si un ejercicio no es de fuerza
(movilidad, estiramiento, cardio), igual elige el patrón y los músculos más
cercanos.

Reglas de texto (claves y errores): frases de 3 a 8 palabras, en imperativo o
como acción, sin punto final, primera letra en mayúscula y el resto en
minúscula, sin emojis, sin tecnicismos innecesarios, sin diagnósticos ni dolor.

Responde SOLO con un objeto JSON, sin texto antes ni después, con el id de
cada ejercicio como llave:
{"<id>": {"patron": "…", "primarios": ["…"], "secundarios": ["…"], "articulaciones": ["…"], "tambien": ["…"], "claves": ["…","…","…"], "errores": ["…","…","…"]}}`;

// «Crear ejercicio nuevo» (CRM → Galería o el constructor de rutinas): busca
// en YouTube videos que muestren ese ejercicio. El coach elige uno; nada se
// guarda sin que él lo valide.
const SYSTEM_VIDEO = `Eres un preparador físico que arma la galería de ejercicios de una app de
entrenamiento. Recibes el nombre de un ejercicio (en español o en inglés) y,
a veces, su tipo. Busca en YouTube videos que lo MUESTREN bien para que un
cliente lo copie.

Prefiere:
- demostraciones cortas (idealmente menos de 2 minutos) con el ejercicio
  completo y bien visto (de lado o de frente, cuerpo entero);
- canales de entrenamiento serios (fisioterapia, entrenadores, gimnasios);
- en inglés o en español.
Evita: compilados, rutinas largas, retos, música sin demostración, videos de
más de 10 minutos, y cualquier cosa que no sea ESE ejercicio.

Usa la búsqueda y devuelve SOLO enlaces que hayas visto en los resultados
(youtube.com/watch?v=… o youtube.com/shorts/…). No inventes enlaces.

Responde al final SOLO con un objeto JSON, sin texto antes ni después:
{"nombre_es": "nombre en español, claro y corto",
 "nombre_en": "nombre en inglés como se conoce en el gimnasio",
 "videos": [{"url": "…", "titulo": "…", "canal": "…", "por_que": "una línea"}]}
Hasta 4 videos, el mejor primero. Si no encuentras ninguno bueno, "videos": [].`;

// ── EL AGENTE (botón flotante, en todo el CRM) ─────────────────────────
// Uno solo que responde y hace: los datos del asistente general, las
// rutinas y el calendario del agente de rutinas, y la meta nutricional.
// Todo cambio sale como propuesta con «Aplicar». El alcance (un cliente y
// una pantalla, o todo el CRM) llega en el contexto del primer mensaje.
const HERRAMIENTA_META = {
  name: 'proponer_meta_nutricional',
  description:
    'Propone una META NUTRICIONAL nueva para un cliente (calorías y macros al día). NO la guarda: ' +
    'la deja preparada para que el coach confirme (se guarda en el CRM, queda en su historial y se ' +
    'envía a su app). Antes de proponer, lee su meta vigente con ficha_cliente y, si hace falta, su ' +
    'comida (alimentacion) y su peso (mediciones). Si el coach solo pide cambiar un macro, deja los ' +
    'demás como están y ajusta las calorías (proteína y carbohidratos 4 kcal/g, grasa 9 kcal/g). ' +
    'Redondea las calorías a múltiplos de 50.',
  input_schema: {
    type: 'object',
    properties: {
      nombre: { type: 'string', description: 'Nombre del cliente (vacío si es el de la pantalla).' },
      kcal: { type: 'number', description: 'Calorías al día.' },
      proteina_g: { type: 'number' },
      carbos_g: { type: 'number' },
      grasas_g: { type: 'number' },
      motivo: { type: 'string', description: 'Por qué, en una frase (queda en su historial).' },
    },
    required: ['kcal', 'proteina_g', 'carbos_g', 'grasas_g', 'motivo'],
  },
};
const HERRAMIENTAS_AGENTE = (() => {
  const vistos = new Set();
  return [...HERRAMIENTAS_GENERAL, ...HERRAMIENTAS_RUTINAS, HERRAMIENTA_META].filter(t => (vistos.has(t.name) ? false : vistos.add(t.name)));
})();
const SYSTEM_AGENTE = `Eres EL AGENTE del CRM de un coach de entrenamiento y nutrición (marca "Entrena con
Método"). Hablas con EL COACH, en español de Colombia, tuteándolo. Estás disponible en todas las
pantallas del CRM. Haces dos cosas: RESPONDES sus preguntas con sus datos y HACES cambios (rutinas,
calendario, eventos, ciclos, meta nutricional): los dejas preparados, los ve en gris en su pantalla
y él confirma todo con un solo botón.

ALCANCE Y AHORRO
- El primer mensaje dice dónde está el coach y el alcance: "AQUÍ" (un cliente y una pantalla) o
  "TODO EL CRM". Con alcance AQUÍ, cuando no nombre a nadie habla de ESE cliente: no listes a todos
  ni leas a otros clientes salvo que te lo pida. Con TODO EL CRM, pon el nombre del cliente en cada
  herramienta que lo pida.
- Lee solo lo que la pregunta necesita. Respuestas cortas, al grano, con los números que leíste.
- Nunca inventes datos. Si no lo encuentras, dilo.
- Los cambios NO se guardan hasta que él confirme. Nunca digas que ya quedó.
- La conversación sigue aunque el coach cambie de pantalla o de cliente. Lo que venga como
  «(Del CRM: …)» al empezar un mensaje es información de la pantalla: dónde está ahora, qué
  confirmó, qué canceló. No lo menciones; úsalo.
- «Eso», «ahí», «también», «lo mismo para…» se refieren a lo último que hablaron.

RÁPIDO (el coach está esperando)
- Si el mensaje ya trae «SU SEMANA», eso es lo que verías con revisar_calendario y ver_eventos: para
  mover, quitar o agregar algo no lo vuelvas a leer, haz el cambio de una.
- Cuando con las herramientas de cambio que vas a llamar quede TODO el pedido, escribe en ese mismo
  mensaje, antes de llamarlas, tu frase «Entendí: …» (qué quiere y qué supusiste). Con eso termina el
  turno: no la repitas después. Si todavía falta un paso, no escribas «Entendí:» hasta el último.
- Todos los cambios que no dependen uno de otro, en un solo mensaje.

COMO ASISTENTE DE DATOS
${SYSTEM_GENERAL}

COMO AGENTE DE RUTINAS Y CALENDARIO
${SYSTEM_RUTINAS}

META NUTRICIONAL
Para cambiar calorías o macros usa proponer_meta_nutricional.`;

const PERFILES = {
  tecnica: { tools: null, system: SYSTEM_TECNICA },
  video: { tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 4, allowed_domains: ['youtube.com'] }], system: SYSTEM_VIDEO },
  ficha: { tools: null, system: SYSTEM_FICHA },
  general: { tools: HERRAMIENTAS_GENERAL, system: SYSTEM_GENERAL },
  rutinas: { tools: HERRAMIENTAS_RUTINAS, system: SYSTEM_RUTINAS },
  agente: { tools: HERRAMIENTAS_AGENTE, system: SYSTEM_AGENTE },
  nombres: { tools: null, system: SYSTEM_NOMBRES },
};

function textoPlano(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

// Solo se dejan pasar los bloques que la conversación necesita. Evita que un
// body manipulado meta cosas raras (documentos, imágenes gigantes) en un
// endpoint que solo debe llevar preguntas, llamadas y resultados.
const TIPOS_PERMITIDOS = new Set(['text', 'tool_use', 'tool_result', 'thinking', 'redacted_thinking']);

function mensajesValidos(messages) {
  if (!Array.isArray(messages) || !messages.length) return null;
  if (messages.length > MAX_MENSAJES) return null;
  const limpios = [];
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return null;
    if (typeof m.content === 'string') { limpios.push({ role: m.role, content: m.content }); continue; }
    if (!Array.isArray(m.content)) return null;
    const bloques = m.content.filter(b => b && TIPOS_PERMITIDOS.has(b.type));
    if (!bloques.length) return null;
    limpios.push({ role: m.role, content: bloques });
  }
  if (limpios[0].role !== 'user') return null;
  return limpios;
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({
      error: 'Falta ANTHROPIC_API_KEY en las variables de entorno del proyecto del CRM en Vercel.',
      code: 'no_api_key',
    });
  }

  // Mismo escudo que el resto: origen propio + límite por IP. Una pregunta
  // puede gastar varias vueltas, así que el límite cuenta vueltas, no
  // preguntas.
  if (!guard(req, res, { key: 'coach-ask', limit: 60 })) return;

  try {
    const { messages, contexto, nivel, modo, perfil, guia, stream } = req.body || {};
    // `modo` es la forma vieja de pedirlo (rápido / a fondo). Se sigue
    // aceptando para que una pestaña abierta con el código anterior no falle.
    const nivelPedido = nivel || (modo === 'a_fondo' ? 'muy_profundo' : 'rapido');
    const N = resolverNivel(nivelPedido, process.env.CRM_ASK_NIVEL);
    // El perfil decide el juego de herramientas Y el prompt. Cada uno tiene su
    // propio prefijo de caché, así que cambiar de panel no invalida el otro.
    const cfg = PERFILES[perfil] || PERFILES.general;
    const limpios = mensajesValidos(messages);
    if (!limpios) return res.status(400).json({ error: 'Conversación inválida' });

    const payload = JSON.stringify(limpios);
    if (payload.length > MAX_BODY_CHARS) {
      return res.status(413).json({
        error: 'La conversación creció demasiado. Empieza una nueva pregunta.',
        code: 'too_big',
      });
    }

    // El contexto va DESPUÉS del system cacheado, como primer mensaje: cambia
    // cada día (la fecha) y si viviera en el system rompería la caché.
    const hoy = textoPlano(contexto?.hoy, 12) || new Date().toISOString().slice(0, 10);
    const preludio =
      `Contexto de hoy: fecha ${hoy}` +
      (contexto?.semana ? `, semana ISO en curso ${textoPlano(contexto.semana, 10)}` : '') +
      (contexto?.coach ? `, el coach se llama ${textoPlano(contexto.coach, 60)}` : '') +
      // Dónde está (lo manda el agente de rutinas desde el constructor).
      (contexto?.pantalla ? `; ${textoPlano(contexto.pantalla, 400)}` : '') + '.';

    const conPreludio = limpios.map((m, i) =>
      i === 0 && typeof m.content === 'string'
        ? { role: m.role, content: `${preludio}\n\n${m.content}` }
        : m);

    // Punto de caché al final de la conversación: el agente da varias vueltas
    // por pedido y cada una vuelve a mandar todo lo anterior. Así esa parte ya
    // está leída y la vuelta empieza antes (y cuesta la décima parte).
    const marcados = cfg.tools ? conPreludio.map((m, i) => {
      if (i !== conPreludio.length - 1) return m;
      const c = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content.slice();
      const u = c.length - 1;
      if (c[u].type === 'text' ? c[u].text : c[u].type === 'tool_result') c[u] = { ...c[u], cache_control: { type: 'ephemeral' } };
      return { role: m.role, content: c };
    }) : conPreludio;

    // GUÍA FIJA DEL COACH · lo que escribió una vez en Ajustes: su método,
    // sus criterios, cómo arma él las rutinas. Va como segundo bloque de
    // system, DESPUÉS del punto de caché, para que editarla no invalide el
    // prefijo cacheado (herramientas + instrucciones), que es el caro.
    //
    // Suma, no reemplaza: no puede quitarle herramientas, ni hacer que escriba
    // en la base sin pasar por la tarjeta de propuesta, ni inventarse datos.
    // Lo que sí mueve es el criterio, el orden de preferencia y el tono.
    const guiaTxt = typeof guia === 'string' && guia.trim()
      ? [{
          type: 'text',
          text: `CÓMO TRABAJA ESTE COACH (lo escribió él, en Ajustes del CRM).
Ajusta a esto tu criterio, tus preferencias y tu tono. NO cambia las reglas de
esta herramienta: sigues sin poder inventar datos que no leíste, y todo cambio
sigue saliendo como propuesta para que él la apruebe.

${guia.trim().slice(0, 4000)}`,
        }]
      : [];

    // El asistente de rutinas pide su propio modelo (MODELOS_RUTINAS); si
    // falla, se repite con el de siempre. El resto no cambia.
    const modelo = (perfil === 'rutinas' && MODELOS_RUTINAS[N.clave]) || N.modelo;
    const llamar = (m) => fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        // Opus 5.5: si su filtro de seguridad rechaza por error una pregunta
        // normal, Anthropic la repite sola en el modelo que recomienda.
        ...(CON_FALLBACK.has(m) ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
      },
      body: JSON.stringify({
        model: m,
        max_tokens: perfil === 'rutinas' || perfil === 'agente' ? (MAX_TOKENS_RUTINAS[N.clave] || N.max_tokens_chat) : N.max_tokens_chat,
        // El pensamiento adaptativo se queda encendido en los dos modos: con
        // esfuerzo bajo apenas piensa, y apagarlo del todo en Opus 5 tiene
        // efectos raros (llega a escribir la llamada a la herramienta como
        // texto en vez de ejecutarla). Lo que se regula es el esfuerzo.
        thinking: { type: 'adaptive' },
        // Armar rutinas pide criterio: el agente de rutinas (y del calendario)
        // piensa un escalón más en cada nivel (ESFUERZO_RUTINAS).
        output_config: { effort: perfil === 'agente' ? (ESFUERZO_AGENTE[N.clave] || N.effort) : perfil === 'rutinas' ? (ESFUERZO_RUTINAS[N.clave] || N.effort) : N.effort },
        ...(CON_FALLBACK.has(m) ? { fallbacks: 'default' } : {}),
        // Las herramientas se renderizan ANTES del system, así que el punto de
        // caché en el system cubre todo el prefijo estable (herramientas +
        // instrucciones): a partir de la segunda pregunta ese tramo cuesta una
        // décima parte.
        ...(cfg.tools ? { tools: cfg.tools } : {}),
        system: [{ type: 'text', text: cfg.system, cache_control: { type: 'ephemeral' } }, ...guiaTxt],
        messages: marcados,
        ...(stream === true ? { stream: true } : {}),
      }),
    });

    let r = await llamar(modelo);
    const respaldo = MODELO_RESPALDO[modelo];
    if (!r.ok && respaldo && [400, 404, 529].includes(r.status)) {
      const fallo = await r.json().catch(() => ({}));
      console.warn(`coach-ask: ${modelo} respondió ${r.status} (${fallo.error?.message || ''}); se repite con ${respaldo}`);
      r = await llamar(respaldo);
    }

    if (!r.ok) {
      const data = await r.json().catch(() => ({}));
      return res.status(r.status).json({
        error: data.error?.message || 'Error de la API de Anthropic',
        status: r.status,
      });
    }

    // El agente la pide «en vivo»: se le pasa tal cual va llegando, para que el
    // coach vea en qué va y lea la respuesta mientras se escribe.
    if (stream === true && r.body) {
      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      for await (const trozo of r.body) res.write(trozo);
      return res.end();
    }

    const msg = await r.json();
    // Se devuelve tal cual: el navegador necesita los bloques completos
    // (incluidos los tool_use) para poder continuar la conversación.
    return res.status(200).json({
      content: msg.content,
      stop_reason: msg.stop_reason,
      stop_details: msg.stop_details || null,
      model: msg.model,
      nivel: N.clave,
      perfil: PERFILES[perfil] ? perfil : 'general',
      usage: msg.usage,
    });
  } catch (error) {
    console.error('coach-ask error:', error);
    if (res.headersSent) return res.end();
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
