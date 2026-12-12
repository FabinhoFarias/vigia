# Catálogo do modelo relacional

`modelo-relacional.json` é um retrato documental do modelo relacional descrito em `docs/arquitetura/banco/modelo_completo.puml`. O PUML e este JSON são mantidos para consulta e documentação; nenhum deles gera ou altera o domínio executável.

O JSON documenta o desenho lógico: entidades, atributos, tipos ainda declarados, atributos-chave, nulabilidade expressa nos comentários do PUML ou ainda não especificada, relações e razão de cardinalidade. Ele guarda o hash SHA-256 da fonte para conferir a correspondência entre artefato e PUML.

Este catálogo não é uma migration nem um `schema.prisma`. Existem atributos `A_DEFINIR`; sem resolver seus tipos e constraints, uma geração física poderia introduzir decisões falsas no banco. O adapter futuro deve implementar as portas da aplicação e usar uma migration Prisma revisada, sem fazer o domínio depender do Prisma.
