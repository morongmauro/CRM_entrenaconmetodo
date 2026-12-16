-- =====================================================
-- Calendario del cliente: cambiar, sumar y quitar rutinas desde la app
-- =====================================================
-- Desde la app el cliente puede quitar la rutina de UN día («esta semana
-- no la hago», o la trajo a otro día para hacer dos). Se guarda en la misma
-- tabla que usa el coach para quitar la fuerza de un día; esta columna dice
-- quién lo hizo, para que el CRM lo muestre como cambio del cliente.
-- Solo agrega una columna: no borra nada. Lo de antes queda como del coach.
alter table rutina_dias_quitados add column if not exists origen text not null default 'coach';
notify pgrst, 'reload schema';
