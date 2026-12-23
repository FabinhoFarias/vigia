import "dotenv/config";
import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma, PrismaClient } from "@prisma/client";
import { translatePrismaError } from "./prisma-errors";

type TransactionContext = {
  client: Prisma.TransactionClient;
  prefeituraId?: string;
};

const transactionContext = new AsyncLocalStorage<TransactionContext>();
const globalForPrisma = globalThis as typeof globalThis & {
  vigiaPrismaClient?: PrismaClient;
};

export const prismaClient =
  globalForPrisma.vigiaPrismaClient ?? new PrismaClient();

if (process.env.NODE_ENV !== "production")
  globalForPrisma.vigiaPrismaClient = prismaClient;

export type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

function configuredTenantId(municipalityId: string): string {
  if (typeof municipalityId !== "string" || !municipalityId.trim()) {
    const error = new Error(
      "A consulta ao Prisma exige o município autenticado.",
    ) as Error & { code: string; statusCode: number };
    error.name = "PersistenceConstraintError";
    error.code = "PERSISTENCE_TENANT_REQUIRED";
    error.statusCode = 400;
    throw error;
  }
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (uuidPattern.test(municipalityId)) return municipalityId;

  let tenantMap: Record<string, string>;
  try {
    tenantMap = JSON.parse(
      process.env.API_DATABASE_TENANT_IDS_JSON ?? "{}",
    ) as Record<string, string>;
  } catch {
    throw new Error(
      "API_DATABASE_TENANT_IDS_JSON deve conter um objeto JSON válido.",
    );
  }
  const prefeituraId = tenantMap[municipalityId];
  if (!prefeituraId || !uuidPattern.test(prefeituraId)) {
    const error = new Error(
      `A prefeitura '${municipalityId}' não possui UUID configurado para o banco Prisma.`,
    ) as Error & { code: string; statusCode: number };
    error.name = "PersistenceConstraintError";
    error.code = "PERSISTENCE_TENANT_REQUIRED";
    error.statusCode = 503;
    throw error;
  }
  return prefeituraId;
}

async function activateTenant(
  client: Prisma.TransactionClient,
  prefeituraId: string,
) {
  await client.$executeRaw`
    SELECT set_config('app.current_prefeitura_id', ${prefeituraId}, true)
  `;
}

/** Executa trabalho dentro de transação Postgres com contexto RLS fail-closed. */
export async function withPrismaTenant<T>(
  municipalityId: string,
  operation: (client: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const prefeituraId = configuredTenantId(municipalityId);
  const active = transactionContext.getStore();
  if (active) {
    if (active.prefeituraId && active.prefeituraId !== prefeituraId) {
      const error = new Error(
        "Uma transação não pode atravessar prefeituras.",
      ) as Error & {
        code: string;
        statusCode: number;
      };
      error.name = "PersistenceConstraintError";
      error.code = "PERSISTENCE_TENANT_MISMATCH";
      error.statusCode = 409;
      throw error;
    }
    try {
      if (!active.prefeituraId) {
        await activateTenant(active.client, prefeituraId);
        // Fixe o tenant no contexto externo também, para evitar que chamadas
        // sequenciais em uma mesma transação troquem o escopo silenciosamente.
        active.prefeituraId = prefeituraId;
      }
      return await transactionContext.run(
        { client: active.client, prefeituraId },
        () => operation(active.client),
      );
    } catch (error) {
      throw translatePrismaError(error);
    }
  }

  try {
    return await prismaClient.$transaction(async (client) => {
      await activateTenant(client, prefeituraId);
      return transactionContext.run({ client, prefeituraId }, () =>
        operation(client),
      );
    });
  } catch (error) {
    throw translatePrismaError(error);
  }
}

/** Inicia transação composta; o primeiro acesso tenant-scoped fixa sua prefeitura. */
export async function withPrismaTransaction<T>(
  operation: () => Promise<T>,
): Promise<T> {
  const active = transactionContext.getStore();
  if (active) return operation();
  try {
    return await prismaClient.$transaction((client) =>
      transactionContext.run({ client }, operation),
    );
  } catch (error) {
    throw translatePrismaError(error);
  }
}

export function currentPrismaTransaction(): Prisma.TransactionClient | null {
  return transactionContext.getStore()?.client ?? null;
}

export function resolveDatabasePrefeituraId(municipalityId: string): string {
  return configuredTenantId(municipalityId);
}

export { Prisma, PrismaClient };
