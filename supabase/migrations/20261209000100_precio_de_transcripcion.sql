-- Change 5a: the transcription price is Coni's setting (ElevenLabs Scribe, US$ per audio hour). It lives on the
-- existing settings row, so its row level security and the event log already cover it.
alter table public.ajustes
  add column usd_por_hora_transcripcion numeric(6, 2) not null default 0.22,
  add constraint precio_de_transcripcion_valido
    check (usd_por_hora_transcripcion > 0 and usd_por_hora_transcripcion <= 5);
