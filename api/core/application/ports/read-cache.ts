export interface ReadCacheScope {
  tenantId: string;
  cycleId?: string;
  role?: string;
  visibilityScope?: string;
  policyVersion?: string;
}

export interface ReadCachePort {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(
    key: string,
    value: T,
    scope: ReadCacheScope,
    ttlMs?: number,
  ): Promise<void>;
  invalidateTenant(tenantId: string): Promise<void>;
  invalidateTenantCycle(tenantId: string, cycleId: string): Promise<void>;
}
