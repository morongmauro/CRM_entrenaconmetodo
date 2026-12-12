-- Clientes que NO generan pagos (familia, cuentas de prueba…).
-- No salen en la tabla de Pagos ni en sus totales, no se les crea cobro cada
-- mes y su app no les muestra avisos de pago. Solo agrega una columna.
alter table clientes add column if not exists sin_cobro boolean not null default false;
notify pgrst, 'reload schema';
