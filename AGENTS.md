<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

# Vigia+ — Diretrizes de Arquitetura e Execução (AGENTS.md)

Este arquivo é o contrato operacional padrão do repositório. **Preserve os blocos gerados do Next.js acima intactos.**

## 1. Arquitetura Geral e Clean Architecture

- **Direção de dependências (estrita):** `domain` ← `application` (casos de uso e portas) ← `adapters` / `database/prisma-adapters` / `hosts`. Nunca importe adapters, Prisma, HTTP ou `mock` dentro de `domain` ou `application`.
- **Módulos operacionais (`TERRITORIOS`, `CAMPO`, `ESTOQUE`, `LABORATORIO`, `GESTAO`):** cada módulo expõe suas portas em `api/hosts/hybrid-composition.ts` (`modulePorts`) e é composto por `ModuleDriver`s em `api/hosts/`.
- **Zero contaminação em produção:** proibido `import` de `database/mock` ou `adapters/mock` dentro de `api/database/prisma-adapters/` e proibido fallback silencioso para mock quando `MODULE_MODE_*=real` ou `API_DEMO_MODE=false`.
- **Multi-tenant e RLS:** toda operação Prisma em `prisma-adapters/` deve usar `withPrismaTenant` / `PrismaTransactionManager` (`app.current_prefeitura_id`), chaves compostas por `prefeitura_id` e tradução canônica via `prisma-errors.ts` (`PERSISTENCE_*`).
- **Resolução de instância por URL/host:** `prefeitura_id` ativo vem da URL/host (`app_url` no banco). Não reintroduza `API_DATABASE_TENANT_IDS_JSON` no runtime.
- **Anexos sem binário na API:** `AttachmentStoragePort` trabalha apenas com referência externa e metadados no PostgreSQL (sem S3, sem `BLOB`/`bytea` e sem upload/download hospedado pela API).
- **Segurança e logs:** nunca leia, imprima em log ou exponha valores de segredos, tokens, credenciais, URLs com conexão ou variáveis de ambiente.

## 2. Modo de Execução do Agente (Anti-Compactação e Cirúrgico)

- **Ação direta:** execute as alterações pedidas em vez de responder apenas com diagnóstico ou pedir confirmação de escopo já definido.
- **Escopo mínimo:** abra **apenas** os arquivos citados e use busca direcionada por símbolo. Não leia `api/database/prisma/generated/*`, `migrations-v8/snapshots/*` ou `openapi-*.json` salvo se a tarefa exigir explicitamente.
- **Fatias curtas:** resolva uma fatia por sessão/prompt; separe investigação de edição quando o erro não estiver isolado.
- **Verificação enxuta no loop:** rode testes direcionados e `typecheck` do escopo alterado durante o ciclo; reserve `npm run quality` e `git diff --check` para o fechamento.
- **Saída concisa:** reporte arquivos alterados, comandos executados, resultado e, separadamente, o que ainda exige banco/ambiente online (migrações `migrations-v8/app/`, TLS e `postgres-rls.integration.test.ts`).

## 3. Como Citar nos Próximos Prompts

- _"Siga o `AGENTS.md` (Clean Architecture, RLS via `withPrismaTenant`, resolução por host sem `API_DATABASE_TENANT_IDS_JSON`, sem mocks em modo real, escopo mínimo e saída concisa)."_
