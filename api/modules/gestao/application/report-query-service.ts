import type { OperationalRecord } from "../../../core/domain/operational-record";
import type { IdentityPrincipal } from "../../../core/domain/identity/session";
import type { ReportProperty } from "../domain/operational-report-snapshot";
import { generateDailyOperationalReport } from "./daily-report";
import {
  filterAceHistory,
  summarizeAceHistory,
  summarizePersonalVisitHistory,
} from "./ace-history";
import {
  generateWeeklyOperationalReport,
  generateCycleOperationalReport,
} from "./periodic-reports";
import type {
  ResolveReportPeriodInput,
  ResolveReportPeriodPort,
} from "./report-period";

export type ReportActor = IdentityPrincipal;
export interface ReportQueryResult {
  status: number;
  body: { data?: unknown; error?: { code?: string; message: string } | string };
}
export interface ReportQueryPorts {
  cycles: () => readonly {
    id: string;
    municipalityId: string;
    inicio: string;
    fim: string;
    status: string;
  }[];
  users: () => readonly {
    id: string;
    nome?: string;
    funcao: string;
    [key: string]: unknown;
  }[];
  territories: () => readonly {
    municipalityId: string;
    nome: string;
    zona?: string;
    [key: string]: unknown;
  }[];
  visits: {
    visitsByAce(aceId: string, municipalityId: string): OperationalRecord[];
    returns(filters: {
      aceId?: string;
      cicloId?: string;
      municipalityId: string;
    }): OperationalRecord[];
  };
  properties: {
    list: {
      execute(query: {
        municipalityId: string;
        assignedAceId?: string;
      }): Promise<ReportProperty[]>;
    };
  };
  operationalReports: {
    execute(
      municipalityId: string,
      cycleId?: string,
    ): Promise<{
      properties: ReportProperty[];
      visits: OperationalRecord[];
      returns: OperationalRecord[];
    }>;
  };
  resolveReportPeriod: ResolveReportPeriodPort;
  isResourceInScope(actor: ReportActor, resource: object): boolean;
  isUserInScope(
    actor: ReportActor,
    user: {
      id: string;
      municipalityId: string;
      secretariaId?: string;
      unidadeIds?: string[];
    },
  ): boolean;
  generateId(): string;
}

/** Casos de consulta e montagem dos relatórios operacionais. */
export class ReportQueryService {
  constructor(private readonly ports: ReportQueryPorts) {}

  isValidDateOnly(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const timestamp = Date.parse(`${value}T00:00:00Z`);
    return (
      Number.isFinite(timestamp) &&
      new Date(timestamp).toISOString().slice(0, 10) === value
    );
  }
  defaultCycleId(municipalityId: string) {
    return (
      this.ports
        .cycles()
        .find(
          (cycle) =>
            cycle.municipalityId === municipalityId && cycle.status === "ATIVO",
        )?.id ?? ""
    );
  }
  cycleBelongsToMunicipality(cycleId: string, municipalityId: string) {
    return this.ports
      .cycles()
      .some(
        (cycle) =>
          cycle.id === cycleId && cycle.municipalityId === municipalityId,
      );
  }
  municipalityName(municipalityId: string) {
    return (
      (
        { "lagoa-de-itaenga": "Lagoa de Itaenga", recife: "Recife" } as Record<
          string,
          string
        >
      )[municipalityId] ?? municipalityId
    );
  }

  resolvePeriod(input: Omit<ResolveReportPeriodInput, "cycles">) {
    return this.ports.resolveReportPeriod.execute({
      ...input,
      cycles: this.ports.cycles(),
    });
  }

