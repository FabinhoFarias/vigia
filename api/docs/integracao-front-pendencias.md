# Integração do front-end com a API

**Revisado em:** 19/12/2026
**Escopo:** páginas do App Router, Server Actions, API Express mockada e armazenamento atual.

“Integrado” nesta matriz significa que a página/ação chama a API executável. A API ainda usa fixtures e armazenamento em memória; as escritas não sobrevivem necessariamente ao reinício e não equivalem a persistência em banco. O estado descrito foi conferido estaticamente no código; não representa teste de execução nesta revisão.

## Regra de dependência

```text
app/(dashboard)/.../page.tsx ou actions.ts
        ↓
app/api/client.ts e app/api/services.ts
        ↓
API Express /v1/:municipalityId/...
        ↓
caso de uso/repositório mockado
        ↓
componente recebe DTOs por props e emite eventos
```

As consultas começam na página específica. Componentes de `components/` não chamam endpoints nem importam fixtures. Os contratos de fronteira ficam em `../../app/api/contracts.ts`; os cenários de demonstração ficam em `../database/mock/data/`.

## Estado por rota

| Rota                                           | Leituras pela API                                                                                                                             | Escritas pela API acionadas pela tela                                                 | Estado da interface                                                                                                                                                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout protegido (todas as rotas do dashboard) | `GET /v1/:municipalityId/auth/me`                                                                                                             | Nenhuma.                                                                              | O layout valida o token no Express e inicializa o perfil de demonstração a partir do papel autenticado. O JWT permanece no cookie HttpOnly e no servidor; somente o papel validado é repassado ao shell. HTTP 401 redireciona para `/login`. |
| `/painel`                                      | Cobertura, territórios, usuários/ACEs, quarteirões, imóveis, ciclos, relatório diário, visitas, sincronizações, retornos e histórico por ACE. | Nenhuma.                                                                              | Cards e métricas são montados na página a partir das respostas da API; dados de origem são demonstrativos.                                                                                                                                   |
| `/visitas`                                     | Imóveis, via `GET /imoveis`.                                                                                                                  | Nenhuma.                                                                              | Lista e filtros exibem imóveis retornados; estados de visita vêm dos DTOs e/ou são derivados na interface.                                                                                                                                   |
| `/visitas/[idImovel]`                          | Imóvel, estoque e estado de sincronização.                                                                                                    | Visita, ocorrências, metadados de anexos, retorno e sincronização via Server Actions. | As mutações usam os handlers da API e atualizam a tag municipal e as rotas afetadas. O adapter de anexo atual guarda metadados em memória; o conteúdo binário selecionado permanece no aparelho.                                             |
| `/visitas/historico`                           | Visitas e ciclos do ACE autenticado.                                                                                                          | Nenhuma.                                                                              | Filtro consulta o histórico pela API.                                                                                                                                                                                                        |
| `/usuarios`                                    | Usuários, territórios e configuração municipal.                                                                                               | Nenhuma.                                                                              | Cadastro/edição visual não grava na API.                                                                                                                                                                                                     |
| `/usuarios/ace/[id]`                           | ACE, histórico, imóveis atribuídos e dados de visitas relacionados.                                                                           | Nenhuma.                                                                              | Visão do gestor alimentada por respostas da API, sem mutações.                                                                                                                                                                               |
| `/territorio-conferencia`                      | ACEs, territórios, quarteirões, atribuições, imóveis e ciclo ativo.                                                                           | `POST /atribuicoes` via Server Action.                                                | Alterações de ACE/quarteirão persistem no serviço mock e a seleção é revertida com mensagem se a API rejeitar a gravação.                                                                                                                    |
| `/laboratorio`                                 | Amostras e configuração municipal.                                                                                                            | Recebimento, análise e resultado via Server Actions.                                  | Transições só são refletidas após resposta da API; conclusão/observação respeitam o schema do endpoint.                                                                                                                                      |
| `/estoque`                                     | Produtos, movimentações e consumo.                                                                                                            | `POST /estoque/movimentacoes` via Server Action.                                      | Entrada, saída e ajuste recarregam saldo e histórico retornados pela API.                                                                                                                                                                    |
| `/planejamento`                                | Ciclos, territórios, configuração e ações de ciclo.                                                                                           | `POST/PATCH` de ciclos e `POST` de publicação/ações via Server Actions.               | Alterações persistem no serviço operacional e mantêm seleção por ano/ciclo após refresh.                                                                                                                                                     |
| `/digitacao-relatorios`                        | Imóveis, ACEs, ciclos, fichas manuais e relatório semanal inicial.                                                                            | `POST /fichas-manuais` via Server Action.                                             | A ficha manual é submetida à API e aparece na lista após atualização; o repositório demonstrativo permanece em memória.                                                                                                                      |
| `/mapas`                                       | Mapas, hotspots, posições de ACE e imóveis.                                                                                                   | Nenhuma.                                                                              | Camadas e posições são demonstrativas; a API fornece o conjunto inicial. `/hotspots` redireciona para esta rota.                                                                                                                             |
| `/saneamento`                                  | Ocorrências ambientais e territórios.                                                                                                         | `POST /saneamento` e `PATCH /saneamento/:id/status` via Server Actions.               | Criação exige território; status e observações são atualizados a partir da resposta da API.                                                                                                                                                  |
| `/priorizacao-territorial`                     | Priorização e imóveis.                                                                                                                        | Nenhuma.                                                                              | Ajustes/decisões são demonstrativos.                                                                                                                                                                                                         |
| `/diagnostico`                                 | Diagnóstico situacional.                                                                                                                      | Nenhuma.                                                                              | Indicadores são respostas mockadas da API, sem modelo epidemiológico integrado.                                                                                                                                                              |
| `/ingestao`                                    | Estado de ingestão.                                                                                                                           | Nenhuma.                                                                              | A leitura vem da API; seleção, leitura e prévia de arquivo ocorrem no navegador e não registram lote na API.                                                                                                                                 |
| `/simulacao`                                   | Territórios, cobertura, usuários, estoque e configuração.                                                                                     | Nenhuma.                                                                              | Cenários e redistribuições são cálculos locais demonstrativos.                                                                                                                                                                               |
| `/configuracao-municipal`                      | Configuração e permissões.                                                                                                                    | Nenhuma.                                                                              | Alterações de marca, módulos e parâmetros são locais e se perdem ao sair/recarregar.                                                                                                                                                         |

