export { ModuleEntitlementGuard } from "./application/module-entitlement-guard";
export type {
  ModuleEntitlementReader,
  ModuleLicenseDecision,
} from "./application/module-entitlement-guard";
export type {
  DomainEventBus,
  DomainEventHandler,
} from "./application/domain-event-bus";
export type { DomainEvent } from "./domain/domain-event";
export type {
  IntegrationMode,
  MunicipalityModuleEntitlement,
  PlatformModuleCode,
} from "./domain/module-entitlement";
export { platformModuleCodes } from "./domain/module-entitlement";
export { InMemoryDomainEventBus } from "./adapters/mock/in-memory-domain-event-bus";
