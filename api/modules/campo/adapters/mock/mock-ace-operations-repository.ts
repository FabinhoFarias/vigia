import crypto from "node:crypto";
import type { AceOperationsRepository } from "../../application/ace-operations-repository";
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { AceOperationsSeed } from "../../../../database/mock/data/ace-operations";
import type {
  AssignmentRecord,
  CreateVisitAttachmentInput,
  CreateVisitInput,
  CreateVisitOccurrenceInput,
  CreateReturnInput,
  FieldVisitRecord,
  ReturnRecord,
  VisitAttachmentRecord,
  VisitOccurrenceRecord,
  UpsertAssignmentInput,
} from "../../application/contracts";
import { PersistenceConstraintError } from "../../../../database/mock/relational-memory-database";
import type { StockDeductionPort } from "../../application/stock-deduction-port";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };
const now = () => new Date().toISOString();
const visitAccess = (value: unknown): FieldVisitRecord["acesso"] =>
  value === "REALIZADO" || value === "RECUSA" || value === "FECHADO"
    ? value
    : undefined;
const returnReason = (value: unknown): ReturnRecord["motivo"] =>
  value === "RECUSA" ||
  value === "FECHADO" ||
  value === "RETORNO" ||
  value === "OUTRO"
    ? value
    : "OUTRO";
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
const asFieldVisitRecord = (row: Row): FieldVisitRecord => ({
  id: row.id,
  municipalityId: String(row.prefeitura_id),
  ...(typeof row.imovel_id === "string" ? { imovelId: row.imovel_id } : {}),
  ...(typeof row.ciclo_id === "string" ? { cicloId: row.ciclo_id } : {}),
  ...(typeof row.visita_id === "string" ? { visitId: row.visita_id } : {}),
  ...(typeof (row.aceId ?? row.autor_id) === "string"
    ? { aceId: String(row.aceId ?? row.autor_id) }
    : {}),
  ...(typeof row.status_conteudo === "string"
    ? { statusConteudo: row.status_conteudo }
    : {}),
  ...(row.status === "PENDENTE" ||
  row.status === "SINCRONIZADO" ||
  row.status === "REJEITADO" ||
  row.status === "CONFLITO"
    ? { status: row.status }
    : {}),
  ...(typeof row.origemRegistro === "string"
    ? { origemRegistro: row.origemRegistro }
    : {}),
  ...(visitAccess(row.acesso) ? { acesso: visitAccess(row.acesso) } : {}),
  ...(typeof row.dataAtividade === "string"
    ? { dataAtividade: row.dataAtividade }
    : {}),
  ...(typeof row.visitadoEm === "string" ? { visitadoEm: row.visitadoEm } : {}),
  ...(typeof row.situacao === "string"
    ? { situacao: row.situacao as FieldVisitRecord["situacao"] }
    : {}),
  ...(typeof row.createdAt === "string" ? { createdAt: row.createdAt } : {}),
  ...(typeof row.operation_uuid === "string"
    ? { operationUuid: row.operation_uuid }
    : {}),
  ...(typeof row.formulario === "object" && row.formulario !== null
    ? { formulario: row.formulario as Record<string, unknown> }
    : {}),
  ...(typeof row.larvicida1Tipo === "string"
    ? { larvicida1Tipo: row.larvicida1Tipo }
    : {}),
  ...(typeof row.larvicida1Quantidade === "number" ||
  typeof row.larvicida1Quantidade === "string"
    ? { larvicida1Quantidade: row.larvicida1Quantidade }
    : {}),
  ...(typeof row.larvicida2Tipo === "string"
    ? { larvicida2Tipo: row.larvicida2Tipo }
    : {}),
  ...(typeof row.larvicida2Quantidade === "number" ||
  typeof row.larvicida2Quantidade === "string"
    ? { larvicida2Quantidade: row.larvicida2Quantidade }
    : {}),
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
    seed: AceOperationsSeed | undefined,
    database: InMemoryMockDatabase,
    stockDeduction?: StockDeductionPort,
  );
  constructor(
    first: InMemoryMockDatabase | AceOperationsSeed | undefined,
    second?: InMemoryMockDatabase | AceOperationsSeed,
    private readonly stockDeduction?: StockDeductionPort,
  ) {
    if (first && "relational" in first) {
      this.database = first;
    } else if (second && "relational" in second) {
      this.database = second;
    } else {
      throw new TypeError(
        "InMemoryAceOperationsRepository exige uma instância explícita do banco relacional.",
      );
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
  private visitPublic(row: Row): FieldVisitRecord {
    return asFieldVisitRecord(row);
  }

  async createVisit(
    payload: CreateVisitInput,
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
    const committed = db.findMany<Row>("visita", municipalityId, {
      operation_uuid: operationUuid,
    })[0];
    if (committed)
      return {
        outcome:
          committed.operation_fingerprint === fingerprint &&
          committed.autor_id === link.id
            ? ("replayed" as const)
            : ("conflict" as const),
        record: this.visitPublic(committed),
      };
    const activityDate = String(payload.dataAtividade ?? now().slice(0, 10));
    const access = String(payload.acesso ?? "REALIZADO");
    const unoccupied = payload.imovelDesocupado === "S";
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
      (["A1", "A2", "B", "C", "D1", "D2", "E"] as const).map((key) => [
        key,
        payload[`deposito_${key}` as keyof CreateVisitInput] ??
          formularioDeposits?.[key] ??
          0,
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
    await this.recordProductApplications({
      db,
      payload,
      municipalityId,
      operationUuid,
      visitId: publicId,
      propertyId,
      actorLinkId: link.id,
      occurredAt: row.createdAt,
    });
    return { outcome: "created" as const, record: this.visitPublic(row) };
  }

  private async recordProductApplications(input: {
    db: InMemoryMockDatabase["relational"];
    payload: CreateVisitInput;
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
      await this.stockDeduction?.registrarDose({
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
  async visit(id: string, municipalityId: string) {
    const row = this.requireVisit(id, municipalityId);
    return row ? this.visitPublic(row) : null;
  }
  async visits(filters: {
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
  async latestVisit(propertyId: string, municipalityId: string) {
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
  async createOccurrence(
    visitId: string,
    payload: CreateVisitOccurrenceInput,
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
    return {
      id: String(row.id),
      visitId: visitId,
      municipalityId,
      tipo: String(row.tipo ?? payload.tipo),
      ...(typeof row.descricao === "string"
        ? { descricao: row.descricao }
        : {}),
      ...(typeof row.categoria === "string"
        ? { categoria: row.categoria }
        : {}),
      ...(typeof row.local === "string" ? { local: row.local } : {}),
      ...(row.risco === "BAIXO" || row.risco === "MEDIO" || row.risco === "ALTO"
        ? { risco: row.risco }
        : {}),
      ...(typeof row.criado_em === "string"
        ? { createdAt: row.criado_em }
        : {}),
    } satisfies VisitOccurrenceRecord;
  }
  async occurrences(visitId: string | undefined, municipalityId: string) {
    return this.relational()
      .findMany<Row>("ocorrencia", municipalityId, {
        ...(visitId ? { visita_id: visitId } : {}),
      })
      .filter((row) => row.origem_registro === "VISITA")
      .map(
        (row) =>
          ({
            id: String(row.id),
            visitId: String(row.visita_id ?? ""),
            municipalityId,
            tipo: String(row.tipo ?? ""),
            ...(typeof row.descricao === "string"
              ? { descricao: row.descricao }
              : {}),
            ...(typeof row.categoria === "string"
              ? { categoria: row.categoria }
              : {}),
            ...(typeof row.local === "string" ? { local: row.local } : {}),
            ...(row.risco === "BAIXO" ||
            row.risco === "MEDIO" ||
            row.risco === "ALTO"
              ? { risco: row.risco }
              : {}),
            ...(typeof row.criado_em === "string"
              ? { createdAt: row.criado_em }
              : {}),
          }) satisfies VisitOccurrenceRecord,
      );
  }
  async createAttachment(
    visitId: string,
    payload: CreateVisitAttachmentInput,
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
      object_key: payload.storageKey ?? `mock-private/${municipalityId}/${id}`,
      checksum: payload.checksum ?? null,
      estado_envio: "VALIDADO_MOCK",
      storage: {
        mode: "SIMULADO",
        objectKey: payload.storageKey ?? `mock-private/${municipalityId}/${id}`,
        ...(payload.storageUrl ? { url: payload.storageUrl } : {}),
        contentStored: false,
      },
      createdAt: now(),
      status: "VALIDADO_MOCK",
    });
    return {
      id,
      visitId,
      municipalityId,
      nome: payload.nome,
      tipoMime: payload.tipoMime,
      tamanhoBytes: payload.tamanhoBytes,
      ...(payload.descricao ? { descricao: payload.descricao } : {}),
      createdAt: String(row.createdAt ?? now()),
      status: "VALIDADO_MOCK",
      storage: {
        mode: "SIMULADO",
        objectKey: payload.storageKey ?? `mock-private/${municipalityId}/${id}`,
        ...(payload.storageUrl ? { url: payload.storageUrl } : {}),
        contentStored: false,
      },
    } satisfies VisitAttachmentRecord;
  }
  async attachments(visitId: string, municipalityId: string) {
    return this.relational()
      .findMany<Row>("anexo", municipalityId, { visita_id: visitId })
      .map(
        (row) =>
          ({
            id: String(row.id),
            visitId: String(row.visita_id ?? visitId),
            municipalityId,
            nome: String(row.nome ?? ""),
            ...(typeof row.tipoMime === "string"
              ? { tipoMime: row.tipoMime }
              : {}),
            ...(typeof row.tamanhoBytes === "number"
              ? { tamanhoBytes: row.tamanhoBytes }
              : {}),
            ...(typeof row.descricao === "string"
              ? { descricao: row.descricao }
              : {}),
            ...(typeof row.createdAt === "string"
              ? { createdAt: row.createdAt }
              : {}),
            ...(row.storage && typeof row.storage === "object"
              ? { storage: row.storage as VisitAttachmentRecord["storage"] }
              : {}),
            ...(typeof row.status === "string" ? { status: row.status } : {}),
          }) satisfies VisitAttachmentRecord,
      );
  }
  async createReturn(
    payload: CreateReturnInput,
    userId: string,
    municipalityId: string,
  ) {
    const propertyId = String(payload.imovelId ?? "");
    const cycleId = String(payload.cicloId ?? "");
    const visit = (await this.visits({ propertyId, municipalityId }))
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
    return {
      id: String(row.id),
      municipalityId,
      imovelId: propertyId,
      cicloId: cycleId,
      aceId: userId,
      motivo: payload.motivo,
      ...(payload.observacao ? { observacao: payload.observacao } : {}),
      ...(payload.dataPrevista ? { dataPrevista: payload.dataPrevista } : {}),
      visitaId: String(payload.visitaId ?? visit.id),
      createdAt: String(row.createdAt ?? ""),
    } satisfies ReturnRecord;
  }
  async returns(filters: {
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
    municipalityId: string;
  }): Promise<ReturnRecord[]> {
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
        return {
          id: String(row.id),
          municipalityId: String(row.prefeitura_id),
          imovelId: String(row.imovel_id ?? ""),
          cicloId: String(row.cicloId ?? visit?.ciclo_id ?? ""),
          aceId: String(row.aceId ?? owner?.usuario_id ?? ""),
          motivo: returnReason(row.motivo),
          ...(typeof row.observacao === "string"
            ? { observacao: row.observacao }
            : {}),
          ...(typeof row.dataPrevista === "string"
            ? { dataPrevista: row.dataPrevista }
            : {}),
          visitaId: String(row.visita_origem_id ?? ""),
          ...(typeof row.createdAt === "string"
            ? { createdAt: row.createdAt }
            : {}),
        } satisfies ReturnRecord;
      })
      .filter(
        (row) =>
          (!filters.aceId || row.aceId === filters.aceId) &&
          (!filters.propertyId || row.imovelId === filters.propertyId) &&
          (!filters.cicloId || row.cicloId === filters.cicloId),
      );
  }
  async upsertAssignment(
    payload: UpsertAssignmentInput,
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
  async assignments(
    aceId: string | undefined,
    municipalityId: string,
  ): Promise<AssignmentRecord[]> {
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
          quarteiraoId: `quarteirao-${String(territory?.id ?? "")}`,
          aceId: typeof user?.usuario_id === "string" ? user.usuario_id : null,
          cicloId:
            typeof plan?.ciclo_id === "string" ? plan.ciclo_id : undefined,
        };
      })
      .filter((row) => !aceId || row.aceId === aceId);
  }
}
