import type { TransactionPort } from "../../../core/application/transaction-port";
import { DomainError } from "../../../core/domain/domain-error";
import { isIsoDate } from "../../../core/domain/iso-date";
import type { AceOperationsRepository } from "./ace-operations-repository";
import type { CreateVisitInput } from "./contracts";

export type AceOperations = AceOperationsRepository;

export class AceOperationUseCases implements AceOperations {
  constructor(
    private readonly repository: AceOperationsRepository,
    private readonly transaction: TransactionPort,
  ) {}
  async createVisit(
    payload: CreateVisitInput,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ) {
    const dataAtividade =
      typeof payload.dataAtividade === "string"
        ? payload.dataAtividade
        : new Intl.DateTimeFormat("sv-SE", {
            timeZone: "America/Recife",
          }).format(new Date());
    const outcome = String(payload.acesso ?? "REALIZADO");
    if (
      !municipalityId.trim() ||
      !String(payload.imovelId ?? "").trim() ||
      !String(payload.cicloId ?? "").trim() ||
      !userId.trim()
    )
      throw new DomainError(
        "A visita precisa identificar prefeitura, imóvel e ciclo.",
        "VISIT_CONTEXT_REQUIRED",
      );
    if (
      !(
        outcome === "REALIZADO" ||
        outcome === "RECUSA" ||
        outcome === "FECHADO"
      )
    )
      throw new DomainError(
        "O resultado da visita não é reconhecido.",
        "VISIT_OUTCOME_INVALID",
      );
    if (!isIsoDate(dataAtividade))
      throw new DomainError(
        "A data da tentativa deve usar AAAA-MM-DD.",
        "VISIT_ATTEMPT_DATE_INVALID",
      );
    return this.transaction.executeForTenant(municipalityId, () =>
      this.repository.createVisit(
        {
          ...payload,
          acesso: outcome,
          dataAtividade,
          datasTentativas: [dataAtividade],
        },
        userId,
        municipalityId,
        operationUuid,
      ),
    );
  }
  visit(...args: Parameters<AceOperationsRepository["visit"]>) {
    return this.repository.visit(...args);
  }
  visits(...args: Parameters<AceOperationsRepository["visits"]>) {
    return this.repository.visits(...args);
  }
  latestVisit(...args: Parameters<AceOperationsRepository["latestVisit"]>) {
    return this.repository.latestVisit(...args);
  }
  createOccurrence(
    ...args: Parameters<AceOperationsRepository["createOccurrence"]>
  ) {
    return this.repository.createOccurrence(...args);
  }
  occurrences(...args: Parameters<AceOperationsRepository["occurrences"]>) {
    return this.repository.occurrences(...args);
  }
  createAttachment(
    ...args: Parameters<AceOperationsRepository["createAttachment"]>
  ) {
    return this.repository.createAttachment(...args);
  }
  attachments(...args: Parameters<AceOperationsRepository["attachments"]>) {
    return this.repository.attachments(...args);
  }
  createReturn(...args: Parameters<AceOperationsRepository["createReturn"]>) {
    return this.repository.createReturn(...args);
  }
  returns(...args: Parameters<AceOperationsRepository["returns"]>) {
    return this.repository.returns(...args);
  }
  upsertAssignment(
    ...args: Parameters<AceOperationsRepository["upsertAssignment"]>
  ) {
    return this.repository.upsertAssignment(...args);
  }
  assignments(...args: Parameters<AceOperationsRepository["assignments"]>) {
    return this.repository.assignments(...args);
  }
}
