import type { PropertyRecord } from "../../../modules/territorios/domain/property";
import { secretaryForUnit, unitScopeForBlock } from "./organization";

const streets = ["Rua das Palmeiras", "Travessa do Sol", "Rua do Açude"];
const types: PropertyRecord["type"][] = [
  "RESIDENCIAL",
  "COMERCIAL",
  "PREDIO",
  "TERRENO",
  "ESCOLA",
  "IGREJA",
];
const aceIds = ["u-4", "u-5", "u-8", "u-10"];
const recifeAceIds = ["recife-u-4", "recife-u-5"];
const neighborhoods = [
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
const recifeNeighborhoods = ["Boa Viagem", "Casa Amarela", "Várzea", "Ibura"];
const municipalityIds = ["lagoa-de-itaenga", "recife"] as const;

export const properties: PropertyRecord[] = Array.from(
  { length: 6000 },
  (_, index) => {
    const number = index + 1;
    const municipalityOffset = index < 3000 ? 0 : 3000;
    const municipalityIndex = index - municipalityOffset;
    const block = Math.floor(municipalityIndex / 33) + 1;
    return {
      id: `property-${number}`,
      municipalityId: municipalityIds[index < 3000 ? 0 : 1],
      unidadeId:
        unitScopeForBlock(municipalityIds[index < 3000 ? 0 : 1], block) ?? "",
      secretariaId:
        secretaryForUnit(
          unitScopeForBlock(municipalityIds[index < 3000 ? 0 : 1], block) ?? "",
        ) ?? "",
      number: String(number),
      street: streets[index % streets.length],
      neighborhood:
        index >= 3000
          ? recifeNeighborhoods[municipalityIndex % recifeNeighborhoods.length]
          : neighborhoods[municipalityIndex % neighborhoods.length],
      sector: `Setor ${String((index % 10) + 1).padStart(2, "0")}`,
      block,
      type: types[index % types.length],
      // O ciclo atual cobre 60 quarteirões em áreas de tamanhos diferentes.
      assignedAceId:
        index >= 3000
          ? block <= 60
            ? recifeAceIds[block <= 46 ? 0 : 1]
            : null
          : block <= 60
            ? aceIds[block <= 12 ? 0 : block <= 27 ? 1 : block <= 44 ? 2 : 3]
            : null,
    };
  },
);
