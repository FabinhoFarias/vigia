# Documentação da API VIGIA+

A implementação executável está em `../server`, os casos de uso e adaptadores em `../backend`, e o contrato OpenAPI em `../openapi-v1.json`. Os dados atuais são demonstrativos e ficam em memória; reiniciar o processo restaura as fixtures e elimina alterações feitas durante a execução.

## Arquitetura

```text
Cliente web/mobile/integração
            │ HTTPS + JSON
            ▼
server/       Express, validação, autenticação, autorização, rotas e auditoria
            ▼
backend/application  casos de uso e portas inbound/outbound
            ▼                 ▲
backend/domain       regras, entidades e agregados
            ▲
backend/adapters/outbound  implementação das portas
            ▲
backend/composition  escolhe e injeta adapters
            │
database/mock    seeds e stores voláteis
```

A API é independente do framework de interface. `server/app.ts` recebe `ApiUseCases`; os casos de uso dependem das portas em `../backend/application/ports`; `../backend/composition/api-dependencies.ts` cria um grafo isolado com os adapters mockados. A fábrica `createInMemoryDependencies(seed?)` fornece uma base mock nova por instância. Para persistência real, implemente as portas outbound em `../database/prisma` e conecte-as por uma nova composição, sem alterar as rotas.

## Rodar localmente

Na pasta `api/`, copie `.env.example` para `.env`, instale dependências e execute `npm run dev`. O servidor usa `API_PORT` (padrão 4000) e disponibiliza `GET /health`. No monorepo, use `npm run dev` para subir front e API juntos ou `npm run api:dev` para somente a API.

## Autenticação e isolamento

- `POST /v1/auth/login` emite sessão web por cookie `HttpOnly`.
- `POST /v1/auth/mobile/login` entrega credencial Bearer para armazenamento seguro no dispositivo.
- `POST /v1/auth/token` usa client credentials para integrações autorizadas.
- `GET /v1/:municipalityId/auth/me` retorna a identidade autenticada.
- Recursos municipais usam `:municipalityId` no caminho e o servidor compara o identificador com as claims do token antes de responder.
- `POST /v1/auth/switch-role` é exclusivo da sessão web demonstrativa e troca o cookie por um novo token.

As permissões são conferidas na API. CORS controla origens de navegadores; não substitui autenticação ou autorização. O login compartilhado e os adaptadores em memória são adequados somente à demonstração.

## Contrato, validação e erros

`../openapi-v1.json` descreve os caminhos documentados. Schemas Zod de entrada ficam em `../server/request-schemas.ts`; o middleware de contexto uniformiza validação e erros. Respostas protegidas usam `Cache-Control: private, no-store`; logs registram rota, status, duração, request ID e referência pseudonimizada, sem incluir tokens, credenciais, query ou corpo.

## Configuração de demonstração

Use as variáveis descritas em `../.env.example`. Em produção, `API_JWT_SECRET` deve ter pelo menos 32 caracteres. A senha demo requer pelo menos 8 caracteres e só fica habilitada quando `API_DEMO_MODE=true`. Nunca versione `.env` ou segredos. Para produção real, substitua o provedor demo, rate limit em memória e repositórios mockados por serviços compartilhados e persistentes.

## Documentos

- [`governanca-isolamento-integracoes.md`](governanca-isolamento-integracoes.md): governança e isolamento para integrações futuras.
- [`integracao-front-pendencias.md`](integracao-front-pendencias.md): inventário de integração entre telas e API.
- [`plano-correcao-api-mockada.md`](plano-correcao-api-mockada.md): estado e plano de evolução dos fluxos demonstrativos.
- [`arquitetura-clean.md`](arquitetura-clean.md): responsabilidades das camadas, composição, injeção e limites atuais.
