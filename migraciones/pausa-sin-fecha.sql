-- Pausa sin fecha desde Pagos (pagos-pausa.js): al pausar a un cliente sin
-- saber cuándo vuelve se guardan los días que le faltaban para su corte; al
-- reactivarlo, su corte = el día que vuelve + esos días.
-- Solo agrega una columna. No borra nada.
alter table clientes add column if not exists pausa_info jsonb;
notify pgrst, 'reload schema';
