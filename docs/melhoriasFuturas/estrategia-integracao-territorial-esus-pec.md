# Estratégia de integração territorial do VIGIA+ com e-SUS APS PEC

> **Status:** proposta arquitetural para descoberta e priorização. Nenhum conector descrito aqui está implementado ou homologado. As decisões de implantação dependem da versão instalada, da Secretaria Municipal de Saúde (SMS), da equipe de TI responsável pelo PEC e da avaliação de privacidade e segurança.
>
> **Terminologia:** “espelho” significa uma projeção territorial de leitura no VIGIA+, não replicação integral do PEC. “Autônomo” e “híbrido” são modos de governança propostos por município, não modos nativos do e-SUS APS.

## 1. Contexto e premissas: e-SUS APS PEC e VIGIA+

### 1.1 O que pode ser afirmado sobre a implantação do PEC

O e-SUS APS é uma estratégia e um conjunto de sistemas do Ministério da Saúde para apoiar a gestão da Atenção Primária. O PEC é instalado sob responsabilidade do município, pode funcionar em infraestrutura local ou centralizada e usa PostgreSQL nas configurações documentadas pelo Ministério. A documentação de instalação também mostra distribuição em instalador Java. O e-SUS Território permite registrar cadastros e visitas no território e sincronizá-los com a instalação do e-SUS APS.

Não há, nas fontes públicas consultadas, um contrato técnico oficial que permita assumir como estável para integrações externas a implementação interna completa do PEC, nomes de todas as tabelas, framework de interface, endpoints internos do e-SUS Território ou um identificador físico permanente chamado `co_unico_domicilio`. Referências a Java, Spring, Hibernate/JPA, GWT ou migração gradual para React/TypeScript podem descrever componentes ou versões específicas, mas não são premissa deste projeto sem confirmação oficial da versão instalada. A proposta abaixo trata esses detalhes como **não contratuais**.

O app e-SUS Território foi concebido para apoiar trabalho territorial, incluindo coleta e posterior sincronização. O PEC também consolida registros produzidos pelo próprio sistema, pelo CDS, pelo app e por importações de sistemas próprios. O alcance e o fluxo exatos variam conforme versão, modalidade de instalação, conexão e configuração municipal.

### 1.2 Integração, LEDI e limites dos dados de saúde

O LEDI APS define modelos de informação e regras de transporte para sistemas próprios enviarem registros aceitos pelo e-SUS APS. No transporte Apache Thrift, o documento oficial descreve uma camada `DadoTransporte` serializada com `TBinaryProtocol`, arquivos `.esus` e pacotes ZIP. A FAQ do Ministério esclarece que o envio da produção do e-SUS APS para sistemas externos não é disponibilizado por esse fluxo: o transporte documentado é de sistema próprio para e-SUS APS.

Portanto:

- LEDI/Thrift é uma possibilidade de **entrada** no PEC para modelos suportados, após implementar o contrato oficial e validar rejeições e homologação com o município.
- Um arquivo `.zip` pode agrupar arquivos de transporte; a extensão, o UUID, o cabeçalho, a versão do modelo e a serialização precisam seguir o LEDI vigente. Não se deve construir esses arquivos a partir de uma ficha VIGIA+ sem mapeamento campo a campo e validação.
- LEDI não é mecanismo de leitura territorial do banco do PEC nem exportação oficial PEC → VIGIA+.
- RNDS é uma infraestrutura distinta de interoperabilidade em saúde; o guia atual de integração especifica serviços e modelos em HL7 FHIR R4. A sua existência não constitui autorização ou endpoint genérico para consultar cadastro territorial do PEC.
- O VIGIA+ deve coletar somente atributos necessários à vigilância vetorial. Dados clínicos, CNS, CPF, nomes de moradores, condições de saúde, prontuários e conteúdo clínico ficam fora do conector territorial proposto.

O PEC registra fichas de visita domiciliar e territorial que podem incluir controle ambiental/vetorial. O VIGIA+ tem escopo operacional especializado adicional: depósitos e tratamentos, lotes de larvicidas/adulticidas, armadilhas/ovitrampas, índices LIRAa/LIA e custódia laboratorial. O fato de existir um campo de controle vetorial na ficha do PEC não substitui os fluxos e controles especializados do VIGIA+.

