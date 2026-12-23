import assert from "node:assert/strict";
import { test } from "node:test";
import { RelationalMockResidentPrivacyRepository } from "../../../core/adapters/mock/relational-mock-resident-privacy-repository";
import { ResidentPrivacyOperations } from "../../../core/application/resident-privacy-operations";
import type { ResidentPrivacyRepository } from "../../../core/application/ports/resident-privacy-repository";
import type { ResidentPrivacyAuditPort } from "../../../core/application/ports/resident-privacy-audit-port";
import type {
  EncryptedResidentRecord,
  MunicipalResidentPrivacyConfiguration,
  ResidentAccessAuditEvent,
} from "../../../core/domain/privacy/resident-privacy-policy";

const configuration: MunicipalResidentPrivacyConfiguration = {
  exibirDadosMoradorParaAce: true,
  mascararCpfParaAce: true,
  horarioInicio: "07:00",
  horarioFim: "17:00",
  diasPermitidos: ["SEG", "TER", "QUA", "QUI", "SEX"],
  fusoHorario: "America/Recife",
  vigenciaAtiva: true,
  excecoesAceIds: [],
};

const residents: EncryptedResidentRecord[] = [
  {
    imovelId: "property-1",
    statusVinculoAps: "CONFIRMADO",
    nomeCompletoCifrado: "resident-name-1",
    cpfCifrado: "resident-cpf-1",
  },
  {
    imovelId: "property-1",
    statusVinculoAps: "AMBIGUO",
    nomeCompletoCifrado: "resident-name-2",
    cpfCifrado: "resident-cpf-2",
  },
];

function repository(
  policy: MunicipalResidentPrivacyConfiguration | null = configuration,
  records: EncryptedResidentRecord[] = residents,
) {
  const events: ResidentAccessAuditEvent[] = [];
  let residentReads = 0;
  const implementation: ResidentPrivacyRepository = {
    async configuration() {
      return policy;
    },
    async residents() {
      residentReads += 1;
      return records;
    },
    async updateConfiguration(_municipalityId, nextConfiguration) {
      return nextConfiguration;
    },
  };
  const audit: ResidentPrivacyAuditPort = {
    async record(event) {
      events.push(event);
    },
  };
  return {
    implementation,
    audit,
    events,
    get residentReads() {
      return residentReads;
    },
  };
}

function operationsFor(target: ReturnType<typeof repository>) {
  return new ResidentPrivacyOperations(
    target.implementation,
    (ciphertext) =>
      ciphertext.startsWith("resident-name")
        ? `Pessoa ${ciphertext.slice(-1)}`
        : `1234567890${ciphertext.slice(-1)}`,
    target.audit,
  );
}

const allowedRequest = {
  propertyId: "property-1",
  municipalityId: "lagoa-de-itaenga",
  actorId: "ace-1",
  role: "AGENTE_CAMPO",
  canViewResidentData: true,
  nowDate: new Date("2026-12-16T12:00:00.000Z"),
};

test("consulta permitida devolve todos os moradores e grava auditoria mock", async () => {
  const target = repository();
  const result = await operationsFor(target).presentForProperty(allowedRequest);

  assert.equal(result.moradoresResponsaveis.length, 2);
  assert.equal(result.moradoresResponsaveis[0]?.nomeCompleto, "Pessoa 1");
  assert.equal(result.moradoresResponsaveis[0]?.cpf, "***.456.789-**");
  assert.equal(result.fonteAtualizadaEm, "2026-01-01T12:00:00.000Z");
  assert.equal(result.atualizacaoFonte, "SIMULADA");
  assert.equal(result.dadosDemonstrativos, true);
  assert.deepEqual(
    target.events.map(({ outcome }) => outcome),
    ["PERMITIDA"],
  );
  assert.equal(target.events[0]?.propertyId, "property-1");
});

