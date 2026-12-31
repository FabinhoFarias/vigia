import { randomUUID } from "node:crypto";
import type { StockRepository } from "../../modules/estoque/application/stock-repository";
import type { StockMovementRecord } from "../../modules/estoque/application/stock-contracts";
import {
  StockProduct,
  type StockProductRecord,
} from "../../modules/estoque/domain/operational-stock-product";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";
import { PrismaPersistenceError } from "../prisma/prisma-errors";

type Row = Record<string, unknown>;

function text(row: Row, field: string): string {
  const value = row[field];
  if (typeof value !== "string" || !value.trim()) {
    throw new PrismaPersistenceError(
      "O registro de estoque contém campo obrigatório inválido.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  }
  return value;
}

function decimal(value: unknown, label: string): number {
  const parsed = typeof value === "number" ? value : Number(String(value));
  if (!Number.isFinite(parsed)) {
    throw new PrismaPersistenceError(
      `O valor persistido de ${label} é inválido.`,
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  }
  return parsed;
}

function productRecord(row: Row, municipalityId: string): StockProductRecord {
  const balance = decimal(row.quantidade_estoque, "estoque do produto");
  if (balance < 0) {
    throw new PrismaPersistenceError(
      "O saldo persistido do produto é negativo.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  }
  return {
    id: text(row, "id"),
    municipalityId,
    nome: text(row, "nome"),
    unidade: text(row, "unidade_medida"),
    saldo: balance,
  };
}

async function decimalInput(value: number): Promise<unknown> {
  const runtime = await import("@prisma/orm-postgres/runtime");
  const BigNumber = (
    runtime as unknown as { BigNumber?: new (value: string) => unknown }
  ).BigNumber;
  if (!BigNumber) {
    throw new PrismaPersistenceError(
      "O codec decimal do Prisma não está disponível.",
      "PERSISTENCE_UNAVAILABLE",
      503,
    );
  }
  return new BigNumber(value.toString());
}

function movementRecord(row: Row, municipalityId: string): StockMovementRecord {
  const kind = text(row, "tipo");
  if (kind !== "ENTRADA" && kind !== "SAIDA" && kind !== "AJUSTE") {
    throw new PrismaPersistenceError(
      "O tipo de movimentação persistido é inválido.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  }
  const timestamp = row.ocorrido_em;
  if (!(timestamp instanceof Date) || !Number.isFinite(timestamp.getTime())) {
    throw new PrismaPersistenceError(
      "A data da movimentação persistida é inválida.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  }
  const previous =
    row.saldo_anterior === null
      ? undefined
      : decimal(row.saldo_anterior, "saldo anterior");
  const current =
    row.saldo_resultante === null
      ? undefined
      : decimal(row.saldo_resultante, "saldo resultante");
  if (previous === undefined || current === undefined) {
    throw new PrismaPersistenceError(
      "A movimentação não possui saldos auditáveis.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  }
  return {
    id: text(row, "id"),
    prefeitura_id: municipalityId,
    municipalityId,
    produto_id: text(row, "produto_id"),
    produtoId: text(row, "produto_id"),
    autor_id: text(row, "actor_id"),
    tipo: kind,
    quantidade: decimal(row.quantidade, "quantidade"),
    saldoAnterior: previous,
    saldoAtual: current,
    unidade: text(row, "unidade"),
    ...(typeof row.motivo === "string" ? { observacao: row.motivo } : {}),
    data: timestamp.toISOString(),
    criadoEm: timestamp.toISOString(),
    origem: "POSTGRESQL",
  };
}

export class PrismaStockRepository implements StockRepository {
  async listProducts(
    municipalityId: string,
  ): Promise<readonly StockProductRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) =>
      (
        await prismaFindMany(client, "produto_insumo", {
          where: { prefeitura_id: prefeituraId },
        })
      ).map((row) => productRecord(row, municipalityId)),
    );
  }

  async getProduct(
    municipalityId: string,
    productId: string,
  ): Promise<StockProductRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "produto_insumo", {
        where: { prefeitura_id: prefeituraId, id: productId },
        take: 1,
      });
      return rows[0] ? productRecord(rows[0], municipalityId) : null;
    });
  }

  async recordMovement(
    municipalityId: string,
    actorId: string,
    product: StockProductRecord,
    input: {
      produtoId: string;
      tipo: "ENTRADA" | "SAIDA" | "AJUSTE";
      quantidade: number;
      data?: string;
      observacao?: string;
    },
  ): Promise<StockMovementRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    if (
      product.municipalityId !== municipalityId ||
      product.id !== input.produtoId
    ) {
      throw new PrismaPersistenceError(
        "Produto e movimentação precisam pertencer à mesma prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    }
    return withPrismaTenant(municipalityId, async (client) => {
      const stored = (
        await prismaFindMany(client, "produto_insumo", {
          where: { prefeitura_id: prefeituraId, id: product.id },
          take: 1,
        })
      )[0];
      if (!stored) return null;
      const links = await prismaFindMany(client, "vinculo_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          usuario_id: actorId,
          status: "ATIVO",
        },
        take: 2,
      });
      if (links.length !== 1) {
        throw new PrismaPersistenceError(
          "O ator não possui vínculo ativo único nesta prefeitura.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
      }
      const current = productRecord(stored, municipalityId);
      const moved = StockProduct.rehydrate(current).move(
        input.tipo,
        input.quantidade,
      );
      const movementId = randomUUID();
      const occurredAt = input.data ? new Date(input.data) : new Date();
      if (!Number.isFinite(occurredAt.getTime())) {
        throw new PrismaPersistenceError(
          "A data da movimentação é inválida.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      }
      const [quantity, previousBalance, nextBalance] = await Promise.all([
        decimalInput(moved.quantity),
        decimalInput(moved.previousBalance),
        decimalInput(moved.nextBalance),
      ]);
      await prismaModel(client, "movimentacao_estoque").create({
        id: movementId,
        prefeitura_id: prefeituraId,
        produto_id: product.id,
        actor_id: text(links[0]!, "id"),
        tipo: moved.kind,
        quantidade: quantity,
        saldo_anterior: previousBalance,
        saldo_resultante: nextBalance,
        motivo: input.observacao ?? null,
        ocorrido_em: occurredAt,
      });
      await prismaModel(client, "produto_insumo").upsert({
        create: { ...stored, quantidade_estoque: nextBalance },
        update: { quantidade_estoque: nextBalance },
        conflictOn: ["prefeitura_id", "id"],
      });
      return {
        id: movementId,
        prefeitura_id: prefeituraId,
        municipalityId,
        produto_id: product.id,
        produtoId: product.id,
        autor_id: text(links[0]!, "id"),
        tipo: moved.kind,
        quantidade: moved.quantity,
        saldoAnterior: moved.previousBalance,
        saldoAtual: moved.nextBalance,
        unidade: current.unidade,
        ...(input.observacao ? { observacao: input.observacao } : {}),
        data: occurredAt.toISOString(),
        criadoEm: occurredAt.toISOString(),
        origem: "POSTGRESQL",
      };
    });
  }

  async listMovements(
    municipalityId: string,
  ): Promise<readonly StockMovementRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const [rows, products] = await Promise.all([
        prismaFindMany(client, "movimentacao_estoque", {
          where: { prefeitura_id: prefeituraId },
          orderBy: { ocorrido_em: "desc" },
        }),
        prismaFindMany(client, "produto_insumo", {
          where: { prefeitura_id: prefeituraId },
        }),
      ]);
      const units = new Map(
        products.map((row) => [String(row.id), text(row, "unidade_medida")]),
      );
      return rows.map((row) => {
        const movement = movementRecord(row, municipalityId);
        const unit = units.get(movement.produtoId!);
        if (!unit)
          throw new PrismaPersistenceError(
            "A movimentação referencia um produto ausente.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
        return { ...movement, unidade: unit };
      });
    });
  }
}
