import type { PropertyType } from "./property";

export type StrategicInspectionStatus =
  | "NO_HISTORICO"
  | "EM_DIA"
  | "VENCIDO"
  | "NAO_APLICAVEL";

/** Acompanha apenas PEs, com intervalo padrão quinzenal de 14 dias. */
export function strategicInspectionStatus(input: {
  propertyType: PropertyType;
  lastInspectionDate?: string | null;
  asOfDate: string;
  intervalDays?: number;
}): StrategicInspectionStatus {
  if (input.propertyType !== "PONTO_ESTRATEGICO") return "NAO_APLICAVEL";
  if (!input.lastInspectionDate) return "NO_HISTORICO";
  const last = Date.parse(`${input.lastInspectionDate}T00:00:00.000Z`);
  const asOf = Date.parse(`${input.asOfDate}T00:00:00.000Z`);
  const interval = input.intervalDays ?? 14;
  if (
    !Number.isFinite(last) ||
    !Number.isFinite(asOf) ||
    !Number.isInteger(interval) ||
    interval < 1 ||
    asOf < last
  )
    throw new RangeError("Data de inspeção ou intervalo inválido.");
  return asOf - last >= interval * 86_400_000 ? "VENCIDO" : "EM_DIA";
}
