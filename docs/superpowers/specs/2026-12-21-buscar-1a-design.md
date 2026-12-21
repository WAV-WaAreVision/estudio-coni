# Change 1-A: search by meaning and by words (issue #28)

Coni's request, change 1 (`docs/pedido-coni-2026-10-31/pedido-original.md`, from L.7258; card in `fichas.md`). Change 1 is
split in three parts: **1-A** (this spec: the «Buscar» screen with hybrid search, reranker, filters, hidden claims and
the search log), **1-B** («Conexiones nuevas» and the «Cerca ↔ Explorar» slider) and **1-C** (collections). The pilot
calibration (1c, #29) and history / term groups (1b, #30) stay as their own issues, after 1-C.

Dependencies already in production: Biblioteca inside Conidolly (29b stage 2), editable pillars per network (15),
source and speakers (5), topic fusions and aliases (9), interest per topic (3).

## Decisions taken with Federico (21-12-2026)

1. **Split** 1-A / 1-B / 1-C; this spec covers 1-A only.
2. **Reranker `rerank-3`** (Voyage's recommended model; US$ 0.05 per million tokens, first 200 M tokens free per
   account). A 50-claim rerank is about 3,500 tokens, about US$ 0.0002. Closes decision B2.
3. **Evidence is shown** with Coni's existing word «Qué la respalda» (the word «Evidencia» stays WAV-only,
   `lib/dominio/biblioteca/palabras.ts`). Result cards reuse `InsigniasDeIdea`; the filter uses the same label.
4. **Search log kept 12 months**: inventory row `busquedas`, deletion rule with `plazo_dias = 365`, nightly step that
   deletes and records the deletion.
5. **At the hard spending limit the search runs by words only** (free, no Voyage call) and says so. Same fallback when
   Voyage fails, is paused, or `VOYAGE_API_KEY` is missing.
6. **A phrase that looks like a person's name** (decision A4): the search runs, a soft notice is shown, and the phrase is
   not stored (the log row keeps everything else, `frase` null; the term vector is not cached).
7. **Architecture**: one server action plus one SQL function that returns both channels already fused; rerank in
   TypeScript. Not Trigger (too slow for a screen search; the request asks for < 3 s).
8. **Provisional similarity threshold 0.45** as a code constant until 1c brings versioned parameters. Claims that arrived
   by word are shown even below the threshold.

`VOYAGE_API_KEY` is already set in Vercel production (21-12-2026, by Federico). Not set for preview: previews search by
words only, which is fine.

## Database (one migration)

### Word columns

- `afirmaciones.palabras tsvector generated always as (to_tsvector('simple', public.unaccent_inmutable(texto || ' ' ||
  cita))) stored`, GIN index. `texto` is Coni's version (≤ 280) and `cita` the verbatim quote, so an acronym that only
  appears in the quote (for example «OMS») still matches.
- `temas.palabras` generated the same way from `nombre` plus `array_to_string(alias, ' ')`, GIN index.
- `'simple'` config so Spanish and English both match literally; `unaccent_inmutable` already exists
  (`20261003000100_ingesta.sql`). Both tables are small; the rewrite is acceptable.

### `buscar_ideas(p_vector vector(1024), p_texto text, p_filtros jsonb, p_ver_ocultas boolean)`

- **Security definer**, `search_path ''`, raises `solo_coni` unless `es_coni()`. Definer because it must read the
  current fingerprint model (`calibraciones_de_parecido`, service_role only) and compare `afirmaciones.modelo_vector`.
  Grant to `authenticated` only (the body enforces Coni).
