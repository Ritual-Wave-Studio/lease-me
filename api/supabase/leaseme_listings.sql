-- Archivo de anuncios (api/src/adapters/listingArchive.ts): un anuncio por fila, sin teléfono ni quien publica.
-- RLS encendido y sin políticas: solo la llave de servidor (SUPABASE_SERVICE_KEY) lo lee y escribe.
create table if not exists public.leaseme_listings (
  id text primary key,
  portal text not null,
  url text not null,
  title text,
  colonia text not null,
  alcaldia text not null,
  colonia_key text not null,
  price numeric not null,
  maintenance numeric,
  m2 numeric,
  beds integer,
  baths numeric,
  parking integer,
  lat double precision,
  lng double precision,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
alter table public.leaseme_listings enable row level security;
create index if not exists leaseme_listings_colonia on public.leaseme_listings (colonia_key, last_seen);

-- Piso de precios por colonia: lo visto en los últimos 30 días que no se ha marcado como rentado.
create or replace view public.leaseme_colonia_prices
with (security_invoker = true) as
select l.colonia_key,
       min(l.price + coalesce(l.maintenance, 0)) as min_price,
       count(*) as n
from public.leaseme_listings l
where l.last_seen > now() - interval '30 days'
  and not exists (select 1 from public.leaseme_cache c where c.key = 'rentado|' || l.id)
group by l.colonia_key;
