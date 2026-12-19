"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";

export type AssignmentActionResult =
  | { ok: true; data: unknown }
  | { ok: false; message: string };

export async function saveTerritoryAssignmentAction(input: {
  quarteiraoId: string;
  aceId: string | null;
  cicloId: string;
}): Promise<AssignmentActionResult> {
  try {
    const identity = await apiServerFetch<{ municipalityId: string }>(
      "/v1/auth/me",
    );
    const data = await apiServerFetch("/v1/atribuicoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    for (const path of ["/conferencia-territorial", "/painel", "/visitas"])
      revalidatePath(path);
    return { ok: true, data };
  } catch (error) {
    const status =
      error instanceof ApiServerFetchError ? ` (${error.status})` : "";
    return {
      ok: false,
      message: `${error instanceof Error ? error.message : "Não foi possível salvar a atribuição."}${status}`,
    };
  }
}