### 1.3 Por que não escrever diretamente no PostgreSQL do PEC

Escrita fora dos mecanismos oficialmente documentados pode contornar validações, trilhas de auditoria, regras de domínio, filas de processamento, sincronização e migração do produto. Pode corromper relacionamentos ou dificultar atualização e suporte pelo Ministério. A recomendação é **não executar INSERT/UPDATE/DELETE** nas bases do PEC, nem mesmo por um usuário “de integração”.

Leitura direta também não é automaticamente uma interface suportada. Se adotada como exceção de arquitetura municipal, deve ser formalmente autorizada, isolada, somente leitura, monitorada e validada a cada atualização do PEC. Preferir documentação oficial de integração e exportações autorizadas quando elas atenderem ao caso de uso.

## 2. Modelo agnóstico: uma entidade territorial canônica

### 2.1 Identidade e propriedade dos dados

Visitas, depósitos inspecionados, amostras laboratoriais e situação do imóvel por ciclo devem referenciar a chave canônica do VIGIA+ (`imovel.id`). Não usar `co_seq_domicilio`, matrícula de IPTU ou código de uma planilha como chave primária de negócio: esses valores podem ser locais, sequenciais, reutilizados ou mudar com migrações.

O modelo externo guarda referências de origem em uma relação opcional. Um município pode ter mais de uma origem para a mesma entidade, e uma origem pode precisar ser reconciliada com mais de um registro VIGIA+ em casos de duplicidade. A unicidade de `(sistema_origem, id_externo)` deve ser municipalizada no modelo real para impedir colisão entre prefeituras.

### 2.2 DDL conceitual

O exemplo é **conceitual**, não uma migration e não uma descrição do schema Prisma atual. Tipos, constraints, índices, histórico e regras de exclusão devem ser revisados antes de implementação.

```sql
CREATE TABLE imovel (
  id UUID PRIMARY KEY,
  municipality_id TEXT NOT NULL,
  bairro_id UUID,
  endereco_resumo TEXT NOT NULL,
  numero TEXT,
  micro_area TEXT,
  tipo_imovel TEXT NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  origem_principal TEXT NOT NULL CHECK (
    origem_principal IN ('ESUS_PEC', 'CNEFE_IBGE', 'PLANILHA_RG', 'CAMPO')
  ),
  status_conferencia TEXT NOT NULL CHECK (
    status_conferencia IN ('PRELIMINAR', 'PENDENTE_REVISAO', 'VALIDADO')
  ),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE imovel_vinculo_externo (
  municipality_id TEXT NOT NULL,
  imovel_id UUID NOT NULL REFERENCES imovel(id),
  sistema_origem TEXT NOT NULL CHECK (
    sistema_origem IN ('ESUS_PEC', 'CNEFE_IBGE', 'IPTU', 'SISTEMA_TERCEIRO')
  ),
  id_externo TEXT NOT NULL,
  atualizado_em TIMESTAMPTZ,
  valido_desde TIMESTAMPTZ NOT NULL DEFAULT now(),
  valido_ate TIMESTAMPTZ,
  PRIMARY KEY (municipality_id, sistema_origem, id_externo)
);
```

No PEC, UUIDs de fichas representam registros/modelos e podem ter relações de origem/atualização. Não presumir que o UUID da ficha seja identidade imutável do imóvel ao longo de todas as versões. O conector deverá verificar no contrato da versão instalada qual campo representa identidade do domicílio e como atualizações e desativações são relacionadas. `co_unico_domicilio` é um nome ilustrativo a confirmar, não um campo aqui afirmado como existente.

### 2.3 Modos de propriedade territorial por município

| Modo         | Fonte dona do endereço                                 | Papel do VIGIA+                                           | Edição territorial no VIGIA+                                               |
| ------------ | ------------------------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------------------------- |
| **Autônomo** | VIGIA+ ou carga municipal autorizada                   | Mantém cadastro canônico, histórico e operação            | Permitida por perfis e trilha de auditoria                                 |
| **Híbrido**  | Definido por atributo/campo e contrato com cada origem | Mantém projeção canônica e vínculos de uma ou mais fontes | Permitida apenas nos campos sob responsabilidade municipal/VIGIA+          |
| **Espelho**  | PEC (apenas para os atributos acordados)               | Mantém cache mínimo de leitura e vínculos canônicos       | Bloqueada para campos cujo dono é PEC; alterações são solicitadas à origem |

