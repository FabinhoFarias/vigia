export type TerritoryKind = "BAIRRO" | "SETOR" | "QUARTEIRAO";

/** Entidade municipal sem dependência de persistência ou transporte HTTP. */
export interface Territory {
  id: string;
  municipalityId: string;
  kind: TerritoryKind;
  code: string;
  name: string;
  active: boolean;
}
