# VIGIA+ API

Esta pasta contém a implementação da API e pode ser copiada para um repositório independente. A borda HTTP é Fastify, com `@fastify/express` hospedando temporariamente rotas Express em migração. Os contextos, hosts, adapters e testes ficam junto da API; não há dependência dos componentes do front-end.

## Estrutura

```text
api/
├── core/                         # identidade, privacidade, segurança e HTTP comuns
├── modules/<contexto>/           # domain, application e adapters/http + adapters/mock
│   └── campo/application/attachment-storage-port.ts
├── hosts/
│   ├── api-use-cases.ts           # casos de uso e portas da aplicação
│   ├── hybrid-composition.ts      # composição de módulos e adapters
│   ├── api-dependencies.ts        # dependências da composição padrão
│   ├── campo-standalone.ts        # host standalone de Campo
│   ├── laboratorio-standalone.ts # host standalone de Laboratório
│   └── full-platform.ts           # host da plataforma completa
├── database/
│   ├── mock/                      # fixtures e RelationalMemoryDatabase
│   ├── prisma/                    # schema, migration, seed e client Prisma
│   └── prisma-adapters/           # primeiros adapters de repositório Prisma
├── server/                       # aplicação Fastify, rotas e bridge Express
├── tests/contract/ports/          # contratos parametrizados das ports
├── docs/                          # arquitetura, integração e governança
├── openapi-v1.json                # contrato HTTP
├── index.ts                       # adapter Node/Vercel no monorepo
├── [...path].ts                   # encaminhamento das rotas Vercel no monorepo
└── package.json                   # dependências e comandos independentes
```

Os casos de uso dependem de contratos definidos por contexto em `modules/<contexto>/application/`. Implementações mock ficam em `modules/<contexto>/adapters/mock/`; rotas HTTP e mapeamentos ficam em `modules/<contexto>/adapters/http/`. `hosts/` compõe as dependências. Sem uma URL de banco de runtime (`POSTGRES_PRISMA_URL`, `POSTGRES_URL`, `DATABASE_URL` ou `POSTGRES_URL_NON_POOLING`), a API seleciona adapters mock em qualquer ambiente. Com uma URL configurada, `MODULE_MODE_*` pode selecionar drivers por módulo; `API_DEMO_MODE=true` continua habilitando explicitamente o runtime demonstrativo.

O servidor usa Fastify como borda HTTP e `@fastify/express` como ponte temporária para as rotas Express em migração. Consulte [`docs/arquitetura-clean.md`](docs/arquitetura-clean.md) para limites e composição das camadas.

## Estado atual de dados e identidade

`RelationalMemoryDatabase` já sustenta adapters mock relacionais de imóveis e territórios, estoque, laboratório, planejamento, saneamento e sincronização. O estado vive na memória do processo; reiniciar a API restaura os dados iniciais e não há persistência PostgreSQL/PostGIS operacional ligada ao runtime de produção.

`database/prisma/` contém `schema.prisma`, migration inicial com PostGIS e RLS, seed e cliente Prisma. Os primeiros adapters Prisma estão em `database/prisma-adapters/`, incluindo repositórios de imóveis e relatórios e o gerenciador de transações. Esses adapters ainda não substituem os adapters mock no runtime padrão. A autenticação usa o provedor demonstrativo `MockIdentityProvider`; não há provedor de identidade real ligado em produção.

O modelo lógico em `../docs/arquitetura/banco/modelo_completo.puml` e o catálogo em `database/schema/modelo-relacional.json` são referências documentais. Regras comportamentais são mantidas por contexto e têm testes próprios; projeções de leitura também usam contratos `*Record`, portanto o modelo relacional não implica uma entidade de domínio por tabela.

## Executar em um repositório separado

Com Node.js 20 ou superior:

```bash
cp .env.example .env
npm install
npm run dev
```

O servidor inicia em `http://localhost:4000`. Confira a disponibilidade:

```bash
curl http://localhost:4000/health
```

Para compilar e iniciar a versão emitida:

