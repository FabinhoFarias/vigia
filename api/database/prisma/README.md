# Persistência Prisma/PostgreSQL

O schema físico em `schema.prisma` e a migration inicial são gerados a partir de `api/database/schema/modelo-relacional.json`, derivado do PUML. A origem lógica permanece a referência. Para regenerar os dois artefatos:

```bash
npm --prefix api run prisma:schema:generate
```

O schema contém 48 modelos, os oito enums fechados e as relações com chaves estrangeiras compostas por `prefeitura_id` quando ambos os lados são municipais. Cada tabela municipal também referencia `prefeitura(id)`. PostgreSQL/PostGIS recebe as constraints adicionais da migration: extensão, índices GIST, verificações não negativas, idempotência de visitas, proteção contra ciclos hierárquicos e políticas RLS.

O catálogo lógico marca vários campos com nulabilidade `unspecified`; o gerador os trata como anuláveis até que a regra seja definida. `visita.operation_uuid` é uma coluna física adicional para idempotência offline, pois essa chave técnica ainda não aparece no catálogo PUML.

## Subir PostgreSQL/PostGIS local

O serviço `postgres` está em `docker-compose.web.yml`. A role `vigia_owner` é usada para migrations; `vigia_app` é a role sem privilégios de superusuário para a API, seed e testes RLS.

```bash
docker compose -f docker-compose.web.yml up -d postgres
cp api/.env.example api/.env
npm --prefix api run prisma:generate
npm --prefix api run prisma:migrate
npm --prefix api run prisma:seed
npm --prefix api run test:contract:prisma
```

O seed imprime `API_DATABASE_TENANT_IDS_JSON`, um mapa de slugs públicos para UUIDs determinísticos de demonstração. Copie esse valor para o ambiente do processo da API. Em produção, configure o mapa com os UUIDs reais das prefeituras; não use os UUIDs de demonstração.

`DATABASE_URL` deve apontar para `vigia_app`. `MIGRATION_DATABASE_URL` deve apontar para `vigia_owner` e fica reservada para migrations. Não use a role de migration no runtime: superusuários e roles com `BYPASSRLS` ignoram RLS.

## Comandos Prisma

- `npm --prefix api run prisma:generate`: gera `@prisma/client`.
- `npm --prefix api run prisma:migrate`: aplica migrations já versionadas; requer `MIGRATION_DATABASE_URL`.
- `npm --prefix api run prisma:seed`: faz upsert das fixtures relacionais de `api/database/mock/data/`.
- `npm --prefix api run test:contract:prisma`: executa os contratos de tradução de erros e, se `DATABASE_URL` estiver definida, testa RLS com duas prefeituras.

## Limites de integração conhecidos

O schema, migration, cliente e fronteira transacional estão preparados, e há adapters Prisma de imóveis e snapshot de relatórios. A API ainda **não pode selecionar Prisma como driver completo** sem mudar contratos atuais da aplicação:

- `AceOperationsRepository`, `WorkflowRepository` e `MunicipalCatalogRepository` expõem diversas operações síncronas. Prisma é assíncrono; adapter real não consegue implementar esses contratos sem propagar `Promise` pelos casos de uso e handlers HTTP.
- O token/rotas usam identificadores públicos como `lagoa-de-itaenga`, enquanto a coluna de isolamento no banco é UUID. `API_DATABASE_TENANT_IDS_JSON` resolve essa fronteira para execução, mas o identificador de ciclo público também precisa de contrato explícito de resolução.
- O modelo lógico não tem uma entidade própria para sincronização offline; o estado atual de sincronização em memória não pode ser persistido sem rever o modelo/contrato.

Por esses motivos, a composição `api/backend/composition/api-dependencies.ts` permanece no driver mock até que os contratos de saída assíncronos e a resolução de IDs públicos sejam definidos. Não configure `DATABASE_DRIVER=prisma` esperando que toda a API passe a persistir no PostgreSQL ainda.
