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

| Rota                                           | Leituras pela API                                                                                                                             | Escritas pela API acionadas pela tela                                                  | Estado da interface                                                                                                                                                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout protegido (todas as rotas do dashboard) | `GET /v1/:municipalityId/auth/me`                                                                                                             | Nenhuma.                                                                               | O layout valida o token no Express e inicializa o perfil de demonstração a partir do papel autenticado. O JWT permanece no cookie HttpOnly e no servidor; somente o papel validado é repassado ao shell. HTTP 401 redireciona para `/login`. |
| `/painel`                                      | Cobertura, territórios, usuários/ACEs, quarteirões, imóveis, ciclos, relatório diário, visitas, sincronizações, retornos e histórico por ACE. | Nenhuma.                                                                               | Cards e métricas são montados na página a partir das respostas da API; dados de origem são demonstrativos.                                                                                                                                   |
| `/visitas`                                     | Imóveis, via `GET /imoveis`.                                                                                                                  | Nenhuma.                                                                               | Lista e filtros exibem imóveis retornados; estados de visita vêm dos DTOs e/ou são derivados na interface.                                                                                                                                   |
| `/visitas/[idImovel]`                          | Imóvel (com o estado demonstrativo disponibilizado no DTO) e estoque.                                                                         | `POST /visitas`, por Server Action.                                                    | É o único fluxo operacional principal com escrita da tela confirmada nesta revisão; API salva em memória. Ocorrências, anexos, retorno e sincronização ainda não são disparados por esta tela.                                               |
| `/visitas/historico`                           | Visitas e ciclos do ACE autenticado.                                                                                                          | Nenhuma.                                                                               | Filtro consulta o histórico pela API.                                                                                                                                                                                                        |
| `/usuarios`                                    | Usuários, territórios e configuração municipal.                                                                                               | Nenhuma.                                                                               | Cadastro/edição visual não grava na API.                                                                                                                                                                                                     |
| `/usuarios/ace/[id]`                           | ACE, histórico, imóveis atribuídos e dados de visitas relacionados.                                                                           | Nenhuma.                                                                               | Visão do gestor alimentada por respostas da API, sem mutações.                                                                                                                                                                               |
| `/territorio-conferencia`                      | ACEs, territórios, quarteirões, atribuições e imóveis.                                                                                        | Nenhuma.                                                                               | Revisão e troca de ACE/quarteirão ficam no estado do componente; `POST /atribuicoes` não está conectado.                                                                                                                                     |
| `/laboratorio`                                 | Amostras e configuração municipal.                                                                                                            | Recebimento, análise e resultado via Server Actions.                                   | Transições só são refletidas após resposta da API; conclusão/observação respeitam o schema do endpoint.                                                                                                                                      |
| `/estoque`                                     | Produtos, movimentações e consumo.                                                                                                            | `POST /estoque/movimentacoes` via Server Action.                                       | Entrada, saída e ajuste recarregam saldo e histórico retornados pela API.                                                                                                                                                                    |
| `/planejamento`                                | Ciclos, territórios, configuração e ações de ciclo.                                                                                           | `POST/PATCH` de ciclos e `POST` de publicação/ações via Server Actions.                | Alterações persistem no serviço operacional e mantêm seleção por ano/ciclo após refresh.                                                                                                                                                     |
| `/digitacao-relatorios`                        | Imóveis, ACEs e relatório semanal inicial.                                                                                                    | Nenhuma para fichas manuais. Filtros de relatório acionam leituras pela Server Action. | Transcrição de ficha em papel fica no estado local. Relatórios diário/semanal/ciclo são consultados pela API; a pré-visualização/impressão usa os dados recebidos do relatório.                                                              |
| `/mapas`                                       | Mapas, hotspots, posições de ACE e imóveis.                                                                                                   | Nenhuma.                                                                               | Camadas e posições são demonstrativas; a API fornece o conjunto inicial. `/hotspots` redireciona para esta rota.                                                                                                                             |
| `/saneamento`                                  | Ocorrências ambientais e territórios.                                                                                                         | `POST /saneamento` e `PATCH /saneamento/:id/status` via Server Actions.                | Criação exige território; status e observações são atualizados a partir da resposta da API.                                                                                                                                                  |
| `/priorizacao-territorial`                     | Priorização e imóveis.                                                                                                                        | Nenhuma.                                                                               | Ajustes/decisões são demonstrativos.                                                                                                                                                                                                         |
| `/diagnostico`                                 | Diagnóstico situacional.                                                                                                                      | Nenhuma.                                                                               | Indicadores são respostas mockadas da API, sem modelo epidemiológico integrado.                                                                                                                                                              |
| `/ingestao`                                    | Estado de ingestão.                                                                                                                           | Nenhuma.                                                                               | A leitura vem da API; seleção, leitura e prévia de arquivo ocorrem no navegador e não registram lote na API.                                                                                                                                 |
| `/simulacao`                                   | Territórios, cobertura, usuários, estoque e configuração.                                                                                     | Nenhuma.                                                                               | Cenários e redistribuições são cálculos locais demonstrativos.                                                                                                                                                                               |
| `/configuracao-municipal`                      | Configuração e permissões.                                                                                                                    | Nenhuma.                                                                               | Alterações de marca, módulos e parâmetros são locais e se perdem ao sair/recarregar.                                                                                                                                                         |

