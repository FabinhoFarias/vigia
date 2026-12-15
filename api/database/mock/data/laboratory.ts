import { visitasHistoricas } from "./ace-operations";
import { properties } from "./properties";

const amostraCountByCycle = new Map<string, number>();
const amostrasHistoricas = visitasHistoricas.flatMap((visita, index) => {
  const formulario = visita.formulario as Record<string, unknown>;
  if (Number(formulario.quantidadeTubitos ?? 0) < 1) return [];
  const ciclo = Number(String(visita.cicloId).match(/-(\d+)$/)?.[1] ?? 0);
  const property = properties.find(
    (item) => item.id === String(visita.imovelId),
  );
  if (!property || property.block > 30 || ciclo < 3 || ciclo > 5) return [];
  const cycleKey = `${visita.municipalityId}:${visita.cicloId}`;
  const cycleLimit = ciclo === 3 ? 30 : ciclo === 4 ? 20 : 12;
  const count = amostraCountByCycle.get(cycleKey) ?? 0;
  if (count >= cycleLimit) return [];
  amostraCountByCycle.set(cycleKey, count + 1);
  const positivo =
    ciclo === 3
      ? index % 10 < 7
      : ciclo === 4
        ? index % 10 < 4
        : index % 10 < 2;
  return [
    {
      id: `amostra-${String(visita.id)}`,
      municipalityId: String(visita.municipalityId),
      imovelId: String(visita.imovelId),
      visitId: String(visita.id),
      cicloId: String(visita.cicloId),
      status: "LAUDO_EMITIDO",
      resultado: {
        classificacao: positivo ? "POSITIVO" : "NEGATIVO",
        especie: positivo ? "Aedes aegypti" : null,
        analisadoEm: visita.createdAt,
      },
    },
  ];
});

export const mockSamples = [
  {
    id: "amostra-001",
    municipalityId: "lagoa-de-itaenga",
    imovelId: "property-1",
    status: "RECEBIDA",
    resultado: null,
  },
  {
    id: "amostra-002",
    municipalityId: "lagoa-de-itaenga",
    imovelId: "property-3",
    status: "PENDENTE",
    resultado: null,
  },
  ...amostrasHistoricas.filter(
    (sample) => sample.municipalityId === "lagoa-de-itaenga",
  ),
];
export const mockRecifeSamples = [
  {
    id: "recife-amostra-001",
    municipalityId: "recife",
    imovelId: "property-3001",
    status: "RECEBIDA",
    resultado: null,
  },
  ...amostrasHistoricas.filter((sample) => sample.municipalityId === "recife"),
];
