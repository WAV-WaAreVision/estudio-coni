# Change 3a: Coni rates her interest per topic and network (issue #25)

Change 3 «Mi territorio de interés» (kit `docs/pedido-coni-2026-10-31/pedido-original.md`, «Cambio 3», and
`fichas.md` card 3) is split in three PRs (Federico, 16-12-2026):

- **3a (this spec): rate.** Coni rates each topic high, medium or low per network in Temas; the history is kept; a
  fusion carries the rating over; her ratings feed the Taller's interest weight.
- **3b: pre-rate.** Pre-rating from the 5 nearest rated topics with its reason, «sin adivinar» when unsure, no guessing
  under ~10 rated topics per network, «territorio nuevo» below 0.6 feeding the Taller's exploration, ~5 weekly
  questions in Inicio, monthly «Acerté 8 de 10».
- **3c: time counts.** Half-life toward neutral (3 months, editable), renewal by use, up to 10 anchored topics,
  «¿Te sigue interesando X?», «Qué subir después» favours high-interest topics with few authors.

## Decisions (Federico, 16-12-2026)

1. Taller suggestion weights become: interest 30%, closeness (near or far as she prefers) 30%, a topic she combines
   often 25%, shared cited people 15% (today 40/30/20/10). Coni asked for 25 to 30%.
2. In 3a she rates only in Temas. Ideas have no network and no direct topic today; the rating on the idea card
   («¿Te interesa *X* en LinkedIn?») arrives with change 11 (#36), writing to the same table with origin `carta`. The
   idea's topic will be the one most of its backing claims belong to; a Taller idea shows its two topics.
3. The motor no longer picks crossings (decided 31-10-2026), so the weekly motor's score is not touched.
4. Undoing a fusion never overwrites a rating Coni gave after it: the winner is restored only if its latest row is
   still the one that fusion wrote (same rule as fusion undo since 09-11). Approved 16-12-2026 with the plan.
5. Desktop Temas table: the three buttons get their own column from 1280 px; at 768 and 1024 the row shows the level
   read-only («Interés: Alto») and she rates from the side panel, which has the control at every desktop width. The
   phone card always has the control. Approved 16-12-2026 with the plan.

## Data

Migration `supabase/migrations/20261217000100_tema_calificaciones.sql`.

- Table `public.tema_calificaciones`: `id uuid pk`, `tema_id uuid not null references temas(id)`, `red text not null
  check (red in ('instagram','linkedin'))`, `nivel text not null check (nivel in ('alto','medio','bajo','sin'))`,
  `origen text not null check (origen in ('temas','carta','fusion','deshacer_fusion'))`, `creada_en timestamptz not
  null default now()`, `fusion_id uuid null` (the fusion log row for `fusion`/`deshacer_fusion` rows). Index
  `(tema_id, red, creada_en desc)`. Nothing is ever deleted: 3b («acerté») and 3c (half-life, monthly report) read the
  history. `sin` is a row too, so removing a rating keeps the story.
- View `public.tema_interes_vigente`: the latest row per `(tema_id, red)` whose `nivel <> 'sin'`, only for live topics
  (`temas.fusionado_en is null`).
- RLS: select for `es_coni() or es_mantenedor()`; no insert/update/delete grants to sessions.
- `public.calificar_tema(p_tema uuid, p_red text, p_nivel text) returns void`, security definer, `search_path = ''`:
  refuses unless `es_coni()` (42501 `solo_coni`, like `confirmar_voz`); refuses a missing or merged topic with
  `tema_no_disponible`; refuses a level or network outside the checks; inserts one row with `origen = 'temas'`. Same
  level as the current one inserts nothing (idempotent tap).
- Fusion (`fusionar_par_de_temas` and `unir_temas_a_mano`, which `decidir_fusion` uses): after the merge, for each
  network where the loser has a current rating, the winner gets a `fusion` row with the most recent of the two current
  ratings (the winner keeps its own when it is newer). `deshacer_fusion` writes `deshacer_fusion` rows that restore
  both topics' ratings as they were just before that fusion (read from the history up to the fusion's time), so
  nothing is deleted and undo is exact.

## Taller

- `TemaParaSugerir.interes` becomes per network: `{ instagram: number | null; linkedin: number | null }`, filled by
  `lib/datos/taller.ts` from `tema_interes_vigente` (alto 1, medio 0, bajo -1; no row = null). `territorioNuevo` stays
  null until 3b.
- For a pair, each topic's interest is the one in the pair's suggested network (`redSugerida`); with no suggested
  network, the higher of its two networks. Topics without a rating drop out of the average; when neither has one, the
  interest part is null and its weight spreads over the others, as today.
- Weights per decision 1. «Bajo» lowers a pair, never hides it.
- When both topics are «alto» in the pair's network, the reason adds «y los dos te interesan mucho».
- The week's suggestions are stored the first time she opens the Taller (`semana_del_taller`, advisory lock): ratings
  change the order from the next week's set. This is expected, not a bug.
- If reading the ratings fails, the error is logged and suggestions are computed without interest (never silent).

## Screens

Copy in Chilean Spanish, tú, no em dashes.

- Topic page `/biblioteca/temas/[id]`: section «Tu interés», one row per network («Instagram», «LinkedIn») with
  three buttons «Alto», «Medio», «Bajo» and a small line «Lo calificaste el 16-12» or «Sin calificar». The row shows
  even when the topic has no pillar in that network.
- Temas list `/biblioteca/temas`: when a network is chosen at the top, each row (desktop table) and card (phone) has
  the same control for that network; with no network chosen, no control. Desktop: its own table column.
- «Más filtros» gets «Interés» with «Alto», «Medio», «Bajo», «Sin calificar» (for the chosen network; hidden when no
  network is chosen).
- Tapping the marked button removes the rating (`sin`) and shows «Quitaste tu calificación.» with «Deshacer» for a
  few seconds (Deshacer writes the previous level back).
- Optimistic: the mark changes at once; on failure it goes back and shows «No pude guardar tu calificación. Vuelve a
  intentarlo.»; a gone topic shows «Ese tema ya no está. Recarga la página.».
- Accessibility: a group labelled «Interés en LinkedIn» with buttons using `aria-pressed`; the announcement reads
  «Interés en LinkedIn: alto».
- Phone: the three buttons fit one row at 375 px. Desktop: measured at 768, 1024 and 1280 (desktop rule).
- Only Coni sees the controls; other sessions see the levels read-only.

## Tests (TDD)

- Integration: rate, history and current level, idempotent same level, `sin` removes, only Coni, merged topic
  refused, fusion inheritance (loser only, both with newer winning), undo restores both, the view hides merged topics.
- Unit: level to number, network per pair (suggested and fallback to the higher), new weights, null interest spreads
  its weight, reason with both «alto», Temas filter, optimistic rollback.
- E2E: Coni rates three topics in LinkedIn from the list, filters «Sin calificar», removes one with «Deshacer»,
  checks the topic page; desktop spec at 768/1024/1280 with axe.

## Rollout

`supabase db push` then merge. No Trigger deploy (the Taller computes suggestions on page load). Nothing to migrate
in production: Coni starts with no ratings.

## Out of scope (recorded)

- Idea card rating: change 11 (#36).
- Pre-rating, «territorio nuevo», weekly questions, «acerté»: 3b.
- Half-life, renewal by use, anchored topics, «¿Te sigue interesando?», «Qué subir después»: 3c.
- More signals (searches 1b, pillar strength, debates, metrics): 3b or later.
