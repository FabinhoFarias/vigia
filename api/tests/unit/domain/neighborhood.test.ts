import assert from "node:assert/strict";
import test from "node:test";
import {
  NeighborhoodAggregate,
  type NeighborhoodRecord,
} from "../../../modules/territorios/domain/operational-territory";

const record: NeighborhoodRecord = {
  id: "bairro-1",
  name: "Centro",
  city: "Prefeitura A",
  district: "Urbano",
  population: 1000,
  suspectedCases: 0,
  forecastCases: 0,
  ratePer100k: 0,
  incidenceProbability: 0,
  risk: "Baixo",
  density: 10,
  vectorFoci: 0,
  apsVisits: 0,
  apsCases: 0,
  apsStatus: "SEM_DADO",
  trigger: false,
};

test("gestão ativa e remove sinalizador de atenção do bairro", () => {
  const neighborhood = NeighborhoodAggregate.rehydrate(record);
  assert.equal(neighborhood.requiresAttention, false);
  neighborhood.setAttentionRequired(true);
  assert.equal(neighborhood.requiresAttention, true);
  neighborhood.setAttentionRequired(false);
  assert.equal(neighborhood.requiresAttention, false);
});
