import { AggregateRoot } from "../../../core/domain/entity";
import { DomainError } from "../../../core/domain/domain-error";

export type StockMovementKind = "ENTRADA" | "SAIDA" | "AJUSTE";

export interface StockProductRecord {
  id: string;
  municipalityId: string;
  secretariaId?: string;
  unidadeId?: string;
  nome: string;
  saldo: number;
  unidade: string;
}

export interface StockMovementResult {
  kind: StockMovementKind;
  quantity: number;
  previousBalance: number;
  nextBalance: number;
  unit: string;
}

/** Produto de estoque com saldo não negativo e operações explícitas. */
export class StockProduct extends AggregateRoot<string> {
  readonly municipalityId: string;
  readonly secretariaId?: string;
  readonly unidadeId?: string;
  readonly nome: string;
  readonly unidade: string;
  private currentBalance: number;

  private constructor(record: StockProductRecord) {
    super(record.id);
    if (
      !record.municipalityId.trim() ||
      !record.nome.trim() ||
      !record.unidade.trim()
    )
      throw new DomainError(
        "Produto, prefeitura e unidade de estoque são obrigatórios.",
        "STOCK_PRODUCT_FIELDS_REQUIRED",
      );
    if (!Number.isFinite(record.saldo) || record.saldo < 0)
      throw new DomainError(
        "O saldo inicial não pode ser negativo.",
        "STOCK_BALANCE_INVALID",
      );
    this.municipalityId = record.municipalityId;
    this.secretariaId = record.secretariaId;
    this.unidadeId = record.unidadeId;
    this.nome = record.nome;
    this.unidade = record.unidade;
    this.currentBalance = record.saldo;
  }

  static rehydrate(record: StockProductRecord): StockProduct {
    return new StockProduct(record);
  }

  get saldo(): number {
    return this.currentBalance;
  }

  move(kind: StockMovementKind, quantity: number): StockMovementResult {
    if (!(["ENTRADA", "SAIDA", "AJUSTE"] as string[]).includes(kind))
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
    const nextBalance =
      kind === "ENTRADA"
        ? this.currentBalance + quantity
        : kind === "SAIDA"
          ? this.currentBalance - quantity
          : quantity;
    if (nextBalance < 0)
      throw new DomainError(
        "O estoque não pode ficar negativo.",
        "STOCK_INSUFFICIENT_BALANCE",
      );
    const result = {
      kind,
      quantity:
        kind === "AJUSTE" ? nextBalance - this.currentBalance : quantity,
      previousBalance: this.currentBalance,
      nextBalance,
      unit: this.unidade,
    };
    this.currentBalance = nextBalance;
    return result;
  }

  toRecord(): StockProductRecord {
    return {
      id: this.id,
      municipalityId: this.municipalityId,
      secretariaId: this.secretariaId,
      unidadeId: this.unidadeId,
      nome: this.nome,
      saldo: this.currentBalance,
      unidade: this.unidade,
    };
  }
}