“Espelho” não significa que o PEC contém os dados específicos de vigilância vetorial, nem que o VIGIA+ substitui a origem cadastral. As responsabilidades por campo e os conflitos de atualização precisam ser configurados e documentados por prefeitura.

## 3. Possibilidade A — município com e-SUS APS PEC (modo Espelho)

### 3.1 Interface de integração

Não automatizar as rotas HTTP internas utilizadas pelo app e-SUS Território. Elas não são, pelas fontes consultadas, uma API pública contratada para sistemas externos e podem depender de autenticação, sincronização e estrutura interna versionada.

Alternativas em ordem de preferência:

1. **Exportação ou contrato oficial disponibilizado pelo Ministério** que cubra os campos territoriais necessários, se existir para a versão e finalidade do município.
2. **Leitura restrita de banco**, como integração municipal excepcional, após aprovação escrita da TI/SMS, análise de segurança e validação técnica da versão. Não presumir suporte oficial ou estabilidade.
3. **Carga assistida periódica** a partir de relatório/arquivo que o município possa produzir sem dados de moradores, quando leitura direta não for autorizada.

### 3.2 VIEW mínima e usuário de leitura

Se a leitura da base for aprovada, um administrador da instalação deve criar uma VIEW projetando somente o mínimo territorial: identificador externo aprovado, atributos de localização, tipo do imóvel, microárea, coordenadas e situação cadastral que tenham finalidade definida. O usuário técnico recebe `CONNECT` e `SELECT` apenas nessa VIEW, sem acesso às tabelas-base, `tb_cidadao`, famílias, fichas clínicas ou outras views.

**Importante:** o exemplo abaixo é pseudocódigo executável apenas depois de substituir os nomes marcados. Os nomes físicos de schemas, tabelas, colunas, funções de normalização e critérios de versão devem ser validados contra a documentação e o schema da instalação municipal. Não executar sem revisão do DBA do PEC.

```sql
-- ILUSTRATIVO: nomes de schema/tabela/colunas NÃO são contrato do PEC.
-- Validar na versão instalada e selecionar um identificador de domicílio
-- cuja semântica de estabilidade tenha sido confirmada com a documentação.
CREATE VIEW integracao_vigia.vw_vigia_territorio_imoveis AS
SELECT
  d.<uuid_estavel_validado>       AS id_externo,
  d.<codigo_bairro_validado>      AS bairro_codigo,
  d.<logradouro_validado>         AS logradouro,
  d.<numero_validado>             AS numero,
  d.<complemento_validado>        AS complemento,
  d.<micro_area_validada>         AS micro_area,
  d.<tipo_imovel_validado>        AS tipo_imovel,
  d.<latitude_validada>           AS latitude,
  d.<longitude_validada>          AS longitude,
  d.<data_atualizacao_validada>   AS atualizado_em,
  d.<situacao_ativa_validada>     AS ativo
FROM <schema_pec>.<tabela_cadastro_domiciliar_validada> d
WHERE d.<criterio_vigente_validado> = TRUE;

REVOKE ALL ON SCHEMA <schema_pec> FROM vigia_territorio_ro;
GRANT CONNECT ON DATABASE <banco_pec> TO vigia_territorio_ro;
GRANT USAGE ON SCHEMA integracao_vigia TO vigia_territorio_ro;
GRANT SELECT ON integracao_vigia.vw_vigia_territorio_imoveis
  TO vigia_territorio_ro;
```

Na prática, a view pode exigir funções auxiliares ou uma tabela de staging controlada pelo DBA. A garantia precisa ser verificada com `has_table_privilege`/`has_schema_privilege` (ou equivalente), incluindo prova negativa de acesso às tabelas pessoais. Não conceder privilégios amplos em schema nem herdar papel de aplicação do PEC.

