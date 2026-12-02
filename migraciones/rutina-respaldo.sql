-- ════════════════════════════════════════════════════════════════════════
-- RUTINAS DE RESPALDO (Plan B)
-- ════════════════════════════════════════════════════════════════════════
-- Dónde: Supabase del CRM → SQL Editor → pegar → Run.
--
-- Qué hace: añade la marca «De respaldo» a las rutinas. Una rutina de
-- respaldo no va en ningún día: el cliente la añade cuando no puede hacer la
-- de siempre (en casa, de viaje) y cuenta como su entreno de ese día.
--
-- Solo añade una columna (apagada en todas). No borra ni cambia nada.
-- Se puede correr dos veces.
-- ════════════════════════════════════════════════════════════════════════

alter table rutinas add column if not exists respaldo boolean not null default false;

-- Para que la app y el CRM la vean al instante.
notify pgrst, 'reload schema';
