# Mapa das origens (`/mapa`) — protótipo

Mapa interativo: de longe aparecem os **estados**, de perto as **cidades**, e tocar em qualquer um mostra as camisetas dele.
Protótipo de 16/12/2026, só com a região Sul, atrás de flag. Nada na loja aponta para ele.

## Ligar e desligar

| `MAPA_CIDADES` | O que responde |
| --- | --- |
| sem valor (ou outro) | nada: `/mapa`, `/api/mapa/estados`, `/api/mapa/<região>` e `/api/mapa/<região>/divisas` dão 404 |
| `on` | a página (sempre `noindex`) e as três rotas de dados |

A variável é lida em tempo de execução (`src/lib/mapa/flag.ts`), como `MEU_PEQUENO_MUNDO`. No Railway, mudar a variável redeploya o contêiner.
Sem painel por enquanto: é só a variável.

## O que a pessoa vê (zoom)

- **Abaixo de ~4,4:** só estados. Os que têm estampa ficam na cor da região (verde-oliva no Sul), com a sigla e a contagem de cidades; os outros ficam claros, só com a sigla.
- **A partir de ~4,4:** as **divisas entre os municípios** entram por cima do estado, em fio fino (dourado sobre o verde).
- **De ~4,7 a ~6,0:** as cidades entram no lugar dos rótulos (troca curta): bolhas com a contagem (agrupamento) e, mais perto, um ponto por cidade.
- **A partir de ~6,0:** o estado vira papel e ficam os pontos, as divisas (agora em verde suave) e, de ~7, os nomes (os da vitrine curada, `SHOWCASE`, ganham a disputa de rótulos).
  A faixa de troca (5,6 → 6,0) é curta de propósito: no meio dela o estado é um cinza-esverdeado chapado, e nenhuma vista de repouso pode cair ali
  (a região toda repousa em ~5,4 no desktop e ~4,7 no celular; um estado, em ~6,2–6,9 no desktop).
- **Busca:** o campo no alto do painel (todos os estados do painel) filtra as cidades do mapa pelo nome, sem acento, e escolher uma leva a câmera até ela
  (zoom 8,4) e abre o painel dela, igual ao toque no ponto. Teclado: setas escolhem, Enter confirma, Esc fecha a lista. Sem resultado, oferece "Quero minha cidade".
  No celular, enquanto o campo tem foco o painel ocupa a tela toda (os resultados ficam acima do teclado) e "Cancelar" devolve o mapa.
- **Toque num estado:** a câmera vai até ele e o painel mostra as cidades em destaque + "Ver as camisetas de X" (página do estado).
  Estado sem estampa diz isso e leva a "Quero minha cidade".
- **Toque numa cidade (ou num destaque do painel):** a câmera pousa nela (zoom 8,4) e o painel mostra os modelos, com foto e preço, cada um indo para a INK
  (a mesma `GET /api/cidades/<região>/<uf>/<cidade>` da jornada "Sua cidade"), e "Ver tudo de X" leva à página da cidade.
- **Toque num agrupamento:** aproxima até ele se abrir.

Todos os limiares de zoom estão em `src/components/mapa/estilo.ts` (e só lá).

## Cores: a paleta da região

O mapa usa a paleta da região, lida de `REGION_THEME` (`src/lib/theme/region-theme.ts`, o único lugar com hex regional; nada de cor copiada no mapa):
no Sul, **verde-oliva** `#4d543d` (estado com estampa, pontos de perto, anel da seleção) e **dourado-areia** `#d6ba8d` (contornos, divisas e bolhas sobre o verde),
com o **chão quente** do hero (`heroWash`, `#ece4d4`) no lugar do cinza. O MapLibre não lê variáveis CSS, então `paletaDaRegiao(region)` (em `estilo.ts`) deriva
todos os tons do tema e `camadas(paleta)` monta as camadas; o painel recebe as mesmas cores pelas variáveis `--region-*` (`regionThemeStyle`).
Seguindo a regra do sistema de cores (cor identifica a região, estrutura identifica a marca): o botão principal continua preto, e a cor da região aparece no mapa,
nos divisores (dourado), na borda do painel e dos controles e no hover dos chips (verde com texto branco, como `.chip:hover` do site).
Dourado nunca é texto sobre fundo claro (não passa AA). Quando Norte/Centro-Oeste entrarem, a paleta vem de graça do tema deles.

## Dados (independentes do desenho do mapa)