Um `co_seq_*` pode aparecer em documentação do Data Warehouse como identificador sequencial de fato. Isso não o torna identidade externa durável. Preferir uma chave de origem imutável documentada; quando o PEC não disponibilizar uma chave estável de imóvel, guardar a referência do registro/ficha e a relação de origem disponível, com estratégia de reconciliação e versionamento, em vez de inventar estabilidade.

### 3.3 Topologias

**PEC local na SMS/UBS.** Um agente conector (`vigia-pec-connector`, proposta futura) roda dentro da rede controlada, abre conexão de leitura com credencial própria, consulta a VIEW por cursor incremental e envia lotes assinados ao VIGIA+ por canal TLS autenticado. O agente deve ter fila local durável, backoff, checkpoint transacional, observabilidade sem PII e comando seguro de pausa. Não expor PostgreSQL do PEC à internet. Uma VPN site-to-site ou túnel administrado pode conectar o agente ao VIGIA+ sem abrir a porta do banco.

**PEC centralizado/nuvem.** Preferir agente dentro da rede que alcança a instância. Se a política municipal permitir, usar VPN/TLS privado com lista de origens, firewall, credencial restrita e rotação. Alternativamente, um job da TI municipal exporta a projeção mínima e a entrega ao conector. “Nuvem” não remove a necessidade de autorização, segregação e auditoria da Secretaria.

O endpoint `POST /v1/:municipalityId/territorios/sincronizar-pec` é **proposto** e não deve ser tratado como rota existente. Seu contrato futuro deve definir autenticação de máquina, lote, idempotência, cursores, validação por município, tombstones/inativação, conflitos, reprocessamento, limites, resposta por registro e auditoria.

### 3.4 Cache mínimo, edição e retorno

O VIGIA+ precisa manter uma projeção operacional pequena (endereço, localização, referência externa, status e atribuição permitida) para latência, trabalho offline e continuidade quando a rede da unidade ou da SMS cair. A projeção deve registrar `source_updated_at`, `synced_at`, versão do mapeamento e estado de sincronização para exibir frescor e alertar defasagem. Sem conectividade, visitas ficam associadas ao UUID canônico VIGIA+ e são sincronizadas depois; nunca dependem de consultar o PEC no momento do atendimento.

No modo Espelho, impedir edição cadastral direta dos campos de propriedade PEC. O ACE ou gestor abre solicitação de correção com evidência e encaminha para a origem. Campos específicos de controle vetorial continuam sob governança VIGIA+ se não pertencerem ao cadastro do PEC.

**Retorno de visitas:** só considerar envio de fichas de visita compatíveis com MIVDT/LEDI após mapear o conteúdo, regras de profissional/lotação, identificadores, proveniência e efeitos de duplicidade. O PEC recebe dados de sistemas próprios pela importação suportada; o caminho não é “escrever no banco”. Essa carga alimenta o fluxo PEC/SISAB sujeito às regras vigentes, mas não é retorno genérico do banco do PEC para VIGIA+. Escopo de exportação deve ser fase opcional, avaliada com o município e o Ministério.

## 4. Possibilidade B — município sem PEC (Autônomo/Híbrido)

| Situação municipal                  | Estratégia inicial                                                                                          | Modo sugerido | Condições                                                                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Sem cadastro territorial digital    | Importar CNEFE compatível e validar em campo; completar lacunas com carga municipal                         | Autônomo      | CNEFE 2022 tem endereços, coordenadas e espécie, mas é referência censitária, não cadastro vivo nem denominador epidemiológico pronto |
| Planilha/RG, SISPNCD legado ou IPTU | Importação guiada CSV/Excel/GeoJSON com mapeamento, prévia, detecção de duplicatas e relatório de rejeições | Autônomo      | Município confirma fonte dona, uso permitido, data, qualidade e responsável pelas correções                                           |
| Prontuário terceirizado ou CDS      | Adaptador de arquivo/API contratada, com mapeamento e vínculo externo versionado                            | Híbrido       | Contrato, documentação, autorização do fornecedor e governança de identidade por campo                                                |
| PEC implantado                      | Integração de leitura restrita descrita na seção 3                                                          | Espelho       | Validar versão, schema e aprovação institucional antes de conectar                                                                    |

