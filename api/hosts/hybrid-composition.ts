import type { ApiUseCases } from "./api-use-cases";
import crypto from "node:crypto";
import jwt, { type JwtPayload } from "jsonwebtoken";
import type { ModuleDriverModes } from "../core/domain/module-driver-mode";
import {
  readModuleDriverModes,
  shouldUsePrismaInstitutionalIdentityStore,
} from "../server/module-driver-config";
import { MockOperationalReportRepository } from "../modules/gestao/adapters/mock/mock-operational-report-repository";
import { MockPropertyRepository } from "../modules/territorios/adapters/mock/mock-property-repository";
import { InMemoryLoginAttemptStore } from "../core/adapters/mock/in-memory-login-attempt-store";
import { MockIdentityProvider } from "../core/adapters/mock/mock-identity-provider";
import { RelationalInstitutionalIdentityStore } from "../core/adapters/mock/relational-institutional-identity-store";
import { BcryptPasswordHasher } from "../core/adapters/security/bcrypt-password-hasher";
import { BrevoInstitutionalEmail } from "../core/adapters/email/brevo-institutional-email";
import { InstitutionalIdentityOperations } from "../core/application/use-cases/institutional-identity-operations";
import { MunicipalAdminConfigurationOperations } from "../core/application/municipal-admin-configuration-operations";
import { PrismaInstitutionalIdentityStore } from "../database/prisma-adapters/prisma-institutional-identity-store";
import { PrismaResidentPrivacyRepository } from "../database/prisma-adapters/prisma-resident-privacy-repository";
import { PrismaMunicipalAdminConfigurationReader } from "../database/prisma-adapters/prisma-municipal-admin-configuration-reader";
import { PrismaMunicipalAdminConfigurationWriter } from "../database/prisma-adapters/prisma-municipal-admin-configuration-writer";
import { PrismaTransactionManager } from "../database/prisma-adapters/prisma-transaction-manager";
import { InMemoryAceOperationsRepository } from "../modules/campo/adapters/mock/mock-ace-operations-repository";
import { InMemoryAttachmentStorageAdapter } from "../modules/campo/adapters/mock/in-memory-attachment-storage-adapter";
import { RelationalOperationalWorkflowStore } from "../database/mock/relational-operational-workflow-store";
import { RelationalMockPlanningCycleWrites } from "../modules/gestao/adapters/mock/relational-mock-planning-cycle-writes";
import { RelationalMockSanitationRepository } from "../modules/gestao/adapters/mock/relational-mock-sanitation-repository";
import { RelationalMockLaboratorySampleRepository } from "../modules/laboratorio/adapters/mock/relational-laboratory-sample-repository";
import { RelationalMockStockRepository } from "../modules/estoque/adapters/mock/relational-mock-stock-repository";
import { RelationalMockOrganizationDirectory } from "../core/adapters/mock/relational-organization-directory";
import { RelationalMockTerritoryReader } from "../modules/territorios/adapters/mock/relational-territory-reader";
import { PlanningCycleUseCases } from "../modules/gestao/application/planning-cycle-use-cases";
import { SanitationOperationsUseCases } from "../modules/gestao/application/sanitation-operations";
import { TaskOperations } from "../modules/gestao/application/task-operations";
import { RelationalMockTaskRepository } from "../modules/gestao/adapters/mock/relational-mock-task-repository";
import { StockOperationsUseCases } from "../modules/estoque/application/stock-operations";
import { LaboratoryOperationsUseCases } from "../modules/laboratorio/application/laboratory-operations";
import {
  AceOperationUseCases,
  RelationalMockSyncOperationRepository,
} from "../modules/campo";
import { GetPropertyUseCase } from "../modules/territorios/application/get-property";
import { ListPropertiesUseCase } from "../modules/territorios/application/list-properties";
import { GetOperationalReportSnapshotUseCase } from "../modules/gestao/application/get-operational-report-snapshot";
import { IdentityUseCases } from "../core/application/use-cases/identity-use-cases";
import { ManageLoginAttemptsUseCase } from "../core/application/use-cases/manage-login-attempts";
import { ResolveReportPeriodUseCase } from "../modules/gestao/application/resolve-report-period";
import { MunicipalAccessPolicy } from "../core/application/use-cases/municipal-access-policy";
import type { MunicipalAccessPort } from "../core/application/ports/municipal-access";
import type { OrganizationDirectoryPort } from "../core/application/ports/organization-directory-port";
import type { MunicipalUserRecord } from "../core/domain/identity/municipal-user";
import type { MunicipalityOrganizationRecord } from "../core/domain/organization/organization";
import type {
  IdentityPrincipal,
  IdentityProvider,
  IssuedIdentitySession,
} from "../core/application/ports/identity-provider";
import {
  allApiPermissions,
  permissions,
  type ApiRole,
} from "../core/domain/identity/access-control";
import {
  createMockDatabase,
  type InMemoryMockDatabase,
  type InMemoryMockDatabaseSeed,
} from "../database/mock/create-mock-database";
import type { AceOperationsSeed } from "../database/mock/data/ace-operations";
import type { OperationalMockSeed } from "../database/mock/relational-operational-workflow-store";
import { ModuleEntitlementGuard } from "../core/application/module-entitlement-guard";
import { RelationalMockModuleEntitlementReader } from "../core/adapters/mock/relational-module-entitlement-reader";
import { ConfiguredStockDeductionAdapter } from "../modules/campo/adapters/mock/configured-stock-deduction-adapter";
import type { StockDeductionPort } from "../modules/campo/application/stock-deduction-port";
import type { DomainEventBus } from "../core/application/domain-event-bus";
import { InMemoryDomainEventBus } from "../core/adapters/mock/in-memory-domain-event-bus";
import { EventPublishingStockDeductionAdapter } from "../modules/campo/adapters/mock/event-publishing-stock-deduction-adapter";
import { ResidentPrivacyOperations } from "../core/application/resident-privacy-operations";
import { RelationalMockResidentPrivacyRepository } from "../core/adapters/mock/relational-mock-resident-privacy-repository";
import { decryptSensitiveField } from "../core/adapters/security/field-cipher";
import { ScopedReadCache } from "../core/adapters/cache/scoped-read-cache";
import type {
  IntegrationMode,
  PlatformModuleCode,
} from "../core/domain/module-entitlement";
import type { ApiRouteServices, RouteUtilities } from "../http-contracts";
import { createIdentityRouteHelpers } from "../core/adapters/http/identity-route-helpers";
import { createTerritoryRouteHelpers } from "../modules/territorios";
import { createFieldRouteHelpers } from "../modules/campo";
import { createReportRouteHelpers } from "../modules/gestao/adapters/http/report-route-helpers";
import { hasRuntimeDatabaseConnection } from "../server/module-driver-config";
import { createTerritoriosModuleDriver } from "./territorios-module-driver";
import { createCampoModuleDriver } from "./campo-module-driver";
import { createEstoqueModuleDriver } from "./estoque-module-driver";
import { createLaboratorioModuleDriver } from "./laboratorio-module-driver";
import { createGestaoModuleDriver } from "./gestao-module-driver";

