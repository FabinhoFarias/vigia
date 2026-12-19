import type { OperationalRecord } from "../../../core/domain/operational-record";
import { DomainError } from "../../../core/domain/domain-error";
import type { StockRepository } from "./stock-repository";

export class StockOperationsUseCases {
  constructor(private readonly repository: StockRepository) {}

  async recordStockMovement(
    product: Record<string, unknown>,
    input: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ): Promise<OperationalRecord | null> {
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

  async stockMovements(municipalityId: string): Promise<OperationalRecord[]> {
    return [...(await this.repository.listMovements(municipalityId))];
  }
}

function validateStockMovement(
  product: Record<string, unknown>,
  input: Record<string, unknown>,
) {
  const kind = String(input.tipo ?? "");
  const quantity = Number(input.quantidade);
  const balance = Number(product.saldo ?? 0);
  if (
    !String(product.id ?? "").trim() ||
    !String(product.nome ?? "").trim() ||
    !String(product.unidade ?? "").trim()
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
