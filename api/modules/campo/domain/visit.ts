import { AggregateRoot } from "../../../core/domain/entity";
import { DomainError } from "../../../core/domain/domain-error";
import { isIsoDate } from "../../../core/domain/iso-date";

export type VisitOutcome = "REALIZADO" | "RECUSA" | "FECHADO";

export interface VisitRecord {
  id: string;
  municipalityId: string;
  propertyId: string;
  cycleId: string;
  aceId: string;
  outcome: VisitOutcome;
  attemptDates: string[];
}

/** Visita como agregado: cada tentativa é uma data vinculada ao mesmo imóvel/ciclo. */
export class Visit extends AggregateRoot<string> {
  readonly municipalityId: string;
  readonly propertyId: string;
  readonly cycleId: string;
  readonly aceId: string;
  outcome: VisitOutcome;
  private dates: string[];

  private constructor(record: VisitRecord) {
    super(record.id);
    for (const [field, value] of Object.entries({
      municipalityId: record.municipalityId,
      propertyId: record.propertyId,
      cycleId: record.cycleId,
      aceId: record.aceId,
    })) {
      if (!value.trim())
        throw new DomainError(
          `O campo ${field} é obrigatório para registrar uma visita.`,
          "VISIT_FIELD_REQUIRED",
        );
    }
    if (!Visit.isOutcome(record.outcome))
      throw new DomainError(
        "O resultado da visita não é válido.",
        "VISIT_OUTCOME_INVALID",
      );
    this.dates = [];
    this.municipalityId = record.municipalityId;
    this.propertyId = record.propertyId;
    this.cycleId = record.cycleId;
    this.aceId = record.aceId;
    this.outcome = record.outcome;
    for (const date of record.attemptDates) this.addAttemptDate(date);
  }

  static rehydrate(record: VisitRecord): Visit {
    return new Visit(record);
  }

  static isOutcome(value: string): value is VisitOutcome {
    return value === "REALIZADO" || value === "RECUSA" || value === "FECHADO";
  }

  addAttemptDate(date: string): void {
    if (!isIsoDate(date)) {
      throw new DomainError(
        "A data da tentativa deve usar AAAA-MM-DD.",
        "VISIT_ATTEMPT_DATE_INVALID",
      );
    }
    if (!this.dates.includes(date)) this.dates.push(date);
    this.dates.sort();
  }

  get attemptDates(): readonly string[] {
    return [...this.dates];
  }

  toRecord(): VisitRecord {
    return {
      id: this.id,
      municipalityId: this.municipalityId,
      propertyId: this.propertyId,
      cycleId: this.cycleId,
      aceId: this.aceId,
      outcome: this.outcome,
      attemptDates: [...this.dates],
    };
  }
}
