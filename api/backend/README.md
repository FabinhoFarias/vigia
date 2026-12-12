# Arquitetura do backend

O backend aplica Clean Architecture e organiza o domínio em contextos DDD. O código executável do domínio é mantido manualmente: o PUML e o JSON relacional são referências para consulta e documentação, não fontes de geração.

```text
server (adapter HTTP)
  → portas de entrada e casos de uso
  → entidades e regras de domínio
  → portas de saída
  → adapters mock
  → database/mock
```

## Camadas

- `domain/`: entidades, agregados, serviços e tipos de domínio sem HTTP, Express, Prisma ou dependências de infraestrutura.
- `application/ports/inbound/`: operações disponíveis para os adapters de entrada.
- `application/use-cases/`: coordena as operações e aplica regras de negócio através de portas.
- `application/ports/outbound/`: contratos de consulta e persistência pedidos pelos casos de uso.
- `adapters/outbound/mock/`: implementações demonstrativas das portas.
- `composition/` e `bootstrap.ts`: selecionam e injetam plugins/adapters.
- `server/`: transporte HTTP, autenticação, validação de entrada e mapeamento de respostas.
- `database/mock/`: fixtures e estado em memória consumidos pelos adapters.
- `database/schema/`: snapshot documental do modelo lógico, sem geração de código.

## Contextos de domínio

- `identity/`: conta global, vínculo municipal, sessão e autorização.
- `organization/`: estrutura municipal de secretarias e unidades.
- `geography/`: imóveis, bairros, territórios, mapas e eventos de localização.
- `planning/`: ciclo e regras de período/publicação.
- `field-operations/`: visita e datas de tentativa.
- `inventory/`: produto e movimentação de estoque.
- `reporting/`: projeções e cálculos de relatórios derivados dos registros operacionais.
- `prioritization/`: regras demonstrativas de priorização territorial.
- `laboratory/`: apenas contratos de leitura em standby; não modela regras laboratoriais ainda.
- `shared/`: abstrações e tipos que realmente são comuns entre contextos.

Os agregados comportamentais implementados são `Property`, `Cycle`, `Visit`,
`StockProduct`, `UserAccount` e `NeighborhoodAggregate`. Interfaces `*Record` são
estruturas de reidratação/persistência ou projeções; não são apresentadas como
entidades comportamentais. O PUML contém entidades relacionais que ainda não têm
regras de negócio implementadas; DDD não exige transformar cada tabela em uma
classe de domínio.

## PUML e modelo relacional

`docs/arquitetura/banco/modelo_completo.puml` e `database/schema/modelo-relacional.json` documentam o desenho futuro do banco. O snapshot não participa do build do domínio. Mudanças no diagrama não alteram as entidades, regras, contratos ou testes automaticamente: qualquer mudança futura deve ser revisada e implementada explicitamente no domínio e na aplicação. O modelo não é migration nem `schema.prisma`.

## Fluxo de dependências

O Express chama portas de entrada implementadas por casos de uso. Os casos de uso dependem de portas de saída; o plugin mock atende essas portas lendo e gravando em `database/mock`. Para substituir os mocks, um adapter Prisma deve implementar as mesmas portas e ser selecionado na composição. Prisma, Express e mocks não devem ser importados pelas entidades do domínio.

## Testes

As regras puras do domínio ficam cobertas em `tests/unit/api/domain/`; os testes de priorização exercitam o serviço do contexto correspondente. Os testes de API e de integração ficam organizados nos diretórios próprios de `tests/`. Ao adicionar uma regra, adicionar casos de sucesso, falha de validação e transição de estado na mesma alteração.
