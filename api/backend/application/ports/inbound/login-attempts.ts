import type { LoginAttemptStatus } from "../../../domain/identity/session";

/** Operações de aplicação para limitar tentativas de autenticação. */
export interface LoginAttemptOperationsPort {
  status(
    key: string,
    now?: number,
  ): LoginAttemptStatus | Promise<LoginAttemptStatus>;
  recordFailure(key: string, now?: number): void | Promise<void>;
  clear(key: string): void | Promise<void>;
}
