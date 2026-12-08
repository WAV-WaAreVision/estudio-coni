# 21b: learn from reactions and suggest pairs (Taller de combinaciones, part 2)

Change 21 (#32) of `docs/pedido-coni-2026-10-31/pedido-original.md`, requirements 5, 6 and 8 (lines ~9867-9877;
domain sketch `aprender`, `ordenarOpciones`, `sugerir`, `avisosDeBalance` ~10195-10340). 21a is live (PR #148, merge
178d6b68). Design approved by Federico on 2026-12-08.

## Goal

The Taller learns which pairs and angles Coni likes, orders each round's options by that, and, once she has made ~10
combinations, proposes «Combinaciones que podrían interesarte», each with its reason in plain words and always one
that is different from her habit. A light notice says when a pillar or network has gone a month without combinations.
Everything here is free (database and TypeScript, no Claude call). Nothing is generated until Coni taps «Combinar».

Acceptance (her words): «después de 10 combinaciones aparecen sugerencias con su razón». Plus: «No me interesa» removes
a suggestion and that pair never comes back.

Out of scope (21c): the weekly notice and its silence control, the Sunday engine change and «Ver sugerencias». Empty
seams (null or empty list, never faked): interest per topic (change 3, `interes`, `territorioNuevo`), neighbours from
the weekly watch (change 24, origin `vigilancia`), performance of published pieces (change 13, `rindio`), recipe per
network (change 16, `puntuar`).

## 1. Learning profile (`lib/dominio/taller/perfil.ts`, pure)

`aprender(historial)` returns a profile from two sources:

- **Taller combinations** (weight 1): per pair of topics, how many combinations and saved options; per option, its
  angle (`enfoque`) and reaction. Discard motives `repetida` and `muy_obvia` count as a negative signal for the pair;
  `debil`, `no_es_mi_tono` and `otro` count against the angle only. An edited hook counts as saved.
- **Weekly engine ideas** (weight 0.5, decided by Federico 2026-12-08): ideas with `origen = 'motor'` whose theory has
  2 topics. `usada` or pinned (`fijada_en`) is positive for the pair, `descartada` negative, `idea` and `archivada`
  neutral. The engine has no Taller angles, so it informs pairs only. Production on 2026-12-08: 44 engine ideas, 7
  used, 9 discarded.

Profile fields: `deConi` (Taller combinations proposed by Coni, the only count for the threshold), `pares` (per pair:
times, positive and negative weight), `angulos` (save rate per angle, Taller only), `prefiereCercanos` and
`prefiereMismoPilar` (true or false only with at least 5 data points on each side, else null: no guessing), `rinde`
(null per network until change 13).

## 2. Option order

`ordenarOpciones(opciones, perfil)` sorts the visible options of a ready round by the save rate of their angle; ties
keep Claude's order. While fewer than 5 Taller options have a reaction, the order stays Claude's. Display only: the
stored `orden` does not change. `puntuar` is the seam for change 16.

## 3. Suggestions

- **Threshold.** Under 10 Taller combinations proposed by Coni, the Taller entry shows one quiet line: «Cuando lleves 10
  combinaciones te sugiero pares. Llevas N.» (singular «Llevas 1.»).
- **Pairs.** New SQL function `taller_pares(p_minimo_autores int)` returns every pair of live topics (not merged), any
  pillar, with `puente` (similarity of the topics' centroids, 0 to 1) and `autores_comunes`. Topics need at least one
  claim. Pairs already combined, already discarded as a suggestion, or negative in the profile are left out.
- **Choice.** `sugerir` picks 3 pairs by score and 1 exploration pair. Score: closeness by her preference (when known),
  one topic she combines often, shared authors (capped at 3), interest (change 3, null today; missing parts spread
  their weight over the present ones). Exploration: a «territorio nuevo» topic (change 3) or, today, the most distant
  pair where neither topic is in her habitual pairs.
- **Reason.** `razonDeSugerencia` in plain Spanish, no em dashes, e.g. «Combinas seguido impostor con TDAH. ¿Probaste
  impostor con liderazgo? Comparten 2 autoras y en LinkedIn calzan bien.» Exploration: «Algo distinto a lo habitual: X
  con Y.» Network from the pillars per network (change 15), never invented.
- **When.** Computed when Coni opens the Taller and the current week (Monday, America/Santiago) has none, then stored
  in `taller_sugerencias`; the same week reuses them. Unique per (semana, temas), so two tabs never duplicate.
- **Actions.** «Combinar» opens the Taller entry with both topics selected and the suggestion attached; she sees what
  they share for free and pays only on «Combinar» there (the combination records `propuesta_por = 'sugerencia'`,
  `entrada = 'sugerencia'`, `sugerencia_id`, and the suggestion becomes `combinada`). «No me interesa» marks it
  `descartada`: the pair never returns and counts as a negative signal.

## 4. Balance notice

`avisosDeBalance(delMes, activos)`: active pillars per network with no Taller combination in the last 30 days, and
networks with none. At most 2 lines on the Taller entry, never blocking, e.g. «Este mes no combinaste nada del pilar
Vínculos en Instagram.» Shown only once Coni has at least one Taller combination.

## 5. Data (one migration)

- `taller_sugerencias`: id, semana date, temas uuid[2] (sorted), razon (1 to 300), exploracion, origen
  (`aprendizaje`; `vigilancia` reserved for 24), puntaje, estado (`nueva`, `combinada`, `descartada`), creada_en;
  unique (semana, temas). RLS: Coni and maintainer read; writes through RPCs.
- `combinaciones.sugerencia_id uuid references taller_sugerencias on delete set null`.
- `guardar_sugerencias(p_semana date, p_sugerencias jsonb)`: es_coni, insert on conflict do nothing.
- `descartar_sugerencia(p_id uuid)`: es_coni, only from `nueva`.
- `pedir_combinacion` gains `p_sugerencia uuid default null`: sets `propuesta_por`, `entrada` and `sugerencia_id`, and
  marks the suggestion `combinada` in the same transaction. Same signature otherwise, grants kept.
- `taller_pares(int)`: security invoker, stable, reads with RLS.
- Reads for the profile: Taller combinations with options and reactions, and engine ideas with their theory's topics
  (read-only, existing tables).

## 6. Screens

Taller entry (`/biblioteca/taller`), above the picker: «Combinaciones que podrían interesarte» (cards with the two
topics, the reason, an «Algo distinto» mark on the exploration one, «Combinar» and «No me interesa»), or the threshold
line; then the balance lines. Desktop uses the width (cards in 2 columns from md, 4 from xl). Combination screen:
options in the learned order. Copy in Spanish (Chile, tú), no em dashes, never «sexóloga».

## 7. Tests

- Unit: profile (engine at half weight, discard motives, no preference under 5 points), order (Claude's order under 5
  reactions), suggestions (nothing under 10; after, reasons and exactly one exploration; discarded and combined pairs
  never return), reason text, balance.
- Integration: `taller_pares` (merged topics out), `guardar_sugerencias` idempotent, `descartar_sugerencia`,
  `pedir_combinacion` with a suggestion.
- e2e phone: with 10 seeded combinations the suggestions appear; «Combinar» opens the entry with both topics and what
  they share; «No me interesa» removes the card. Desktop at 768/1024/1280 with axe.

## Rollout

Migration with dry-run, merge. No Trigger change (nothing runs in tasks).