/** Um driver fornece somente as portas que substitui para um módulo. */
export interface ModuleDriver {
  readonly module: PlatformModuleCode;
  createDependencies(): Partial<ApiUseCases>;
}

export interface ApiDependencyPlugin {
  readonly name: string;
  createDependencies(): Partial<ApiUseCases>;
}

export class ModuleDriverConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModuleDriverConfigurationError";
  }
}

/** JWT adapter for persisted sessions; demo and in-memory integration auth stay disabled. */
export class RuntimeIdentityProvider implements IdentityProvider {
  private readonly secret: string;
  private readonly revokedTokens = new Map<string, number>();

  constructor(secret = process.env.API_JWT_SECRET) {
    if (!secret || Buffer.byteLength(secret, "utf8") < 32)
      throw new ModuleDriverConfigurationError(
        "A autenticação persistida exige a chave JWT configurada no runtime.",
      );
    this.secret = secret;
  }

  async authenticateDemoUser() {
    return null;
  }

  async switchDemoUserRole() {
    return null;
  }

  async authenticateIntegrationClient() {
    return null;
  }

  async verifyAccessToken(token: string): Promise<IdentityPrincipal | null> {
    try {
      const payload = jwt.verify(token, this.secret, {
        algorithms: ["HS256"],
        issuer: "vigia-plus-api",
        audience: "vigia-plus-frontends",
      }) as JwtPayload;
      const now = Date.now();
      for (const [id, expiresAt] of this.revokedTokens)
        if (expiresAt <= now) this.revokedTokens.delete(id);
      if (
        typeof payload.sub !== "string" ||
        typeof payload.email !== "string" ||
        typeof payload.role !== "string" ||
        !Object.hasOwn(permissions, payload.role) ||
        typeof payload.jti !== "string" ||
        this.revokedTokens.has(payload.jti) ||
        payload.authType !== "LOCAL" ||
        typeof payload.municipalityId !== "string" ||
        typeof payload.platformId !== "string" ||
        (payload.clientType !== "WEB" && payload.clientType !== "MOBILE") ||
        !Array.isArray(payload.scopes) ||
        !payload.scopes.every((scope: unknown) =>
          allApiPermissions.includes(
            scope as (typeof allApiPermissions)[number],
          ),
        ) ||
        !Array.isArray(payload.secretariaIds) ||
        !payload.secretariaIds.every((id: unknown) => typeof id === "string") ||
        !Array.isArray(payload.unidadeIds) ||
        !payload.unidadeIds.every((id: unknown) => typeof id === "string") ||
        !Number.isSafeInteger(payload.authVersion) ||
        Number(payload.authVersion) < 1
      )
        return null;
      return {
        id: payload.sub,
        email: payload.email,
        role: payload.role,
        municipalityId: payload.municipalityId,
        platformId: payload.platformId,
        secretariaIds: payload.secretariaIds as string[],
        unidadeIds: payload.unidadeIds as string[],
        clientType: payload.clientType,
        scopes: payload.scopes as string[],
        tokenId: payload.jti,
        authType: "LOCAL",
        mustChangePassword: payload.mustChangePassword === true,
        authVersion: Number(payload.authVersion),
        isPlatformAdmin: payload.isPlatformAdmin === true,
        ...(typeof payload.credentialMunicipalityId === "string"
          ? { credentialMunicipalityId: payload.credentialMunicipalityId }
          : {}),
      };
    } catch {
      return null;
    }
  }

