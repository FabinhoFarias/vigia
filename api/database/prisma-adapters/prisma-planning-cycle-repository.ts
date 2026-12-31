import { randomUUID } from "node:crypto";
import type { CycleRecord } from "../../modules/gestao/domain/cycle";
import type {
  CreateCycleActionInput,
  CreateCycleInput,
  CycleActionRecord,
  UpdateCycleInput,
} from "../../modules/gestao/application/planning-contracts";
import type { PlanningCycleRepository } from "../../modules/gestao/application/planning-cycle-repository";
import { PrismaPersistenceError } from "../prisma/prisma-errors";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";

type Row = Record<string, unknown>;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const invalid = (message: string): never => {
  throw new PrismaPersistenceError(message, "PERSISTENCE_CHECK_CONFLICT", 409);
};
const date = (value: unknown, field: string): Date => {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime()))
    return invalid(`A data persistida ${field} é inválida.`);
  return value;
};
const dateOnly = (value: Date) => value.toISOString().slice(0, 10);
function publicName(start: Date, end: Date): string {
  const first = start.toISOString().slice(0, 10);
  const last = end.toISOString().slice(0, 10);
  return `Ciclo ${first} a ${last}`;
}
function currentStatus(
  start: Date,
  end: Date,
  now = new Date(),
): CycleRecord["status"] {
  const today = dateOnly(now);
  if (today < dateOnly(start)) return "PLANEJADO";
  if (today > dateOnly(end)) return "ENCERRADO";
  return "ATIVO";
}
function mapCycle(
  row: Row,
  municipalityId: string,
  actions: readonly Row[],
): CycleRecord {
  if (typeof row.id !== "string")
    return invalid("O ciclo persistido possui identificador inválido.");
  const start = date(row.periodo_inicio, "periodo_inicio");
  const end = date(row.periodo_fim, "periodo_fim");
  if (start > end) return invalid("O período persistido do ciclo é inválido.");
  return {
    id: row.id,
    municipalityId,
    nome: publicName(start, end),
    inicio: dateOnly(start),
    fim: dateOnly(end),
    status: currentStatus(start, end),
    atividades: actions
      .filter((item) => item.ciclo_id === row.id)
      .map((item) => {
        if (typeof item.titulo !== "string")
          return invalid("Uma ação do ciclo possui título inválido.");
        return item.titulo;
      }),
  };
}
function dateInput(value: string, field: string): Date {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(parsed.getTime()) ||
    dateOnly(parsed) !== value
  )
    return invalid(`O campo ${field} deve conter uma data ISO válida.`);
  return parsed;
}
function assertRepresentable(values: Partial<CreateCycleInput>): void {
  if (values.modalidades?.length || values.observacao?.trim())
    return invalid(
      "O schema atual de Ciclo não persiste modalidades nem observação.",
    );
  if (
    values.nome?.trim() &&
    values.inicio &&
    values.fim &&
    values.nome.trim() !==
      publicName(
        dateInput(values.inicio, "inicio"),
        dateInput(values.fim, "fim"),
      )
  )
    return invalid(
      "O schema atual de Ciclo persiste apenas o período; o nome é derivado das datas.",
    );
}
function mapAction(row: Row, municipalityId: string): CycleActionRecord {
  const required = (key: string) => {
    const value = row[key];
    if (typeof value !== "string" || !value.trim())
      return invalid(`A ação persistida possui ${key} inválido.`);
    return value;
  };
  const result: CycleActionRecord = {
    id: required("id"),
    municipalityId,
    cicloId: required("ciclo_id"),
    titulo: required("titulo"),
    tipo: required("tipo"),
  };
  if (typeof row.descricao === "string") result.descricao = row.descricao;
  if (typeof row.territorio_id === "string")
    result.territorioId = row.territorio_id;
  if (row.prazo instanceof Date)
    result.dataFim = dateOnly(date(row.prazo, "prazo"));
  if (row.criada_em instanceof Date)
    result.criadoEm = row.criada_em.toISOString();
  return result;
}

