# 21a: combine topics on demand (Taller de combinaciones, part 1)

Change 21 (#32) of `docs/pedido-coni-2026-10-31/pedido-original.md` (requirements 1 to 4, lines ~9867-9877; schema
sketch ~9895-10505), card in `fichas.md`. Split approved by Federico on 2026-12-08:

- **21a (this spec): combine on demand.** Pick 2 or 3 topics, see what they share for free, pay for 4 to 6 options,
  react to each.
- 21b: learn from reactions and suggest pairs (after ~10 combinations), exploration and balance notice.
- 21c: retire the weekly engine's crossing selection («Proponer ahora» becomes «Ver sugerencias», silenceable weekly
  notice). Only after Coni has used 21a and 21b (fases.md:29).

## Goal

Coni chooses which topics to combine instead of waiting for the Sunday engine, sees for free what they have in
common, and gets distinct creative options she can save to her idea bank or discard with a reason.

Acceptance (her words): «elijo síndrome del impostor y TDAH en adultas, veo qué comparten y en qué red rinden, recibo 5
opciones con ángulos distintos, guardo 2 y descarto 1 con motivo».

Out of scope for 21a: learning, ordering and suggestions (21b); Sunday engine changes (21c); debate between topics
(change 2), territory/interest (3), reranker (4), recipe per network (16), repeated-idea filter and series (12),
performance (13), search (1) and brain (19) entry points. Each has an empty seam (null or empty list) where it plugs in
later; nothing in 21a pretends to compute them.

## 1. Flow and screens

Route: `app/(app)/biblioteca/taller/` (the Biblioteca is where topics live; 21c will open it from «Ver sugerencias»).

Entry points:
- **Temas list** (`/biblioteca/temas`): a «Combinar» mode lets her mark 2 or 3 topics and opens the Taller with them
  (`?temas=a,b[,c]`).
- **Idea card** in the bank: «Combinar con otro tema» opens the Taller with that idea's topics preselected and asks for
  one more.
- The Taller itself has a topic picker (search within her topics) to change the selection.

States of one combination:
1. **Elegir**: 2 topics required, a 3rd optional; same pillar allowed (the old «distinct pillars» rule does not apply
   here). Merged topics (`fusionado_en`) resolve to the surviving topic.
2. **Qué comparten** (free, computed in the database, shown as soon as 2 topics are picked):
   - pillars the combination touches and their strength per network (change 15, `tema_pilares`, excluding layers);
   - suggested network: where the topics are strongest together;
   - authors in common;
   - number of supporting claims and how many have strong evidence;
   - a weak-support notice when below the evidence floor the engine already uses;
   - debate: empty seam until change 2.
3. **Combinar · cerca de US$ X**: price from `costoDeAccion({ tipo: "combinar" })` (28c). At the month's hard limit the
   button is paused with the existing limit text (new work pauses; the cap itself only warns).
4. **Escribiendo opciones…**: the screen polls like the piece screens until the task finishes. On failure: the reason
   and «Intentar de nuevo» (which reuses the reservation key, so a retry never double-charges).
5. **Opciones**: 4 to 6 cards.

## 2. Options

Each option has:
- **enfoque** (creative approach): `contraste`, `mito_y_evidencia`, `escena`, `pregunta_espejo`, `caso`, `serie`,
  `otro`. Named «enfoque», not «ángulo», because `ideas.angulo_id` already means pillar angles (15d).
- red (`instagram` | `linkedin`) and formato (`reel` | `carrusel` | `texto`) suggested;
- gancho (the hook line) and a short development;
- respaldo: the claims Claude picked from the candidate claims of those topics (`motor_afirmaciones_de_tema` today;
  the reranker of change 4 replaces the candidate list later).

Rules, validated server-side before an option is stored as visible (same validator family as the engine's
`validarTeoria`): evidence floor, no patient data, figures only from verified claims, correct credit, nothing copied
literally from an author. An option that fails is stored as rejected with its reason (for 21b and debugging) and is
not shown. If fewer than 4 options survive, the combination still shows what survived, with a line saying how many
were dropped and why in plain words.

The prompt lives in `lib/proveedores/anthropic/taller.ts` (separate task, like the existing split per task), uses the
model of the teorías task (Opus), the identity per decision A8, and the editorial line (`contextoEditorial`). Prompt
caching on the system prompt.

Reactions (one tap each):
- **Guardar en el banco**: creates a `teorias` row (origen `taller`) and an `ideas` row (origen `taller`, fijada) linked
  to the combination and the option, with the option's claims as its support. The bank card and `respaldo_de_idea`
  accept origen `taller`.
- **Descartar** with reason: «muy obvia», «no es mi tono», «débil», «repetida», «otro». The reason lives on the option
  (`opciones_taller.motivo_descarte`), not on `ideas`.
- **Editar el gancho** before saving (inline, the 28d draft hook applies).
- **Pedir más opciones**: a new round in the same combination, its own price on the button and its own reservation.
- **Sumar un tercer tema** (only from a 2-topic combination): creates a new combination with 3 topics and goes back to
  «Qué comparten».
- «Volver serie» waits for change 12 (not shown).

A saved or discarded option can be undone within the existing 8 s «Deshacer» window; after that it stays.

