-- =====================================================
-- Historial del aviso de pago: cada vez que el cliente lo vio
-- =====================================================
-- La app guarda una fila cada vez que al cliente se le pinta en pantalla el
-- aviso de pago o el bloqueo (como mucho una cada 30 minutos por teléfono):
-- qué vio (aviso | bloqueo) y dónde (dash, entreno, comida, app).
-- Solo agrega una tabla: no borra nada.
create table if not exists aviso_pago_vistas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  cliente_id uuid not null references clientes(id) on delete cascade,
  que text not null default 'aviso',
  donde text,
  visto_at timestamptz not null default now()
);
create index if not exists aviso_pago_vistas_cliente_idx on aviso_pago_vistas (cliente_id, visto_at desc);
alter table aviso_pago_vistas enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'aviso_pago_vistas' and policyname = 'own aviso_pago_vistas') then
    create policy "own aviso_pago_vistas" on aviso_pago_vistas for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;
notify pgrst, 'reload schema';
