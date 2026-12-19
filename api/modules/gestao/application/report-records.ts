export type ReportNumericValue = number | string;
export type ReportDepositKind = "A1" | "A2" | "B" | "C" | "D1" | "D2" | "E";

export interface ReportVisitForm extends Record<string, unknown> {
  depositos?: Partial<Record<ReportDepositKind, ReportNumericValue>>;
  depositosPositivos?: Partial<Record<ReportDepositKind, ReportNumericValue>>;
  deposito_A1?: ReportNumericValue;
  deposito_A2?: ReportNumericValue;
  deposito_B?: ReportNumericValue;
  deposito_C?: ReportNumericValue;
  deposito_D1?: ReportNumericValue;
  deposito_D2?: ReportNumericValue;
  deposito_E?: ReportNumericValue;
  horaEntrada?: string;
  imovelInspecionado?: boolean | "S" | "N";
  imovelDesocupado?: boolean | "S" | "N";
  imovelTratado?: boolean | "S" | "N";
  amostraInicial?: ReportNumericValue;
  amostraFinal?: ReportNumericValue;
  quantidadeTubitos?: ReportNumericValue;
  depositosEliminados?: ReportNumericValue;
  larvicida1Tipo?: string;
  larvicida1Quantidade?: ReportNumericValue;
  larvicida1Depositos?: ReportNumericValue;
  larvicida2Tipo?: string;
  larvicida2Quantidade?: ReportNumericValue;
  larvicida2Depositos?: ReportNumericValue;
  perifocalTipo?: string;
  perifocalCargas?: ReportNumericValue;
}

export interface ReportVisitRecord {
  id?: string;
  municipalityId?: string;
  imovelId?: string;
  aceId?: string;
  cicloId?: string;
  acesso?: string;
  dataAtividade?: string;
  createdAt?: string;
  visitadoEm?: string;
  situacao?: string;
  formulario?: ReportVisitForm;
}

export interface ReportReturnRecord {
  id: string;
  municipalityId?: string;
  imovelId?: string;
  aceId?: string;
  cicloId?: string;
  createdAt?: string;
  dataPrevista?: string;
  motivo?: string;
  observacao?: string;
}
