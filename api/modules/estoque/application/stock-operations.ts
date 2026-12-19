import { DomainError } from "../../../core/domain/domain-error";
import type { StockRepository } from "./stock-repository";
import type { RecordStockMovementInput } from "./stock-contracts";
import type { StockProductRecord } from "../domain/operational-stock-product";
import type { InventoryOperations } from "./stock-contracts";

export class StockOperationsUseCases implements InventoryOperations {
  constructor(private readonly repository: StockRepository) {}

  async recordStockMovement(
    product: StockProductRecord,
    input: RecordStockMovementInput,
    municipalityId: string,
    actorId: string,
  ) {
    try {
      validateStockMovement(product, input);
    } catch (error) {
      if (error instanceof DomainError) return null;
      throw error;
    }
    return this.repository.recordMovement(
      municipalityId,
      actorId,
      product,
      input,
    );
  }

  async stockMovements(municipalityId: string) {
    return [...(await this.repository.listMovements(municipalityId))];
  }
}

function validateStockMovement(
  product: StockProductRecord,
  input: RecordStockMovementInput,
) {
  const kind = input.tipo;
  const quantity = input.quantidade;
  const balance = product.saldo;
  if (
    !product.id.trim() ||
    !product.municipalityId.trim() ||
    !product.nome.trim() ||
    !product.unidade.trim()
  )
    throw new DomainError(
      "Produto, prefeitura e unidade de estoque são obrigatórios.",
      "STOCK_PRODUCT_FIELDS_REQUIRED",
    );
  if (!Number.isFinite(balance) || balance < 0)
    throw new DomainError(
      "O saldo inicial não pode ser negativo.",
      "STOCK_BALANCE_INVALID",
    );
  if (!(kind === "ENTRADA" || kind === "SAIDA" || kind === "AJUSTE"))
    throw new DomainError(
      "O tipo de movimentação não é válido.",
      "STOCK_MOVEMENT_KIND_INVALID",
    );
  if (
    !Number.isFinite(quantity) ||
    (kind === "AJUSTE" ? quantity < 0 : quantity <= 0)
  )
    throw new DomainError(
      "A quantidade movimentada deve ser positiva.",
      "STOCK_QUANTITY_INVALID",
    );
  const next =
    kind === "ENTRADA"
      ? balance + quantity
      : kind === "SAIDA"
        ? balance - quantity
        : quantity;
  if (next < 0)
    throw new DomainError(
      "O estoque não pode ficar negativo.",
      "STOCK_INSUFFICIENT_BALANCE",
    );
}
