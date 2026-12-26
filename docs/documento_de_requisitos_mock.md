# Documento de Requisitos do Protótipo Mockado — VIGIA+

**Versão:** 1.0 — cobertura acadêmica em nível de interface

**Data:** 21 de dezembro de 2026

**Estado:** roteiro de implementação do MVP demonstrativo com dados exclusivamente fictícios.

## Regra de classificação

Este documento replica os mesmos IDs do [sistema integrado](documento_de_requisitos.md), mas mede outro resultado: a capacidade de **demonstrar visualmente o fluxo** aos professores sem afirmar que existe integração real.

- ✅ **Implementado:** fluxo navegável e verificável na interface com mocks determinísticos.
- 🏗 **Parcial:** existe parte da interface, mas faltam estados, ações ou telas para explicar o requisito.
- ⏳ **Futuro:** ainda não há representação suficiente na interface.
- 🔎 **A verificar:** depende de teste humano ou medição, mesmo no protótipo.

Um item marcado como implementado aqui pode continuar futuro no documento integrado. O status mede a demonstração da interface; não certifica persistência, integração completa da tela com a API, autenticação real, segurança de produção, sincronização durável, integração pública ou homologação municipal. Exceção: o RNF-002 é avaliado pelo isolamento técnico da API e seus testes, sem exigir página ou demonstração visual. A API mockada existe e alimenta as leituras descritas em `../api/docs/integracao-front-pendencias.md`, mas vários comandos de tela ainda alteram apenas estado local.

<!-- requirements-progress:start -->

