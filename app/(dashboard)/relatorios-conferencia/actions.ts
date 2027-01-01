"use server";

import { apiServices } from "@/app/api/services";
import { ApiServerFetchError } from "@/app/api/client";
import { redirect } from "next/navigation";

type Period = "SEMANA" | "MES" | "CICLO" | "SEMANA_EPIDEMIOLOGICA";

/** Encaminha a consulta de consolidação para a API mockada. */
export async function generateConsolidatedReport(
  period: Period,
  reference: string,
  aceId = "",
) {
  try {
    return await apiServices.reportForPeriod(period, reference, aceId);
  } catch (error) {
    if (error instanceof ApiServerFetchError && error.status === 401)
      redirect("/login?redirect=%2Frelatorios-conferencia&sessao=expirada");
    throw error;
  }
}
