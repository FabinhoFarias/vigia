import type { StockDeductionPort } from "../../application/stock-deduction-port";

/** Instalação somente de campo: a aplicação é registrada sem alterar estoque. */
export class NoOpStockDeductionAdapter implements StockDeductionPort {
  async registrarDose(): Promise<void> {}
}