O CNEFE 2022 foi divulgado pelo IBGE com coordenadas geográficas dos endereços coletados e classificação por espécie. A periodicidade de divulgação é eventual e a base representa a coleta censitária; não se deve prometer atualização frequente, cobertura de endereços surgidos depois do censo nem equivalência automática com imóveis operacionais de vigilância. Em cada município, validar licença/termos de uso, recorte, atualidade e adequação da finalidade.

### 4.1 Importação assistida

O pipeline deve manter o arquivo original imutável com hash, origem, versão do schema e registro de quem enviou; validar colunas, encoding, coordenadas e município; normalizar endereços sem apagar a forma original; apresentar prévia e contagem de inclusão/atualização/ambiguidade/rejeição; e exigir aprovação para aplicar. Imports precisam ser idempotentes e reexecutáveis. A importação nunca deve associar pessoas, CNS ou CPF ao imóvel apenas porque esses dados vieram em uma planilha.

O adaptador de CNEFE deve mapear o código/identificador do produto IBGE disponível na edição usada. Se não existir chave adequada na distribuição municipal, gerar um vínculo externo reproduzível com versão do arquivo, setor e chave de linha definida pelo contrato, sem apresentar essa chave técnica como ID universal permanente.

### 4.2 “Nascer em Campo” e fila de conferência

1. O ACE registra “Novo imóvel não listado” offline, captura coordenada com precisão/fonte, endereço ou referência, tipo e UUID local; a visita fica associada ao UUID na mesma unidade de sincronização.
2. O sistema valida o município, deduplica tentativamente por proximidade e endereço, e marca o cadastro `PENDENTE_REVISAO`. A semelhança gera sugestão, nunca mescla automática destrutiva.
3. O gestor revisa a fila territorial existente em `/conferencia-territorial` (`components/gestao/territory-review.tsx` foi localizado no repositório). Pode aprovar, corrigir ou mesclar, vendo evidência, vínculos e impacto nos denominadores.
4. A mesclagem mantém um alias do ID absorvido, reatribui referências operacionais por transação e registra ator, motivo e IDs; o histórico de visitas, depósitos e amostras não é apagado nem reescrito sem trilha.
5. No saneamento do ciclo, imóvel demolido, fundido, fora do território ou terreno baldio recebe estado e validade temporal explícitos. A regra de denominador LIRAa/LIA deve ser especificada pela metodologia vigente; não inferir exclusão apenas pelo status cadastral.

## 5. Possibilidade C — transição de sem PEC para com PEC

1. **Congelar sem apagar:** manter UUID VIGIA+, visitas, depósitos, amostras, situação por ciclo e arquivo de origem. A implantação do PEC não troca chaves operacionais nem reescreve histórico.
2. **Preparar inventário:** importar projeção PEC em staging e mapear colunas da versão municipal. Anotar origem, data de extração, unidade, versão do PEC e critérios de ativos/inativos.
3. **Gerar candidatos de pareamento:** usar endereço normalizado, bairro/setor, microárea e distância geográfica com tolerâncias configuráveis. Coordenadas sozinhas e endereço sozinho não comprovam identidade. Nunca usar dado clínico ou identidade do morador como chave de matching.
4. **Aprovar vínculo:** pareamento inequívoco pode ser sugerido para confirmação; candidatos ambíguos, imóveis sem coordenada ou duplicados seguem para revisão humana. Registrar pontuação, regras, decisão, autor e data.
5. **Criar vínculos externos:** gravar o identificador estável que a instalação documentar para o domicílio; quando a versão só expõe IDs de ficha/linhagem, preservar essa semântica no vínculo, inclusive atualizações e tombstones. Não elevar `co_seq_domicilio` a chave de negócio.
6. **Executar modo sombra:** sincronizar e comparar contagens, geometrias, pendências e amostras por bairros sem bloquear edição nem trocar a origem operacional. Investigar diferenças e calibrar cursor, duplicidades e tratamento de inativos.
7. **Virar a governança:** mudar a configuração municipal para Espelho por feature flag versionada, registrar aprovador e janela de reversão, tornar somente leitura os atributos cuja fonte passa a ser PEC e manter VIGIA+ como dono das operações de vigilância.
8. **Rollback sem perda:** voltar a Autônomo/Híbrido interrompe importação e restaura permissão de edição dos campos definidos; não excluir vínculos PEC nem eventos recebidos. Reprocessamento posterior precisa ser idempotente.

