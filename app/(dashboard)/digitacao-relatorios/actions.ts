"use server";

import { apiServices } from "@/app/api/services";
import { revalidatePath, revalidateTag } from "next/cache";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import { randomUUID } from "node:crypto";

type Period = "SEMANA" | "MES" | "CICLO" | "SEMANA_EPIDEMIOLOGICA";

/** Encaminha os parâmetros para a API; o cálculo e a seleção ficam no servidor da API. */
export async function generateConsolidatedReport(
  period: Period,
  reference: string,
  aceId = "",
) {
  return apiServices.reportForPeriod(period, reference, aceId);
}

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
    revalidatePath("/digitacao-relatorios");
    revalidatePath("/painel");
    return { ok: true, data };
  } catch (error) {
    const status =
      error instanceof ApiServerFetchError ? ` (${error.status})` : "";
    return {
      ok: false,
      message: `${error instanceof Error ? error.message : "Não foi possível salvar a ficha."}${status}`,
    };
  }
}
