# ADR 010: Registro de templates da loja

## Contexto
Cada template da página do criador estava espalhado em seis lugares: lista de ids, preset de tema, paletas,
traços de layout, cenas 3D e movimento (que testavam o nome do template, por exemplo `template === "noite"`).
Adicionar ou variar um template exigia mexer em todos e era fácil esquecer um.

## Decisão
- `src/lib/store-templates.ts` (`TEMPLATE_REGISTRY`) é a fonte única: nome, descrição, categoria, `mood`,
  `bestFor`, prévia, tema padrão, paletas e **efeitos nomeados** (`offers`, `scene3d`, `grain`, `aurora`,
  `marquee`, `motion.*`).
- O renderizador lê só os efeitos, nunca o id do template. Um template novo combina efeitos existentes; um efeito
  novo é criado uma vez e qualquer template pode ligar.
- `describeTemplatesForAI()` devolve o catálogo compacto para a IA escolher template e paleta pelo id.
- `store-theme.ts` reexporta `SITE_TEMPLATES`, `STORE_TEMPLATES`, `STORE_PALETTES` e `TEMPLATE_TRAITS` derivados do registro.

## Como adicionar um template
1. Uma entrada em `TEMPLATE_REGISTRY` (a primeira paleta igual ao tema padrão).
2. Estilos sob `.cs--{id}` em `src/components/store/site/site.css`.
3. Prévia em `public/store-templates/{id}.svg`.

`tests/unit/lib/store-templates.test.ts` falha se faltar CSS, prévia, contraste legível, hex válido, esquema
claro/escuro coerente, ida e volta pelo `parseStoreTheme` ou se o renderizador voltar a testar nomes de template.
