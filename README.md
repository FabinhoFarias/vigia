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

Na raiz do monorepo, crie `api/.env` a partir de `api/.env.example` e configure os valores locais da API. As variáveis exclusivas do front ficam no `.env` da raiz; segredos e configurações do servidor ficam em `api/.env`.

```bash
cp api/.env.example api/.env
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

Os testes de navegador ficam separados da suíte `quality` e só rodam no job de CI com o Next.js em modo de produção e uma API mock isolada para teste. Os comandos locais falham antes de iniciar browsers ou serviços:

```bash
npm run test:e2e
```

O workflow `.github/workflows/e2e-smoke.yml` compila e inicia o ambiente isolado no runner do CI, executa a suíte e encerra os processos ao final. Não aponta para a produção implantada nem altera dados reais.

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
