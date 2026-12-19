# Organização DDD do front-end e da API

**Revisado em:** 19/12/2026

O repositório separa a interface, o núcleo transversal da API, os contextos de negócio e os adapters de infraestrutura. A estrutura atual e os limites da API estão descritos em [`api/README.md`](../../api/README.md) e [`api/docs/arquitetura-clean.md`](../../api/docs/arquitetura-clean.md).

## Camadas e fluxo de dados

```text
app/(dashboard) — Server Components carregam dados; actions.ts registra mutações
        ↓ leitura                         ↑ escrita
app/api/services.ts e client.ts       Server Actions ("use server")
        ↓                                  ↓
        └──────────── API HTTP ────────────┘
                         ↓
api/server — borda Fastify e ponte @fastify/express para rotas em migração
                         ↓
api/hosts — composição de casos de uso e adapters
                         ↓
api/modules/<contexto>/{domain,application,adapters}
                         ↓
adapters mock em memória (runtime padrão)

components — recebem props e emitem callbacks, sem importar a camada HTTP
```

As páginas em `app/(dashboard)/` leem pela camada server-side em `app/api/services.ts` e `app/api/client.ts`. As mutações usam Server Actions em `app/(dashboard)/*/actions.ts`; elas chamam a API, autenticam pela sessão do servidor e invalidam tags e rotas com `revalidateTag` e `revalidatePath` quando necessário. Componentes em `components/` recebem dados por props e expõem callbacks, sem importar cliente HTTP, services ou adapters.

## Estrutura da API

| Caminho | Responsabilidade |
| --- | --- |
| `api/core/` | Identidade, contexto municipal, privacidade, segurança e infraestrutura HTTP transversais. |
| `api/modules/<contexto>/domain/` | Regras e tipos de domínio do contexto. |
| `api/modules/<contexto>/application/` | Casos de uso e contratos/ports exigidos pelo contexto. |
| `api/modules/<contexto>/adapters/http/` | Rotas e mapeamento entre HTTP e os casos de uso. |
| `api/modules/<contexto>/adapters/mock/` | Implementações demonstrativas das ports. |
| `api/hosts/api-use-cases.ts` | Montagem das dependências e casos de uso expostos pela API. |
| `api/hosts/hybrid-composition.ts` | Composição dos adapters por módulo e do banco relacional em memória. |
| `api/hosts/` | Hosts standalone por contexto e host da plataforma completa. |
| `api/server/` | Aplicação Fastify, configuração de módulos e ponte temporária `@fastify/express`. |
| `api/database/mock/relational-memory-database.ts` | Banco relacional volátil usado pelos adapters mock relacionais. |
| `api/database/prisma-adapters/` | Primeiros adapters Prisma; ainda não ligados ao runtime padrão. |
| `api/tests/contract/ports/` | Suítes contratuais parametrizadas para ports de repositório. |

A documentação da API começa em [`api/README.md`](../../api/README.md); [`api/docs/README.md`](../../api/docs/README.md) lista seus guias e limites atuais.

## Runtime e limites atuais

O runtime padrão usa modo `mock`, `RelationalMemoryDatabase` e o `MockIdentityProvider`. A base relacional em memória é compartilhada pelos adapters mock de imóveis/territórios, estoque, laboratório, planejamento, saneamento e sincronização. Esses dados são voláteis e reiniciar o processo restaura o estado inicial.

O repositório contém `schema.prisma`, migration inicial com PostGIS e RLS, seed e primeiros adapters em `api/database/prisma-adapters/`. Essa infraestrutura ainda não está conectada ao runtime de produção; não há persistência PostgreSQL/PostGIS operacional nem provedor de identidade real ligado em produção.

## Regras para novas funcionalidades

1. Mantenha regras e tipos próprios do contexto em `api/modules/<contexto>/domain/` e contratos de aplicação em `api/modules/<contexto>/application/`.
2. Implemente adapters HTTP e mock dentro do contexto dono, sem importar internals de outros módulos.
3. Conecte a composição em `api/hosts/` e exponha rotas pela borda em `api/server/`.
4. Leia dados em Server Components usando `app/api/services.ts` ou `app/api/client.ts`.
5. Encaminhe mutações por Server Actions em `app/(dashboard)/*/actions.ts` e invalide o cache afetado após sucesso.
6. Mantenha componentes em `components/` independentes da camada HTTP: props entram, callbacks saem.
7. Use helpers em `app/shared/` para parsing e apresentação client-safe; não importe infraestrutura da API no front.
