# Arquitetura da API

**Revisão:** 14/12/2026

## Fluxo de uma requisição

```text
Cliente HTTP
  → server/fastify-app.ts (Fastify + inject; bridge temporário para rotas Express)
  → server/app.ts (composition root HTTP)
  → application (caso de uso + porta de entrada)
  → porta de saída
  → adapter escolhido na composition root
  → database/mock (na configuração demonstrativa atual)
```

Fastify é a borda pública e permite testes HTTP por `app.inject()`. Como as
rotas existentes ainda usam o contrato Express, `@fastify/express` as hospeda
durante a migração. O bridge é transitório: não deve receber regras de negócio
nem ser usado como dependência por aplicação ou domínio. Os handlers recebem
`ApiUseCases`; regras e persistência continuam atrás das portas.

## Responsabilidade das pastas

| Camada               | Caminho                  | Responsabilidade                                                                            |
| -------------------- | ------------------------ | ------------------------------------------------------------------------------------------- |
| Domínio              | `modules/*/domain/`      | Entidades/agregados, invariantes, tipos e políticas independentes de HTTP e infraestrutura. |
| Aplicação            | `modules/*/application/` | Orquestrar operações e aplicar regras que coordenam o domínio e as portas.                  |
| Portas de entrada    | `modules/*/application/` | Contratos dos casos de uso consumidos pela camada HTTP.                                     |
| Portas de saída      | `modules/*/application/` | Contratos de persistência, identidade e demais serviços externos.                           |
| Adapters de saída    | `modules/*/adapters/`    | Implementações concretas das portas, incluindo os adapters mockados atuais.                 |
| Composição           | `hosts/`                 | Instanciar adapters, injetar portas nos casos de uso e montar `ApiUseCases`.                |
| Transporte           | `server/`                | Fastify como borda HTTP; bridge Express temporário, autenticação, DTOs e apresentação.      |
| Módulos              | `modules/<contexto>/`    | Fatias verticais de território, campo, estoque, laboratório e gestão.                       |
| Contratos HTTP       | `http-contracts.ts`      | Contratos compartilhados de composição entre adapters HTTP e hosts.                         |
| Dados demonstrativos | `database/mock/`         | Seeds por domínio e stores voláteis usados pelos adapters mockados.                         |

As antigas portas em `core/application/ports/identity-provider.ts` e
`login-attempt-store.ts` foram removidas. Os contratos canônicos são os de
`ports/outbound/`.

## Composição e substituição do mock

`createInMemoryDependencies(seed?)`, em
`hosts/api-dependencies.ts`, é o composition root da configuração
mockada. Ele cria uma base por chamada com `createMockDatabase`, instancia os
repositórios e serviços em memória, e injeta cada dependência nos casos de uso.
`createMockApiDependencies` permanece como nome compatível para os consumidores
existentes e também cria um grafo novo em cada chamada.

`buildApp(dependencies)` cria a aplicação Fastify; `createApi(dependencies)`
monta os handlers Express legados hospedados pelo bridge.
`composeHybridApiDependencies`, em `hosts/hybrid-composition.ts`, reúne plugins,
overrides e drivers, valida as portas obrigatórias e seleciona os drivers por
módulo. `api-plugin.ts` e os hosts completos são fachadas compatíveis que
delegam a essa composição; os hosts standalone também usam o mesmo seletor.
`api-dependencies.ts` fornece o grafo mock isolado, enquanto
`http-services.ts` adapta casos de uso e read models às rotas sem instanciar
repositórios. Para trocar o mock pelo
banco, outra composição implementa as mesmas portas de saída, cria os mesmos
casos de uso e entrega `ApiUseCases` ao transporte. As rotas não importam Prisma
nem conhecem os adapters.

