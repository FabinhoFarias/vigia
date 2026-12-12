import type { LoginAttemptStatus } from "../../../domain/identity/session";

export type { LoginAttemptStatus } from "../../../domain/identity/session";

export type MaybePromise<T> = T | Promise<T>;

/** Porta para armazenar tentativas; em produção requer backend compartilhado. */
export interface LoginAttemptStore {
  status(key: string, now?: number): MaybePromise<LoginAttemptStatus>;
  recordFailure(key: string, now?: number): MaybePromise<void>;
  clear(key: string): MaybePromise<void>;
}
