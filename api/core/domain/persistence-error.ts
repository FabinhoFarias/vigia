export const persistenceErrorCodes = [
  "PERSISTENCE_TENANT_REQUIRED",
  "PERSISTENCE_UNIQUE_CONFLICT",
  "PERSISTENCE_FK_CONFLICT",
  "PERSISTENCE_NOT_FOUND",
  "PERSISTENCE_TENANT_MISMATCH",
  "PERSISTENCE_CHECK_CONFLICT",
  "PERSISTENCE_UNAVAILABLE",
] as const;

export type PersistenceErrorCode = (typeof persistenceErrorCodes)[number];
export type PersistenceErrorStatus = 400 | 404 | 409 | 503;

/** Shared error contract emitted by mock and database persistence adapters. */
export class PersistenceError extends Error {
  readonly name = "PersistenceConstraintError";

  constructor(
    message: string,
    readonly code: PersistenceErrorCode,
    readonly statusCode: PersistenceErrorStatus,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
