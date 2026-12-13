# Arquitetura da API

**Revisão:** 12/12/2026

## Fluxo de uma requisição

```text
Cliente HTTP
  → server/fastify-app.ts (Fastify + inject; bridge temporário para rotas Express)
  → server/app.ts (handlers HTTP atuais)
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

| Camada               | Caminho                               | Responsabilidade                                                                            |
| -------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------- |
| Domínio              | `backend/domain/`                     | Entidades/agregados, invariantes, tipos e políticas independentes de HTTP e infraestrutura. |
| Aplicação            | `backend/application/use-cases/`      | Orquestrar operações e aplicar regras que coordenam o domínio e as portas.                  |
| Portas de entrada    | `backend/application/ports/inbound/`  | Contratos dos casos de uso consumidos pela camada HTTP.                                     |
| Portas de saída      | `backend/application/ports/outbound/` | Contratos de persistência, identidade e demais serviços externos.                           |
| Adapters de saída    | `backend/adapters/outbound/`          | Implementações concretas das portas, incluindo os adapters mockados atuais.                 |
| Composição           | `backend/composition/`                | Instanciar adapters, injetar portas nos casos de uso e montar `ApiUseCases`.                |
| Transporte           | `server/`                             | Fastify como borda HTTP; bridge Express temporário, autenticação, DTOs e apresentação.      |
| Dados demonstrativos | `database/mock/`                      | Seeds por domínio e stores voláteis usados pelos adapters mockados.                         |

As antigas portas em `backend/application/ports/identity-provider.ts` e
`login-attempt-store.ts` foram removidas. Os contratos canônicos são os de
`ports/outbound/`.

## Composição e substituição do mock

`createInMemoryDependencies(seed?)`, em
`backend/composition/api-dependencies.ts`, é o composition root da configuração
mockada. Ele cria uma base por chamada com `createMockDatabase`, instancia os
repositórios e serviços em memória, e injeta cada dependência nos casos de uso.
`createMockApiDependencies` permanece como nome compatível para os consumidores
existentes e também cria um grafo novo em cada chamada.

`buildApp(dependencies)` cria a aplicação Fastify; `createApi(dependencies)`
monta os handlers Express legados hospedados pelo bridge. `createApiWithPlugins`
é assíncrona porque conclui a composição Fastify. Para trocar o mock pelo
banco, outra composição implementa as mesmas portas de saída, cria os mesmos
casos de uso e entrega `ApiUseCases` ao transporte. As rotas não importam Prisma
nem conhecem os adapters.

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

## Regras de dependência verificadas

- `domain`, `application` e `server` não importam `database/mock` nem
  `adapters/outbound/mock`.
- A camada HTTP recebe somente contratos de entrada da aplicação.
- Apenas a composição escolhe implementações concretas para criar a API mockada.
- Repositórios de imóveis, catálogo e operações recebem a base por construtor.
- Stores de ACE, workflow, tentativas e revogações não são singletons de módulo.
- As portas de saída ficam na aplicação e podem ser substituídas por adapters
  persistentes sem alterar os casos de uso.

O teste de fronteira está em `tests/architecture/boundaries.test.ts`. Ele
varre os imports das três camadas indicadas e falha se encontrar dependência
direta de implementação mockada. A suíte HTTP usa `buildApp(...).inject()` e
cria uma composição nova por teste para evitar estado compartilhado.

## Testes

```bash
npm --prefix api test
npm --prefix api run build
npx tsc -p api/tsconfig.json --noEmit
npm run typecheck
npm run test:integration
```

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
