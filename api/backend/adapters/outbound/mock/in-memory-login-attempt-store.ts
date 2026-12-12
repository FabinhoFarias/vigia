import type {
  LoginAttemptStatus,
  LoginAttemptStore,
} from "../../../application/ports/outbound/login-attempt-store";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_LOCKOUT_MS = 24 * 60 * 60 * 1000;
const STRIKE_DECAY_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_TRACKED_KEYS = 10_000;

type AttemptEntry = {
  count: number;
  windowStartedAt: number;
  blockedUntil: number;
  strikes: number;
  lastFailureAt: number;
};

/** Adapter volátil: serve para desenvolvimento e demonstração em uma instância. */
export class InMemoryLoginAttemptStore implements LoginAttemptStore {
  private readonly attempts = new Map<string, AttemptEntry>();

  status(key: string, now = Date.now()): LoginAttemptStatus {
    this.removeExpired(now);
    const entry = this.attempts.get(key);
    if (!entry || entry.blockedUntil <= now) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    return {
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((entry.blockedUntil - now) / 1000),
      ),
      allowed: false,
    };
  }

  recordFailure(key: string, now = Date.now()) {
    this.removeExpired(now);
    if (!this.attempts.has(key) && this.attempts.size >= MAX_TRACKED_KEYS) {
      const oldest = this.attempts.keys().next().value as string | undefined;
      if (oldest) this.attempts.delete(oldest);
    }
    const entry = this.attempts.get(key);
    if (entry) {
      if (now - entry.lastFailureAt > STRIKE_DECAY_MS) entry.strikes = 0;
      if (now - entry.windowStartedAt >= WINDOW_MS) {
        entry.count = 0;
        entry.windowStartedAt = now;
      }
      entry.count += 1;
      entry.lastFailureAt = now;
      if (entry.count >= MAX_ATTEMPTS) {
        const lockoutMs = Math.min(
          BASE_LOCKOUT_MS * 2 ** entry.strikes,
          MAX_LOCKOUT_MS,
        );
        entry.strikes += 1;
        entry.count = 0;
        entry.windowStartedAt = now + lockoutMs;
        entry.blockedUntil = now + lockoutMs;
      }
      return;
    }
    this.attempts.set(key, {
      count: 1,
      windowStartedAt: now,
      blockedUntil: 0,
      strikes: 0,
      lastFailureAt: now,
    });
  }

  clear(key: string) {
    this.attempts.delete(key);
  }

  clearAll() {
    this.attempts.clear();
  }

  private removeExpired(now: number) {
    for (const [key, entry] of this.attempts) {
      if (now - entry.lastFailureAt > STRIKE_DECAY_MS)
        this.attempts.delete(key);
    }
  }
}

export const memoryLoginAttemptStore = new InMemoryLoginAttemptStore();
