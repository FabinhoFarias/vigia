# Organização DDD do front e da API

**Revisado em:** 08/12/2026

O projeto não mantém mais uma pasta `lib/` genérica. A organização separa o domínio e os casos de uso da infraestrutura mock, os contratos HTTP consumidos pelo front e os helpers de apresentação.

Para a arquitetura atual do backend, portas, adapters, geração do modelo e etapas pendentes, consulte [`api/backend/README.md`](../../api/backend/README.md). Este documento resume principalmente as regras de integração do front.

## Camadas e dependências

```text
app/(dashboard) — páginas e ações: carregam dados e chamam a API
        ↓
app/api — cliente HTTP, serviços e contratos públicos
        ↓
api/backend/application — casos de uso e coordenação de operações
        ↓
api/backend/domain — regras e entidades; sem dependências externas
api/backend/application — casos de uso e portas de saída
        ↑
api/backend/adapters — implementações das portas
api/database/mock — fixtures e stores demonstrativos
api/database/prisma — persistência futura

components — exibe props recebidas e emite eventos/callbacks
app/shared — helpers sem estado de negócio, usados pelo front
```

O código de `api/backend/domain` não importa componentes, Next.js, Express ou dados mockados. Os casos de uso recebem dependências por interfaces; os adaptadores em `api/database/mock` implementam essas interfaces na demonstração. O front importa contratos HTTP e não importa dados da infraestrutura.

## Diretórios

| Caminho                                      | Responsabilidade                                                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `api/backend/domain/<domínio>`               | Tipos e regras de negócio independentes de framework e armazenamento.                                         |
| `api/backend/application/use-cases`          | Operações da aplicação; coordenam domínio e portas.                                                           |
| `api/backend/application/ports/outbound`     | Contratos de saída exigidos pelos casos de uso.                                                               |
| `api/backend/adapters/outbound/mock`         | Implementações mockadas dessas portas.                                                                        |
| `api/backend/domain/<contexto>`              | Entidades comportamentais, serviços e tipos próprios do contexto; mantidos manualmente e cobertos por testes. |
| `api/database/schema`                        | Snapshot documental do PUML; não gera entidades nem participa do build do domínio.                            |
| `api/database/mock/data/<domínio>.ts`        | Fixtures atualmente usadas pelos endpoints da API.                                                            |
| `api/database/mock/data/scenarios/<domínio>` | Cenários demonstrativos migrados de `lib/`, agrupados por contexto. Não são importados pelo front.            |
| `app/api/contracts.ts`                       | DTOs públicos e tipos de payload/resposta usados pelo front.                                                  |
| `app/api/services.ts` e `client.ts`          | Chamadas da API realizadas pelas páginas e ações em `app/`.                                                   |
| `app/shared/<domínio>`                       | Helpers client-safe de parsing/apresentação sem fixtures.                                                     |
| `components/<domínio>`                       | Componentes de interface; recebem dados por props e emitem eventos.                                           |

## Fixtures e fonte dos dados

As fixtures que estavam em `lib/**/demo-data.ts`, `demo-users.ts`, `operations-data.ts`, `casas-demo.ts` e `mockups/` foram transferidas para `api/database/mock/data/scenarios/`, separadas por contexto. Os dados ativos da API continuam nos módulos `api/database/mock/data/<domínio>.ts` e nos repositórios mockados. Ao substituir o mock pelo banco, a rota e o componente devem continuar usando o mesmo caso de uso e contrato; troca-se a implementação do repositório.

O diretório `scenarios/` preserva cenários demonstrativos completos que não são a fonte de leitura das rotas atuais. Evite conectá-los diretamente a páginas ou componentes. Para alterar o que a API realmente entrega, altere a fixture canônica usada pelo repositório/API do domínio ou conecte um novo adaptador.

## Regras para novas funcionalidades

1. Defina entidades e invariantes em `api/backend/domain/<domínio>`; o PUML gera o retrato estrutural do banco.
2. Defina uma porta de saída em `api/backend/application/ports/outbound` e implemente o caso de uso em `api/backend/application/use-cases`.
3. Se a implementação atual for demonstrativa, coloque os dados em `api/database/mock/data/<domínio>.ts` e injete o adapter mockado de `api/backend/adapters/outbound/mock`.
4. Exponha ou atualize o DTO em `app/api/contracts.ts` e o endpoint em `api/server`.
5. Faça a chamada somente na página ou Server Action em `app/`; passe a resposta ao componente.
6. O componente não importa fixture, repositório, módulo de `api/backend/` ou helper de domínio. Ele apresenta props e comunica eventos.
7. Helpers usados pelo navegador ficam em `app/shared/`, sem importar `api/database/mock` nem `api/backend`.

Os dados em `api/database/mock/data` e seus cenários são demonstrativos; os stores em memória não fornecem persistência durável. Eles não equivalem a persistência nem a informação oficial de saúde. Os handlers que ainda acessam mocks diretamente estão listados como migração pendente em `api/backend/README.md`.
