import type { DomainEventBus } from "../../../../core/application/domain-event-bus";
import type {
  StockDeductionPort,
  DoseMinistrada,
} from "../../application/stock-deduction-port";

/** Encaminha abatimento ao Estoque e publica evento sem acoplar seus adapters. */
export class EventPublishingStockDeductionAdapter
  implements StockDeductionPort
{
  constructor(
    private readonly estoque: StockDeductionPort,
    private readonly eventos: DomainEventBus,
  ) {}

  registrarDose(dose: DoseMinistrada): void {
    this.estoque.registrarDose(dose);
    void this.eventos
      .publish({
        eventId: dose.operationUuid,
        eventName: "Campo.DoseMinistrada",
        occurredAt: dose.ocorridoEm,
        plataformaId: dose.plataformaId,
        prefeituraId: dose.prefeituraId,
        payload: { ...dose },
      })
      .catch(() => {
        // A publicação é assíncrona; falhas do barramento não podem criar
        // rejeições sem tratamento no fluxo síncrono de gravação da visita.
      });
  }
}
