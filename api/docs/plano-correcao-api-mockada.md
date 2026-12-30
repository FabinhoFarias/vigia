# Plano de correção da API mockada

**Revisão:** 08/12/2026. **Base:** requisitos do sistema e do protótipo, rotas de `api/server/app.ts`, segurança em `security.ts`, repositórios em `../modules/`, testes em `../../tests/api.test.ts` e documentação da API. Este documento separa o que foi implementado no mock do que ainda falta para produção.

## Estado verificado

A API Fastify expõe rotas Express via `@fastify/express` para imóveis, visitas, usuários, cobertura, laboratório, estoque, planejamento, saneamento, mapas e relatórios. Há schema/migrations e adapters Prisma em desenvolvimento, mas o runtime padrão continua mock em memória; a memória da API é perdida quando o processo reinicia. `GET /health` é público; as demais rotas `/v1` usam JWT e permissões de perfil.

O front consulta a API para as leituras mapeadas e grava a ficha principal de visita em memória. As outras escritas descritas neste plano existem em handlers, mas ainda não estão ligadas às respectivas telas. A API demonstrativa não deve ser confundida com a implementação dos requisitos do sistema integrado. A matriz atual por rota está em `integracao-front-pendencias.md`.

## P0 — isolamento de dados e autorização por recurso

### 1. Contexto municipal obrigatório — implementado nos mocks

**Estado:** rotas protegidas recebem `/v1/:municipalityId`; o valor precisa corresponder ao município assinado no JWT. `RelationalMemoryDatabase` exige tenant em operações, verifica o tenant ao buscar/alterar/excluir IDs existentes, e checa tenant nas FKs. Uma referência explícita a ID de outro tenant falha com `PERSISTENCE_TENANT_MISMATCH`; referência ausente falha com `PERSISTENCE_FK_CONFLICT`. A borda HTTP ainda mascara recursos fora do escopo intencionalmente conforme a política da rota, enquanto erros de persistência são mapeados sem detalhes internos. Lagoa de Itaenga, Recife e um terceiro tenant vazio são exercitados na suíte.

**Limite:** a prova usa armazenamento em memória e chaves primárias por tabela, com filtros e verificação de tenant no acesso. Ao migrar para PostgreSQL, constraints/FKs compostas e uma política RLS forçada precisam preservar o mesmo contrato.

**Critério validado:** leitura/escrita sem tenant é rejeitada, acesso explícito a ID existente de outro município retorna erro tipado, e referências ausentes/duplicadas têm códigos distintos nos contratos e nos testes HTTP de tarefas.

### 2. Autorização por registro e atribuição

**Estado:** implementado para os recursos mockados. A autenticação inclui no JWT as secretarias e unidades concedidas à identidade. A API valida perfil e escopo em usuários, imóveis, quarteirões, atribuições, visitas, cobertura, relatórios, saneamento, estoque, amostras, mapas de ACEs, sincronização e recursos filhos de visita. Um ACE fica restrito às próprias atribuições e registros; um gestor só alcança unidades incluídas no token. A associação de um imóvel e de seu quarteirão a uma unidade/secretaria está representada nos mocks.

**Comportamento de negação:** recurso fora do escopo responde `404`; perfil sem permissão para a operação responde `403`. A atribuição de quarteirão valida unidade do destino e unidade do ACE. Valores de município, secretaria, unidade e autoria usados para persistir sincronização são derivados do JWT, não aceitos como autoridade do corpo.

**Critério validado:** testes percorrem os seis perfis e verificam acesso a uma unidade rural, bloqueio de imóvel e histórico de ACE urbanos, bloqueio de atribuição entre unidades e isolamento de uma secretaria de Obras em relação aos dados da Saúde.

**Limite:** essa matriz é uma implementação de demonstração em memória. A fonte das concessões ainda precisa vir do cadastro persistente e de uma identidade administrativa confiável; também devem ser adicionadas FKs compostas e RLS na camada PostgreSQL antes de dados reais.

### 3. Isolamento de cache e token — mitigado no BFF atual

**Estado:** `app/api/client.ts` lê o JWT da sessão HttpOnly e não cria login implícito por papel. As chamadas server-side usam `cache: no-store`, portanto não compartilham respostas autenticadas no Data Cache do Next. Não há cache de token por papel. Isso evita misturar respostas entre usuário, prefeitura e escopo, ao custo de consultar a API em cada requisição.

**Critério validado:** chamadas sem cookie não autenticam; o segmento municipal é derivado da identidade assinada; resposta autenticada não entra no cache compartilhado do Next.

**Limite:** otimização de cache por identidade pode ser avaliada depois com chave que inclua usuário, prefeitura, secretaria/unidade, permissões e filtros, mais invalidação. Não se deve reintroduzir cache compartilhado genérico.

### 4. Validação, erros e request ID — implementado no Express mockado

