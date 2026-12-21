# Change 1-B: «Conexiones nuevas» and the «Cerca ↔ Explorar» slider (issue #28)

Second part of change 1 (Coni's request, `docs/pedido-coni-2026-10-31/pedido-original.md`, change 1 point 4 and stage B,
L.7281-7287; SQL sketch L.7380-7403; domain sketch L.7514-7640). 1-A («Buscar», PR #183, spec
`2026-12-21-buscar-1a-design.md`) is in production since 21-12-2026. 1-C (collections) comes next; 1c (#29, pilot and
versioned parameters) and 1b (#30, history) stay apart.

## Decisions taken with Federico (21-12-2026)

1. **The slider lives in Coni's account** (`ajustes`), so every search and every device uses it, and 1c can later propose
   changes she approves. Each search logs the value it ran with.
2. **One extra SQL function** `conexiones_nuevas`, run in parallel with `buscar_ideas` (no added latency). It returns
   candidates with their measures; the final scoring is pure TypeScript, easy to test and to calibrate in 1c.
3. **Two hops as sketched**: phrase → the `haz` nearest live topics (centroid) → for each topic, the `haz` filtered claims
   of *other* topics closest to that centroid. `haz` 4, relevance floor 0.4.
4. **Novelty** = 1 minus the highest closeness to what Coni already saw or used (claims she opened from a search, claims in
   the backing of her pieces) and to her topics of current high interest (weight ≥ 0.5).
5. **Solid evidence** is `estudio`, `guia_consenso`, `clinica` (the set used everywhere in the code; the sketch missed
   `guia_consenso`).
6. **No reranker on connections** (they are far on purpose; the reranker would punish that).
7. **Words-only searches have no connections** (they need the vector); the block says so.
8. **Five slider steps** (0, 0.25, 0.5, 0.75, 1), default 0.5. Block sizes: «Lo más cercano» `20 - round(8p)`,
   «Conexiones nuevas» `5 + round(3p)`: Cerca 20 + 5, middle 16 + 7, Explorar 12 + 8. At the default «Lo más cercano»
   goes from 20 to 16.
9. **Moving the slider saves it and runs the same phrase again** (the vector comes from the cache; only the reranker is
   paid, about US$ 0.0002, free within Voyage's free tier).

## Database (one migration)

### Shared filters

- Extract the candidate filtering of `buscar_ideas` (live material, hidden only with the flag, and every filter: red,
  pilar, autor, tipo, evidencia, publico, dolor, emocion, gancho) into an internal function
  `ideas_filtradas(p_filtros jsonb, p_ver_ocultas boolean) returns setof uuid` (or a table of the columns both need),
  `search_path ''`, executable only by the definer functions (revoke from public, anon, authenticated).
- `buscar_ideas` is recreated using it with **identical behaviour**: every 1-A integration test must still pass unchanged.
  Filter validation (keys, values, `vector_invalido`) stays where it is or moves into a shared validator; same error codes.

### `conexiones_nuevas(p_vector vector(1024), p_filtros jsonb, p_ver_ocultas boolean, p_haz int default 4)`

- Security definer, `search_path ''`, raises `solo_coni` unless `es_coni()`; same filter validation as `buscar_ideas`;
  `p_haz` between 3 and 5 (else `haz_invalido`, 22023); `vector_invalido` for a wrong dimension. Grant to
  `authenticated` only.
- **Hop 1**: the `p_haz` live topics (`fusionado_en is null`) whose `modelo_centroide` is the current fingerprint model,
  nearest to `p_vector` by cosine; `salto1` = that similarity.
- **Hop 2**: for each of those topics, the `p_haz` claims from `ideas_filtradas` whose topic (`coalesce(tema_id,
  tema_provisorio_id)`) is a different topic, whose `modelo_vector` is the current model, nearest to the topic centroid;
  `salto2` = that similarity.
- **Measures per candidate**: `pertinencia` = cosine claim vs `p_vector`; `novedad` = `1 - greatest(max cosine to the
  seen-or-used claims, max cosine to the centroids of high-interest topics)` (0 inputs → novelty 1); `otro_pilar` = the
  claim's topic shares no non-layer pillar (`tema_pilares`, `not es_capa`, active category) with the hop-1 topic;
  `otro_autor` = no claim of the hop-1 topic has the same author (`coalesce(claim.autor_id, material.autor_id)`);
  `solida` = evidence in the solid set.
- **Seen or used** (computed inside, nothing passed from the client): claims in `busqueda_eventos` (`abierto`) and the
  claim ids inside `piezas.respaldo -> 'afirmaciones'` (the frozen backing of every piece). Taller combinations name
  topics, not claims, so they do not count here. **High interest**: `interes_con_peso()` rows with `nivel = 'alto'` and
  `peso >= 0.5`, any network.
- Returns up to `p_haz × p_haz` rows: `afirmacion_id`, display columns like `buscar_ideas` (texto, material, autor,
  tema of the claim, tipo, evidencia, oculta), `tema_puente_id`, `tema_puente_nombre`, `salto1`, `salto2`,
  `pertinencia`, `novedad`, `otro_pilar`, `otro_autor`, `solida`.

### Slider and log

- `ajustes.perilla_del_buscador numeric(3,2) not null default 0.5 check (perilla_del_buscador in (0, 0.25, 0.5, 0.75,
  1))`; `cambiar_perilla_del_buscador(p_valor numeric)` (security definer, solo Coni, `perilla_invalida` otherwise) and a
  read path for Coni (the existing ajustes read or a small function).
- `busquedas.perilla numeric(3,2)` (null for searches logged before 1-B).
- `busqueda_resultados.bloque text not null default 'cercano' check (bloque in ('cercano', 'conexion'))`,
  `camino jsonb` (tema puente id and name, salto1, salto2, novedad), and `via` / `puesto_sin_reranker` become nullable
  with a check: required when `bloque = 'cercano'`, null when `bloque = 'conexion'`. The unique key used by
  `busqueda_eventos` (busqueda, afirmación) keeps working because a claim appears in only one block per search.

## Server

### `lib/dominio/buscador.ts`

- `PARAMETROS_PROVISORIOS = { haz: 4, pisoConexiones: 0.4, perilla: 0.5 }` and `PASOS_DE_PERILLA = [0, 0.25, 0.5, 0.75,
  1]`; constants until 1c.
- `tamanosDeBloques(perilla)` → `{ cercanos, conexiones }` as in decision 8. `loMasCercano(ordenados, cercanos)` slices to
  the given size (threshold rule from 1-A unchanged).
- `puntuarConexion(candidato, perilla)`: null if `pertinencia < pisoConexiones`; else
  `(1 - p) × (0.5 × pertinencia + 0.25 × (salto1 + salto2)) + p × novedad + 0.05 × (solida + otroPilar + otroAutor)`.
- `conexionesNuevas(candidatos, yaMostradas, perilla)`: drops claims already in «Lo más cercano», keeps the best-scored
  path per claim, sorts by score (ties by pertinencia, then id), slices to `conexiones`.
- `caminoEnPalabras` for the accessible label: «de tu frase, por el tema X, a esta idea».

### `lib/buscador/buscar.ts`

- Read Coni's slider together with authors and pauses.
- Full mode: `conexiones_nuevas` in parallel with `buscar_ideas` and `temas_por_palabras`. Words-only: not called;
  `conexiones` is `{ estado: 'sin_significado' }`.
- `conexiones_nuevas` failure: logged with context (never the phrase), the block comes back `{ estado: 'error' }` with
  no results; the search goes on.
- Log: `busquedas.perilla`; connection rows with `bloque = 'conexion'`, `puesto`, `similitud = pertinencia`, `camino`.
- Return shape gains `perilla` and `conexiones: { estado: 'listas' | 'vacias' | 'sin_significado' | 'error',
  resultados: ConexionDeBusqueda[] }` where each item is a `ResultadoDeBusqueda` plus `temaPuente { id, nombre }`.

### Actions

- `cambiarPerillaAccion(valor)` behind the Coni session, zod on the five steps.

## Screen

- **Slider** above the results (not inside «Filtros»): label «Cerca ↔ Explorar», five steps, «Cerca» on the left and
  «Explorar» on the right; a native range input (keyboard and screen reader: «Cerca ↔ Explorar, paso 3 de 5»). On
  release it saves and searches the same phrase again; meanwhile the previous results stay visible, dimmed, with
  «Buscando en tu biblioteca…» in the live region. Before the first search it only saves.
- **«Conexiones nuevas»** block under «Lo más cercano», its own `h2`, same card as the close results plus the path line
  «tu frase → Tema X → esta idea» with the topic linked to its page (arrows are visual; the accessible text is
  `caminoEnPalabras`). Opening a connection logs `abierto` like any result.
- Empty states: words-only «Las conexiones nuevas necesitan el buscador por significado.»; no candidate over the floor or
  an error «No encontré conexiones nuevas para esta frase.»
- Desktop: connections in two columns from 1280 px, like the close results. Phone: one column. Measured at 768, 1024 and
  1280.
- Spanish of Chile, tú, no long dashes.

## Tests

- Unit: `tamanosDeBloques` at the five steps, `puntuarConexion` (floor, both ends of the slider, bonuses),
  `conexionesNuevas` (dedupe, excludes «Lo más cercano», size), `loMasCercano` with a size, `buscar.ts` modes (full with
  connections, words-only, connection failure), the slider action and the screen (slider saves and re-searches, block
  and empty texts, path link).
- Integration (one file at a time): `conexiones_nuevas` reaches a claim of another topic in two hops; never returns a
  claim of the hop-1 topic; respects filters and hidden claims; ignores other models; an opened claim and a used claim get
  low novelty; a high-interest topic lowers novelty of claims near it; `otro_pilar` / `otro_autor` / `solida`; WAV gets
  `solo_coni`; `haz` bounds; **all 1-A `buscar-ideas` tests pass unchanged after the filter extraction**; log rows with
  `bloque` and the via check; slider column and function.
- E2E: the slider is saved and survives a reload; words-only search shows the connections empty text (no vector in local
  and CI).

## Rollout

`db push` (dry-run first) → merge → check the Vercel deploy of the merge sha. No Trigger change. Manual check in production
with Coni's session: a search shows «Conexiones nuevas» with paths, and moving the slider changes the block sizes.

## Out of 1-B

Collections and «Guardar en colección» (1-C); sending saved connections to the Taller (after 1-C); proposing slider and
`haz` changes, versioned parameters, pilot ratings (1c); history and term groups (1b).
