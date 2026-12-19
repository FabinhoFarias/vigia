import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { LaboratorySample, SampleState } from "../../domain/sample";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };

export class RelationalMockLaboratorySampleRepository {
  constructor(private readonly database: InMemoryMockDatabase) {}

  async list(municipalityId: string) {
    const db = this.database.relational;
    return db.findMany<Row>("amostra", municipalityId).map((row) => {
      const visit = db.findById<Row>(
        "visita",
        String(row.visita_id),
        municipalityId,
      );
      const result = db
        .findMany<Row>("resultado_analise", municipalityId, {
          amostra_id: row.id,
        })
        .sort((a, b) => Number(b.versao) - Number(a.versao))[0];
      return {
        id: row.id,
        municipalityId,
        imovelId: String(row.imovel_id ?? visit?.imovel_id ?? ""),
        status: String(row.status ?? row.estado ?? "PENDENTE"),
        resultado: result?.conclusao ?? row.resultado ?? null,
        codigo: String(row.codigo ?? row.id),
        ...(result ? { resultadoDetalhe: result } : {}),
      };
    });
  }

  async save(
    sample: LaboratorySample,
    operationUuid: string,
    actorLinkId: string,
  ): Promise<void> {
    const db = this.database.relational;
    const existing = db.findMany<Row>("amostra", sample.municipalityId, {
      operation_uuid: operationUuid,
    })[0];
    if (existing) return;
    await db.execute(() => {
      db.insert("amostra", sample.municipalityId, {
        id: sample.id,
        prefeitura_id: sample.municipalityId,
        visita_id: sample.visitId ?? null,
        recipiente_id: null,
        observacao_id: null,
        expediente_id: null,
        coletor_id: actorLinkId,
        codigo: sample.id,
        estado: sample.state,
        status: sample.state,
        coletada_em: sample.collectedAt,
        origem_externa: !sample.visitId,
        origem_sistema: sample.externalSource ?? "VIGIA",
        operation_uuid: operationUuid,
      });
    });
  }

  async get(
    municipalityId: string,
    sampleId: string,
  ): Promise<LaboratorySample | null> {
    const row = this.database.relational.findById<Row>(
      "amostra",
      sampleId,
      municipalityId,
    );
    return row ? this.toDomain(row) : null;
  }

  async changeState(
    municipalityId: string,
    sampleId: string,
    state: SampleState,
    actorId: string,
  ): Promise<LaboratorySample | null> {
    const db = this.database.relational;
    const sample = db.findById<Row>("amostra", sampleId, municipalityId);
    const actor = db.findMany<Row>("vinculo_usuario", municipalityId, {
      usuario_id: actorId,
    })[0];
    if (!sample || !actor) return null;
    return db.execute(() => {
      const changed = db.update("amostra", sampleId, municipalityId, {
        estado: state,
        status: state,
      });
      db.insert("movimento_amostra", municipalityId, {
        id: `movimento-amostra:${sampleId}:${state}:${Date.now()}`,
        prefeitura_id: municipalityId,
        amostra_id: sampleId,
        estado: state,
        ocorrido_em: new Date().toISOString(),
        responsavel_id: actor.id,
        expediente_id: null,
        motivo: `Estado atualizado para ${state}.`,
      });
      return this.toDomain(changed);
    });
  }

  private toDomain(row: Row): LaboratorySample {
    return {
      id: row.id,
      municipalityId: row.prefeitura_id,
      platformId: String(row.plataforma_id ?? ""),
      ...(typeof row.visita_id === "string" ? { visitId: row.visita_id } : {}),
      ...(typeof row.origem_sistema === "string"
        ? { externalSource: row.origem_sistema }
        : {}),
      collectedAt: String(row.coletada_em ?? ""),
      state: String(row.estado ?? row.status ?? "COLETADA") as SampleState,
    };
  }
}