O servidor registra as rotas das cinco frentes por suas fachadas públicas.
`ModuleHttpRegistrationContext` fornece somente infraestrutura de transporte
e plataforma: aplicação HTTP, referência opaca à base, barramento de eventos,
modos de driver, autenticação, autorização de licença e helpers neutros de
paginação, erro e correlação. Cada fachada recebe seus overrides e registra
as rotas pela própria fatia. A configuração mock continua sendo instanciada em
`hosts/api-dependencies.ts` e os helpers HTTP derivados permanecem em
`hosts/http-services.ts` durante a migração gradual dos contratos de rota.

As rotas de Territórios são registradas pela fachada pública do módulo e ficam
separadas por sub-recurso em `territories.routes.ts`, `properties.routes.ts` e
`location-events.routes.ts`. `routes.ts` mantém um agregador compatível. Os
registradores preservam serviços tipados, schemas, middlewares e caminhos HTTP;
consultas e projeções continuam nos read models da aplicação.

### Composição híbrida por módulo

`server/module-driver-config.ts` lê `MODULE_MODE_TERRITORIOS`,
`MODULE_MODE_CAMPO`, `MODULE_MODE_ESTOQUE`, `MODULE_MODE_LABORATORIO` e
`MODULE_MODE_GESTAO`. Valores aceitos: `mock` ou `real`; ausência significa
`mock`; valor inválido interrompe a inicialização. `/health` expõe o modo
configurado para cada frente.

`hosts/hybrid-composition.ts` aplica drivers explicitamente registrados por
módulo. Uma frente em modo `real` sem driver falha fechado. Portas de workflow
agora também têm contratos granulares (`planningOperations`,
`laboratoryOperations`, `inventoryOperations`, `sanitationOperations`), para
que um driver de Estoque não precise substituir o fluxo do Laboratório. Drivers
que tentem substituir a mesma porta falham com erro de composição.

Campo encaminha doses pela `StockDeductionPort`; a composição mockada decora
essa porta para publicar `Campo.DoseMinistrada` no `DomainEventBus`, levando
`operationUuid` como identificador idempotente. O módulo consumidor deve
deduplicar por esse identificador. Não há join entre bases dos módulos. Ainda
não existe driver persistente real nem consumidor de eventos de amostra; o modo
`real` prepara a composição e exige um driver, sem declarar o banco pronto.

Os seeds de módulo são tratados como modelos de leitura. A fábrica os clona
antes de entregá-los aos repositórios; mutações em ciclos, amostras, estoque,
saneamento, visitas, atribuições, tentativas de login ou revogações JWT ficam
na instância que recebeu a requisição. Reiniciar a API descarta esses dados.
Isso isola instâncias de aplicação e testes, mas não é persistência nem uma
garantia de compartilhamento entre processos.

O `RelationalMemoryDatabase` é instanciado junto à base mock no composition
root. O `MockPropertyRepository` lê dele o cadastro de imóveis e monta a
projeção de endereço, território e ACE atribuído. O adapter de operações ACE
sincroniza alterações de atribuição com as tabelas `planejamento` e
`atribuicao` usando a porta transacional; o store de ciclos também espelha
criação, edição e publicação na tabela `ciclo`. Assim, estes fluxos exercitam
as chaves estrangeiras, unicidade e isolamento municipal definidos no modelo
relacional. Os demais domínios ainda usam stores mockados próprios e não foram
migrados para esse banco em memória. A integração não grava em disco e não
substitui um banco real.

`TransactionPort` é definido uma única vez em `core/application/` e usado pelos
adapters relacionais experimentais. A antiga cópia de Gestão foi removida.

Os helpers HTTP de Campo e Territórios convertem os dados da requisição e
delegam filtros, índices de leitura, cobertura territorial, cálculo de
quarteirões e projeção de imóveis a read models em `application/`. Os relatórios
diário, semanal, por ciclo e históricos do ACE delegam validação dos filtros,
autorização por escopo e montagem dos DTOs a `ReportQueryService`; as rotas
apenas extraem parâmetros, chamam o serviço e serializam seu resultado.

## Regras de dependência verificadas

