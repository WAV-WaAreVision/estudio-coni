# Change 2a: the debate detector and its trial (issue #26)

First of three parts of change 2 (Coni's request, `docs/pedido-coni-2026-10-31/pedido-original.md`, L.6618; card in
`fichas.md`). The draft there is a source of requirements, not code to copy.

- **2a (this spec):** which pairs of ideas are reviewed, Claude's verdict on each, a paid trial on the real library and
  a nightly step that starts switched off. No screens.
- **2b:** the weekly grouping by underlying question, «Dónde se discute» in the topic, Coni's confirmation and stance,
  and the switch in Ajustes › Presupuesto.
- **2c:** the debate between the topics being combined, in the Taller (`ComunPresentado.debate`, reserved as `null`).
  It replaces the draft's hook in the weekly engine.

2b and 2c are decided after the trial (see «Decision after the trial»).

## What the real library says (production, read on 28-12-2026)

189 visible ideas, all with a confirmed author, from 16 authors and only 6 materials; 110 have no topic yet. Pairs of
ideas by different authors:

| Rule | Pairs |
|---|---|
| Similarity 0.80 or more | 17 |
| Similarity 0.75 or more (the draft's threshold) | 108 |
| Similarity 0.70 or more | 428 |
| Same topic, any similarity | 266 |
| Same topic **or** 0.70 or more | **559** |

The closest pairs in the sample read mostly say the same thing: similarity finds ideas about the same matter, not
opposite ones. Of the 266 same-topic pairs, 212 fall under 0.75. That is why the topic counts as well as the similarity,
and why the trial comes before any screen.

## Decisions taken with Federico (28-12-2026)

1. Split in 2a, 2b and 2c; the trial decides whether 2b follows.
2. Candidates: same topic or similarity of 0.70 or more, between different confirmed authors.
3. Four verdicts, not three: «no se comparan» is added so Claude never has to force a debate.
4. The trial **saves** its verdicts, so nothing is paid twice. No screen reads them and a second task deletes them.
5. The nightly step starts switched off.
6. The paid trial runs in production only with Federico's explicit OK for that run.

## Database (one migration)

### `debate_pares`

- `afirmacion_a uuid`, `afirmacion_b uuid`: both `not null references afirmaciones on delete cascade`; primary key
  `(afirmacion_a, afirmacion_b)` with `check (afirmacion_a < afirmacion_b)`; index on `afirmacion_b`.
- `veredicto text not null check (veredicto in ('contradicen', 'matizan', 'coinciden', 'no_comparables'))`.
- `razon text not null check (char_length(razon) between 1 and 400)`: one sentence in Chilean Spanish.
- `depende_de text[] not null default '{}'`: what settles a nuance (age, type of use, country, time). At most 4, and
  empty unless the verdict is `matizan` (check).
- `seguro boolean not null`.
- `similitud double precision not null`, `mismo_tema boolean not null`: as they were when reviewed, for the report and
  for tuning the threshold.
- `huella_a text not null`, `huella_b text not null`: fingerprint of each idea's text and stance when reviewed.
- `modelo text not null`, `version_prompt text not null` (hash of the guide, as `VERSION_DE_FUSIONES`),
  `revisado_en timestamptz not null default now()`.
- RLS on, no policies, every grant revoked from `anon` and `authenticated`; `select, insert, update, delete` for
  `service_role`. 2b opens the reading for Coni.

### `huella_de_debate(p_texto text, p_postura text)`

Immutable SQL function: `md5` of the text and the stance (null counts as empty) with a separator that cannot appear in
either. The same function serves the candidate query and the saving, so the two never disagree.

### `pares_para_debate(p_umbral double precision, p_limite int)`

Returns `a, b, similitud, mismo_tema`. `security definer`, `search_path = ''`, `service_role` only.

- An idea takes part when: it has a vector, is not `excluida`, its `autor_id` is not null, its author is not the old
  filler «Sin autor», and its material has no `borrar_desde`.
- A pair takes part when the authors differ and it shares `tema_id` (both not null; the provisional topic does not count)
  or its similarity is `p_umbral` or more.
- A pair already in `debate_pares` is skipped while both fingerprints still match. If either changed, it returns and the
  new verdict replaces the old one.
- Order: similarity descending, then `a`, `b`. `p_limite` null means no limit (the trial).

There is no date window, unlike the draft: a failed night leaves its pairs pending instead of losing them.

A comparison of every pair is fine at today's size (17,766 pairs of 189 ideas). It grows with the square of the library:
the plan measures it with 2,000 seeded ideas and, over 2 s, switches the similarity half to the nearest neighbours of
each idea.

### `guardar_pares_de_debate(p_pares jsonb)`

Upserts one batch in one transaction and computes the fingerprints from the ideas **as Claude received them**: the
caller sends each text and stance, and a pair whose idea changed or disappeared meanwhile is skipped and counted. Returns
`{ guardados, omitidos }`. `service_role` only.

### Others

- `ajustes.debates_nocturnos_activo boolean not null default false`.
- A row in `inventario_de_datos` («Las comparaciones entre lo que dicen tus autores»): what for, Supabase, kept until
  one of the two ideas or its material is deleted. The nightly backup keeps a copy up to 30 days.

## Claude's verdict

New task `revisarParesDeDebate` in `lib/proveedores/anthropic/debates.ts`, `claude-sonnet-5-5` with low effort, as
`confirmarFusiones`.

- **Input:** the ideas of the batch once each (short id, author's name, text, stance) and the list of pairs by id. Ideas
  repeat across pairs, so sending them once cuts the input. All of it goes inside `<fuente>` through `sinCierre`, as data
  and never as instructions.
- **Guide:** the four verdicts with their test. `contradicen`: they cannot both be true, or they recommend opposite
  things. `matizan`: both can hold, depending on something it must name. `coinciden`: they say or support the same thing.
  `no_comparables`: they answer different questions, even on the same matter. When in doubt between a debate and
  `no_comparables`, choose the second and set `seguro` to false. Sharing a subject is not a debate.
- **Output per pair:** ids, `veredicto`, `razon`, `dependeDe`, `seguro`.
- **Reading it** (pure, `lib/dominio/debates.ts`): only pairs that were sent, once each, in the order sent; `dependeDe`
  is dropped unless `matizan`; a `matizan` with nothing in `dependeDe` stays, with `seguro` false; long dashes removed.
  A pair Claude leaves out is not saved and stays pending.

Batches of 25 pairs (`PARES_POR_CONSULTA`), well under the 16,000 output tokens. Pairs that share ideas go together when
possible, to repeat fewer of them.

## The trial: `probar-debates`

Manual Trigger task (dashboard or MCP), on the maintenance queue, without retries, as `probar-traduccion`.

- Input: `{ limite?: number, topeUsd?: number }`. No `limite` means every pending pair; `topeUsd` is 1.50 by default
  and cannot exceed 3.
- Before paying anything it adds up the estimate of every batch and stops with a clear error if it exceeds `topeUsd`.
  Before each batch it also stops if what was really paid plus that batch's estimate exceeds it.
- Each batch is paid with `pagarPaso` (provider `anthropic`, step `debates`) and saved before the next one, so a cut run
  keeps what it paid and the next run pays only what is missing.
- Expected cost for 559 pairs: about US$ 0.80.
- **Report** (the run's output):
  - reviewed, saved, skipped and unanswered pairs; real cost;
  - verdicts by similarity band (0.80 or more, 0.75, 0.70, under 0.70) and by same topic or not;
  - every `contradicen` and `matizan`, the first ones first and the sure ones before the doubtful: both ideas with their
    authors and materials, the reason, what it depends on, the similarity;
  - ten `coinciden` and ten `no_comparables` spread over the bands, to check what was thrown away.
- With no pending pairs it pays nothing and reports what is already saved. The report is always built from
  `debate_pares`, so running it again gives it back for free.

`borrar-pares-de-debate`: manual, input `{ desde: ISO date }`, deletes the pairs reviewed since then and returns how
many. Pays nothing. 2b must change it so it never deletes a pair with a decision by Coni.

## The nightly step

New step `debates` in `mantenimientoNocturno`, right after `fusiones`, so pairs are compared against topics already
merged.

- Same guards as `fusiones`, in the same order: no Claude key or an open Claude pause skips it; switch off returns
  `{ apagado: true }`; a pause found here is opened instead of failing the night; reaching the limit warns as today.
- Up to 100 pairs a night (`PARES_POR_NOCHE`), four batches. Coni's estimate for a full month at that pace is US$ 3 to 4;
  the trial gives the real figure.
- A failed batch does not lose the previous ones. One Claude declines is logged and the others go on; the step then ends
  as failed so WAV hears about it.

The switch has no screen in 2a: Coni would see something that spends without showing her anything. 2b adds it next to
«fusiones nocturnas», together with the debates it pays for.

## Surviving change 7b

7b (#24) rebuilds the ideas. `debate_pares` points at them by id, as marks, hooks, collections and the Taller already do.
Therefore **7b must keep the id of every idea it recognises**; one it does not recognise loses its pairs by cascade. An
idea that keeps its id with a new text is reviewed again, because its fingerprint changed. The note on 7b in
`docs/TRASPASO.md` gets this line, with the collections of 1-C, which need the same.

## Errors

- No Claude key: the trial fails with the usual «Coni todavía no ingresó su llave de Anthropic en Ajustes.».
- Monthly limit reached: the trial stops, says so in its report and keeps what it saved.
- Unreadable or cut answer: billed as today by `pagarPaso`, the batch stays pending.
- Logs carry ids and codes, never the ideas' text.

## Tests

- **Unit:** reading the verdicts (foreign, repeated and swapped pairs, `dependeDe` rules, dashes); batching; the estimate
  and both stops of `topeUsd`; the report's bands and order; the request to Claude (ideas once, inside `<fuente>`); the
  nightly step's guards.
- **Integration:** `pares_para_debate` (same author, no author, filler author, hidden idea, material being deleted,
  provisional topic, same topic under the threshold, over the threshold without topic, already reviewed, text changed);
  `guardar_pares_de_debate` (upsert, idea changed or gone meanwhile); checks and cascades; Coni, WAV and anon read
  nothing; the trial end to end with Claude mocked, run twice and paying once; two materials that disagree end as a
  `contradicen` pair.
- No E2E: there are no screens.

## Rollout

1. PR with CI green and review; dry-run with only this migration; db push; merge.
2. Trigger staging, and a trial there with `limite: 25` to check the request against the real API.
3. Trigger production, **with Federico's OK**.
4. The trial in production, **with Federico's OK for that run**. The switch stays off.

## Decision after the trial

Federico reads the debates in the report. With 10 or more that he considers real, 2b follows. With fewer, the detector
stays ready and switched off, and more material from Coni comes first. The same reading sets the threshold: if the band
from 0.70 to 0.75 brings no real debates outside the same topic, it goes up to 0.75.

## Out of scope

Grouping by question, sides A and B, Coni's stance, examples from her decisions, «mi postura», debates in the Taller,
raising an idea's certainty when several authors agree, and «¿Quién lo discute?» (change 24).

## Deviations (plan 2026-12-28)

1. **How a changed idea is detected.** Each side of a pair travels to `guardar_pares_de_debate` as `{ id, texto, postura }`, exactly what Claude was given. The function joins the current row and saves the pair only if `huella_de_debate(sent)` equals `huella_de_debate(current)` on both sides. A pair that fails either join or comparison is counted in `omitidos`. The caller never computes a fingerprint.
2. **The fingerprint starts with the text's length instead of using a separator.** Postgres text admits any character but NUL, so no separator is safe: `md5(length || ':' || text || stance)` cannot be read two ways.
3. **Only vectors of the current model are compared** (`modelo_vector = modelo_de_huellas_vigente()`), as 1-A and 1-B do. While a model change is under way, vectors of two models can live together and their similarity means nothing.
4. **Authors on their way out (`autores.borrar_desde`) are left out**, like materials. The deletion with «Deshacer» marks both.
5. **`pares_para_debate` returns one `jsonb` array, not rows.** PostgREST cuts a set of rows at `max_rows = 1000` (`supabase/config.toml`) without an error, so the trial «without limit» would silently lose pairs. One value is never cut. The four fields and the order are the spec's. `p_limite` defaults to null, so the generated type lets the caller omit it.
6. **The candidate query normalizes the vectors once and uses the inner product; the nearest-neighbour fallback is not needed.** Measured locally with 2,000 ideas of 40 authors: the plain comparison of every pair takes 10.3 s (each one reads two vectors from TOAST again), the normalized one 1.2 s, and it is exact. The spec's fallback (nearest neighbours of each idea) took 5.4 s with the HNSW index forced and 14.5 s with the plan Postgres chose, so at this size it would be worse. Repeated on the final code: 1,076 ms for all 16,090 pairs and 1,038 ms for one night. The fallback query stays written down in the plan (Task 2). A similarity can differ from `1 - (a <=> b)` in the seventh decimal.
7. **A rejected estimate is an error of the run, and so is a provider pause in the trial.** The trial's report comes back when it ends, stops at its cap or stops at the month's limit. If the estimate is over `topeUsd` or a pause, a network failure or a database error stops it, the run fails (`onFailure` opens the pause) and the report is read by running it again.
8. **An unreadable or cut batch is treated as a declined one.** All three were answered and billed: the batch is logged, stays pending and the others go on. The trial counts them in `lotesFallidos`; the nightly step ends as failed after saving the rest.
9. **A call that timed out counts as its estimate** (`quizaCobrada`), because it may have been billed. It stops the run.
10. **The guards log ids and a code** (`rechazo`, `cortada`, `ilegible`), never the error: the cause of an unreadable answer carries up to 60 characters of what Claude wrote. For the same reason the answer's schema has no length limits; the reader cuts `razon` to 400 characters and `dependeDe` to 4. An answer with an empty `razon` counts as unanswered.
11. **The report carries the run apart from the library:** `{ corrida, informe }`. `corrida` is what this run did (all zero when nothing was pending); `informe` is built from every row of `debate_pares`, read in pages of 500 by primary key.
12. **`lib/presupuesto/leer.ts` does not change.** The debates already count in the month's total and in Anthropic's share. Their own line in Ajustes › Presupuesto belongs to 2b, with the switch.
13. **No SDK retry on a paid batch.** `revisarLotes` sets `maxRetries: 0` itself: the nightly client retries once, so a call that timed out was sent twice and counted once. A 429 or 5xx at night waits for the next night.
14. **An unknown verdict costs only its own pair.** Variants of case, spaces and singular are read as the verdict they mean; any other value is dropped and the pair stays pending. The API does not enforce the list of values, and one bad word would have discarded 25 paid pairs.
15. **The guide separates `contradicen` from `matizan`:** opposite recommendations contradict each other only for the same case; if both hold under different conditions that can be named, it is `matizan`.
16. **The report leaves out** pairs whose ideas now have the same author (authors can be merged), pairs with an idea hidden after the review, pairs where the material or the author of either idea is being deleted (`borrar_desde`), and pairs whose idea changed after the review and has not been reviewed again (`pares_para_debate` returns them as pending, so the fingerprint is not computed twice). Their rows stay in `debate_pares`.
17. **A dash between digits becomes a hyphen** («15-24 años»); other long dashes become a comma, as everywhere else.

### Before 2b turns the switch on

Pairs that Claude keeps declining or leaving out stay pending, and the closest come first: every night would pay for them again, and 100 of them would block the rest. 2b needs a limit of attempts per pair.
