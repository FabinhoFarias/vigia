import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { StockDeductionPort } from "../../application/stock-deduction-port";
import { InternalStockDeductionAdapter } from "./internal-stock-deduction-adapter";
import { NoOpStockDeductionAdapter } from "./noop-stock-deduction-adapter";
import { OutboxWebhookStockAdapter } from "./outbox-webhook-stock-adapter";

/** Seleciona estratégia por prefeitura sem acoplar o módulo Campo ao Estoque. */
export class ConfiguredStockDeductionAdapter implements StockDeductionPort {
  private readonly interno: StockDeductionPort;
  private readonly webhook: StockDeductionPort;
  private readonly semEstoque: StockDeductionPort;

  constructor(private readonly database: InMemoryMockDatabase) {
    this.interno = new InternalStockDeductionAdapter(database);
    this.webhook = new OutboxWebhookStockAdapter(database);
    this.semEstoque = new NoOpStockDeductionAdapter();
  }

  async registrarDose(
    dose: Parameters<StockDeductionPort["registrarDose"]>[0],
  ): Promise<void> {
    const configuracao = this.database.relational.findMany(
      "prefeitura_modulo",
      dose.prefeituraId,
      { modulo_codigo: "ESTOQUE" },
    )[0];
    if (configuracao?.modo_integracao === "EXTERNO_WEBHOOK") {
      await this.webhook.registrarDose(dose);
      return;
    }
    if (configuracao?.ativo === true) {
      await this.interno.registrarDose(dose);
      return;
    }
    await this.semEstoque.registrarDose(dose);
  }
}
