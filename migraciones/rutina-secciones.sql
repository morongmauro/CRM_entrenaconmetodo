-- LAS PARTES DE UNA RUTINA: calentamiento · principal (fuerza, potencia,
-- agilidad) · enfriamiento. Las elige el coach en el constructor y el cliente
-- las ve igual en su app.
-- Solo AGREGA una columna y un disparador. No borra ni cambia ninguna rutina:
-- las que ya existen quedan vacías y se siguen viendo como hoy.
-- Se puede correr más de una vez.

alter table rutina_ejercicios add column if not exists momento text;

-- Al copiar una rutina (a otro cliente, al duplicar un ciclo…) la copia se
-- lleva las partes de la original. Va por disparador, como «complementaria»,
-- para no tocar las funciones de copiar.
create or replace function rutina_ejercicios_hereda_momento() returns trigger
language plpgsql
as $$
begin
  if new.momento is null then
    select o.momento into new.momento
      from rutinas r
      join rutina_ejercicios o on o.rutina_id = r.origen_rutina_id
     where r.id = new.rutina_id
       and o.ejercicio_id = new.ejercicio_id
       and o.orden is not distinct from new.orden
     limit 1;
  end if;
  return new;
end;
$$;

drop trigger if exists rutina_ejercicios_hereda_momento on rutina_ejercicios;
create trigger rutina_ejercicios_hereda_momento
  before insert on rutina_ejercicios
  for each row execute function rutina_ejercicios_hereda_momento();

notify pgrst, 'reload schema';

select 'rutina_ejercicios.momento' as que,
  case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rutina_ejercicios' and column_name = 'momento') then 'sí' else 'no' end as existe;
