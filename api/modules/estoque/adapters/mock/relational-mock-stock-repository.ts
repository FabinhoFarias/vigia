import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { StockProductRecord } from "../../domain/operational-stock-product";
import type { StockRepository } from "../../application/stock-repository";
import type {
  RecordStockMovementInput,
  StockMovementRecord,
} from "../../application/stock-contracts";
import { RelationalOperationalWorkflowStore } from "../../../../database/mock/relational-operational-workflow-store";
import { PersistenceConstraintError } from "../../../../database/mock/relational-memory-database";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };

export class RelationalMockStockRepository implements StockRepository {
  private readonly workflow: RelationalOperationalWorkflowStore;

  constructor(private readonly database: InMemoryMockDatabase) {
    this.workflow = new RelationalOperationalWorkflowStore(database);
  }

  async listProducts(municipalityId: string): Promise<StockProductRecord[]> {
    return this.database.relational
      .findMany<Row>("produto_insumo", municipalityId)
      .map((row) => this.toRecord(row));
  }

  async getProduct(municipalityId: string, productId: string) {
    const row = this.database.relational.findById<Row>(
      "produto_insumo",
      productId,
      municipalityId,
    );
    return row ? this.toRecord(row) : null;
  }

  async recordMovement(
    municipalityId: string,
    actorId: string,
    product: StockProductRecord,
    input: RecordStockMovementInput,
  ): Promise<StockMovementRecord | null> {
    const result = this.workflow.recordStockMovement(
      product as unknown as Record<string, unknown>,
      input as unknown as Record<string, unknown>,
      municipalityId,
      actorId,
    );
    return result as unknown as StockMovementRecord | null;
  }

  async listMovements(
    municipalityId: string,
  ): Promise<readonly StockMovementRecord[]> {
    return this.workflow.stockMovements(
      municipalityId,
    ) as unknown as StockMovementRecord[];
  }

  private toRecord(row: Row): StockProductRecord {
    const balance = row.saldo;
    if (
      typeof row.nome !== "string" ||
      !row.nome.trim() ||
      typeof row.unidade !== "string" ||
      !row.unidade.trim() ||
      typeof balance !== "number" ||
      !Number.isFinite(balance) ||
      balance < 0
    )
      throw new PersistenceConstraintError(
        "O produto de estoque contém campos obrigatórios inválidos.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    return {
      id: row.id,
      municipalityId: row.prefeitura_id,
      secretariaId: (row.secretariaId ?? row.secretaria_id) as
        | string
        | undefined,
      unidadeId: (row.unidadeId ?? row.unidade_responsavel_id) as
        | string
        | undefined,
      nome: row.nome,
      saldo: balance,
      unidade: row.unidade,
    };
  }
}
