-- Borrado diario de la caché vencida (las lecturas de anuncio duran 21 días, las búsquedas 4).
-- Las marcas de "Ya se rentó" (rentado|...) se quedan 60 días. Requiere la extensión pg_cron.
create extension if not exists pg_cron;
select cron.schedule(
  'leaseme-cache-cleanup',
  '15 9 * * *', -- 03:15 en CDMX
  $$
    delete from public.leaseme_cache
    where (key not like 'rentado|%' and stored_at < now() - interval '21 days')
       or (key like 'rentado|%' and stored_at < now() - interval '60 days');
  $$
);
