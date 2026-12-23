-- PAGOS · CAMBIAR LA FECHA DE CORTE DESDE LA TABLA
-- Guarda el corte viejo y el nuevo cada vez que lo cambias a mano (para verlo
-- en Pagos y en el calendario). Solo agrega una columna; no borra nada y se
-- puede correr más de una vez.
alter table clientes add column if not exists cortes_cambios jsonb;
notify pgrst, 'reload schema';