**Estado:** schemas Zod cobrem login, token de integração, atribuição, visita, ocorrência, anexo, retorno, sincronização e resultado de amostra. Campos de município/autoria eventualmente recebidos de clientes antigos são descartados; o handler usa a identidade autenticada. A API atribui ou valida `X-Request-Id` e padroniza erros com `code`, `message` e `request_id`; erros de persistência usam códigos estáveis para tenant obrigatório/divergente, FK, unicidade, regra de integridade e not found, com mensagens HTTP sem nomes internos de tabela/constraint.

**Limites restantes:** os handlers BFF do Next não propagam ainda o mesmo contrato de erro/request ID. Auditoria durável continua pendente; logs atuais são do processo.

**Critério validado nesta etapa:** payload inválido retorna 400 estruturado com request ID; testes cobrem correlação e rejeição; a suíte API passa sem falhas.

## Contrato de persistência para acoplamento do Prisma

O núcleo `api/core/domain/persistence-error.ts` define o vocabulário comum dos adapters. O mock relacional e `api/database/prisma/prisma-errors.ts` expõem os mesmos códigos: `PERSISTENCE_TENANT_REQUIRED` (400), `PERSISTENCE_UNIQUE_CONFLICT` (409), `PERSISTENCE_FK_CONFLICT` (409), `PERSISTENCE_NOT_FOUND` (404), `PERSISTENCE_TENANT_MISMATCH` (409), `PERSISTENCE_CHECK_CONFLICT` (409) e `PERSISTENCE_UNAVAILABLE` (503). A borda HTTP converte ambos para o mesmo envelope público e não expõe nomes de tabela, constraint ou mensagens do banco.

`RelationalMemoryDatabase` endereça linhas por `(prefeitura_id, id)`, valida FKs dentro do mesmo tenant e oferece `executeForTenant` com rollback para operações compostas. IDs e tenant vazios falham explicitamente; IDs ausentes em operações mutáveis resultam em `PERSISTENCE_NOT_FOUND`. Em consultas, `null`/coleção vazia são resultados explícitos de ausência, sem substituição por outro tenant ou fixture. Coordenadas derivadas só são anexadas quando `API_DEMO_MODE=true`.

Os adapters de planejamento, saneamento, relatórios, território, estoque e privacidade propagam esses erros tipados. Snapshot rejeita ciclo explicitamente vazio; produto e registro de responsável incompletos não são preenchidos com saldo, CPF ou IDs vazios; seed operacional não escolhe o primeiro autor ou unidade disponível. Registro de ocorrência exige território/unidade da mesma prefeitura.

**Checklist antes de ativar Prisma:**

1. Resolver o host da instituição em `tenant_host_directory`; o principal autenticado e as consultas RLS usam o UUID persistido da prefeitura. Escopo não UUID falha fechado.
2. Manter chaves únicas e FKs compostas por prefeitura no schema, aplicar RLS por transação e habilitar `FORCE ROW LEVEL SECURITY` nas tabelas tenant-scoped.
3. Converter erros do driver pelo `translatePrismaError`, mantendo a mesma matriz HTTP acima.
4. Executar contratos de portas, integridade/rollback, paridade de erros e contrato Prisma/RLS com PostgreSQL/PostGIS provisionado.
5. Migrar a origem operacional dos módulos antes de tratar o runtime como durável ou seguro para múltiplas réplicas.

Esse checklist não declara PostgreSQL/PostGIS ativo no runtime normal nem comprova todas as transações de negócio contra o banco real.

## P1 — concluir fluxos da primeira versão

| Requisitos                                          | Lacuna encontrada                                                                                                                                                                               | Contrato e aceite necessários                                                                                                                             |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-018, RF-019, RF-012                              | CRUD mockado de ciclo e ações de planejamento implementado na API; escrita da interface continua pendente.                                                                                      | Ligar front às operações; persistência e concorrência multi-instância dependem do banco.                                                                  |
| RF-013, RF-020, RF-021, RF-022, RNF-016             | Visita e sincronização têm validação, idempotência e conflito no mock em memória; reiniciar o processo apaga os dados/chaves e não há sincronização durável entre instâncias.                   | Preservar autoria/histórico e transportar chave única/transação para o repositório persistente antes de uso multi-instância.                              |
| RF-023                                              | Recebimento, início da análise e resultado atualizam a amostra mockada e registram responsável e horários.                                                                                      | Ligar o front aos três métodos; persistência e trilha durável dependem do banco.                                                                          |
| RF-029, RF-025, RF-027, RF-039, RNF-018             | Transcrição manual e relatórios diários/semanal/ciclo calculados em visitas mockadas estão disponíveis. Respostas incluem filtros, UUID e instante de geração, parâmetros e versão de template. | Ligar as telas ao BFF da aplicação e garantir que a impressão use somente as linhas/indicadores retornados pela API. O arquivo impresso não é persistido. |
| RF-030                                              | Entrada, saída e ajuste atualizam saldo e histórico mockado; saída que excede saldo é rejeitada.                                                                                                | Ligar o front; persistência/transação e controle concorrente dependem do banco.                                                                           |
| RF-037, RF-038, RF-040                              | Criação, mudança de status, responsável, prazo e histórico de saneamento existem em memória, com escopo territorial.                                                                            | Ligar o front e completar encaminhamento/notificações; persistência durável depende do banco.                                                             |
| RF-034                                              | POST de anexo valida nome seguro, extensão compatível com MIME JPEG/PNG/WebP e tamanho declarado até 5 MiB. Registra referência privada simulada em memória, sem bytes.                         | Upload binário com inspeção real do conteúdo, armazenamento privado durável, varredura de arquivo e autorização de download.                              |
| RF-002, RF-001, RF-015                              | Geocodificação/ingestão são demonstrativas; processamento no navegador não valida origem nem qualidade no servidor.                                                                             | Importação validada, relatório de divergências, conferência e registro da origem antes de atualizar território.                                           |
| RF-041, RNF-002, RNF-006, RNF-008, RNF-019, RNF-020 | Há configuração e perfis demonstrativos, sem governança multicliente persistente.                                                                                                               | Plataforma/prefeitura/secretaria/unidade no banco, permissões por escopo, compartilhamento aprovado, auditoria e configuração versionada.                 |

