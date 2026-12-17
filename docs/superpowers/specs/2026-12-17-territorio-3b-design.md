# Change 3b: the app guesses Coni's interest and marks new territory (issue #25)

Second part of change 3 «Mi territorio de interés» (kit `docs/pedido-coni-2026-10-31/pedido-original.md`, «Cambio 3»,
«Precalificación» points 1 to 8). 3a (spec `2026-12-16-territorio-3a-design.md`, PR #176) is in production: Coni rates
each topic Alto, Medio or Bajo per network in `tema_calificaciones`. 3c (half-life, anchored topics, «¿Te sigue
interesando X?», «Qué subir después») comes later. #25 stays open until 3c.

## What Coni gets

- A topic she has not rated in a network shows a guess with its reason: «Probablemente alto · se parece a X e Y».
  One tap on the guessed level confirms it; another level corrects it.
- A topic that resembles nothing she rated in that network is «Territorio nuevo» and feeds the Taller's exploration
  suggestion.
- Every Monday, up to 5 questions («¿Te interesa *X* en LinkedIn?») reach her from Inicio.
- «Este mes acerté 8 de 10 en LinkedIn».

## Decisions (Federico, 17-12-2026)

1. Prudent start kept: no guess in a network until Coni has rated at least **10** topics there. Production has 13
   live topics and 0 ratings today, so 3b stays mostly idle until the Biblioteca grows; that is accepted.
2. The guess uses **only Coni's own ratings**. The kit's extra signals (searches 1b, pinned or discarded ideas, debate
   stance 2, pillar strength 15) are left out: two of them do not exist yet and the reason must stay one clean line.
3. Weekly questions copy the pattern of the weekly label batch (6c-2): notice in Inicio, own page, batch built on the
   first Inicio read of the week, no Trigger task.
4. The guess is computed **in the database, on read** (SQL function with pgvector), not stored by a Trigger task and
   not computed in TypeScript. No stale results, no Trigger deploy. If topics grow to thousands, a stored table can
   replace the function without changing the screens.
5. The «territorio nuevo» cut becomes data and starts at **0.75**, not the kit's 0.6. Measured in production on
   17-12-2026, every live topic's nearest other topic (centroid cosine) is between 0.70 and 0.93 (sorted: 0.700, 0.715,
   0.722, 0.763, 0.791, 0.816, 0.831, 0.839, 0.845, 0.881, 0.889, 0.927, 0.927): mean centroids of one field sit close
   together, so 0.6 would never fire. 0.75 puts about one topic in four below it today. The pilot round (change 1c)
   recalibrates it by changing the data.

## Data

Migration `supabase/migrations/20261218000100_adivinar_interes.sql`.

- `calibraciones_de_parecido.territorio_nuevo numeric not null default 0.75 check (territorio_nuevo between 0 and 1)`.
  The current calibration keeps its version and values; the motor and fusions do not read the new column.
- `tema_calificaciones`:
  - origin check gains `preguntas` (answers from the weekly page);
  - new column `nivel_adivinado text check (nivel_adivinado in ('alto','medio','bajo'))`, null when the app was not
    guessing.
- `adivinar_interes(p_tema uuid, p_red text)` returns one row
  `(nivel text, territorio_nuevo boolean, seguridad numeric, vecinos text[], motivo text)`. It is stable, `security
  invoker` and `search_path = ''`. Steps:
  1. **Base.** Live topics (`fusionado_en is null`), excluding `p_tema`, whose current rating
     in `p_red` is a level other than `sin` and whose latest row came from Coni (origin `temas`, `carta` or
     `preguntas`). Ratings inherited from a fusion (`fusion`, `deshacer_fusion`) are not part of the base, so the app
     never learns from itself. Only topics whose `modelo_centroide` matches the current calibration's `modelo` count,
     and `p_tema` must match too; if it does not, `motivo = 'sin_centroide'` and nothing is guessed.
  2. **Fewer than 10** in the base: `motivo = 'pocos_calificados'`, no guess.
  3. **Nearest 5** by cosine of `centroide` (`1 - (a <=> b)`). If the nearest is below the cut:
     `territorio_nuevo = true`, `motivo = 'territorio_nuevo'`, no level.
  4. **Weighted vote.** Each of the 5 votes its level with its cosine as weight. The level with the most weight wins
     (ties: medio, then the level of the nearest). `seguridad` = winner's weight / total weight, rounded to 2 decimals.
  5. `seguridad < 0.6`: `motivo = 'sin_adivinar'`, no level. Otherwise `nivel` = winner, `vecinos` = the names of the
     two nearest topics that voted for it (one if only one did), `motivo = 'adivinado'`.
  A topic that already has a current Coni rating other than `sin` is not guessed (`motivo = 'calificado'`).
