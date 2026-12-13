import type { Express, Request } from "express";
import type { ApiRouteServices } from "../../../../core/adapters/http/module-route-services";
import { calculateTerritorialCoverage } from "../../../../backend/domain/reporting/territorial-coverage";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    resolveReportPeriod,
    municipalCatalog,
    aceOperations,
    propertyQueries,
    catalogData,
    resourceInScope,
    userInScope,
    operationalReportSnapshot,
    municipalityName,
    defaultCycleId,
    cycleBelongsToMunicipality,
    isValidDateOnly,
    weeklyReportHandler,
    cycleReportHandler,
    crypto,
    requirePermission,
  } = context;

  app.get(
    "/v1/:municipalityId/relatorios/diario",
    requirePermission("reports:read"),
    async (request, response) => {
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const requestedDate = request.query.data
        ? String(request.query.data)
        : undefined;
      if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate))
        return response.status(400).json({
          error: {
            code: "INVALID_REPORT_DATE",
            message: "Informe a data no formato AAAA-MM-DD.",
          },
        });
      if (requestedDate && !isValidDateOnly(requestedDate))
        return response.status(400).json({
          error: {
            code: "INVALID_REPORT_DATE",
            message: "A data informada não existe no calendário.",
          },
        });
      const requestedAceId = request.query.aceId
        ? String(request.query.aceId)
        : undefined;
      if (
        requestedAceId &&
        !catalogData.usuarios.some(
          (user) =>
            user.id === requestedAceId &&
            user.funcao === "CAMPO" &&
            userInScope(request, user),
        )
      )
        return response.status(404).json({ error: "ACE não encontrado" });
      // ACEs consultam somente o próprio relatório; gestores podem informar
      // um ACE específico ou consultar o consolidado municipal.
      const aceId =
        request.user?.role === "AGENTE_CAMPO"
          ? request.user.id
          : requestedAceId;
      const reportCycleId =
        cicloId ?? defaultCycleId(request.user!.municipalityId);
      const cicloDoRelatorio = catalogData.ciclos.find(
        (cycle) =>
          cycle.id === reportCycleId &&
          cycle.municipalityId === request.user!.municipalityId,
      );
      if (
        requestedDate &&
        cicloDoRelatorio &&
        (requestedDate < cicloDoRelatorio.inicio ||
          requestedDate > cicloDoRelatorio.fim)
      ) {
        return response.status(400).json({
          error: {
            code: "REPORT_DATE_OUTSIDE_CYCLE",
            message:
              "A data selecionada está fora do período do ciclo informado.",
          },
        });
      }
      const snapshot = await operationalReportSnapshot(
        request.user!.municipalityId,
        reportCycleId,
        request,
      );
      const aceVisits = aceId
        ? snapshot.visits.filter((visit) => String(visit.aceId ?? "") === aceId)
        : snapshot.visits;
      const datasDisponiveis = [
        ...new Set(
          aceVisits
            .map((visit) =>
              String(visit.dataAtividade ?? visit.createdAt ?? "").slice(0, 10),
            )
            .filter(Boolean),
        ),
      ].sort();
      const todayInRecife = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Recife",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      const data = requestedDate ?? datasDisponiveis.at(-1) ?? todayInRecife;
      const visitas = data
        ? aceVisits.filter((visit) =>
            String(visit.dataAtividade ?? visit.createdAt).startsWith(data),
          )
        : aceVisits;
      const propertiesById = new Map(
        snapshot.properties.map((property) => [String(property.id), property]),
      );
      const shortPropertyType = (type: unknown) => {
        switch (String(type ?? "").toUpperCase()) {
          case "RESIDENCIAL":
            return "RES";
          case "PREDIO":
            return "PRD";
          case "COMERCIAL":
            return "COM";
          case "TERRENO":
            return "TB";
          case "ESCOLA":
            return "ESC";
          case "UBS":
            return "UBS";
          case "IGREJA":
            return "IGR";
          case "INDUSTRIAL":
            return "IND";
          case "PONTO_ESTRATEGICO":
            return "PE";
          default:
            return "OUT";
        }
      };
      const rows = visitas.map((visit) => {
        const property = propertiesById.get(String(visit.imovelId));
        const form = (visit.formulario ?? {}) as Record<string, unknown>;
        const deposits = (form.depositos ?? {
          A1: form.deposito_A1,
          A2: form.deposito_A2,
          B: form.deposito_B,
          C: form.deposito_C,
          D1: form.deposito_D1,
          D2: form.deposito_D2,
          E: form.deposito_E,
        }) as Record<string, unknown>;
        const activityDate = String(
          visit.dataAtividade ?? visit.createdAt ?? "",
        );
        return [
          property?.block ?? "",
          "",
          "",
          property?.street ?? "",
          property?.number ?? "",
          "",
          "",
          shortPropertyType(property?.type),
          form.horaEntrada ?? activityDate.slice(11, 16),
          visit.acesso === "REALIZADO" ? "N" : "R",
          visit.acesso === "RECUSA"
            ? "R"
            : visit.acesso === "FECHADO"
              ? "F"
              : "",
          ...["A1", "A2", "B", "C", "D1", "D2", "E"].map((key) =>
            Number(deposits[key] ?? 0),
          ),
          form.imovelInspecionado === true || form.imovelInspecionado === "S"
            ? "S"
            : "N",
          form.amostraInicial ?? 0,
          form.amostraFinal ?? 0,
          form.quantidadeTubitos ?? 0,
          form.depositosEliminados ?? 0,
          form.imovelTratado === true || form.imovelTratado === "S" ? "S" : "N",
          form.larvicida1Tipo ?? "",
          form.larvicida1Quantidade ?? 0,
          form.larvicida1Depositos ?? 0,
          form.larvicida2Tipo ?? "",
          form.larvicida2Quantidade ?? 0,
          form.perifocalTipo ?? "",
          form.perifocalCargas ?? 0,
        ];
      });
      const forms = visitas.map(
        (visit) => (visit.formulario ?? {}) as Record<string, unknown>,
      );
      const depositTypes = ["A1", "A2", "B", "C", "D1", "D2", "E"] as const;
      const depositValues = (form: Record<string, unknown>) => {
        const nested = (form.depositos ?? {}) as Record<string, unknown>;
        return depositTypes.map((type) =>
          Number(nested[type] ?? form[`deposito_${type}`] ?? 0),
        );
      };
      const depositsByType = depositTypes.map((_, index) =>
        forms.reduce((total, form) => total + depositValues(form)[index], 0),
      );
      const inspectedDeposits = depositsByType.reduce(
        (total, value) => total + value,
        0,
      );
      const samples = forms.reduce(
        (total, form) => total + Number(form.quantidadeTubitos ?? 0),
        0,
      );
      const treatedForms = forms.filter(
        (form) => form.imovelTratado === true || form.imovelTratado === "S",
      );
      const treated = treatedForms.length;
      const completedVisits = visitas.filter(
        (visit) => visit.acesso === "REALIZADO",
      );
      const refusals = visitas.filter(
        (visit) => visit.acesso === "RECUSA",
      ).length;
      const closed = visitas.filter(
        (visit) => visit.acesso === "FECHADO",
      ).length;
      const inspections = forms.filter(
        (form) =>
          form.imovelInspecionado === true || form.imovelInspecionado === "S",
      ).length;
      const countPropertyTypes = (types: string[]) =>
        completedVisits.filter((visit) =>
          types.includes(
            String(propertiesById.get(String(visit.imovelId))?.type ?? ""),
          ),
        ).length;
      const sumForm = (key: string) =>
        forms.reduce((total, form) => total + Number(form[key] ?? 0), 0);
      const uniqueFormText = (key: string) =>
        [
          ...new Set(
            forms.map((form) => String(form[key] ?? "")).filter(Boolean),
          ),
        ].join(" + ");
      const workedBlocks = [
        ...new Set(
          visitas
            .map((visit) => propertiesById.get(String(visit.imovelId))?.block)
            .filter((value): value is number => typeof value === "number"),
        ),
      ];
      const completedBlocks = workedBlocks.filter((block) => {
        const blockProperties = snapshot.properties.filter(
          (property) => property.block === block,
        );
        return (
          blockProperties.length > 0 &&
          blockProperties.every((property) =>
            visitas.some(
              (visit) =>
                visit.imovelId === property.id && visit.acesso === "REALIZADO",
            ),
          )
        );
      });
      const generatedAt = new Date().toISOString();
      const generationId = crypto.randomUUID();
      const localeDate = data.split("-").reverse().join("/");
      const neighborhoods = [
        ...new Set(
          visitas
            .map(
              (visit) =>
                propertiesById.get(String(visit.imovelId))?.neighborhood,
            )
            .filter((value): value is string => Boolean(value)),
        ),
      ];
      const zones = [
        ...new Set(
          neighborhoods
            .map(
              (name) =>
                catalogData.territorios.find(
                  (territory) =>
                    territory.municipalityId === request.user!.municipalityId &&
                    territory.nome === name,
                )?.zona,
            )
            .filter(
              (value): value is "Urbana" | "Rural" =>
                value === "Urbana" || value === "Rural",
            ),
        ),
      ];
      const zoneLabel =
        zones.length > 1 ? "Mista" : (zones[0] ?? "Não informado");
      const agentName = aceId
        ? (catalogData.usuarios.find((user) => user.id === aceId)?.nome ??
          aceId)
        : "Consolidado municipal";
      return response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          cicloId: reportCycleId,
          data,
          visitas: visitas.length,
          retornos: snapshot.returns
            .filter((item) => !aceId || item.aceId === aceId)
            .filter((item) => String(item.createdAt ?? "").startsWith(data))
            .length,
          amostras: forms.filter(
            (form) => Number(form.quantidadeTubitos ?? 0) > 0,
          ).length,
          datasDisponiveis,
          aceId: aceId ?? null,
          origem: "MOCK",
          generatedAt,
          generationId,
          templateVersion: "resumo-diario-v1",
          parameters: {
            data,
            cicloId: reportCycleId,
            aceId: aceId ?? null,
            municipalityId: request.user!.municipalityId,
          },
          metadata: {
            municipio: municipalityName(request.user!.municipalityId),
            localidade:
              neighborhoods.join(", ") ||
              municipalityName(request.user!.municipalityId),
            categoria:
              zoneLabel === "Rural"
                ? "2–outros"
                : zoneLabel === "Mista"
                  ? "1/2–mista"
                  : "1–sede",
            zona: zoneLabel,
            tipo:
              zoneLabel === "Rural"
                ? "2–outros"
                : zoneLabel === "Mista"
                  ? "1/2–mista"
                  : "1–sede",
            concluida: visitas.length ? "S–sim" : "N–não",
            dataAtividade: localeDate,
            cicloAno: reportCycleId,
            agente: agentName,
            supervisor: "Gestor ACE",
          },
          totals: {
            properties: visitas.length,
            completed: completedVisits.length,
            refusals,
            closed,
            inspectedDeposits,
            samples,
            treated,
          },
          rows,
          fieldSummary: {
            propertiesByType: [
              countPropertyTypes(["RESIDENCIAL"]),
              countPropertyTypes(["COMERCIAL"]),
              countPropertyTypes(["TERRENO"]),
              countPropertyTypes(["PONTO_ESTRATEGICO"]),
              countPropertyTypes([
                "PREDIO",
                "ESCOLA",
                "UBS",
                "IGREJA",
                "INDUSTRIAL",
                "OUTRO",
              ]),
              completedVisits.length,
            ],
            properties: [
              treatedForms.filter(
                (form) =>
                  Number(form.larvicida1Quantidade ?? 0) +
                    Number(form.larvicida2Quantidade ?? 0) >
                  0,
              ).length,
              forms.filter((form) => Number(form.perifocalCargas ?? 0) > 0)
                .length,
              inspections,
              refusals + closed,
            ],
            samples: [samples],
            pending: [refusals, closed],
            depositsInspected: [...depositsByType, inspectedDeposits],
            depositsTreated: [
              sumForm("depositosEliminados"),
              uniqueFormText("larvicida1Tipo"),
              sumForm("larvicida1Quantidade"),
              sumForm("larvicida1Depositos"),
              uniqueFormText("larvicida2Tipo"),
              sumForm("larvicida2Quantidade"),
              sumForm("larvicida2Depositos"),
              sumForm("perifocalCargas"),
            ],
            adulticide: [
              uniqueFormText("perifocalTipo"),
              sumForm("perifocalCargas"),
            ],
            workedBlocks: workedBlocks.join(", ") || "—",
            completedBlocks: completedBlocks.join(", ") || "—",
          },
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/relatorios/semanal",
    requirePermission("reports:read"),
    weeklyReportHandler,
  );

  app.get(
    "/v1/:municipalityId/relatorios/ciclo",
    requirePermission("reports:read"),
    cycleReportHandler,
  );

  app.get(
    "/v1/:municipalityId/relatorios/periodo",
    requirePermission("reports:read"),
    (request, response) => {
      const resolution = resolveReportPeriod.execute({
        period: String(request.query.periodo ?? ""),
        reference: String(request.query.referencia ?? ""),
        municipalityId: request.user!.municipalityId,
        aceId: request.query.aceId ? String(request.query.aceId) : undefined,
        cycles: municipalCatalog.cycles(),
      });
      if ("error" in resolution) {
        return response
          .status(resolution.status)
          .json({ error: resolution.error });
      }
      const delegatedRequest = Object.create(request) as Request;
      Object.defineProperty(delegatedRequest, "query", {
        value: resolution.query,
      });
      return resolution.report === "CICLO"
        ? cycleReportHandler(delegatedRequest, response)
        : weeklyReportHandler(delegatedRequest, response);
    },
  );

  app.get(
    "/v1/:municipalityId/usuarios/aces/:id/historico",
    requirePermission("reports:read"),
    async (request, response) => {
      const aceId = String(request.params.id);
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      const cicloDeCobertura =
        cicloId ?? defaultCycleId(request.user!.municipalityId);
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      if (
        !catalogData.usuarios.some(
          (user) =>
            user.id === aceId &&
            user.funcao === "CAMPO" &&
            userInScope(request, user),
        )
      )
        return response.status(404).json({ error: "ACE não encontrado" });
      if (request.user?.role === "AGENTE_CAMPO" && aceId !== request.user.id)
        return response.status(404).json({ error: "ACE não encontrado" });
      const visits = aceOperations
        .visitsByAce(aceId, request.user!.municipalityId)
        .filter(
          (visit) =>
            !cicloId ||
            String(
              visit.cicloId ?? defaultCycleId(request.user!.municipalityId),
            ) === cicloId,
        );
      const properties = (
        await propertyQueries.list.execute({
          assignedAceId: aceId,
          municipalityId: request.user!.municipalityId,
        })
      ).filter(
        (property) =>
          property.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, property),
      );
      const coverage = calculateTerritorialCoverage(
        properties.map((property) => property.id),
        visits
          .filter(
            (visit) =>
              String(visit.cicloId ?? cicloDeCobertura) === cicloDeCobertura,
          )
          .map((visit) => String(visit.imovelId)),
      );
      return response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          aceId,
          cicloId: cicloDeCobertura,
          visitas: visits,
          visitados: coverage.visited,
          atribuidos: coverage.total,
          pendentes: coverage.pending,
          cobertura: coverage.percentage,
          retornos: aceOperations.returns({
            aceId,
            cicloId,
            municipalityId: request.user!.municipalityId,
          }),
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/me/historico",
    requirePermission("visits:read"),
    async (request, response) => {
      const aceId = request.user?.id ?? "";
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const data = request.query.data ? String(request.query.data) : undefined;
      const semana = request.query.semana
        ? String(request.query.semana)
        : undefined;
      const isoWeek = (value: string) => {
        const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
        if (Number.isNaN(date.getTime())) return "";
        const thursday = new Date(date);
        thursday.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
        const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
        const week = Math.ceil(
          ((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
        );
        return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
      };
      const visits = aceOperations
        .visitsByAce(aceId, request.user!.municipalityId)
        .filter((visit) => {
          if (visit.aceId !== request.user!.id) return false;
          if (cicloId && String(visit.cicloId ?? "") !== cicloId) return false;
          const date = String(visit.dataAtividade ?? visit.createdAt ?? "");
          if (data && !date.startsWith(data)) return false;
          if (semana && isoWeek(date) !== semana) return false;
          return true;
        });
      const properties = (
        await propertyQueries.list.execute({
          assignedAceId: aceId,
          municipalityId: request.user!.municipalityId,
        })
      ).filter(
        (property) =>
          property.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, property),
      );
      return response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          aceId,
          visitas: visits,
          retornos: aceOperations.returns({
            aceId,
            cicloId,
            municipalityId: request.user!.municipalityId,
          }),
          atribuidos: properties.length,
          visitados: new Set(visits.map((visit) => visit.imovelId)).size,
        },
      });
    },
  );
}
