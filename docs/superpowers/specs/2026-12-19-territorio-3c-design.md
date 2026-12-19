# Change 3c: interest fades, anchors and «¿Te sigue interesando?» (issue #25)

Third and last part of change 3 «Mi territorio de interés» (kit `docs/pedido-coni-2026-10-31/pedido-original.md`,
«Cambio 3», section «Media vida de mis calificaciones»). 3a (rate per topic and network, `tema_calificaciones`) and 3b
(guesses, territorio nuevo, weekly questions, «acerté») are in production since 17-12-2026. #25 closes with 3c.

## Decisions (Federico, 19-12-2026)

1. **Renewal by use: only the Taller for now.** A combination in the Taller that includes a topic renews it in both
   networks (`combinaciones` has no network). Publishing, picking an idea and searching renew later, when change 11
   (#36, idea to topic) and the search (changes 1 and 1b) exist.
2. **One rhythm per network** in Ajustes: 1, 3, 6 or 12 months, starting at 3.
3. **Anchors per network, up to 10 per network.** Only a topic rated in that network can be anchored.
4. **Fading «alto» topics go first** in the weekly batch of 3b, inside its 5 slots, with their own card.
5. **«Qué subir después»: same filter, new order.** Topics with one author and at least 3 claims, ordered by the
   highest current interest value across networks, then by claims. Needs a Trigger deploy (the weekly motor runs there).
6. **Computed in the database on read**, as in 3b: no nightly job.

## Data

Migrations are additive. Names below are the contract; the plan fixes file names.

### Rhythm

- `ajustes` gets `ritmo_interes_instagram` and `ritmo_interes_linkedin`, `smallint not null default 3`, check in
  (1, 3, 6, 12) months.
- Written only through `cambiar_ritmo_de_interes(p_red text, p_meses smallint)`: security definer, Coni only
  (42501 `solo_coni`), `red_invalida`, `ritmo_invalido` (22023).
- A month is 30 days for the formula.

### Anchors

- Table `tema_anclas (tema_id uuid references temas on delete cascade, red text check in (instagram, linkedin),
  anclada_en timestamptz not null default now(), primary key (tema_id, red))`. RLS: Coni and WAV read; no direct writes.
- `anclar_tema(p_tema uuid, p_red text)`, security definer, Coni only:
  - `red_invalida`; `tema_no_disponible` when the topic is merged or missing;
  - `sin_calificar` (22023) when the topic has no current rating other than «sin» in that network;
  - `limite_de_anclas` (22023) when the network already has 10 anchors on live topics;
  - anchoring an anchored topic writes nothing.
- `soltar_tema(p_tema uuid, p_red text)`: Coni only; removes the row; nothing to remove writes nothing.
- A merged topic keeps its anchor row; anchors of merged topics do not count and do not apply. Undoing the fusion
  brings the anchor back by itself.
- Removing her rating (tapping the marked level, «sin») also removes the anchor in that network, in the same
  transaction of `calificar_tema`.

### Confirmation

- New origin `confirmacion` in `tema_calificaciones` (the check is rewritten in full: temas, carta, fusion,
  deshacer_fusion, preguntas, confirmacion).
- `confirmar_interes(p_tema uuid, p_red text)`, security definer, Coni only: `red_invalida`, `tema_no_disponible`,
  `no_es_alto` (22023) when the current level is not «alto». Writes a row «alto», origin `confirmacion`,
  `nivel_adivinado` null. «Ya no tanto» and «Ya no» use `calificar_tema` with origin `preguntas`.
- `base_de_adivinanza` (3b) accepts `confirmacion` as her own rating. `aciertos_del_mes` is unchanged (it counts first
  ratings only; a confirmation is never a first rating).

### Current weight

`interes_con_peso(p_red text default null)` returns
`(tema_id, red, nivel, peso numeric, valor numeric, anclado boolean, renovado_en timestamptz, se_apaga boolean)`,
`language sql stable`, invoker, `search_path = ''`, for live topics with a current rating other than «sin».

- `renovado_en` = the latest of: the `creada_en` of the latest rating row of that topic and network (any origin, so a
  fusion row resets the clock), and the `creada_en` of the latest `combinaciones` row whose `temas` contains it.
- `peso` = 1 when anchored; else `round(0.5 ^ (days since renovado_en / (ritmo × 30)), 4)`.
- `valor` = level value (alto 1, medio 0, bajo -1) × `peso`. Both «alto» and «bajo» move toward neutral.
- `se_apaga` = level «alto», not anchored, `peso < 0.5`.
- Reading rhythm and anchors must work for Coni, WAV and service_role (the motor reads with service_role); another
  account gets no rows.

### Weekly batch (3b)

- `llenar_lote_de_preguntas` picks, before guesses: fading «alto» topics (`se_apaga`), oldest `renovado_en` first, in
  networks with any rating (the 10-rating minimum of 3b applies to guesses only). Then the 3b order.
- Item kind: `lote_de_preguntas_items` gets `tipo text not null default 'adivinanza' check in ('adivinanza',
  'se_apaga')`. `preguntas_de_la_semana()` returns it plus `renovado_en`.
- States of a `se_apaga` item: `pendiente` while still fading; `respondida` once a row with origin `confirmacion` or
  `preguntas` exists after the batch; `calificada` when another rating or a renewal (Taller) made it stop fading;
  `anclada` when it was anchored after the batch; `no_esta` for a merged topic.
- Order of the batch: last week's fading items that still fade, then new fading «alto» topics (oldest `renovado_en`
  first), then last week's guesses still unrated, then new guesses in 3b's order. A carried guess no longer goes ahead
  of a new fading «alto» (decision 4).