- View `tema_interes_adivinado` (`security_invoker`): one row per live topic and network without a current rating
  (no row, or latest `sin`), with the function's columns. Read by Temas, the topic page, the questions page and the
  Taller.
- `calificar_tema` (migration `20261218000150_calificar_con_adivinanza.sql`, with `aciertos_del_mes`) keeps its errors. Before inserting, if the topic had no current rating other than
  `sin` in that network, it stores `adivinar_interes(...).nivel` in `nivel_adivinado`; otherwise null. A new optional
  `p_origen text default 'temas'` accepts only `temas` or `preguntas` (anything else: 22023 `origen_invalido`).
- Weekly batch (migration `20261218000200_preguntas_de_interes.sql`), same shape as `lotes_de_etiquetas`:
  `lotes_de_preguntas (id, semana date unique, creado_en)` and `lote_de_preguntas_items (lote_id, posicion 1..5,
  tema_id on delete cascade, red, unique (lote_id, tema_id, red))`. `preguntas_de_la_semana()` (security definer, Coni
  only, 42501 `solo_coni`) builds the batch on the first call of the Chilean week (Monday 00:00 America/Santiago) and
  returns it; later calls return the same batch. An empty batch stays empty all week. Order when building: items left
  unanswered in last week's batch, then guesses with `seguridad` closest to 0.6 (from either side, guessed or
  «sin adivinar»), then «territorio nuevo», then oldest topic first; at most 5. Networks with fewer than 10 Coni
  ratings send no questions. An item is done when the topic has a current rating in that network or is no longer live;
  nothing marks it by hand.
- «Acerté»: `aciertos_del_mes(p_red text, p_mes date)` returns `(aciertos int, total int)` over rows of the Chilean
  month with `nivel_adivinado` not null and origin `temas`, `carta` or `preguntas`. A row does not count if the next
  row for the same topic and network was written less than 30 s later (the 8 s undo of 3a). A hit is
  `nivel = nivel_adivinado`.

## Screens

- **Temas** (phone card, desktop row and side panel):
  - with a guess: under the three buttons, «Probablemente alto · se parece a X e Y». Tapping the guessed level
    confirms it, another level corrects it; both write a normal rating (origin `temas`) and the 3a undo toast applies;
  - «Territorio nuevo» mark and the line «No se parece a nada que hayas calificado en LinkedIn»;
  - «Sin adivinar» only in the side panel and the topic page;
  - while a network has fewer than 10 Coni ratings, one line above the list: «Califica unos 10 temas de LinkedIn y
    empiezo a adivinar (llevas N).»;
  - the `?interes=` filter gains `nuevo` («Territorio nuevo»);
  - desktop table, «Interés» column: an unrated topic shows the guess in muted text («Probablemente Alto»).
- **Topic page**, «Tu interés»: the same per network, with the full reason.
- **Inicio**: during the week, while the batch has undone items, «Tengo n temas para preguntarte» with «Responder».
- **`/biblioteca/temas/preguntas`** (`exigirConi`): «n de 5»; each card «¿Te interesa *X* en LinkedIn?», the guess
  and reason when there is one, and Alto, Medio, Bajo (origin `preguntas`). Done cards say «Respondida» or «Ya la
  calificaste» (rated elsewhere) or «Ya no está» (merged or deleted). All done: «Listo por esta semana. Las próximas
  llegan el lunes.» Phone first; desktop uses the width like the label batch page.
