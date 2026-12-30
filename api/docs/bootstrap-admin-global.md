# Bootstrap controlado do primeiro ADMIN global

O bootstrap é um comando local de uso único. Não existe rota HTTP nem controle
na interface para conceder `is_platform_admin`.

## TLS do Supabase

O diagnóstico confirmado foi `self-signed certificate in certificate chain`.
Node não confiou na CA da cadeia apresentada pelo endpoint ou por um proxy local;
isso não é evidência de falha de senha do banco. `NODE_USE_SYSTEM_CA=1` também
foi testado no macOS e não resolveu a validação.

1. No painel do projeto Supabase de teste, obtenha o certificado CA da área de
   configuração SSL do banco e salve-o fora do repositório, com permissões de
   leitura restritas ao operador.
2. Inicie o processo Node com `NODE_EXTRA_CA_CERTS` apontando para esse arquivo:

   ```sh
   NODE_EXTRA_CA_CERTS=/caminho/ca-do-supabase.crt npm --prefix api run test:contract:prisma
   ```

3. Node precisa receber essa variável antes de iniciar o processo que abre a
   conexão. O runner de ambiente também a repassa aos processos filhos. Não use
   `NODE_TLS_REJECT_UNAUTHORIZED=0`, `sslaccept=accept_invalid_certs` nem
   equivalentes.
4. Se a verificação continuar falhando, compare o certificado/hostname do
   endpoint direto com o pooler e confira se um proxy corporativo está
   substituindo a cadeia. Use a CA legítima do endpoint correspondente; não
   confie em um certificado desconhecido só para fazer o teste passar.

O endpoint de migração deve ser o endpoint recomendado pelo Supabase para
migrações (normalmente conexão direta ou session pooler), e o runtime pode usar
o pooler apropriado. Ambos devem pertencer ao mesmo projeto de teste.

## Identificadores do banco

O host institucional é mantido somente em `tenant_host_directory`. A
configuração de e-mail e marca não replica o domínio, e o diretório não
replica `plataforma_id`, que é lido da prefeitura após o escopo RLS ser
definido. A busca pré-login só retorna host e UUID da prefeitura; o vínculo de
plataforma é consultado depois, sob o escopo RLS do tenant. O formulário não solicita
`municipalityId`: o domínio cadastrado resolve a prefeitura e a busca de
credenciais ocorre dentro desse vínculo. O ADMIN global mantém o vínculo
institucional exigido pelas FKs, mas a sessão usa o UUID da prefeitura
identificada pelo host acessado. O bootstrap não altera o host institucional.

## Diagnóstico de falha no login

O cliente continua recebendo uma resposta genérica para não confirmar se uma
conta existe. O log `identity_login_failed` inclui `reason` e um
`diagnosticCode` estável, sem e-mail, senha, domínio ou token:

- `instance_host_unresolved`: domínio sem cadastro; o código identifica a
  falha de persistência, por exemplo `PERSISTENCE_NOT_FOUND`.
- `tenant_account_not_found`: não foi encontrado vínculo para a combinação de
  instituição e e-mail. Confira o tenant e se a chave de proteção usada no
  deploy é a mesma usada ao criar a conta.
- `password_mismatch`, `account_locked`, `account_inactive` e
  `temporary_password_expired`: estado encontrado para o vínculo.
- `provider_unavailable`: falha de banco/adaptador; `diagnosticCode` registra
  somente o código canônico ou SQLSTATE, nunca a mensagem bruta do driver.

## Bootstrap no banco de teste

O comando lê um objeto JSON exclusivamente de stdin. `SUPABASE_PROJECT_REF` (ou
a referência inferida de `SUPABASE_URL`) é comparada em memória com as URLs
selecionadas pelo carregador, sem exibir URLs nem a referência. O script aceita
nomes nativos Supabase/Vercel; `DATABASE_URL` e `MIGRATION_DATABASE_URL` são
somente compatibilidade interna/fallback. O script recusa produção, configuração
de projeto ausente e conexões apontando para outro projeto.

