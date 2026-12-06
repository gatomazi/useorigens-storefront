# Página própria da estampa (`/<região>/<uf>/<cidade>/<família>`)

Ex.: `/sul/pr/pinhao/ponto-de-origem`. É a "PDP" do site: seletor de versões, "Escolher tamanho na loja", o guia "Procurando sua cidade ou outra estampa?" e "Outros estilos de <cidade>".

## Estado atual: FECHADA

Escolher uma estampa termina **sempre** na página do produto na INK, que é onde a compra acontece. A página do site virou um passo a mais no caminho, então ela responde um **redirect 307** para o produto da INK.

- **Interruptor:** `DESIGN_PAGE`. Sem a variável (ou com qualquer valor diferente de `on`), a página está fechada. Código: `src/lib/catalog/design-page.ts`.
- **O que o redirect faz:** leva ao `store_product_url` verificado do produto principal; estilo que a cidade não tem continua 404. É um redirect em cache (ISR, até 1 h), então não gasta render. Por isso a página **não lê `searchParams`**: numa página com `revalidate`, ler a query dá `DYNAMIC_SERVER_USAGE` e 500 em produção (o `next dev` deixa passar). Consequência: os parâmetros de campanha (`utm_*`, `fbclid`…) de quem cai direto nessa URL **não** vão para a INK. Os links do próprio site para a INK continuam levando a campanha (`CampaignCarry`), e o banner da home vai direto.
- **307, nunca 308:** o navegador guarda 308 para sempre; a página tem que poder voltar.
- **Sem URL da INK verificada** (item simulado da prévia da loja única): não há para onde ir, a página continua renderizando.
- **Sitemap:** as páginas de estampa saem da lista enquanto fechadas.
- **Banner da home** (os 3 cards, o produto em destaque, o "banner leva para o produto" e o "compre o look"): abre direto o produto da INK e registra `GoToInk` com `source_section=hero_product`.
- Os cards da cidade, a busca e a jornada "Sua cidade" já iam direto à INK (PR #240).
- **Ainda apontam para a URL da página** (e chegam à INK pelo redirect, sem `GoToInk`): "Meu Pequeno Mundo", o pódio, links antigos compartilhados e o Google (até reindexar).

## Reabrir (checkout headless da INK)

1. No Railway, `DESIGN_PAGE=on` e deploy. O redirect fica no cache do ISR da instância (até 1 h); um deploy novo começa com o cache limpo, então a página volta a renderizar logo. Conferido em build de produção: aberta, a página responde 200 (ISR MISS e depois HIT). Se a Cloudflare guardar HTML, é ela que pode segurar o redirect antigo por mais tempo.
2. Voltam sozinhos: a página (versões, guia da PDP, "Outros estilos"), as páginas no sitemap e os links do banner da home para a página.
3. Revisar antes: o botão de compra da página (hoje leva à INK), `PDP_GUIDE`, as métricas (`pdp`) e reenviar o sitemap no Search Console.
4. Os e2e do site (`playwright.config.ts` e os outros que abrem a página) já rodam com `DESIGN_PAGE=on`; o modo fechado tem a suíte própria `npm run test:design-page`.

## Efeito colateral a saber

Quem cai direto nessa URL não passa mais pelo nosso GA4/Meta (o redirect é no servidor) e chega à INK sem `utm_*`/`fbclid`. Anúncio pago deve apontar para a página inicial, a jornada (`?abrir=cidade`) ou o produto da INK, nunca para essa URL.
