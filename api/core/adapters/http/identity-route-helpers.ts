import type { Request, Response } from "express";
import { z } from "zod";
import { auditIdentityEvent } from "./request-audit";
import { loginClientKeyFromAddress } from "./client-key";
import type { IdentityOperationsPort } from "../../application/ports/identity-operations";
import type { LoginAttemptOperationsPort } from "../../application/ports/login-attempts";
import type {
  MunicipalAccessPort,
  MunicipalSynchronizationScope,
} from "../../application/ports/municipal-access";
import { allowsDemoFallbacks } from "../../domain/runtime-mode";
import { PersistenceError } from "../../domain/persistence-error";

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
        httpStatus: 400,
      });
      return response.status(400).json({ error: "Credenciais inválidas" });
    }
    let session;
    const instanceHost =
      request.header("x-vigia-instance-host") ?? request.header("host");
    if (
      !instanceHost &&
      process.env.DATABASE_URL &&
      process.env.NODE_ENV !== "test" &&
      process.env.E2E_LOCAL_TESTS !== "true"
    ) {
      await loginAttempts.recordFailure(clientKey);
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType,
        reason: "instance_host_missing",
        httpStatus: 401,
      });
      return response.status(401).json({ error: "Credenciais inválidas" });
    }
    try {
      if (instanceHost) {
        session = await identity.authenticateInstitutionalUserByHost({
          host: instanceHost,
          email: input.data.email,
          password: input.data.password,
          clientType,
        });
        // Host resolution is authoritative for institutional credentials. A
        // demo login is retained only in explicit local/test demo mode.
        if (
          !session &&
          input.data.role &&
          allowsDemoFallbacks() &&
          (!process.env.DATABASE_URL ||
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
        (!process.env.DATABASE_URL ||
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
        reason: "invalid_credentials",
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
