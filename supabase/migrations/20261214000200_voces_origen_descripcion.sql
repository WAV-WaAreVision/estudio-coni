-- Issue #166: a voice's name can come from the YouTube video's description. Written only by guardar_voces.
alter table public.voces drop constraint voces_origen_del_nombre_check;
alter table public.voces
  add constraint voces_origen_del_nombre_check
  check (origen_del_nombre in ('dicho', 'pantalla', 'descripcion'));