## Screens

- **Ajustes:** section «Tu interés» with two selects, Instagram and LinkedIn: «1 mes», «3 meses», «6 meses»,
  «12 meses». Help text: «En ese tiempo una calificación pierde la mitad de su fuerza si no la usas. Combinar el tema
  en el Taller la renueva. Los temas anclados no se apagan.»
- **Temas panel and topic page**, under the interest buttons, for a topic rated in that network:
  - not anchored: link «Anclar»; anchored: mark «Anclado» and link «Soltar»;
  - at the limit: notice «Ya tienes 10 temas anclados en LinkedIn. Suelta uno para anclar otro.»;
  - a fading «alto»: «Se está apagando: lo calificaste hace 4 meses» (whole months since `renovado_en`,
    rounded down; «hace 1 mes» in singular; with the minimum rhythm of 1 month it is always at least 1).
- **Phone card and desktop table:** short marks «Anclado» or «Se apaga»; anchoring happens in the panel or topic page.
- **Weekly questions page:** a `se_apaga` card reads «¿Te sigue interesando X en LinkedIn?» and «Lo calificaste alto
  hace 4 meses.», with buttons «Sí, me sigue interesando» (confirm), «Ya no tanto» (medio), «Ya no» (bajo) and link
  «Anclar». After: «Respondida» or «Anclado»; «Ya la calificaste» for `calificada`; «Ya no está» for `no_esta`.
  The Inicio notice of 3b counts these items too.
- **Semana, «Qué subir después»:** each topic shows its current interest when it has one: «Alto en LinkedIn», «Bajo
  en Instagram» (the network with the highest absolute value; ties go to LinkedIn). No mark when unrated.
- **Taller:** uses `valor` instead of the bare level. A guess still weighs half and never fades.
- Copy: Spanish of Chile, tú, no em dashes.

## Errors and permissions

- Anchoring, releasing, confirming and changing the rhythm are Coni only (`solo_coni`); WAV does not enter these
  screens (`exigirConi`, 404), as in 3a and 3b; it can read `tema_anclas` and `interes_con_peso` in the database.
- If reading weights fails, Temas and the Taller fall back to bare levels without fading and log the error; the weekly
  page shows its error screen.

## Out of scope

- Renewal by publishing, picking an idea or searching (changes 11, 1, 1b).
- The monthly recipe report (change 16) that reads the full history.
- Rating from the idea card (change 11).

## Rollout

Additive migrations: dry-run → `db push` → merge → confirm the Vercel production deploy for the merge sha → Trigger
deploy (Federico's OK) for «Qué subir después». Until Trigger deploys, the old order stays in the Semana.

## Testing

- Integration: weight formula at 0, 1 and 2 rhythms; anchor gives 1; Taller combination renews both networks; fusion
  row resets the clock; limit of 10 counts live topics only; `sin` removes the anchor; `confirmar_interes` only from
  «alto»; batch puts fading «alto» first and marks states; service_role reads weights, another account gets none.
- Unit: copy of the months, the marks, the card; «Qué subir después» order and marks.
- E2E: a fading «alto» reaches Inicio and the questions page; «Sí, me sigue interesando» clears it; anchoring from the
  panel shows «Anclado»; Ajustes changes the rhythm.

## Deviations

- **Anchor limit:** the 10 count only anchors that apply, a live topic with a current rating other than «sin» (through
  `tema_interes_vigente`), so the database and the screen agree. Anchors of merged topics do not count.
- **A stale anchor can exceed 10:** undoing a merge brings back the loser's anchor without a check, so a network can
  briefly hold 11 or more anchors that apply. Nothing breaks; she cannot anchor another one until she releases enough.
- **Batch order:** carried fading items that still fade, then new fading «alto» (oldest `renovado_en` first), then
  carried guesses still unrated, then new guesses in 3b's order. 3b's «carried first» now applies within each kind.
- **Accessible names:** the links read «Anclar en LinkedIn» / «Soltar en LinkedIn» (and Instagram) for screen readers;
  the visible text stays «Anclar» / «Soltar».
- **«Hace N meses»:** 30-day months (the formula's month), rounded down, minimum 1.
- **«Qué subir después» marks:** stored per run in the summary (`queSubir.interes`) as a snapshot, like the names. The
  mark is the stored level of the network with the highest absolute weighted value; ties go to LinkedIn. Summaries
  written before 3c show no marks.
- **Weekly card at the limit:** a `se_apaga` card shows the limit notice instead of «Anclar» when the network already
  has 10 anchors.
- **Weekly page reads weights only when needed:** `interes_con_peso` is read only when a `se_apaga` item is pending.
