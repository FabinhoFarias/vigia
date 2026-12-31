import type { Request, Response } from "express";
import { z } from "zod";
import { auditIdentityEvent } from "./request-audit";
import { loginClientKeyFromAddress } from "./client-key";
import type { IdentityOperationsPort } from "../../application/ports/identity-operations";
import type { InstitutionalAuthFailureReason } from "../../application/ports/institutional-identity-store";
import type { LoginAttemptOperationsPort } from "../../application/ports/login-attempts";
import type {
  MunicipalAccessPort,
  MunicipalSynchronizationScope,
} from "../../application/ports/municipal-access";
import { allowsDemoFallbacks } from "../../domain/runtime-mode";
import { PersistenceError } from "../../domain/persistence-error";

const tlsFailureCodes = new Set([
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "CERT_HAS_EXPIRED",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);
const connectionFailureCodes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EHOSTUNREACH",
]);

/** Classifica falhas sem incluir mensagens, URLs, hosts ou dados do driver. */
export function identityProviderDiagnosticCode(error: unknown) {
  const visited = new Set<unknown>();
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current && !visited.has(current); depth++) {
    visited.add(current);
    if (current instanceof PersistenceError) return current.code;
    if (typeof current !== "object") break;
    const details = current as {
      code?: unknown;
      sqlState?: unknown;
      cause?: unknown;
    };
    const code =
      typeof details.code === "string" ? details.code.toUpperCase() : "";
    const sqlState =
      typeof details.sqlState === "string" ? details.sqlState : code;
    if (tlsFailureCodes.has(code)) return "IDENTITY_DATABASE_TLS_CERTIFICATE";
    if (connectionFailureCodes.has(code))
      return "IDENTITY_DATABASE_CONNECTION_FAILED";
    if (sqlState === "42501") return "IDENTITY_DATABASE_RLS_PERMISSION";
    if (["42P01", "42703", "3F000", "P2021", "P2022"].includes(sqlState))
      return "IDENTITY_DATABASE_SCHEMA_MISMATCH";
    if (["28P01", "28000"].includes(sqlState))
      return "IDENTITY_DATABASE_AUTHENTICATION_FAILED";
    if (code.startsWith("PERSISTENCE_")) return code;
    current = details.cause;
  }
  return error instanceof Error ? error.name : "UNCLASSIFIED";
}

function hasConfiguredDatabase() {
  return Boolean(
    process.env.POSTGRES_PRISMA_URL ||
      process.env.POSTGRES_URL ||
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL_NON_POOLING,
  );
}

