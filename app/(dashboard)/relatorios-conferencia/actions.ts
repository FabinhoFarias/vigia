"use server";

import { apiServices } from "@/app/api/services";

type Period = "SEMANA" | "MES" | "CICLO" | "SEMANA_EPIDEMIOLOGICA";

/** Encaminha a consulta de consolidação para a API mockada. */
export async function generateConsolidatedReport(
  period: Period,
  reference: string,
  aceId = "",
) {
  return apiServices.reportForPeriod(period, reference, aceId);
}