## P2 — contratos, infraestrutura e capacidades futuras

- **Persistência:** implementar schema revisado, migrations e repositórios PostgreSQL/PostGIS. Revisar o DER antes de traduzir entidades em tabelas. Aplicar FKs compostas de prefeitura e RLS; não depender só do filtro na aplicação.
- **Identidade:** provedor real, revogação/renovação de sessão e política para dispositivos pessoais/compartilhados (RNF-017). O login demo com `API_DEMO_MODE=true` é apenas para demonstração.
- **Contrato público:** OpenAPI 3.1 publicado em `api/openapi-v1.json`; cobre os métodos e rotas montados, segurança, filtros de relatórios e DTOs de escrita alinhados aos schemas Zod. A suíte verifica paridade rota/contrato, payloads críticos, permissões e escopos. Permanecem para a fase de API pública: versionamento formal dos DTOs, tipagem mais estrita de todas as respostas, paginação/cursor consistente e limites documentados por operação.
- **Operação:** métricas, logs estruturados sem dados pessoais, backup/restore e retenção; medir disponibilidade e tempo de resposta com carga representativa (RNF-003/011/021).
- **Análise futura:** RF-005/006/007/008/009/010/011/016/017/033 e RNF-012/014 precisam de ingestão auditável, modelos validados, versão da previsão e publicação controlada. Os GETs atuais de mapas, priorização e diagnóstico demonstram formato, não esse fluxo.
- **Integrações externas:** prontuário, CNES, SisPNCD e demais fontes exigem acordos, finalidade, autorização e testes de qualidade; não considerar a presença de uma rota mock como integração real.

## Documentos a reconciliar

1. `api/docs/README.md`: a lista de rotas deve permanecer alinhada com `api/server/app.ts`; o inventário front-end contém a matriz de chamadas por tela.
2. `api/docs/integracao-front-pendencias.md`: revisado em 08/12/2026; separa leituras, escritas realmente conectadas às telas, handlers existentes sem chamada pelo front e limitações de armazenamento em memória.
3. `docs/arquitetura/preview/Vigia_03_Consulta_Web_API.puml`: marcar como arquitetura futura. Mostra FastAPI, Redis, BFF de risco e endpoint `/v1/risk`, enquanto a API executável usa Express.
4. `docs/documento_de_requisitos_mock.md`: evidências atualizadas em 08/12/2026 para refletir a gravação da visita pela API mockada, os fluxos de tela ainda locais e a diferença entre prontidão de interface e persistência real.
5. `docs/arquitetura/banco/modelo_completo.puml` é a fonte única do diagrama; o editor HTML lê este arquivo diretamente. O consolidator antigo foi removido após a eliminação dos recortes `DER/`.

## Próxima etapa: transportar as garantias para persistência

O P0 mockado descrito acima foi concluído e tem testes cobrindo duas
prefeituras, duas unidades, duas secretarias, os seis perfis, consultas por ID,
agregações e escritas representativas. Para produção, ainda é necessário:

1. Persistir secretaria, unidade, vínculo de usuário e concessões de gestor no
   banco revisado.
2. Adicionar FKs compostas que impeçam associar imóvel, visita, usuário e
   atribuição a escopos incompatíveis.
3. Aplicar políticas PostgreSQL RLS como segunda camada de isolamento.
4. Substituir o login de demonstração por identidade confiável e carregar as
   concessões atuais/revogáveis no contexto da requisição.
5. Reexecutar os testes de isolamento sobre os repositórios PostgreSQL, mantendo
   casos negativos e agregações como contratos de regressão.

**Condição para dados reais:** nenhuma consulta ou mutação pode depender apenas
do filtro de um handler; os escopos devem ser impostos pela identidade,
repositórios e banco, com auditoria persistente.
