-- JOURNEY · el camino de cada cliente (journey.js)
-- Probablemente ya la tienes (la usaba el Journey de la ficha). Solo agrega la
-- columna si falta; no borra nada y se puede correr más de una vez.
alter table clientes add column if not exists journey jsonb default '{}'::jsonb;
notify pgrst, 'reload schema';