Precedência de conexão: runtime usa `POSTGRES_PRISMA_URL`, `POSTGRES_URL`,
`DATABASE_URL` e, por último, `POSTGRES_URL_NON_POOLING`. Migrações usam
`POSTGRES_URL_NON_POOLING`, `MIGRATION_DATABASE_URL`, `POSTGRES_PRISMA_URL`,
`POSTGRES_URL` e `DATABASE_URL`. URLs do pooler preservam os parâmetros
existentes são normalizadas para `sslmode=verify-full` e mantêm
`pgbouncer=true` quando a conexão usa o pooler.

Campos JSON necessários:

```json
{
  "municipalityId": "slug-do-tenant",
  "name": "Nome do administrador",
  "email": "email institucional",
  "unitId": "uuid-da-unidade"
}
```

Como o banco de teste foi confirmado vazio, o comando também tem um modo
explícito para criar a estrutura mínima inicial. Use o perfil `test` e a flag
`--create-test-tenant`; o slug será mapeado para o UUID gerado da prefeitura e
essa única entrada será gravada em `.env.local` para que a aplicação consiga
resolver o tenant nas próximas execuções. Esse modo cria plataforma, município,
prefeitura, secretaria e unidade administrativa, todos marcados como dados de
teste. Exemplo de entrada (substitua nome e e-mail antes de executar):

```json
{
  "createTestTenant": true,
  "municipalityId": "vigia-teste",
  "municipalityName": "Prefeitura de Teste",
  "unitName": "Administração da plataforma",
  "name": "Nome do administrador",
  "email": "admin@example.test"
}
```

Comando:

```sh
npm --prefix api run admin:bootstrap-global:test -- --create-test-tenant
```

O modo de criação é idempotente para o mesmo slug e exige a confirmação de
ambiente de teste. Não use a flag em produção.

Para enviar a senha inicial pelo Brevo, não inclua `temporaryPassword`; o
comando gera uma senha aleatória em memória, grava somente o hash e envia a
credencial. O e-mail de origem precisa estar configurado na instituição ou nas
variáveis globais existentes. Se o envio falhar, o comando não revela a senha;
execute-o novamente com a mesma identidade para emitir outra senha temporária.

Para laboratório sem envio, passe `--skip-email` e inclua `temporaryPassword`
com ao menos 16 caracteres no JSON de stdin. O comando não imprime essa senha.

O bootstrap cria ou promove um ADMIN vinculado ao município escolhido, define
`Usuario.is_platform_admin = true`, incrementa `auth_version`, força a troca no
primeiro acesso e define validade de 48 horas. Se já houver outro ADMIN global
na mesma plataforma, recusa a operação. A senha nunca é persistida em claro ou
registrada em log. O e-mail é cifrado e indexado com HMAC escopado pelo tenant.

## Conferências após a migração

1. `npm --prefix api run prisma:migrate:test` usa confirmação explícita e
   validação da referência Supabase do projeto de teste. Não exige definir
   `DATABASE_URL` manualmente.
2. `npm --prefix api run test:contract:prisma` usa a mesma confirmação e
   validação de projeto. Testes comuns não conectam ao banco sem confirmação.
3. Verifique no teste que `vigia_app` não é superuser nem `BYPASSRLS`, que as
   tabelas tenant têm `ENABLE` e `FORCE ROW LEVEL SECURITY`, e que as políticas
   usam `app.current_prefeitura_id`.
4. Verifique login, troca obrigatória, acesso cross-município do ADMIN global
   dentro da mesma plataforma e negação para usuário comum.
5. Faça um envio Brevo para uma caixa de homologação; não use destinatário real
   de cidadão.

A promoção em produção deve repetir o processo com o perfil de produção somente
depois que todos esses passos passarem no banco de teste.
