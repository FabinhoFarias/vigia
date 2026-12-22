import { secretaryForUnit, unitScopeForTerritory } from "./organization";

export const mockCycles = [
  {
    id: "recife-ciclo-2026-1",
    municipalityId: "recife",
    nome: "janeiro–fevereiro / 2026",
    inicio: "2026-01-01",
    fim: "2026-02-28",
    atividades: ["Levantamento de índice", "Tratamento"],
    status: "ENCERRADO",
  },
  {
    id: "recife-ciclo-2026-2",
    municipalityId: "recife",
    nome: "março–abril / 2026",
    inicio: "2026-03-01",
    fim: "2026-04-30",
    atividades: ["Levantamento de índice", "Recuperação"],
    status: "ENCERRADO",
  },
  {
    id: "recife-ciclo-2026-3",
    municipalityId: "recife",
    nome: "maio–junho / 2026",
    inicio: "2026-05-01",
    fim: "2026-06-30",
    atividades: ["Levantamento de índice", "Tratamento"],
    status: "ENCERRADO",
  },
  {
    id: "recife-ciclo-2026-4",
    municipalityId: "recife",
    nome: "julho–agosto / 2026",
    inicio: "2026-07-01",
    fim: "2026-08-31",
    atividades: ["Levantamento de índice", "Tratamento", "Recuperação"],
    status: "ENCERRADO",
  },
  {
    id: "recife-ciclo-2026-5",
    municipalityId: "recife",
    nome: "setembro–outubro / 2026",
    inicio: "2026-09-01",
    fim: "2026-10-31",
    atividades: ["Levantamento de índice", "Tratamento"],
    status: "ENCERRADO",
  },
  {
    id: "ciclo-2026-4",
    municipalityId: "lagoa-de-itaenga",
    nome: "julho–agosto / 2026",
    inicio: "2026-07-01",
    fim: "2026-08-31",
    atividades: ["Levantamento de índice", "Tratamento", "Recuperação"],
    status: "ENCERRADO",
  },
  {
    id: "ciclo-2026-3",
    municipalityId: "lagoa-de-itaenga",
    nome: "maio–junho / 2026",
    inicio: "2026-05-01",
    fim: "2026-06-30",
    atividades: ["Levantamento de índice", "Tratamento"],
    status: "ENCERRADO",
  },
  {
    id: "ciclo-2026-2",
    municipalityId: "lagoa-de-itaenga",
    nome: "março–abril / 2026",
    inicio: "2026-03-01",
    fim: "2026-04-30",
    atividades: ["Levantamento de índice", "Recuperação"],
    status: "ENCERRADO",
  },
  {
    id: "ciclo-2026-1",
    municipalityId: "lagoa-de-itaenga",
    nome: "janeiro–fevereiro / 2026",
    inicio: "2026-01-01",
    fim: "2026-02-28",
    atividades: ["Levantamento de índice", "Tratamento"],
    status: "ENCERRADO",
  },
  {
    id: "ciclo-2026-6",
    municipalityId: "lagoa-de-itaenga",
    nome: "novembro–dezembro / 2026",
    inicio: "2026-11-01",
    fim: "2026-12-31",
    atividades: [
      "Levantamento de índice",
      "Tratamento",
      "Recuperação",
      "Ponto estratégico",
      "Delimitação de foco",
      "Pesquisa vetorial especial",
    ],
    status: "ATIVO",
  },
  {
    id: "ciclo-2026-5",
    municipalityId: "lagoa-de-itaenga",
    nome: "setembro–outubro / 2026",
    inicio: "2026-09-01",
    fim: "2026-10-31",
    atividades: ["Levantamento de índice", "Tratamento"],
    status: "ENCERRADO",
  },
  {
    id: "recife-ciclo-2026-6",
    municipalityId: "recife",
    nome: "novembro–dezembro / 2026",
    inicio: "2026-11-01",
    fim: "2026-12-31",
    atividades: [
      "Levantamento de índice",
      "Tratamento",
      "Recuperação",
      "Ponto estratégico",
      "Delimitação de foco",
      "Pesquisa vetorial especial",
    ],
    status: "ATIVO",
  },
];

