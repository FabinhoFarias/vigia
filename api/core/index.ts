export { ModuleEntitlementGuard } from "./application/module-entitlement-guard";
export type { OrganizationDirectoryPort } from "./application/ports/organization-directory-port";
export { RelationalMockOrganizationDirectory } from "./adapters/mock/relational-organization-directory";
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
export type { ModuleHttpRegistrationContext } from "./adapters/http/module-http-context";
export { IdentityUseCases } from "./application/use-cases/identity-use-cases";
export { ManageLoginAttemptsUseCase } from "./application/use-cases/manage-login-attempts";
export { MunicipalAccessPolicy } from "./application/use-cases/municipal-access-policy";
export type { IdentityProvider } from "./application/ports/identity-provider";
export type { LoginAttemptStore } from "./application/ports/login-attempt-store";
export type { IdentityPrincipal } from "./domain/identity/session";
export type { ApiPermission } from "./domain/identity/access-control";