  async revokeAccessToken(token: string) {
    const principal = await this.verifyAccessToken(token);
    if (!principal?.tokenId) return false;
    const decoded = jwt.decode(token);
    if (
      !decoded ||
      typeof decoded === "string" ||
      typeof decoded.exp !== "number"
    )
      return false;
    this.revokedTokens.set(principal.tokenId, decoded.exp * 1000);
    return true;
  }

  async issueSession(
    principal: IdentityPrincipal,
    expiresIn = 1800,
  ): Promise<IssuedIdentitySession> {
    if (
      principal.authType !== "LOCAL" ||
      !Object.hasOwn(permissions, principal.role)
    )
      throw new ModuleDriverConfigurationError(
        "O runtime integrado emite sessões somente para identidades locais persistidas.",
      );
    const sessionPrincipal = { ...principal, tokenId: crypto.randomUUID() };
    const accessToken = jwt.sign(
      {
        ...sessionPrincipal,
        sub: principal.id,
        role: principal.role as ApiRole,
        jti: sessionPrincipal.tokenId,
      },
      this.secret,
      {
        algorithm: "HS256",
        expiresIn,
        issuer: "vigia-plus-api",
        audience: "vigia-plus-frontends",
      },
    );
    return {
      principal: sessionPrincipal,
      accessToken,
      tokenType: "Bearer",
      expiresIn,
    };
  }
}

type HybridRuntimeGlobal = typeof globalThis & {
  __vigiaHybridApiRuntime?: unknown;
};

