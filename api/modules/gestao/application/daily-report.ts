import type { ReportProperty } from "../domain/operational-report-snapshot";
import type { OperationalRecord } from "../../../core/domain/operational-record";
import { aggregateVisitData } from "./aggregate-report-data";

export interface DailyReportInput {
  municipalityId: string;
  municipalityName: string;
  cycleId: string;
  requestedDate?: string;
  aceId?: string;
  aceName?: string;
  properties: readonly ReportProperty[];
  visits: readonly OperationalRecord[];
  returns: readonly OperationalRecord[];
  territories: ReadonlyArray<{ nome: string; zona?: string }>;
  generatedAt: string;
  generationId: string;
}

function propertyTypeAbbreviation(type: unknown): string {
  switch (String(type ?? "").toUpperCase()) {
    case "RESIDENCIAL":
      return "RES";
    case "PREDIO":
      return "PRD";
    case "COMERCIAL":
      return "COM";
    case "TERRENO":
      return "TB";
    case "ESCOLA":
      return "ESC";
    case "UBS":
      return "UBS";
    case "IGREJA":
      return "IGR";
    case "INDUSTRIAL":
      return "IND";
    case "PONTO_ESTRATEGICO":
      return "PE";
    default:
      return "OUT";
  }
}

function textValues(forms: readonly Record<string, unknown>[], key: string) {
  return [
    ...new Set(forms.map((form) => String(form[key] ?? "")).filter(Boolean)),
  ].join(" + ");
}

function sumValues(forms: readonly Record<string, unknown>[], key: string) {
  return forms.reduce((total, form) => {
    const value = Number(form[key] ?? 0);
    return total + (Number.isFinite(value) && value > 0 ? value : 0);
  }, 0);
}