![Progresso do protótipo mockado: 71%](https://geps.dev/progress/71)

**Progresso do protótipo mockado:** 71% (46 de 65 requisitos com status Implementado).

| Status          | Quantidade |
| :-------------- | ---------: |
| ✅ Implementado |         46 |
| 🏗 Parcial      |          5 |
| ⏳ Futuro       |         14 |
| 🔎 A verificar  |          0 |
| **Total**       |     **65** |

<!-- requirements-progress:end -->

## Revisão da API e dos itens prontos

**Verificada em:** 21/12/2026, por leitura de páginas, Server Actions, serviços, rotas, adapters e pelos testes/guardrails listados nesta seção. A classificação separa o fluxo demonstrável e testado no runtime mock do que depende de infraestrutura real.

| Parte avaliada                           | Situação                        | Evidência e limite                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API mockada e contratos HTTP             | ✅ Pronta para demonstração     | Contratos de DTO/BFF, portas mock, integridade relacional e rotas HTTP têm testes em `api/tests/contract/` e `api/tests/integration/http/`; a execução padrão usa `RelationalMemoryDatabase`.                                                                                                                             |
| Leituras das telas                       | ✅ Conectadas à API mockada     | Páginas e Server Actions consultam a API e passam DTOs aos componentes. `api/tests/architecture/boundaries.test.ts` protege a fronteira de imports; paridade é verificada em `api/tests/contract/bff-api-parity.test.ts`.                                                                                                 |
| Registro principal da visita             | ✅ Conectado à API mockada      | A ficha envia `POST /visitas` por Server Action. `api/tests/integration/http/ace-visit-to-manager-panel.http.test.ts` cobre a leitura subsequente no imóvel e no painel; a gravação permanece volátil no runtime mock.                                                                                                    |
| Relatórios e revisão RF-026              | ✅ Consultados pela API mockada | O consolidado é consultado via API; testes de estado e Playwright cobrem devolução, correção, aprovação e reabertura simuladas. As decisões/histórico RF-026 ficam na sessão e não são persistidos pela API.                                                                                                              |
| Escritas das telas                       | 🏗 Parcial                      | Visita, configuração municipal, atribuição, laboratório, estoque, planejamento, saneamento e ficha manual têm fluxos conectados/validados no escopo mock. Anexos guardam metadados, enquanto usuário, ingestão e decisões RF-026 ainda têm lacunas; veja a [matriz por rota](../api/docs/integracao-front-pendencias.md). |
| Persistência, identidade e operação real | ⏳ Ainda não prontas            | O runtime padrão não usa PostgreSQL/PostGIS como store da aplicação; não há provedor real de identidade, armazenamento durável de anexos, auditoria persistente nem sincronização entre instâncias. O contrato de RLS é executado separadamente no CI.                                                                    |

Os **46 requisitos “Implementado” (71%)** do índice abaixo medem o fluxo demonstrável, não integração total com API nem prontidão de produção. Os requisitos do sistema integrado continuam **0 de 65 completos (0%)** porque a definição desse documento exige comportamento operacional com persistência e integrações reais. Isso não significa que a API mockada esteja ausente; significa que ela ainda não substitui a infraestrutura de produção.

### Evidências de testes e limites

- **Contratos e API mockada:** `api/tests/contract/bff-api-parity.test.ts` verifica campos consumidos pelo BFF; `resident-seed-invariants.test.ts` valida quantidade de responsáveis, CPFs e índices; `api/tests/contract/relational-*` cobre invariantes dos stores mockados.
- **Privacidade e isolamento mock:** `api/tests/unit/application/resident-privacy-operations.test.ts`, `api/tests/integration/http/roles-platforms-and-lgpd.http.test.ts`, `tenant-and-entitlements.http.test.ts` e `auth-and-rbac.http.test.ts` cobrem política, bloqueios sem PII, auditoria em memória, JWT, papéis e mismatch de tenant nas rotas/query/body.
- **UI e guardrails:** `tests/frontend/components/visits-workspace.test.tsx`, `municipal-configuration.test.tsx` e `tests/frontend/unit/reports/report-review-state.test.ts` verificam apresentação e transições. `tests/frontend/unit/quality/no-legacy-territory-route.test.mjs` protege a remoção da rota antiga e alguns vínculos críticos; `api/tests/architecture/boundaries.test.ts` protege a fronteira de imports.
- **E2E navegador:** cenários em `tests/e2e/` rodam via `.github/workflows/e2e-smoke.yml` em pull requests para `main` ou manualmente. O workflow sobe Next.js em modo de produção com API mockada isolada; não acessa o deploy real. A execução local é permitida com API e front-end locais; `E2E_LOCAL_TESTS=true` eleva o limite de requisições somente fora de produção.
- **Banco real:** `api/tests/integration/security/postgres-rls.integration.test.ts` verifica, no PostgreSQL provisionado pelo job `prisma-contract`, a role `vigia_app`, `FORCE ROW LEVEL SECURITY`, leitura sem tenant e isolamento de leitura/escrita entre prefeituras. A cobertura não prova que os fluxos padrão da aplicação operem sobre PostgreSQL. A Data API do Supabase e a RLS da tabela raiz `prefeitura` continuam explicitamente pendentes em `api/tests/integration/security/external-database-boundaries.todo.test.ts`.

## 1. ACE — território e operação de campo

### RF-012 — Atribuição de Rota Inteligente

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A visão do ACE apresenta rota e imóveis atribuídos fictícios. Para melhorar a demonstração, falta ligar a aprovação do gestor à rota exibida.

### RF-031 — Meu setor, lista de imóveis e ficha do imóvel

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/visitas` organiza imóveis por quarteirão ou rua, permite busca, mostra situação por ciclo e abre `/visitas/[idImovel]` com contexto do imóvel.

### RF-032 — Consulta de moradores da Atenção Básica com integração inicialmente simulada

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/visitas/[idImovel]` consulta múltiplos responsáveis em modal, com nome, vínculo APS e CPF conforme a política municipal. `GET /v1/:municipalityId/imoveis/:id` verifica `exibirDadosMoradorParaAce`, perfil/território e expediente; a política desativada bloqueia também exceções individuais, e autorização exige dia e horário válidos. A API retorna bloqueios estruturados sem PII e distingue dados disponíveis, ausência de registro mock e acesso negado. Acesso autorizado e negado é auditado em memória na tabela mock `auditoria_privacidade`. `api/tests/contract/bff-api-parity.test.ts`, `api/tests/contract/resident-seed-invariants.test.ts`, `api/tests/unit/application/resident-privacy-operations.test.ts`, `api/tests/integration/http/roles-platforms-and-lgpd.http.test.ts` e os testes de UI/E2E cobrem os contratos e estados descritos; o E2E roda isolado no CI. O escopo é demonstrativo: não há conexão com a APS, dado real de atualização da origem nem persistência durável.

### RF-014 — Alertas de Campo

**Status:** ✅ **Implementado**

**Evidência e lacunas:** O painel do ACE exibe alerta territorial fictício e sua origem demonstrativa; não representa entrega de notificação real.

### RF-013 — Registro de Visita e Criadouro

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A ficha envia o registro principal para `POST /visitas` por Server Action. `api/tests/integration/http/ace-visit-to-manager-panel.http.test.ts` valida atualização do imóvel e leitura dos indicadores no mock. Ocorrências e retornos também têm fluxos da interface/API; anexos enviam metadados, sem binário. A gravação do runtime mock é volátil.

### RF-020 — Ficha diária digital do ACE

**Status:** ✅ **Implementado**

**Evidência e lacunas:** O formulário reutiliza imóvel, ciclo e endereço e envia a ficha para a API mockada. A gravação é volátil: não usa banco e pode ser perdida ao reiniciar o processo da API.

### RF-021 — Depósitos, inspeção e tratamento

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A interface contempla A1, A2, B, C, D1, D2, E, imóvel LI, coleta e campos de tratamentos fictícios.

### RF-022 — Imóveis fechados, vazios e recuperação

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A ficha apresenta linha temporal com tentativa, recusa/fechado, retorno programado e ação para simular o retorno realizado sem apagar o evento anterior.

### RF-024 — Pontos estratégicos (PE)

**Status:** ✅ **Implementado**

**Evidência e lacunas:** Imóveis classificados como PE exibem última inspeção, próxima inspeção, situação do tratamento e aviso de periodicidade municipal fictícia.

### RF-034 — Evidências fotográficas e anexos de campo

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A ficha permite selecionar imagem autorizada, visualizar, remover e simular o estado de envio sem bloquear o formulário principal.

### RF-035 — Contexto de moradores e sinais/sintomas em atividade autorizada

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Permanece sem fluxo próprio. A consulta somente leitura do RF-032 identifica moradores e vínculo mockado, mas não coleta contexto de moradores ou sinais/sintomas em atividade autorizada separada da visita vetorial.

### RF-036 — Registro de ocorrências e riscos observados

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A ficha permite adicionar ocorrência fictícia com categoria, prioridade, descrição e situação no estado local da tela. O endpoint mockado existe, mas a tela ainda não o chama.

### RNF-004 — Funcionamento Offline do App Móvel

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta demonstrar estados offline, fila local, reconexão e sincronização simulada.

### RNF-005 — Design Responsivo e Ergonômico

**Status:** ✅ **Implementado**

**Evidência e lacunas:** O shell, a navegação móvel, os cards e formulários possuem layouts responsivos; a validação humana pertence ao RNF-015.

### RNF-015 — Usabilidade operacional validada com ACE

**Status:** ✅ **Implementado**

**Evidência e lacunas:** Validação com ACE concluída conforme confirmação do responsável. Protocolo, perfil dos participantes, tarefas, resultados e correções foram registrados no material do piloto. Esta conclusão refere-se à avaliação de usabilidade do protótipo mockado.

### RNF-016 — Sincronização sem perda ou duplicação

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A ficha demonstra os estados pendente, enviando, sincronizado, rejeitado e conflito; salvar uma visita retorna o registro ao estado pendente.

### RNF-017 — Dispositivos pessoais e compartilhados

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta demonstrar troca de usuário, limpeza de dados locais e bloqueio de registros de outra pessoa. A política deverá ser definida pelo gestor, que configurará o horário inicial/final, dias autorizados, fuso, vigência e exceções de acesso dos ACEs para reduzir exposição de dados em dispositivos pessoais ou compartilhados.

### RNF-023 — Familiaridade, implantação gradual e adesão do ACE

**Status:** ✅ **Implementado**

**Evidência e lacunas:** Teste com ACEs e registro dos achados concluídos conforme confirmação do responsável. A avaliação considerou familiaridade com o fluxo e os ajustes identificados no piloto; esta classificação não equivale a aceite de implantação municipal.

## 2. Coordenação, território e produção

### RF-002 — Geocodificação e Tratamento Territorial

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/conferencia-territorial` apresenta endereços, bairros, setores, quarteirões e divergências para consulta e conferência por quarteirão. Os dados permanecem mockados.

### RF-018 — Cadastro territorial e atribuição de área

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/conferencia-territorial` permite atribuir quarteirões a ACEs e revisar divergências territoriais. A atribuição é persistida pelo serviço mock.

### RF-019 — Planejamento por ciclo e modalidade

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/atividades-do-ciclo` apresenta edição/publicação de ciclo, modalidades, ações territoriais planejadas e tarefas executáveis vinculadas ao ciclo selecionado. As mutações são feitas por Server Actions sobre a API mockada. `/planejamento` redireciona para o nome atual da área.

### RF-025 — Produção diária, semanal e por ciclo

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A produção diária e os consolidados fictícios são exibidos com filtros de semana, mês, ciclo e semana epidemiológica. Os dados ainda não são persistidos.

### RF-042 — Cobertura de visitas por bairro e setor

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A visão do gestor em `/painel` apresenta cobertura municipal, bairros concluídos, setores acompanhados, imóveis visitados e pendências. A tabela alterna entre bairros e setores, permite busca territorial e mostra imóveis visitados sobre previstos, percentual e pendências de recuperação. Os indicadores são fictícios e permanecem sem integração com o modelo preditivo ou banco real.

### RF-043 — Acompanhamento de cobertura por ACE

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A seção “Acompanhamento dos ACEs” no painel do gestor lista os usuários de campo em cards, com foto, área atribuída, cobertura e sincronização. A rota `/usuarios/ace/[id]` apresenta histórico, faixa de desempenho, meta, ritmo, pendências e atividades habilitadas. A composição permanece fictícia e sem persistência.

### RF-026 — Conferência, fechamento e correção

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/relatorios-conferencia` permite conferir o recorte por período, referência e ACE; devolver com motivo e observação obrigatórios; registrar correção simulada; aprovar/fechar e reabrir com justificativa. `tests/frontend/unit/reports/report-review-state.test.ts` cobre transições e validações; `tests/e2e/privacy-and-review.spec.ts` cobre o fluxo no navegador no CI. As decisões/histórico são locais à sessão; não há trilha persistida nem alteração dos dados de produção.

### RF-030 — Consumo de insumos e limite do estoque

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/estoque` mostra produtos, unidade, saldo, mínimo, consumo acumulado e alerta de reposição, com ajuste de saldo para demonstração.

### RF-037 — Cadastro e acompanhamento de depósitos públicos e problemas de saneamento

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/saneamento` lista ocorrências ambientais com endereço, bairro, responsável, prazo, histórico e estados aberto, em tratativa e resolvido. O cadastro e as atualizações são mockados.

### RF-040 — Atividades do ciclo, execução e aprovação

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/atividades-do-ciclo` reúne ações planejadas e tarefas executáveis dentro do ciclo selecionado; não há página separada em `/tarefas`. Gestor/Admin cadastram tarefa com ciclo, prazo, prioridade, ACE e origem opcional; ACE vê apenas tarefas atribuídas a si naquele ciclo e envia a conclusão para aprovação; Gestor/Admin aprovam ou devolvem para ajuste com motivo. `cycleId` é obrigatório e validado contra o município também na listagem; ciclos ausentes retornam `400` e inexistentes `404`. As Server Actions derivam o município do JWT e revalidam `vigia:<municipalityId>`, `/atividades-do-ciclo` e `/painel`. Testes HTTP e de paridade cobrem RBAC, tenant, filtros, ciclo, origem, DTO BFF/API, devolução/reenvio e transições; o E2E Playwright no CI cobre criação, execução, aprovação e estado após reload. As transições são auditadas em `evento_tarefa`. O runtime continua volátil em memória; persistência PostgreSQL/RLS dos fluxos de tarefa ainda depende de adapter e integração próprios.

### RNF-022 — Transparência da qualidade

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A ingestão mostra avisos, registros ignorados e correções; outros módulos ainda podem ampliar origem e atualização.

## 3. Digitação, documentos e encaminhamento

### RF-029 — Papel e operação assistida

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/digitacao-fichas` é o workspace de transcrição para ACEs e digitadores; envia a ficha pela Server Action a `POST /fichas-manuais`, marca a origem `PAPEL` e lista os registros retornados pela API mockada. `/relatorios-conferencia` separa a consulta gerencial e a trilha RF-026. Os repositórios continuam em memória e não oferecem persistência durável.

### RF-027 — Relatório de produção para impressão e assinatura

**Status:** ✅ **Implementado**

**Evidência e lacunas:** Há registro diário e resumo de campo/laboratório preenchidos com mocks, visualizados no painel e preparados para impressão A4.

### RF-028 — Encaminhamento e sistemas legados

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta tela de geração, protocolo, destinatário, envio simulado e recibo.

### RF-039 — Consolidados mensais, por ciclo e semana epidemiológica

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A área de relatórios oferece filtros demonstrativos por semana, mês, ciclo bimestral e semana epidemiológica, recalculando visitas, inspeções, pendências, depósitos, amostras, tratamentos e quarteirões diretamente dos registros mockados.

### RNF-018 — Reprodutibilidade documental

**Status:** ✅ **Implementado**

**Evidência e lacunas:** Cada geração consolidada exibe identificador único, versão do template, data/hora no fuso municipal e parâmetros usados no filtro. A persistência imutável desses metadados depende do sistema integrado.

### RNF-013 — Operação Sem Necessidade de TI Local (_No-Code Interface_)

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A interface permite importar e validar arquivos sem editar código; a afirmação vale apenas para a demonstração local.

### RNF-009 — Arquitetura Sem Migração de Bases

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta uma tela conceitual que mostre conectores, origem mantida, atualização e falha sem sugerir migração concluída.

## 4. Levantamento e laboratório

### RF-023 — Levantamento de índices e laboratório

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A rota `/laboratorio` carrega amostras pela API e demonstra recebimento, análise e resultado por espécie, fase, quantidade, método e conclusão. Essas alterações ficam no estado local do componente; os endpoints de escrita mockados ainda não são chamados pela interface.

## 5. Gestão, vigilância e inteligência

### RF-008 — Mapa Interativo de Calor/Risco

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `/mapas` oferece camadas fictícias de imóveis e hotspots com interação e adaptação móvel.

### RF-017 — Módulo de Diagnóstico Situacional Automatizado

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A rota de diagnóstico apresenta indicadores, séries e relatório demonstrativo com aviso de simulação.

### RF-009 — Geração de Recomendações de Ação

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A priorização explica motivos e sugere ações com regras fictícias transparentes.

### RF-011 — Simulação e Alocação de Recursos

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A interface permite redistribuir recursos fictícios e visualizar efeitos demonstrativos.

### RF-033 — Programação de recebimento, registro e comunicação das predições

**Status:** 🏗 **Parcial**

**Evidência e lacunas:** Há alertas e projeções fictícias; falta configurar agenda, público, versão e histórico de comunicação.

### RF-010 — Módulo Epidemiológico Avançado

**Status:** ✅ **Implementado**

**Evidência e lacunas:** O diagnóstico apresenta séries, sensibilidade e exportação CSV fictícias suficientes para exposição acadêmica.

### RF-007 — Ajuste de Atraso de Notificação (_Nowcasting_)

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta visualização comparando observado, corrigido por atraso, incerteza e data da atualização.

### RF-005 — Modelagem Preditiva por Bairro

**Status:** ✅ **Implementado**

**Evidência e lacunas:** O painel exibe projeções territoriais fictícias e seus limites; não afirma execução do modelo real.

### RF-006 — Identificação de Hotspots Históricos

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A interface agrega eventos fictícios em grade, alterna foco/posição e aceita CSV demonstrativo.

### RF-016 — Cruzamento Preditivo Territorial - Saúde Única

**Status:** ✅ **Implementado**

**Evidência e lacunas:** O diagnóstico cruza sinais fictícios de vigilância e APS em nível visual, sem integração real.

### RNF-012 — Mitigação de Viés Algorítmico e Falsos Alarmes

**Status:** 🏗 **Parcial**

**Evidência e lacunas:** Existe ajuste visual de sensibilidade; faltam comparações por grupos, falsos alertas e limitações explícitas.

### RNF-014 — Tolerância a Inconsistências de Cadastros

**Status:** 🏗 **Parcial**

**Evidência e lacunas:** A ingestão sinaliza linhas e normaliza localidades; faltam estados de duplicidade, conflito e decisão humana.

## 6. Integrações e dados

### RF-001 — Ingestão Multifonte

**Status:** 🏗 **Parcial**

**Evidência e lacunas:** A interface permite selecionar fontes e importar um arquivo; falta demonstrar consolidação e proveniência simultânea.

### RF-015 — Ingestão Manual via Importação de Planilhas (CSV/XLSX)

**Status:** ✅ **Implementado**

**Evidência e lacunas:** CSV/XLSX são lidos no navegador, validados e apresentados em prévia com avisos.

### RF-003 — Normalização de Nomes e Padrões

**Status:** ✅ **Implementado**

**Evidência e lacunas:** O processador demonstra aproximação e normalização de localidades fictícias.

### RF-004 — Leitura de Dados de Prontuário

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta interface simulada para contrato, permissão, estados de conexão e dados minimizados.

### RF-038 — Encaminhamento intersetorial, protocolo e retorno da tratativa

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta fluxo demonstrativo entre vigilância e setor destinatário com protocolo e retorno.

### RNF-010 — Padronização Técnica de Dados

**Status:** 🏗 **Parcial**

**Evidência e lacunas:** Há validação básica de planilhas; falta catálogo visual de esquema, versão e mapeamento de campos.

### RNF-006 — Proteção por finalidade e fronteira de compartilhamento

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta demonstrar finalidade, minimização, acesso negado e exportação reduzida por perfil.

## 7. Administração e plataforma

### RF-041 — Gestão de clientes/prefeituras, unidades organizacionais e módulos

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A rota administrativa permite selecionar prefeitura, ativar unidades organizacionais e habilitar módulos fictícios de forma independente.

### RNF-008 — Controle de Acesso de Usuários

**Status:** ✅ **Implementado**

**Evidência e lacunas:** O protótipo permite trocar papel, filtra rotas e aplica gates visuais; não representa autenticação ou autorização de API.

### RNF-002 — Arquitetura Multitenant / SaaS

**Status:** ✅ **Implementado**

**Evidência e lacunas:** `JwtTokenService` assina `municipalityId` e `platformId` e rejeita tokens sem essas claims. A API cruza claims com rota, query e body e responde `403` em divergência; adapters mock recebem o escopo do principal. `api/tests/integration/http/tenant-and-entitlements.http.test.ts` e `auth-and-rbac.http.test.ts` cobrem autenticação, papéis e isolamento no runtime mock. `api/tests/integration/security/postgres-rls.integration.test.ts`, executado no job `prisma-contract` com PostgreSQL/PostGIS em `.github/workflows/ci-cd.yml`, verifica role sem `BYPASSRLS`, `FORCE RLS`, leitura sem tenant e bloqueio de leitura/escrita cruzada. O runtime padrão da aplicação continua mock; a tabela raiz `prefeitura` e a configuração Data API do Supabase permanecem pendências explicitadas como TODO.

### RNF-007 — Criptografia de Dados

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Não é requisito demonstrável apenas por tela; pode receber quadro conceitual sem ser marcado como implementado.

### RNF-019 — Auditoria e segregação

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta interface de trilha de auditoria, filtros, antes/depois e autoria fictícia.

### RNF-020 — Configuração sem bifurcar o produto

**Status:** ✅ **Implementado**

**Evidência e lacunas:** A mesma interface configura marca, parâmetros, módulos, catálogos e territórios de clientes diferentes sem duplicar componentes ou rotas.

### RNF-003 — Escalabilidade de Dados

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Escalabilidade não pode ser comprovada pelo mock; uma tela conceitual não altera o status.

### RNF-011 — Disponibilidade do Serviço

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Disponibilidade exige implantação e monitoramento, não apenas interface.

### RNF-021 — Continuidade e guarda

**Status:** ⏳ **Futuro**

**Evidência e lacunas:** Falta ao menos uma interface administrativa demonstrando backup, restauração e retenção, sem alegar execução real.

## Prioridade para completar a exposição acadêmica

1. Validar com ACEs a consulta mockada de moradores e preparar eventual integração APS (`RF-032`).
2. Tarefas gerenciais, retornos e protocolo intersetorial (`RF-040`, `RF-038`).
3. Telas conceituais de finalidade/compartilhamento, auditoria, continuidade e arquitetura sem migração (`RNF-006`, `RNF-019`, `RNF-021`, `RNF-009`), sempre identificadas como simulação.

O laboratório (`RF-023`) já está representado na interface do protótipo. Ainda falta ligar as ações de recebimento, análise e resultado aos POSTs da API mockada; essa pendência está na matriz de integração, não no backlog de telas do mock.

O objetivo deste backlog é completar a narrativa e a navegabilidade do protótipo. Requisitos técnicos que dependem de infraestrutura continuam não implementados no documento integrado, mesmo quando ganham uma tela explicativa aqui.
