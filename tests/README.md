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
executa os escopos em sequência e informa o resultado de cada um. O mesmo
escopo da API pode ser executado a partir de `api/` com `npm test`.