```bash
npm run build
npm start
```

Configure `API_JWT_SECRET` e `VIGIA_RESIDENT_DATA_PROTECTION_KEY` com segredos próprios de pelo menos 32 bytes; gere uma chave aleatória com `openssl rand -base64 32`. A chave de proteção cifra campos pessoais e deriva o índice de busca de CPF. Mantenha os segredos fora do Git, use valores distintos por ambiente e planeje recifrar os dados antes de rotacionar a chave. Sem segredos configurados, somente `NODE_ENV=test` permite chaves JWT efêmeras e de demonstração; em desenvolvimento, fallback de segredos exige `API_DEMO_MODE=true`, e a chave de proteção aleatória local não é adequada à persistência. Produção sempre exige segredos configurados. Sem URL de banco, o runtime mock usa dados demonstrativos; não o use como armazenamento de dados reais.

`API_DEMO_MODE=true` seleciona os adapters mock sem exigir variáveis `MODULE_MODE_*`; use essa configuração para demonstração com dados fictícios e segredos próprios. Sem URL de banco, os adapters mock são selecionados automaticamente e qualquer configuração `MODULE_MODE_*=real` não ativa acesso ao banco. Com URL configurada, as variáveis opcionais `MODULE_MODE_*` aceitam `real` ou `mock`. Limites HTTP padrão são 120 solicitações por IP confiável e 30 mutações por ator autenticado e município a cada 60 segundos, configuráveis por `API_GLOBAL_RATE_LIMIT_PER_MINUTE` e `API_MUTATION_RATE_LIMIT_PER_MINUTE`. O IP respeita apenas os saltos definidos por `TRUST_PROXY`/`TRUST_PROXY_HOPS`; sem proxy confiável, `X-Forwarded-For` não altera a chave. Respostas limitadas incluem `429` e `Retry-After: 60`. O cache de leitura usa `API_READ_CACHE_ACTIVE_TTL_SECONDS` (1800) e `API_READ_CACHE_CLOSED_TTL_SECONDS` (86400); as chaves incluem município, ciclo, recurso, query, papel e identidade/recorte de visibilidade, além de assinatura de política quando fornecida. Imóveis e moradores não entram nesse cache. Visitas, tarefas e alteração da política invalidam o cache do município (ou município/ciclo quando o evento fornece ciclo). Cache e rate limit permanecem em memória por processo; uma implantação com várias réplicas precisa de armazenamento compartilhado para manter a consistência. Consulte [`docs/README.md`](docs/README.md) para rotas, escopos e decisões de segurança.

## Integração com o front VIGIA+

No monorepo, `npm run dev` inicia o Next.js e a API juntos. Server Components em `app/(dashboard)/` consultam a API por `app/api/services.ts` e `app/api/client.ts`. Mutações passam por Server Actions em `app/(dashboard)/*/actions.ts`; essas ações chamam a API server-side e revalidam tags e rotas afetadas. Componentes recebem DTOs por props e não chamam a camada HTTP. As rotas em `app/api/auth/` são adaptadores BFF same-origin: chamam a API por HTTP e mantêm o JWT em cookie `HttpOnly`.

O front chama a API por BFF same-origin. Em desenvolvimento, a API aceita as origens locais `localhost:3000` e `localhost:3001`; em produção, não habilita CORS para origens de navegador externas. Mobile e integrações usam os endpoints de autenticação próprios e Bearer token, sem depender de cookies do navegador.

## Relatórios e fontes de dados

A API valida as referências de dia, semana ISO, mês, semana epidemiológica e ciclo, consulta os registros do município autorizado e monta o DTO do relatório. O front solicita o período pela função HTTP em `app/api/services.ts` e apresenta os dados retornados. A seleção de período consolidado é feita por `GET /v1/:municipalityId/relatorios/periodo`.

Consulte [`docs/README.md`](docs/README.md) para o índice da documentação da API e [`docs/integracao-front-pendencias.md`](docs/integracao-front-pendencias.md) para o inventário de integrações.
