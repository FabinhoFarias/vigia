import type {
  TerritoryPrioritizationDecision,
  TerritoryPrioritizationInput,
} from "./types";

// Critérios didáticos; a vigilância municipal deve validar limiares antes de uso real.
export function evaluateTerritoryPriority(
  territory: TerritoryPrioritizationInput,
): TerritoryPrioritizationDecision {
  const increase =
    territory.notificacoesAnteriores > 0 &&
    territory.notificacoesRecentes >= territory.notificacoesAnteriores * 1.5;
  const manyFoci = territory.focosInformados >= 5;
  const manyPending = territory.imoveisPendentes >= 30;
  const reasons = [
    ...(increase
      ? [
          "Notificações fictícias aumentaram pelo menos 50% em relação ao período anterior",
        ]
      : []),
    ...(manyFoci ? ["Cinco ou mais focos fictícios informados"] : []),
    ...(manyPending ? ["Trinta ou mais imóveis fictícios pendentes"] : []),
  ];
  if (increase && (manyFoci || manyPending)) {
    return {
      nivel: "Revisão prioritária",
      motivos: reasons,
      sugestao:
        "Encaminhar para conferência da vigilância e planejamento da equipe ACE.",
    };
  }
  if (reasons.length > 0) {
    return {
      nivel: "Acompanhar",
      motivos: reasons,
      sugestao: "Conferir registros e acompanhar a próxima atualização.",
    };
  }
  return {
    nivel: "Rotina",
    motivos: ["Nenhum critério didático foi acionado"],
    sugestao: "Manter o planejamento regular aprovado pela coordenação.",
  };
}
