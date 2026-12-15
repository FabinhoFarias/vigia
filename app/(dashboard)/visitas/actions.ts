"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { ApiServerFetchError, apiServerFetch } from "@/app/api/client";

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
    if (error instanceof ApiServerFetchError && error.status === 403)
      return {
        ok: false,
        message: `A visita não foi autorizada. ${error.message}`,
      };
    if (error instanceof ApiServerFetchError && error.status === 400)
      return {
        ok: false,
        message: `Confira os dados da ficha. ${error.message}`,
      };
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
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
