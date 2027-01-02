import type { Express } from "express";
import { z } from "zod";
import type { ApiUseCases } from "../../hosts/api-use-cases";
import type { ApiRouteServices, RouteUtilities } from "../../http-contracts";
import { createApiRouteServices } from "../../hosts/http-services";
import { auditIdentityEvent } from "../../core/adapters/http/request-audit";
import { loginClientKeyFromAddress } from "../../core/adapters/http/client-key";

export function registerPublicAuthRoutes(
  app: Express,
  context: ApiRouteServices,
) {
  const { demoUserLogin, identity, loginAttempts } = context;
  app.post("/v1/auth/login", (request, response) =>
    demoUserLogin(request, response, "WEB"),
  );

  app.post("/v1/auth/mobile/login", (request, response) =>
    demoUserLogin(request, response, "MOBILE"),
  );

  app.post("/v1/auth/token", async (request, response) => {
    const input = z
      .object({
        grant_type: z.literal("client_credentials"),
        client_id: z.string().min(3).max(100),
        client_secret: z.string().min(1).max(256),
      })
      .safeParse(request.body);
    if (!input.success) {
      await loginAttempts.recordFailure(loginClientKeyFromAddress(request.ip));
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType: "INTEGRATION",
        reason: "invalid_request",
        httpStatus: 400,
      });
      return response
        .status(400)
        .json({ error: "Credenciais de integração inválidas" });
    }
    let session;
    try {
      session = await identity.authenticateIntegrationClient({
        clientId: input.data.client_id,
        clientSecret: input.data.client_secret,
      });
    } catch {
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType: "INTEGRATION",
        reason: "provider_unavailable",
        httpStatus: 503,
      });
      return response
        .status(503)
        .json({ error: "Provedor de identidade indisponível" });
    }
    if (!session) {
      await loginAttempts.recordFailure(loginClientKeyFromAddress(request.ip));
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType: "INTEGRATION",
        reason: "invalid_credentials",
      });
      return response
        .status(401)
        .json({ error: "Credenciais de integração inválidas" });
    }
    await loginAttempts.clear(loginClientKeyFromAddress(request.ip));
    auditIdentityEvent(request, "identity_token_issued", {
      outcome: "success",
      clientType: "INTEGRATION",
      clientId: session.principal.clientId,
      municipalityId: session.principal.municipalityId,
      actorId: session.principal.id,
    });
    response.setHeader("Cache-Control", "no-store");
    return response.json({
      access_token: session.accessToken,
      token_type: session.tokenType,
      expires_in: session.expiresIn,
      scope: session.principal.scopes.join(" "),
      municipality_id: session.principal.municipalityId,
    });
  });
}

