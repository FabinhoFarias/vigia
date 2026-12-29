# Persistência Prisma/PostgreSQL

O projeto usa Prisma 8 (`prisma` e `@prisma/orm-postgres` 8.0.1). O contrato atual é adaptado de `schema.prisma`, gerado a partir de `api/database/schema/modelo-relacional.json`, e os artefatos tipados são emitidos para `generated/`. Para regenerar o schema de origem e emitir os artefatos Prisma 8:

```bash
npm --prefix api run prisma:schema:generate
npm --prefix api run prisma:generate
```

A API e o Prisma usam os arquivos da raiz: `.env` para valores comuns, `.env.local` para desenvolvimento/teste e `.env.production` para produção. Variáveis já definidas pelo processo (CI, Docker ou hospedagem) têm prioridade. Os arquivos reais são ignorados pelo Git; `.env.example`, `.env.local.example` e `.env.production.example` são modelos seguros para copiar.

O schema contém 64 modelos e 16 enums. `prisma contract emit` valida e gera o contrato usado pelo runtime Prisma 8. As migrações Prisma 8 ficam em `migrations-v8/app/` como pacotes TypeScript e `ops.json`, sem arquivo `.sql` independente. A migração inicial cobre os modelos, PostGIS, índices GIST, checks, RLS forçado por tenant e proteções contra ciclos hierárquicos.

O catálogo lógico marca vários campos com nulabilidade `unspecified`; o gerador os trata como anuláveis até que a regra seja definida. `visita.operation_uuid` é uma coluna física adicional para idempotência offline, pois essa chave técnica ainda não aparece no catálogo PUML.

## Subir PostgreSQL/PostGIS local

O serviço `postgres` está em `docker-compose.web.yml`. A role `vigia_owner` é usada para migrations; `vigia_app` é a role sem privilégios de superusuário para a API, seed e testes RLS.

```bash
docker compose -f docker-compose.web.yml up -d postgres
npm --prefix api run prisma:generate
npm --prefix api run prisma:db:update:dry-run
```

`prisma:db:update` é o fluxo de reconciliação do Prisma 8 para bancos de desenvolvimento e pode alterar o banco; revise primeiro o `dry-run`. `prisma:migrate` aplica os pacotes versionados do grafo Prisma 8 e é o fluxo recomendado para CI e produção.

Para apontar a API a um banco de teste externo, configure as URLs em `.env.local`. Para produção, use `.env.production.example` como modelo. Mantenha `MIGRATION_DATABASE_URL` restrita às migrações.

O seed imprime `API_DATABASE_TENANT_IDS_JSON`, um mapa de slugs públicos para UUIDs determinísticos de demonstração. Copie esse valor para o ambiente do processo da API. Em produção, configure o mapa com os UUIDs reais das prefeituras; não use os UUIDs de demonstração.

`DATABASE_URL` deve apontar para `vigia_app`. `MIGRATION_DATABASE_URL` deve apontar para `vigia_owner` e fica reservada para migrations. Não use a role de migration no runtime: superusuários e roles com `BYPASSRLS` ignoram RLS.

## Comandos Prisma

- `npm --prefix api run prisma:generate`: emite `generated/contract.json` e `generated/contract.d.ts` com Prisma 8; não gera `@prisma/client`.
- `npm --prefix api run prisma:db:update:dry-run`: mostra mudanças que o Prisma 8 proporia no banco local, sem aplicá-las.
- `npm --prefix api run prisma:db:update`: reconcilia o banco local com o contrato emitido; revise o dry-run antes.
- `npm --prefix api run prisma:migration:plan -- --name nome_da_mudanca`: cria um pacote revisável no grafo Prisma 8.
- `npm --prefix api run prisma:migrate` e `prisma:migrate:production`: aplicam o grafo Prisma 8 local ou de produção.
- `npm --prefix api run prisma:seed`: faz upsert das fixtures relacionais de `api/database/mock/data/` via Prisma 8 quando há URL de banco de runtime configurada; sem URL, encerra sem conectar e informa que o runtime seguirá mock.
- `npm --prefix api run prisma:seed:production`: aplica a mesma regra no perfil de produção: sem URL de runtime, o seed Prisma é ignorado; com URL, executa no banco configurado.
- `npm --prefix api run test:contract:prisma` (ou `npm run test:security:postgres` na raiz): executa os contratos de tradução de erros e, se `DATABASE_URL` estiver definida, exige a role `vigia_app`, verifica `FORCE ROW LEVEL SECURITY` nas tabelas com `prefeitura_id` e testa isolamento com duas prefeituras. Os TODOs de Data API do Supabase e da tabela raiz `prefeitura` ficam em `api/tests/integration/security/external-database-boundaries.todo.test.ts`.

## Limites de integração conhecidos

O schema, migration, cliente e fronteira transacional estão preparados, e há adapters Prisma de imóveis e snapshot de relatórios. A API ainda **não pode selecionar Prisma como driver completo** sem mudar contratos atuais da aplicação:

- `AceOperationsRepository`, `WorkflowRepository` e `MunicipalCatalogRepository` expõem diversas operações síncronas. Prisma é assíncrono; adapter real não consegue implementar esses contratos sem propagar `Promise` pelos casos de uso e handlers HTTP.
- O token/rotas usam identificadores públicos como `lagoa-de-itaenga`, enquanto a coluna de isolamento no banco é UUID. `API_DATABASE_TENANT_IDS_JSON` resolve essa fronteira para execução, mas o identificador de ciclo público também precisa de contrato explícito de resolução.
- O modelo lógico não tem uma entidade própria para sincronização offline; o estado atual de sincronização em memória não pode ser persistido sem rever o modelo/contrato.

Por esses motivos, a composição `api/backend/composition/api-dependencies.ts` permanece no driver mock até que os contratos de saída assíncronos e a resolução de IDs públicos sejam definidos. Não configure `DATABASE_DRIVER=prisma` esperando que toda a API passe a persistir no PostgreSQL ainda.
