# Grupos do esboço atual do banco

Este mapa organiza as 48 entidades persistentes do DER principal da primeira versão. Relatórios, cargas externas, previsões e laboratório permanecem fora do escopo atual.

## 1. Contratação e estrutura municipal — 10 entidades

É a raiz do produto multi-plataforma. A plataforma oferece a API, a prefeitura é o contratante e a secretaria define o escopo institucional. Uma prefeitura pode ter várias secretarias.

- `plataforma` — produto consumidor da API e raiz tecnológica do ecossistema.
- `prefeitura` — contratante municipal e raiz do isolamento dos dados.
- `secretaria` — órgão municipal que define o escopo institucional.
- `unidade_organizacional` — departamento ou equipe dentro de uma secretaria.
- `alocacao_usuario` — período em que um usuário está oficialmente alocado em uma secretaria ou unidade.
- `modulo` — capacidade funcional disponível na plataforma.
- `prefeitura_modulo` — módulo habilitado para uma prefeitura.
- `unidade_modulo` — módulo habilitado para uma unidade específica.
- `versao_configuracao_municipal` — versão dos parâmetros configuráveis da prefeitura ou unidade.
- `compartilhamento_autorizado` — permissão controlada entre secretarias.

## 2. Identidade, papéis e permissões — 7 entidades

Representa quem acessa o sistema e o que cada pessoa pode fazer. O vínculo municipal e a concessão de papel são separados da identidade global do usuário.

- `usuario` — identidade global de uma pessoa que acessa o sistema.
- `vinculo_usuario` — vínculo do usuário com uma prefeitura.
- `papel` — função ou perfil de acesso municipal.
- `concessao_papel` — concessão de um papel em determinado escopo.
- `permissao` — ação autorizável na API.
- `papel_permissao` — relação entre papel e permissões.
- `politica_visibilidade` — regra que limita os dados visualizados.

## 3. Geografia, território e imóveis — 9 entidades

Mantém o cadastro municipal de mapas, bairros, setores, quarteirões e imóveis. O imóvel não pertence a um usuário; as atribuições de trabalho são registradas no planejamento.

- `municipio` — referência geográfica oficial, como código IBGE e nome.
- `unidade_territorial` — unidade territorial complementar, como distrito, área ou localidade.
- `bairro` — divisão territorial municipal que agrupa quarteirões.
- `quarteirao` — divisão numerada pertencente a um bairro.
- `versao_unidade_territorial` — versão histórica dos limites territoriais.
- `relacao_unidade_territorial` — relação entre territórios ou versões.
- `imovel` — cadastro estável com referências diretas ao bairro e quarteirão.
- `versao_cadastro_imovel` — versão histórica do endereço e situação.
- `associacao_imovel_territorio` — associação do imóvel a um território.

## 4. Planejamento e distribuição do trabalho — 5 entidades

Organiza ciclos bimestrais, modalidades, ações e a atribuição de quarteirões ou imóveis aos ACEs e demais equipes.

- `modalidade_versao` — versão de uma modalidade de campo.
- `ciclo` — período operacional, geralmente bimestral.
- `planejamento` — plano de atividades e territórios do ciclo.
- `atribuicao` — distribuição de áreas ou imóveis para um agente.
- `item_planejamento` — ação individual dentro do planejamento.

## 5. Execução das visitas de campo — 5 entidades

Registra o expediente do agente, as visitas, suas tentativas e pendências. A sincronização offline pertence ao banco externo do dispositivo. As datas das tentativas ficam na própria ficha da visita.

- `expediente` — registro diário das atividades de um usuário, como trabalho de campo ou digitação.
- `visita` — ficha do imóvel e histórico de tentativas realizadas pelo ACE.
- `pendencia_campo` — retorno necessário por recusa ou ausência.
- `anexo` — foto ou arquivo associado à operação.
- `ocorrencia` — risco ou situação sanitária registrada em campo.

## 6. Depósitos, tratamentos e controle vetorial — 7 entidades

Detalha depósitos observados, ações feitas no imóvel e produtos aplicados, incluindo carga e alvo do tratamento.

- `observacao_deposito` — contagens inteiras dos depósitos encontrados por tipo A1, A2, B, C, D1, D2 e E, além das condições da inspeção.
- `catalogo_acoes_controle` — opções de ações que podem ser realizadas pelo agente.
- `registro_acao_controle` — ação de controle efetivamente executada em uma visita.
- `alvo_controle` — imóvel ou depósito que recebeu a intervenção.
- `produto_insumo` — cadastro de produtos aplicáveis e seus saldos de estoque.
- `carga_produto` — lote ou carga preparada de produto.
- `aplicacao_produto` — uso do produto em uma ação de campo.

## Laboratório em standby

O fluxo laboratorial foi retirado do DER principal da primeira versão enquanto seus processos de coleta, custódia, análise e interoperabilidade não forem validados. O modelo foi preservado em [modelo_laboratorio_standby.puml](modelo_laboratorio_standby.puml), incluindo as entidades, relações e decisões pendentes. Ele não participa da geração atual de interfaces de domínio ou schema.

## 7. Ocorrências, tarefas e tratativas — 5 entidades

Permite registrar risco ambiental, encaminhar para a secretaria responsável e acompanhar prazo, eventos e resolução.

- `tarefa` — atividade atribuída para tratar uma ocorrência.
- `evento_tarefa` — mudança de estado ou evento da tarefa.
- `encaminhamento_ocorrencia` — envio da ocorrência à área responsável.
- `evento_tratativa` — histórico das ações de resolução.
- `decisao_gerencial` — decisão registrada pela gestão.

## Como usar esta divisão

Para a primeira migration, o núcleo recomendado é composto pelos grupos 1 a 5: contratação, acesso, território, planejamento e visitas. O grupo 6 cobre tratamentos e controle vetorial. Relatórios são consultas parametrizadas sobre esses registros e impressos sem persistência documental. O grupo 7 apoia a operação administrativa. Laboratório permanece em standby até validação do fluxo.

O [modelo_completo.puml](modelo_completo.puml) é a fonte das entidades, atributos e relações. Este documento oferece apenas uma visão agrupada para planejar migrations; o editor HTML lê diretamente o PUML.
