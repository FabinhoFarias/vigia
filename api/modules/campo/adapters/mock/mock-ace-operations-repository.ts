import crypto from "node:crypto";
import type { AceOperationsRepository } from "../../application/ace-operations-repository";
import {
  createMockDatabase,
  type InMemoryMockDatabase,
} from "../../../../database/mock/create-mock-database";
import type { AceOperationsSeed } from "../../../../database/mock/data/ace-operations";
import type { OperationalRecord } from "../../../../core/domain/operational-record";
import { PersistenceConstraintError } from "../../../../database/mock/relational-memory-database";
import type { StockDeductionPort } from "../../application/stock-deduction-port";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };
const now = () => new Date().toISOString();
const stable = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`)
      .join(",")}}`;
  return JSON.stringify(value);
};
const digest = (value: unknown) =>
  crypto.createHash("sha256").update(stable(value)).digest("hex");
const asRecord = (row: Row): OperationalRecord => ({
  ...row,
  municipalityId: row.prefeitura_id,
  ...(row.imovel_id ? { imovelId: row.imovel_id } : {}),
  ...(row.ciclo_id ? { cicloId: row.ciclo_id } : {}),
  ...(row.visita_id ? { visitId: row.visita_id } : {}),
  ...(row.autor_id ? { aceId: row.aceId ?? row.autor_id } : {}),
  ...(row.status_conteudo ? { statusConteudo: row.status_conteudo } : {}),
});

