# VIGIA+

VIGIA+ é uma plataforma demonstrativa para apoiar a vigilância e a operação de controle de endemias. O repositório reúne a aplicação web, uma API independente e documentação técnica. Os dados operacionais são demonstrativos e não representam registros reais de saúde.

## Organização do repositório

```text
app/                  Next.js: páginas, layouts, Server Actions e adaptadores BFF
  (dashboard)/*/      Server Components para leituras e actions.ts para mutações
  api/                cliente HTTP, serviços, contratos e rotas BFF
components/           componentes de interface desacoplados da camada HTTP
api/
  core/               identidade, privacidade, HTTP e segurança transversais
  modules/            contextos com domain, application e adapters
  hosts/              composição de casos de uso e adapters
  server/             borda Fastify e ponte temporária para rotas Express
  database/           persistência mock em memória e infraestrutura Prisma
  tests/               testes de API e contratos de ports
scripts/              desenvolvimento, qualidade e tarefas do projeto
docs/                 arquitetura, requisitos e documentação do projeto
```

## Arquitetura em poucas palavras

O front-end usa Next.js. Server Components em `app/(dashboard)/` carregam dados por `app/api/services.ts` e `app/api/client.ts`. Mutações são iniciadas por Server Actions em `app/(dashboard)/*/actions.ts`, que chamam a API no servidor e invalidam as tags e rotas afetadas. Os componentes em `components/` recebem dados por props e comunicam eventos por callbacks, sem acesso direto à camada HTTP.

A API tem uma borda Fastify com uma ponte `@fastify/express` que hospeda rotas Express ainda em migração. `api/core/` reúne recursos transversais; cada `api/modules/<contexto>/{domain,application,adapters}` contém as camadas de seu contexto; `api/hosts/` compõe os casos de uso e adapters; `api/server/` monta a aplicação e a borda HTTP. A seleção de driver pode ser configurada por módulo com variáveis `MODULE_MODE_*`.

O runtime padrão continua em modo `mock`: usa `RelationalMemoryDatabase`, repositórios mockados e provedor de identidade demonstrativo. `api/database/prisma/` contém o schema e a migration inicial; os primeiros adapters Prisma ficam em `api/database/prisma-adapters/`. Essa infraestrutura ainda não está conectada ao runtime de produção, que não tem persistência PostgreSQL/PostGIS operacional. Também não há provedor de identidade real ligado em produção.

## Desenvolvimento local

Os arquivos de ambiente ficam todos na raiz: `.env` contém valores comuns; `.env.local` contém configurações e banco de teste; `.env.production` contém configurações e banco de produção. Use os arquivos `.example` como modelos e não versione os arquivos reais.

```bash
cp .env.example .env
cp .env.local.example .env.local
npm install
npm run dev
```

O comando sobe a aplicação web, a API local e o visualizador do DER. O front fica em `http://localhost:3000`; a API escuta em `http://localhost:4000`.

Para subir somente a API:

```bash
npm run api:dev
```

Para executar as verificações do projeto:

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
```

Os testes de navegador ficam separados da suíte `quality`. Para executá-los localmente, inicie a API com o limite de requisições de teste habilitado e o front-end em terminais separados:

```bash
API_DEMO_MODE=true E2E_LOCAL_TESTS=true npm run api:dev
npm run web:dev
RUN_E2E=true npm test
```

O Playwright usa um worker e `http://localhost:3000` por padrão. `RUN_E2E=true npm test` inclui os cenários de navegador depois das suítes API, frontend e integração; sem a variável, `npm test` local não inicia browsers nem depende dos servidores. `npm run test:e2e` continua disponível para executar somente Playwright. `API_DEMO_MODE=true` habilita explicitamente os adapters e credenciais demonstrativos locais; configure também `API_JWT_SECRET` e `VIGIA_RESIDENT_DATA_PROTECTION_KEY` para evitar segredos aleatórios no processo. `E2E_LOCAL_TESTS` só amplia o limite global e de mutações e ignora a limitação de tentativas de login fora de produção; os valores de produção não são alterados. No job E2E de produção do CI, `npm test` inclui o Playwright automaticamente.

A API aplica limites por IP em janelas de 60 segundos (`API_GLOBAL_RATE_LIMIT_PER_MINUTE`, padrão 120; `API_MUTATION_RATE_LIMIT_PER_MINUTE`, padrão 30) e responde `429` com `Retry-After: 60`. Leituras em cache são particionadas por município, ciclo, recurso, perfil/usuário, escopos organizacionais, consulta e assinatura de política quando fornecida. Os TTLs podem ser definidos em `API_READ_CACHE_ACTIVE_TTL_SECONDS` (1800) e `API_READ_CACHE_CLOSED_TTL_SECONDS` (86400). O cache e os contadores de rate limit são locais ao processo; com múltiplas réplicas, será necessário um backend compartilhado.

### Arquivos críticos e testes de regressão

Antes de alterar segurança, privacidade, contratos, navegação ou fronteiras, atualize e execute os testes de contrato e integração correspondentes. Arquivos críticos:

- **Segurança e escopo:** `api/server/tenant-route-scope.ts`, `api/core/adapters/mock/jwt-token-service.ts`, `api/core/adapters/security/field-cipher.ts`.
- **Privacidade e apresentação:** `api/core/application/resident-privacy-operations.ts`, `api/core/domain/privacy/resident-privacy-policy.ts`, `api/modules/territorios/adapters/http/properties.routes.ts`.
- **Contratos e fronteiras:** `app/api/contracts.ts`, `api/tests/architecture/boundaries.test.ts`, `app/(dashboard)/configuracao-municipal/actions.ts`.
- **Rotas e navegação:** `app/shared/identidade/permissions.ts`, `app/shared/plataforma/navigation.ts`, `app/(dashboard)/digitacao-relatorios/page.tsx`, `app/(dashboard)/conferencia-territorial/page.tsx`.

Mudanças devem preservar isolamento por tenant, bloqueios estruturados sem exposição de PII, compatibilidade dos contratos HTTP/BFF e limites de perfil. O protótipo mock não comprova persistência PostgreSQL/RLS nem substitui testes E2E em navegador.

## Executar a API separadamente

A pasta `api/` possui seu próprio `package.json` e `.env.example`. Copie a pasta para outro repositório, crie `.env` a partir do exemplo e execute:

```bash
npm install
npm run dev
```

Consulte [`api/README.md`](api/README.md) e [`api/docs/README.md`](api/docs/README.md) para configuração, arquitetura e limites da demonstração. Não use os mocks nem a senha demo com dados reais.
