# Guia de integração incremental por módulo

**Revisão:** 14/12/2026
**Objetivo:** trocar adapters mockados por serviços reais em uma frente de cada
vez, preservando as demais.

## Modos por módulo

Configure no ambiente da API:

```dotenv
MODULE_MODE_TERRITORIOS=mock
MODULE_MODE_CAMPO=mock
MODULE_MODE_ESTOQUE=mock
MODULE_MODE_LABORATORIO=mock
MODULE_MODE_GESTAO=mock
```

Sem URL PostgreSQL ou com `API_DEMO_MODE=true`, `mock` pode ser usado
explicitamente. Com URL PostgreSQL e `API_DEMO_MODE` diferente de `true`, os
cinco modos precisam estar em `real`; um modo ausente, inválido ou `mock` faz a
inicialização falhar com `ModuleDriverConfigurationError`. Não há fallback de
runtime integrado para `mockApiPlugin`. `real` só é aceito quando o driver
daquele módulo fornece todas as suas portas; caso contrário, a API falha na
composição.
O endpoint `/health` mostra o modo efetivo configurado para as cinco frentes.
`hosts/hybrid-composition.ts` é a composição única de plugins, overrides e
drivers. `api-plugin.ts` e `full-platform.ts` mantêm fachadas compatíveis; os
hosts standalone usam o mesmo seletor de drivers. `api-dependencies.ts` limita-se
a fornecer as dependências mock e `http-services.ts` transforma serviços em
helpers de rota sem instanciar repositórios. O host monta cada frente pelas
fachadas públicas exportadas nos `index.ts` dos módulos; detalhes de adapter não
devem ser importados pelo servidor ou por outro módulo.

Em Territórios, `territories.routes.ts`, `properties.routes.ts` e
`location-events.routes.ts` registram os endpoints por sub-recurso. A fachada
`modules/territorios/index.ts` registra os três mantendo paths, schemas e
middlewares existentes. Cálculos e projeções usam read models da aplicação.

## Sequência recomendada

### 1. Territórios e identidade

Implemente adapters para imóveis e catálogo territorial sem mudar os contratos
de aplicação. Valide `municipalityId`, secretaria e unidade dentro dos métodos
de consulta e escrita. Não compartilhe repositórios entre prefeituras.

### 2. Campo

Substitua `aceOperations` por um driver de campo. Cada visita deve manter
`operationUuid` estável e idempotente. Para tratamento, envie a dose por
`StockDeductionPort`; Campo não consulta diretamente as tabelas de Estoque.

### 3. Estoque

Implemente `inventoryOperations` e o adapter de `StockDeductionPort` do lado do
Estoque. O evento `Campo.DoseMinistrada` inclui `operationUuid`, prefeitura,
produto, quantidade e visita de origem. O consumidor valida o tenant e deduplica
por `operationUuid` antes de alterar o saldo.

### 4. Gestão

Implemente as portas granulares de planejamento e saneamento, além da leitura de
relatórios quando a persistência estiver definida. Relatórios devem ser
derivados de portas de leitura autorizadas, sem consultas SQL na borda HTTP.

### 5. Laboratório

Mantenha a frente em `mock` até que o fluxo operacional e os contratos de
interoperabilidade sejam validados. Quando integrar, use
`laboratoryOperations` e um consumidor de eventos de coleta com deduplicação e
rastreabilidade. O consumidor de amostras ainda não está implementado.

## Contratos e limites da composição atual

Um `ModuleDriver` declara o código do módulo e fornece as portas que substitui.
Os contratos de workflow já são separados em planejamento, laboratório, estoque
e saneamento, permitindo misturar essas capacidades. Se dois drivers
reivindicarem a mesma porta, a inicialização falha. Essa validação evita
substituições silenciosas.