/** Compartilha apenas o container da API dentro do mesmo processo Node. */
export function createHybridApiRuntime<T>(factory: () => T): T {
  const runtimeGlobal = globalThis as HybridRuntimeGlobal;
  if (runtimeGlobal.__vigiaHybridApiRuntime === undefined)
    runtimeGlobal.__vigiaHybridApiRuntime = factory();
  return runtimeGlobal.__vigiaHybridApiRuntime as T;
}

const modulePorts: Record<PlatformModuleCode, readonly (keyof ApiUseCases)[]> =
  {
    TERRITORIOS: ["properties", "territoryReader"],
    CAMPO: ["aceOperations", "syncOperations", "attachmentStorage"],
    ESTOQUE: ["inventoryOperations", "stockProductReader"],
    LABORATORIO: ["laboratoryOperations", "sampleReader"],
    GESTAO: [
      "planningOperations",
      "sanitationOperations",
      "operationalReports",
      "resolveReportPeriod",
      "planningCycleReader",
      "taskOperations",
    ],
  };

/**
 * A implementação mock é a base de todas as capacidades. Drivers reais
 * substituem portas por módulo, sem compartilhar repositórios ou fazer joins.
 * Se dois módulos tentarem substituir a mesma porta, a composição falha
 * explicitamente até que o contrato seja dividido por domínio.
 */
export function composeHybridDependencies(
  mockDependencies: Partial<ApiUseCases>,
  drivers: readonly ModuleDriver[],
  modes: ModuleDriverModes = readModuleDriverModes(),
): ApiUseCases {
  const driverByModule = new Map(
    drivers.map((driver) => [driver.module, driver]),
  );
  if (driverByModule.size !== drivers.length) {
    throw new ModuleDriverConfigurationError(
      "Há mais de um driver registrado para o mesmo módulo.",
    );
  }
  const composed: Partial<ApiUseCases> = { ...mockDependencies };
  const ownership = new Map<keyof ApiUseCases, PlatformModuleCode>();

  for (const [module, mode] of Object.entries(modes) as Array<
    [Lowercase<PlatformModuleCode>, "mock" | "real"]
  >) {
    if (mode === "mock") continue;
    const moduleCode = module.toLocaleUpperCase("pt-BR") as PlatformModuleCode;
    const driver = driverByModule.get(moduleCode);
    if (!driver) {
      throw new ModuleDriverConfigurationError(
        `O módulo ${moduleCode} está em modo real, mas não possui driver registrado.`,
      );
    }
    const dependencies = driver.createDependencies();
    const entries = Object.entries(dependencies) as Array<
      [keyof ApiUseCases, ApiUseCases[keyof ApiUseCases]]
    >;
    if (entries.length === 0) {
      throw new ModuleDriverConfigurationError(
        `O driver real do módulo ${moduleCode} não substituiu nenhuma porta.`,
      );
    }
    if (entries.some(([key]) => !modulePorts[moduleCode].includes(key))) {
      throw new ModuleDriverConfigurationError(
        `O driver ${moduleCode} tentou substituir uma porta que não pertence ao próprio módulo.`,
      );
    }
    const missingPorts = modulePorts[moduleCode].filter(
      (port) => dependencies[port] === undefined,
    );
    if (missingPorts.length > 0) {
      throw new ModuleDriverConfigurationError(
        `O driver real do módulo ${moduleCode} não implementou todas as portas: ${missingPorts.join(", ")}.`,
      );
    }
    for (const [key, value] of entries) {
      const currentOwner = ownership.get(key);
      if (currentOwner) {
        throw new ModuleDriverConfigurationError(
          `A porta ${String(key)} foi reivindicada por ${currentOwner} e ${moduleCode}. Divida o contrato antes de ativar os dois drivers.`,
        );
      }
      ownership.set(key, moduleCode);
      composed[key] = value as never;
    }
  }

  return composed as ApiUseCases;
}