## 6. Encaixe na arquitetura hexagonal atual do VIGIA+

### 6.1 Estrutura verificada

No repositório, `api/modules/territorios/application/property-repository.ts` define a porta `PropertyRepository` (`list` e `findById` assíncronos), e os casos de uso `ListPropertiesUseCase` / `GetPropertyUseCase` a consomem. `api/modules/territorios/adapters/mock/mock-property-repository.ts` implementa a porta existente sobre a base mock.

Também existem `api/modules/territorios/application/territory-reader.ts` e `api/modules/territorios/adapters/mock/relational-territory-reader.ts`. A porta `TerritoryReader` é síncrona no contrato atual (`list`/`get` retornam valor diretamente) e **não está atualmente ligada** ao objeto de dependências de `createInMemoryDependencies` em `api/hosts/hybrid-composition.ts`. Antes de uma integração territorial completa, a equipe precisa decidir se essa leitura torna-se assíncrona e como passa a ser parte do grafo de dependências, em vez de documentá-la como se já fosse selecionada por município.

`api/hosts/hybrid-composition.ts` tem um mecanismo real de `ModuleDriver`/`composeHybridDependencies`: drivers substituem portas permitidas por módulo, e para `TERRITORIOS` a porta registrada hoje é `properties`. A configuração lida pelos modos do módulo é `mock`/`real`; não há ainda seleção de múltiplos adaptadores por prefeitura nem política Autônomo/Híbrido/Espelho nesse composition root.

### 6.2 Evolução proposta sem vazar detalhes externos

- `EsusPecPropertyRepository` implementaria a porta `PropertyRepository`, consultando staging/cache territorial local; não deve conectar cada request web ao PostgreSQL do PEC.
- `CnefeImportAdapter` e `MunicipalFileImportAdapter` alimentariam uma porta de ingestão/importação futura, distinta da leitura online. Não forçar arquivos em `PropertyRepository` nem misturar parsing e persistência nos handlers HTTP.
- Adaptadores de terceiros implementariam portas próprias ou uma tradução para o modelo canônico, mantendo o sistema de origem e a versão do mapeamento nos vínculos.
- `TerritoryReader` pode receber adaptadores PEC/importados após revisar seu contrato. Se houver leituras de rede, cache, erros de sincronização ou cursores, evoluir a porta para operações assíncronas e explícitas.
- A seleção por prefeitura exige novo resolver/configuration port consultado na composição. O `ModuleDriver` atual seleciona modo por **módulo**, portanto não implementa sozinho os três modos por tenant. Evitar criar um driver global com mistura de prefeituras; resolver o adapter por `municipalityId` com allowlist de origem, credenciais fora do request e testes de isolamento.
- Rotas HTTP permanecem finas: autenticação/autorização, validação, invocação de caso de uso e resposta. Sincronização em lote, deduplicação, matching e auditoria ficam em application/domain e adapters apropriados.

```mermaid
flowchart LR
  subgraph Fonte
    PEC[PEC: projeção autorizada somente leitura]
    CAD[CNEFE / CSV / GeoJSON municipal]
    TER[Prontuário terceiro / CDS]
  end
  PEC --> EP[EsusPecPropertyRepository / staging]
  CAD --> IMP[Importadores validados]
  TER --> ADP[Adaptador do sistema terceiro]
  EP --> MAP[Mapeamento e reconciliação]
  IMP --> MAP
  ADP --> MAP
  MAP --> CAN[Imóvel canônico VIGIA+ · imovel.id]
  CAN --> PORT[PropertyRepository / casos de uso territoriais]
  PORT --> OPS[Visitas · ciclos · depósitos · laboratório · relatórios]
```

O diagrama mostra arquitetura futura. O repository atual é mockado e `TerritoryReader` ainda não é selecionado no composition root. Não existe aqui `EsusPecPropertyRepository`, ingestão de CNEFE nem endpoint de sincronização.

## 7. Comparativo, riscos, LGPD e roadmap

