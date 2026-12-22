import type { SectorPropertyDTO } from "@/app/api/contracts";
import { municipalDateIso, municipalDateValue } from "@/app/shared/date-time";

export type VisitOutcome =
  | "VISITADO"
  | "RECUSA"
  | "FECHADO"
  | "DESOCUPADO"
  | "NAO_VISITADO";
export type VisitFilter = "TODOS" | "NAO_VISITADOS" | "PENDENCIAS";
export type PropertyGrouping = "quarteirao" | "rua";

const outcomePriority: Record<VisitOutcome, number> = {
  NAO_VISITADO: 0,
  RECUSA: 1,
  FECHADO: 2,
  DESOCUPADO: 3,
  VISITADO: 3,
};

export function cycleKey(date: Date) {
  const [year, month] = municipalDateIso(date).split("-").map(Number);
  return `${year}-${Math.floor((month - 1) / 2) + 1}`;
}

export function isLastWeekOfCycle(cycle: string, now = new Date()) {
  const [year, cycleNumber] = cycle.split("-").map(Number);
  if (!year || !cycleNumber || cycleNumber < 1 || cycleNumber > 6) return false;
  const end = new Date(Date.UTC(year, cycleNumber * 2, 0));
  const today = municipalDateValue(municipalDateIso(now));
  const daysRemaining = Math.floor(
    (end.getTime() - today.getTime()) / 86400000,
  );
  return cycleKey(now) === cycle && daysRemaining >= 0 && daysRemaining <= 7;
}

export function visitInCycle(property: SectorPropertyDTO, cycle: string) {
  const cycleVisits = property.visitasPorCiclo;
  const visit = cycleVisits
    ? (cycleVisits[cycle] ?? null)
    : property.ultimaVisita;
  if (!visit || cycleKey(municipalDateValue(visit.dataAtividade)) !== cycle) {
    return null;
  }
  return visit;
}

export function outcomeForProperty(
  property: SectorPropertyDTO,
  cycle: string,
): VisitOutcome {
  const visit = visitInCycle(property, cycle);
  if (!visit) return "NAO_VISITADO";
  if (
    visit.situacao === "DESOCUPADO" ||
    visit.formulario?.imovelDesocupado === true ||
    visit.formulario?.imovelDesocupado === "S"
  )
    return "DESOCUPADO";
  if (visit.acesso === "REALIZADO") return "VISITADO";
  return visit.acesso === "RECUSA" ? "RECUSA" : "FECHADO";
}

export function normalizePropertySearch(
  value: string | number | null | undefined,
) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

export function filterProperties(
  properties: SectorPropertyDTO[],
  cycle: string,
  visitFilter: VisitFilter,
  search: string,
) {
  const term = normalizePropertySearch(search);
  return properties
    .filter((property) => {
      const state = outcomeForProperty(property, cycle);
      if (visitFilter === "NAO_VISITADOS" && state !== "NAO_VISITADO") {
        return false;
      }
      if (
        visitFilter === "PENDENCIAS" &&
        !["RECUSA", "FECHADO", "DESOCUPADO"].includes(state)
      ) {
        return false;
      }

      const propertyNumber = normalizePropertySearch(property.numero);
      const street = normalizePropertySearch(property.logradouro);
      const block = normalizePropertySearch(property.quarteirao);
      if (/^\d+$/.test(term)) {
        return (
          propertyNumber === term ||
          street.includes(term) ||
          block.includes(term)
        );
      }
      return street.includes(term) || block.includes(term);
    })
    .sort((a, b) => a.sequenciaPercurso - b.sequenciaPercurso);
}

export function countUnvisitedProperties(
  properties: SectorPropertyDTO[],
  cycle: string,
) {
  return properties.filter(
    (property) => outcomeForProperty(property, cycle) === "NAO_VISITADO",
  ).length;
}

export function groupProperties(
  properties: SectorPropertyDTO[],
  grouping: PropertyGrouping,
  cycle: string,
) {
  const grouped = new Map<string, SectorPropertyDTO[]>();
  for (const property of properties) {
    const key =
      grouping === "quarteirao" ? property.quarteirao : property.logradouro;
    grouped.set(key, [...(grouped.get(key) ?? []), property]);
  }

  for (const group of grouped.values()) {
    group.sort((a, b) => {
      const stateA = outcomeForProperty(a, cycle);
      const stateB = outcomeForProperty(b, cycle);
      return (
        outcomePriority[stateA] - outcomePriority[stateB] ||
        a.sequenciaPercurso - b.sequenciaPercurso
      );
    });
  }
  return [...grouped];
}

export function propertyNeedsAlert(
  property: SectorPropertyDTO,
  cycle: string,
  now = new Date(),
) {
  const state = outcomeForProperty(property, cycle);
  return (
    property.alertaBairro === true ||
    (state === "NAO_VISITADO" && isLastWeekOfCycle(cycle, now))
  );
}
