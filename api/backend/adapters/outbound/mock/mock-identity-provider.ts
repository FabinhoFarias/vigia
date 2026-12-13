import crypto from "node:crypto";
import { z } from "zod";
import type {
  DemoUserCredentials,
  IdentityPrincipal,
  IdentityProvider,
  IntegrationClientCredentials,
  IssuedIdentitySession,
} from "../../../application/ports/outbound/identity-provider";
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import { createDemoLogin } from "./mock-demo-auth";
import {
  allApiPermissions,
  type ApiPermission,
  type ApiRole,
} from "../../../domain/identity/access-control";
import { JwtTokenService } from "./jwt-token-service";

const integrationClientSchema = z.object({
  clientId: z.string().min(3).max(100),
  clientSecret: z.string().min(24).max(256),
  municipalityId: z.string().min(1).max(100),
  secretariaIds: z.array(z.string().min(1)).min(1),
  unidadeIds: z.array(z.string().min(1)).min(1),
  scopes: z
    .array(
      z
        .string()
        .refine((scope) => allApiPermissions.includes(scope as ApiPermission)),
    )
    .min(1),
});

export type MockIntegrationClient = z.infer<typeof integrationClientSchema>;

export class IdentityProviderUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdentityProviderUnavailableError";
  }
}

function constantTimeSecretMatch(provided: string, expected: string) {
  const providedHash = crypto.createHash("sha256").update(provided).digest();
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

function parseConfiguredClients(
  raw: string | undefined,
  organizations: InMemoryMockDatabase["organizations"],
): MockIntegrationClient[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error(
      "API_MOCK_INTEGRATION_CLIENTS_JSON deve conter JSON válido",
    );
  }
  const parsed = z.array(integrationClientSchema).safeParse(value);
  if (!parsed.success) {
    throw new Error(
      "API_MOCK_INTEGRATION_CLIENTS_JSON contém cliente inválido",
    );
  }
  const ids = parsed.data.map((client) => client.clientId);
  if (new Set(ids).size !== ids.length) {
    throw new Error(
      "API_MOCK_INTEGRATION_CLIENTS_JSON contém clientId duplicado",
    );
  }
  for (const client of parsed.data) {
    const municipality = organizations.find(
      (organization) => organization.municipalityId === client.municipalityId,
    );
    const secretaries = new Set<string>(
      municipality?.secretarias.map((item) => item.id),
    );
    const units = new Map<string, string>(
      municipality?.unidades.map((item) => [item.id, item.secretariaId]) ?? [],
    );
    if (
      !municipality ||
      client.secretariaIds.some((id) => !secretaries.has(id)) ||
      client.unidadeIds.some(
        (id) =>
          !units.has(id) || !client.secretariaIds.includes(units.get(id)!),
      )
    ) {
      throw new Error(
        `Cliente ${client.clientId} tem escopo organizacional inválido para a prefeitura configurada`,
      );
    }
  }
  return parsed.data;
}

/**
 * Adaptador de identidade em memória para desenvolvimento e demonstração.
 * A porta segue na camada de aplicação; a composição pode substituir este
 * adaptador por OIDC ou outro provedor sem alterar as rotas HTTP.
 */
export class MockIdentityProvider implements IdentityProvider {
  private readonly integrationClients: MockIntegrationClient[];
  private readonly tokens: JwtTokenService;

  constructor(
    private readonly database: InMemoryMockDatabase,
    clients = parseConfiguredClients(
      process.env.API_MOCK_INTEGRATION_CLIENTS_JSON,
      database.organizations,
    ),
  ) {
    this.integrationClients = clients;
    this.tokens = new JwtTokenService();
  }

  async authenticateDemoUser(
    credentials: DemoUserCredentials,
  ): Promise<IssuedIdentitySession | null> {
    const result = createDemoLogin(
      credentials.email,
      credentials.password,
      credentials.role,
      credentials.clientType,
      this.tokens,
      (municipalityId, userId) =>
        this.database.userScopes[municipalityId]?.[userId] ?? {
          secretariaIds: [],
          unidadeIds: [],
        },
    );
    if (!result.ok) {
      if (result.status === 503) {
        throw new IdentityProviderUnavailableError(result.message);
      }
      return null;
    }
    return {
      principal: result.user,
      accessToken: result.token,
      tokenType: "Bearer",
      expiresIn: credentials.clientType === "MOBILE" ? 900 : 1800,
    };
  }

  async switchDemoUserRole(
    principal: IdentityPrincipal,
    role: string,
  ): Promise<IssuedIdentitySession | null> {
    if (principal.clientType !== "WEB") return null;
    const result = createDemoLogin(
      principal.email,
      process.env.SENHA_DEMO ?? "vigia-demo-local",
      role,
      "WEB",
      this.tokens,
      (municipalityId, userId) =>
        this.database.userScopes[municipalityId]?.[userId] ?? {
          secretariaIds: [],
          unidadeIds: [],
        },
    );
    if (!result.ok) {
      if (result.status === 503) {
        throw new IdentityProviderUnavailableError(result.message);
      }
      return null;
    }
    return {
      principal: result.user,
      accessToken: result.token,
      tokenType: "Bearer",
      expiresIn: 1800,
    };
  }

  async authenticateIntegrationClient(
    credentials: IntegrationClientCredentials,
  ): Promise<IssuedIdentitySession | null> {
    if (
      process.env.NODE_ENV === "production" &&
      process.env.API_DEMO_MODE !== "true"
    ) {
      throw new IdentityProviderUnavailableError(
        "Autenticação mockada de integrações está desabilitada em produção",
      );
    }
    const client = this.integrationClients.find(
      (candidate) => candidate.clientId === credentials.clientId,
    );
    if (
      !client ||
      !constantTimeSecretMatch(credentials.clientSecret, client.clientSecret)
    ) {
      return null;
    }

    const principal: IdentityPrincipal = {
      id: `integration:${client.clientId}`,
      email: `${client.clientId}@clients.vigia.invalid`,
      role: "INTEGRATION",
      municipalityId: client.municipalityId,
      secretariaIds: [...client.secretariaIds],
      unidadeIds: [...client.unidadeIds],
      clientType: "INTEGRATION",
      scopes: [...client.scopes],
      clientId: client.clientId,
      tokenId: crypto.randomUUID(),
    };
    const expiresIn = 900;
    const accessToken = this.tokens.signToken(
      { ...principal, role: "INTEGRATION" as ApiRole },
      expiresIn,
    );
    return { principal, accessToken, tokenType: "Bearer", expiresIn };
  }

  async verifyAccessToken(token: string): Promise<IdentityPrincipal | null> {
    return this.tokens.verifyToken(token);
  }

  async revokeAccessToken(token: string): Promise<boolean> {
    return this.tokens.revokeToken(token);
  }
}