## 3. Data

Migration (staging first, then production):

- `combinaciones`: id, temas uuid[] (2 or 3, no nulls, no repeats), entrada (`temas` | `idea`; `buscador`,
  `cerebro`, `sugerencia` reserved in the check for later), propuesta_por (`coni`; `sugerencia` reserved for 21b),
  idea_origen uuid null (when entered from an idea), estado (`pedida` | `generando` | `lista` | `fallida`),
  motivo_fallo, costo_usd, creada_en.
- `rondas_taller`: one row per paid round (first and each «pedir más»): combinacion_id, numero, estado, clave de gasto,
  costo_usd. Keeps «pedir más» separate in cost and retry.
- `opciones_taller`: id, ronda_id, enfoque, red, formato, gancho, desarrollo, visible boolean, motivo_rechazo (rule
  failure), reaccion (`guardada` | `descartada` | null), motivo_descarte (list above), idea_id (when saved),
  reaccionada_en; check: descartada iff motivo present.
- `opcion_afirmaciones`: opcion_id, afirmacion_id.
- `ideas.origen` and `teorias.origen` checks add `taller`; `respaldo_de_idea` accepts it.
- RPCs (security definer only where needed, all scoped to Coni by RLS):
  - `taller_comun(p_temas uuid[])`: the «qué comparten» payload.
  - `pedir_combinacion(p_temas, p_entrada, p_idea_origen)` → combination id; validates 2 or 3 live topics.
  - `pedir_mas_opciones(p_combinacion)` → new round.
  - `reaccionar_opcion(p_opcion, p_reaccion, p_motivo, p_gancho)`; saving creates teoría + idea atomically.
  - `deshacer_reaccion(p_opcion)` within the window.

Spend: new estimate `ESTIMADO_COMBINAR_USD` in `lib/dominio/estimados.ts`, reserved before calling Claude with paso
`taller` and the round's key, confirmed at the real cost. The budget panel gets its own line «Taller». The hard limit
pauses new rounds; the cap warns.

## 4. Trigger

Task `taller-combinar` (queue of its own, concurrency 1): loads the combination, candidate claims and editorial
context, reserves, calls Claude, validates, stores options, confirms the spend, marks the round `lista`. Claude paused
(provider-error pause from #96) → round `fallida` with the pause text, nothing reserved. Idempotent by round key.

## 5. What does not change

The Sunday engine, «Proponer ahora», `motor_pares`, `elegirCruces` and the bank's existing reactions stay as they are
until 21c.

## 6. Tests

- Unit: option validator (each rule), `taller_comun` presentation (strengths, suggested network, weak notice),
  enfoque/formato/red parsing, price action.
- Integration (`pnpm test:db`): RPCs and RLS (Coni only), save creates teoría + idea with origen taller and support,
  discard requires reason, undo window, «pedir más» creates a new round, third topic creates a new combination,
  merged topics resolve.
- Trigger task with Claude mocked: reserve → write → confirm; failure releases; pause path; retry does not
  double-charge.
- E2E phone and desktop with axe: from Temas pick impostor + TDAH, see «Qué comparten», combine (task mocked in e2e
  as the engine's e2e does), 5 options, save 2, discard 1 with reason, the 2 appear in the bank with origin taller.

## 7. Rollout

1. Migration: staging, then `supabase db push` to production (dry-run shows only this migration).
2. App merge.
3. Trigger deploy (needs Federico's OK).

## Risks

- Opus cost per round: estimate set from a staging run before production; shown on the button.
- Candidate claims without the reranker may be broad: the prompt asks Claude to pick by relevance and the validator
  checks the floor; change 4 improves it later.
- Two engines coexist until 21c: ideas from both land in the same bank, distinguished by origin.

## Amendments from the plan (approved by Federico 2026-12-08)

These override the sections above where they differ.

1. **Retry without double charge:** each attempt of a round reserves with a new key; the task checkpoints the options
   Claude wrote (`taller/<ronda>/opciones.json`) so a retry that finds a checkpoint stores it without calling Claude
   again. This replaces "reuses the reservation key" in §1.
2. **«Intentar de nuevo» thresholds:** `reintentar_ronda` acts only when the round is `fallida`, has been `pedida` for
   more than 2 minutes, or `generando` for more than 15 minutes.
3. **State per round:** the state (`pedida` | `generando` | `lista` | `fallida`) and failure reason live on
   `rondas_taller`, not on `combinaciones`. Each option also stores its `pilar_id`.
4. **Third topic:** «Sumar un tercer tema» creates nothing until she taps «Combinar».
5. **Undo:** the screen offers the usual 8 s «Deshacer»; the database accepts the undo for 20 s so a last-second tap is
   not lost to network latency.
6. **Estimate:** `ESTIMADO_COMBINAR_USD = 0.3` is provisional until the staging round calibrates it.
7. `combinaciones.entrada` also allows `taller` (combination started from the Taller's own picker).
8. **Pillar column:** `opciones_taller.pilar` stores the pillar slug with an FK to `categorias(slug)` (already unique,
   as `ideas_pilar_fkey` relies on), not a `pilar_id`, so an option and the idea it becomes name the pillar the same
   way. This overrides "`pilar_id`" in amendment 3.