test("política desabilitada registra negação sem consultar nem expor moradores", async () => {
  const disabled = {
    ...configuration,
    exibirDadosMoradorParaAce: false,
    excecoesAceIds: ["ace-1"],
  };
  const target = repository(disabled);
  const result = await operationsFor(target).presentForProperty(allowedRequest);

  assert.deepEqual(result.moradoresResponsaveis, []);
  assert.equal("nomeCompleto" in result.moradorResponsavel, false);
  assert.equal(target.residentReads, 0);
  assert.deepEqual(
    target.events.map(({ outcome, reason }) => [outcome, reason]),
    [["NEGADA", "POLITICA_MUNICIPAL"]],
  );
});

test("gestor consulta moradores em qualquer imóvel mesmo com política ACE desligada e fora do expediente", async () => {
  const target = repository({
    ...configuration,
    exibirDadosMoradorParaAce: false,
    horarioInicio: "09:00",
    horarioFim: "17:00",
  });
  const result = await operationsFor(target).presentForProperty({
    ...allowedRequest,
    actorId: "gestor-1",
    role: "GESTOR",
    canViewResidentData: false,
    nowDate: new Date("2026-12-16T02:00:00.000Z"),
  });

  assert.equal(result.statusConsultaMoradores, "DISPONIVEL");
  assert.equal(result.moradoresResponsaveis.length, 2);
  assert.equal(result.moradoresResponsaveis[0]?.nomeCompleto, "Pessoa 1");
  assert.deepEqual(
    target.events.map(({ outcome }) => outcome),
    ["PERMITIDA"],
  );
});

test("fora do expediente grava negação antes de bloquear a consulta", async () => {
  const target = repository();
  const operations = operationsFor(target);

  const result = await operations.presentForProperty({
    ...allowedRequest,
    nowDate: new Date("2026-12-16T02:00:00.000Z"),
  });
  assert.equal(result.statusConsultaMoradores, "FORA_DO_EXPEDIENTE");
  assert.equal(result.codigoBloqueio, "ACCESS_OUTSIDE_WORK_HOURS");
  assert.deepEqual(result.moradoresResponsaveis, []);
  assert.equal(target.residentReads, 0);
  assert.deepEqual(
    target.events.map(({ outcome, reason }) => [outcome, reason]),
    [["NEGADA", "FORA_DO_EXPEDIENTE"]],
  );
});

test("exceção individual e vigência desativada não liberam dados fora do horário", async () => {
  for (const policy of [
    { ...configuration, excecoesAceIds: ["ace-1"] },
    { ...configuration, vigenciaAtiva: false },
  ]) {
    const target = repository(policy);
    const result = await operationsFor(target).presentForProperty({
      ...allowedRequest,
      nowDate: new Date("2026-12-16T02:00:00.000Z"),
    });
    assert.equal(result.statusConsultaMoradores, "FORA_DO_EXPEDIENTE");
    assert.deepEqual(
      target.events.map(({ outcome, reason }) => [outcome, reason]),
      [["NEGADA", "FORA_DO_EXPEDIENTE"]],
    );
  }
});

test("adapter grava resultado e motivo na tabela auditoria_privacidade", async () => {
  const inserted: Array<{
    table: string;
    municipalityId: string;
    row: Record<string, unknown>;
  }> = [];
  const database = {
    relational: {
      insert: (
        table: string,
        municipalityId: string,
        row: Record<string, unknown>,
      ) => inserted.push({ table, municipalityId, row }),
    },
  } as unknown as ConstructorParameters<
    typeof RelationalMockResidentPrivacyRepository
  >[0];
  const adapter = new RelationalMockResidentPrivacyRepository(database);
  await adapter.record({
    actorId: "ace-1",
    role: "AGENTE_CAMPO",
    municipalityId: "lagoa-de-itaenga",
    propertyId: "property-1",
    occurredAt: "2026-12-16T12:00:00.000Z",
    purpose: "CONSULTA_DADOS_MORADOR_ATENDIMENTO_CAMPO",
    outcome: "NEGADA",
    reason: "POLITICA_MUNICIPAL",
  });

  assert.equal(inserted.length, 1);
  assert.equal(inserted[0]?.table, "auditoria_privacidade");
  assert.equal(inserted[0]?.row.resultado, "NEGADA");
  assert.equal(inserted[0]?.row.motivo, "POLITICA_MUNICIPAL");
});
