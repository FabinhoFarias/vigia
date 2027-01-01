"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import type { LaboratorySampleDTO } from "@/app/api/contracts";

export type LaboratoryActionResult =
  | { ok: true; sample: LaboratorySampleDTO }
  | { ok: false; message: string };

async function updateSample(
  id: string,
  endpoint: string,
  body?: Record<string, unknown>,
): Promise<LaboratoryActionResult> {
  try {
    const identity = await apiServerFetch<{ municipalityId: string }>(
      "/v1/auth/me",
    );
    await apiServerFetch(`/v1/amostras/${encodeURIComponent(id)}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/laboratorio");
    const sample = await apiServerFetch<LaboratorySampleDTO>(
      `/v1/amostras/${encodeURIComponent(id)}`,
    );
    return { ok: true, sample };
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Flaboratorio&sessao=expirada");
    const prefix =
      error instanceof ApiServerFetchError
        ? `A API recusou a operação (HTTP ${error.status}${error.diagnosticCode ? ` · ${error.diagnosticCode}` : ""}). `
        : "";
    return {
      ok: false,
      message:
        prefix +
        (error instanceof Error
          ? error.message
          : "Não foi possível atualizar a amostra."),
    };
  }
}

export async function receiveSampleAction(id: string, observacao?: string) {
  return updateSample(
    id,
    "recebimento",
    observacao?.trim() ? { observacao: observacao.trim() } : {},
  );
}

export async function startSampleAnalysisAction(id: string) {
  return updateSample(id, "analise", {});
}

export async function completeSampleAnalysisAction(
  id: string,
  resultado: "POSITIVO" | "NEGATIVO" | "INCONCLUSIVO",
  observacao?: string,
) {
  return updateSample(id, "resultado", {
    resultado,
    ...(observacao?.trim() ? { observacao: observacao.trim() } : {}),
  });
}
