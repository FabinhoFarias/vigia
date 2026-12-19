# Documentação da API VIGIA+

A implementação, composição e estado atual estão descritos em [`../README.md`](../README.md). O servidor usa Fastify como borda HTTP e `@fastify/express` para hospedar rotas Express ainda em migração. Os dados demonstrativos e a identidade continuam mockados; reiniciar o processo restaura o estado inicial.

## Arquitetura

```text
Cliente web/mobile/integração
            │ HTTPS + JSON
            ▼
server/       Fastify, autenticação, autorização, plugins e bridge Express
            ▼
hosts/        composição de casos de uso e adapters por módulo
            ▼
modules/*/application  casos de uso e ports do contexto
            ▼                 ▲
modules/*/domain       regras, entidades e tipos do contexto
            ▲
modules/*/adapters/http e adapters/mock
            ▲
database/mock  seeds e estado relacional volátil
```

`server/app.ts` compõe a borda Fastify. As rotas dos contextos ficam em `modules/<contexto>/adapters/http/`; a validação HTTP comum está em `core/adapters/http/request-schemas.ts`. `hosts/api-use-cases.ts` monta os casos de uso, e `hosts/hybrid-composition.ts` compõe os módulos com `RelationalMemoryDatabase` e adapters mock. A configuração de driver por módulo fica em `server/module-driver-config.ts` e usa variáveis `MODULE_MODE_*`.

O banco relacional em memória já sustenta adapters mock de imóveis/territórios, estoque, laboratório, planejamento, saneamento e sincronização. A memória é volátil e não equivale a PostgreSQL persistente.

## PostgreSQL e identidade

`database/prisma/` contém `schema.prisma`, migration inicial com PostGIS e RLS, seed e cliente Prisma. Os primeiros adapters estão em `database/prisma-adapters/`: repositório de imóveis, repositório de relatórios operacionais e gerenciador de transações. Eles ainda não estão conectados ao runtime padrão, que permanece em modo `mock`; não há persistência PostgreSQL/PostGIS operacional ligada em produção.

A composição padrão usa `MockIdentityProvider` e autenticação demonstrativa. Ainda não há provedor de identidade real ligado em produção. Para um ambiente de produção real, também são necessários armazenamento durável e compartilhado, configuração operacional dos adapters persistentes e um provedor de identidade apropriado.

## Rodar localmente

Na pasta `api/`, copie `.env.example` para `.env`, instale dependências e execute `npm run dev`. O servidor usa `API_PORT` (padrão 4000) e disponibiliza `GET /health`. No monorepo, use `npm run dev` para subir front e API juntos ou `npm run api:dev` para somente a API.

## Autenticação e isolamento

- `POST /v1/auth/login` emite sessão web por cookie `HttpOnly`.
- `POST /v1/auth/mobile/login` entrega credencial Bearer para armazenamento seguro no dispositivo.
- `POST /v1/auth/token` usa client credentials para integrações autorizadas.
- `GET /v1/:municipalityId/auth/me` retorna a identidade autenticada.
- Recursos municipais usam `:municipalityId` no caminho e o servidor compara o identificador com as claims do token antes de responder.
- `POST /v1/auth/switch-role` é exclusivo da sessão web demonstrativa e troca o cookie por um novo token.

As permissões são conferidas na API. CORS controla origens de navegadores; não substitui autenticação ou autorização. O login compartilhado e os adapters em memória são adequados somente à demonstração.

## Contrato, validação e erros

[`../openapi-v1.json`](../openapi-v1.json) descreve os caminhos documentados. Schemas Zod de entrada ficam em `../core/adapters/http/request-schemas.ts`; o contexto HTTP uniformiza validação e erros. Respostas protegidas usam `Cache-Control: private, no-store`; logs registram rota, status, duração, request ID e contexto operacional sem incluir tokens, credenciais ou corpo da requisição.

## Configuração de demonstração

Use as variáveis descritas em [`../.env.example`](../.env.example). Em produção, `API_JWT_SECRET` deve ter pelo menos 32 caracteres. A senha demo requer pelo menos 8 caracteres e só fica habilitada quando `API_DEMO_MODE=true`. Nunca versione `.env` ou segredos. Os valores de demonstração não devem ser usados com dados reais.

## Documentos

- [`governanca-isolamento-integracoes.md`](governanca-isolamento-integracoes.md): governança e isolamento para integrações futuras.
- [`integracao-front-pendencias.md`](integracao-front-pendencias.md): inventário de integração entre telas e API.
- [`plano-correcao-api-mockada.md`](plano-correcao-api-mockada.md): estado e plano de evolução dos fluxos demonstrativos.
- [`arquitetura-clean.md`](arquitetura-clean.md): responsabilidades das camadas, composição, injeção e limites atuais.
