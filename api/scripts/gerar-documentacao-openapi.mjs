import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import ts from "typescript";
import prettier from "prettier";

const diretorio = dirname(fileURLToPath(import.meta.url));
const arquivoContrato = resolve(diretorio, "../openapi-v1.json");
const diretorioContratos = resolve(diretorio, "..");
const arquivosRotas = [
  "../server/app.ts",
  "../server/routes/auth.routes.ts",
  "../server/routes/admin.routes.ts",
  "../modules/territorios/adapters/http/routes.ts",
  "../modules/campo/adapters/http/routes.ts",
  "../modules/laboratorio/adapters/http/routes.ts",
  "../modules/estoque/adapters/http/routes.ts",
  "../modules/gestao/adapters/http/planning.routes.ts",
  "../modules/gestao/adapters/http/occurrences.routes.ts",
  "../modules/gestao/adapters/http/reports.routes.ts",
].map((arquivo) => resolve(diretorio, arquivo));
const contrato = JSON.parse(readFileSync(arquivoContrato, "utf8"));
const codigoRotas = arquivosRotas
  .map((arquivo) => readFileSync(arquivo, "utf8"))
  .join("\n");

const dominios = {
  Sistema: "Disponibilidade e informações técnicas da API.",
  Autenticação:
    "Login, identidade da sessão, troca demonstrativa de perfil e emissão/revogação de credenciais.",
  "Usuários e permissões":
    "Identidades, perfis de acesso e permissões efetivas no escopo municipal.",
  "Configuração municipal":
    "Serviços e parâmetros habilitados para cada prefeitura.",
  "Gestão territorial":
    "Territórios, quarteirões e atribuições de áreas aos agentes.",
  Planejamento:
    "Ciclos operacionais e ações organizadas pela gestão municipal.",
  Cobertura: "Visitas e imóveis atribuídos, agrupados por ACE e território.",
  Laboratório:
    "Amostras coletadas, recebimento, análise e resultados laboratoriais.",
  Estoque: "Produtos, saldo, movimentações e consumo de insumos.",
  Relatórios:
    "Consolidações calculadas a partir das visitas e filtros de período.",
  "Vigilância ambiental":
    "Ocorrências, riscos ambientais e ações de saneamento.",
  "Mapas e hotspots":
    "Dados territoriais e pontos de interesse para visualização geográfica.",
  Ingestão: "Estado e informações sobre a entrada de dados externos.",
  "Inteligência territorial":
    "Priorização e diagnóstico territorial disponíveis à gestão autorizada.",
  "Visitas e imóveis":
    "Cadastro territorial, fichas de campo, histórico, retornos, ocorrências e anexos.",
  Sincronização:
    "Operações enviadas por clientes e consulta de seu estado de processamento.",
  "Digitação de fichas":
    "Fichas transcritas a partir de registros preenchidos em papel.",
};

const tagsDeFrente = {
  CorePlataforma:
    "Autenticação, autorização e contexto da plataforma municipal.",
  Territorios: "Cadastro municipal de territórios e imóveis.",
  Campo: "Visitas, retornos, expedientes e sincronização de campo.",
  Laboratorio: "Coleta, rastreabilidade e análise laboratorial.",
  Estoque: "Insumos, cargas, saldos e movimentações.",
  Gestao: "Planejamento, relatórios, ocorrências e inteligência territorial.",
};

function frenteDaRota(caminho) {
  const rotaMunicipal = caminho.replace(/^\/v1\/\{municipalityId\}/, "");
  if (
    rotaMunicipal.startsWith("/auth") ||
    rotaMunicipal.startsWith("/usuarios") ||
    rotaMunicipal.startsWith("/permissoes") ||
    rotaMunicipal.startsWith("/configuracao-municipal") ||
    caminho === "/health"
  ) {
    return "CorePlataforma";
  }
  if (
    /\/(visitas|retornos|sincronizacao|expedientes|fichas-manuais)(\/|$)/.test(
      rotaMunicipal,
    )
  )
    return "Campo";
  if (/\/(amostras|laboratorio)(\/|$)/.test(rotaMunicipal))
    return "Laboratorio";
  if (/\/estoque(\/|$)/.test(rotaMunicipal)) return "Estoque";
  if (
    /\/(planejamento|ciclos|ocorrencias|saneamento|relatorios|priorizacao|diagnostico|cobertura|hotspots)(\/|$)/.test(
      rotaMunicipal,
    )
  )
    return "Gestao";
  return "Territorios";
}

