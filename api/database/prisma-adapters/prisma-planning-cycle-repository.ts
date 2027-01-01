import { createHash, randomUUID } from "node:crypto";
import type { CycleRecord } from "../../modules/gestao/domain/cycle";
import type {
  CreateCycleActionInput,
  CreateCycleInput,
  CycleActionRecord,
  UpdateCycleInput,
} from "../../modules/gestao/application/planning-contracts";
import type { PlanningCycleRepository } from "../../modules/gestao/application/planning-cycle-repository";
import {
  municipalDateIso,
  municipalYear,
  resolveMunicipalTimeZone,
} from "../../core/domain/brazil-date-time";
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
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (Number.isFinite(parsed.getTime()) && dateOnly(parsed) === value)
      return parsed;
  }
  return invalid(`A data persistida ${field} é inválida.`);
};
const dateOnly = (value: Date) => value.toISOString().slice(0, 10);
// PostgreSQL DATE parameters are encoded from Date values by the Prisma
// runtime. Noon UTC avoids a previous-day conversion in negative UTC offsets.
const databaseDate = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day, 12));
function provisionedCycleId(
  prefeituraId: string,
  year: number,
  number: number,
) {
  const hex = createHash("sha256")
    .update(`vigia-cycle:${prefeituraId}:${year}:${number}`)
    .digest("hex")
    .slice(0, 32)
    .split("");
  hex[12] = "8";
  hex[16] = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  const value = hex.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}