export function registerRoleSwitchRoute(
  app: Express,
  context: ApiRouteServices,
) {
  const { identity } = context;
  app.post("/v1/auth/switch-role", async (request, response) => {
    const input = z
      .object({
        role: z.enum([
          "ADMIN",
          "GESTOR",
          "AGENTE_CAMPO",
          "LABORATORISTA",
          "DIGITADOR",
          "EPIDEMIOLOGISTA",
          "PROFISSIONAL_APS",
        ]),
      })
      .safeParse(request.body);
    if (!input.success) {
      return response.status(400).json({ error: "Perfil inválido" });
    }
    if (request.user?.clientType !== "WEB") {
      return response.status(403).json({
        error: "A troca de perfil demonstrativo está disponível apenas na web",
      });
    }
    const session = await identity.switchDemoUserRole(
      request.user,
      input.data.role,
    );
    if (!session) {
      return response.status(403).json({ error: "Perfil indisponível" });
    }
    if (request.accessToken) {
      await identity.revokeAccessToken(request.accessToken);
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
  });
}

export function registerMunicipalAuthRoutes(
  app: Express,
  context: ApiRouteServices,
) {
  const { identity } = context;
  app.post(
    "/v1/:municipalityId/auth/first-access/password",
    async (request, response) => {
      const input = z
        .object({
          currentPassword: z.string().min(8).max(256),
          newPassword: z.string().min(12).max(256),
        })
        .safeParse(request.body);
      if (!input.success || !request.user?.mustChangePassword) {
        auditIdentityEvent(request, "identity_login_failed", {
          outcome: "denied",
          clientType: request.user?.clientType,
          municipalityId: request.user?.municipalityId,
          actorId: request.user?.id,
          reason: "invalid_request",
          httpStatus: 400,
        });
        return response.status(400).json({ error: "Troca de senha inválida." });
      }
      const session = await identity.changeFirstAccessPassword({
        principal: request.user,
        ...input.data,
      });
      if (!session) {
        auditIdentityEvent(request, "identity_login_failed", {
          outcome: "denied",
          clientType: request.user.clientType,
          municipalityId: request.user.municipalityId,
          actorId: request.user.id,
          reason: "invalid_credentials",
          httpStatus: 400,
        });
        return response.status(400).json({
          error: "A senha temporária não confere ou não pode ser alterada.",
        });
      }
      auditIdentityEvent(request, "identity_first_access_password_changed", {
        outcome: "success",
        clientType: session.principal.clientType,
        municipalityId: session.principal.municipalityId,
        actorId: session.principal.id,
      });
      if (request.accessToken)
        await identity.revokeAccessToken(request.accessToken);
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
    },
  );

  app.patch("/v1/:municipalityId/auth/profile", async (request, response) => {
    const input = z
      .object({
        name: z.string().trim().min(2).max(120),
        currentPassword: z.string().min(8).max(256).optional(),
        newPassword: z.string().min(12).max(256).optional(),
        avatarReference: z.string().max(2048).url().nullable().optional(),
      })
      .strict()
      .safeParse(request.body);
    if (!input.success)
      return response.status(400).json({ error: "Dados de perfil inválidos." });
    const principal = request.user;
    if (!principal || principal.authType !== "LOCAL")
      return response
        .status(403)
        .json({ error: "Perfil institucional necessário." });

    try {
      const updated = await identity.updateOwnInstitutionalProfile(
        principal,
        input.data,
      );
      if (request.accessToken)
        await identity.revokeAccessToken(request.accessToken);
      response.cookie("vigia_access_token", updated.session.accessToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: updated.session.expiresIn * 1000,
        path: "/",
      });
      response.setHeader("Cache-Control", "no-store");
      return response.json({
        data: {
          user: {
            ...updated.session.principal,
            name: updated.name,
            avatarReference: updated.avatarReference,
          },
          expiresIn: updated.session.expiresIn,
        },
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const knownErrors: Record<string, { status: number; message: string }> = {
        INSTITUTIONAL_PROFILE_INVALID_INPUT: {
          status: 400,
          message: "Confira o nome e os campos de senha.",
        },
        INSTITUTIONAL_AVATAR_REFERENCE_INVALID: {
          status: 400,
          message: "Informe uma referência HTTPS válida para a foto.",
        },
        INSTITUTIONAL_PROFILE_CURRENT_PASSWORD_INVALID: {
          status: 400,
          message: "A senha atual não confere.",
        },
        INSTITUTIONAL_PROFILE_FIRST_ACCESS_REQUIRED: {
          status: 403,
          message: "Conclua a troca obrigatória de senha primeiro.",
        },
        INSTITUTIONAL_PROFILE_FORBIDDEN: {
          status: 403,
          message: "Este perfil não pode editar uma conta institucional.",
        },
        INSTITUTIONAL_ACCOUNT_NOT_FOUND: {
          status: 404,
          message: "Conta institucional não encontrada.",
        },
        INSTITUTIONAL_AVATAR_REFERENCE_UNSUPPORTED: {
          status: 501,
          message: "A edição de foto ainda não está disponível.",
        },
      };
      const failure = knownErrors[code];
      if (!failure) throw error;
      return response.status(failure.status).json({ error: failure.message });
    }
  });

  app.get("/v1/:municipalityId/auth/me", async (request, response) => {
    const principal = request.user;
    if (!principal)
      return response.status(401).json({ error: "Sessão ausente." });
    if (principal.authType !== "LOCAL")
      return response.json({ data: principal });
    const profile = await identity.getOwnInstitutionalProfile(principal);
    response.setHeader("Cache-Control", "private, no-store, max-age=0");
    return response.json({ data: { ...principal, ...profile } });
  });

  app.post("/v1/:municipalityId/auth/logout", async (request, response) => {
    if (request.user?.authType === "LOCAL") {
      await identity.revokeInstitutionalSession(request.user);
    } else if (request.accessToken) {
      await identity.revokeAccessToken(request.accessToken);
    }
    response.clearCookie("vigia_access_token", { path: "/" });
    return response.status(204).send();
  });
}

export function registerPublicIdentityModule(
  app: Express,
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
) {
  registerPublicAuthRoutes(
    app,
    createApiRouteServices(dependencies, utilities),
  );
}

export function registerDemoRoleSwitchModule(
  app: Express,
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
) {
  registerRoleSwitchRoute(app, createApiRouteServices(dependencies, utilities));
}

export function registerMunicipalIdentityModule(
  app: Express,
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
) {
  registerMunicipalAuthRoutes(
    app,
    createApiRouteServices(dependencies, utilities),
  );
}
