export type SampleState = "COLETADA" | "RECEBIDA" | "EM_ANALISE" | "RESULTADO";

/** Amostra avulsa é válida: visitaId só existe quando a coleta veio do VIGIA. */
export interface LaboratorySample {
  id: string;
  municipalityId: string;
  platformId: string;
  visitId?: string;
  externalSource?: string;
  collectedAt: string;
  state: SampleState;
}