function publicName(start: Date, end: Date): string {
  const first = start.toISOString().slice(0, 10);
  const last = end.toISOString().slice(0, 10);
  return `Ciclo ${first} a ${last}`;
}
function currentStatus(
  start: Date,
  end: Date,
  timeZone: string,
  now = new Date(),
): CycleRecord["status"] {
  const today = municipalDateIso(now, timeZone);
  if (today < dateOnly(start)) return "PLANEJADO";
  if (today > dateOnly(end)) return "ENCERRADO";
  return "ATIVO";
}
function overlapsYear(row: Row, year: number): boolean {
  const start = dateOnly(date(row.periodo_inicio, "periodo_inicio"));
  const end = dateOnly(date(row.periodo_fim, "periodo_fim"));
  return start <= `${year}-12-31` && end >= `${year}-01-01`;
}
function mapCycle(
  row: Row,
  municipalityId: string,
  actions: readonly Row[],
  timeZone: string,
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
    status: currentStatus(start, end, timeZone),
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
  return databaseDate(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate(),
  );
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
  private async municipalityTimeZone(
    municipalityId: string,
    prefeituraId: string,
  ): Promise<string> {
    return withPrismaTenant(municipalityId, async (client) => {
      const prefeitura = (
        await prismaFindMany(client, "prefeitura", {
          where: { id: prefeituraId },
          take: 1,
        })
      )[0];
      const municipio = prefeitura?.municipio_id
        ? (
            await prismaFindMany(client, "municipio", {
              where: { id: prefeitura.municipio_id },
              take: 1,
            })
          )[0]
        : undefined;
      const configurations = await prismaFindMany(
        client,
        "versao_configuracao_municipal",
        {
          where: {
            prefeitura_id: prefeituraId,
            chave: "PARAMETROS_MUNICIPAIS",
          },
        },
      );
      const latest = configurations.reduce<Row | null>((current, candidate) => {
        if (!current) return candidate;
        return Number(candidate.versao) > Number(current.versao)
          ? candidate
          : current;
      }, null);
      const parameters =
        latest?.parametros &&
        typeof latest.parametros === "object" &&
        !Array.isArray(latest.parametros)
          ? (latest.parametros as Row)
          : {};
      return resolveMunicipalTimeZone(
        prefeitura?.fuso_horario ??
          prefeitura?.time_zone ??
          prefeitura?.timezone ??
          municipio?.fuso_horario ??
          municipio?.time_zone ??
          municipio?.timezone ??
          parameters.timeZone ??
          parameters.timezone ??
          parameters.fusoHorario ??
          parameters.defaultZone,
      );
    });
  }

  async resolveYearForMunicipality(
    municipalityId: string,
    now = new Date(),
  ): Promise<number> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const timeZone = await this.municipalityTimeZone(
      municipalityId,
      prefeituraId,
    );
    return municipalYear(now, timeZone);
  }

  async listCycles(municipalityId: string): Promise<readonly CycleRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const timeZone = await this.municipalityTimeZone(
      municipalityId,
      prefeituraId,
    );
    return withPrismaTenant(municipalityId, async (client) => {
      const cycles = await prismaFindMany(client, "ciclo", {
        where: { prefeitura_id: prefeituraId },
        orderBy: { periodo_inicio: "asc" },
      });
      const actions = await prismaFindMany(client, "acao_ciclo", {
        where: { prefeitura_id: prefeituraId },
      });
      return cycles.map((row) =>
        mapCycle(row, municipalityId, actions, timeZone),
      );
    });
  }

  async ensureCyclesForYear(
    municipalityId: string,
    year: number,
  ): Promise<readonly CycleRecord[]> {
    if (!Number.isInteger(year) || year < 1900 || year > 9998)
      return invalid("O ano do ciclo é inválido.");
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const timeZone = await this.municipalityTimeZone(
      municipalityId,
      prefeituraId,
    );
    return withPrismaTenant(municipalityId, async (client) => {
      const allCycles = await prismaFindMany(client, "ciclo", {
        where: { prefeitura_id: prefeituraId },
        orderBy: { periodo_inicio: "asc" },
      });
      const generatedIds = Array.from({ length: 6 }, (_, number) =>
        provisionedCycleId(prefeituraId, year, number),
      );
      const generatedIdSet = new Set(generatedIds);
      const existing = allCycles.filter((row) => {
        if (typeof row.id !== "string") return false;
        if (generatedIdSet.has(row.id)) return true;
        return overlapsYear(row, year);
      });

      // Materialize the year only when it is wholly absent. Existing cycles,
      // including intentional partial sets and edited periods, are preserved.
      if (existing.length === 0) {
        const data = Array.from({ length: 6 }, (_, number) => ({
          id: provisionedCycleId(prefeituraId, year, number),
          prefeitura_id: prefeituraId,
          periodo_inicio: databaseDate(year, number * 2, 1),
          periodo_fim: databaseDate(year, number * 2 + 2, 0),
          regra_calendario_versao: null,
        }));
        const cyclesModel = prismaModel(client, "ciclo");
        await Promise.all(
          data.map((cycle) =>
            cyclesModel.upsert({
              create: cycle,
              update: {},
              conflictOn: ["prefeitura_id", "id"],
            }),
          ),
        );
      } else {
        // Repair only untouched system-provisioned rows with the exact prior
        // one-day-shifted ranges. Customized cycles are left intact.
        const cyclesModel = prismaModel(client, "ciclo");
        await Promise.all(
          Array.from({ length: 6 }, (_, number) => {
            const id = provisionedCycleId(prefeituraId, year, number);
            const row = allCycles.find((item) => item.id === id);
            if (!row) return Promise.resolve();
            const expectedStart = databaseDate(year, number * 2, 1);
            const expectedEnd = databaseDate(year, number * 2 + 2, 0);
            const shiftedStart = dateOnly(
              new Date(expectedStart.getTime() - 24 * 60 * 60 * 1000),
            );
            const shiftedEnd = dateOnly(
              new Date(expectedEnd.getTime() - 24 * 60 * 60 * 1000),
            );
            if (
              dateOnly(date(row.periodo_inicio, "periodo_inicio")) !==
                shiftedStart ||
              dateOnly(date(row.periodo_fim, "periodo_fim")) !== shiftedEnd
            )
              return Promise.resolve();
            return cyclesModel.upsert({
              create: {
                id,
                prefeitura_id: prefeituraId,
                periodo_inicio: expectedStart,
                periodo_fim: expectedEnd,
                regra_calendario_versao: null,
              },
              update: {
                periodo_inicio: expectedStart,
                periodo_fim: expectedEnd,
              },
              conflictOn: ["prefeitura_id", "id"],
            });
          }),
        );
      }
      const [cycles, actions] = await Promise.all([
        prismaFindMany(client, "ciclo", {
          where: { prefeitura_id: prefeituraId },
          orderBy: { periodo_inicio: "asc" },
        }),
        prismaFindMany(client, "acao_ciclo", {
          where: { prefeitura_id: prefeituraId },
        }),
      ]);
      return cycles
        .filter((row) => {
          if (typeof row.id !== "string") return false;
          if (generatedIdSet.has(row.id)) return true;
          return overlapsYear(row, year);
        })
        .map((row) => mapCycle(row, municipalityId, actions, timeZone));
    });
  }

  async findCycle(
    municipalityId: string,
    cycleId: string,
  ): Promise<CycleRecord | null> {
    if (!uuidPattern.test(cycleId)) return null;
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const timeZone = await this.municipalityTimeZone(
      municipalityId,
      prefeituraId,
    );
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
      return mapCycle(row, municipalityId, actions, timeZone);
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
    const timeZone = await this.municipalityTimeZone(
      municipalityId,
      prefeituraId,
    );
    return withPrismaTenant(municipalityId, async (client) => {
      const row = await prismaModel(client, "ciclo").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        periodo_inicio: start,
        periodo_fim: end,
        regra_calendario_versao: null,
      });
      return mapCycle(row, municipalityId, [], timeZone);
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
    const timeZone = await this.municipalityTimeZone(
      municipalityId,
      prefeituraId,
    );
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
      return row ? mapCycle(row, municipalityId, actions, timeZone) : null;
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
