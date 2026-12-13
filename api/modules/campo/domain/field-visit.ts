export type FieldVisitOutcome = "REALIZADO" | "RECUSA" | "FECHADO";

/** Registro de atendimento de campo. Aplicações de produto são fatos separados. */
export interface FieldVisit {
  id: string;
  municipalityId: string;
  operationUuid: string;
  propertyId: string;
  cycleId: string;
  agentId: string;
  activityDate: string;
  outcome: FieldVisitOutcome;
}
