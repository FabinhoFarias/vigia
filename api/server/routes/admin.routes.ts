import type { Express } from "express";
import { z } from "zod";
import { PersistenceError } from "../../core/domain/persistence-error";
import type { ApiUseCases } from "../../hosts/api-use-cases";
import type { ApiRouteServices, RouteUtilities } from "../../http-contracts";
import { createApiRouteServices } from "../../hosts/http-services";

function userMutationFailure(error: unknown) {
  if (error instanceof PersistenceError)
    return {
      status: error.statusCode,
      body: { error: { code: error.code, message: error.message } },
    };
  const code = error instanceof Error ? error.message : "";
  if (code === "INSTITUTIONAL_USER_FORBIDDEN")
    return {
      status: 403,
      body: {
        error: { code: "FORBIDDEN", message: "Operação não autorizada." },
      },
    };
  if (
    code === "INSTITUTIONAL_ACCOUNT_NOT_FOUND" ||
    code === "INSTITUTIONAL_UNIT_NOT_FOUND"
  )
    return {
      status: 404,
      body: {
        error: {
          code: "NOT_FOUND",
          message: "Usuário ou unidade não encontrado nesta prefeitura.",
        },
      },
    };
  if (
    code === "INSTITUTIONAL_EMAIL_ALREADY_EXISTS" ||
    code === "INSTITUTIONAL_CPF_ALREADY_EXISTS" ||
    code === "INSTITUTIONAL_MFA_POLICY_UNSUPPORTED"
  )
    return {
      status: 409,
      body: {
        error: {
          code,
          message:
            code === "INSTITUTIONAL_MFA_POLICY_UNSUPPORTED"
              ? "A exigência de MFA ainda não está disponível no cadastro institucional."
              : "Já existe um cadastro com os dados informados.",
        },
      },
    };
  if (
    [
      "INSTITUTIONAL_USER_INVALID_INPUT",
      "INSTITUTIONAL_ROLE_INVALID",
      "INSTITUTIONAL_CPF_INVALID",
      "INSTITUTIONAL_OPERATIONAL_FUNCTION_INVALID",
    ].includes(code)
  )
    return {
      status: 400,
      body: {
        error: { code, message: "Confira os dados informados para o usuário." },
      },
    };
  return {
    status: 503,
    body: {
      error: {
        code: "IDENTITY_UNAVAILABLE",
        message: "Não foi possível concluir a operação de usuário.",
      },
    },
  };
}