  async daily(input: {
    actor: ReportActor;
    cycleId?: string;
    date?: string;
    aceId?: string;
  }): Promise<ReportQueryResult> {
    const { actor } = input;
    if (
      input.cycleId &&
      !this.cycleBelongsToMunicipality(input.cycleId, actor.municipalityId)
    )
      return { status: 404, body: { error: "Ciclo não encontrado" } };
    if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date))
      return {
        status: 400,
        body: {
          error: {
            code: "INVALID_REPORT_DATE",
            message: "Informe a data no formato AAAA-MM-DD.",
          },
        },
      };
    if (input.date && !this.isValidDateOnly(input.date))
      return {
        status: 400,
        body: {
          error: {
            code: "INVALID_REPORT_DATE",
            message: "A data informada não existe no calendário.",
          },
        },
      };
    const ace = this.requestedAce(actor, input.aceId);
    if ("error" in ace)
      return { status: ace.status!, body: { error: ace.error } };
    const cycleId = input.cycleId ?? this.defaultCycleId(actor.municipalityId);
    const cycle = this.ports
      .cycles()
      .find(
        (item) =>
          item.id === cycleId && item.municipalityId === actor.municipalityId,
      );
    if (
      input.date &&
      cycle &&
      (input.date < cycle.inicio || input.date > cycle.fim)
    )
      return {
        status: 400,
        body: {
          error: {
            code: "REPORT_DATE_OUTSIDE_CYCLE",
            message:
              "A data selecionada está fora do período do ciclo informado.",
          },
        },
      };
    const snapshot = await this.operationalReportSnapshot(
      actor.municipalityId,
      cycleId,
      actor,
    );
    const aceId = actor.role === "AGENTE_CAMPO" ? actor.id : ace.aceId;
    const visits = aceId
      ? snapshot.visits.filter((visit) => visit.aceId === aceId)
      : snapshot.visits;
    const aceUser = aceId
      ? this.ports.users().find((user) => user.id === aceId)
      : undefined;
    const territories = this.ports
      .territories()
      .filter(
        (territory) =>
          territory.municipalityId === actor.municipalityId &&
          this.ports.isResourceInScope(actor, territory),
      );
    return {
      status: 200,
      body: {
        data: generateDailyOperationalReport({
          municipalityId: actor.municipalityId,
          municipalityName: this.municipalityName(actor.municipalityId),
          cycleId,
          requestedDate: input.date,
          aceId,
          aceName: aceUser?.nome ?? aceId,
          properties: snapshot.properties,
          visits,
          returns: snapshot.returns,
          territories,
          generatedAt: new Date().toISOString(),
          generationId: this.ports.generateId(),
        }),
      },
    };
  }

  async aceHistory(input: {
    actor: ReportActor;
    aceId: string;
    cycleId?: string;
  }) {
    const { actor, aceId, cycleId } = input;
    if (
      cycleId &&
      !this.cycleBelongsToMunicipality(cycleId, actor.municipalityId)
    )
      return { status: 404, body: { error: "Ciclo não encontrado" } };
    const ace = this.requestedAce(actor, aceId);
    if ("error" in ace)
      return { status: ace.status!, body: { error: ace.error } };
    const visits = this.ports.visits
      .visitsByAce(aceId, actor.municipalityId)
      .filter(
        (visit) =>
          !cycleId ||
          String(visit.cicloId ?? this.defaultCycleId(actor.municipalityId)) ===
            cycleId,
      );
    const properties = (
      await this.ports.properties.list.execute({
        assignedAceId: aceId,
        municipalityId: actor.municipalityId,
      })
    ).filter(
      (property) =>
        property.municipalityId === actor.municipalityId &&
        this.ports.isResourceInScope(actor, property),
    );
    const coverageCycleId =
      cycleId ?? this.defaultCycleId(actor.municipalityId);
    return {
      status: 200,
      body: {
        data: {
          ...summarizeAceHistory({
            municipalityId: actor.municipalityId,
            aceId,
            coverageCycleId,
            visits,
            assignedProperties: properties,
          }),
          cicloId: coverageCycleId,
          retornos: this.ports.visits.returns({
            aceId,
            cicloId: cycleId,
            municipalityId: actor.municipalityId,
          }),
        },
      },
    };
  }

  async personalHistory(input: {
    actor: ReportActor;
    cycleId?: string;
    date?: string;
    week?: string;
  }) {
    const { actor, cycleId, date, week } = input;
    const aceId = actor.id;
    if (
      cycleId &&
      !this.cycleBelongsToMunicipality(cycleId, actor.municipalityId)
    )
      return { status: 404, body: { error: "Ciclo não encontrado" } };
    const visits = filterAceHistory(
      this.ports.visits.visitsByAce(aceId, actor.municipalityId),
      aceId,
      { cycleId, date, week },
    );
    const properties = (
      await this.ports.properties.list.execute({
        assignedAceId: aceId,
        municipalityId: actor.municipalityId,
      })
    ).filter(
      (property) =>
        property.municipalityId === actor.municipalityId &&
        this.ports.isResourceInScope(actor, property),
    );
    return {
      status: 200,
      body: {
        data: {
          ...summarizePersonalVisitHistory({
            municipalityId: actor.municipalityId,
            aceId,
            visits,
            assignedProperties: properties,
          }),
          visitas: visits,
          retornos: this.ports.visits.returns({
            aceId,
            cicloId: cycleId,
            municipalityId: actor.municipalityId,
          }),
        },
      },
    };
  }

  async operationalReportSnapshot(
    municipalityId: string,
    cycleId: string | undefined,
    actor: ReportActor,
  ) {
    const snapshot = await this.ports.operationalReports.execute(
      municipalityId,
      cycleId,
    );
    const properties = snapshot.properties.filter(
      (property) =>
        property.municipalityId === municipalityId &&
        this.ports.isResourceInScope(actor, property) &&
        (actor.role !== "AGENTE_CAMPO" || property.assignedAceId === actor.id),
    );
    const propertyIds = new Set(properties.map((property) => property.id));
    const visits = snapshot.visits.filter(
      (visit) =>
        propertyIds.has(String(visit.imovelId ?? "")) &&
        (actor.role !== "AGENTE_CAMPO" || visit.aceId === actor.id),
    );
    return {
      properties,
      assignedProperties: properties.filter((property) =>
        Boolean(property.assignedAceId),
      ),
      visits,
      returns: snapshot.returns.filter(
        (item) =>
          propertyIds.has(String(item.imovelId ?? "")) &&
          (actor.role !== "AGENTE_CAMPO" || item.aceId === actor.id),
      ),
    };
  }

  private requestedAce(actor: ReportActor, aceId?: string) {
    const requested = actor.role === "AGENTE_CAMPO" ? actor.id : aceId;
    if (
      requested &&
      !this.ports.users().some(
        (user) =>
          user.id === requested &&
          user.funcao === "CAMPO" &&
          this.ports.isUserInScope(
            actor,
            user as unknown as {
              id: string;
              municipalityId: string;
              secretariaId?: string;
              unidadeIds?: string[];
            },
          ),
      )
    )
      return {
        error: { code: "ACE_NOT_FOUND", message: "ACE não encontrado." },
        status: 404 as const,
      };
    return { aceId: requested };
  }

  async weekly(input: {
    actor: ReportActor;
    cycleId?: string;
    aceId?: string;
    week?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<ReportQueryResult> {
    const { actor } = input;
    const cycleId = input.cycleId ?? this.defaultCycleId(actor.municipalityId);
    if (
      input.cycleId &&
      !this.cycleBelongsToMunicipality(input.cycleId, actor.municipalityId)
    )
      return { status: 404, body: { error: "Ciclo não encontrado" } };
    const ace = this.requestedAce(actor, input.aceId);
    if ("error" in ace)
      return { status: ace.status!, body: { error: ace.error } };
    const { week, startDate, endDate } = input;
    if (
      (week && !/^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(week)) ||
      (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) ||
      (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate))
    )
      return {
        status: 400,
        body: {
          error: {
            code: "INVALID_REPORT_PERIOD",
            message:
              "Informe semana ISO (AAAA-Wnn) ou intervalo de datas válido.",
          },
        },
      };
    if (
      [startDate, endDate].some((date) => date && !this.isValidDateOnly(date))
    )
      return {
        status: 400,
        body: {
          error: {
            code: "INVALID_REPORT_PERIOD",
            message: "O intervalo contém uma data inexistente.",
          },
        },
      };
    if (startDate && endDate && startDate > endDate)
      return {
        status: 400,
        body: {
          error: {
            code: "INVALID_REPORT_PERIOD",
            message: "Data inicial posterior à data final.",
          },
        },
      };
    const snapshot = await this.operationalReportSnapshot(
      actor.municipalityId,
      cycleId,
      actor,
    );
    const visits = ace.aceId
      ? snapshot.visits.filter((visit) => visit.aceId === ace.aceId)
      : snapshot.visits;
    const assignedProperties = ace.aceId
      ? snapshot.assignedProperties.filter(
          (property) => property.assignedAceId === ace.aceId,
        )
      : snapshot.assignedProperties;
    return {
      status: 200,
      body: {
        data: generateWeeklyOperationalReport({
          municipalityId: actor.municipalityId,
          cycleId,
          aceId: ace.aceId,
          visits,
          assignedProperties,
          returns: snapshot.returns,
          week,
          startDate,
          endDate,
          generatedAt: new Date().toISOString(),
          generationId: this.ports.generateId(),
        }),
      },
    };
  }

  async cycle(input: {
    actor: ReportActor;
    cycleId?: string;
    aceId?: string;
  }): Promise<ReportQueryResult> {
    const { actor } = input;
    if (
      input.cycleId &&
      !this.cycleBelongsToMunicipality(input.cycleId, actor.municipalityId)
    )
      return { status: 404, body: { error: "Ciclo não encontrado" } };
    const cycleId = input.cycleId ?? this.defaultCycleId(actor.municipalityId);
    const ace = this.requestedAce(actor, input.aceId);
    if ("error" in ace)
      return { status: ace.status!, body: { error: ace.error } };
    const snapshot = await this.operationalReportSnapshot(
      actor.municipalityId,
      cycleId,
      actor,
    );
    const visits = ace.aceId
      ? snapshot.visits.filter((visit) => visit.aceId === ace.aceId)
      : snapshot.visits;
    const assignedProperties = ace.aceId
      ? snapshot.assignedProperties.filter(
          (property) => property.assignedAceId === ace.aceId,
        )
      : snapshot.assignedProperties;
    return {
      status: 200,
      body: {
        data: generateCycleOperationalReport({
          municipalityId: actor.municipalityId,
          cycleId,
          aceId: ace.aceId,
          visits,
          assignedProperties,
          returns: snapshot.returns,
          generatedAt: new Date().toISOString(),
          generationId: this.ports.generateId(),
        }),
      },
    };
  }
}