### 7.1 Comparativo técnico

| Estratégia                   | Esforço inicial | Dependência da TI municipal |                                    Risco de atualização | Privacidade/LGPD                                         | Offline                               | Atualização cadastral                             |
| ---------------------------- | --------------: | --------------------------: | ------------------------------------------------------: | -------------------------------------------------------- | ------------------------------------- | ------------------------------------------------- |
| CNEFE + conferência de campo |     Baixo/médio |                       Baixa |         Baixo no importador; risco de defasagem do dado | Menor se importar só atributos de endereço e localização | Boa após carga local                  | Campo e novas cargas autorizadas                  |
| CSV/Excel/GeoJSON municipal  |           Médio |                       Média |           Baixo/médio conforme estabilidade da planilha | Controlável por schema mínimo e revisão de arquivo       | Boa após carga                        | Depende do responsável e frequência de exportação |
| PEC por VIEW/connector       |            Alto |                        Alta | Médio/alto: schema e política da instalação podem mudar | Boa somente com projeção mínima e segregação testada     | Boa se cache local estiver atualizado | Automática por delta após conectividade           |
| API/arquivo de terceiro      |      Médio/alto |     Média/alta e fornecedor |                   Médio/alto conforme contrato e versão | Depende do contrato, base legal e minimização            | Boa com staging                       | Conforme SLA do fornecedor                        |

### 7.2 Riscos e mitigação

| Risco                                             | Mitigação operacional/técnica                                                                                                                                        |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema do PEC muda após atualização               | Versionar mapeamento; validar VIEW em staging a cada atualização; contrato de compatibilidade e alerta quando cursor não avança; rollback do conector                |
| SMS ou UBS fica sem conectividade                 | Cache local mínimo, fila durável, cursor confirmado após ingestão idempotente, retentativas com backoff e indicador visível de frescor                               |
| Cadastro duplicado criado em campo                | Sugestão de candidatos e revisão humana; idempotência por UUID local; não fundir automaticamente só por distância ou texto                                           |
| Denominador de cobertura/LIRAa/LIA diverge        | Definir regras com vigilância e metodologia; manter histórico de status por ciclo; relatório de inclusão/exclusão e reconciliação antes de fechar ciclo              |
| Exposição acidental de morador/dados clínicos     | VIEW sem tabelas pessoais, lista de colunas permitidas, prova negativa de privilégios, criptografia em trânsito, segredo em vault, logs sem payload e avaliação LGPD |
| Arquivo municipal contém dados além do necessário | Contrato de schema allowlist, quarentena, minimização antes da persistência, retenção curta do original e controle de acesso                                         |
| Reenvio duplica cadastro/visita                   | Idempotency key, lote/cursor transacional, constraint municipal e trilha de eventos                                                                                  |
| Transição PEC cria divergência de dono            | Modo sombra, política por atributo, janela de corte e rollback ensaiado; VIGIA+ mantém IDs e histórico próprios                                                      |

LGPD: município e fornecedores devem definir controlador/operador, finalidade, base legal, compartilhamento, retenção, atendimento a titulares e resposta a incidentes. Endereços e coordenadas vinculáveis a domicílios podem constituir dado pessoal dependendo do contexto; “não trazer nomes” não elimina análise de risco. Não enviar dados de morador ou clínicos ao VIGIA+ para resolver matching territorial.

### 7.3 Roadmap priorizado

1. **Fase 1 — base universal:** importar CNEFE/IBGE e CSV/Excel/GeoJSON municipal, com mapeamento versionado, prévia, validação de município, duplicatas e relatório de qualidade. Não ativar ingestão automática até validar amostra com ACE/gestor.
2. **Fase 2 — operação viva:** cadastrar imóvel offline, UUID local, fila de conferência, aprovação/mesclagem auditada e saneamento de denominadores por ciclo.
3. **Fase 3 — integrações externas:** formalizar contrato e resolver por município; construir staging e `EsusPecPropertyRepository` somente leitura; implantar `vigia-pec-connector`; adicionar adaptadores de terceiros contratados. Começar em modo sombra.
4. **Fase 4 — retorno opcional:** avaliar MIVDT/LEDI e fluxo oficial de importação no PEC. Fazer validação de conformidade e piloto municipal; não prometer transmissão PEC→VIGIA+ ou SISAB sem mecanismo/documento específico.