- `domain`, `application` e `server` não importam `database/mock` nem
  `adapters/outbound/mock`.
- `core` não contém mais a antiga fábrica `module-route-services` nem importa
  implementações de `modules/`.
- Adapters HTTP dos módulos não importam bancos nem adapters mockados diretamente.
- Não há imports entre as fatias `modules/territorios`, `campo`, `estoque`,
  `laboratorio` e `gestao`; os modelos necessários a relatórios e catálogos
  são projeções/read models locais ao consumidor.
- A camada HTTP recebe somente contratos de entrada da aplicação.
- Apenas a composição escolhe implementações concretas para criar a API mockada.
- Repositórios de imóveis, catálogo e operações recebem a base por construtor.
- Stores de ACE, workflow, tentativas e revogações não são singletons de módulo.
- As portas de saída ficam na aplicação e podem ser substituídas por adapters
  persistentes sem alterar os casos de uso.

O teste de fronteira está em `tests/architecture/boundaries.test.ts`. Ele
varre os imports das camadas indicadas e falha se encontrar dependência direta
de implementação mockada. A suíte HTTP usa `buildApp(...).inject()` sem abrir
porta local; a aplicação é criada uma vez por arquivo de teste e os cenários
que exercitam mutações usam composições isoladas.

## Testes

```bash
npm --prefix api test
npx tsc -p api/tsconfig.json --noEmit
npm run typecheck
npm run test:api
npm run test:front
npm run test:integration
npm test
```

Os runners limitam `node --test` a no máximo dois arquivos concorrentes. A
suíte HTTP principal usa `Fastify.inject()` em vez de abrir uma porta local,
inclusive em ambiente de sandbox sem permissão de socket.
Os testes HTTP de autenticação foram divididos em
`auth-and-rbac.http.test.ts` e `tenant-and-entitlements.http.test.ts`, sem
remover casos da suíte anterior. Os demais arquivos continuam focados em
campo/sincronização, gestão/relatórios e estoque/laboratório. Cada teste de
escopo mantém sua composição isolada.

`incremental-integration.http.test.ts` exercita via `inject` três
substituições graduais: Campo customizado com os outros módulos mockados;
Campo e Estoque customizados com amostra entregue ao Laboratório mockado por
evento; e oferta Só Campo, com Estoque e Laboratório bloqueados por licença.
Esses adapters são doubles de integração, não drivers persistentes de produção.

Os testes da API estão organizados em `api/tests/architecture`,
`api/tests/unit/domain`, `api/tests/unit/application` e
`api/tests/integration/http`. Os testes de contrato OpenAPI e a suíte de
regressão de segurança/workflows permanecem em `tests/integration/api` e são
executados pelo pipeline raiz; o script da API também executa o contrato
OpenAPI.

## Estado e limites

A configuração segue as fronteiras principais da Clean Architecture e usa
classes de domínio e portas para os fluxos representados. Isso não significa
que o modelo inteiro do PUML já tenha sido convertido em entidades de domínio:
o PUML continua documentação do futuro banco, não é gerador de domínio. Os
campos laboratoriais em aberto permanecem sem semântica inventada.

Os mocks e o limitador de tentativas são voláteis e locais ao processo. JWTs
revogados em uma instância não são revogados automaticamente nas demais. Antes
de produção com múltiplas instâncias, implementar identidade/revogação e
limitação compartilhadas, persistência, transações e isolamento no banco; os
testes de duas composições provam isolamento de instâncias mockadas, não
isolamento do PostgreSQL nem segurança de produção.

As fatias verticais não importam código umas das outras, inclusive por suas
fachadas públicas. Essa fronteira está coberta por uma fitness function que
resolve os imports relativos e falha diante de qualquer dependência cruzada.
O contrato do contexto HTTP não carrega repositórios nem casos de uso de
domínio. `hosts/http-services.ts` é a única fábrica compartilhada que conecta
identidade, rotas e read models das fachadas; ela não instancia repositórios.
