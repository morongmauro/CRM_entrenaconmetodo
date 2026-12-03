-- ═══════════════════════════════════════════════════════════════════════
-- PAUSA DEL PLAN (viaje u otra ausencia de 7 días o más)
-- ═══════════════════════════════════════════════════════════════════════
-- Dónde: Supabase del CRM → SQL Editor → pegar todo → Run.
-- Solo AÑADE columnas a `ausencias` (apagadas en todas). No borra ni cambia
-- nada. Se puede correr las veces que quieras.
--
-- El cliente marca en su app «Voy a estar fuera» 7 días o más y pide pausar
-- su plan: queda `pausa = 'pendiente'` y te llega a la Bandeja con lo que
-- cambiaría. Si la apruebas, el CRM corre su ciclo y su fecha de corte y
-- guarda aquí qué movió (`pausa_cambios`), para saberlo siempre.
-- ═══════════════════════════════════════════════════════════════════════

alter table ausencias add column if not exists pausa text;                 -- pendiente | aprobada | rechazada
alter table ausencias add column if not exists pausa_dias int;
alter table ausencias add column if not exists pausa_resuelta_en timestamptz;
alter table ausencias add column if not exists pausa_cambios jsonb;        -- qué se movió al aprobarla

-- Para que la app y el CRM la vean al instante.
notify pgrst, 'reload schema';
