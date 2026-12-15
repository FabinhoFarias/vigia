import type { Express } from "express";
import type { ApiUseCases } from "../../modules/gestao";
import type { ApiRouteServices, RouteUtilities } from "../../http-contracts";
import { createApiRouteServices } from "../../hosts/http-services";

function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    municipalCatalog,
    catalogData,
    userInScope,
    municipalityName,
    requirePermission,
    residentPrivacyOperations,
    validateBody,
    residentPrivacyPolicyBodySchema,
  } = context;

  app.get(
    "/v1/:municipalityId/usuarios",
    requirePermission("users:read"),
    (request, response) =>
      response.json({
        data: catalogData.usuarios.filter((user) => userInScope(request, user)),
      }),
  );

  app.get(
    "/v1/:municipalityId/usuarios/aces",
    requirePermission("users:read"),
    (request, response) =>
      response.json({
        data: catalogData.usuarios.filter((user) => userInScope(request, user)),
      }),
  );

  app.get(
    "/v1/:municipalityId/usuarios/:id",
    requirePermission("users:read"),
    (request, response) => {
      const user = catalogData.usuarios.find(
        (item) =>
          item.id === String(request.params.id) && userInScope(request, item),
      );
      if (!user)
        return response.status(404).json({ error: "Usuário não encontrado" });
      return response.json({ data: user });
    },
  );

  app.get(
    "/v1/:municipalityId/permissoes",
    requirePermission("users:read"),
    (request, response) =>
      response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          role: request.user?.role,
          permissions: "perfil",
        },
      }),
  );

  app.get(
    "/v1/:municipalityId/configuracao-municipal",
    requirePermission("territory:read"),
    (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const organization = municipalCatalog
        .organizations()
        .find((item) => item.municipalityId === municipalityId);
      const territories = catalogData.territorios.filter(
        (item) => item.municipalityId === municipalityId,
      );
      const stock = catalogData.estoque.filter(
        (item) => item.municipalityId === municipalityId,
      );
      const moduleCatalog = [
        [
          "painel",
          "Visão geral",
          "/painel",
          "Indicadores operacionais municipais.",
        ],
        [
          "campo",
          "Operação de campo",
          "/visitas",
          "Imóveis, visitas, retornos e produção dos ACEs.",
        ],
        [
          "digitacao",
          "Digitação e relatórios",
          "/digitacao-relatorios",
          "Transcrição de fichas e consolidados.",
        ],
        [
          "mapas",
          "Mapas operacionais",
          "/mapas",
          "Camadas territoriais, imóveis e posições.",
        ],
        [
          "hotspots",
          "Hotspots",
          "/mapas",
          "Concentração espacial de eventos de campo.",
        ],
        [
          "laboratorio",
          "Laboratório",
          "/laboratorio",
          "Amostras, recebimento e resultados.",
        ],
        [
          "priorizacao",
          "Priorização territorial",
          "/priorizacao-territorial",
          "Critérios territoriais para revisão.",
        ],
        [
          "diagnostico",
          "Diagnóstico situacional",
          "/diagnostico",
          "Indicadores municipais agregados.",
        ],
        [
          "ingestao",
          "Ingestão de dados",
          "/ingestao",
          "Importação de arquivos autorizados.",
        ],
        [
          "simulacao",
          "Simulação e projeto piloto",
          "/simulacao",
          "Cenários de capacidade operacional.",
        ],
        [
          "usuarios",
          "Gestão de usuários",
          "/usuarios",
          "Perfis e vínculos de profissionais.",
        ],
      ].map(([id, label, route, description]) => ({
        id,
        label,
        route,
        description,
        enabled: true,
      }));
      const units = (organization?.unidades ?? []).map((unit) => ({
        id: unit.id,
        name: unit.id.includes("cadastro-imobiliario")
          ? "Cadastro Imobiliário"
          : unit.id.includes("rural")
            ? "Vigilância Ambiental Rural"
            : "Vigilância Ambiental Urbana",
        type: "VIGILANCIA",
        active: true,
        secretariaId: unit.secretariaId,
      }));
      const secretariats = (organization?.secretarias ?? []).map((unit) => ({
        id: unit.id,
        name: unit.nome,
      }));
      const ibgeCode =
        municipalityId === "lagoa-de-itaenga" ? "2608503" : "2611606";
      const residentPrivacy =
        residentPrivacyOperations?.configuration(municipalityId);
      response.json({
        data: {
          municipalityId,
          municipio: municipalityName(municipalityId),
          ibgeCode,
          state: "PE",
          status: "ATIVO",
          secretariats,
          units,
          modules: moduleCatalog,
          branding: {
            shortName: municipalityName(municipalityId),
            primaryColor: municipalityId === "recife" ? "#0057b8" : "#006b4f",
            secondaryColor: municipalityId === "recife" ? "#facc15" : "#dbeafe",
            logoLabel: `Brasão da Prefeitura de ${municipalityName(municipalityId)}`,
          },
          parameters: {
            cycleDays: 60,
            strategicInspectionDays: 15,
            defaultZone: "Urbana",
            epidemiologicalWeekStart: "Domingo",
          },
          catalogs: [
            { name: "Tipos de imóvel", version: "2026.1", items: 10 },
            { name: "Depósitos Aedes", version: "2026.1", items: 7 },
            { name: "Atividades antivetoriais", version: "2026.1", items: 6 },
          ],
          activityCatalog: [
            "Levantamento de índice",
            "Tratamento",
            "Recuperação",
            "Ponto estratégico",
            "Delimitação de foco",
            "Pesquisa vetorial especial",
          ],
          territoryCount: territories.length,
          productCount: stock.length,
          residentPrivacy,
          aceOptions:
            request.user?.role === "GESTOR" || request.user?.role === "ADMIN"
              ? catalogData.usuarios
                  .filter(
                    (user) =>
                      user.funcao === "CAMPO" && userInScope(request, user),
                  )
                  .map((user) => ({ id: user.id, name: user.nome }))
              : [],
          origem: "MOCK_API",
        },
      });
    },
  );

  app.put(
    "/v1/:municipalityId/configuracao-municipal",
    requirePermission("territory:manage"),
    validateBody(
      residentPrivacyPolicyBodySchema,
      "Política municipal inválida.",
    ),
    (request, response) => {
      if (!residentPrivacyOperations)
        return response
          .status(503)
          .json({ error: "Configuração indisponível." });
      const updated = residentPrivacyOperations.updateConfiguration(
        request.user!.municipalityId,
        request.body,
      );
      if (!updated)
        return response
          .status(404)
          .json({ error: "Prefeitura não encontrada." });
      return response.json({ data: updated });
    },
  );
}

export function registerAdminModule(
  app: Express,
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
) {
  registerRoutes(app, createApiRouteServices(dependencies, utilities));
}