/** Única composição para combinar plugins base, overrides e drivers modulares. */
export function composeHybridApiDependencies(
  plugins: readonly ApiDependencyPlugin[],
  overrides: Partial<ApiUseCases> = {},
  drivers: readonly ModuleDriver[] = [],
  modes?: ModuleDriverModes,
): ApiUseCases {
  const dependencies: Partial<ApiUseCases> = {};
  for (const plugin of plugins)
    Object.assign(dependencies, plugin.createDependencies());
  Object.assign(dependencies, overrides);

  const composed = composeHybridDependencies(dependencies, drivers, modes);
  const required: Array<keyof ApiUseCases> = [
    "properties",
    "identity",
    "loginAttempts",
    "operationalReports",
    "resolveReportPeriod",
    "municipalAccess",
    "organizationDirectory",
    "territoryReader",
    "planningCycleReader",
    "stockProductReader",
    "sampleReader",
    "aceOperations",
    "attachmentStorage",
    "syncOperations",
    "planningOperations",
    "laboratoryOperations",
    "inventoryOperations",
    "sanitationOperations",
    "taskOperations",
  ];
  const missing = required.filter((key) => composed[key] === undefined);
  if (missing.length > 0) {
    throw new ModuleDriverConfigurationError(
      `A composição da API não forneceu dependências obrigatórias: ${missing.join(", ")}`,
    );
  }
  return composed;
}

export type ApiDependencies = ApiUseCases;

export interface InMemoryDependenciesSeed {
  database?: InMemoryMockDatabaseSeed;
  ace?: AceOperationsSeed;
  operational?: OperationalMockSeed;
  moduleEntitlements?: Array<{
    municipalityId: string;
    moduleCode: PlatformModuleCode;
    active: boolean;
    integrationMode: IntegrationMode;
  }>;
}

export interface InMemoryDependencyOptions {
  /** Instância explícita para composição de drivers e testes de integração. */
  database?: InMemoryMockDatabase;
  stockDeduction?: StockDeductionPort;
  domainEventBus?: DomainEventBus;
}

class PersistedOrganizationDirectory implements OrganizationDirectoryPort {
  constructor(
    private readonly configuration: PrismaMunicipalAdminConfigurationReader,
    private readonly identity: InstitutionalIdentityOperations,
  ) {}

  async listUsers(
    municipalityId: string,
  ): Promise<readonly MunicipalUserRecord[]> {
    const users = await this.identity.listUsers(municipalityId);
    return users.map((user) => ({
      id: user.id,
      municipalityId,
      nome: user.name,
      funcao: user.role === "AGENTE_CAMPO" ? "CAMPO" : user.role,
      role: user.role,
      secretariaId: user.secretariaId,
      unidadeIds: [user.unitId],
      // The directory is an operational projection; it never returns CPF.
    }));
  }

  async findUserById(municipalityId: string, userId: string) {
    return (
      (await this.listUsers(municipalityId)).find(
        (user) => user.id === userId,
      ) ?? null
    );
  }

  async getOrganization(
    municipalityId: string,
  ): Promise<MunicipalityOrganizationRecord | null> {
    const configuration = await this.configuration.read(municipalityId);
    if (!configuration) return null;
    return {
      municipalityId,
      secretarias: configuration.secretariats.map(({ id, name }) => ({
        id,
        nome: name,
      })),
      unidades: configuration.units.map(({ id, secretariaId }) => ({
        id,
        secretariaId,
      })),
    };
  }

  async secretaryForUnit(municipalityId: string, unitId: string) {
    return (await this.getOrganization(municipalityId))?.unidades.find(
      (unit) => unit.id === unitId,
    )?.secretariaId;
  }

  async unitScopeForTerritory(municipalityId: string, zone?: string) {
    if (!zone) return null;
    const normalizedZone = zone
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleUpperCase("pt-BR");
    const configuration = await this.configuration.read(municipalityId);
    const matching =
      configuration?.units.filter((unit) => {
        const persistedType = unit.type
          ?.normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLocaleUpperCase("pt-BR");
        return unit.active && persistedType === normalizedZone;
      }) ?? [];
    return matching.length === 1 ? matching[0]!.id : null;
  }
}