/** Adapter ACE backed only by the tenant-scoped relational mock database. */
export class InMemoryAceOperationsRepository
  implements AceOperationsRepository
{
  private readonly database: InMemoryMockDatabase;
  constructor(
    database: InMemoryMockDatabase,
    seed?: AceOperationsSeed,
    stockDeduction?: StockDeductionPort,
  );
  constructor(
    seed?: AceOperationsSeed,
    database?: InMemoryMockDatabase,
    stockDeduction?: StockDeductionPort,
  );
  constructor(
    first: InMemoryMockDatabase | AceOperationsSeed = {},
    second?: InMemoryMockDatabase | AceOperationsSeed,
    private readonly stockDeduction?: StockDeductionPort,
  ) {
    if ("relational" in first) {
      this.database = first;
    } else if (second && "relational" in second) {
      this.database = second;
    } else {
      this.database = createMockDatabase();
    }
  }

  private relational() {
    return this.database.relational;
  }
  private requireVisit(id: string, municipalityId: string) {
    return this.relational().findById<Row>("visita", id, municipalityId);
  }
  private linkForUser(userId: string, municipalityId: string) {
    return (
      this.relational().findMany<Row>("vinculo_usuario", municipalityId, {
        usuario_id: userId,
      })[0] ?? null
    );
  }
  private visitPublic(row: Row): OperationalRecord {
    return asRecord(row);
  }

  createVisit(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ) {
    const db = this.relational();
    const fingerprint = digest(payload);
    const existing = db.findMany<Row>("visita", municipalityId, {
      operation_uuid: operationUuid,
    })[0];
    if (existing)
      return {
        outcome:
          existing.operation_fingerprint === fingerprint &&
          existing.autor_id === this.linkForUser(userId, municipalityId)?.id
            ? ("replayed" as const)
            : ("conflict" as const),
        record: this.visitPublic(existing),
      };
    const propertyId = String(payload.imovelId ?? "");
    const cycleId = String(payload.cicloId ?? "");
    const property = db.findById<Row>("imovel", propertyId, municipalityId);
    const cycle = db.findById<Row>("ciclo", cycleId, municipalityId);
    const link = this.linkForUser(userId, municipalityId);
    if (!property || !cycle || !link)
      throw new PersistenceConstraintError(
        "Imóvel, ciclo ou vínculo de ACE não encontrado nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    return db.executeSync(() => {
      const activityDate = String(payload.dataAtividade ?? now().slice(0, 10));
      const access = String(payload.acesso ?? "REALIZADO");
      const unoccupied =
        payload.imovelDesocupado === "S" || payload.imovelDesocupado === true;
      const situation = unoccupied
        ? "DESOCUPADO"
        : access === "REALIZADO"
          ? "TRABALHADO"
          : access === "RECUSA"
            ? "RECUSADA"
            : "FECHADA";
      const activityTime = String(payload.horaEntrada ?? "12:00");
      const visitedAt = new Date(
        `${activityDate}T${activityTime}:00-03:00`,
      ).toISOString();
      const unitId = String(
        link.unidade_id ??
          db
            .findMany<Row>("atribuicao", municipalityId, {
              responsavel_id: link.id,
            })
            .map(
              (a) =>
                db.findById<Row>(
                  "planejamento",
                  String(a.planejamento_id),
                  municipalityId,
                )?.unidade_responsavel_id,
            )
            .find(Boolean) ??
          "",
      );
      const expeditionId = `expediente:${municipalityId}:${userId}:${activityDate}`;
      let expedition = db.findById<Row>(
        "expediente",
        expeditionId,
        municipalityId,
      );
      if (!expedition)
        expedition = db.insert("expediente", municipalityId, {
          id: expeditionId,
          prefeitura_id: municipalityId,
          unidade_responsavel_id: unitId,
          vinculo_usuario_id: link.id,
          data_expediente: activityDate,
          modalidade_versao_id: `modalidade:${municipalityId}:levantamento-indice`,
        });
      const publicId = `visita:${municipalityId}:${operationUuid}`;
      const form = { ...payload };
      const row = db.insert("visita", municipalityId, {
        ...form,
        id: publicId,
        prefeitura_id: municipalityId,
        imovel_id: propertyId,
        ciclo_id: cycleId,
        expediente_id: expedition.id,
        modalidade_versao_id: `modalidade:${municipalityId}:levantamento-indice`,
        autor_id: link.id,
        digitador_id: link.id,
        retorno_de_visita_id: null,
        item_planejamento_id:
          db
            .findMany<Row>("item_planejamento", municipalityId, {
              imovel_id: propertyId,
            })
            .find(
              (item) =>
                db.findById<Row>(
                  "planejamento",
                  String(item.planejamento_id),
                  municipalityId,
                )?.ciclo_id === cycleId,
            )?.id ?? null,
        operation_uuid: operationUuid,
        operation_fingerprint: fingerprint,
        aceId: userId,
        municipalityId,
        imovelId: propertyId,
        cicloId: cycleId,
        datasTentativas: Array.isArray(payload.datasTentativas)
          ? payload.datasTentativas
          : [activityDate],
        formulario: form,
        dataAtividade: activityDate,
        visitadoEm: visitedAt,
        situacao: situation,
        data_visita: activityDate,
        createdAt: now(),
        statusConteudo: "CONCLUIDO",
        status_conteudo: "VALIDADO",
        status: "SINCRONIZADO",
        origem: "API_MOCK",
      });
      const formulario = payload.formulario as
        | Record<string, unknown>
        | undefined;
      const formularioDeposits = formulario?.depositos as
        | Record<string, unknown>
        | undefined;
      const deposits = Object.fromEntries(
        ["A1", "A2", "B", "C", "D1", "D2", "E"].map((key) => [
          key,
          payload[`deposito_${key}`] ?? formularioDeposits?.[key] ?? 0,
        ]),
      );
      db.insert("observacao_deposito", municipalityId, {
        id: `observacao-deposito:${publicId}`,
        prefeitura_id: municipalityId,
        visita_id: publicId,
        categoria_deposito_versao_id: `categoria-deposito:${municipalityId}:mock`,
        quantidades: deposits,
        imovel_inspecionado: payload.imovelInspecionado ?? false,
        criado_em: row.createdAt,
      });
      this.recordProductApplications({
        db,
        payload,
        municipalityId,
        operationUuid,
        visitId: publicId,
        propertyId,
        actorLinkId: link.id,
        occurredAt: row.createdAt,
      });
      const syncRecord = {
        id: `sync:${municipalityId}:${operationUuid}`,
        prefeitura_id: municipalityId,
        operation_uuid: operationUuid,
        autor_id: link.id,
        visita_id: publicId,
        entidade: "visita",
        registro_id: publicId,
        estado: "SINCRONIZADO",
        payload_fingerprint: fingerprint,
        ocorrido_em: row.createdAt,
      };
      db.insert("sync_operacoes", municipalityId, syncRecord);
      return { outcome: "created" as const, record: this.visitPublic(row) };
    });
  }

  private recordProductApplications(input: {
    db: InMemoryMockDatabase["relational"];
    payload: Record<string, unknown>;
    municipalityId: string;
    operationUuid: string;
    visitId: string;
    propertyId: string;
    actorLinkId: string;
    occurredAt: string;
  }) {
    const form = (input.payload.formulario ?? input.payload) as Record<
      string,
      unknown
    >;
    const products = input.db.findMany<Row>(
      "produto_insumo",
      input.municipalityId,
    );
    const platform = input.db.findById<Row>(
      "prefeitura",
      input.municipalityId,
      input.municipalityId,
    );
    const actionId = `registro-acao:${input.visitId}:tratamento`;
    const actionCatalogId = `acao-controle:${input.municipalityId}:tratamento`;
    const doses = ["1", "2"].flatMap((slot) => {
      const name = String(form[`larvicida${slot}Tipo`] ?? "").trim();
      const quantity = Number(form[`larvicida${slot}Quantidade`] ?? 0);
      if (!name || !Number.isFinite(quantity) || quantity <= 0) return [];
      const normalizedName = name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("pt-BR");
      const product = products.find((candidate) => {
        const candidateName = String(candidate.nome ?? "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLocaleLowerCase("pt-BR");
        const candidateCode = String(candidate.codigo ?? "").toLocaleLowerCase(
          "pt-BR",
        );
        return (
          candidateName.includes(normalizedName) ||
          candidateCode === normalizedName
        );
      });
      return [{ slot, name, quantity, product }];
    });
    if (doses.length === 0) return;

    input.db.insert("registro_acao_controle", input.municipalityId, {
      id: actionId,
      prefeitura_id: input.municipalityId,
      visita_id: input.visitId,
      catalogo_acao_id: actionCatalogId,
      responsavel_id: input.actorLinkId,
      codigo_acao: "TRATAMENTO",
      ocorreu_em: input.occurredAt,
      detalhes: { origem: "FICHA_DE_CAMPO" },
    });

    for (const dose of doses) {
      const product = dose.product;
      const code = String(product?.codigo ?? product?.id ?? dose.name);
      const operationUuid = `${input.operationUuid}:dose:${dose.slot}`;
      const applicationId = `aplicacao-produto:${input.visitId}:${dose.slot}`;
      input.db.insert("aplicacao_produto", input.municipalityId, {
        id: applicationId,
        prefeitura_id: input.municipalityId,
        registro_acao_id: actionId,
        produto_insumo_id: product?.id ?? null,
        carga_id: product ? `carga-produto:${product.id}` : null,
        operation_uuid: operationUuid,
        codigo_insumo: code,
        unidade_medida: String(product?.unidade ?? "DOSE"),
        quantidade_doses: dose.quantity,
        quantidade_consumida: dose.quantity,
        unidade: String(product?.unidade ?? "DOSE"),
        criado_em: input.occurredAt,
      });
      this.stockDeduction?.registrarDose({
        prefeituraId: input.municipalityId,
        plataformaId: String(platform?.plataforma_id ?? ""),
        operationUuid,
        visitaId: input.visitId,
        imovelId: input.propertyId,
        responsavelId: input.actorLinkId,
        insumoCodigo: code,
        ...(product?.id ? { produtoId: String(product.id) } : {}),
        ...(product ? { cargaId: `carga-produto:${product.id}` } : {}),
        unidadeMedida: String(product?.unidade ?? "DOSE"),
        quantidadeDoses: dose.quantity,
        ocorridoEm: input.occurredAt,
      });
    }
  }
  visit(id: string, municipalityId: string) {
    const row = this.requireVisit(id, municipalityId);
    return row ? this.visitPublic(row) : null;
  }
  visitsByProperty(propertyId: string, municipalityId: string) {
    return this.visits({ propertyId, municipalityId });
  }
  visitsByAce(aceId: string, municipalityId: string) {
    return this.visits({ aceId, municipalityId });
  }
  visits(filters: {
    aceId?: string;
    propertyId?: string;
    municipalityId: string;
  }) {
    const database = this.relational();
    const relationalFilters: Record<string, unknown> = {};
    if (filters.propertyId) relationalFilters.imovel_id = filters.propertyId;
    if (filters.aceId) {
      const link = this.linkForUser(filters.aceId, filters.municipalityId);
      if (!link) return [];
      relationalFilters.autor_id = link.id;
    }
    return database
      .findMany<Row>("visita", filters.municipalityId, relationalFilters)
      .map((row) => this.visitPublic(row));
  }
  latestVisit(propertyId: string, municipalityId: string) {
    const latest = this.relational()
      .findMany<Row>("visita", municipalityId, { imovel_id: propertyId })
      .sort((left, right) =>
        String(
          right.visitadoEm ?? right.dataAtividade ?? right.createdAt ?? "",
        ).localeCompare(
          String(left.visitadoEm ?? left.dataAtividade ?? left.createdAt ?? ""),
        ),
      )[0];
    return latest ? this.visitPublic(latest) : null;
  }
  createOccurrence(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ) {
    const visit = this.requireVisit(visitId, municipalityId);
    if (!visit) return null;
    const expedition = this.relational().findById<Row>(
      "expediente",
      String(visit.expediente_id),
      municipalityId,
    )!;
    const row = this.relational().insert("ocorrencia", municipalityId, {
      ...payload,
      id: `ocorrencia-${crypto.randomUUID()}`,
      prefeitura_id: municipalityId,
      unidade_responsavel_id: expedition.unidade_responsavel_id,
      visita_id: visitId,
      autor_id: visit.autor_id,
      tipo: payload.tipo,
      status_atual: "ABERTO",
      criado_em: now(),
      origem_registro: "VISITA",
    });
    return asRecord(row);
  }
  occurrences(visitId: string | undefined, municipalityId: string) {
    return this.relational()
      .findMany<Row>("ocorrencia", municipalityId, {
        ...(visitId ? { visita_id: visitId } : {}),
      })
      .filter((row) => row.origem_registro === "VISITA")
      .map(asRecord);
  }
  createAttachment(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ) {
    const visit = this.requireVisit(visitId, municipalityId);
    if (!visit) return null;
    const id = `anexo-${crypto.randomUUID()}`;
    const row = this.relational().insert("anexo", municipalityId, {
      ...payload,
      id,
      prefeitura_id: municipalityId,
      visita_id: visitId,
      autor_id:
        this.linkForUser(String(payload.userId ?? visit.aceId), municipalityId)
          ?.id ?? visit.autor_id,
      object_key: `mock-private/${municipalityId}/${id}`,
      checksum: payload.checksum ?? null,
      estado_envio: "VALIDADO_MOCK",
      storage: {
        mode: "SIMULADO",
        objectKey: `mock-private/${municipalityId}/${id}`,
        contentStored: false,
      },
      createdAt: now(),
      status: "VALIDADO_MOCK",
    });
    return asRecord(row);
  }
  attachments(visitId: string, municipalityId: string) {
    return this.relational()
      .findMany<Row>("anexo", municipalityId, { visita_id: visitId })
      .map(asRecord);
  }
  createReturn(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
  ) {
    const propertyId = String(payload.imovelId ?? "");
    const cycleId = String(payload.cicloId ?? "");
    const visit = this.visitsByProperty(propertyId, municipalityId)
      .filter((item) => item.cicloId === cycleId)
      .sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)),
      )[0];
    if (!visit)
      throw new PersistenceConstraintError(
        "Não há visita de origem para registrar a pendência.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const link = this.linkForUser(userId, municipalityId);
    const row = this.relational().insert("pendencia_campo", municipalityId, {
      ...payload,
      id: `retorno-${crypto.randomUUID()}`,
      prefeitura_id: municipalityId,
      visita_origem_id: payload.visitaId ?? visit.id,
      imovel_id: propertyId,
      responsavel_id: link?.id ?? null,
      aceId: userId,
      municipalityId,
      imovelId: propertyId,
      cicloId: cycleId,
      createdAt: now(),
      status: "PENDENTE",
    });
    return asRecord(row);
  }
  returns(filters: {
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
    municipalityId: string;
  }) {
    return this.relational()
      .findMany<Row>("pendencia_campo", filters.municipalityId)
      .map((row) => {
        const visit = this.requireVisit(
          String(row.visita_origem_id),
          filters.municipalityId,
        );
        const owner = row.responsavel_id
          ? this.relational().findById<Row>(
              "vinculo_usuario",
              String(row.responsavel_id),
              filters.municipalityId,
            )
          : null;
        return asRecord({
          ...row,
          imovelId: row.imovel_id,
          cicloId: row.cicloId ?? visit?.ciclo_id,
          aceId: row.aceId ?? owner?.usuario_id,
          municipalityId: row.prefeitura_id,
        });
      })
      .filter(
        (row) =>
          (!filters.aceId || row.aceId === filters.aceId) &&
          (!filters.propertyId || row.imovelId === filters.propertyId) &&
          (!filters.cicloId || row.cicloId === filters.cicloId),
      );
  }
  async upsertAssignment(
    payload: Record<string, unknown>,
    municipalityId: string,
  ) {
    const blockNumber = Number(
      String(payload.quarteiraoId ?? "").match(/(\d+)$/)?.[1],
    );
    if (!Number.isInteger(blockNumber) || blockNumber < 1)
      throw new PersistenceConstraintError(
        "O quarteirão informado não possui um número válido.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    const db = this.relational();
    const territories = new Set(
      db
        .findMany<Row>("unidade_territorial", municipalityId)
        .filter(
          (t) =>
            t.tipo === "QUARTEIRAO" &&
            String(t.codigo_local).endsWith(`:${blockNumber}`),
        )
        .map((t) => t.id),
    );
    const plans = db
      .findMany<Row>("planejamento", municipalityId, {
        ciclo_id: String(payload.cicloId),
      })
      .filter((p) => territories.has(String(p.territorio_id)));
    const link =
      payload.aceId == null
        ? null
        : this.linkForUser(String(payload.aceId), municipalityId);
    if (payload.aceId != null && !link)
      throw new PersistenceConstraintError(
        "O ACE informado não possui vínculo nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    await db.execute(() => {
      for (const plan of plans) {
        const current = db.findMany<Row>("atribuicao", municipalityId, {
          planejamento_id: plan.id,
        });
        if (link) {
          if (current[0])
            db.update("atribuicao", current[0].id, municipalityId, {
              responsavel_id: link.id,
            });
          else
            db.insert("atribuicao", municipalityId, {
              id: `atribuicao:${plan.id}:${link.usuario_id}`,
              prefeitura_id: municipalityId,
              planejamento_id: plan.id,
              responsavel_id: link.id,
            });
          for (const duplicate of current.slice(1))
            db.delete("atribuicao", duplicate.id, municipalityId);
        } else
          for (const item of current)
            db.delete("atribuicao", item.id, municipalityId);
      }
    });
    return {
      id: `atribuicao:${municipalityId}:${blockNumber}:${String(payload.cicloId)}`,
      municipalityId,
      quarteiraoId: payload.quarteiraoId,
      aceId: payload.aceId,
      cicloId: payload.cicloId,
      updatedAt: now(),
    };
  }
  assignments(aceId: string | undefined, municipalityId: string) {
    return this.relational()
      .findMany<Row>("atribuicao", municipalityId)
      .map((row) => {
        const plan = this.relational().findById<Row>(
          "planejamento",
          String(row.planejamento_id),
          municipalityId,
        );
        const territory = plan
          ? this.relational().findById<Row>(
              "unidade_territorial",
              String(plan.territorio_id),
              municipalityId,
            )
          : null;
        const user = this.relational().findById<Row>(
          "vinculo_usuario",
          String(row.responsavel_id),
          municipalityId,
        );
        return {
          ...row,
          municipalityId,
          quarteiraoId: `quarteirao-${String(territory?.codigo_local ?? "")
            .split(":")
            .at(-1)}`,
          aceId: user?.usuario_id,
          cicloId: plan?.ciclo_id,
        };
      })
      .filter((row) => !aceId || row.aceId === aceId);
  }
  synchronize(
    operationUuid: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ) {
    const db = this.relational();
    const actor = String(payload.userId ?? "");
    const link = this.linkForUser(actor, municipalityId);
    if (!link)
      throw new PersistenceConstraintError(
        "Usuário não possui vínculo nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const fingerprint = digest(payload);
    const existing = db.findMany<Row>("sync_operacoes", municipalityId, {
      operation_uuid: operationUuid,
    })[0];
    if (existing)
      return {
        outcome:
          existing.autor_id === link.id &&
          existing.payload_fingerprint === fingerprint
            ? ("replayed" as const)
            : ("conflict" as const),
        record: asRecord(existing),
      };
    const targetId = String(payload.registroId ?? "");
    const visit = targetId
      ? db.findById<Row>("visita", targetId, municipalityId)
      : null;
    const row = db.insert("sync_operacoes", municipalityId, {
      ...payload,
      id: `sync:${municipalityId}:${operationUuid}`,
      prefeitura_id: municipalityId,
      operation_uuid: operationUuid,
      autor_id: link.id,
      ...(visit ? { visita_id: visit.id } : {}),
      entidade: payload.entidade ?? payload.tipo ?? "OPERACAO",
      registro_id: payload.registroId ?? null,
      estado: "SINCRONIZADO",
      status: "SINCRONIZADO",
      payload_fingerprint: fingerprint,
      synchronizedAt: now(),
      ocorrido_em: now(),
    });
    return { outcome: "created" as const, record: asRecord(row) };
  }
  synchronization(operationUuid: string, municipalityId: string) {
    const row = this.relational().findMany<Row>(
      "sync_operacoes",
      municipalityId,
      { operation_uuid: operationUuid },
    )[0];
    return row ? asRecord(row) : null;
  }
  synchronizations(municipalityId: string) {
    return this.relational()
      .findMany<Row>("sync_operacoes", municipalityId)
      .map(asRecord);
  }
}
