import { mockLocationEvents, mockMapBounds } from "./data/hotspots";
import {
  mockOrganizations,
  mockOrganizationScopesByUser,
} from "./data/organization";
import { properties } from "./data/properties";
import { mockSanitation, mockRecifeSanitation } from "./data/sanitation";
import { createInitialAceOperationsSeed } from "./data/ace-operations";
import { createMockResidentRows } from "./data/residents";
import { mockApiData } from ".";
import {
  RelationalMemoryDatabase,
  type RelationalSeed,
} from "./relational-memory-database";

export interface InMemoryMockDatabase {
  api: typeof mockApiData;
  properties: typeof properties;
  organizations: typeof mockOrganizations;
  userScopes: typeof mockOrganizationScopesByUser;
  locationEvents: typeof mockLocationEvents;
  mapBounds: typeof mockMapBounds;
  sanitation: Array<Record<string, unknown>>;
  relational: RelationalMemoryDatabase;
}

export type InMemoryMockDatabaseSeed = Partial<
  Omit<InMemoryMockDatabase, "relational">
>;

function relationalSeed(
  database: Omit<InMemoryMockDatabase, "relational">,
): RelationalSeed {
  const residentRows = createMockResidentRows(database.properties);
  const municipalityIds = [
    ...new Set(database.properties.map((property) => property.municipalityId)),
  ];
  const neighborhoods = new Map<string, Record<string, unknown>>();
  const blocks = new Map<string, Record<string, unknown>>();
  const territories = new Map<string, Record<string, unknown>>();
  const propertyReferences = new Map<
    string,
    {
      neighborhoodId: string;
      blockId: string;
      blockTerritoryId: string;
      sectorTerritoryId: string;
    }
  >();

  for (const property of database.properties) {
    const neighborhoodId = `${property.municipalityId}:bairro:${property.neighborhood}`;
    neighborhoods.set(neighborhoodId, {
      id: neighborhoodId,
      prefeitura_id: property.municipalityId,
      municipio_id: property.municipalityId,
      codigo: property.neighborhood,
      nome: property.neighborhood,
      status: "ATIVO",
    });

    const blockId = `${property.municipalityId}:quarteirao:${property.neighborhood}:${property.block}`;
    blocks.set(blockId, {
      id: blockId,
      prefeitura_id: property.municipalityId,
      bairro_id: neighborhoodId,
      codigo_numero: property.block,
      status: "ATIVO",
    });

    const blockTerritoryId = `${property.municipalityId}:territorio:quarteirao:${property.neighborhood}:${property.block}`;
    territories.set(blockTerritoryId, {
      id: blockTerritoryId,
      prefeitura_id: property.municipalityId,
      municipio_id: property.municipalityId,
      tipo: "QUARTEIRAO",
      codigo_local: `${property.neighborhood}:${property.block}`,
    });

    const sectorTerritoryId = `${property.municipalityId}:territorio:setor:${property.sector}`;
    territories.set(sectorTerritoryId, {
      id: sectorTerritoryId,
      prefeitura_id: property.municipalityId,
      municipio_id: property.municipalityId,
      tipo: "SETOR",
      codigo_local: property.sector,
    });
    propertyReferences.set(property.id, {
      neighborhoodId,
      blockId,
      blockTerritoryId,
      sectorTerritoryId,
    });
  }

  const territoryVersions = [...territories.values()].map((territory) => ({
    id: `${String(territory.id)}:versao:1`,
    prefeitura_id: territory.prefeitura_id as string,
    territorio_id: territory.id as string,
    versao: 1,
    nome:
      territory.tipo === "SETOR"
        ? String(territory.codigo_local)
        : `Quarteirão ${String(territory.codigo_local).split(":").at(-1)}`,
  }));
  const territoryVersionId = new Map(
    territoryVersions.map((version) => [version.territorio_id, version.id]),
  );

  const currentCycleByMunicipality = new Map<string, string>();
  for (const municipalityId of municipalityIds) {
    const cycles = database.api.ciclos.filter(
      (cycle) => cycle.municipalityId === municipalityId,
    );
    const currentCycle = cycles.find((cycle) => cycle.status === "ATIVO");
    if (currentCycle)
      currentCycleByMunicipality.set(municipalityId, currentCycle.id);
  }

  const planningRows = new Map<string, Record<string, unknown>>();
  const assignmentRows = new Map<string, Record<string, unknown>>();
  const planningItemRows: Record<string, unknown>[] = [];
  for (const property of database.properties) {
    const reference = propertyReferences.get(property.id);
    const cycleId = currentCycleByMunicipality.get(property.municipalityId);
    if (!reference || !cycleId) continue;
    const planningId = `planejamento:${reference.blockTerritoryId}:${property.unidadeId}:${cycleId}`;
    const modalityId = `modalidade:${property.municipalityId}:levantamento-indice`;
    planningRows.set(planningId, {
      id: planningId,
      prefeitura_id: property.municipalityId,
      unidade_responsavel_id: property.unidadeId,
      ciclo_id: cycleId,
      modalidade_versao_id: modalityId,
      territorio_id: reference.blockTerritoryId,
      status: "PUBLICADO",
    });
    planningItemRows.push({
      id: `item-planejamento:${planningId}:${property.id}`,
      prefeitura_id: property.municipalityId,
      planejamento_id: planningId,
      imovel_id: property.id,
      sequencia_percurso: Number(property.number) || 0,
    });

    if (property.assignedAceId) {
      const assignmentId = `atribuicao:${planningId}:${property.assignedAceId}`;
      assignmentRows.set(assignmentId, {
        id: assignmentId,
        prefeitura_id: property.municipalityId,
        planejamento_id: planningId,
        responsavel_id: `vinculo:${property.assignedAceId}`,
      });
    }
  }

  const seedAce = createInitialAceOperationsSeed();
  const usersById = new Map(
    database.api.usuarios.map((user) => [user.id, user]),
  );
  const propertyById = new Map(
    database.properties.map((property) => [property.id, property]),
  );
  const expedienteRows = new Map<string, Record<string, unknown>>();
  const visitRows: Record<string, unknown>[] = [];
  const depositObservationRows: Record<string, unknown>[] = [];
  const visitByPublicId = new Map<string, Record<string, unknown>>();
  const visitRowsByProperty = new Map<string, Record<string, unknown>[]>();
  for (const visit of seedAce.visits) {
    const property = propertyById.get(String(visit.imovelId));
    const user = usersById.get(
      String(visit.aceId ?? property?.assignedAceId ?? ""),
    );
    const municipalityId = String(visit.municipalityId);
    if (!property || !user) continue;
    const unitId = user.unidadeIds[0];
    const linkId = `vinculo:${user.id}`;
    const date = String(visit.dataAtividade ?? visit.createdAt).slice(0, 10);
    const expeditionId = `expediente:${municipalityId}:${user.id}:${date}`;
    if (!expedienteRows.has(expeditionId)) {
      expedienteRows.set(expeditionId, {
        id: expeditionId,
        prefeitura_id: municipalityId,
        unidade_responsavel_id: unitId,
        vinculo_usuario_id: linkId,
        data_expediente: date,
        estado_envio: "SINCRONIZADO",
        checksum: null,
        modalidade_versao_id: `modalidade:${municipalityId}:levantamento-indice`,
      });
    }
    const visitRow: Record<string, unknown> = {
      ...visit,
      id: String(visit.id),
      prefeitura_id: municipalityId,
      imovel_id: property.id,
      ciclo_id: String(visit.cicloId),
      expediente_id: expeditionId,
      modalidade_versao_id: `modalidade:${municipalityId}:levantamento-indice`,
      autor_id: linkId,
      digitador_id: linkId,
      retorno_de_visita_id: null,
      item_planejamento_id:
        planningItemRows.find(
          (item) =>
            item.imovel_id === property.id &&
            planningRows.get(String(item.planejamento_id))?.ciclo_id ===
              visit.cicloId,
        )?.id ?? null,
      operation_uuid: String(visit.operationUuid ?? `seed:${visit.id}`),
      datas_tentativas: Array.isArray(visit.datasTentativas)
        ? visit.datasTentativas
        : [date],
      status_conteudo: visit.statusConteudo ?? "CONCLUIDO",
      estado_envio: "SINCRONIZADO",
      checksum: null,
      object_key: null,
      data_visita: date,
    };
    visitRows.push(visitRow);
    visitByPublicId.set(String(visit.id), visitRow);
    const propertyVisits = visitRowsByProperty.get(property.id) ?? [];
    propertyVisits.push(visitRow);
    visitRowsByProperty.set(property.id, propertyVisits);
    const deposits = (visit.formulario as Record<string, unknown> | undefined)
      ?.depositos as Record<string, unknown> | undefined;
    depositObservationRows.push({
      id: `observacao-deposito:${visit.id}`,
      prefeitura_id: municipalityId,
      visita_id: String(visit.id),
      categoria_deposito_versao_id: `categoria-deposito:${municipalityId}:mock`,
      quantidades: deposits ?? {},
      imovel_inspecionado: Boolean(
        (visit.formulario as Record<string, unknown> | undefined)
          ?.imovelInspecionado,
      ),
      criado_em: visit.createdAt,
    });
  }
  const returnRows = seedAce.returns.flatMap((retorno) => {
    const origin = (
      visitRowsByProperty.get(String(retorno.imovelId)) ?? []
    ).find((visit) => visit.ciclo_id === retorno.cicloId);
    const user = usersById.get(String(retorno.aceId ?? ""));
    if (!origin) return [];
    return [
      {
        ...retorno,
        id: String(retorno.id),
        prefeitura_id: String(retorno.municipalityId),
        visita_origem_id: String(origin.id),
        imovel_id: String(retorno.imovelId),
        responsavel_id: user ? `vinculo:${user.id}` : null,
        data_prevista: retorno.dataPrevista ?? null,
        motivo: retorno.motivo,
        status: retorno.status,
      },
    ];
  });
  const productRows = database.api.estoque.map((product) => ({
    ...product,
    id: product.id,
    prefeitura_id: product.municipalityId,
    unidade_responsavel_id: product.unidadeId,
    secretaria_id: product.secretariaId,
    codigo: product.id,
    nome: product.nome,
    categoria: product.categoria,
    unidade: product.unidade,
    saldo: product.saldo,
    estoque_minimo: product.minimo,
    lote: product.lote,
    validade: product.validade,
  }));
  const depositCategoryRows = municipalityIds.map((prefeituraId) => ({
    id: `categoria-deposito:${prefeituraId}:mock`,
    prefeitura_id: prefeituraId,
    codigo: "DEPOSITOS_LI",
    versao: 1,
    categorias: ["A1", "A2", "B", "C", "D1", "D2", "E"],
  }));
  const controlCatalogRows = municipalityIds.flatMap((prefeituraId) =>
    ["INSPECAO", "ELIMINACAO", "TRATAMENTO", "ORIENTACAO"].map((codigo) => ({
      id: `acao-controle:${prefeituraId}:${codigo.toLowerCase()}`,
      prefeitura_id: prefeituraId,
      codigo,
      nome: codigo,
    })),
  );
  const stockLoadRows: Record<string, unknown>[] = [];
  const controlActionRows: Record<string, unknown>[] = [];
  const controlTargetRows: Record<string, unknown>[] = [];
  const productApplicationRows: Record<string, unknown>[] = [];
  const stockMovementRows: Record<string, unknown>[] = [];
  const sampleRows: Record<string, unknown>[] = [];
  const collectionContainerRows: Record<string, unknown>[] = [];
  const sampleMovementRows: Record<string, unknown>[] = [];
  const analysisResultRows: Record<string, unknown>[] = [];
  for (const sampleValue of database.api.amostras) {
    const sample: typeof sampleValue & { visitId?: string; cicloId?: string } =
      sampleValue;
    const municipalityId = sample.municipalityId;
    const propertyVisits = visitRowsByProperty.get(sample.imovelId) ?? [];
    let visit =
      (sample.visitId
        ? visitByPublicId.get(String(sample.visitId))
        : undefined) ??
      propertyVisits.find(
        (row) =>
          row.prefeitura_id === municipalityId &&
          sample.cicloId &&
          row.ciclo_id === sample.cicloId,
      ) ??
      propertyVisits.find((row) => row.prefeitura_id === municipalityId);
    if (!visit) {
      const collector = database.api.usuarios.find(
        (user) =>
          user.municipalityId === municipalityId &&
          user.role === "AGENTE_CAMPO",
      );
      const property = propertyById.get(sample.imovelId);
      const cycleId = currentCycleByMunicipality.get(municipalityId);
      if (!collector || !property || !cycleId) continue;
      const date = "2026-11-17";
      const expeditionId = `expediente:${municipalityId}:${collector.id}:${date}`;
      if (!expedienteRows.has(expeditionId))
        expedienteRows.set(expeditionId, {
          id: expeditionId,
          prefeitura_id: municipalityId,
          unidade_responsavel_id: collector.unidadeIds[0],
          vinculo_usuario_id: `vinculo:${collector.id}`,
          data_expediente: date,
          estado_envio: "SINCRONIZADO",
          checksum: null,
          modalidade_versao_id: `modalidade:${municipalityId}:levantamento-indice`,
        });
      const visitId = `visita-seed-amostra-${sample.id}`;
      visit = {
        id: visitId,
        prefeitura_id: municipalityId,
        municipalityId,
        imovel_id: property.id,
        imovelId: property.id,
        ciclo_id: cycleId,
        cicloId: cycleId,
        expediente_id: expeditionId,
        modalidade_versao_id: `modalidade:${municipalityId}:levantamento-indice`,
        autor_id: `vinculo:${collector.id}`,
        digitador_id: `vinculo:${collector.id}`,
        retorno_de_visita_id: null,
        item_planejamento_id: null,
        operation_uuid: `seed:amostra:${sample.id}`,
        aceId: collector.id,
        acesso: "REALIZADO",
        dataAtividade: date,
        data_visita: date,
        formulario: {
          atividade: "LI",
          imovelInspecionado: true,
          depositos: {},
        },
        status_conteudo: "VALIDADO",
        estado_envio: "SINCRONIZADO",
        checksum: null,
        object_key: null,
        statusConteudo: "CONCLUIDO",
        status: "SINCRONIZADO",
        createdAt: `${date}T08:00:00-03:00`,
      };
      visitRows.push(visit);
      visitByPublicId.set(visitId, visit);
      const propertyVisits = visitRowsByProperty.get(property.id) ?? [];
      propertyVisits.push(visit);
      visitRowsByProperty.set(property.id, propertyVisits);
      depositObservationRows.push({
        id: `observacao-deposito:${visitId}`,
        prefeitura_id: municipalityId,
        visita_id: visitId,
        categoria_deposito_versao_id: `categoria-deposito:${municipalityId}:mock`,
        quantidades: {},
        imovel_inspecionado: true,
        criado_em: `${date}T08:00:00-03:00`,
      });
    }
    const containerId = `recipiente:${sample.id}`;
    const sampleProperty = propertyById.get(sample.imovelId)!;
    collectionContainerRows.push({
      id: containerId,
      prefeitura_id: municipalityId,
      codigo: containerId,
      tipo: "TUBITO",
      estado: "UTILIZADO",
    });
    const collectorId = String(visit.autor_id);
    sampleRows.push({
      ...sample,
      id: sample.id,
      prefeitura_id: municipalityId,
      visita_id: String(visit.id),
      recipiente_id: containerId,
      observacao_id: `observacao-deposito:${visit.id}`,
      expediente_id: String(visit.expediente_id),
      coletor_id: collectorId,
      coletor_nome:
        database.api.usuarios.find(
          (user) =>
            user.id ===
            String(visit.aceId ?? sampleProperty.assignedAceId ?? ""),
        )?.nome ?? "Agente de campo",
      secretaria_id: sampleProperty.secretariaId ?? null,
      unidade_responsavel_id: sampleProperty.unidadeId ?? null,
      imovel: {
        id: sampleProperty.id,
        localCode: sampleProperty.id,
        street: sampleProperty.street,
        number: sampleProperty.number,
        block: String(sampleProperty.block),
        sector: sampleProperty.sector,
      },
      quantidadeTubitos: Number(
        (visit.formulario as Record<string, unknown> | undefined)
          ?.quantidadeTubitos ?? 1,
      ),
      deposito_origem: "A1",
      estado: sample.status,
      numero_amostra: sample.id,
      resultado: sample.resultado,
    });
    sampleMovementRows.push({
      id: `movimento-amostra:${sample.id}:coleta`,
      prefeitura_id: municipalityId,
      amostra_id: sample.id,
      estado: "COLETADA",
      ocorrido_em: visit.createdAt,
      responsavel_id: collectorId,
      expediente_id: String(visit.expediente_id),
      motivo: "Coleta registrada na visita demonstrativa.",
    });
    if (sample.status !== "PENDENTE")
      sampleMovementRows.push({
        id: `movimento-amostra:${sample.id}:recebimento`,
        prefeitura_id: municipalityId,
        amostra_id: sample.id,
        estado: sample.status,
        ocorrido_em: visit.createdAt,
        responsavel_id: collectorId,
        expediente_id: String(visit.expediente_id),
        motivo: "Recebimento inicial do mock de laboratório.",
      });
    if (sample.status === "LAUDO_EMITIDO")
      analysisResultRows.push({
        id: `resultado-analise:${sample.id}:1`,
        prefeitura_id: municipalityId,
        amostra_id: sample.id,
        responsavel_id: collectorId,
        versao: 1,
        resultado: sample.resultado,
        registrado_em:
          (sample.resultado as Record<string, unknown> | null)?.analisadoEm ??
          visit.createdAt,
        status: "LAUDO_EMITIDO",
      });
  }
  for (const product of productRows) {
    const municipalityId = String(product.prefeitura_id);
    stockLoadRows.push({
      id: `carga-produto:${String(product.id)}`,
      prefeitura_id: municipalityId,
      produto_insumo_id: product.id,
      unidade_responsavel_id: product.unidade_responsavel_id,
      preparada_em: "2026-11-01T08:00:00.000Z",
      volume_calda: product.saldo,
      unidade: product.unidade,
      referencia_lote: product.lote,
    });
  }
  for (const visit of visitRows) {
    const municipalityId = String(visit.prefeitura_id);
    const linkId = String(visit.autor_id);
    const form = visit.formulario as Record<string, unknown> | undefined;
    const depositos = form?.depositos as Record<string, unknown> | undefined;
    const teveEliminacao = Number(form?.depositosEliminados ?? 0) > 0;
    const teveTratamento =
      Boolean(form?.imovelTratado) ||
      Number(form?.larvicida1Quantidade ?? 0) > 0;
    const actionCode = teveTratamento
      ? "TRATAMENTO"
      : teveEliminacao
        ? "ELIMINACAO"
        : "INSPECAO";
    const actionId = `registro-acao:${String(visit.id)}`;
    controlActionRows.push({
      id: actionId,
      prefeitura_id: municipalityId,
      visita_id: visit.id,
      catalogo_acao_id: `acao-controle:${municipalityId}:${actionCode.toLowerCase()}`,
      responsavel_id: linkId,
      codigo_acao: actionCode,
      ocorreu_em: visit.createdAt,
      detalhes: {
        depositos,
        depositosEliminados: form?.depositosEliminados,
        imovelTratado: form?.imovelTratado,
      },
    });
    controlTargetRows.push({
      id: `alvo-controle:${String(visit.id)}`,
      prefeitura_id: municipalityId,
      registro_acao_id: actionId,
      imovel_id: visit.imovel_id,
      tipo_alvo: "IMOVEL",
    });
    for (const suffix of ["1", "2"]) {
      const productName = String(form?.[`larvicida${suffix}Tipo`] ?? "");
      const quantity = Number(form?.[`larvicida${suffix}Quantidade`] ?? 0);
      if (!productName || quantity <= 0) continue;
      const normalizedName = productName.toLocaleLowerCase("pt-BR");
      const product = productRows.find(
        (item) =>
          item.prefeitura_id === municipalityId &&
          String(item.nome).toLocaleLowerCase("pt-BR").includes(normalizedName),
      );
      if (product)
        productApplicationRows.push({
          id: `aplicacao-produto:${String(visit.id)}:${suffix}`,
          prefeitura_id: municipalityId,
          registro_acao_id: actionId,
          produto_insumo_id: product.id,
          carga_id: `carga-produto:${String(product.id)}`,
          quantidade_consumida: quantity,
          unidade: product.unidade,
          ciclo_id: visit.ciclo_id,
          ocorrido_em: visit.createdAt,
        });
    }
  }
  for (const application of productApplicationRows) {
    if (!String(application.ciclo_id).match(/-2026-[345]$/)) continue;
    const action = controlActionRows.find(
      (row) => row.id === application.registro_acao_id,
    );
    const visit = action
      ? visitByPublicId.get(String(action.visita_id))
      : undefined;
    if (!visit) continue;
    const operationUuid = `seed:estoque:${String(application.id)}`;
    stockMovementRows.push({
      id: `movimento-estoque:${String(application.id)}`,
      prefeitura_id: String(application.prefeitura_id),
      produto_id: String(application.produto_insumo_id),
      autor_id: String(visit.autor_id),
      operation_uuid: operationUuid,
      tipo: "SAIDA",
      quantidade: application.quantidade_consumida,
      unidade: application.unidade,
      ocorrido_em: application.ocorrido_em,
      ciclo_id: application.ciclo_id,
      origem: "VISITA",
      origem_id: String(visit.id),
    });
  }
  const sanitationRows: Record<string, unknown>[] = database.sanitation.map(
    (item) => {
      const municipalityId = String(item.municipalityId);
      const organization = database.organizations.find(
        (entry) => entry.municipalityId === municipalityId,
      );
      const unit = organization?.unidades.find((entry) =>
        entry.secretariaId.includes("saude"),
      );
      const user = database.api.usuarios.find(
        (entry) => entry.municipalityId === municipalityId,
      );
      return {
        ...item,
        prefeitura_id: municipalityId,
        unidade_responsavel_id: unit?.id,
        autor_id: user ? `vinculo:${user.id}` : undefined,
        tipo: item.tipo,
      };
    },
  );

  const allUsers = new Map(
    database.api.usuarios.map((user) => [user.id, user]),
  );
  for (const [municipalityId, scopes] of Object.entries(database.userScopes)) {
    for (const [userId, scope] of Object.entries(scopes)) {
      if (allUsers.has(userId)) continue;
      const normalizedId = userId.toLocaleLowerCase("pt-BR");
      const role =
        normalizedId.includes("admin") || userId === "u-1"
          ? "ADMIN"
          : normalizedId.includes("gestor") || userId === "u-2"
            ? "GESTOR"
            : normalizedId.includes("lab") || userId === "u-6"
              ? "LABORATORISTA"
              : normalizedId.includes("digitador") || userId === "u-7"
                ? "DIGITADOR"
                : normalizedId.includes("epi") || userId === "u-3"
                  ? "EPIDEMIOLOGISTA"
                  : normalizedId.includes("aps") || userId === "u-9"
                    ? "PROFISSIONAL_APS"
                    : "AGENTE_CAMPO";
      allUsers.set(userId, {
        id: userId,
        municipalityId,
        secretariaId: scope.secretariaIds[0] ?? "",
        unidadeIds: scope.unidadeIds,
        nome: `Usuário demonstrativo ${userId}`,
        funcao: role,
        name: `Usuário demonstrativo ${userId}`,
        email: `${userId}@${municipalityId}.vigia.local`,
        cpf: "",
        role,
        territory: "Escopo demonstrativo",
        municipality: municipalityId,
        mfa: true,
        lastAccess: "Não informado",
        lastSync: "Não informado",
        operationalFunctions: [role],
        status: "ATIVO",
      });
    }
  }
  const relational: RelationalSeed = {
    plataforma: municipalityIds.map((prefeituraId) => ({
      id:
        prefeituraId === "recife"
          ? "plataforma-parceira-demo"
          : "plataforma-vigia",
      prefeitura_id: prefeituraId,
      codigo: prefeituraId === "recife" ? "PARCEIRA-DEMO" : "VIGIA",
      nome:
        prefeituraId === "recife"
          ? "Plataforma parceira demonstrativa"
          : "VIGIA+",
      ativo: true,
      status: "ATIVO",
    })),
    modulo: municipalityIds.flatMap((prefeituraId) =>
      ["TERRITORIOS", "CAMPO", "LABORATORIO", "ESTOQUE", "GESTAO"].map(
        (codigo) => ({
          id: `modulo:${prefeituraId}:${codigo}`,
          prefeitura_id: prefeituraId,
          codigo,
          nome: codigo,
          versao_contrato: "1",
        }),
      ),
    ),
    municipio: municipalityIds.map((prefeituraId) => ({
      id: prefeituraId,
      prefeitura_id: prefeituraId,
      nome: prefeituraId === "recife" ? "Recife" : "Lagoa de Itaenga",
    })),
    prefeitura: municipalityIds.map((prefeituraId) => ({
      id: prefeituraId,
      prefeitura_id: prefeituraId,
      plataforma_id:
        prefeituraId === "recife"
          ? "plataforma-parceira-demo"
          : "plataforma-vigia",
      municipio_id: prefeituraId,
      nome_oficial:
        prefeituraId === "recife"
          ? "Prefeitura do Recife"
          : "Prefeitura de Lagoa de Itaenga",
      exibirDadosMoradorParaAce: prefeituraId !== "recife",
      mascararCpfParaAce: true,
      horarioInicio: "07:00",
      horarioFim: "17:00",
      diasPermitidos: ["SEG", "TER", "QUA", "QUI", "SEX"],
      fusoHorario: "America/Recife",
      vigenciaAtiva: true,
      excecoesAceIds: [],
    })),
    prefeitura_modulo: municipalityIds.flatMap((prefeituraId) =>
      ["TERRITORIOS", "CAMPO", "LABORATORIO", "ESTOQUE", "GESTAO"].map(
        (moduloCodigo) => ({
          id: `prefeitura-modulo:${prefeituraId}:${moduloCodigo}`,
          prefeitura_id: prefeituraId,
          modulo_id: `modulo:${prefeituraId}:${moduloCodigo}`,
          modulo_codigo: moduloCodigo,
          ativo: true,
          status: "ATIVO",
          modo_integracao: "INTERNO",
        }),
      ),
    ),
    secretaria: database.organizations.flatMap((organization) =>
      organization.secretarias.map((secretaria) => ({
        id: secretaria.id,
        prefeitura_id: organization.municipalityId,
        nome: secretaria.nome,
        codigo: secretaria.id,
      })),
    ),
    unidade_organizacional: database.organizations.flatMap((organization) =>
      organization.unidades.map((unidade) => ({
        id: unidade.id,
        prefeitura_id: organization.municipalityId,
        secretaria_id: unidade.secretariaId,
        nome: unidade.id,
        codigo: unidade.id,
      })),
    ),
    usuario: [...allUsers.values()].map((user) => ({
      id: user.id,
      prefeitura_id: user.municipalityId,
      nome: user.name,
      identidade_externa: `demo:${user.municipalityId}:${user.id}`,
      ativo: user.status === "ATIVO",
    })),
    vinculo_usuario: [...allUsers.values()].map((user) => ({
      id: `vinculo:${user.id}`,
      prefeitura_id: user.municipalityId,
      usuario_id: user.id,
      status: user.status,
      vinculo_institucional: user.funcao,
      unidade_id: user.unidadeIds[0] ?? null,
    })),
    bairro: [...neighborhoods.values()] as RelationalSeed["bairro"],
    quarteirao: [...blocks.values()] as RelationalSeed["quarteirao"],
    unidade_territorial: [
      ...territories.values(),
    ] as RelationalSeed["unidade_territorial"],
    versao_unidade_territorial: territoryVersions,
    imovel: database.properties.map((property) => ({
      id: property.id,
      prefeitura_id: property.municipalityId,
      municipio_id: property.municipalityId,
      bairro_id: propertyReferences.get(property.id)!.neighborhoodId,
      quarteirao_id: propertyReferences.get(property.id)!.blockId,
      codigo_local: property.id,
      origem_cadastro: "MOCK",
    })),
    versao_cadastro_imovel: database.properties.map((property) => ({
      id: `versao-imovel:${property.id}:1`,
      prefeitura_id: property.municipalityId,
      imovel_id: property.id,
      versao: 1,
      logradouro: property.street,
      numero: property.number,
      tipo: property.type,
      municipio_id: property.municipalityId,
    })),
    associacao_imovel_territorio: database.properties.flatMap((property) => {
      const references = propertyReferences.get(property.id)!;
      const propertyVersionId = `versao-imovel:${property.id}:1`;
      return [references.blockTerritoryId, references.sectorTerritoryId].map(
        (territoryId) => ({
          id: `associacao:${propertyVersionId}:${territoryId}`,
          prefeitura_id: property.municipalityId,
          imovel_versao_id: propertyVersionId,
          territorio_versao_id: territoryVersionId.get(territoryId)!,
          tipo_vinculo:
            territoryId === references.blockTerritoryId
              ? "QUARTEIRAO"
              : "SETOR",
        }),
      );
    }),
    modalidade_versao: municipalityIds.map((prefeituraId) => ({
      id: `modalidade:${prefeituraId}:levantamento-indice`,
      prefeitura_id: prefeituraId,
      codigo: "LEVANTAMENTO_INDICE",
      versao: 1,
    })),
    ciclo: database.api.ciclos.map((cycle) => ({
      id: cycle.id,
      prefeitura_id: cycle.municipalityId,
      periodo_inicio: cycle.inicio,
      periodo_fim: cycle.fim,
      nome: cycle.nome,
      atividades: cycle.atividades,
      status: cycle.status,
    })),
    planejamento: [...planningRows.values()] as RelationalSeed["planejamento"],
    atribuicao: [...assignmentRows.values()] as RelationalSeed["atribuicao"],
    item_planejamento: planningItemRows as RelationalSeed["item_planejamento"],
    expediente: [...expedienteRows.values()] as RelationalSeed["expediente"],
    visita: visitRows as RelationalSeed["visita"],
    categoria_deposito_versao:
      depositCategoryRows as RelationalSeed["categoria_deposito_versao"],
    observacao_deposito:
      depositObservationRows as RelationalSeed["observacao_deposito"],
    pendencia_campo: returnRows as RelationalSeed["pendencia_campo"],
    produto_insumo: productRows as RelationalSeed["produto_insumo"],
    carga_produto: stockLoadRows as RelationalSeed["carga_produto"],
    catalogo_acoes_controle:
      controlCatalogRows as RelationalSeed["catalogo_acoes_controle"],
    registro_acao_controle:
      controlActionRows as RelationalSeed["registro_acao_controle"],
    alvo_controle: controlTargetRows as RelationalSeed["alvo_controle"],
    aplicacao_produto:
      productApplicationRows as RelationalSeed["aplicacao_produto"],
    movimentacao_estoque:
      stockMovementRows as RelationalSeed["movimentacao_estoque"],
    recipiente_coleta:
      collectionContainerRows as RelationalSeed["recipiente_coleta"],
    amostra: sampleRows as RelationalSeed["amostra"],
    movimento_amostra:
      sampleMovementRows as RelationalSeed["movimento_amostra"],
    resultado_analise:
      analysisResultRows as RelationalSeed["resultado_analise"],
    ocorrencia: sanitationRows
      .filter((row) => row.unidade_responsavel_id && row.autor_id)
      .map((row) => ({
        ...row,
        id: String(row.id),
        prefeitura_id: String(row.prefeitura_id),
        unidade_responsavel_id: String(row.unidade_responsavel_id),
        autor_id: String(row.autor_id),
        status_atual: row.status,
        origem_registro: "SANEAMENTO",
        historico: [
          {
            status: row.status,
            em: row.criadoEm ?? row.prazo,
            por: row.autor_id,
            observacao: row.observacoes,
          },
        ],
      })) as RelationalSeed["ocorrencia"],
    morador_responsavel: residentRows,
    auditoria_privacidade: [],
  };
  return relational;
}

