# Arquitetura da API

**Revisão:** 12/12/2026

## Fluxo de uma requisição

```text
Cliente HTTP
  → server/app.ts (Express: valida HTTP, autentica e serializa a resposta)
  → application (caso de uso + porta de entrada)
  → porta de saída
  → adapter escolhido na composition root
  → database/mock (na configuração demonstrativa atual)
```

O Express é o adapter de entrada existente. Ele permanece responsável pelo
protocolo HTTP, validação do payload e códigos de resposta. As regras de
negócio pertencem ao domínio ou aos casos de uso; a camada HTTP recebe as
dependências pela interface `ApiUseCases` e não seleciona repositórios.

## Responsabilidade das pastas

| Camada               | Caminho                               | Responsabilidade                                                                            |
| -------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------- |
| Domínio              | `backend/domain/`                     | Entidades/agregados, invariantes, tipos e políticas independentes de HTTP e infraestrutura. |
| Aplicação            | `backend/application/use-cases/`      | Orquestrar operações e aplicar regras que coordenam o domínio e as portas.                  |
| Portas de entrada    | `backend/application/ports/inbound/`  | Contratos dos casos de uso consumidos pela camada HTTP.                                     |
| Portas de saída      | `backend/application/ports/outbound/` | Contratos de persistência, identidade e demais serviços externos.                           |
| Adapters de saída    | `backend/adapters/outbound/`          | Implementações concretas das portas, incluindo os adapters mockados atuais.                 |
| Composição           | `backend/composition/`                | Instanciar adapters, injetar portas nos casos de uso e montar `ApiUseCases`.                |
| Transporte           | `server/`                             | Express, autenticação HTTP, validação de DTOs e apresentação de erros/respostas.            |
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

O servidor Express é montado por `createApi(dependencies)` (`buildApp` é um
alias explícito). Para trocar o mock pelo banco, outra composição implementa as
mesmas portas de saída, cria os mesmos casos de uso e entrega um `ApiUseCases`
ao transporte. As rotas não precisam importar Prisma nem conhecer o adapter.

Os seeds de módulo são tratados como modelos de leitura. A fábrica os clona
antes de entregá-los aos repositórios; mutações em ciclos, amostras, estoque,
saneamento, visitas, atribuições, tentativas de login ou revogações JWT ficam
na instância que recebeu a requisição. Reiniciar a API descarta esses dados.
Isso isola instâncias de aplicação e testes, mas não é persistência nem uma
garantia de compartilhamento entre processos.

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
varre os imports estáticos das três camadas indicadas e falha se encontrar
dependência direta de implementação mockada.

## Testes

```bash
npm --prefix api test
npm --prefix api run build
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