const territoryNames = [
  "Centro",
  "Nova Itaenga",
  "Vila Boa Esperança",
  "Bom Jesus",
  "Saudade",
  "Salinas",
  "São Sebastião",
  "Independência",
  "Campo",
  "Irmãos Oliveira",
  "Moinho",
  "Baixa Fria",
  "Jacaré I",
  "Jacaré II",
  "Sítio Camboa",
  "Sítio Imbé",
  "Sítio Açude de Pedra",
  "Sítio Quatis",
  "Sítio Arrombados",
  "Sítio Cai Cai",
  "Sítio Marrecos",
  "Sítio Amarelado",
  "Sítio Angicos",
];
const territoryZones: Record<string, "Urbana" | "Rural"> = {
  Centro: "Urbana",
  "Nova Itaenga": "Urbana",
  "Vila Boa Esperança": "Urbana",
  "Bom Jesus": "Urbana",
  Saudade: "Urbana",
  Salinas: "Urbana",
  "São Sebastião": "Urbana",
  Independência: "Urbana",
  Campo: "Urbana",
  "Irmãos Oliveira": "Urbana",
  Moinho: "Urbana",
  "Baixa Fria": "Urbana",
  "Jacaré I": "Urbana",
  "Jacaré II": "Urbana",
  "Sítio Camboa": "Rural",
  "Sítio Imbé": "Rural",
  "Sítio Açude de Pedra": "Rural",
  "Sítio Quatis": "Rural",
  "Sítio Arrombados": "Rural",
  "Sítio Cai Cai": "Rural",
  "Sítio Marrecos": "Rural",
  "Sítio Amarelado": "Rural",
  "Sítio Angicos": "Rural",
};

export const mockTerritories = territoryNames.map((nome, index) => {
  const population = 1800 + index * 175;
  const suspectedCases = 4 + ((index * 7) % 38);
  const vectorFoci = Number((1.2 + ((index * 1.1) % 8)).toFixed(1));
  return {
    id: nome.toLocaleLowerCase("pt-BR").replaceAll(" ", "-"),
    municipalityId: "lagoa-de-itaenga",
    nome,
    zona: territoryZones[nome] ?? "Urbana",
    unidadeId:
      unitScopeForTerritory(
        "lagoa-de-itaenga",
        territoryZones[nome] ?? "Urbana",
      ) ?? "",
    secretariaId:
      secretaryForUnit(
        unitScopeForTerritory(
          "lagoa-de-itaenga",
          territoryZones[nome] ?? "Urbana",
        ) ?? "",
      ) ?? "",
    population,
    suspectedCases,
    forecastCases: suspectedCases + 4 + (index % 9),
    ratePer100k: Math.round((suspectedCases / population) * 100000),
    incidenceProbability: 18 + ((index * 9) % 72),
    risk:
      index % 7 === 0
        ? "Crítico"
        : index % 3 === 0
          ? "Alto"
          : index % 2 === 0
            ? "Médio"
            : "Baixo",
    vectorFoci,
    apsVisits: 65 + index * 11,
    apsCases: 6 + ((index * 3) % 24),
    apsStatus: index % 4 === 0 ? "Atenção" : "Em observação",
    trigger: index % 5 === 0,
  };
});
const recifeTerritoryNames = ["Boa Viagem", "Casa Amarela", "Várzea", "Ibura"];
export const mockRecifeTerritories = mockTerritories
  .slice(0, recifeTerritoryNames.length)
  .map((territory, index) => ({
    ...territory,
    id: `recife-${recifeTerritoryNames[index].toLocaleLowerCase("pt-BR").replaceAll(" ", "-")}`,
    nome: recifeTerritoryNames[index],
    municipalityId: "recife",
    unidadeId: unitScopeForTerritory("recife", territory.zona) ?? "",
    secretariaId:
      secretaryForUnit(unitScopeForTerritory("recife", territory.zona) ?? "") ??
      "",
    population: territory.population * 100,
    suspectedCases: territory.suspectedCases * 2,
  }));
