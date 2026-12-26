import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { allowsDemoFallbacks } from "../../domain/runtime-mode";
import type { IdentityPrincipal } from "../../application/ports/identity-provider";
import {
  allApiPermissions,
  permissions,
  type ApiPermission,
  type ApiRole,
} from "../../domain/identity/access-control";

export type AuthenticatedUser = IdentityPrincipal & { role: ApiRole };
type TokenPrincipal = Omit<AuthenticatedUser, "clientType" | "scopes"> &
  Partial<
    Pick<AuthenticatedUser, "clientType" | "scopes" | "clientId" | "tokenId">
  >;
const permissionSet = new Set<ApiPermission>(allApiPermissions);

/** Serviço JWT instanciável; revogações pertencem à instância do provedor. */
export class JwtTokenService {
  private readonly secret: string;
  private readonly revokedTokens = new Map<string, number>();
  private lastRevocationPruneAt = 0;

  constructor(secret = process.env.API_JWT_SECRET) {
    const isNextProductionBuild =
      process.env.NEXT_PHASE === "phase-production-build";
    if (secret && Buffer.byteLength(secret, "utf8") < 32) {
      throw new Error("API_JWT_SECRET deve ter pelo menos 32 bytes.");
    }
    const fallbackAllowed = allowsDemoFallbacks() || isNextProductionBuild;
    if (!secret && !fallbackAllowed)
      throw new Error(
        "API_JWT_SECRET deve estar configurada; fallback aleatório só é permitido em teste ou demo local explícita.",
      );
    this.secret = secret ?? crypto.randomBytes(32).toString("hex");
  }

  signToken(user: TokenPrincipal, expiresInSeconds = 1800) {
    const tokenId = user.tokenId ?? crypto.randomUUID();
    const scopes = user.scopes ?? [...permissions[user.role]];
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        clientType: user.clientType ?? "WEB",
        scopes,
        clientId: user.clientId,
        platformId: user.platformId,
        municipalityId: user.municipalityId,
        secretariaIds: user.secretariaIds,
        unidadeIds: user.unidadeIds,
        authType: user.authType ?? "DEMO",
        mustChangePassword: user.mustChangePassword ?? false,
        authVersion: user.authVersion,
        isPlatformAdmin: user.isPlatformAdmin ?? false,
        credentialMunicipalityId: user.credentialMunicipalityId,
        jti: tokenId,
      },
      this.secret,
      {
        algorithm: "HS256",
        expiresIn: expiresInSeconds,
        issuer: "vigia-plus-api",
        audience: "vigia-plus-frontends",
      },
    );
  }

  verifyToken(token: string): AuthenticatedUser | null {
    try {
      const payload = jwt.verify(token, this.secret, {
        algorithms: ["HS256"],
        issuer: "vigia-plus-api",
        audience: "vigia-plus-frontends",
      }) as jwt.JwtPayload;
      const now = Date.now();
      if (now - this.lastRevocationPruneAt > 60_000) {
        for (const [id, expiration] of this.revokedTokens)
          if (expiration <= now) this.revokedTokens.delete(id);
        this.lastRevocationPruneAt = now;
      }
      if (
        typeof payload.sub !== "string" ||
        typeof payload.email !== "string" ||
        typeof payload.role !== "string" ||
        !Object.hasOwn(permissions, payload.role) ||
        typeof payload.jti !== "string" ||
        this.revokedTokens.has(payload.jti) ||
        typeof payload.clientType !== "string" ||
        !["WEB", "MOBILE", "INTEGRATION"].includes(payload.clientType) ||
        !Array.isArray(payload.scopes) ||
        !payload.scopes.every(
          (scope: unknown) =>
            typeof scope === "string" &&
            permissionSet.has(scope as ApiPermission),
        ) ||
        typeof payload.municipalityId !== "string" ||
        !payload.municipalityId ||
        typeof payload.platformId !== "string" ||
        !payload.platformId ||
        !Array.isArray(payload.secretariaIds) ||
        !payload.secretariaIds.every((id) => typeof id === "string") ||
        !Array.isArray(payload.unidadeIds) ||
        !payload.unidadeIds.every((id) => typeof id === "string")
      )
        return null;
      return {
        id: payload.sub,
        email: payload.email,
        role: payload.role as ApiRole,
        platformId: payload.platformId,
        clientType: payload.clientType as IdentityPrincipal["clientType"],
        scopes: payload.scopes as ApiPermission[],
        clientId:
          typeof payload.clientId === "string" ? payload.clientId : undefined,
        tokenId: payload.jti,
        municipalityId: payload.municipalityId,
        secretariaIds: payload.secretariaIds as string[],
        unidadeIds: payload.unidadeIds as string[],
        authType:
          payload.authType === "LOCAL" || payload.authType === "INTEGRATION"
            ? payload.authType
            : "DEMO",
        mustChangePassword: payload.mustChangePassword === true,
        authVersion:
          Number.isInteger(payload.authVersion) && payload.authVersion > 0
            ? payload.authVersion
            : undefined,
        isPlatformAdmin: payload.isPlatformAdmin === true,
        credentialMunicipalityId:
          typeof payload.credentialMunicipalityId === "string"
            ? payload.credentialMunicipalityId
            : undefined,
      };
    } catch {
      return null;
    }
  }

  revokeToken(token: string) {
    const user = this.verifyToken(token);
    if (!user?.tokenId) return false;
    const decoded = jwt.decode(token) as jwt.JwtPayload | null;
    if (!decoded || typeof decoded.exp !== "number") return false;
    this.revokedTokens.set(user.tokenId, decoded.exp * 1000);
    return true;
  }
}
