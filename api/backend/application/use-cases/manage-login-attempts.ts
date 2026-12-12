import type { LoginAttemptOperationsPort } from "../ports/inbound/login-attempts";
import type { LoginAttemptStore } from "../ports/outbound/login-attempt-store";

/** Caso de uso que aplica a política de tentativas sobre um armazenamento injetado. */
export class ManageLoginAttemptsUseCase implements LoginAttemptOperationsPort {
  constructor(private readonly store: LoginAttemptStore) {}

  status(key: string, now?: number) {
    return this.store.status(key, now);
  }

  recordFailure(key: string, now?: number) {
    return this.store.recordFailure(key, now);
  }

  clear(key: string) {
    return this.store.clear(key);
  }
}
