import type { Tarifas } from "@/lib/dominio/material-de-lote/estimar"

export const TARIFAS: Tarifas = {
  transcripcionPorHora: 0.22,
  porGrupoDeImagenes: 0.13,
  porTramo: { min: 0.01, max: 0.07 },
  ficha: { min: 0.02, max: 0.27 },
  vocesMaximo: 0.05,
}
