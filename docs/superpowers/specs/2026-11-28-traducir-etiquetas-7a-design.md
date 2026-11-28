# Change 7a · Translate the old tags into marks and hooks

Part of change 7 (#24) of Coni's request of 2026-10-31 (`docs/pedido-coni-2026-10-31/pedido-original.md`, change 7).
Change 7 is split:

- **7a (this spec):** give the claims extracted before 6a their marks and hooks, from the free text they already carry.
  Keeps claim ids. No re-extraction.
- 7b (later, after changes 5 and 18): versioned extraction instructions, test bench and the single re-extraction with
  inheritance. Its inheritance must also carry favorites, corrections and marks with `origen = 'coni'`.

Decisions taken with Federico on 2026-11-28:

- **Split change 7** and do 7a now: it unblocks 6c (old claims cannot get marks corrected or enter weekly batches) and
  costs cents. Coni's «single reprocess» becomes two passes; this one is cheap.
- **Federico approves the sample**, not Coni. Coni sees the applied result and corrects it with 6c-1 and 6c-2.
- **Manual Trigger tasks** (same pattern as `probar/aplicar/revertir-modelo-de-huellas`), not a local script.

Production on 2026-11-28 (read only): 189 claims, all `etiquetas_antiguas = true`, none excluded. Free text: publico 188,
dolor 164, emocion 160, gancho 92. Zero rows in `afirmacion_marcas`, `ganchos`, `correcciones_de_etiqueta` and
`ganchos_favoritos`. `tipo` and `evidencia` already hold values of the vigente lists.

## What it does

- Works only on claims with `etiquetas_antiguas = true`, grouped by material, at most 20 claims per paid request.
- Claude (`MODELO_POR_TAREA.extraerAfirmaciones`, today `claude-sonnet-5-5`) gets, per claim: id, `texto`, `cita`, and the
  old free text (`publico`, `dolor`, `emocion`, `gancho`); plus the vigente lists, built with the same `guiaDeAfirmaciones`
  wording for marks and hooks. The system part (lists and rules) is sent with prompt caching.
- Output per claim: `marcas` and `gancho_detalle` in the same shape as the 6a extraction, normalized with the same code
  (`marcasNormalizadas`, `normalizarGancho`): a value outside the list becomes `otro` / `otra` with its reason, unknown
  certainty becomes `baja`. Problema, solución, dato and caso have no old free text: Claude reads them from `texto` and
  `cita`, and marks doubtful ones `baja` (they reach Coni through the 6c-2 weekly batch, motive `certeza_baja`).
- **Hooks:**
  - Claim with an old `gancho`: `frase_exacta` = that old line, unchanged (it is what Coni already sees in the hooks
    library). Claude gives only `tipo` (a list value or `ninguno`), `frase_sin_gancho` and `certeza`.
  - Claim without an old `gancho`: Claude may propose one only if it is in `cita`; `frase_exacta` must pass
    `fragmentoTalCual` against `cita`, else no hook row.
- A claim id Claude does not return, or returns twice, is left old (logged) and counted in the report.
- **Untouched:** `tipo`, `evidencia`, the free text columns (`publico`, `dolor`, `emocion`, `gancho`, kept as reference),
  claim ids, `ganchos_favoritos`, topics, vectors.

## Data (one migration)

`aplicar_traduccion(p_afirmacion uuid, p_marcas jsonb, p_gancho jsonb)`: security definer, `search_path = ''`, execute
granted only to `service_role`. In one transaction:

1. Locks the claim (`for update`). If it does not exist or `etiquetas_antiguas = false`, returns `false` and writes
   nothing (so a second run never duplicates).
2. Inserts each mark into `afirmacion_marcas` with `origen = 'traduccion'` and the `version_id` of the vigente list of
   that mark and network (`dato` and `caso`: null). Values are checked against that list, like `corregir_etiqueta`;
   an unknown value raises `22023 valor_fuera_de_lista` and rolls back the claim.
3. Inserts the hook (if `p_gancho` is not null) into `ganchos` with `origen = 'traduccion'` and the vigente `gancho`
   list version.
4. Sets `etiquetas_antiguas = false`. Returns `true`.

`revertir_traduccion(p_desde timestamptz)`: security definer, `service_role` only. For each claim that has rows with
`origen = 'traduccion'` created at or after `p_desde`, and **no** sign of Coni since then (no row in
`correcciones_de_etiqueta` for that claim created at or after `p_desde`, no mark or hook with `origen = 'coni'`): deletes
its `traduccion` marks and hook and sets `etiquetas_antiguas = true`. Returns how many claims it reverted and how many it
skipped. Weekly batch items pointing to a deleted mark get a null `marca_id` and count as done (6c-2 rule).

## Tasks (`trigger/traducir-etiquetas.ts`, manual only, maintenance queue, `maxAttempts: 1`)

- `probar-traduccion` (no input):
  - Picks a sample of 10 old claims: spread over materials, at least 4 with an old `gancho` and 4 without.
  - Pays the requests needed for those claims (whole requests of up to 20, so the sample is taken from the first request of each material and more than 10 claims get paid; aplicar reuses them all) and writes nothing to marks or hooks.
  - Returns a report: per claim, the old free text next to the new marks and hook; totals (marks per kind, `baja`,
    `otro`/`otra`, hooks per type, claims left old); real cost; and the estimate for the rest.
- `aplicar-traduccion` (no input): translates every old claim and calls `aplicar_traduccion` per claim. Requests already
  paid by the test are reused. Returns applied, skipped (no longer old), left old (missing in the answer) and real cost.
- `revertir-traduccion` (`{ desde: timestamptz }`): calls `revertir_traduccion`.

**Paid requests** go through the existing `pagar` / `pagadoAntes` store, one file per request:
`materiales/<material_id>/traduccion/<n>.json`, with a fingerprint of the claim ids and texts, the model and the
extraction version (`versionDeExtraccion`). A rerun pays only what is missing. Spend is recorded with
`paso = 'traduccion'`, provider `anthropic`. Estimate: about US$ 0.70 to 0.90 for the 189 claims (Sonnet output tokens dominate); the test reports the real figure before applying; the hard spending limit
applies as everywhere.

## Out of 7a

Versioned instructions, test bench for Coni, overlapping chunks, number field, author per voice, re-extraction with
inheritance (7b, with changes 5 and 18). Re-checking `tipo` and `evidencia` (they already hold list values).

## Testing

- **Integration (local Supabase):** `aplicar_traduccion` writes only on an old claim, sets the flag false, is a no-op on a
  second call, rolls back the whole claim on a value outside the list, uses the vigente version; only `service_role`
  can execute both functions; `revertir_traduccion` deletes `traduccion` rows and restores the flag, but skips a claim
  with a correction, a confirmation or a removed mark after `desde`; the hooks library shows a translated hook as
  classified, with its favorite intact.
- **Unit:** request building (claims grouped per material, at most 20, old free text included); old `gancho` kept as
  `frase_exacta`; proposed hook without old `gancho` dropped when it is not in `cita`; missing or duplicated claim ids;
  sample selection (spread, with and without hook); report totals.
- **Staging run:** migration by MCP, Trigger staging deploy, `probar-traduccion` then `aplicar-traduccion` on the staging
  copy; the claim page (6c-1) shows marks per network and the 6c-2 batch picks `baja` marks; `revertir-traduccion`
  undoes it.

## Rollout

1. Staging: migration via MCP, Trigger staging deploy (no OK needed), test, apply and revert there.
2. Production, with Federico's OK: `db push` and Trigger production deploy.
3. Run `probar-traduccion`; Federico reads the report.
4. With Federico's OK, run `aplicar-traduccion`. Update `docs/TRASPASO.md` (old claims translated, change 7 split, the 7b
   inheritance note).
