# Laboratório: rastreabilidade e interoperabilidade em aberto

**Status:** estudo e decisão em aberto. Este documento registra uma direção arquitetural para validação; não afirma que o VIGIA+ já esteja integrado ao PEC, ao e-SUS APS ou à RNDS.

## Objetivo

Manter a amostra coletada, sua origem, os eventos de custódia e o resultado laboratorial rastreáveis entre os sistemas autorizados. A integração deve evitar cadastros duplicados e permitir identificar quando os dados do VIGIA+ e de um sistema externo divergem.

## Direção arquitetural em avaliação

A proposta inicial é manter uma API do VIGIA+ com um **módulo laboratorial delimitado**, contratos próprios e permissões específicas. O módulo pode ser ofertado separadamente e, se escala, operação ou contratação justificarem, extraído para um serviço implantável à parte. A extração não deve criar duas fontes independentes para a mesma amostra.

Os adaptadores para PEC/e-SUS APS, RNDS ou outros sistemas devem ficar separados das regras do módulo laboratorial. Eles traduzem os contratos externos e registram envio, resposta, erros e tentativas; não devem alterar silenciosamente os dados laboratoriais originais.

Essa é uma recomendação inicial, ainda sujeita a validação técnica e comercial. Não está decidido se o módulo será implantado no mesmo processo, em serviço separado ou comercializado como produto independente.

## Identidade e rastreabilidade propostas

Cada amostra deve receber um identificador estável no VIGIA+ e manter seu vínculo com a visita, o imóvel ou ponto de coleta, o agente coletor e a data e hora da coleta. O recipiente usado para acondicionamento deve ter identificação rastreável quando o protocolo exigir.

O histórico deve registrar cada evento relevante, como coleta, envio, recebimento, rejeição, início e conclusão da análise, com data e hora, responsável, unidade executora e justificativa quando aplicável. O resultado deve referenciar a mesma amostra. Correções devem preservar o resultado anterior e indicar qual versão o substituiu.

Para cada sistema externo, guardar uma referência própria vinculada ao identificador interno, junto com o sistema de origem/destino, versão do contrato, estado da sincronização e data da última resposta. A referência externa não substitui o ID da amostra no VIGIA+.

O fluxo precisa tratar reenvio idempotente, duplicidade, rejeição, correção e indisponibilidade. Uma resposta de sucesso de transporte não deve ser interpretada como aceite funcional do registro externo.

## PEC e e-SUS APS: limites a confirmar

A documentação oficial descreve integração de sistemas próprios/terceiros com o e-SUS APS por layouts Thrift ou XML. Ela informa que o fluxo de transmissão é do sistema próprio para o e-SUS APS, e destaca UUIDs únicos e logs de UUID para verificar inconsistências e duplicidades. Isso não comprova que campos de amostras entomológicas ou resultados laboratoriais possam ser importados como fichas do PEC; o mapeamento precisa ser confirmado para o tipo de registro e a versão efetivamente usados pelo município. [Portal oficial de integração do e-SUS APS](https://sisaps.saude.gov.br/esus/).

Portanto, “manter o mesmo dado no PEC/e-SUS e no VIGIA+” deve significar **reconciliação explícita por identificadores e contratos suportados**, não acesso direto ao banco do PEC nem cópia irrestrita de dados. Também é necessário confirmar se o dado laboratorial pertence ao escopo do e-SUS APS ou a outro sistema municipal/estadual de vigilância.

## RNDS: possibilidade, não integração presumida

O guia da RNDS descreve interoperabilidade por serviços REST com FHIR R4. O acesso requer credenciamento, homologação e autorização. As fontes consultadas não confirmam que exista um perfil/recurso aplicável aos registros de amostras entomológicas discutidos aqui; a compatibilidade precisa ser verificada antes de planejar envio. [Guia de implementação da RNDS](https://fhir.saude.gov.br/pt-BR/index.html), [integração](https://fhir.saude.gov.br/pt-BR/integracao.html) e [requisitos de acesso](https://webatendimento.saude.gov.br/faq/rnds).

## Separação de responsabilidades em avaliação

| Parte | Responsabilidade proposta | Decisão pendente |
|---|---|---|
| VIGIA+ — coleta | Identidade da amostra, vínculo territorial, responsável e momento da coleta | Campos obrigatórios e fluxos oficiais usados pela equipe |
| Módulo laboratorial | Recebimento, custódia, análise, resultado e revisão rastreável | Catálogos de recipientes, métodos, espécies, conclusões e estados |
| Adaptador PEC/e-SUS | Converter e transmitir somente registros aceitos pelo contrato oficial | Fichas suportadas, versão, credenciais, modo de envio e retorno de aceite |
| Adaptador RNDS | Mapear recursos compatíveis e autorizados | Perfil FHIR aplicável, instituição responsável e credenciamento |
| Gestão de sincronização | Registrar referência externa, estado, tentativas, conflitos e reconciliação | Política de reenvio, correção, retenção e suporte operacional |

## Perguntas para fechar antes da implementação real

1. Qual sistema recebe hoje os dados de vigilância entomológica e laboratoriais no município: PEC/e-SUS APS, SisPNCD, sistema estadual, planilha ou outro?
2. Qual formulário/registro oficial deve ser produzido por uma coleta e quais campos são aceitos pelo sistema de destino?
3. A amostra é identificada por tubito, por foco, por imóvel, por visita ou por outro identificador operacional? Qual identificador já é usado no papel?
4. Quais eventos de custódia a equipe registra e quem pode confirmar recebimento, rejeição, análise e descarte?
5. Quais métodos e conclusões o laboratório realmente utiliza, e qual unidade é responsável por cada análise?
6. A equipe precisa consultar dados externos no VIGIA+, enviar dados ao sistema externo, ou realizar ambos os fluxos? A documentação pública do e-SUS APS consultada descreve transmissão de sistemas próprios para o PEC, não o caminho inverso.
7. Quem aprova o mapeamento dos campos, a finalidade, os acessos, o prazo de retenção e o procedimento de correção?
8. Há autorização e ambiente de homologação para testar a integração sem dados reais de produção?

## Critérios para considerar a integração pronta

- Uma amostra mantém o mesmo identificador interno desde a coleta até o resultado e suas revisões.
- Toda referência externa aponta para a amostra correta e é única dentro do sistema de destino.
- O histórico mostra autoria, horário, unidade e resposta de cada etapa ou tentativa de sincronização.
- Reenvios não duplicam registros; rejeições e conflitos ficam visíveis para correção assistida.
- O contrato externo foi validado com a versão instalada e com os responsáveis pelo sistema municipal.
- A integração passou por homologação, autorização e testes de acesso antes de usar dados de produção.
- Uma falha no PEC/e-SUS ou na RNDS não apaga nem altera a coleta e o resultado mantidos no VIGIA+.

## Fontes oficiais consultadas

- [e-SUS APS — integração de sistemas próprios/terceiros e FAQ](https://sisaps.saude.gov.br/esus/).
- [Guia de implementação da RNDS](https://fhir.saude.gov.br/pt-BR/index.html) e [guia de integração](https://fhir.saude.gov.br/pt-BR/integracao.html).
- [FAQ do DATASUS sobre acesso, credenciamento e homologação da RNDS](https://webatendimento.saude.gov.br/faq/rnds).