## Mutações API conectadas ao front

As mutações abaixo são iniciadas nas telas por Server Actions autenticadas. A API valida tenant e permissão antes de chamar os repositórios mock:

| Fluxo                | Endpoint(s)                                            | Situação na tela                                                                                |
| -------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Atribuição de ACE    | `GET/POST /v1/:municipalityId/atribuicoes`             | Ciclo ativo e alterações de ACE/quarteirão são enviados à API.                                  |
| Ocorrência da visita | `GET/POST /v1/:municipalityId/visitas/:id/ocorrencias` | Ocorrência registrada pela Server Action quando há visita associada.                            |
| Anexo da visita      | `GET/POST /v1/:municipalityId/visitas/:id/anexos`      | Metadados do anexo são enviados; o conteúdo binário ainda não faz parte do contrato HTTP atual. |
| Retornos             | `GET/POST /v1/:municipalityId/retornos`                | Imóvel, ciclo, motivo e data prevista são enviados pela Server Action.                          |
| Sincronização        | `GET/POST /v1/:municipalityId/sincronizacao...`        | Tela consulta o estado disponível e registra operação pela API.                                 |
| Ficha manual         | `GET/POST /v1/:municipalityId/fichas-manuais`          | ACE, imóvel, ciclo, contagens e dados da ficha são submetidos à API.                            |

As rotas são prefixadas por `municipalityId` na chamada server-side a partir da sessão autenticada. `/health` e os endpoints de autenticação inicial são exceções públicas previstas no contrato.

## Estado da API mockada

- **Leituras:** as páginas acima obtêm seus dados pela API; o layout também valida a sessão via `GET /auth/me`. Componentes recebem resultados por props. Isso confirma o caminho front → API, não a origem real dos dados.
- **Escritas conectadas à tela:** ficha de visita (`POST /visitas`), operações do laboratório, movimentações de estoque, ciclos/ações de planejamento e ocorrências de saneamento. As mutações usam Server Actions e invalidam as tags municipais e rotas afetadas.
- **Escritas conectadas nesta revisão:** visita, atribuições, ocorrências da visita, metadados de anexos, retornos, sincronização e fichas manuais, além das operações já existentes de laboratório, estoque, planejamento e saneamento.
- **Persistência:** não há Prisma/PostgreSQL operacional. Fixtures, mutações e metadados de anexos ficam em memória e podem ser reiniciados ou divergir entre instâncias. O conteúdo binário de imagens não é enviado pelo contrato HTTP existente.
- **Autorização:** handlers aplicam autenticação, permissões e contexto municipal/organizacional mockado; isso não comprova governança de produção, identidade real, auditoria durável ou RLS.

## Como verificar uma integração

1. Localizar a página ou Server Action em `app/` e confirmar a chamada a `apiServices`/`apiServerFetch`.
2. Confirmar que `components/` só recebe DTOs e emite callbacks.
3. Conferir método, schema, permissão, `municipalityId`, escopo e repositório no `api/server/app.ts`.
4. Distinguir resposta do mock em memória de persistência durável.
5. Consultar testes de contrato/autorização; um `200` não prova, sozinho, conteúdo correto ou isolamento completo.

**Resumo:** todas as mutações mapeadas estão conectadas à API por Server Actions. No modo atual, a persistência continua mockada em memória, sem integração operacional com banco real.
