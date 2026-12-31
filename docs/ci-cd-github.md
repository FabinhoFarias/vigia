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

A API é implantada na Lightsail pelo workflow `.github/workflows/deploy.yml`.
Esse workflow grava as variáveis de runtime no `.env.production` remoto com
permissão restrita e reinicia o serviço. A Vercel hospeda o frontend; `API_BASE_URL`
no ambiente Production da Vercel deve apontar para a origem HTTPS da API.

No GitHub, crie ou selecione o ambiente `production` e configure estes secrets:

- `LIGHTSAIL_SSH_KEY`, para o acesso SSH ao host da API;
- `API_JWT_SECRET` e `VIGIA_RESIDENT_DATA_PROTECTION_KEY`, obrigatórias para a
  API em produção;
- uma URL de banco entre `POSTGRES_PRISMA_URL`, `POSTGRES_URL`, `DATABASE_URL`
- e `POSTGRES_URL_NON_POOLING`; se mais de uma existir, o workflow usa a
  primeira nessa ordem e a instala no runtime da API como
  `POSTGRES_PRISMA_URL`;
- `SUPABASE_CA_CERT`, com o certificado raiz PEM do Supabase codificado em
  Base64, para que o Node dentro do container valide a cadeia TLS do banco. No
  macOS, copie o conteúdo sem imprimi-lo no terminal com
  `base64 -i .local-certs/supabase-test-ca.crt | tr -d '\n' | pbcopy` e salve
  no GitHub como secret `SUPABASE_CA_CERT`. O arquivo é instalado no container
  em `/app/.local-certs/supabase-root-ca.crt` e usado por
  `NODE_EXTRA_CA_CERTS`; a verificação TLS permanece habilitada;
- `BREVO_API_KEY` para envio de e-mails e, se necessário, `VIGIA_EMAIL_FROM` e
  `VIGIA_EMAIL_SENDER_NAME` como remetente padrão;
- `API_PORT` e `SENHA_DEMO` conforme o workflow atual;
- os cinco módulos são implantados com `MODULE_MODE_*=real` e
  `API_DEMO_MODE=false`;
- `DEPLOY_HOOK_URL`, para o workflow `ci-cd.yml` solicitar o deployment do
  frontend na Vercel.

O banco e as chaves da API **não precisam ser cadastrados na Vercel** quando o
frontend chama a API da Lightsail. O workflow envia os secrets por SSH sem
imprimir os valores e grava o `.env.production` com modo `600`.

Na Vercel, configure `API_BASE_URL` para a origem HTTPS da API. A variável
pertence ao runtime do frontend, não ao serviço da API.

O workflow de deploy da API falha antes de reiniciar o serviço se faltar a URL
do banco, o certificado TLS ou qualquer uma das duas chaves obrigatórias.
Depois de alterar um secret, execute manualmente **Actions > Deploy API Lightsail > Run workflow**
para gravar o novo valor no serviço; a alteração do secret, sozinha, não dispara
um workflow.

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
