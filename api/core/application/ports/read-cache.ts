export interface ReadCacheScope {
  tenantId: string;
  cycleId?: string;
}

export interface ReadCachePort {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T, scope: ReadCacheScope, ttlMs?: number): void;
  invalidateTenant(tenantId: string): void;
  invalidateTenantCycle(tenantId: string, cycleId: string): void;
}
