import type {
  ReadCachePort,
  ReadCacheScope,
} from "../../application/ports/read-cache";

export const ACTIVE_READ_CACHE_TTL_MS = 30 * 60 * 1000;
export const CLOSED_READ_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function configuredTtl(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const seconds = Number(value);
  if (!Number.isInteger(seconds) || seconds < 1)
    throw new Error(
      "TTL do cache deve ser um número inteiro de segundos positivo.",
    );
  return seconds * 1000;
}

export function resolveReadCacheTtlMs(
  closedCycle: boolean,
  environment: Partial<NodeJS.ProcessEnv> = process.env,
) {
  return closedCycle
    ? configuredTtl(
        environment.API_READ_CACHE_CLOSED_TTL_SECONDS,
        CLOSED_READ_CACHE_TTL_MS,
      )
    : configuredTtl(
        environment.API_READ_CACHE_ACTIVE_TTL_SECONDS,
        ACTIVE_READ_CACHE_TTL_MS,
      );
}

type Entry = {
  value: unknown;
  expiresAt: number;
  tenantId: string;
  cycleId?: string;
  role?: string;
  visibilityScope?: string;
  policyVersion?: string;
};

export class ScopedReadCache implements ReadCachePort {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxEntries = 2_000,
  ) {}

  async get<T>(key: string): Promise<T | undefined> {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return structuredClone(entry.value) as T;
  }

  async set<T>(
    key: string,
    value: T,
    scope: ReadCacheScope,
    ttlMs = ACTIVE_READ_CACHE_TTL_MS,
  ): Promise<void> {
    if (this.entries.size >= this.maxEntries && !this.entries.has(key)) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, {
      value: structuredClone(value),
      expiresAt: this.now() + Math.max(0, ttlMs),
      tenantId: scope.tenantId,
      cycleId: scope.cycleId,
      role: scope.role,
      visibilityScope: scope.visibilityScope,
      policyVersion: scope.policyVersion,
    });
  }

  async invalidateTenant(tenantId: string): Promise<void> {
    this.removeWhere((entry) => entry.tenantId === tenantId);
  }

  async invalidateTenantCycle(
    tenantId: string,
    cycleId: string,
  ): Promise<void> {
    this.removeWhere(
      (entry) => entry.tenantId === tenantId && entry.cycleId === cycleId,
    );
  }

  private removeWhere(predicate: (entry: Entry) => boolean) {
    for (const [key, entry] of this.entries)
      if (predicate(entry)) this.entries.delete(key);
  }
}
