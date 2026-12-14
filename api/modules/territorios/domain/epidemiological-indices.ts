export type InfestationRisk = "SATISFATORIO" | "ALERTA" | "RISCO_SURTO";

export interface EpidemiologicalIndices {
  iip: number;
  ib: number;
  risk: InfestationRisk;
}

function roundedOneDecimal(value: number) {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

/** Calcula IIP (%) e IB (depósitos positivos por 100 imóveis trabalhados). */
export function calculateEpidemiologicalIndices(input: {
  propertiesWorked: number;
  positiveProperties: number;
  positiveContainers: number;
}): EpidemiologicalIndices {
  const { propertiesWorked, positiveProperties, positiveContainers } = input;
  if (
    ![propertiesWorked, positiveProperties, positiveContainers].every(
      Number.isFinite,
    )
  )
    throw new RangeError("Os valores dos índices devem ser finitos.");
  if (propertiesWorked < 0 || positiveProperties < 0 || positiveContainers < 0)
    throw new RangeError("Os valores dos índices não podem ser negativos.");
  if (positiveProperties > propertiesWorked)
    throw new RangeError(
      "Imóveis positivos não podem exceder imóveis trabalhados.",
    );
  const iip =
    propertiesWorked === 0
      ? 0
      : roundedOneDecimal((positiveProperties / propertiesWorked) * 100);
  const ib =
    propertiesWorked === 0
      ? 0
      : roundedOneDecimal((positiveContainers / propertiesWorked) * 100);
  const risk: InfestationRisk =
    iip < 1 ? "SATISFATORIO" : iip < 4 ? "ALERTA" : "RISCO_SURTO";
  return { iip, ib, risk };
}
