import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import type { ApiRouteServices } from "../../../http-contracts";
import { resolveReadCacheTtlMs } from "../cache/scoped-read-cache";

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function buildReadCacheKey(input: {
  scope: {
    tenantId: string;
    cycleId?: string;
    role: string;
    visibilityScope: string;
    policyVersion: string;
    host?: string;
  };
  resource: string;
  query: unknown;
}) {
  const queryHash = createHash("sha256")
    .update(stable(input.query))
    .digest("hex");
  return [
    input.scope.tenantId,
    input.scope.cycleId ?? "sem-ciclo",
    input.scope.role,
    input.scope.visibilityScope,
    input.scope.policyVersion,
    input.scope.host ?? "sem-host",
    input.resource,
    queryHash,
  ]
    .map((part) => encodeURIComponent(part))
    .join(":");
}

export async function cachedJson<T>(input: {
  context: Pick<ApiRouteServices, "readCache" | "planningCycleReader">;
  request: Request;
  response: Response;
  resource: string;
  cycleId?: string;
  policySignature?: string;
  load: () => Promise<T> | T;
}): Promise<Response> {
  const {
    context,
    request,
    response,
    resource,
    cycleId,
    policySignature,
    load,
  } = input;
  const actor = request.user!;
  const scope = {
    tenantId: actor.municipalityId,
    cycleId,
    role: actor.role,
    visibilityScope: `${actor.id}:${stable(actor.secretariaIds)}:${stable(actor.unidadeIds)}`,
    policyVersion: policySignature
      ? createHash("sha256").update(policySignature).digest("hex")
      : "sem-politica",
    host: normalizeRequestHost(
      request.header("x-vigia-instance-host") ?? request.header("host") ?? "",
    ),
  };
  const key = buildReadCacheKey({ scope, resource, query: request.query });
  const vary = new Set(
    String(response.getHeader("Vary") ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
  for (const header of [
    "Authorization",
    "Cookie",
    "Host",
    "X-Vigia-Instance-Host",
  ])
    vary.add(header);
  response.setHeader("Vary", [...vary].join(", "));
  const cache = context.readCache;
  const hit = await cache?.get<T>(key);
  if (hit !== undefined) {
    response.setHeader("X-Cache", "HIT");
    return response.json({ data: hit });
  }
  const value = await load();
  const cycles = cycleId
    ? await context.planningCycleReader?.listCycles(actor.municipalityId)
    : undefined;
  const cycle = cycles?.find((item) => item.id === cycleId);
  const ttl = resolveReadCacheTtlMs(cycle?.status === "ENCERRADO");
  await cache?.set(key, value, scope, ttl);
  response.setHeader("X-Cache", "MISS");
  return response.json({ data: value });
}

function normalizeRequestHost(value: string) {
  return value.trim().toLowerCase().replace(/\.$/, "").slice(0, 253);
}