const permissaoEscoposIntegracao = {
  "visits:read": ["campo:read", "campo:write"],
  "visits:write": ["campo:write"],
  "laboratory:read": ["laboratorio:read", "laboratorio:results:write"],
  "laboratory:write": ["laboratorio:results:write"],
  "stock:read": ["estoque:read", "estoque:sync"],
  "stock:manage": ["estoque:sync"],
  "reports:read": ["gestao:read", "gestao:write"],
  "reports:export": ["gestao:read", "gestao:write"],
  "planning:read": ["gestao:read", "gestao:write"],
  "planning:manage": ["gestao:write"],
  "territory:read": ["campo:read", "campo:write", "gestao:read"],
  "territory:manage": ["gestao:write"],
  "maps:read": ["gestao:read"],
  "prioritization:read": ["gestao:read"],
  "diagnosis:read": ["gestao:read"],
};

function permissoesDasRotas(source) {
  const arquivo = ts.createSourceFile(
    "rotas.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const permissoes = new Map();
  function visitar(no) {
    if (
      ts.isCallExpression(no) &&
      ts.isPropertyAccessExpression(no.expression) &&
      ts.isIdentifier(no.expression.expression) &&
      no.expression.expression.text === "app" &&
      ["get", "post", "patch", "put", "delete"].includes(
        no.expression.name.text,
      ) &&
      ts.isStringLiteral(no.arguments[0])
    ) {
      const encontrados = new Set();
      function procurarPermissao(interno) {
        if (
          ts.isCallExpression(interno) &&
          ts.isIdentifier(interno.expression) &&
          interno.expression.text === "requirePermission" &&
          ts.isStringLiteral(interno.arguments[0])
        ) {
          encontrados.add(interno.arguments[0].text);
        }
        ts.forEachChild(interno, procurarPermissao);
      }
      no.arguments.slice(1).forEach(procurarPermissao);
      const key = `${no.expression.name.text.toUpperCase()} ${caminhoOpenApi(no.arguments[0].text)}`;
      permissoes.set(key, [...encontrados]);
    }
    ts.forEachChild(no, visitar);
  }
  visitar(arquivo);
  return permissoes;
}

const dependenciasDeFrente = {
  Campo: ["CorePlataforma", "Territorios", "Campo"],
  Laboratorio: ["CorePlataforma", "Laboratorio"],
  Estoque: ["CorePlataforma", "Estoque"],
  Gestao: ["CorePlataforma", "Territorios", "Gestao"],
};

const recursos = {
  health: ["Sistema", "disponibilidade da API"],
  auth: ["Autenticação", "sessão e credenciais"],
  usuarios: ["Usuários e permissões", "usuários"],
  permissoes: ["Usuários e permissões", "permissões efetivas"],
  "configuracao-municipal": [
    "Configuração municipal",
    "configuração municipal",
  ],
  territorios: ["Gestão territorial", "territórios municipais"],
  quarteiroes: ["Gestão territorial", "quarteirões"],
  atribuicoes: ["Gestão territorial", "atribuições territoriais"],
  ciclos: ["Planejamento", "ciclos operacionais"],
  planejamento: ["Planejamento", "planejamento dos ciclos"],
  cobertura: ["Cobertura", "indicadores de cobertura"],
  amostras: ["Laboratório", "amostras laboratoriais"],
  estoque: ["Estoque", "estoque e movimentações de insumos"],
  relatorios: ["Relatórios", "relatório operacional"],
  ocorrencias: ["Vigilância ambiental", "ocorrências ambientais"],
  saneamento: ["Vigilância ambiental", "registros de saneamento"],
  mapas: ["Mapas e hotspots", "dados para mapas"],
  hotspots: ["Mapas e hotspots", "pontos de atenção geográfica"],
  ingestao: ["Ingestão", "estado da ingestão de dados"],
  priorizacao: ["Inteligência territorial", "priorização territorial"],
  diagnostico: ["Inteligência territorial", "diagnóstico territorial"],
  imoveis: ["Visitas e imóveis", "imóveis"],
  visitas: ["Visitas e imóveis", "fichas de visita"],
  retornos: ["Visitas e imóveis", "retornos pendentes"],
  sincronizacao: ["Sincronização", "operações de sincronização"],
  "fichas-manuais": ["Digitação de fichas", "fichas manuais"],
  me: ["Visitas e imóveis", "histórico do ACE autenticado"],
};

const descricoesParametros = {
  municipalityId:
    "Identificador da prefeitura. Deve corresponder à prefeitura autorizada na sessão.",
  id: "Identificador do recurso consultado ou atualizado.",
  operationUuid: "Identificador único da operação de sincronização.",
  cicloId:
    "Identificador do ciclo usado para limitar a consulta ou o registro.",
  aceId: "Identificador do ACE para filtrar os dados ou atribuir a operação.",
  data: "Data de referência no formato AAAA-MM-DD.",
  dataInicio: "Data inicial do período no formato AAAA-MM-DD.",
  dataFim: "Data final do período no formato AAAA-MM-DD.",
  ano: "Ano de referência do período.",
  semana: "Número da semana ISO dentro do ano informado.",
  periodo:
    "Tipo do período consolidado, conforme os valores definidos no contrato.",
  referencia: "Data ou identificador que define o período consultado.",
  "Idempotency-Key":
    "Chave única para impedir duplicação da mesma operação em reenvios.",
};

const acoes = {
  GET: "Consultar",
  POST: "Registrar",
  PATCH: "Atualizar parcialmente",
  PUT: "Substituir",
  DELETE: "Remover",
};

function caminhoOpenApi(caminhoExpress) {
  return caminhoExpress.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

const descricoesHttp = {
  200: (metodo) =>
    metodo === "GET"
      ? "Consulta concluída. O corpo contém os dados solicitados e a mensagem ‘Consulta realizada com sucesso.’."
      : "Operação concluída. O corpo contém o resultado e a mensagem ‘Operação realizada com sucesso.’.",
  201: () =>
    "Registro criado. O corpo contém o registro criado e a mensagem ‘Registro criado com sucesso.’.",
  202: () =>
    "Solicitação aceita para processamento. O corpo informa que o processamento foi iniciado.",
  204: () =>
    "Operação concluída sem conteúdo de resposta. Este status não possui corpo JSON.",
  400: () =>
    "Solicitação inválida. A mensagem explica o problema; quando for uma validação de campos, a resposta também aponta os campos que precisam de correção.",
  401: () =>
    "Autenticação necessária ou inválida. Entre novamente ou envie uma credencial válida.",
  403: () =>
    "Acesso negado. A sessão foi reconhecida, mas não possui perfil, permissão ou escopo para esta operação.",
  404: () =>
    "Rota ou recurso não encontrado. Confira o caminho e os identificadores enviados, inclusive o da prefeitura.",
  409: () =>
    "Conflito com o estado atual do recurso ou com uma operação já registrada. Atualize os dados antes de tentar novamente.",
  413: () =>
    "Conteúdo enviado muito grande. Reduza o tamanho do arquivo ou do corpo da solicitação e tente novamente.",
  422: () =>
    "Os dados foram entendidos, mas não podem ser processados neste estado. Confira a mensagem de erro e os dados relacionados.",
  426: () => "Esta operação exige uma conexão segura HTTPS.",
  429: () =>
    "Muitas tentativas em pouco tempo. Aguarde o período indicado antes de tentar novamente.",
  500: () =>
    "Erro interno inesperado. Tente novamente mais tarde e informe o identificador da solicitação ao suporte.",
  503: () =>
    "Serviço temporariamente indisponível. Aguarde alguns instantes e tente novamente.",
};

function respostasDasRotas(expressSource) {
  const arquivo = ts.createSourceFile(
    arquivosRotas[0],
    expressSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const rotas = new Map();

  function visitar(no) {
    if (
      ts.isCallExpression(no) &&
      ts.isPropertyAccessExpression(no.expression) &&
      ts.isIdentifier(no.expression.expression) &&
      no.expression.expression.text === "app" &&
      ["get", "post", "patch", "put", "delete"].includes(
        no.expression.name.text,
      ) &&
      no.arguments.length > 0 &&
      ts.isStringLiteral(no.arguments[0])
    ) {
      const metodo = no.expression.name.text.toUpperCase();
      const caminho = caminhoOpenApi(no.arguments[0].text);
      const codigos = new Set();
      let respostaSemStatusExplicito = false;

      function visitarHandler(handler) {
        function visitarResposta(interno) {
          if (ts.isCallExpression(interno)) {
            const expressao = interno.expression;
            if (
              ts.isPropertyAccessExpression(expressao) &&
              ["json", "send", "end"].includes(expressao.name.text)
            ) {
              const receptor = expressao.expression;
              if (
                ts.isCallExpression(receptor) &&
                ts.isPropertyAccessExpression(receptor.expression) &&
                receptor.expression.name.text === "status" &&
                receptor.arguments.length > 0 &&
                ts.isNumericLiteral(receptor.arguments[0])
              ) {
                codigos.add(Number(receptor.arguments[0].text));
              } else if (
                ts.isCallExpression(receptor) &&
                ts.isPropertyAccessExpression(receptor.expression) &&
                receptor.expression.name.text === "status"
              ) {
                // Algumas rotas escolhem entre 200, 201 e 409 após validar
                // uma operação idempotente.
                [200, 201, 409].forEach((codigo) => codigos.add(codigo));
              } else {
                respostaSemStatusExplicito = true;
              }
            }
          }
          ts.forEachChild(interno, visitarResposta);
        }
        visitarResposta(handler);
      }

      no.arguments.slice(1).forEach(visitarHandler);
      if (
        metodo === "GET" &&
        caminho === "/v1/{municipalityId}/relatorios/periodo"
      ) {
        codigos.clear();
        [200, 400, 404].forEach((codigo) => codigos.add(codigo));
      }
      if (respostaSemStatusExplicito) codigos.add(200);
      if (metodo === "GET" && codigos.size === 0) codigos.add(200);
      if (metodo === "POST" && codigos.size === 0) codigos.add(200);
      if (metodo === "PATCH" || metodo === "PUT") codigos.add(200);
      // Middlewares globais podem encerrar qualquer rota antes do handler.
      [400, 413, 426, 429].forEach((codigo) => codigos.add(codigo));
      if (
        caminho.startsWith("/v1/") &&
        !["/v1/auth/login", "/v1/auth/mobile/login", "/v1/auth/token"].includes(
          caminho,
        )
      ) {
        codigos.add(401);
        codigos.add(403);
      }
      if (
        ["/v1/auth/login", "/v1/auth/mobile/login", "/v1/auth/token"].includes(
          caminho,
        )
      ) {
        [400, 401, 429, 503].forEach((codigo) => codigos.add(codigo));
      }
      codigos.add(500);
      rotas.set(`${metodo} ${caminho}`, codigos);
    }
    ts.forEachChild(no, visitar);
  }

  visitar(arquivo);
  return rotas;
}

function mensagensDeclaradasNasRotas(expressSource) {
  const arquivo = ts.createSourceFile(
    arquivosRotas[0],
    expressSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const mensagensPorRota = new Map();

  function visitar(no) {
    if (
      ts.isCallExpression(no) &&
      ts.isPropertyAccessExpression(no.expression) &&
      ts.isIdentifier(no.expression.expression) &&
      no.expression.expression.text === "app" &&
      ["get", "post", "patch", "put", "delete"].includes(
        no.expression.name.text,
      ) &&
      no.arguments.length > 0 &&
      ts.isStringLiteral(no.arguments[0])
    ) {
      const metodo = no.expression.name.text.toUpperCase();
      const caminho = caminhoOpenApi(no.arguments[0].text);
      const porStatus = new Map();
      const adicionar = (status, mensagem) => {
        if (!mensagem) return;
        const mensagens = porStatus.get(status) ?? new Set();
        mensagens.add(mensagem);
        porStatus.set(status, mensagens);
      };

      function extrairMensagemErro(noDoCorpo) {
        let mensagem;
        function buscar(noInterno) {
          if (ts.isPropertyAssignment(noInterno)) {
            const nome = ts.isIdentifier(noInterno.name)
              ? noInterno.name.text
              : ts.isStringLiteral(noInterno.name)
                ? noInterno.name.text
                : undefined;
            if (nome === "error" && ts.isStringLiteral(noInterno.initializer)) {
              mensagem = noInterno.initializer.text;
            } else if (
              nome === "message" &&
              ts.isStringLiteral(noInterno.initializer)
            ) {
              mensagem = noInterno.initializer.text;
            }
          }
          if (!mensagem) ts.forEachChild(noInterno, buscar);
        }
        buscar(noDoCorpo);
        return mensagem;
      }

      function visitarHandler(handler) {
        function visitarResposta(interno) {
          if (ts.isCallExpression(interno)) {
            if (
              ts.isIdentifier(interno.expression) &&
              interno.expression.text === "validateBody" &&
              ts.isStringLiteral(interno.arguments[1])
            ) {
              adicionar(400, interno.arguments[1].text);
            }
            const expressao = interno.expression;
            if (
              ts.isPropertyAccessExpression(expressao) &&
              expressao.name.text === "json"
            ) {
              const receptor = expressao.expression;
              if (
                ts.isCallExpression(receptor) &&
                ts.isPropertyAccessExpression(receptor.expression) &&
                receptor.expression.name.text === "status" &&
                receptor.arguments.length > 0 &&
                ts.isNumericLiteral(receptor.arguments[0])
              ) {
                adicionar(
                  Number(receptor.arguments[0].text),
                  extrairMensagemErro(interno.arguments[0]),
                );
              }
            }
          }
          ts.forEachChild(interno, visitarResposta);
        }
        visitarResposta(handler);
      }

      no.arguments.slice(1).forEach(visitarHandler);
      mensagensPorRota.set(`${metodo} ${caminho}`, porStatus);
    }
    ts.forEachChild(no, visitar);
  }

  visitar(arquivo);
  return mensagensPorRota;
}

function mensagensRetornadas(codigo, metodo, caminho, declaradas) {
  if (codigo === 200) {
    return [
      metodo === "GET"
        ? "Consulta realizada com sucesso."
        : "Operação realizada com sucesso.",
    ];
  }
  if (codigo === 201) return ["Registro criado com sucesso."];
  if (codigo === 202) return ["Solicitação aceita para processamento."];
  if (codigo === 204) return [];

  const mensagens = new Set(declaradas.get(codigo) ?? []);
  const ehRotaDeLogin =
    caminho === "/v1/auth/login" || caminho === "/v1/auth/mobile/login";
  if (codigo === 400 && ehRotaDeLogin) mensagens.add("Credenciais inválidas");
  if (codigo === 401 && ehRotaDeLogin) mensagens.add("Credenciais inválidas");
  if (codigo === 400 && caminho === "/v1/auth/token") {
    mensagens.add("Credenciais de integração inválidas");
  }
  if (codigo === 401 && caminho === "/v1/auth/token") {
    mensagens.add("Credenciais de integração inválidas");
  }
  if (
    codigo === 401 &&
    caminho.startsWith("/v1/") &&
    !ehRotaDeLogin &&
    caminho !== "/v1/auth/token"
  ) {
    mensagens.add("Token de acesso ausente");
    mensagens.add("Token inválido, revogado ou expirado");
  }
  if (
    codigo === 403 &&
    caminho.startsWith("/v1/") &&
    caminho !== "/v1/auth/switch-role"
  ) {
    mensagens.add("Permissão insuficiente");
  }
  if (codigo === 404 && caminho.startsWith("/v1/{municipalityId}/")) {
    mensagens.add("Rota não encontrada");
  }
  if (codigo === 400) {
    mensagens.add(
      "O corpo da solicitação está inválido. Confira o JSON enviado e tente novamente.",
    );
  }
  if (caminho === "/v1/{municipalityId}/relatorios/periodo" && codigo === 400) {
    [
      "Use ciclo/ano.",
      "Use AAAA-Wnn.",
      "Use AAAA-MM.",
      "Use AAAA-SEnn.",
      "Período não reconhecido.",
    ].forEach((mensagem) => mensagens.add(mensagem));
  }
  if (caminho === "/v1/{municipalityId}/relatorios/periodo" && codigo === 404) {
    mensagens.add("Ciclo não encontrado.");
  }
  if (codigo === 413) {
    mensagens.add(
      "O corpo da solicitação ultrapassa o tamanho permitido. Reduza os dados enviados e tente novamente.",
    );
  }
  if (codigo === 426) {
    mensagens.add("Esta operação exige uma conexão segura HTTPS.");
  }
  if (codigo === 429) {
    mensagens.add(
      "Muitas solicitações em pouco tempo. Aguarde um instante e tente novamente.",
    );
    if (caminho.startsWith("/v1/auth/")) {
      mensagens.add("Muitas tentativas. Aguarde antes de tentar novamente.");
    }
  }
  if (codigo === 500) {
    mensagens.add(
      "Ocorreu um erro interno ao processar a solicitação. Tente novamente mais tarde.",
    );
  }
  if (codigo === 503 && ehRotaDeLogin) {
    mensagens.add("Login mockado desabilitado em produção");
    mensagens.add("A senha de demonstração precisa ter ao menos 8 caracteres");
  }
  if (codigo === 503 && caminho === "/v1/auth/token") {
    mensagens.add("Provedor de identidade indisponível");
  }
  return [...mensagens];
}

function normalizarRespostas(
  operacao,
  metodo,
  caminho,
  codigos,
  mensagensPorRota,
) {
  const respostasExistentes = operacao.responses ?? {};
  const respostas = {};
  for (const codigo of [...codigos].sort((a, b) => a - b)) {
    const anterior = respostasExistentes[String(codigo)] ?? {};
    const descricao =
      descricoesHttp[codigo]?.(metodo) ??
      `Resposta HTTP ${codigo}. Consulte o campo message para entender o resultado.`;
    const mensagens = mensagensRetornadas(
      codigo,
      metodo,
      caminho,
      mensagensPorRota.get(`${metodo} ${caminho}`) ?? new Map(),
    );
    const mensagem = mensagens.join("\n");
    if (codigo >= 400) {
      respostas[String(codigo)] = {
        ...(anterior.$ref
          ? anterior
          : { $ref: "#/components/responses/ApiError" }),
        description: descricao,
        "x-mensagem-retorno": mensagem,
      };
    } else if (codigo === 204) {
      respostas[String(codigo)] = {
        description: descricao,
        "x-mensagem-retorno": mensagem,
      };
    } else {
      respostas[String(codigo)] = {
        ...anterior,
        description: descricao,
        "x-mensagem-retorno": mensagem,
      };
    }
  }
  operacao.responses = respostas;
}

function recursoDaRota(caminho) {
  const segmentos = caminho.split("/").filter(Boolean);
  const segmento = segmentos.find(
    (item) => item !== "v1" && !/^\{.+\}$/.test(item),
  );
  if (segmento === "auth") {
    if (caminho.endsWith("/login") || caminho.endsWith("/mobile/login")) {
      return ["Autenticação", "sessão do usuário"];
    }
    if (caminho.endsWith("/token"))
      return ["Autenticação", "token de integração"];
    if (caminho.endsWith("/logout"))
      return ["Autenticação", "sessão autenticada"];
    if (caminho.endsWith("/switch-role"))
      return ["Autenticação", "perfil da sessão demonstrativa"];
    return recursos.auth;
  }
  if (caminho.includes("/usuarios/aces/") && caminho.endsWith("/historico")) {
    return ["Usuários e permissões", "histórico operacional do ACE"];
  }
  if (caminho.includes("/usuarios/aces/") && caminho.endsWith("/imoveis")) {
    return ["Visitas e imóveis", "imóveis atribuídos ao ACE"];
  }
  if (caminho.endsWith("/usuarios/aces"))
    return ["Usuários e permissões", "agentes de combate às endemias"];
  if (caminho.includes("/cobertura/aces"))
    return ["Cobertura", "cobertura por ACE"];
  if (caminho.includes("/cobertura/territorios"))
    return ["Cobertura", "cobertura por território"];
  if (caminho.includes("/estoque/consumo"))
    return ["Estoque", "consumo de insumos"];
  if (caminho.includes("/estoque/movimentacoes"))
    return ["Estoque", "movimentações de estoque"];
  if (caminho.includes("/planejamento/ciclos/") && caminho.endsWith("/acoes")) {
    return ["Planejamento", "ações específicas do ciclo"];
  }
  if (
    caminho.includes("/planejamento/ciclos/") &&
    caminho.endsWith("/publicar")
  ) {
    return ["Planejamento", "publicação do ciclo"];
  }
  if (caminho.includes("/planejamento/ciclos")) return recursos.planejamento;
  if (caminho.includes("/relatorios/")) {
    const tipo = caminho.split("/").at(-1);
    const nomes = {
      diario: "relatório diário",
      semanal: "relatório semanal",
      ciclo: "relatório do ciclo",
      periodo: "relatório por período",
    };
    return ["Relatórios", nomes[tipo] ?? "relatório operacional"];
  }
  if (caminho.includes("/visitas/") && caminho.endsWith("/ocorrencias")) {
    return ["Visitas e imóveis", "ocorrências registradas durante a visita"];
  }
  if (caminho.includes("/visitas/") && caminho.endsWith("/anexos")) {
    return ["Visitas e imóveis", "anexos da ficha de visita"];
  }
  if (caminho.includes("/imoveis/") && caminho.endsWith("/visitas")) {
    return ["Visitas e imóveis", "histórico de visitas do imóvel"];
  }
  if (caminho.includes("/imoveis/") && caminho.endsWith("/retornos")) {
    return ["Visitas e imóveis", "retornos do imóvel"];
  }
  if (caminho.includes("/amostras/") && caminho.endsWith("/recebimento")) {
    return ["Laboratório", "recebimento de amostra"];
  }
  if (caminho.includes("/amostras/") && caminho.endsWith("/analise")) {
    return ["Laboratório", "análise da amostra"];
  }
  if (caminho.includes("/amostras/") && caminho.endsWith("/resultado")) {
    return ["Laboratório", "resultado da análise"];
  }
  if (caminho.includes("/amostras/"))
    return ["Laboratório", "detalhes da amostra"];
  if (caminho.includes("/sincronizacao/"))
    return ["Sincronização", "detalhes de uma operação de sincronização"];
  if (caminho.endsWith("/mapas/aces"))
    return ["Mapas e hotspots", "localizações dos ACEs para exibição no mapa"];
  return (
    recursos[segmento] ?? ["Visitas e imóveis", segmento.replaceAll("-", " ")]
  );
}

function descricaoOperacao(caminho, metodo) {
  const [dominio, recurso] = recursoDaRota(caminho);
  let resumo;
  if (caminho === "/health") resumo = "Verificar disponibilidade da API";
  else if (caminho.endsWith("/auth/me"))
    resumo = "Consultar identidade autenticada";
  else if (caminho.endsWith("/auth/logout")) resumo = "Encerrar sessão";
  else if (caminho.endsWith("/auth/login"))
    resumo = "Autenticar usuário da demonstração";
  else if (caminho.endsWith("/auth/mobile/login"))
    resumo = "Autenticar aplicativo móvel";
  else if (caminho.endsWith("/auth/token"))
    resumo = "Emitir credencial de integração";
  else if (caminho.endsWith("/auth/switch-role"))
    resumo = "Trocar perfil demonstrativo";
  else if (caminho.endsWith("/publicar")) resumo = "Publicar ciclo operacional";
  else if (caminho.endsWith("/status"))
    resumo = "Atualizar situação da ocorrência";
  else if (caminho.endsWith("/recebimento"))
    resumo = "Registrar recebimento de amostra";
  else if (caminho.endsWith("/analise"))
    resumo = "Registrar análise laboratorial";
  else if (caminho.endsWith("/resultado"))
    resumo = "Registrar resultado laboratorial";
  else if (caminho.endsWith("/anexos"))
    resumo =
      metodo === "GET" ? "Listar anexos da visita" : "Enviar anexo da visita";
  else if (caminho.endsWith("/ocorrencias") && caminho.includes("/visitas/"))
    resumo =
      metodo === "GET"
        ? "Listar ocorrências da visita"
        : "Registrar ocorrência da visita";
  else if (metodo === "GET" && dominio === "Relatórios")
    resumo = `Gerar ${recurso}`;
  else if (metodo === "GET" && /\{(?:id|operationUuid)\}$/.test(caminho))
    resumo = `Consultar ${recurso} por identificador`;
  else if (metodo === "GET" && caminho.endsWith("/usuarios/{id}"))
    resumo = "Consultar usuário por identificador";
  else if (metodo === "GET") resumo = `Consultar ${recurso}`;
  else if (metodo === "POST") resumo = `${acoes[metodo]} ${recurso}`;
  else if (metodo === "PATCH") resumo = `${acoes[metodo]} ${recurso}`;
  else resumo = `${acoes[metodo] ?? metodo} ${recurso}`;

  const protegePrefeitura = caminho.startsWith("/v1/{municipalityId}/");
  const escopo = protegePrefeitura
    ? "A operação é limitada à prefeitura informada no caminho; a API também valida que ela corresponde ao escopo autorizado da sessão."
    : "Esta rota não usa escopo municipal no caminho.";
  const verbo =
    metodo === "GET"
      ? "Retorna"
      : metodo === "POST"
        ? "Executa ou registra"
        : "Atualiza";
  return {
    dominio,
    summary: resumo,
    description: `${verbo} ${recurso}. ${escopo} Os parâmetros de caminho, consulta, cabeçalho e corpo estão detalhados abaixo conforme o contrato OpenAPI.`,
  };
}

const rotasExpress = Array.from(
  codigoRotas.matchAll(/app\.(get|post|patch|put|delete)\(\s*("[^"]+")/g),
  ([, metodo, caminho]) => [
    metodo.toUpperCase(),
    caminhoOpenApi(JSON.parse(caminho)),
  ],
);
const respostasPorRota = respostasDasRotas(codigoRotas);
const mensagensPorRota = mensagensDeclaradasNasRotas(codigoRotas);
const permissoesPorRota = permissoesDasRotas(codigoRotas);

for (const [metodo, caminho] of rotasExpress) {
  contrato.paths[caminho] ??= {};
  const chaveMetodo = metodo.toLowerCase();
  const operacao = (contrato.paths[caminho][chaveMetodo] ??= {
    operationId: `${chaveMetodo}${caminho.replace(/[^a-zA-Z0-9]+(.)/g, (_, letra) => letra.toUpperCase())}`,
    parameters: [],
    responses: {
      200: { description: "Operação concluída." },
      400: { $ref: "#/components/responses/ApiError" },
      401: { $ref: "#/components/responses/ApiError" },
      403: { $ref: "#/components/responses/ApiError" },
      404: { $ref: "#/components/responses/ApiError" },
      500: { $ref: "#/components/responses/ApiError" },
    },
    security: caminho.startsWith("/v1/{municipalityId}/")
      ? [{ BearerAuth: [] }]
      : [],
  });
  const metadata = descricaoOperacao(caminho, metodo);
  operacao.tags = [frenteDaRota(caminho), metadata.dominio];
  const permissoes = permissoesPorRota.get(`${metodo} ${caminho}`) ?? [];
  if (permissoes.length > 0) {
    operacao["x-required-permissions"] = permissoes;
    operacao["x-integration-scopes"] = [
      ...new Set(
        permissoes.flatMap(
          (permissao) => permissaoEscoposIntegracao[permissao] ?? [],
        ),
      ),
    ];
  }
  const moduloObrigatorio = {
    CorePlataforma: "CORE",
    Territorios: "TERRITORIOS",
    Campo: "CAMPO",
    Laboratorio: "LABORATORIO",
    Estoque: "ESTOQUE",
    Gestao: "GESTAO",
  }[frenteDaRota(caminho)];
  if (moduloObrigatorio !== "CORE") {
    operacao["x-required-module"] = moduloObrigatorio;
  }
  operacao.summary = metadata.summary;
  operacao.description = metadata.description;
  normalizarRespostas(
    operacao,
    metodo,
    caminho,
    respostasPorRota.get(`${metodo} ${caminho}`) ?? new Set([200, 500]),
    mensagensPorRota,
  );
  operacao.parameters ??= [];

  for (const [, nome] of caminho.matchAll(/\{([^}]+)\}/g)) {
    if (
      !operacao.parameters.some(
        (parametro) => parametro.in === "path" && parametro.name === nome,
      )
    ) {
      operacao.parameters.push({
        name: nome,
        in: "path",
        required: true,
        description:
          nome === "municipalityId"
            ? "Identificador da prefeitura. Deve corresponder à prefeitura autorizada na sessão."
            : `Identificador do recurso ${nome} informado no caminho.`,
        schema: { type: "string" },
      });
    }
  }
  for (const parametro of operacao.parameters) {
    parametro.description ??= descricoesParametros[parametro.name];
    if (parametro.in === "path" && !parametro.description) {
      parametro.description =
        parametro.name === "municipalityId"
          ? "Identificador da prefeitura. Deve corresponder à prefeitura autorizada na sessão."
          : `Identificador do recurso ${parametro.name} informado no caminho.`;
    }
  }
}

function incluirMensagemNoSchemaDeResposta(schema) {
  if (!schema) return;
  if (schema.$ref?.startsWith("#/components/schemas/")) {
    const nome = schema.$ref.split("/").at(-1);
    schema = contrato.components?.schemas?.[nome];
  }
  if (!schema || schema.type !== "object") return;
  schema.properties ??= {};
  schema.properties.message ??= {
    type: "string",
    description: "Texto literal retornado pela API para esta resposta HTTP.",
  };
}

contrato.components.schemas.SuccessEnvelope.properties.message = {
  type: "string",
  description: "Texto literal retornado pela API para esta resposta HTTP.",
};
contrato.components.schemas.ApiErrorEnvelope.properties.error.properties.message.description =
  "Texto literal de erro retornado pela API. O valor varia conforme a causa e o recurso solicitado.";
for (const operacoes of Object.values(contrato.paths)) {
  for (const operacao of Object.values(operacoes)) {
    for (const [codigo, resposta] of Object.entries(operacao.responses ?? {})) {
      if (Number(codigo) >= 200 && Number(codigo) < 300 && codigo !== "204") {
        for (const content of Object.values(resposta.content ?? {})) {
          incluirMensagemNoSchemaDeResposta(content.schema);
        }
      }
    }
  }
}

contrato.tags = Object.entries(dominios).map(([name, description]) => ({
  name,
  description,
}));
contrato.tags.push(
  ...Object.entries(tagsDeFrente).map(([name, description]) => ({
    name,
    description,
  })),
);
contrato.info.description =
  "Contrato HTTP público da API VIGIA+. Use este documento para explorar os domínios, parâmetros, modelos de entrada e respostas. Rotas operacionais usam escopo municipal e autorização por sessão. Os dados operacionais atuais são demonstrativos e mantidos em memória.";
const contratoFormatado = await prettier.format(JSON.stringify(contrato), {
  filepath: arquivoContrato,
});

contrato.components.schemas.ExternalSampleInput = {
  type: "object",
  additionalProperties: false,
  required: ["codigo"],
  properties: {
    codigo: { type: "string", minLength: 1, maxLength: 120 },
    visitaId: { type: "string", minLength: 1, maxLength: 120 },
    imovelId: { type: "string", minLength: 1, maxLength: 120 },
    coletadaEm: { type: "string", format: "date-time" },
    origemSistema: { type: "string", maxLength: 120 },
    observacao: { type: "string", maxLength: 2000 },
    operationUuid: { type: "string", pattern: "^[A-Za-z0-9._:-]{1,100}$" },
  },
  description:
    "Amostra recebida pelo laboratório; visitaId é opcional para coleta externa.",
};
for (const caminho of [
  "/v1/{municipalityId}/amostras",
  "/v1/{municipalityId}/laboratorio/amostras",
]) {
  const criacao = contrato.paths[caminho]?.post;
  if (criacao) {
    criacao.requestBody = {
      required: true,
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/ExternalSampleInput" },
        },
      },
    };
  }
}

const contratoFormatadoFinal = await prettier.format(JSON.stringify(contrato), {
  filepath: arquivoContrato,
});
writeFileSync(arquivoContrato, contratoFormatadoFinal);

for (const [produto, frentes] of Object.entries(dependenciasDeFrente)) {
  const contratoProduto = structuredClone(contrato);
  contratoProduto.info.title = `${contrato.info.title} — ${produto}`;
  contratoProduto.info.description = `${tagsDeFrente[produto]} Este contrato contém as rotas do produto ${produto} e as dependências públicas necessárias.`;
  contratoProduto.paths = Object.fromEntries(
    Object.entries(contrato.paths).filter(([, operacoes]) =>
      Object.values(operacoes).some((operacao) =>
        (operacao.tags ?? []).some((tag) => frentes.includes(tag)),
      ),
    ),
  );
  contratoProduto.tags = contrato.tags.filter((tag) =>
    frentes.includes(tag.name),
  );
  const destino = resolve(
    diretorioContratos,
    `openapi-${produto.toLocaleLowerCase("pt-BR")}-v1.json`,
  );
  writeFileSync(
    destino,
    await prettier.format(JSON.stringify(contratoProduto), {
      filepath: destino,
    }),
  );
}
console.log(
  `Documentação OpenAPI atualizada: ${rotasExpress.length} operações verificadas e contratos por produto gerados.`,
);