| Arquivo / rota | O que é |
| --- | --- |
| `data/geo/mapa-ufs.json` | 27 estados (GeoJSON), da malha pública do IBGE. Gerado por `npm run mapa:ufs` (`scripts/build-mapa-ufs.mts`); nunca baixado em tempo de execução |
| `GET /api/mapa/estados` | esse arquivo, com cache de 1 dia no navegador e 1 semana na CDN |
| `data/geo/mapa-divisas-sul.json` | as **divisas internas** entre os municípios (um MultiLineString por estado): da malha municipal do IBGE (TopoJSON), mantendo só os arcos compartilhados por dois municípios, então cada divisa aparece **uma vez** (polígonos desenhariam duas, e uma linha translúcida dobraria de opacidade) e o contorno do estado e a costa ficam com as camadas dos estados. Gerado por `npm run mapa:divisas` (`scripts/build-mapa-divisas.mts`, `--regiao=` e `--qualidade=`); nunca baixado em tempo de execução |
| `GET /api/mapa/<região>/divisas` | esse arquivo (404 para região sem arquivo), mesmo cache de `estados`. O mapa só o busca **depois do primeiro quadro pronto** (`idle`): é decoração, a abertura não espera por ele e, se falhar, estados e cidades seguem funcionando |
| `GET /api/mapa/<região>` | cidades com estampa à venda: nome, UF, slug, lat/lon (centroide do município), nº de modelos e posição na vitrine. ISR de 1 h, como `/api/cidades/<região>`; 503 sem cache enquanto o catálogo não está pronto |
| `src/lib/mapa/busca.ts` | a busca por nome (pura, com teste): sem acento, início do nome antes de "no meio", vitrine desempata, "gramado rs" separa cidades de mesmo nome |
| `src/lib/mapa/pontos.ts` | a junção lugar → centroide (pura, com teste). Lugar sem centroide (RA do DF, Boa Esperança do Norte/MT) fica fora do mapa em vez de ir para um lugar errado |

Trocar a biblioteca do mapa (MapLibre → d3, por exemplo) só mexe em `src/components/mapa/`.

## MapLibre: o que precisa saber

- Pacote **fixado** em `6.22.0`. O worker dele (`public/mapa/maplibre-gl-worker.mjs`, ~525 KB) é servido de `public/` porque o bundler não o emite para o navegador;
  ele **tem de ter a mesma versão** do pacote. Ao atualizar: `npm run mapa:worker` e commitar (o teste `tests/unit/mapa.test.ts` falha enquanto diferirem).
- Os glifos dos rótulos (`public/mapa/fonts/OpenSans-Semibold/0-255.pbf`, Open Sans, Apache 2.0) ficam no próprio site: o mapa não chama nenhum servidor de terceiros.
  A faixa 0–255 cobre todos os acentos do português.
- A biblioteca e o CSS dela só entram em `/mapa` (`next/dynamic`, `ssr: false`); conferido no build: nenhuma outra rota os referencia.
- Peso na primeira abertura (gzip): MapLibre ~300 KB + worker ~150 KB + estados ~70 KB + cidades do Sul ~25 KB + fonte ~42 KB; mais as divisas do Sul, **~57 KB**
  (226 KB brutos; chegam depois do primeiro quadro). O `next start` não comprime essas respostas (a Cloudflare comprime na borda).
- Divisas na qualidade `minima` do IBGE (12,6 mil pontos): de perto os municípios ficam levemente facetados (cerca de 1 km por faceta). A `intermediaria`
  fica mais suave, mas pesa ~194 KB gzip só para o Sul (`npm run mapa:divisas -- --qualidade=intermediaria`); e uma simplificação por cima quase não reduz (o IBGE já entrega pontos esparsos).
- Fora de produção, `window.__mapa` expõe o mapa para QA (o e2e usa).

## Testes

- `tests/unit/mapa.test.ts`: junção com os dados reais (toda cidade do Sul tem centroide), integridade dos 27 estados e das divisas (3 estados, só linhas,
  tudo dentro da caixa do estado), a busca (acento, ordem, desempate, limite), a paleta vinda do tema e a versão do worker.
- `tests/e2e/mapa.spec.ts` (o `playwright.config.ts` sobe o servidor com `MAPA_CIDADES=on`; WebGL headless pede `--use-angle=swiftshader`):
  abertura, divisas carregadas e chão da paleta, toque num estado afastado (regressão: um agrupamento invisível interceptava o toque), estado sem estampa,
  cidade → modelos → INK, busca (acento, teclado, sem resultado), fechar, celular (folha embaixo, busca em tela cheia e "Cancelar").

## Limites conhecidos / próximos passos

- Só Sul. Norte e Centro-Oeste: `region` já é parâmetro da página e da rota; falta decidir se o mapa mostra as três (a loja única vende as três).
- Sem medição (GA4): nenhum evento `origens_mapa_*` ainda.
- A busca (campo com setas/Enter) é a alternativa de teclado para escolher a cidade; o MapLibre aceita setas e +/- com o mapa focado.
- Com a busca, a folha do celular ficou ~57 px mais alta; a margem da câmera é medida na folha (não é um número fixo). Na cidade, sobra menos espaço para os cards: rolam.
- `jumpTo`/`easeTo` com `padding` gravam o espaçamento na câmera e o `fitBounds` seguinte soma o dele por cima: nos testes e capturas, deslocar com `panBy`.
- Cidades de uma mesma UF aparecem todas com 6–8 modelos, então o tamanho do ponto não diz nada; por isso é uniforme.
- O cache ISR de `/api/mapa/<região>` guarda também os 404 (mesmo padrão de `/api/cidades/<região>`).
