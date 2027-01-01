"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";
import type {
  CreateVisitOccurrenceDTO,
  VisitOccurrenceDTO,
} from "@/app/api/contracts";

export type VisitActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; message: string };

async function mutateVisit<T>(
  operation: (municipalityId: string) => Promise<T>,
  path: string,
): Promise<VisitActionResult<T>> {
  try {
    const identity = await apiServerFetch<{ municipalityId: string }>(
      "/v1/auth/me",
    );
    const data = await operation(identity.municipalityId);
    revalidateTag(`vigia:${identity.municipalityId}`, { expire: 0 });
    revalidatePath("/visitas");
    revalidatePath(path);
    revalidatePath("/painel");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fvisitas&sessao=expirada");
    const status =
      error instanceof ApiServerFetchError
        ? ` (HTTP ${error.status}${error.diagnosticCode ? ` · ${error.diagnosticCode}` : ""})`
        : "";
    return {
      ok: false,
      message: `${error instanceof Error ? error.message : "Não foi possível salvar a operação."}${status}`,
    };
  }
}

export async function createVisitOccurrenceAction(
  visitId: string,
  input: CreateVisitOccurrenceDTO,
) {
  return mutateVisit(
    () =>
      apiServerFetch<VisitOccurrenceDTO>(
        `/v1/visitas/${encodeURIComponent(visitId)}/ocorrencias`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      ),
    `/visitas`,
  );
}

export async function createVisitAttachmentAction(
  visitId: string,
  input: {
    nome: string;
    tipoMime: "image/jpeg" | "image/png" | "image/webp";
    tamanhoBytes: number;
    descricao?: string;
  },
) {
  return mutateVisit(
    () =>
      apiServerFetch(`/v1/visitas/${encodeURIComponent(visitId)}/anexos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    "/visitas",
  );
}

export async function createVisitReturnAction(input: {
  imovelId: string;
  cicloId: string;
  motivo: "RECUSA" | "FECHADO" | "RETORNO" | "OUTRO";
  observacao?: string;
  dataPrevista?: string;
  visitaId?: string;
}) {
  const payload = {
    imovelId: input.imovelId,
    cicloId: input.cicloId,
    motivo: input.motivo,
    ...(input.observacao?.trim()
      ? { observacao: input.observacao.trim() }
      : {}),
    ...(input.dataPrevista?.trim()
      ? { dataPrevista: input.dataPrevista.trim() }
      : {}),
    ...(input.visitaId ? { visitaId: input.visitaId } : {}),
  };
  return mutateVisit(
    () =>
      apiServerFetch("/v1/retornos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    "/visitas",
  );
}

export async function synchronizeVisitAction(input: {
  operationUuid: string;
  tipo: string;
  entidade: string;
  registroId: string;
  cicloId: string;
  payload: Record<string, unknown>;
  status: "PENDENTE" | "ENVIANDO" | "SINCRONIZADO" | "CONFLITO" | "REJEITADO";
}) {
  const { cicloId, ...body } = input;
  return mutateVisit(
    () =>
      apiServerFetch("/v1/sincronizacao", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": input.operationUuid,
        },
        body: JSON.stringify({
          ...body,
          payload: { ...input.payload, cicloId },
        }),
      }),
    "/visitas",
  );
}

export type SaveVisitResult =
  | { ok: true; id?: string }
  | { ok: false; message: string };

export async function saveVisitThroughApi(
  imovelId: string,
  cicloId: string,
  cycleKey: string,
  payload: Record<string, unknown>,
): Promise<SaveVisitResult | never> {
  const visitPayload = Object.fromEntries(
    Object.entries(payload)
      .filter(([field]) => field !== "municipalityId" && field !== "aceId")
      .map(([field, value]) => [
        field,
        typeof value === "string" && value.trim() === ""
          ? undefined
          : typeof value === "string"
            ? value.trim()
            : value,
      ]),
  );
  if (visitPayload.acesso === "RECUSA" || visitPayload.acesso === "FECHADO") {
    for (const field of [
      "deposito_A1",
      "deposito_A2",
      "deposito_B",
      "deposito_C",
      "deposito_D1",
      "deposito_D2",
      "deposito_E",
      "amostraInicial",
      "amostraFinal",
      "quantidadeTubitos",
      "depositosEliminados",
      "larvicida1Quantidade",
      "larvicida1Depositos",
      "larvicida2Quantidade",
      "larvicida2Depositos",
      "perifocalCargas",
    ])
      visitPayload[field] = 0;
    visitPayload.imovelInspecionado = "N";
    visitPayload.imovelTratado = "N";
    visitPayload.larvicida1Tipo = "";
    visitPayload.larvicida2Tipo = "";
    visitPayload.perifocalTipo = "";
  }
  let saved: { id: string; status: string; municipalityId: string };
  try {
    saved = await apiServerFetch<{
      id: string;
      status: string;
      municipalityId: string;
    }>("/v1/visitas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...visitPayload,
        imovelId,
        cicloId,
        operationUuid: randomUUID(),
      }),
    });
    revalidateTag(`vigia:${saved.municipalityId}`, { expire: 0 });
    revalidatePath("/visitas");
    revalidatePath(`/visitas/${imovelId}`);
    revalidatePath("/painel");
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Fvisitas&sessao=expirada");
    const apiDetails =
      error instanceof ApiServerFetchError
        ? ` (HTTP ${error.status}${error.diagnosticCode ? ` · ${error.diagnosticCode}` : ""})`
        : "";
    if (error instanceof ApiServerFetchError && error.status === 403)
      return {
        ok: false,
        message: `A visita não foi autorizada. ${error.message}${apiDetails}`,
      };
    if (error instanceof ApiServerFetchError && error.status === 400)
      return {
        ok: false,
        message: `Confira os dados da ficha. ${error.message}${apiDetails}`,
      };
    return {
      ok: false,
      message:
        error instanceof Error
          ? `${error.message}${apiDetails}`
          : "Não foi possível registrar a visita. Tente novamente.",
    };
  }
  const normalizedCycleKey = cycleKey.trim();
  redirect(
    normalizedCycleKey
      ? `/visitas?ciclo=${encodeURIComponent(normalizedCycleKey)}`
      : "/visitas",
  );
}