As leituras municipais estão separadas por contexto: `organizationDirectory`,
`territoryReader`, `planningCycleReader`, `stockProductReader` e `sampleReader`.
O catálogo genérico foi removido. A composição mantém ports de aplicação
separados para planejamento, laboratório, estoque e saneamento. O modo `real` é
um seletor de composição; ele não cria por si só adapter, conexão ou migração
de banco.

Os registradores públicos ficam nos `index.ts` das frentes. O host reúne
os helpers de adaptação HTTP em `hosts/http-services.ts`; cálculos e projeções
de relatório e território ficam nos serviços de aplicação. Para plugar somente
Campo, registre um driver `CAMPO` que forneça `aceOperations` ao chamar
`buildFullPlatformHost` e configure `MODULE_MODE_CAMPO=real`.

### Ponto de plugue de Campo (Fase 2)

`modules/campo/index.ts` exporta `CampoModuleOverrides`, com as portas
`visitWriter`, `aceOperationsRepository` e `stockDeductionPort`. O host oferece
`createCampoModuleDriver(overrides, createAceOperations)` em
`hosts/campo-module-driver.ts`. A fábrica recebe essas portas e compõe o
serviço de aplicação que implementa `ApiUseCases["aceOperations"]`; o driver
entrega ao host apenas essa porta da aplicação.

```ts
const campoOverrides: CampoModuleOverrides = {
  visitWriter: prismaVisitWriter,
  aceOperationsRepository: prismaAceOperationsRepository,
  stockDeductionPort,
};

const campoDriver = createCampoModuleDriver(campoOverrides, (ports) =>
  createCampoOperations(ports),
);

const app = buildFullPlatformHost({}, [campoDriver]);
```

Configure `MODULE_MODE_CAMPO=real` e mantenha as outras flags em `mock`.
`createCampoOperations` representa o adaptador de composição da implementação
real: converte as três portas no contrato já consumido pelas rotas. O driver de
Campo não deve fornecer portas de Estoque, Laboratório, Territórios ou Gestão.
`incremental-integration.http.test.ts` cobre Campo real com os demais módulos
mockados e Campo + Estoque reais com Territórios, Laboratório e Gestão mockados.
As outras quatro frentes conservam as portas fornecidas pela composição
mock. O contrato HTTP compartilhado e as dependências entre fachadas
são compostos pelo host comum; módulos continuam proibidos de importar código
uns dos outros e recebem contratos por injeção.

Os exemplos executáveis estão em
`tests/integration/http/incremental-integration.http.test.ts`. Eles mostram
como substituir as portas de Campo e Estoque, observar a deduplicação por
`operationUuid`, entregar uma coleta ao Laboratório pelo `DomainEventBus` e
recusar chamadas às frentes desabilitadas com `MODULE_NOT_LICENSED`. Os drivers
usados pelo teste simulam adapters substituíveis e não representam uma conexão
persistente de produção.

## Verificação local

Use testes unitários para as portas dos drivers, testes de integração para
fluxos entre módulos via portas/eventos e testes HTTP para autorização e
isolamento municipal. Os testes da API rodam com concorrência máxima de dois
arquivos. A suíte HTTP usa `Fastify.inject()`, sem abrir sockets.

## Rastreabilidade atual da integração PostgreSQL

Estado estático do repositório em 31/12/2026. `[x]` indica implementação
presente e coberta por teste local; `[~]` indica artefato implementado cuja
validação depende de banco conectado; `[ ]` indica execução externa ainda não
confirmada.

