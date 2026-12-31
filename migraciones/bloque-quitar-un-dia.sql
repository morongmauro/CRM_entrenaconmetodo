-- CALENDARIO · QUITAR UN BLOQUE COMPLEMENTARIO SOLO UN DÍA
-- Guarda las fechas sueltas en que quitaste una movilidad, un recovery, etc.
-- Solo agrega una columna; no borra nada y se puede correr más de una vez.
alter table rutinas add column if not exists fechas_quitadas date[];
notify pgrst, 'reload schema';
