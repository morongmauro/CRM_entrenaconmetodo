-- RUTINAS · CUÁNTO DURA UN CICLO, EN DÍAS
-- Permite que un ciclo termine cualquier día, no solo al completar la semana.
-- Solo agrega una columna; no borra nada y se puede correr más de una vez.
-- Los ciclos que ya tienes siguen igual: vacía = semanas completas.
alter table fases add column if not exists duracion_dias integer;
notify pgrst, 'reload schema';
