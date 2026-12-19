import { AggregateRoot } from "../../../core/domain/entity";
import { DomainError } from "../../../core/domain/domain-error";
import { isIsoDate } from "../../../core/domain/iso-date";

export type CycleStatus = "PLANEJADO" | "ATIVO" | "ENCERRADO";

export interface CycleRecord {
  id: string;
  municipalityId: string;
  nome: string;
  inicio: string;
  fim: string;
  status: string;
  atividades: string[];
  modalidades?: string[];
  observacao?: string;
}

/** Converte a chave pública bimestral para a forma canônica sem alterar IDs opacos. */
export function normalizeCycleId(
  rawCycleId?: string | null,
): string | undefined {
  const value = rawCycleId?.trim();
  if (!value) return undefined;
  const match = value.match(/^(?:ciclo-)?(\d{4})-([1-6])$/);
  return match ? `ciclo-${match[1]}-${match[2]}` : value;
}

/** Resolve chaves públicas para o ID efetivamente persistido dentro do tenant. */
export function resolveCycleId(
  rawCycleId: string | null | undefined,
  cycles: readonly Pick<CycleRecord, "id" | "municipalityId" | "inicio">[],
  municipalityId: string,
): string | undefined {
  const normalized = normalizeCycleId(rawCycleId);
  if (!normalized) return undefined;
  const requestedKey = normalized.match(/^ciclo-(\d{4}-[1-6])$/)?.[1];
  return cycles.find((cycle) => {
    if (cycle.municipalityId !== municipalityId) return false;
    if (cycle.id === normalized || cycle.id === rawCycleId?.trim()) return true;
    const storedKey = cycle.id.match(/(?:^|-)ciclo-(\d{4}-[1-6])$/)?.[1];
    return Boolean(requestedKey && storedKey === requestedKey);
  })?.id;
}

/** Ciclo municipal e regras de validade do período e das transições. */
export class Cycle extends AggregateRoot<string> {
  readonly municipalityId: string;
  nome: string;
  inicio: string;
  fim: string;
  status: CycleStatus;
  atividades: string[];

  private constructor(record: CycleRecord) {
    super(record.id);
    if (!record.municipalityId.trim())
      throw new DomainError(
        "O ciclo precisa pertencer a uma prefeitura.",
        "CYCLE_MUNICIPALITY_REQUIRED",
      );
    if (!record.nome.trim())
      throw new DomainError(
        "O ciclo precisa ter um nome.",
        "CYCLE_NAME_REQUIRED",
      );
    Cycle.ensureValidPeriod(record.inicio, record.fim);
    if (!Cycle.isStatus(record.status))
      throw new DomainError(
        "O status do ciclo não é reconhecido.",
        "CYCLE_STATUS_INVALID",
      );
    this.municipalityId = record.municipalityId;
    this.nome = record.nome;
    this.inicio = record.inicio;
    this.fim = record.fim;
    this.status = record.status;
    this.atividades = [...record.atividades];
  }

  static rehydrate(record: CycleRecord): Cycle {
    return new Cycle(record);
  }

  static ensureValidPeriod(start: string, end: string): void {
    if (!Cycle.isDate(start) || !Cycle.isDate(end) || start > end)
      throw new DomainError(
        "O período do ciclo deve conter datas válidas em ordem crescente.",
        "CYCLE_PERIOD_INVALID",
      );
  }

  static isDate(value: string): boolean {
    return isIsoDate(value);
  }

  static isStatus(value: string): value is CycleStatus {
    return value === "PLANEJADO" || value === "ATIVO" || value === "ENCERRADO";
  }

  assertCanEdit(): void {
    if (this.status === "ENCERRADO")
      throw new DomainError(
        "Ciclos encerrados são somente para leitura.",
        "CYCLE_CLOSED",
      );
  }

  publish(): void {
    this.assertCanEdit();
    this.status = "ATIVO";
  }

  update(
    values: Partial<
      Pick<CycleRecord, "nome" | "inicio" | "fim" | "atividades">
    >,
  ): void {
    this.assertCanEdit();
    const name = values.nome ?? this.nome;
    const start = values.inicio ?? this.inicio;
    const end = values.fim ?? this.fim;
    if (!name.trim())
      throw new DomainError(
        "O ciclo precisa ter um nome.",
        "CYCLE_NAME_REQUIRED",
      );
    Cycle.ensureValidPeriod(start, end);
    this.nome = name;
    this.inicio = start;
    this.fim = end;
    if (values.atividades) this.atividades = [...values.atividades];
  }

  toRecord(): CycleRecord {
    return {
      id: this.id,
      municipalityId: this.municipalityId,
      nome: this.nome,
      inicio: this.inicio,
      fim: this.fim,
      status: this.status,
      atividades: [...this.atividades],
    };
  }
}