/** Uses only the institutional assignments carried by the authenticated DB session. */
export class PersistedAssignmentAccess implements MunicipalAccessPort {
  allowsResource(
    principal: Parameters<MunicipalAccessPort["allowsResource"]>[0],
    resource: Parameters<MunicipalAccessPort["allowsResource"]>[1],
  ) {
    if (principal.isPlatformAdmin && principal.role === "ADMIN")
      return (
        !resource.municipalityId ||
        resource.municipalityId === principal.municipalityId
      );
    return (
      (!resource.municipalityId ||
        resource.municipalityId === principal.municipalityId) &&
      Boolean(
        resource.secretariaId &&
          resource.unidadeId &&
          principal.secretariaIds.includes(resource.secretariaId) &&
          principal.unidadeIds.includes(resource.unidadeId),
      )
    );
  }

  allowsUser(
    principal: Parameters<MunicipalAccessPort["allowsUser"]>[0],
    target: Parameters<MunicipalAccessPort["allowsUser"]>[1],
  ) {
    if (principal.isPlatformAdmin && principal.role === "ADMIN")
      return target.municipalityId === principal.municipalityId;
    return (
      target.municipalityId === principal.municipalityId &&
      (principal.role !== "AGENTE_CAMPO" || target.id === principal.id) &&
      Boolean(
        target.secretariaId &&
          principal.secretariaIds.includes(target.secretariaId) &&
          target.unidadeIds?.some((id) => principal.unidadeIds.includes(id)),
      )
    );
  }

  allowsSynchronization(
    principal: Parameters<MunicipalAccessPort["allowsSynchronization"]>[0],
    record: Parameters<MunicipalAccessPort["allowsSynchronization"]>[1],
  ) {
    if (!record || record.municipalityId !== principal.municipalityId)
      return false;
    if (principal.isPlatformAdmin && principal.role === "ADMIN") return true;
    if (principal.role === "AGENTE_CAMPO" && record.userId !== principal.id)
      return false;
    const secretariatIds = record.secretariaIds ?? [];
    const unitIds = record.unidadeIds ?? [];
    return (
      secretariatIds.length > 0 &&
      unitIds.length > 0 &&
      secretariatIds.every((id) => principal.secretariaIds.includes(id)) &&
      unitIds.every((id) => principal.unidadeIds.includes(id))
    );
  }
}

