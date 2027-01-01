"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import type { SanitationPointDTO } from "@/app/api/contracts";

export type SanitationResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

async function saveSanitation<T>(
  operation: (afterWrite: () => void) => Promise<T>,
  detailPath?: string,
): Promise<SanitationResult<T>> {
  try {
    const identity = await apiServerFetch<{ municipalityId: string }>(
      "/v1/auth/me",
    );
    const afterWrite = () => {
      revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
      revalidatePath("/saneamento");
      revalidatePath("/painel");
      if (detailPath) revalidatePath(detailPath);
    };
    const data = await operation(afterWrite);
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/saneamento");
    revalidatePath("/painel");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fsaneamento&sessao=expirada");
    const status =
      error instanceof ApiServerFetchError
        ? ` (HTTP ${error.status}${error.diagnosticCode ? ` · ${error.diagnosticCode}` : ""})`
        : "";
    return {
      ok: false,
      message: `${error instanceof Error ? error.message : "Não foi possível salvar a ocorrência."}${status}`,
    };
  }
}

export async function createSanitationOccurrenceAction(input: {
  tipo: string;
  endereco: string;
  territorioId: string;
  responsavel: string;
  prazo: string;
  observacoes?: string;
  risco?: "BAIXO" | "MEDIO" | "ALTO";
}): Promise<SanitationResult<SanitationPointDTO[]>> {
  return saveSanitation(async (afterWrite) => {
    await apiServerFetch("/v1/saneamento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    afterWrite();
    const points = await apiServerFetch<SanitationPointDTO[]>("/v1/saneamento");
    return Array.isArray(points) ? points : [];
  });
}

export async function updateSanitationStatusAction(
  id: string,
  input: {
    status: "ABERTO" | "EM_TRATATIVA" | "RESOLVIDO";
    observacao?: string;
  },
): Promise<SanitationResult<SanitationPointDTO[]>> {
  return saveSanitation(
    async (afterWrite) => {
      await apiServerFetch(`/v1/saneamento/${encodeURIComponent(id)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      afterWrite();
      const points =
        await apiServerFetch<SanitationPointDTO[]>("/v1/saneamento");
      return Array.isArray(points) ? points : [];
    },
    `/saneamento/${encodeURIComponent(id)}`,
  );
}