/** Monta o DTO do boletim diário a partir de registros autorizados e já filtrados. */
export function generateDailyOperationalReport(input: DailyReportInput) {
  const latestAvailableDate = input.visits
    .map((visit) =>
      String(visit.dataAtividade ?? visit.createdAt ?? "").slice(0, 10),
    )
    .filter(Boolean)
    .sort()
    .at(-1);
  const todayInRecife = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const date = input.requestedDate ?? latestAvailableDate ?? todayInRecife;
  const visits = input.visits.filter((visit) =>
    String(visit.dataAtividade ?? visit.createdAt ?? "").startsWith(date),
  );
  const propertiesById = new Map(
    input.properties.map((property) => [String(property.id), property]),
  );
  const forms = visits.map(
    (visit) => (visit.formulario ?? {}) as Record<string, unknown>,
  );
  const completedVisits = visits.filter(
    (visit) =>
      visit.acesso === "REALIZADO" &&
      (visit.formulario as Record<string, unknown> | undefined)
        ?.imovelDesocupado !== true,
  );
  const refusals = visits.filter((visit) => visit.acesso === "RECUSA").length;
  const closed = visits.filter((visit) => visit.acesso === "FECHADO").length;
  const aggregate = aggregateVisitData(visits);
  const inspections = forms.filter(
    (form) =>
      form.imovelInspecionado === true || form.imovelInspecionado === "S",
  ).length;
  const countCompletedProperties = (types: readonly string[]) =>
    completedVisits.filter((visit) =>
      types.includes(
        String(propertiesById.get(String(visit.imovelId))?.type ?? ""),
      ),
    ).length;
  const workedBlocks = [
    ...new Set(
      visits
        .map((visit) => propertiesById.get(String(visit.imovelId))?.block)
        .filter((value): value is number => typeof value === "number"),
    ),
  ];
  const completedBlocks = workedBlocks.filter((block) => {
    const blockProperties = input.properties.filter(
      (property) => property.block === block,
    );
    return (
      blockProperties.length > 0 &&
      blockProperties.every((property) =>
        visits.some(
          (visit) =>
            visit.imovelId === property.id && visit.acesso === "REALIZADO",
        ),
      )
    );
  });
  const neighborhoods = [
    ...new Set(
      visits
        .map(
          (visit) => propertiesById.get(String(visit.imovelId))?.neighborhood,
        )
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const zones = [
    ...new Set(
      neighborhoods
        .map(
          (name) =>
            input.territories.find((territory) => territory.nome === name)
              ?.zona,
        )
        .filter(
          (value): value is "Urbana" | "Rural" =>
            value === "Urbana" || value === "Rural",
        ),
    ),
  ];
  const zone = zones.length > 1 ? "Mista" : (zones[0] ?? "Não informado");
  const category =
    zone === "Rural" ? "2–outros" : zone === "Mista" ? "1/2–mista" : "1–sede";
  const depositsByType = aggregate.depositsByType;
  const rows = visits.map((visit) => {
    const property = propertiesById.get(String(visit.imovelId));
    const form = (visit.formulario ?? {}) as Record<string, unknown>;
    const deposits = (form.depositos ?? {
      A1: form.deposito_A1,
      A2: form.deposito_A2,
      B: form.deposito_B,
      C: form.deposito_C,
      D1: form.deposito_D1,
      D2: form.deposito_D2,
      E: form.deposito_E,
    }) as Record<string, unknown>;
    const activityDate = String(visit.dataAtividade ?? visit.createdAt ?? "");
    return [
      property?.block ?? "",
      "",
      "",
      property?.street ?? "",
      property?.number ?? "",
      "",
      "",
      propertyTypeAbbreviation(property?.type),
      form.horaEntrada ?? activityDate.slice(11, 16),
      visit.acesso === "REALIZADO" ? "N" : "R",
      visit.acesso === "RECUSA" ? "R" : visit.acesso === "FECHADO" ? "F" : "",
      ...["A1", "A2", "B", "C", "D1", "D2", "E"].map((key) =>
        Number(deposits[key] ?? 0),
      ),
      form.imovelInspecionado === true || form.imovelInspecionado === "S"
        ? "S"
        : "N",
      form.amostraInicial ?? 0,
      form.amostraFinal ?? 0,
      form.quantidadeTubitos ?? 0,
      form.depositosEliminados ?? 0,
      form.imovelTratado === true || form.imovelTratado === "S" ? "S" : "N",
      form.larvicida1Tipo ?? "",
      form.larvicida1Quantidade ?? 0,
      form.larvicida1Depositos ?? 0,
      form.larvicida2Tipo ?? "",
      form.larvicida2Quantidade ?? 0,
      form.perifocalTipo ?? "",
      form.perifocalCargas ?? 0,
    ];
  });
  const localeDate = date.split("-").reverse().join("/");

  return {
    municipalityId: input.municipalityId,
    cicloId: input.cycleId,
    data: date,
    visitas: visits.length,
    retornos: input.returns.filter(
      (item) =>
        (!input.aceId || item.aceId === input.aceId) &&
        String(item.createdAt ?? "").startsWith(date),
    ).length,
    amostras: forms.filter((form) => Number(form.quantidadeTubitos ?? 0) > 0)
      .length,
    datasDisponiveis: [
      ...new Set(
        input.visits
          .map((visit) =>
            String(visit.dataAtividade ?? visit.createdAt ?? "").slice(0, 10),
          )
          .filter(Boolean),
      ),
    ].sort(),
    aceId: input.aceId ?? null,
    origem: "MOCK",
    generatedAt: input.generatedAt,
    generationId: input.generationId,
    templateVersion: "resumo-diario-v1",
    parameters: {
      data: date,
      cicloId: input.cycleId,
      aceId: input.aceId ?? null,
      municipalityId: input.municipalityId,
    },
    metadata: {
      municipio: input.municipalityName,
      localidade: neighborhoods.join(", ") || input.municipalityName,
      categoria: category,
      zona: zone,
      tipo: category,
      concluida: visits.length ? "S–sim" : "N–não",
      dataAtividade: localeDate,
      cicloAno: input.cycleId,
      agente: input.aceName ?? "Consolidado municipal",
      supervisor: "Gestor ACE",
    },
    totals: {
      properties: visits.length,
      completed: completedVisits.length,
      refusals,
      closed,
      unoccupied: aggregate.unoccupied,
      focosPositivos: aggregate.positiveContainers,
      imoveisPositivos: aggregate.positiveProperties,
      iip: aggregate.distinctProperties
        ? Number(
            (
              (aggregate.positiveProperties / aggregate.distinctProperties) *
              100
            ).toFixed(2),
          )
        : 0,
      ib: aggregate.distinctProperties
        ? Number(
            (
              (aggregate.positiveContainers / aggregate.distinctProperties) *
              100
            ).toFixed(2),
          )
        : 0,
      inspectedDeposits: aggregate.inspectedDeposits,
      samples: aggregate.samples,
      treated: aggregate.treated,
    },
    rows,
    fieldSummary: {
      propertiesByType: [
        countCompletedProperties(["RESIDENCIAL"]),
        countCompletedProperties(["COMERCIAL"]),
        countCompletedProperties(["TERRENO"]),
        countCompletedProperties(["PONTO_ESTRATEGICO"]),
        countCompletedProperties([
          "PREDIO",
          "ESCOLA",
          "UBS",
          "IGREJA",
          "INDUSTRIAL",
          "OUTRO",
        ]),
        completedVisits.length,
      ],
      properties: [
        forms.filter(
          (form) =>
            Number(form.larvicida1Quantidade ?? 0) +
              Number(form.larvicida2Quantidade ?? 0) >
            0,
        ).length,
        forms.filter((form) => Number(form.perifocalCargas ?? 0) > 0).length,
        inspections,
        refusals + closed,
      ],
      samples: [aggregate.samples],
      pending: [refusals, closed],
      depositsInspected: [...depositsByType, aggregate.inspectedDeposits],
      depositsTreated: [
        sumValues(forms, "depositosEliminados"),
        textValues(forms, "larvicida1Tipo"),
        sumValues(forms, "larvicida1Quantidade"),
        sumValues(forms, "larvicida1Depositos"),
        textValues(forms, "larvicida2Tipo"),
        sumValues(forms, "larvicida2Quantidade"),
        sumValues(forms, "larvicida2Depositos"),
        sumValues(forms, "perifocalCargas"),
      ],
      adulticide: [
        textValues(forms, "perifocalTipo"),
        sumValues(forms, "perifocalCargas"),
      ],
      workedBlocks: workedBlocks.join(", ") || "—",
      completedBlocks: completedBlocks.join(", ") || "—",
    },
  };
}