export function createIdentityRouteHelpers(
  identity: IdentityOperationsPort,
  loginAttempts: LoginAttemptOperationsPort,
  municipalAccess: MunicipalAccessPort,
) {
  const demoUserLogin = async (
    request: Request,
    response: Response,
    clientType: "WEB" | "MOBILE",
  ) => {
    const input = z
      .object({
        email: z.string().email(),
        password: z.string().min(8),
        role: z.string().optional(),
      })
      .strict()
      .safeParse(request.body);
    const clientKey = loginClientKeyFromAddress(request.ip);
    if (!input.success) {
      await loginAttempts.recordFailure(clientKey);
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType,
        reason: "invalid_request",
        diagnosticCode: "LOGIN_INPUT_INVALID",
        httpStatus: 400,
      });
      return response.status(400).json({ error: "Credenciais inválidas" });
    }
    let session: Awaited<
      ReturnType<IdentityOperationsPort["authenticateDemoUser"]>
    > = null;
    let failureReason: InstitutionalAuthFailureReason | null = null;
    const instanceHost =
      request.header("x-vigia-instance-host") ?? request.header("host");
    if (
      !instanceHost &&
      hasConfiguredDatabase() &&
      process.env.NODE_ENV !== "test" &&
      process.env.E2E_LOCAL_TESTS !== "true"
    ) {
      await loginAttempts.recordFailure(clientKey);
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType,
        reason: "instance_host_missing",
        diagnosticCode: "INSTANCE_HOST_HEADER_MISSING",
        httpStatus: 401,
      });
      return response.status(401).json({ error: "Credenciais inválidas" });
    }
    try {
      if (instanceHost) {
        const attempt = await identity.authenticateInstitutionalUserByHost({
          host: instanceHost,
          email: input.data.email,
          password: input.data.password,
          clientType,
        });
        session = attempt.session;
        failureReason = attempt.failureReason;
        // Host resolution is authoritative for institutional credentials. A
        // demo login is retained only in explicit local/test demo mode.
        if (
          !session &&
          input.data.role &&
          allowsDemoFallbacks() &&
          (!hasConfiguredDatabase() ||
            process.env.E2E_LOCAL_TESTS === "true" ||
            process.env.NODE_ENV === "test")
        )
          session = await identity.authenticateDemoUser({
            email: input.data.email,
            password: input.data.password,
            role: input.data.role,
            clientType,
          });
      } else if (
        input.data.role &&
        allowsDemoFallbacks() &&
        (!hasConfiguredDatabase() ||
          process.env.E2E_LOCAL_TESTS === "true" ||
          process.env.NODE_ENV === "test")
      ) {
        session = await identity.authenticateDemoUser({
          email: input.data.email,
          password: input.data.password,
          role: input.data.role,
          clientType,
        });
      } else {
        session = null;
      }
    } catch (error) {
      const tenantResolutionFailure =
        error instanceof PersistenceError &&
        ["PERSISTENCE_NOT_FOUND", "PERSISTENCE_UNIQUE_CONFLICT"].includes(
          error.code,
        );
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType,
        reason: tenantResolutionFailure
          ? "instance_host_unresolved"
          : "provider_unavailable",
        diagnosticCode: identityProviderDiagnosticCode(error),
        httpStatus: tenantResolutionFailure ? 401 : 503,
      });
      return tenantResolutionFailure
        ? response.status(401).json({ error: "Credenciais inválidas" })
        : response
            .status(503)
            .json({ error: "Provedor de identidade indisponível" });
    }
    if (!session) {
      await loginAttempts.recordFailure(clientKey);
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType,
        reason: failureReason ?? "tenant_account_not_found",
        diagnosticCode: "INSTITUTIONAL_AUTH_REJECTED",
      });
      return response.status(401).json({ error: "Credenciais inválidas" });
    }
    await loginAttempts.clear(clientKey);
    auditIdentityEvent(request, "identity_login_succeeded", {
      outcome: "success",
      clientType,
      municipalityId: session.principal.municipalityId,
      actorId: session.principal.id,
    });
    if (clientType === "MOBILE") {
      response.setHeader("Cache-Control", "no-store");
      return response.json({
        access_token: session.accessToken,
        token_type: session.tokenType,
        expires_in: session.expiresIn,
        scope: session.principal.scopes.join(" "),
        municipality_id: session.principal.municipalityId,
      });
    }
    response.cookie("vigia_access_token", session.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: session.expiresIn * 1000,
      path: "/",
    });
    response.setHeader("Cache-Control", "no-store");
    return response.json({
      data: { user: session.principal, expiresIn: session.expiresIn },
    });
  };
  function resourceInScope(
    request: Request,
    resource: {
      municipalityId?: string;
      secretariaId?: string;
      unidadeId?: string;
    },
  ) {
    return municipalAccess.allowsResource(request.user!, resource);
  }

  function userInScope(
    request: Request,
    target: {
      id: string;
      municipalityId: string;
      secretariaId?: string;
      unidadeIds?: string[];
    },
  ) {
    return municipalAccess.allowsUser(request.user!, target);
  }

  function synchronizationInScope(
    request: Request,
    record: MunicipalSynchronizationScope | null,
  ) {
    return municipalAccess.allowsSynchronization(request.user!, record);
  }

  return {
    demoUserLogin,
    resourceInScope,
    userInScope,
    synchronizationInScope,
  };
}