### 7.4 Checklist de onboarding municipal

- [ ] Identificar sistema territorial atual, sistema dono por atributo, uso de PEC/CDS/terceiro e responsável da SMS.
- [ ] Registrar modalidade de implantação do PEC, versão exata, ambiente (UBS/SMS/datacenter/nuvem), responsável técnico e janela de atualização.
- [ ] Obter documentação/exportação oficial correspondente à versão; validar schema e identificador de imóvel sem assumir nome de tabela ou coluna.
- [ ] Aprovar finalidade, minimização, base legal, compartilhamento, retenção, contrato operador/controlador e análise de impacto/risco com encarregado/DPO e TI.
- [ ] Definir Autônomo/Híbrido/Espelho, fonte dona por atributo, resolução de conflito, edição permitida e rotina de correção cadastral.
- [ ] Se PEC por leitura: aprovar acesso formal, VIEW mínima, usuário exclusivo, grants testados, firewall/VPN/TLS, segredo rotacionável, logs e plano de revogação.
- [ ] Preparar carga piloto de um bairro, preservar arquivo/hash, medir rejeições e comparar amostra com ACE e gestor.
- [ ] Validar coordenadas, microáreas, imóveis fora da área, duplicatas, terrenos e regras do denominador epidemiológico.
- [ ] Testar operação offline, reenvio idempotente, cursor, retomada após queda e defasagem exibida.
- [ ] Aprovar critérios de corte e rollback, responsáveis e janela de mudança antes de habilitar modo Espelho.
- [ ] Medir qualidade e latência por 30 dias; revisar acessos, logs, privilégios e itens pendentes após o piloto.

## Fontes e pontos de validação

Fontes oficiais consultadas em 17/12/2026. A documentação específica da versão instalada e as orientações vigentes do Ministério/SMS prevalecem sobre exemplos deste documento.

- [Ministério da Saúde — e-SUS APS](https://sisaps.saude.gov.br/esus/): estratégia, downloads e documentação vigente.
- [Ministério da Saúde — Manual de instalação do PEC](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/PEC/PEC_02_instalacao/): instalação, opções de banco e ambiente.
- [Ministério da Saúde — Implantação e arquitetura descentralizada](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/PEC/PEC_01_implantacao/): implantação em UBS e contexto de conectividade.
- [Ministério da Saúde — Manual e-SUS Território, visita domiciliar e territorial](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/TERRITORIO/territorio_04/): registro de visita a imóvel e controle ambiental/vetorial.
- [Ministério da Saúde — Ficha de Visita Domiciliar e Territorial](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/CDS/CDS_07/): finalidade e campos da ficha.
- [Integração e-SUS APS — documentação LEDI](https://integracao.esusaps.bridge.ufsc.tech/): modelos, regras e transporte; validar versão de referência no início do projeto.
- [Ministério da Saúde — FAQ e-SUS APS sobre Thrift e importação](https://sisaps.saude.gov.br/esus/): formato, serialização e direção de integração.
- [Ministério da Saúde — FAQ sobre sistemas próprios e SISAB](https://www.gov.br/saude/pt-br/composicao/saps/acoes-interprofissionais/emulti/faq/orientacoes-sobre-relatorios-para-monitoramento-da-emulti-no-e-gestor-aps/meu-municipio-possui-um-sistema): envio de registros via Thrift e regras de validação.
- [Ministério da Saúde — Guia de Implementação da RNDS](https://fhir.saude.gov.br/pt-BR/index.html): credenciamento, serviços e modelos usando FHIR R4.
- [IBGE — Cadastro Nacional de Endereços para Fins Estatísticos](https://www.ibge.gov.br/estatisticas/sociais/populacao/38734-cadastro-nacional-de-enderecos-para-finsestatisticos.html): variáveis, coordenadas do Censo 2022 e notas técnicas.
- [IBGE — arquivos GeoJSON CNEFE 2022](https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/Arquivos_CNEFE/GeoJSON/): distribuição de arquivos e dicionário.