/** Único composition root: seleciona adapters e cria um grafo de dependências isolado. */
export function createInMemoryDependencies(
  seed: InMemoryDependenciesSeed = {},
  options: InMemoryDependencyOptions = {},
): ApiUseCases {
  const database = options.database ?? createMockDatabase(seed.database);
  for (const entitlement of seed.moduleEntitlements ?? []) {
    const row = database.relational.findMany(
      "prefeitura_modulo",
      entitlement.municipalityId,
      { modulo_codigo: entitlement.moduleCode },
    )[0];
    if (row) {
      database.relational.update(
        "prefeitura_modulo",
        row.id,
        entitlement.municipalityId,
        {
          ativo: entitlement.active,
          modo_integracao: entitlement.integrationMode,
        },
      );
    }
  }
  const propertyRepository = new MockPropertyRepository(database);
  const territoryReader = new RelationalMockTerritoryReader(database);
  const planningCycleReader = new RelationalMockPlanningCycleWrites(database);
  const stockRepository = new RelationalMockStockRepository(database);
  const stockProductReader = stockRepository;
  const sampleRepository = new RelationalMockLaboratorySampleRepository(
    database,
  );
  const sampleReader = sampleRepository;
  const sanitationRepository = new RelationalMockSanitationRepository(database);
  const prismaInstitutionalStore = shouldUsePrismaInstitutionalIdentityStore()
    ? new PrismaInstitutionalIdentityStore()
    : undefined;
  const identityProvider: IdentityProvider = prismaInstitutionalStore
    ? new RuntimeIdentityProvider()
    : new MockIdentityProvider(database);
  const institutionalAccountStore =
    prismaInstitutionalStore ??
    new RelationalInstitutionalIdentityStore(database);
  const institutionalIdentity = new InstitutionalIdentityOperations(
    institutionalAccountStore,
    new BcryptPasswordHasher(),
    new BrevoInstitutionalEmail(),
    identityProvider,
  );
  const municipalAdminConfigurationReader = prismaInstitutionalStore
    ? new PrismaMunicipalAdminConfigurationReader()
    : undefined;
  const organizationDirectory: OrganizationDirectoryPort =
    prismaInstitutionalStore
      ? new PersistedOrganizationDirectory(
          municipalAdminConfigurationReader!,
          institutionalIdentity,
        )
      : new RelationalMockOrganizationDirectory(database);
  const domainEventBus = options.domainEventBus ?? new InMemoryDomainEventBus();
  const readCache = new ScopedReadCache();
  for (const eventName of [
    "VisitRecorded",
    "SyncBatchCompleted",
    "SampleReportIssued",
    "StockAdjusted",
    "CyclePlanned",
    "MunicipalConfigUpdated",
    "Campo.DoseMinistrada",
  ]) {
    domainEventBus.subscribe(eventName, async (event) => {
      const cycleId = String(
        event.payload.cycleId ?? event.payload.cicloId ?? "",
      );
      if (cycleId)
        await readCache.invalidateTenantCycle(event.prefeituraId, cycleId);
      else await readCache.invalidateTenant(event.prefeituraId);
    });
  }
  const stockDeduction = new EventPublishingStockDeductionAdapter(
    options.stockDeduction ?? new ConfiguredStockDeductionAdapter(database),
    domainEventBus,
  );
  const aceRepository = new InMemoryAceOperationsRepository(
    database,
    seed.ace,
    stockDeduction,
  );
  const attachmentStorage = new InMemoryAttachmentStorageAdapter();
  new RelationalOperationalWorkflowStore(database, seed.operational);
  const planningOperations = new PlanningCycleUseCases(planningCycleReader);
  const laboratoryOperations = new LaboratoryOperationsUseCases(
    sampleRepository,
  );
  const inventoryOperations = new StockOperationsUseCases(stockRepository);
  const sanitationOperations = new SanitationOperationsUseCases(
    sanitationRepository,
  );
  const taskOperations = new TaskOperations(
    new RelationalMockTaskRepository(database),
  );
  const residentPrivacyRepository = prismaInstitutionalStore
    ? new PrismaResidentPrivacyRepository()
    : new RelationalMockResidentPrivacyRepository(database);
  const residentPrivacyOperations = new ResidentPrivacyOperations(
    residentPrivacyRepository,
    decryptSensitiveField,
    residentPrivacyRepository,
  );
  const municipalAdminConfigurationOperations = prismaInstitutionalStore
    ? new MunicipalAdminConfigurationOperations(
        new PrismaMunicipalAdminConfigurationWriter(),
        residentPrivacyOperations,
        new PrismaTransactionManager(),
      )
    : undefined;
  const organizationalUnits = database.organizations.flatMap(
    (organization) =>
      organization.unidades as readonly { id: string; secretariaId: string }[],
  );

  return {
    readCache,
    domainEventBus,
    moduleEntitlementGuard: new ModuleEntitlementGuard(
      prismaInstitutionalStore ??
        new RelationalMockModuleEntitlementReader(database),
    ),
    properties: {
      get: new GetPropertyUseCase(propertyRepository),
      list: new ListPropertiesUseCase(propertyRepository),
    },
    identity: new IdentityUseCases(identityProvider, institutionalIdentity),
    loginAttempts: new ManageLoginAttemptsUseCase(
      new InMemoryLoginAttemptStore(),
    ),
    operationalReports: new GetOperationalReportSnapshotUseCase(
      new MockOperationalReportRepository(propertyRepository, aceRepository),
    ),
    resolveReportPeriod: new ResolveReportPeriodUseCase(),
    municipalAccess: prismaInstitutionalStore
      ? new PersistedAssignmentAccess()
      : new MunicipalAccessPolicy(
          (unitId) =>
            organizationalUnits.find((unit) => unit.id === unitId)
              ?.secretariaId,
        ),
    organizationDirectory,
    territoryReader,
    planningCycleReader,
    stockProductReader,
    sampleReader,
    aceOperations: new AceOperationUseCases(aceRepository, database.relational),
    attachmentStorage,
    syncOperations: new RelationalMockSyncOperationRepository(database),
    planningOperations,
    laboratoryOperations,
    inventoryOperations,
    sanitationOperations,
    taskOperations,
    residentPrivacyOperations,
    ...(prismaInstitutionalStore
      ? {
          municipalAdminConfigurationReader,
          municipalAdminConfigurationOperations,
          identityPersistenceMode: "prisma" as const,
        }
      : { identityPersistenceMode: "mock" as const }),
  };
}

