import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import type { ApiRouteServices } from "../../../http-contracts";
import {
  ACTIVE_READ_CACHE_TTL_MS,
  CLOSED_READ_CACHE_TTL_MS,
} from "../cache/scoped-read-cache";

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

export async function cachedJson<T>(input: {
  context: Pick<ApiRouteServices, "readCache" | "planningCycleReader">;
  request: Request;
  response: Response;
  resource: string;
  cycleId?: string;
  load: () => Promise<T> | T;
}): Promise<Response> {
  const { context, request, response, resource, cycleId, load } = input;
  const actor = request.user!;
  const scope = `${actor.role}:${actor.id}:${stable(actor.secretariaIds)}:${stable(actor.unidadeIds)}`;
  const queryHash = createHash("sha256")
    .update(stable(request.query))
    .digest("hex");
  const key = `${actor.municipalityId}:${cycleId ?? "sem-ciclo"}:${resource}:${scope}:${queryHash}`;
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
  const ttl =
    cycle?.status === "ENCERRADO"
      ? CLOSED_READ_CACHE_TTL_MS
      : ACTIVE_READ_CACHE_TTL_MS;
  await cache?.set(
    key,
    value,
    { tenantId: actor.municipalityId, cycleId },
    ttl,
  );
  response.setHeader("X-Cache", "MISS");
  return response.json({ data: value });
}
