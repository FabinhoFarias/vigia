import crypto from "node:crypto";
import {
  hasPermission,
  permissionsForRole,
  type ApiRole,
} from "../../domain/identity/access-control";
import type { AuthenticatedUser, JwtTokenService } from "./jwt-token-service";

const MOCK_MUNICIPALITY_ID = "lagoa-de-itaenga";

type DemoRole = Exclude<ApiRole, "INTEGRATION">;

const roles: DemoRole[] = [
  "ADMIN",
  "GESTOR",
  "AGENTE_CAMPO",
  "LABORATORISTA",
  "DIGITADOR",
  "EPIDEMIOLOGISTA",
  "PROFISSIONAL_APS",
];

export type DemoLoginResult =
  | { ok: true; user: AuthenticatedUser; token: string }
  | { ok: false; status: 401 | 503; message: string };

function passwordsMatch(provided: string, expected: string) {
  const providedDigest = crypto.createHash("sha256").update(provided).digest();
  const expectedDigest = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

export function createDemoLogin(
  email: string,
  password: string,
  roleValue: string,
  clientType: "WEB" | "MOBILE" = "WEB",
  tokens: JwtTokenService,
  organizationScopeForUser: (
    municipalityId: string,
    userId: string,
  ) => { secretariaIds: string[]; unidadeIds: string[] },
): DemoLoginResult {
  if (process.env.NODE_ENV !== "test" && process.env.API_DEMO_MODE !== "true") {
    return {
      ok: false,
      status: 503,
      message:
        "Login mockado desabilitado; habilite API_DEMO_MODE explicitamente para demonstração.",
    };
  }

  const configuredPassword = process.env.SENHA_DEMO;
  if (
    process.env.NODE_ENV === "production" &&
    (!configuredPassword || configuredPassword.length < 8)
  ) {
    return {
      ok: false,
      status: 503,
      message: "A senha de demonstração precisa ter ao menos 8 caracteres",
    };
  }

  const role = roles.find((candidate) => candidate === roleValue);
  const expectedPassword = configuredPassword ?? "vigia-demo-local";
  if (
    !role ||
    !hasPermission(role, "territory:read") ||
    !passwordsMatch(password, expectedPassword)
  ) {
    return { ok: false, status: 401, message: "Credenciais inválidas" };
  }

  const municipalityId = email.endsWith("@recife.vigia.local")
    ? "recife"
    : MOCK_MUNICIPALITY_ID;
  const lagoaIds: Record<DemoRole, string> = {
    ADMIN: "u-1",
    GESTOR: "u-2",
    AGENTE_CAMPO: "u-4",
    LABORATORISTA: "u-6",
    DIGITADOR: "u-7",
    EPIDEMIOLOGISTA: "u-3",
    PROFISSIONAL_APS: "u-9",
  };
  const recifeIds: Record<DemoRole, string> = {
    ADMIN: "recife-admin",
    GESTOR: "recife-gestor",
    AGENTE_CAMPO: "recife-u-4",
    LABORATORISTA: "recife-lab",
    DIGITADOR: "recife-digitador",
    EPIDEMIOLOGISTA: "recife-epi",
    PROFISSIONAL_APS: "recife-aps",
  };
  const id = municipalityId === "recife" ? recifeIds[role] : lagoaIds[role];
  const user: AuthenticatedUser = {
    id,
    email,
    role,
    platformId:
      municipalityId === "recife"
        ? "plataforma-parceira-demo"
        : "plataforma-vigia",
    municipalityId,
    clientType,
    scopes: permissionsForRole(role),
    ...organizationScopeForUser(municipalityId, id),
  };
  return {
    ok: true,
    user,
    token: tokens.signToken(user, clientType === "MOBILE" ? 900 : 1800),
  };
}