| Estado | Requisito                                                                                                          | Evidência no repositório                                                                                                                                                                                                    | Limite / próximo passo                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [x]    | Composição fail-closed quando há PostgreSQL e demo não está explicitamente ativa.                                  | `hosts/hybrid-composition.ts`, `hosts/full-platform.ts`, `index.ts`, `tests/unit/composition/hybrid-modules.test.ts`                                                                                                        | Os cinco `MODULE_MODE_*` precisam ser `real`; ausência, modo `mock` ou driver faltante falha antes de servir requisições. |
| [x]    | Drivers das cinco frentes fornecem todas as portas declaradas.                                                     | `hosts/territorios-module-driver.ts`, `hosts/campo-module-driver.ts`, `hosts/estoque-module-driver.ts`, `hosts/laboratorio-module-driver.ts`, `hosts/gestao-module-driver.ts`                                               | A composição e a lista de portas são verificadas no teste unitário; isso não confirma o estado do banco remoto.           |
| [x]    | Anexos usam referência externa e metadados; a API não recebe nem serve conteúdo binário.                           | `modules/campo/application/attachment-storage-port.ts`, `modules/campo/adapters/http/routes.ts`, `database/prisma-adapters/prisma-attachment-reference-repository.ts`, `tests/integration/http/campo-and-sync.http.test.ts` | POST binário retorna `501`; a rota de leitura lista metadados. Não há rota de download de arquivo.                        |
| [x]    | O contrato `ExternalAttachmentReference` não inclui bytes, Base64, armazenamento binário nem URL servida pela API. | `tests/unit/composition/hybrid-modules.test.ts`, `tests/contract/ports/campo-operations.contract.ts`                                                                                                                        | O serviço externo referenciado permanece responsável por guardar e servir o arquivo.                                      |
| [~]    | Server Actions do dashboard redirecionam sessão expirada e mantêm status/código de falhas da API.                  | `app/(dashboard)/*/actions.ts`                                                                                                                                                                                              | Cobrir o contrato com teste dedicado de Server Actions; 5xx e integridade continuam como erros explícitos.                |
| [~]    | Leituras sem registros apresentam coleções vazias e agregados zerados sem ocultar falhas reais.                    | `tests/integration/http/gestao-and-reports.http.test.ts`, adapters de leitura por módulo                                                                                                                                    | Validar o estado vazio de cada módulo contra banco online; 401, 5xx e conflitos de integridade não são estado vazio.      |
| [~]    | Smoke pós-deploy verifica que a rota protegida de ciclos de planejamento está montada.                             | `.github/workflows/deploy.yml` (`/v1/__deploy-smoke__/planejamento/ciclos`)                                                                                                                                                 | O workflow ainda precisa executar após publicação; a resposta `401` confirma rota/autenticação, não provisiona ciclos.    |
| [~]    | `planning_cycles` resolve o ano pelo fuso municipal e provisiona seis ciclos bimestrais idempotentes.              | `database/prisma-adapters/prisma-planning-cycle-repository.ts`, `core/domain/brazil-date-time.ts`, `scripts/provision-planning-cycles.ts`                                                                                   | A lógica foi exercitada no banco de teste; repetir smoke no banco de produção e confirmar os fusos persistidos.           |
| [~]    | Schema e migrações estão versionados; `prisma:migrate:test` confirmou o banco de teste atualizado.                 | `database/prisma/schema.prisma`, `database/prisma/migrations-v8/app/`                                                                                                                                                       | O estado de outros bancos não foi verificado.                                                                             |
| [~]    | Modelos tenant, incluindo `Anexo`, declaram escopo RLS no contrato Prisma.                                         | `database/prisma/schema.prisma` (`@@rls`), políticas em `database/prisma/migrations-v8/`                                                                                                                                    | O estado efetivo de `ENABLE`/`FORCE ROW LEVEL SECURITY`, grants e isolamento depende do smoke test PostgreSQL.            |
| [ ]    | Migrações, cadeia TLS e suíte de RLS foram confirmadas contra o banco conectado.                                   | `tests/integration/security/postgres-rls.integration.test.ts`                                                                                                                                                               | Executar `prisma:migrate:test` e `test:contract:prisma` com CA confiável e papel de runtime não proprietário.             |

**Pendência externa explícita:** ainda é necessário validar migrações, TLS, RLS e
estado vazio por módulo contra o banco online de cada ambiente; testes locais não
confirmam a configuração efetiva do PostgreSQL de produção.
