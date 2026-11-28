# Change 6c-4 · Provisional pillar for claims without topic

Part of change 6 (#21) of Coni's request of 2026-10-31 (`docs/pedido-coni-2026-10-31/pedido-original.md`, change 6,
point 7: «una afirmación sin tema recibe el pilar del tema más parecido, marcado "provisorio" hasta que entre a su
tema»). 6a, 6b, 6c-1, 6c-2 and 7a are in production. 6c-3 (monthly report) and 6d (list editing) come later.

Decisions taken with Federico on 2026-11-28:

- **Store the nearest topic, not the pillar.** Pillars are per network since change 15 (`tema_pilares`), so the
  provisional pillars per network are read from the nearest topic at read time. If Coni changes that topic's pillars,
  the provisional ones follow.
- **Threshold 0.5** (Coni's value), kept in the calibration next to the other thresholds.
- **Orientative only.** The engine, ideas, theories and metrics keep using real topics.

Production on 2026-11-28 (read only): 110 of 189 live claims have no topic; all 13 topics have a non-layer pillar.
Score of each claim against its nearest topic (`tema_mas_cercano`, inner product against the centroid, the measure the
assignment uses; topic threshold 0.6933): 59 at 0.60 or more, 33 between 0.50 and 0.59, 17 between 0.40 and 0.49, 1
below 0.40. With 0.5, 92 claims get a provisional pillar. The 58 hooks shown «Sin red» in the hooks library are claims
without topic.

## Data (one migration)

- `afirmaciones.tema_provisorio_id uuid null references temas (id) on delete set null` and
  `afirmaciones.parecido_provisorio double precision null`. Both null or both set (check constraint).
- Trigger `soltar_tema_provisorio` (before update of `tema_id`): when `tema_id` becomes not null, both columns become
  null. A claim with a topic never keeps a provisional one (check constraint: `tema_id is null or tema_provisorio_id is
  null`).
- `calibraciones_de_parecido.pilar_provisorio double precision not null default 0.5`. New calibrations created by
  `probar-modelo-de-huellas` take the default unless they set it; `leerCalibracion` returns it.
- View `pilares_provisorios` (`security_invoker = true`): one row per (claim, network, pillar) for claims with
  `tema_id is null` and a `tema_provisorio_id` whose topic is not fused (`fusionado_en is null`), from `tema_pilares`
  with `es_capa = false`, joined to `categorias` for the pillar name. Columns: `afirmacion_id`, `red`, `pilar_id`,
  `nombre`, `parecido`. Read by Coni and the maintainer through the RLS of the underlying tables.
- `biblioteca_de_ganchos` (6b view) is replaced so `pilares` falls back to the provisional pillars when the claim has
  no topic, each element gaining `provisorio: true|false`. Same columns otherwise; real pillars always win.

## Computing it (no Claude, no Voyage: vectors exist)

- A new module next to the topics code (`lib/ingesta/pilar-provisorio.ts`), `asignarTemasProvisorios(db, calibracion)`: for every live claim (`excluida = false`) with
  a vector and no topic, calls `tema_mas_cercano(vector, calibracion.pilar_provisorio)` and writes `tema_provisorio_id`
  and `parecido_provisorio` (or nulls both when nothing reaches the threshold). Writes only rows whose value changes,
  with `.is("tema_id", null)` so a claim that just entered a topic is not touched.
- Runs inside `mantenerTemas` (the frequent maintenance job, every 10 minutes) after topic assignment and formation, so
  fused topics and newly formed ones are reflected within one cycle. The first run after the deploy fills today's 110.
- Errors follow the job's rules: a database failure throws; nothing here can open a provider pause.

## Screens

- **Hooks library (`/biblioteca/ganchos`):** a hook without topic shows its provisional pillar per network with a
  «provisorio» marker (table, panel and phone card). The network and pillar filters include provisional pillars;
  «Sin red» keeps only hooks with neither topic nor provisional pillar.
- **Claim page (`/biblioteca/afirmaciones/[id]`, 6c-1):** where the topic goes, a claim without topic reads
  «Sin tema todavía» and, when it has one, «Pilar provisorio: X (LinkedIn) · Y (Instagram)». Pillar names come from
  `categorias`, never code constants.
- Desktop and phone keep the existing layouts of those pages.

## Out of 6c-4

The engine, ideas, theories, weekly batch, metrics and search do not read provisional pillars. Monthly report (6c-3),
list editing (6d), hooks of published pieces.

## Testing

- **Integration (local Supabase):** the trigger clears both columns when the claim enters a topic; the check
  constraints hold; `asignarTemasProvisorios` respects the threshold, skips excluded claims and claims with topic,
  clears the value when nothing reaches the threshold, and writes only changes; the view returns one row per network
  and pillar, excludes layers and fused topics; `biblioteca_de_ganchos` returns provisional pillars marked
  `provisorio: true` only for hooks without topic, and real pillars otherwise; the calibration default is 0.5.
- **Unit:** pillar grouping per network for the claim page; library filter parsing with provisional pillars; the
  «Sin red» rule.
- **e2e:** filter the hooks library by a network and pillar that only a provisional hook has; the claim page shows
  «Sin tema todavía» with its provisional pillars.
- **Visual:** captures at 375, 768, 1024 and 1280 px of both pages.

## Rollout

Migration to staging via MCP, Trigger staging deploy, check the first maintenance run there. Production `db push` and
Trigger deploy with Federico's OK; check the counts after the first run (expected about 92 of 110).
