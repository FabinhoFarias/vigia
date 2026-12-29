import "../../server/load-environment";
import { AsyncLocalStorage } from "node:async_hooks";
import type { PostgresClient } from "@prisma/orm-postgres/runtime" with { "resolution-mode": "import" };
import type { Contract } from "./generated/contract";
import contractJson from "./generated/contract.json";
import { PrismaPersistenceError, translatePrismaError } from "./prisma-errors";

type PrismaClient = PostgresClient<Contract>;
type PrismaTransaction = Parameters<
  Parameters<PrismaClient["transaction"]>[0]
>[0];

let clientPromise: Promise<PrismaClient> | undefined;

/** Carrega o runtime ESM do Prisma 8 sob demanda a partir do runtime CommonJS da API. */
export function getPrismaClient(): Promise<PrismaClient> {
  clientPromise ??= Promise.all([
    import("@prisma/orm-postgres/runtime"),
    import("@prisma/orm-postgres/static"),
    import("@prisma/orm-extension-postgis/runtime"),
  ]).then(
    ([{ default: postgres }, { contractFromJson }, { default: postgis }]) => {
      const contract = contractFromJson<Contract>(contractJson);
      const url = process.env.DATABASE_URL;
      return postgres({
        contract,
        ...(url ? { url } : {}),
        extensions: [postgis],
      });
    },
  );
  return clientPromise;
}

export async function closePrismaClient(): Promise<void> {
  if (clientPromise) await (await clientPromise).close();
}

type TransactionContext = {
  client: PrismaTransaction;
  prefeituraId?: string;
};

const transactionContext = new AsyncLocalStorage<TransactionContext>();

export type PrismaExecutor = PrismaClient | PrismaTransaction;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Central, validated view of public municipality IDs mapped to database IDs. */
export function configuredDatabaseTenantMappings(): Readonly<
  Record<string, string>
> {
  const raw = process.env.API_DATABASE_TENANT_IDS_JSON;
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new PrismaPersistenceError(
      "API_DATABASE_TENANT_IDS_JSON deve conter um objeto JSON válido.",
      "PERSISTENCE_UNAVAILABLE",
      503,
    );
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new PrismaPersistenceError(
      "API_DATABASE_TENANT_IDS_JSON deve conter um objeto de municípios.",
      "PERSISTENCE_UNAVAILABLE",
      503,
    );
  }
  const mappings = value as Record<string, unknown>;
  for (const [municipalityId, prefeituraId] of Object.entries(mappings)) {
    if (
      !municipalityId.trim() ||
      typeof prefeituraId !== "string" ||
      !uuidPattern.test(prefeituraId)
    ) {
      throw new PrismaPersistenceError(
        "O mapeamento de uma prefeitura para o banco Prisma é inválido.",
        "PERSISTENCE_UNAVAILABLE",
        503,
      );
    }
  }
  return mappings as Record<string, string>;
}

function configuredTenantId(municipalityId: string): string {
  if (typeof municipalityId !== "string" || !municipalityId.trim()) {
    throw new PrismaPersistenceError(
      "A consulta ao Prisma exige o município autenticado.",
      "PERSISTENCE_TENANT_REQUIRED",
      400,
    );
  }
  if (uuidPattern.test(municipalityId)) return municipalityId;
  const tenantMap = configuredDatabaseTenantMappings();
  const prefeituraId = tenantMap[municipalityId];
  if (!prefeituraId || !uuidPattern.test(prefeituraId)) {
    throw new PrismaPersistenceError(
      "A prefeitura autenticada não possui mapeamento configurado para o banco Prisma.",
      "PERSISTENCE_UNAVAILABLE",
      503,
    );
  }
  return prefeituraId;
}

async function activateTenant(client: PrismaTransaction, prefeituraId: string) {
  await client.execute(
    client.raw
      .sql`SELECT set_config('app.current_prefeitura_id', ${prefeituraId}, true)`
      .affectedCount()
      .build(),
  );
}

/** Executa trabalho dentro de transação Postgres com contexto RLS fail-closed. */
export async function withPrismaTenant<T>(
  municipalityId: string,
  operation: (client: PrismaTransaction) => Promise<T>,
): Promise<T> {
  const prefeituraId = configuredTenantId(municipalityId);
  const active = transactionContext.getStore();
  if (active) {
    if (active.prefeituraId && active.prefeituraId !== prefeituraId) {
      throw new PrismaPersistenceError(
        "Uma transação não pode atravessar prefeituras.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    }
    try {
      if (!active.prefeituraId) {
        await activateTenant(active.client, prefeituraId);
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
    return await (
      await getPrismaClient()
    ).transaction(async (client) => {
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
  if (transactionContext.getStore()) return operation();
  try {
    return await (
      await getPrismaClient()
    ).transaction((client) => transactionContext.run({ client }, operation));
  } catch (error) {
    throw translatePrismaError(error);
  }
}

export function currentPrismaTransaction(): PrismaTransaction | null {
  return transactionContext.getStore()?.client ?? null;
}

export function resolveDatabasePrefeituraId(municipalityId: string): string {
  return configuredTenantId(municipalityId);
}
