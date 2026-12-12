import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import type { IdentityPrincipal } from "../../../application/ports/outbound/identity-provider";
import {
  allApiPermissions,
  permissions,
  type ApiPermission,
  type ApiRole,
} from "../../../domain/identity/access-control";

export type AuthenticatedUser = IdentityPrincipal & { role: ApiRole };
type TokenPrincipal = Omit<AuthenticatedUser, "clientType" | "scopes"> &
  Partial<
    Pick<AuthenticatedUser, "clientType" | "scopes" | "clientId" | "tokenId">
  >;

const configuredSecret = process.env.API_JWT_SECRET;
const isNextProductionBuild =
  process.env.NEXT_PHASE === "phase-production-build";
if (
  process.env.NODE_ENV === "production" &&
  !isNextProductionBuild &&
  (!configuredSecret || configuredSecret.length < 32)
) {
  throw new Error(
    "API_JWT_SECRET deve ter pelo menos 32 caracteres em produção",
  );
}
const secret = configuredSecret ?? crypto.randomBytes(32).toString("hex");
const permissionSet = new Set<ApiPermission>(allApiPermissions);
const revokedTokens = new Map<string, number>();
let lastRevocationPruneAt = 0;

/** Emissor demonstrativo de JWT; trocar por OIDC sem alterar as portas. */
export function signToken(user: TokenPrincipal, expiresInSeconds = 1800) {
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
      municipalityId: user.municipalityId,
      secretariaIds: user.secretariaIds,
      unidadeIds: user.unidadeIds,
      jti: tokenId,
    },
    secret,
    {
      algorithm: "HS256",
      expiresIn: expiresInSeconds,
      issuer: "vigia-plus-api",
      audience: "vigia-plus-frontends",
    },
  );
}

export function verifyToken(token: string): AuthenticatedUser | null {
  try {
    const payload = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      issuer: "vigia-plus-api",
      audience: "vigia-plus-frontends",
    }) as jwt.JwtPayload;
    const now = Date.now();
    if (now - lastRevocationPruneAt > 60_000) {
      for (const [id, expiration] of revokedTokens) {
        if (expiration <= now) revokedTokens.delete(id);
      }
      lastRevocationPruneAt = now;
    }
    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.role !== "string" ||
      !Object.hasOwn(permissions, payload.role) ||
      typeof payload.jti !== "string" ||
      revokedTokens.has(payload.jti) ||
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
      clientType: payload.clientType as IdentityPrincipal["clientType"],
      scopes: payload.scopes as ApiPermission[],
      clientId:
        typeof payload.clientId === "string" ? payload.clientId : undefined,
      tokenId: payload.jti,
      municipalityId: payload.municipalityId,
      secretariaIds: payload.secretariaIds as string[],
      unidadeIds: payload.unidadeIds as string[],
    };
  } catch {
    return null;
  }
}

export function revokeToken(token: string) {
  const user = verifyToken(token);
  if (!user?.tokenId) return false;
  const decoded = jwt.decode(token) as jwt.JwtPayload | null;
  if (!decoded || typeof decoded.exp !== "number") return false;
  revokedTokens.set(user.tokenId, decoded.exp * 1000);
  return true;
}