function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    organizationDirectory,
    territoryReader,
    stockProductReader,
    userInScope,
    municipalityName,
    requirePermission,
    residentPrivacyOperations,
    readCache,
    residentPrivacyPolicyBodySchema,
  } = context;

  app.get(
    "/v1/:municipalityId/contexto-municipal",
    requirePermission("territory:read"),
    async (request, response) => {
      const municipalityId = request.user!.municipalityId;
      if (context.municipalAdminConfigurationReader) {
        const identity =
          await context.municipalAdminConfigurationReader.readMunicipalityIdentity(
            municipalityId,
          );
        if (!identity)
          return response
            .status(404)
            .json({ error: "Prefeitura não encontrada." });
        return response.json({ data: identity });
      }
      if (context.identityPersistenceMode === "prisma")
        return response
          .status(503)
          .json({ error: "Identificação municipal indisponível." });
      return response.json({
        data: {
          municipalityId,
          municipio: context.municipalityName(municipalityId),
          state: null,
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/usuarios",
    requirePermission("users:read"),
    async (request, response) => {
      if (request.user?.role !== "ADMIN")
        return response.status(403).json({
          error: "Somente ADMIN pode consultar usuários institucionais.",
        });
      const users =
        context.identityPersistenceMode === "prisma"
          ? []
          : await organizationDirectory!.listUsers(
              request.user!.municipalityId,
            );
      const localUsers = await context.identity!.listInstitutionalUsers(
        request.user!.municipalityId,
      );
      return response.json({
        data: [
          ...users,
          ...localUsers.map((user) => ({
            id: user.id,
            municipalityId: request.user!.municipalityId,
            nome: user.name,
            name: user.name,
            email: user.email,
            cpf: user.cpf,
            funcao: user.role,
            role: user.role,
            territory: "Escopo municipal",
            municipality: municipalityName(request.user!.municipalityId),
            mfa: user.mfaEnabled,
            lastAccess: "Ainda não acessou",
            operationalFunctions: user.operationalFunctions,
            secretariaId: user.secretariaId,
            unidadeIds: [user.unitId],
            status: user.active ? "ATIVO" : "INATIVO",
          })),
        ].filter((user) => userInScope(request, user)),
      });
    },
  );

  app.put(
    "/v1/:municipalityId/configuracao-email",
    requirePermission("users:manage"),
    async (request, response) => {
      const input = z
        .object({
          senderName: z.string().trim().min(2).max(120),
          senderEmail: z.string().email().max(254),
          providerSecret: z.string().min(1).max(512).optional(),
          brandName: z.string().trim().min(2).max(120),
          brandColor: z.string().regex(/^#[0-9a-f]{6}$/i),
          appUrl: z.string().url().max(512),
        })
        .safeParse(request.body);
      if (!input.success)
        return response
          .status(400)
          .json({ error: "Configuração de e-mail inválida." });
      try {
        await context.identity!.configureInstitutionalEmail(
          request.user!,
          input.data,
        );
        return response.status(204).send();
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "INSTITUTIONAL_USER_FORBIDDEN"
        )
          return response.status(403).json({
            error: "Somente ADMIN pode configurar o e-mail institucional.",
          });
        return response
          .status(400)
          .json({ error: "Não foi possível salvar a configuração de e-mail." });
      }
    },
  );

  app.post(
    "/v1/:municipalityId/usuarios",
    requirePermission("users:manage"),
    async (request, response) => {
      const input = z
        .object({
          name: z.string().trim().min(2).max(160),
          email: z.string().email().max(254),
          unitId: z.string().min(1).max(100),
          role: z.enum([
            "ADMIN",
            "GESTOR",
            "AGENTE_CAMPO",
            "LABORATORISTA",
            "DIGITADOR",
            "EPIDEMIOLOGISTA",
            "PROFISSIONAL_APS",
          ]),
          cpf: z.string().max(32).optional(),
          operationalFunctions: z
            .array(
              z.enum([
                "CAMPO",
                "DIGITACAO",
                "LABORATORIO",
                "LARVICIDA",
                "PONTO_ESTRATEGICO",
              ]),
            )
            .max(5)
            .optional(),
          mfaRequired: z.boolean().optional().default(false),
        })
        .safeParse(request.body);
      if (!input.success)
        return response
          .status(400)
          .json({ error: "Dados do usuário inválidos." });
      try {
        const user = await context.identity!.createInstitutionalUser(
          request.user!,
          { municipalityId: request.user!.municipalityId, ...input.data },
        );
        return response.status(201).json({ data: user });
      } catch (error) {
        const failure = userMutationFailure(error);
        return response.status(failure.status).json(failure.body);
      }
    },
  );

  app.patch(
    "/v1/:municipalityId/usuarios/:id",
    requirePermission("users:manage"),
    async (request, response) => {
      const input = z
        .object({
          name: z.string().trim().min(2).max(160),
          email: z.string().email().max(254),
          unitId: z.string().min(1).max(100),
          role: z.enum([
            "ADMIN",
            "GESTOR",
            "AGENTE_CAMPO",
            "LABORATORISTA",
            "DIGITADOR",
            "EPIDEMIOLOGISTA",
            "PROFISSIONAL_APS",
          ]),
          cpf: z.string().max(32).optional(),
          operationalFunctions: z
            .array(
              z.enum([
                "CAMPO",
                "DIGITACAO",
                "LABORATORIO",
                "LARVICIDA",
                "PONTO_ESTRATEGICO",
              ]),
            )
            .max(5)
            .optional(),
          mfaRequired: z.boolean().optional().default(false),
        })
        .safeParse(request.body);
      if (!input.success)
        return response.status(400).json({
          error: {
            code: "INVALID_INPUT",
            message: "Dados do usuário inválidos.",
          },
        });
      try {
        const user = await context.identity!.updateInstitutionalUser(
          request.user!,
          String(request.params.id),
          input.data,
        );
        return response.json({ data: user });
      } catch (error) {
        const failure = userMutationFailure(error);
        return response.status(failure.status).json(failure.body);
      }
    },
  );

  app.patch(
    "/v1/:municipalityId/usuarios/:id/status",
    requirePermission("users:manage"),
    async (request, response) => {
      const input = z
        .object({ status: z.enum(["ATIVO", "INATIVO"]) })
        .safeParse(request.body);
      if (!input.success)
        return response.status(400).json({
          error: {
            code: "INVALID_STATUS",
            message: "Status do usuário inválido.",
          },
        });
      try {
        const result = await context.identity!.setInstitutionalUserStatus(
          request.user!,
          String(request.params.id),
          input.data.status,
        );
        return response.json({ data: result });
      } catch (error) {
        const failure = userMutationFailure(error);
        return response.status(failure.status).json(failure.body);
      }
    },
  );

  app.post(
    "/v1/:municipalityId/usuarios/:id/credenciais-temporarias",
    requirePermission("users:manage"),
    async (request, response) => {
      try {
        const status =
          await context.identity!.reissueInstitutionalTemporaryPassword(
            request.user!,
            String(request.params.id),
          );
        return response.json({ data: { emailStatus: status } });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "INSTITUTIONAL_USER_FORBIDDEN"
        )
          return response
            .status(403)
            .json({ error: "Somente ADMIN pode reenviar credenciais." });
        return response
          .status(404)
          .json({ error: "Conta institucional não encontrada." });
      }
    },
  );

  app.get(
    "/v1/:municipalityId/usuarios/aces",
    (request, response, next) => {
      const scopes = request.user?.scopes ?? [];
      if (
        scopes.includes("users:read") ||
        scopes.includes("visits:read") ||
        scopes.includes("reports:read")
      )
        return next();
      return response.status(403).json({ error: "Permissão insuficiente" });
    },
    async (request, response) => {
      const users = await organizationDirectory!.listUsers(
        request.user!.municipalityId,
      );
      return response.json({
        data: users.filter(
          (user) => user.funcao === "CAMPO" && userInScope(request, user),
        ),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/usuarios/:id",
    requirePermission("users:read"),
    async (request, response) => {
      const user = await organizationDirectory!.findUserById(
        request.user!.municipalityId,
        String(request.params.id),
      );
      if (user && !userInScope(request, user))
        return response.status(404).json({ error: "Usuário não encontrado" });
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
    async (request, response) => {
      const municipalityId = request.user!.municipalityId;
      if (request.query.brandingOnly === "true") {
        const branding = context.municipalAdminConfigurationReader
          ? await context.municipalAdminConfigurationReader.readBranding(
              municipalityId,
            )
          : null;
        return response.json({ data: { branding } });
      }
      if (request.user?.role === "LABORATORISTA") {
        if (
          context.identityPersistenceMode === "prisma" &&
          !context.municipalAdminConfigurationReader
        )
          return response
            .status(503)
            .json({ error: "Configuração municipal indisponível." });
        const branding = context.municipalAdminConfigurationReader
          ? await context.municipalAdminConfigurationReader.readBranding(
              municipalityId,
            )
          : null;
        return response.json({ data: { branding } });
      }
      if (request.user?.role !== "ADMIN")
        return response.status(403).json({
          error: "Somente ADMIN pode consultar a configuração municipal.",
        });
      if (context.municipalAdminConfigurationReader) {
        const [configuration, residentPrivacy, institutionalAppUrl] =
          await Promise.all([
            context.municipalAdminConfigurationReader.read(municipalityId),
            residentPrivacyOperations?.configuration(municipalityId),
            context.identity!.institutionalAppUrl(municipalityId),
          ]);
        if (!configuration)
          return response
            .status(404)
            .json({ error: "Prefeitura não encontrada." });
        return response.json({
          data: {
            ...configuration,
            parameters: configuration.parameters,
            residentPrivacy,
            institutionalAppUrl,
            origem: "POSTGRESQL_PRISMA",
          },
        });
      }
      if (context.identityPersistenceMode === "prisma")
        return response
          .status(503)
          .json({ error: "Configuração municipal indisponível." });
      const [organization, territories, stock, users, institutionalAppUrl] =
        await Promise.all([
          organizationDirectory!.getOrganization(municipalityId),
          territoryReader!.listTerritories(municipalityId),
          stockProductReader!.listProducts(municipalityId),
          organizationDirectory!.listUsers(municipalityId),
          context.identity!.institutionalAppUrl(municipalityId),
        ]);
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
        active: true,
      }));
      const ibgeCode =
        municipalityId === "lagoa-de-itaenga" ? "2608503" : "2611606";
      const residentPrivacy =
        await residentPrivacyOperations?.configuration(municipalityId);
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
          specificActivityCatalog: [
            "Bloqueio de transmissão",
            "Mutirão de eliminação de criadouros",
            "Ação educativa e mobilização comunitária",
            "Vistoria de imóvel especial",
            "Inspeção de imóvel não residencial",
            "Instalação e monitoramento de armadilha",
            "Aplicação espacial de adulticida (UBV)",
            "Coleta de espécimes para vigilância de zoonoses",
          ],
          territoryCount: territories.length,
          productCount: stock.length,
          residentPrivacy,
          institutionalAppUrl,
          aceOptions: users
            .filter(
              (user) => user.funcao === "CAMPO" && userInScope(request, user),
            )
            .map((user) => ({ id: user.id, name: user.nome })),
          origem: "MOCK_API",
        },
      });
    },
  );

  app.put(
    "/v1/:municipalityId/configuracao-municipal/dominio",
    requirePermission("territory:manage"),
    async (request, response) => {
      if (request.user?.role !== "ADMIN")
        return response.status(403).json({
          error: "Somente ADMIN pode configurar o domínio institucional.",
        });
      const input = z
        .object({ appUrl: z.string().url().max(512) })
        .strict()
        .safeParse(request.body);
      if (!input.success)
        return response.status(400).json({ error: "Domínio inválido." });
      try {
        await context.identity!.configureInstitutionalAppUrl(
          request.user,
          input.data.appUrl,
        );
        await readCache?.invalidateTenant(request.user.municipalityId);
        return response.status(204).send();
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        if (code === "INSTITUTIONAL_USER_FORBIDDEN")
          return response.status(403).json({ error: "Acesso negado." });
        if (code === "INSTITUTIONAL_EMAIL_CONFIG_NOT_FOUND")
          return response.status(409).json({
            error:
              "Configure primeiro os dados institucionais de e-mail e marca desta prefeitura.",
          });
        if (code === "INSTITUTIONAL_APP_URL_ALREADY_REGISTERED")
          return response.status(409).json({
            error: "Este domínio já está cadastrado para outra prefeitura.",
          });
        if (code === "INSTITUTIONAL_APP_URL_INVALID")
          return response.status(400).json({ error: "Domínio inválido." });
        return response
          .status(500)
          .json({ error: "Não foi possível salvar o domínio institucional." });
      }
    },
  );

  app.put(
    "/v1/:municipalityId/configuracao-municipal",
    requirePermission("territory:manage"),
    async (request, response) => {
      if (request.user?.role !== "ADMIN")
        return response.status(403).json({
          error: "Somente ADMIN pode alterar a configuração municipal.",
        });
      const fullSchema = z
        .object({
          municipio: z.string().trim().min(2).max(160),
          secretariats: z.array(
            z
              .object({
                id: z.string().uuid().optional(),
                name: z.string().trim().min(2).max(160),
                active: z.boolean(),
              })
              .strict(),
          ),
          units: z.array(
            z
              .object({
                id: z.string().uuid().optional(),
                name: z.string().trim().min(2).max(160),
                type: z.string().trim().min(1).max(80).nullable(),
                active: z.boolean(),
                secretariaId: z.string().uuid(),
              })
              .strict(),
          ),
          modules: z.array(
            z.object({ id: z.string().uuid(), enabled: z.boolean() }).strict(),
          ),
          branding: z
            .object({
              shortName: z.string().trim().min(2).max(120),
              primaryColor: z.string().regex(/^#[0-9a-f]{6}$/i),
            })
            .strict()
            .nullable(),
          parameters: z
            .object({
              cycleDays: z.number().int().min(1).max(366),
              strategicInspectionDays: z.number().int().min(1).max(366),
              defaultZone: z.enum(["Urbana", "Rural", "Mista"]),
              epidemiologicalWeekStart: z.enum(["Domingo", "Segunda-feira"]),
            })
            .strict()
            .nullable(),
          residentPrivacy: residentPrivacyPolicyBodySchema.optional(),
        })
        .strict();
      const input = fullSchema.safeParse(request.body);
      if (!input.success) {
        const legacyPrivacy = residentPrivacyPolicyBodySchema.safeParse(
          request.body,
        );
        if (!legacyPrivacy.success || !residentPrivacyOperations)
          return response
            .status(400)
            .json({ error: "Configuração municipal inválida." });
        if (context.identityPersistenceMode === "prisma")
          return response.status(400).json({
            error:
              "Envie a configuração municipal completa para salvar no PostgreSQL.",
          });
        const updated = await residentPrivacyOperations.updateConfiguration(
          request.user.municipalityId,
          legacyPrivacy.data,
          request.user.id,
        );
        if (!updated)
          return response
            .status(404)
            .json({ error: "Prefeitura não encontrada." });
        await readCache?.invalidateTenant(request.user.municipalityId);
        return response.json({ data: updated });
      }
      if (!context.municipalAdminConfigurationOperations)
        return response
          .status(503)
          .json({ error: "Escrita da configuração municipal indisponível." });
      try {
        await context.municipalAdminConfigurationOperations.update(
          request.user.municipalityId,
          {
            id: request.user.id,
            isPlatformAdmin: request.user.isPlatformAdmin === true,
          },
          input.data,
        );
        await readCache?.invalidateTenant(request.user.municipalityId);
        const [configuration, residentPrivacy, institutionalAppUrl] =
          await Promise.all([
            context.municipalAdminConfigurationReader?.read(
              request.user.municipalityId,
            ),
            residentPrivacyOperations?.configuration(
              request.user.municipalityId,
            ),
            context.identity!.institutionalAppUrl(request.user.municipalityId),
          ]);
        if (!configuration)
          return response
            .status(404)
            .json({ error: "Prefeitura não encontrada." });
        return response.json({
          data: {
            ...configuration,
            residentPrivacy,
            institutionalAppUrl,
            origem: "POSTGRESQL_PRISMA",
          },
        });
      } catch (error) {
        if (error instanceof PersistenceError)
          return response.status(error.statusCode).json({
            error: { code: error.code, message: error.message },
          });
        throw error;
      }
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