- `p_vector` may be null (words-only mode); `p_texto` is required (1 to 300 chars).
- **Candidate set** (filters first, before any ranking):
  - `excluida = false` unless `p_ver_ocultas`.
  - Claim of a live material (`materiales.borrar_desde is null`).
  - Filters in `p_filtros` (all optional, validated again in SQL): `red`, `pilar_id` (through the claim's topic
    `tema_pilares`, else its provisional topic, else the material's `categoria_id`), `autor_id`, `tipo`, `evidencia`,
    `publico`, `dolor`, `emocion`, `gancho` (the closed lists of change 6).
- **Meaning channel** (only when `p_vector` is not null): cosine similarity `1 - (vector <=> p_vector)` against claims
  whose `modelo_vector` equals the current model; top 50.
- **Word channel**: `websearch_to_tsquery('simple', public.unaccent_inmutable(p_texto))` matched against the claim's
  `palabras` or its topic's `palabras` (so aliases count); rank with `ts_rank`; top 50.
- **Fusion**: reciprocal rank fusion, `1/(60 + rank)` per channel, summed; top 50 by fused score.
- **Returns** per claim: `afirmacion_id`, `similitud` (null if no vector), `puesto_significado`, `puesto_palabras`
  (null when the channel did not find it), `via` (`palabra`, `significado`, `ambas`), `puntaje_rrf`, `oculta`.
- A second function `temas_por_palabras(p_texto)` (same guard) returns the topics whose own `palabras` match, for
  the «Temas: X, Y» line: live topics only, at most 5.

### Log tables

All with RLS: Coni can insert and select her own rows; nothing for WAV; service_role deletes (nightly step).

- `busquedas`: `id`, `frase text null` (≤ 300; null when it looked like a name), `filtros jsonb`, `ver_ocultas`,
  `modo` (`completo` | `solo_palabras`), `motivo_modo` (`limite` | `proveedor` | `sin_llave` | null), `con_reranker`,
  `costo_usd numeric(10,4)`, `creada_en`.
- `busqueda_resultados`: `busqueda_id` (cascade), `afirmacion_id` (on delete cascade), `puesto`,
  `puesto_sin_reranker`, `via`, `similitud`, `puntaje_reranker`, `bajo_umbral boolean`.
- `busqueda_eventos`: `busqueda_id` (cascade), `afirmacion_id`, `tipo` (`abierto`; `guardado` arrives with 1-C),
  `creado_en`.
- `busqueda_terminos`: `texto_normalizado text unique`, `vector vector(1024)`, `modelo`, `veces_usado`, `creado_en`,
  `usado_en`. A term stored under an old model is re-embedded on use.

### Personal data

- Inventory row `busquedas` (what Coni searched and what she opened; for the search pilot and history; provider:
  none for the stored log, Voyage processes the phrase; country of Voyage as in the existing `textos_enviados_a_ia`
  row), `regla_de_borrado = 'busquedas'`, `plazo_dias = 365`.
- New key in `REGLAS_DE_BORRADO` and its label in `NOMBRES` (`lib/datos-personales`), plus a nightly maintenance step
  modelled on `lib/mantenimiento/huella.ts`: deletes `busquedas` older than 365 days (cascade takes results and events)
  and `busqueda_terminos` not used in 365 days, and records the deletion with `anotarBorrado`.
- This step runs in Trigger: **1-A needs a Trigger deploy** (with Federico's OK).

## Server

### `lib/dominio/buscador.ts` (pure, unit tested)

- `normalizarFrase(frase)`: trim, collapse spaces, lowercase, no accents (cache key).
- `pareceNombre(frase, autores)`: two or more consecutive words with an initial capital that are not a known author's
  name or alias and not an all-caps acronym. Single capitalised words do not trigger it.
- `conReranker(candidatos, puntajes)`: reorders by reranker score and keeps the previous position.
- `loMasCercano(resultados)`: at most 20; drops results below `UMBRAL_DE_SIMILITUD = 0.45` unless `via` includes
  `palabra`; marks `bajo_umbral` for the log.
- `etiquetaDeVia(via)`: «Por palabra», «Por significado», «Por palabra y significado».
- `costoDeBusqueda(tokensEmbed, tokensRerank, modelo)`: real cost, minimum US$ 0.0001 (column precision).

### `lib/proveedores/voyage.ts`

- `reordenar({ clave, consulta, documentos, modelo: "rerank-3", topK })`: `POST /v1/rerank`, returns
  `{ index, relevance_score }[]` and `total_tokens`. Same error mapping as `embeber` (401/402/403 → `PausaDeProveedor`).
- Price constant for `rerank-3` next to the embedding prices.

### `lib/buscador/buscar.ts` (dependencies injected)

1. Validate phrase (1 to 300 chars) and filters with zod (enums from the change 6 catalogues).
2. `pareceNombre` against Biblioteca authors.
3. Decide the mode: no key → `solo_palabras/sin_llave`; open Voyage pause → `solo_palabras/proveedor`; else reserve
   spend with `reservarGastoGeneral` (provider `voyage`, step `busqueda`, not signed, estimate US$ 0.0003). Limit
   reached → `solo_palabras/limite`.
4. Full mode: get the vector from `busqueda_terminos` (current model) or call `embeber` (`tipo: "query"`, current model)
   and cache it unless the phrase looks like a name.
5. Call `buscar_ideas`; in full mode rerank the 50 with `reordenar` on the claim texts. Reranker failure: keep RRF order,
   `con_reranker = false`, log the error.
6. Voyage failure in step 4: release the reservation, open the pause if it is a pause error (existing `abrirPausa`), and
   run again words-only with motivo `proveedor`.
7. Confirm the real cost (or release when nothing paid was called), write `busquedas` and `busqueda_resultados`. A log
   failure is logged and does not hide the results.
8. Return the 20 results with display data, the matching topics, the mode and the notices.

### Actions (`app/(app)/biblioteca/buscar/acciones.ts`)

- `buscarAccion(frase, filtros, verOcultas)` and `abrirResultadoAccion(busquedaId, afirmacionId)`, both behind
  `exigirConi`. POST only; nothing runs a paid search on a GET or a prefetch.

## Screen `/biblioteca/buscar`

- Tab «Buscar» next to Temas in `nav-de-biblioteca.tsx`. WAV gets 404.
- Before searching: field «¿Qué buscas?», placeholder «Escribe una idea, un nombre o una sigla», button «Buscar».
  «Prueba con:» and four examples that search on tap: «soledad en personas mayores», «por qué fracasa la adopción de IA
  en equipos», «OMS salud mental», «sentir que no merezco mi cargo».
- «Filtros» (folded): red, pilar, autor, tipo de idea, qué la respalda, público, dolor, emoción, gancho; «Ver ocultas»
  off by default.
- While searching: «Buscando en tu biblioteca…»; the button is disabled (no double submit).
- Results «Lo más cercano», at most 20. Each card: claim text, author («autor por confirmar» when it has none), topic
  («sin tema aún» when it has none), `InsigniasDeIdea` (with «Qué la respalda»), the via label, «Ver en el material».
  Opening a card logs `abierto` and goes to the claim page. Hidden claims carry «Oculta».
- «Temas: X, Y» above the results when topics match by name or alias, linking to each topic page.
- Empty: «No encontré nada suficientemente parecido. Prueba con otras palabras.»
- Errors: «No pude buscar. Inténtalo de nuevo en un rato.»
- Notices (above the results):
  - limit: «Llegaste al límite del mes: busco solo por palabras. Puedes subirlo en Presupuesto.» (link to Ajustes ›
    Presupuesto);
  - provider or no key: «Hoy busco solo por palabras: el buscador por significado no responde.»;
  - name: «Parece el nombre de una persona: busco igual, pero no guardo lo que escribiste.»
- The phrase lives in `?q=` (replace, not push, while typing; push on submit) so «Atrás» returns to the search. On load
  with `?q=` the client runs the action once.
- Desktop: from 1024 px, filters in a left column and results beside them; from 1280 px, results in two columns.
  Measured at 768, 1024 and 1280. Phone: one column, filters folded.
- All texts in Chilean Spanish, tú, no long dashes.

## Tests

- Unit: every function in `lib/dominio/buscador.ts`; `reordenar` with a mocked fetch; `buscar.ts` with injected deps
  for every mode (full, limit, pause, no key, embed failure, reranker failure, name, log failure).
- Integration (Supabase local, one file at a time): `buscar_ideas` finds «OMS» by word; accents do not matter; aliases
  match; each filter narrows; hidden only with `p_ver_ocultas`; claims of another model are ignored by the meaning
  channel; WAV gets `solo_coni`; RLS of the log tables; nightly deletion after 365 days.
- E2E: phone (`app`) and desktop (`escritorio`) with words-only search (no key in local/CI) and with a stubbed vector
  path if feasible; examples, filters, «Ver ocultas», empty state, back button restores the search.
- Manual in production after the deploy: «soledad en personas mayores» finds claims about «aislamiento en la tercera
  edad» (needs real vectors), and a full search shows its cost in Presupuesto.

## Rollout

`db push` (dry-run first) → merge → check the Vercel deploy of the merge sha → Trigger deploy with Federico's OK (nightly
deletion step) → manual search in production.

## Out of 1-A

«Conexiones nuevas» and the slider (1-B); collections and «Guardar en colección» (1-C); pilot ratings, versioned
parameters, golden searches (1c); history, term groups, suggestions (1b).
