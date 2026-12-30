# CI/CD no GitHub

O workflow `.github/workflows/ci-cd.yml` controla a qualidade, o build e a
entrega contínua do VIGIA+.

## Quando o pipeline é executado

- Em todo pull request direcionado à `main`;
- Em todo push para a `main`;
- Manualmente pela aba **Actions** do GitHub.

Execuções antigas da mesma branch são canceladas quando um commit mais novo é
enviado.

## Barreiras de qualidade

O job **Qualidade do código** executa, nesta ordem:

1. `npm ci` para instalar exatamente as versões do `package-lock.json`;
2. `npm run format:check`;
3. `npm run lint:check`;
4. `npm run typecheck`;
5. `npm run test:unit`.

O job **Build de produção** só começa depois da aprovação de todas essas
verificações e executa `npm run build` com Node.js 22.

## Ativação do deploy automático

A entrega só é avaliada após um push aprovado na `main`. O job sincroniza a URL
do PostgreSQL do GitHub com a variável secreta `POSTGRES_PRISMA_URL` do ambiente
Production da Vercel e, depois, aciona o deploy hook. O valor não é escrito em
arquivo nem exibido nos logs.

No ambiente `production` do GitHub, configure estes secrets:

- `VERCEL_TOKEN`, `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID`, para autenticar e
  identificar o projeto Vercel;
- uma URL de banco entre `POSTGRES_PRISMA_URL`, `POSTGRES_URL`, `DATABASE_URL`
  e `POSTGRES_URL_NON_POOLING`; se mais de uma existir, o workflow usa a
  primeira nessa ordem;
- `DEPLOY_HOOK_URL`, para solicitar um novo deployment depois da sincronização.

O workflow grava o valor como Secret na Vercel. Isso deixa o GitHub como fonte
de manutenção, mas a Vercel continua armazenando a cópia necessária ao runtime.
Uma alteração de variável só vale para novos deployments.

Para obter as credenciais de integração da Vercel:

1. Crie um token de acesso Vercel com permissão para editar variáveis do projeto;
2. Copie o Team ID para `VERCEL_ORG_ID` e o Project ID para
   `VERCEL_PROJECT_ID`;
3. No repositório do GitHub, acesse **Settings > Environments > production** e
   adicione os secrets listados acima.

Sem esses secrets, a etapa de entrega falha intencionalmente após as verificações
de qualidade, em vez de publicar uma aplicação sem acesso ao banco.

## Proteção recomendada da `main`

Em **Settings > Branches > Add branch protection rule**, selecione `main` e
habilite:

- Require a pull request before merging;
- Require status checks to pass before merging;
- Require branches to be up to date before merging;
- Selecione `Qualidade do código` e `Build de produção` como verificações
  obrigatórias;
- Do not allow bypassing the above settings, caso a política da equipe permita.

Essa configuração impede que código com formatação, lint, tipos, testes ou
build inválidos entre na branch principal.
