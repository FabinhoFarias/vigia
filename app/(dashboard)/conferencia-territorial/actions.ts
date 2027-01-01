"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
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
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fconferencia-territorial&sessao=expirada");
    const status =
      error instanceof ApiServerFetchError
        ? ` (HTTP ${error.status}${error.diagnosticCode ? ` · ${error.diagnosticCode}` : ""})`
        : "";
    return {
      ok: false,
      message: `${error instanceof Error ? error.message : "Não foi possível salvar a atribuição."}${status}`,
    };
  }
}
