-- Change 3a: a topic's ratings follow its merge and its undo. A trigger on the merge log's state, so
-- fusionar_par_de_temas, decidir_fusion and unir_temas_a_mano stay as they are (they all end setting 'aplicada').

create function public.calificaciones_siguen_la_fusion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_red text;
  v_perdedor public.tema_calificaciones;
  v_ganador public.tema_calificaciones;
  v_antes text;
begin
  foreach v_red in array array['instagram', 'linkedin'] loop
    v_ganador := public.calificacion_actual(new.ganador_id, v_red);
    if new.estado = 'aplicada' then
      v_perdedor := public.calificacion_actual(new.perdedor_id, v_red);
      -- The newer word wins: the loser's level passes unless the winner's last row (a removal included) is newer.
      if v_perdedor.id is not null and v_perdedor.nivel <> 'sin'
         and (v_ganador.id is null
              or (v_perdedor.creada_en > v_ganador.creada_en and v_perdedor.nivel <> v_ganador.nivel)) then
        insert into public.tema_calificaciones (tema_id, red, nivel, origen, fusion_id)
        values (new.ganador_id, v_red, v_perdedor.nivel, 'fusion', new.id);
      end if;
    elsif v_ganador.fusion_id = new.id and v_ganador.origen = 'fusion' then
      -- Undo: back to the winner's level right before the merge. A rating Coni gave after the merge stays
      -- (Federico, 2026-11-09: the undo never overwrites what she changed since). The loser's rows were never touched.
      select c.nivel into v_antes
        from public.tema_calificaciones c
       where c.tema_id = new.ganador_id and c.red = v_red and c.creada_en < new.aplicada_en
       order by c.creada_en desc, c.id desc
       limit 1;
      insert into public.tema_calificaciones (tema_id, red, nivel, origen, fusion_id)
      values (new.ganador_id, v_red, coalesce(v_antes, 'sin'), 'deshacer_fusion', new.id);
    end if;
  end loop;
  return null;
end $$;
revoke execute on function public.calificaciones_siguen_la_fusion() from public, anon, authenticated;

create trigger calificaciones_siguen_la_fusion
  after update of estado on public.fusiones
  for each row
  when (old.estado is distinct from new.estado and new.estado in ('aplicada', 'deshecha'))
  execute function public.calificaciones_siguen_la_fusion();
