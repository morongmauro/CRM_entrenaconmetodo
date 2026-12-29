-- CLIENTES · QUÉ RELOJ USA CADA QUIEN (lo llenas tú en el CRM)
-- Solo agrega una columna; no borra nada y se puede correr más de una vez.
alter table clientes add column if not exists relojes text[];
notify pgrst, 'reload schema';