- **Acerté**, on the questions page and above the Temas list: «Este mes acerté 8 de 10 en LinkedIn», only with at
  least 5 counted guesses that month in that network; otherwise nothing above Temas and «Aún no tengo cómo medir mis
  aciertos este mes.» on the questions page.
- **Taller**: a guessed level counts at half the weight of Coni's rating (`valorDeInteres(nivel) * 0.5`) in the
  interest term; `TemaParaSugerir.territorioNuevo` is filled from the view (true when any network marks it), so the
  existing exploration pick prefers it.

Copy follows the app's rules: Spanish of Chile, «tú», no em dashes.

## Errors

- Reading the guesses fails: Temas, the topic page and the Taller go on without them and log the error (same as 3a's
  interest read in the Taller). The questions page shows its error screen.
- `preguntas_de_la_semana` from WAV's session: `solo_coni`; the page uses `exigirConi`.

## Tests (TDD)

- Integration (`tests/integration/adivinar-interes.test.ts`): fewer than 10; nearest below the cut; vote and
  seguridad; seguridad below 0.6; two names in `vecinos`; fusion-origin ratings excluded; other model excluded; per
  network; rated topic not guessed; view rows only for unrated topics.
- Integration: `calificar_tema` stores the guess only on the first rating and accepts `preguntas`; batch built once a
  week, carries over unanswered items, empty stays empty, WAV refused; `aciertos_del_mes` with Santiago month and the
  30 s undo rule.
- Unit: guess line and «Territorio nuevo» mark, the 10-topics line, question card states, Taller half weight and
  territorio nuevo from the view, `?interes=nuevo`.
- E2E: phone, answer the batch from Inicio; desktop, confirm a guess in the side panel.

## Rollout

Three additive migrations (`20261218000100`, `20261218000150`, `20261218000200`): dry-run, `supabase db push`, merge. No Trigger deploy. After the merge, confirm Vercel has a
production deployment for the merge commit.

## Out of 3b

- Extra signals (1b searches, change 2 debates, pillar strength, pinned or discarded ideas).
- Rating from the idea card (change 11, #36; origin `carta` already accepted).
- 3c: half-life, anchored topics, «¿Te sigue interesando X?», «Qué subir después».
- Recomputing the cut in the pilot round (1c).

## Note on 3a's values

3a's `valorDeInteres` is Alto 1, Medio 0, Bajo -1 (`lib/dominio/interes.ts`), not the kit's 1, 0.4, -0.6. 3b's vote
uses levels, not values, so it does not depend on them; the Taller's half weight uses 3a's values.

## Deviations (implementation, 17-12-2026)

- Desktop table: the «Interés» cell of an unrated topic shows only the short «Probablemente Alto» in muted text, under
  the name at 768 and 1024 and above the buttons at 1280; the side panel gives the reason («se parece a X e Y»).
- «Sin adivinar» reads in full «Sin adivinar: tus temas parecidos no coinciden» in the side panel, the topic page and
  the weekly questions' cards (a `sin_adivinar` item is chosen on purpose there; the line is its reason).
- The app reads guesses through `rpc('adivinar_interes')`, one call per network (or per topic on its page), not through
  the view `tema_interes_adivinado`, which would compute both networks even for one topic.
- A rating restored by undoing a merge (`deshacer_fusion`) counts as her own in the base; a merge's inherited one
  (`fusion`) does not. «Llevas N» on Temas counts that same base (`calificados_para_adivinar`, which shares
  `base_de_adivinanza` with the guess).
- Three migrations: `20261218000100` (guess, base, view), `20261218000150` (`calificar_tema`, `aciertos_del_mes`),
  `20261218000200` (weekly questions).
- A topic deleted mid-week (for example by `recalcular_tema`) leaves the weekly batch through `on delete cascade`: its
  card disappears and the total drops («n de 4»), instead of showing «Ya no está». A merged topic keeps its row and
  shows «Ya no está».
