import type { PrismaExecutor } from "./prisma-client";
import contractJson from "./generated/contract.json";

type Row = Record<string, unknown>;
type Root = { model: string; namespace: string };
type FieldPredicate = {
  eq(value: unknown): unknown;
  gte(value: unknown): unknown;
  lte(value: unknown): unknown;
  in(values: readonly unknown[]): unknown;
  asc(): unknown;
  desc(): unknown;
};
type Collection = {
  where(
    predicate: Row | ((fields: Record<string, FieldPredicate>) => unknown),
  ): Collection;
  orderBy(
    predicate: (fields: Record<string, FieldPredicate>) => unknown,
  ): Collection;
  limit(count: number): Collection;
  all(): Promise<Row[]>;
  first(): Promise<Row | null>;
  create(input: Row): Promise<Row>;
  deleteAndCount(): Promise<number>;
  upsert(input: {
    create: Row;
    update: Row;
    conflictOn?: string[];
  }): Promise<unknown>;
};

export function prismaModel(
  client: PrismaExecutor,
  tableName: string,
): Collection {
  const root = (contractJson.roots as Record<string, Root>)[tableName];
  if (!root)
    throw new Error(`A tabela ${tableName} não existe no contrato Prisma 8.`);
  const namespaces = (
    client as unknown as { orm: Record<string, Record<string, Collection>> }
  ).orm;
  const model = namespaces[root.namespace]?.[root.model];
  if (!model)
    throw new Error(`O modelo ${root.model} não existe no runtime Prisma 8.`);
  return model;
}

export async function prismaFindMany(
  client: PrismaExecutor,
  tableName: string,
  options: {
    where?: Row;
    orderBy?: Record<string, "asc" | "desc">;
    take?: number;
  } = {},
): Promise<Row[]> {
  let query = prismaModel(client, tableName);
  for (const [fieldName, value] of Object.entries(options.where ?? {})) {
    if (
      typeof value === "object" &&
      value !== null &&
      !(value instanceof Date)
    ) {
      for (const [operator, operand] of Object.entries(value)) {
        query = query.where((fields) => {
          const field = fields[fieldName];
          if (!field)
            throw new Error(`Campo ${fieldName} ausente no contrato Prisma.`);
          if (operator === "gte") return field.gte(operand);
          if (operator === "lte") return field.lte(operand);
          if (operator === "in" && Array.isArray(operand))
            return field.in(operand);
          throw new Error(`Operador Prisma não suportado: ${operator}.`);
        });
      }
    } else {
      query = query.where({ [fieldName]: value });
    }
  }
  for (const [fieldName, direction] of Object.entries(options.orderBy ?? {})) {
    query = query.orderBy((fields) => {
      const field = fields[fieldName];
      if (!field)
        throw new Error(`Campo ${fieldName} ausente no contrato Prisma.`);
      return direction === "desc" ? field.desc() : field.asc();
    });
  }
  if (options.take !== undefined) query = query.limit(options.take);
  return query.all();
}
