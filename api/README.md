# VIGIA+ API

Esta pasta contém a implementação executável da API e pode ser copiada para um repositório independente. A borda HTTP usa Fastify, a aplicação e o domínio são independentes do transporte, e os adaptadores mockados, contrato OpenAPI e testes ficam juntos aqui. As rotas Express existentes são hospedadas temporariamente por `@fastify/express` enquanto são migradas. A API não importa componentes ou módulos do front-end.

## Estrutura

```text
api/
├── core/                  # identidade, primitivas e infraestrutura HTTP comum
├── modules/               # Campo, Estoque, Gestão, Laboratório e Territórios
├── hosts/                 # composição dos módulos e seleção dos drivers
├── database/
│   ├── mock/              # fixtures e stores demonstrativos
│   ├── prisma/            # futura persistência
│   └── schema/            # catálogo lógico gerado do PUML
├── server/                # adapter Fastify e rotas Express legadas em migração
├── tests/                 # testes de API, repositórios e contrato OpenAPI
├── docs/                  # documentação funcional e de governança
├── openapi-v1.json        # contrato HTTP
├── index.ts               # adaptador Node/Vercel no monorepo
├── [...path].ts           # encaminhamento das rotas Vercel no monorepo
└── package.json           # dependências e comandos independentes
```

Os casos de uso extraídos dependem de contratos em `modules/*/application`. As implementações ficam em `modules/*/adapters/mock` e consultam as fixtures em `database/mock`. `hosts/api-plugin.ts` compõe plugins de infraestrutura, e `createApiWithPlugins` permite construir uma instância escolhendo essas implementações. `buildApp(dependencies)` cria a borda Fastify e permite testes com `inject`; os handlers Express existentes estão em migração e permanecem fora do domínio e da aplicação.

O modelo lógico em `docs/arquitetura/banco/modelo_completo.puml` e o catálogo em `database/schema/modelo-relacional.json` são referências documentais. Eles não geram código executável. O domínio é mantido manualmente por contexto, com entidades comportamentais e regras independentes do banco; veja [`docs/arquitetura-clean.md`](docs/arquitetura-clean.md). A modelagem laboratorial permanece em standby até validação do protocolo.

**Estado atual:** o domínio executável está separado por contextos e os adapters mock são injetados pela composição. O PUML e seu snapshot relacional são documentais; a camada de domínio não é regenerada. As regras comportamentais implementadas têm testes unitários próprios, mas isso não significa que cada tabela do DER tenha uma entidade runtime: projeções de leitura usam tipos `*Record`, e o contexto laboratorial permanece em standby.

O mock relacional executável (`database/mock/relational-memory-database.ts`) já é criado no composition root e é usado pelo repositório de imóveis para ler os dados cadastrais, territórios, ciclos, planejamentos e atribuições. A alteração de atribuição por quarteirão atualiza a tabela relacional dentro de uma operação transacional em memória; criação, edição e publicação de ciclo mantêm a tabela `ciclo` alinhada ao catálogo. O restante dos fluxos ainda usa stores mockados próprios. Tudo é volátil e reiniciar o processo restaura os seeds; isto prepara e exercita contratos relacionais, mas não equivale a PostgreSQL ou persistência de produção.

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

Configure `API_JWT_SECRET` com pelo menos 32 caracteres e `VIGIA_RESIDENT_DATA_PROTECTION_KEY` com uma chave aleatória gerada por `openssl rand -base64 32`. Essa chave protege os campos pessoais cifrados dos moradores demonstrativos e também é usada para derivar o índice de busca de CPF. Mantenha-a fora do Git, defina-a no ambiente de execução da API e use valores diferentes por ambiente. A troca da chave exige recifrar os dados existentes. `API_DEMO_MODE=true` e `SENHA_DEMO` servem somente para demonstração; não use os mocks com dados reais. Consulte [`docs/README.md`](docs/README.md) para rotas, escopos e decisões de segurança.

## Integração com o front VIGIA+

No monorepo, `npm run dev` inicia o Next.js e esta API juntos. O front usa `app/api/client.ts` e `app/api/services.ts` para suas chamadas server-side. As rotas em `app/api/auth` são adaptadores BFF same-origin: elas chamam a API por HTTP e mantêm o JWT em cookie `HttpOnly`; não importam os repositórios nem a implementação Express.

Ao separar os repositórios, configure `API_BASE_URL` no front para a origem HTTPS da API e `API_ALLOWED_ORIGINS` na API para as origens web autorizadas. Mobile e integrações usam os endpoints de autenticação próprios e Bearer token, sem depender de cookies do navegador.

## Relatórios e fontes de dados

A API valida as referências de dia, semana ISO, mês, semana epidemiológica e ciclo, consulta os registros do município autorizado e monta o DTO do relatório. O front solicita o período pela função HTTP em `app/api/services.ts` e apresenta os dados retornados. Não existem rotas de relatório no Next.js; validação, cálculo e DTO ficam na API. A seleção de período consolidado é feita por `GET /v1/:municipalityId/relatorios/periodo`.

Fixtures, repositórios mockados e stores em memória ficam em `database/mock`. `database/prisma` está reservado para o adaptador Prisma futuro. Não há leitura de fixture diretamente pelo frontend.
