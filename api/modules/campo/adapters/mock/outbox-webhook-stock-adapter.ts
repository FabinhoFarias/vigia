import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type {
  DoseMinistrada,
  StockDeductionPort,
} from "../../application/stock-deduction-port";
import { PersistenceConstraintError } from "../../../../database/mock/relational-memory-database";

/** Guarda uma mensagem idempotente para entrega assíncrona ao ERP parceiro. */
export class OutboxWebhookStockAdapter implements StockDeductionPort {
  constructor(private readonly database: InMemoryMockDatabase) {}

  async registrarDose(dose: DoseMinistrada): Promise<void> {
    const operationUuid = dose.operationUuid;
    const existing = this.database.relational.findMany(
      "outbox_integracao",
      dose.prefeituraId,
      { operation_uuid: operationUuid },
    );
    if (existing.length > 1)
      throw new PersistenceConstraintError(
        "A chave de idempotência da integração está duplicada.",
        "PERSISTENCE_UNIQUE_CONFLICT",
        409,
      );
    if (existing.length === 1) return;
    this.database.relational.insert("outbox_integracao", dose.prefeituraId, {
      id: `outbox:${dose.prefeituraId}:${operationUuid}`,
      prefeitura_id: dose.prefeituraId,
      plataforma_id: dose.plataformaId,
      operation_uuid: operationUuid,
      tipo_evento: "DoseMinistradaEvent",
      estado: "PENDENTE",
      ocorrido_em: dose.ocorridoEm,
      payload: {
        operation_uuid: operationUuid,
        prefeitura_id: dose.prefeituraId,
        insumo_codigo: dose.insumoCodigo,
        quantidade_doses: dose.quantidadeDoses,
        visita_id: dose.visitaId,
      },
    });
  }

  /** Marca como entregue após confirmação do consumidor externo; repetível. */
  markDelivered(
    prefeituraId: string,
    operationUuid: string,
    deliveredAt: string,
  ) {
    const event = this.database.relational.findMany(
      "outbox_integracao",
      prefeituraId,
      {
        operation_uuid: operationUuid,
      },
    )[0];
    if (!event) return null;
    if (event.estado === "ENTREGUE") return event;
    return this.database.relational.update(
      "outbox_integracao",
      event.id,
      prefeituraId,
      {
        estado: "ENTREGUE",
        entregue_em: deliveredAt,
      },
    );
  }
}
