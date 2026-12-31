-- ================================================================
-- MENSAJES PROGRAMADOS · Bandeja y Comunidad
-- ================================================================
-- Dónde se corre: Supabase del CRM → SQL Editor → pegar todo → Run.
-- Se puede correr más de una vez. Solo AGREGA una tabla nueva: no toca
-- ni borra nada de lo que ya tienes.
--
-- Lo que dejas listo para que salga solo el día y la hora que elijas.
-- A su hora, la app lo pone en el inicio de tus clientes (o en la
-- Comunidad) y les llega el aviso al teléfono.
-- ================================================================

create table if not exists mensajes_programados (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  tipo          text not null check (tipo in ('inicio', 'comunidad')),
  sale_en       timestamptz not null,
  contenido     jsonb not null,
  resultado     jsonb,
  avisados      jsonb,
  creado_en     timestamptz not null default now(),
  entregado_en  timestamptz,
  avisado_en    timestamptz,
  cancelado_en  timestamptz
);
create index if not exists idx_mensajes_programados_sale on mensajes_programados (sale_en) where entregado_en is null and cancelado_en is null;
create index if not exists idx_mensajes_programados_aviso on mensajes_programados (entregado_en) where avisado_en is null;

alter table mensajes_programados enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'mensajes_programados' and policyname = 'own mensajes_programados') then
    create policy "own mensajes_programados" on mensajes_programados for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

notify pgrst, 'reload schema';

-- Comprobación: debe decir «sí».
select 'mensajes_programados' as que, case when to_regclass('public.mensajes_programados') is not null then 'sí' else 'no' end as existe;
