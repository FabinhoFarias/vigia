# Modelo entidade-relacionamento — VIGIA+

O [modelo_completo.puml](modelo_completo.puml) é a fonte única do DER principal da primeira versão. Ele contém 48 entidades, 372 atributos e 95 relações com razão de cardinalidade `1` ou `N`. A existência do modelo não equivale a schema físico, migration ou banco implementado.

O fluxo laboratorial está deliberadamente fora do DER principal enquanto coleta, custódia, análise e interoperabilidade não forem validadas. Seu desenho foi preservado em [modelo_laboratorio_standby.puml](modelo_laboratorio_standby.puml) e não é incluído na geração do domínio ou do schema da primeira versão.

Abra o [editor HTML](modelo_editor.html) em `http://localhost:4173/modelo_editor.html` depois de executar `npm run dev`. O editor lê `modelo_completo.puml` diretamente e o exibe ao lado da renderização. **Recarregar PUML** lê novamente o arquivo salvo; **Atualizar diagrama** renderiza o texto presente no editor. Alterar o texto no navegador não salva automaticamente o arquivo no disco.

O renderizador Graphviz é carregado da dependência local `@viz-js/viz`; o servidor DER expõe somente o editor, o PUML e esse arquivo de renderização. Assim, a visualização não depende de CDN nem de conexão externa.

O [SVG completo](modelo_completo.svg) é uma exportação para consulta. O botão **Exportar SVG** do editor gera uma imagem vetorial do desenho exibido. Para atualizar o SVG versionado a partir do PUML, use `npm run der:render`; `npm run der:watch` acompanha salvamentos do PUML. Esses comandos não leem os documentos de revisão e não recompõem o arquivo a partir de recortes.

Retângulos representam entidades, losangos representam relações e elipses representam atributos. As marcas `1` e `N` ficam junto às extremidades de cada relação. As notas no PUML registram restrições que ainda precisam ser definidas no futuro schema físico, incluindo tipos, chaves externas, isolamento por prefeitura, autorização e regras transacionais.

[Grupos de entidades](grupos-entidades.md) e [revisão de normalização](revisao-normalizacao.md) são materiais explicativos; não são entradas do editor ou do renderizador.
