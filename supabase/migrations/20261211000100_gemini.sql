-- Change 5c: YouTube links through Gemini. Google becomes a paid provider (spend and pauses) and a material keeps the
-- minutes Gemini could not transcribe. Additive: no existing row changes.

-- Full current list (20261003000110_gasto_voyage.sql) plus google.
alter table public.gastos drop constraint gastos_proveedor_check;
alter table public.gastos
  add constraint gastos_proveedor_check check (proveedor in ('heygen', 'elevenlabs', 'anthropic', 'voyage', 'google'));

-- Full current list (20261107000100_pausas_de_proveedor.sql) plus google.
alter table public.pausas_de_proveedor drop constraint pausas_de_proveedor_proveedor_check;
alter table public.pausas_de_proveedor
  add constraint pausas_de_proveedor_proveedor_check
    check (proveedor in ('elevenlabs', 'heygen', 'claude', 'voyage', 'google'));

-- `[{ desde, hasta }]` in seconds of the video. Not in the column grants: only processing (service role) writes it.
alter table public.materiales
  add column minutos_faltantes jsonb,
  add constraint minutos_faltantes_es_lista
    check (minutos_faltantes is null or jsonb_typeof(minutos_faltantes) = 'array');