## Escritas implementadas na API, mas não ligadas ao front

Os contratos abaixo têm handlers no Express e métodos/DTOs disponíveis, mas não foram encontrados como chamadas de escrita nas páginas ou Server Actions desta revisão:

| Fluxo                | Endpoint(s)                                            | Situação na tela                                                  |
| -------------------- | ------------------------------------------------------ | ----------------------------------------------------------------- |
| Atribuição de ACE    | `POST /v1/:municipalityId/atribuicoes`                 | Seleção em `/territorio-conferencia` ainda local.                 |
| Ocorrência da visita | `GET/POST /v1/:municipalityId/visitas/:id/ocorrencias` | Painel de ocorrência ainda local; sem leitura/gravação conectada. |
| Anexo da visita      | `GET/POST /v1/:municipalityId/visitas/:id/anexos`      | Seleção/prévia de foto não envia anexo para a API.                |
| Retornos             | `GET/POST /v1/:municipalityId/retornos`                | Ações de retorno/recusa/fechado ainda não gravam pela tela.       |
| Sincronização        | `GET/POST /v1/:municipalityId/sincronizacao...`        | Estados visuais não consultam nem atualizam o serviço.            |
| Ficha manual         | `POST /fichas-manuais`                                 | Formulário e listagem da sessão não usam o contrato.              |

As rotas são prefixadas por `municipalityId` na chamada server-side a partir da sessão autenticada. `/health` e os endpoints de autenticação inicial são exceções públicas previstas no contrato.

## Estado da API mockada

- **Leituras:** as páginas acima obtêm seus dados pela API; o layout também valida a sessão via `GET /auth/me`. Componentes recebem resultados por props. Isso confirma o caminho front → API, não a origem real dos dados.
- **Escritas conectadas à tela:** ficha de visita (`POST /visitas`), operações do laboratório, movimentações de estoque, ciclos/ações de planejamento e ocorrências de saneamento. As mutações usam Server Actions e invalidam as tags municipais e rotas afetadas.
- **Escritas existentes sem tela conectada:** atribuições, ocorrências da visita, anexos, retornos, sincronização e fichas manuais.
- **Persistência:** não há Prisma/PostgreSQL operacional. Fixtures e stores em memória são demonstração e podem ser reiniciados ou divergir entre instâncias.
- **Autorização:** handlers aplicam autenticação, permissões e contexto municipal/organizacional mockado; isso não comprova governança de produção, identidade real, auditoria durável ou RLS.

## Como verificar uma integração

1. Localizar a página ou Server Action em `app/` e confirmar a chamada a `apiServices`/`apiServerFetch`.
2. Confirmar que `components/` só recebe DTOs e emite callbacks.
3. Conferir método, schema, permissão, `municipalityId`, escopo e repositório no `api/server/app.ts`.
4. Distinguir resposta do mock em memória de persistência durável.
5. Consultar testes de contrato/autorização; um `200` não prova, sozinho, conteúdo correto ou isolamento completo.

**Resumo:** o front usa a API para as leituras mapeadas, e a ficha de visita tem gravação pela API. As outras operações de escrita listadas continuam locais ou não expostas na tela. Não há integração com banco real.
