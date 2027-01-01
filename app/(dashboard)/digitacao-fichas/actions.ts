"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";

export type ManualEntryResult =
  | { ok: true; data: unknown }
  | { ok: false; message: string };

export async function createManualEntryAction(input: {
  imovelId: string;
  aceId: string;
  cicloId: string;
  dataAtividade: string;
  acesso: "REALIZADO" | "RECUSA" | "FECHADO";
  atividade: "LI_T";
  sequenciaNumero?: number;
  deposits: Record<string, number>;
  tubos: number;
  amostraInicial: number;
  amostraFinal: number;
  tratado: boolean;
  observacoes?: string;
}): Promise<ManualEntryResult> {
  try {
    const identity = await apiServerFetch<{ municipalityId: string }>(
      "/v1/auth/me",
    );
    const data = await apiServerFetch("/v1/fichas-manuais", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imovelId: input.imovelId,
        aceId: input.aceId,
        cicloId: input.cicloId,
        dataAtividade: input.dataAtividade,
        acesso: input.acesso,
        atividade: input.atividade,
        operationUuid: randomUUID(),
        ...Object.fromEntries(
          Object.entries(input.deposits).map(([key, value]) => [
            `deposito_${key}`,
            value,
          ]),
        ),
        quantidadeTubitos: input.tubos,
        amostraInicial: input.amostraInicial,
        amostraFinal: input.amostraFinal,
        imovelTratado: input.tratado ? "S" : "N",
        ...(input.observacoes?.trim()
          ? { observacoes: input.observacoes.trim() }
          : {}),
        ...(input.sequenciaNumero === undefined
          ? {}
          : { sequenciaNumero: input.sequenciaNumero }),
      }),
    });
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/digitacao-fichas");
    revalidatePath("/relatorios-conferencia");
    revalidatePath("/painel");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fdigitacao-fichas&sessao=expirada");
    const status =
      error instanceof ApiServerFetchError
        ? ` (HTTP ${error.status}${error.diagnosticCode ? ` · ${error.diagnosticCode}` : ""})`
        : "";
    return {
      ok: false,
      message: `${error instanceof Error ? error.message : "Não foi possível salvar a ficha."}${status}`,
    };
  }
}
