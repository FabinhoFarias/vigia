# Organização dos testes

Os testes são executados em três escopos independentes:

- `api/tests/`: testes de arquitetura, domínio, aplicação, contratos dos
  repositórios e integração HTTP da API;
- `tests/frontend/`: testes de regras de apresentação e componentes, sem exigir
  um servidor da API;
- `tests/integration-front-back/`: contratos entre o frontend e os endpoints,
  incluindo a especificação OpenAPI.

## Comandos

```bash
npm run test:api
npm run test:front
npm run test:integration
npm test
```

Os três primeiros comandos executam apenas o escopo indicado. `npm test`
executa API, frontend e integração em sequência. Para incluir o Playwright
localmente, inicie antes a API e o Web conforme o README da raiz e rode
`RUN_E2E=true npm test`. No job de E2E de produção do CI, o Playwright é
incluído automaticamente. Sem essa opção, o `npm test` local não inicia
browsers nem depende de servidores em execução. O mesmo escopo da API pode
ser executado a partir de `api/` com `npm test`.
