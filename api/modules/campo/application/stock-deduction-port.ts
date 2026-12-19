/** Contrato de integração de doses ministradas com a frente de estoque. */
export interface DoseMinistrada {
  prefeituraId: string;
  plataformaId: string;
  operationUuid: string;
  visitaId: string;
  imovelId: string;
  responsavelId: string;
  insumoCodigo: string;
  produtoId?: string;
  cargaId?: string;
  unidadeMedida: string;
  quantidadeDoses: number;
  ocorridoEm: string;
}

export interface StockDeductionPort {
  registrarDose(dose: DoseMinistrada): Promise<void>;
}
