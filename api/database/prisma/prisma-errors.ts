export type PersistenceErrorCode =
  | "PERSISTENCE_UNIQUE_CONFLICT"
  | "PERSISTENCE_FK_CONFLICT"
  | "PERSISTENCE_NOT_FOUND"
  | "PERSISTENCE_TENANT_MISMATCH"
  | "PERSISTENCE_CHECK_CONFLICT"
  | "PERSISTENCE_UNAVAILABLE";

export class PrismaPersistenceError extends Error {
  readonly name = "PersistenceConstraintError";

  constructor(
    message: string,
    readonly code: PersistenceErrorCode,
    readonly statusCode: 400 | 404 | 409 | 503,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

function prismaCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const candidate = error as { code?: unknown; meta?: { code?: unknown } };
  if (typeof candidate.meta?.code === "string") return candidate.meta.code;
  if (typeof candidate.code === "string") return candidate.code;
  return undefined;
}

/** Converte erros Prisma/PostgreSQL para erros estáveis compreendidos pela API. */
export function translatePrismaError(error: unknown): Error {
  if (error instanceof PrismaPersistenceError) return error;
  const code = prismaCode(error);
  const message =
    error instanceof Error ? error.message : "Erro de persistência";
  if (code === "P2002" || code === "23505")
    return new PrismaPersistenceError(
      "Já existe um registro com os mesmos identificadores nesta prefeitura.",
      "PERSISTENCE_UNIQUE_CONFLICT",
      409,
      { cause: error },
    );
  if (code === "P2003" || code === "P2014" || code === "23503")
    return new PrismaPersistenceError(
      "Uma referência informada não existe nesta prefeitura.",
      "PERSISTENCE_FK_CONFLICT",
      409,
      { cause: error },
    );
  if (code === "P2025")
    return new PrismaPersistenceError(
      "O registro solicitado não foi encontrado nesta prefeitura.",
      "PERSISTENCE_NOT_FOUND",
      404,
      { cause: error },
    );
  if (
    ["42501", "P0001"].includes(code ?? "") ||
    /row-level security|permission denied/i.test(message)
  )
    return new PrismaPersistenceError(
      "A operação não está autorizada no escopo desta prefeitura.",
      "PERSISTENCE_TENANT_MISMATCH",
      409,
      { cause: error },
    );
  if (["23514", "P2004"].includes(code ?? ""))
    return new PrismaPersistenceError(
      "Os dados violam uma regra de integridade da operação.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
      { cause: error },
    );
  if (["P1001", "P1002", "P1008", "P1017"].includes(code ?? ""))
    return new PrismaPersistenceError(
      "O banco de dados está temporariamente indisponível.",
      "PERSISTENCE_UNAVAILABLE",
      503,
      { cause: error },
    );
  return error instanceof Error
    ? error
    : new Error("Falha inesperada de persistência");
}
