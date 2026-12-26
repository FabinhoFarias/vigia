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

  app.get("/v1/:municipalityId/auth/me", (request, response) =>
    response.json({ data: request.user }),
  );

  app.post("/v1/:municipalityId/auth/logout", async (request, response) => {
    if (request.accessToken) {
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