export function createMockApiDependencies(seed: InMemoryDependenciesSeed = {}) {
  return createInMemoryDependencies(seed);
}

export const mockApiPlugin: ApiDependencyPlugin = {
  name: "mock-in-memory",
  createDependencies: () => createInMemoryDependencies(),
};

const moduleOwnedPorts: readonly (keyof ApiUseCases)[] = [
  "properties",
  "operationalReports",
  "resolveReportPeriod",
  "territoryReader",
  "planningCycleReader",
  "stockProductReader",
  "sampleReader",
  "aceOperations",
  "attachmentStorage",
  "syncOperations",
  "planningOperations",
  "laboratoryOperations",
  "inventoryOperations",
  "sanitationOperations",
  "taskOperations",
];

const postgresRuntimeCorePlugin: ApiDependencyPlugin = {
  name: "postgres-runtime-core",
  createDependencies: () => {
    const dependencies: Partial<ApiUseCases> = createInMemoryDependencies();
    const base = dependencies as Record<string, unknown>;
    for (const port of moduleOwnedPorts) delete base[port];
    return dependencies;
  },
};

/** No caminho integrado, só o núcleo compartilhado é base; portas de módulos vêm dos drivers Prisma. */
export function createRuntimeApiPlugins(
  environment: Partial<NodeJS.ProcessEnv> = process.env,
): readonly ApiDependencyPlugin[] {
  if (
    !hasRuntimeDatabaseConnection(environment) ||
    environment.API_DEMO_MODE === "true"
  )
    return [mockApiPlugin];

  let modes: ModuleDriverModes;
  try {
    modes = readModuleDriverModes(environment);
  } catch (error) {
    throw new ModuleDriverConfigurationError(
      error instanceof Error
        ? error.message
        : "Não foi possível validar os modos dos módulos para o runtime PostgreSQL.",
    );
  }
  const modulesNotReal = Object.entries(modes)
    .filter(([, mode]) => mode !== "real")
    .map(([module]) => module.toLocaleUpperCase("pt-BR"));
  if (modulesNotReal.length > 0) {
    throw new ModuleDriverConfigurationError(
      `Runtime PostgreSQL sem demo exige todos os módulos em modo real: ${modulesNotReal.join(", ")}.`,
    );
  }
  return [postgresRuntimeCorePlugin];
}

/** Os drivers são instalados somente quando o runtime tem banco e não está em demo. */
export function createRuntimeModuleDrivers(
  environment: Partial<NodeJS.ProcessEnv> = process.env,
): readonly ModuleDriver[] {
  if (
    !hasRuntimeDatabaseConnection(environment) ||
    environment.API_DEMO_MODE === "true"
  )
    return [];

  return [
    createTerritoriosModuleDriver(),
    createCampoModuleDriver(),
    createEstoqueModuleDriver(),
    createLaboratorioModuleDriver(),
    createGestaoModuleDriver(),
  ];
}

/** Mantém a API de composição existente, mas cada chamada recebe estado próprio. */
export function composeMockApi(): ApiUseCases {
  return composeHybridApiDependencies([mockApiPlugin]);
}

export function createApiRouteServices(
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
): ApiRouteServices {
  const {
    properties: propertyQueries,
    identity,
    loginAttempts,
    municipalAccess,
  } = dependencies;
  const identityHelpers = createIdentityRouteHelpers(
    identity,
    loginAttempts,
    municipalAccess,
  );
  const base = {
    ...dependencies,
    ...utilities,
    ...identityHelpers,
    propertyQueries,
  };
  const reports = createReportRouteHelpers(base);
  const territories = createTerritoryRouteHelpers(base);
  const fields = createFieldRouteHelpers({
    ...base,
    ...reports,
    ...territories,
  });
  return {
    ...base,
    ...reports,
    ...territories,
    ...fields,
  };
}
