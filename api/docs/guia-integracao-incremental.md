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

`mock` é o padrão seguro. `real` só é aceito quando um `ModuleDriver` daquele
módulo estiver registrado no host; caso contrário, a API falha na composição.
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

Ainda existem contratos compartilhados, em especial `municipalCatalog`, e
`ApiUseCases` mantém `workflowOperations` como compatibilidade para a composição
mockada atual. Antes de ativar drivers reais simultâneos para Territórios e
Gestão, separe leituras do catálogo por contexto e remova o uso de
compatibilidade. O modo `real` é um seletor de composição; ele não cria por si
só adapter, conexão ou migração de banco.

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
