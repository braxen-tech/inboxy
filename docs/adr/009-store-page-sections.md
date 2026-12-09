# ADR-009: Página da loja com seções prontas, não editor livre

**Situação:** aceita (dez/2026).

## Contexto
O criador montava a página em três telas (Perfil, Conteúdo, Tema) sem ver o resultado. Pediu-se uma experiência
"como Wix ou Webflow". Um editor livre (posição, tamanho e estilo de cada elemento) dá liberdade, mas gera páginas
quebradas no celular, lentas e que vendem menos, e é caro de manter junto com 3 templates animados.

## Decisão
- A página é um documento JSON (`src/lib/store-page.ts`): tema, perfil e uma lista ordenada de **seções tipadas**
  (topo, ofertas, sobre, depoimentos, FAQ, vídeo, links, chamada final, captura de e-mail), cada uma com variações
  de layout. O schema `zod/v4` é o mesmo no editor e no servidor.
- Editor no estilo do editor de temas da Shopify (`/editor/{org}`): lista de seções e formulários à esquerda,
  a página real à direita num iframe que recebe o rascunho por `postMessage` e permite editar textos curtos no lugar.
- Rascunho e publicado em colunas separadas (`store_page_draft`, `store_page`); publicar é explícito.
- Ofertas apontam para o catálogo (produto, curso) e mostram sempre o preço de lá. Blocos antigos com preço próprio
  viram `legacy_block` e continuam vendáveis até o criador trocar.

## Consequências
- Toda página fica bonita e rápida no celular; não existe "página quebrada".
- Seção nova = tipo no schema + componente em `creator-home.tsx` + formulário em `section-forms.tsx`.
- Quem quiser um layout fora das seções não consegue; revisitar se virar pedido frequente.
