// /api/_niveles.js
// ─────────────────────────────────────────────────────────────────────────
// Los tres niveles de análisis, en un solo sitio.
//
// Es la misma escala para todo lo que usa IA en el CRM: las oportunidades de
// alimentación, el asistente y el agente de rutinas. Que "profundo" signifique
// lo mismo en las tres pantallas es la mitad del valor: si cada una tuviera su
// propia idea de profundidad, el coach no podría predecir ni el resultado ni
// la factura.
//
// QUÉ MUEVE EL PRECIO
// El gasto se va casi todo en tokens de SALIDA, y el pensamiento del modelo se
// cobra como salida. Así que el 'effort' pesa tanto como el modelo:
//
//   Opus 5.5     4 USD por millón de entrada · 20 de salida
//   Sonnet 5.5   2 USD por millón de entrada · 10 de salida
// (Dic 2026: se pasó de Opus 5 / Sonnet 5 a la generación 5.5: más nueva y,
// en Opus, un 20 % más barata. Si un modelo 5.5 no responde, se repite con
// el anterior: MODELO_RESPALDO.)
//
// El prefijo "_" del archivo evita que Vercel lo publique como función.
// ─────────────────────────────────────────────────────────────────────────

// max_tokens es un TECHO, no un objetivo: no se paga por reservarlo, solo por
// lo que se escribe. Pero acotarlo evita que una respuesta se desmadre, y en
// los niveles bajos empuja a ser breve.
export const NIVELES = {
  rapido: {
    etiqueta: 'Rápido',
    modelo: 'claude-sonnet-5-5',
    effort: 'low',
    max_tokens_insight: 6000,
    max_tokens_chat: 4000,
    descripcion: 'Para consultar datos y cambios sencillos. Responde en segundos.',
  },
  profundo: {
    etiqueta: 'Profundo',
    modelo: 'claude-opus-5-5',
    effort: 'medium',
    max_tokens_insight: 10000,
    max_tokens_chat: 8000,
    descripcion: 'Para pedirle criterio: qué ajustar, qué falta, cómo adaptar.',
  },
  muy_profundo: {
    etiqueta: 'Muy profundo',
    modelo: 'claude-opus-5-5',
    effort: 'high',
    max_tokens_insight: 12000,
    max_tokens_chat: 8000,
    descripcion: 'Lo máximo. Piensa largo antes de responder; también tarda más.',
  },
};

export const NIVEL_POR_DEFECTO = 'profundo';

// ── El asistente de rutinas usa sus propios modelos ──────────────────────
// Mismos tres niveles y mismo esfuerzo, otro modelo. Las oportunidades de
// alimentación y el asistente general siguen con los de arriba.
//
//   Haiku 5.5   0,10 USD por millón de entrada · 0,50 de salida (Rápido:
//               buscar ejercicios, consultar, cambios sencillos)
//   Opus 5.5    4 USD por millón de entrada · 20 de salida (criterio: armar,
//               equilibrar, adaptar)
//
// Si el modelo nuevo no responde (no disponible, error de la API), la misma
// pregunta se repite con el de NIVELES: el coach nunca se queda sin asistente.
export const MODELOS_RUTINAS = {
  rapido: 'claude-haiku-5-5',
  profundo: 'claude-opus-5-5',
  muy_profundo: 'claude-opus-5-5',
};

// Armar rutinas pide más criterio que consultar datos: el agente de rutinas
// (y del calendario) piensa un escalón más en cada nivel. Así «Muy profundo»
// sigue valiendo la diferencia sobre «Profundo».
export const ESFUERZO_RUTINAS = { rapido: 'low', profundo: 'high', muy_profundo: 'xhigh' };
// El agente (botón en todo el CRM) entiende el pedido entero y lo hace en un
// solo cambio: incluso en «Rápido» piensa un poco antes de tocar el calendario.
export const ESFUERZO_AGENTE = { rapido: 'medium', profundo: 'high', muy_profundo: 'xhigh' };
// Y con más pensamiento, más techo de salida (el pensamiento cuenta como salida).
export const MAX_TOKENS_RUTINAS = { rapido: 4000, profundo: 12000, muy_profundo: 16000 };

// Si un modelo 5.5 no responde (no disponible, error de la API), la misma
// pregunta se repite con el de la generación anterior.
export const MODELO_RESPALDO = {
  'claude-opus-5-5': 'claude-opus-5',
  'claude-sonnet-5-5': 'claude-sonnet-5',
  'claude-haiku-5-5': 'claude-sonnet-5',
};
// Los 5.5 aceptan el respaldo automático de Anthropic si su filtro de
// seguridad rechaza por error una pregunta normal.
export const CON_FALLBACK = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);

// Devuelve siempre un nivel válido, con las variables de entorno como último
// recurso para poder forzar uno sin tocar la pantalla.
export function resolverNivel(nivel, envVar) {
  if (NIVELES[nivel]) return { clave: nivel, ...NIVELES[nivel] };
  const forzado = envVar && NIVELES[envVar] ? envVar : NIVEL_POR_DEFECTO;
  return { clave: forzado, ...NIVELES[forzado] };
}