/** Repositório relacional de ciclos e ações, sempre dentro do escopo RLS da prefeitura. */
export class PrismaPlanningCycleRepository implements PlanningCycleRepository {
  async listCycles(municipalityId: string): Promise<readonly CycleRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const cycles = await prismaFindMany(client, "ciclo", {
        where: { prefeitura_id: prefeituraId },
        orderBy: { periodo_inicio: "asc" },
      });
      const actions = await prismaFindMany(client, "acao_ciclo", {
        where: { prefeitura_id: prefeituraId },
      });
      return cycles.map((row) => mapCycle(row, municipalityId, actions));
    });
  }

  async ensureCyclesForYear(
    municipalityId: string,
    year: number,
  ): Promise<readonly CycleRecord[]> {
    if (!Number.isInteger(year) || year < 1900 || year > 9998)
      return invalid("O ano do ciclo é inválido.");
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      for (let number = 0; number < 6; number += 1) {
        const start = new Date(Date.UTC(year, number * 2, 1));
        const end = new Date(Date.UTC(year, number * 2 + 2, 0));
        const found = await prismaFindMany(client, "ciclo", {
          where: {
            prefeitura_id: prefeituraId,
            periodo_inicio: start,
            periodo_fim: end,
          },
          take: 1,
        });
        if (!found.length)
          await prismaModel(client, "ciclo").create({
            id: randomUUID(),
            prefeitura_id: prefeituraId,
            periodo_inicio: start,
            periodo_fim: end,
            regra_calendario_versao: null,
          });
      }
      const [cycles, actions] = await Promise.all([
        prismaFindMany(client, "ciclo", {
          where: {
            prefeitura_id: prefeituraId,
            periodo_inicio: {
              gte: new Date(Date.UTC(year, 0, 1)),
              lte: new Date(Date.UTC(year, 11, 31)),
            },
          },
          orderBy: { periodo_inicio: "asc" },
        }),
        prismaFindMany(client, "acao_ciclo", {
          where: { prefeitura_id: prefeituraId },
        }),
      ]);
      return cycles.map((row) => mapCycle(row, municipalityId, actions));
    });
  }

  async findCycle(
    municipalityId: string,
    cycleId: string,
  ): Promise<CycleRecord | null> {
    if (!uuidPattern.test(cycleId)) return null;
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const row = (
        await prismaFindMany(client, "ciclo", {
          where: { prefeitura_id: prefeituraId, id: cycleId },
          take: 1,
        })
      )[0];
      if (!row) return null;
      const actions = await prismaFindMany(client, "acao_ciclo", {
        where: { prefeitura_id: prefeituraId, ciclo_id: cycleId },
      });
      return mapCycle(row, municipalityId, actions);
    });
  }

  async createCycle(
    municipalityId: string,
    _actorId: string,
    values: CreateCycleInput,
  ): Promise<CycleRecord> {
    assertRepresentable(values);
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const start = dateInput(values.inicio, "inicio");
    const end = dateInput(values.fim, "fim");
    if (start > end)
      return invalid("O início do ciclo deve ser anterior ao fim.");
    return withPrismaTenant(municipalityId, async (client) => {
      const row = await prismaModel(client, "ciclo").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        periodo_inicio: start,
        periodo_fim: end,
        regra_calendario_versao: null,
      });
      return mapCycle(row, municipalityId, []);
    });
  }

  async updateCycle(
    municipalityId: string,
    cycleId: string,
    values: UpdateCycleInput,
  ): Promise<CycleRecord | null> {
    assertRepresentable(values);
    const before = await this.findCycle(municipalityId, cycleId);
    if (!before) return null;
    const start = dateInput(values.inicio ?? before.inicio, "inicio");
    const end = dateInput(values.fim ?? before.fim, "fim");
    if (start > end)
      return invalid("O início do ciclo deve ser anterior ao fim.");
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      await prismaModel(client, "ciclo").upsert({
        create: {
          id: cycleId,
          prefeitura_id: prefeituraId,
          periodo_inicio: start,
          periodo_fim: end,
          regra_calendario_versao: null,
        },
        update: { periodo_inicio: start, periodo_fim: end },
        conflictOn: ["prefeitura_id", "id"],
      });
      const actions = await prismaFindMany(client, "acao_ciclo", {
        where: { prefeitura_id: prefeituraId, ciclo_id: cycleId },
      });
      const row = (
        await prismaFindMany(client, "ciclo", {
          where: { prefeitura_id: prefeituraId, id: cycleId },
          take: 1,
        })
      )[0];
      return row ? mapCycle(row, municipalityId, actions) : null;
    });
  }

  async publishCycle(
    municipalityId: string,
    cycleId: string,
  ): Promise<CycleRecord | null> {
    const cycle = await this.findCycle(municipalityId, cycleId);
    if (!cycle) return null;
    return invalid(
      "O schema atual não persiste estado de publicação de ciclo; nenhuma alteração foi aplicada.",
    );
  }

  async addCycleAction(
    municipalityId: string,
    cycleId: string,
    actorId: string,
    values: CreateCycleActionInput,
  ): Promise<CycleActionRecord> {
    if (values.bairroId)
      return invalid(
        "A ação do ciclo aceita território, mas o schema não persiste bairro.",
      );
    if (values.dataInicio)
      return invalid(
        "O schema atual de ação do ciclo persiste somente a data final.",
      );
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    if (!uuidPattern.test(cycleId))
      return invalid("O ciclo informado possui identificador inválido.");
    return withPrismaTenant(municipalityId, async (client) => {
      const actor = await prismaFindMany(client, "vinculo_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          usuario_id: actorId,
          status: "ATIVO",
        },
        take: 2,
      });
      if (actor.length !== 1)
        return invalid(
          "O autor não possui vínculo ativo único nesta prefeitura.",
        );
      const territoryId: string | null = values.territorioId ?? null;
      if (territoryId && !uuidPattern.test(territoryId))
        return invalid("O território informado possui identificador inválido.");
      let assigneeLinkId: string | null = null;
      if (values.aceId) {
        const assignees = await prismaFindMany(client, "vinculo_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            usuario_id: values.aceId,
            status: "ATIVO",
          },
          take: 2,
        });
        if (assignees.length !== 1)
          return invalid(
            "O responsável não possui vínculo ativo único nesta prefeitura.",
          );
        assigneeLinkId = String(assignees[0]!.id);
      }
      const action = await prismaModel(client, "acao_ciclo").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        ciclo_id: cycleId,
        titulo: values.titulo,
        descricao: values.descricao ?? null,
        tipo: values.tipo,
        territorio_id: territoryId,
        responsavel_id: assigneeLinkId,
        prazo: values.dataFim ? dateInput(values.dataFim, "dataFim") : null,
        prioridade: "NORMAL",
        status: "OPEN",
        autor_id: actor[0]!.id,
      });
      return mapAction(action, municipalityId);
    });
  }

  async listCycleActions(
    municipalityId: string,
    cycleId: string,
  ): Promise<readonly CycleActionRecord[]> {
    if (!uuidPattern.test(cycleId)) return [];
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) =>
      (
        await prismaFindMany(client, "acao_ciclo", {
          where: { prefeitura_id: prefeituraId, ciclo_id: cycleId },
          orderBy: { criada_em: "asc" },
        })
      ).map((row) => mapAction(row, municipalityId)),
    );
  }
}
