-- Caché compartido de búsquedas y lecturas de anuncios (api/src/adapters/supabaseCache.ts).
-- RLS encendido y sin políticas: solo la llave de servidor (SUPABASE_SERVICE_KEY) lo lee y escribe.
create table if not exists public.leaseme_cache (
  key text primary key,
  value jsonb not null,
  stored_at timestamptz not null default now()
);
alter table public.leaseme_cache enable row level security;
create index if not exists leaseme_cache_stored_at on public.leaseme_cache (stored_at);