const DEFAULT_DATABASE: Omit<InMemoryMockDatabase, "relational"> = {
  api: mockApiData,
  properties,
  organizations: mockOrganizations,
  userScopes: mockOrganizationScopesByUser,
  locationEvents: mockLocationEvents,
  mapBounds: mockMapBounds,
  sanitation: [...mockSanitation, ...mockRecifeSanitation],
};

let defaultRelationalTemplate: RelationalMemoryDatabase | undefined;

/** Cria dados isolados por composição a partir do template imutável verificado. */
export function createMockDatabase(
  seed: InMemoryMockDatabaseSeed = {},
): InMemoryMockDatabase {
  const database = {
    api: structuredClone(seed.api ?? mockApiData),
    properties: structuredClone(seed.properties ?? properties),
    organizations: structuredClone(seed.organizations ?? mockOrganizations),
    userScopes: structuredClone(
      seed.userScopes ?? mockOrganizationScopesByUser,
    ),
    locationEvents: structuredClone(seed.locationEvents ?? mockLocationEvents),
    mapBounds: structuredClone(seed.mapBounds ?? mockMapBounds),
    sanitation: structuredClone(
      seed.sanitation ?? [...mockSanitation, ...mockRecifeSanitation],
    ),
  };
  const usesDefaultSeed = Object.keys(seed).length === 0;
  if (usesDefaultSeed && !defaultRelationalTemplate)
    defaultRelationalTemplate = new RelationalMemoryDatabase(
      relationalSeed(DEFAULT_DATABASE),
    );
  return {
    ...database,
    relational: usesDefaultSeed
      ? defaultRelationalTemplate!.fork()
      : new RelationalMemoryDatabase(relationalSeed(database)),
  };
}
