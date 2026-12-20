-- TOQUES POR ÁREA (CRM → Toques) y CÁPSULAS SEGÚN SU SEMANA
-- Supabase del CRM → SQL Editor → pegar → Run. Se puede correr más de una vez.
-- No borra ni cambia nada de lo que ya existe: agrega una tabla y columnas.
--
--   toques_marcas → el toque que marcas en una celda de Toques:
--     · area     → 'entreno' | 'comida' | 'aprende' | 'pendientes'
--     · motivos  → lo que le dijiste («Felicitación», «Ajuste de comida»…)
--     · capsula_id → si le recomendaste una cápsula, cuál
--
--   capsulas_pedidas (columnas nuevas):
--     · mensaje              → lo que verá junto con la lectura en su app
--     · motivo               → por qué se la sugeriste (p. ej. 'proteina')
--     · fuera_app            → se la recomendaste por tu WhatsApp y no la dejaste en su app
--     · recordatorio_auto_en → cuándo la app le recordó leerla (una sola vez)

create table if not exists toques_marcas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  fecha       date not null default current_date,
  area        text not null,
  motivos     text[] not null default '{}',
  capsula_id  text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_toques_marcas on toques_marcas (cliente_id, fecha desc);

alter table toques_marcas enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'toques_marcas' and policyname = 'own toques_marcas') then
    create policy "own toques_marcas" on toques_marcas for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

do $$ begin
  if to_regclass('public.capsulas_pedidas') is not null then
    alter table capsulas_pedidas add column if not exists mensaje text;
    alter table capsulas_pedidas add column if not exists motivo text;
    alter table capsulas_pedidas add column if not exists fuera_app boolean;
    alter table capsulas_pedidas add column if not exists recordatorio_auto_en timestamptz;
  end if;
end $$;

notify pgrst, 'reload schema';

-- Comprobación: debe decir «sí» dos veces.
select 'toques_marcas' as que, case when to_regclass('public.toques_marcas') is not null then 'sí' else 'no' end as existe
union all
select 'capsulas_pedidas.mensaje', case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'capsulas_pedidas' and column_name = 'mensaje') then 'sí' else 'no' end;

-- Cápsulas: lo que el cliente hace al terminarla (desde su app)
--   · compromiso / compromiso_en → «Lo voy a hacer» (su paso de la semana)
--   · duda / duda_en             → «Tengo una duda» (te llega para responder)
do $$ begin
  if to_regclass('public.capsulas_pedidas') is not null then
    alter table capsulas_pedidas add column if not exists compromiso text;
    alter table capsulas_pedidas add column if not exists compromiso_en timestamptz;
    alter table capsulas_pedidas add column if not exists duda text;
    alter table capsulas_pedidas add column if not exists duda_en timestamptz;
  end if;
end $$;
notify pgrst, 'reload schema';
