# Mapa das origens (`/mapa`) — protótipo

Mapa interativo: de longe aparecem os **estados**, de perto as **cidades**, e tocar em qualquer um mostra as camisetas dele.
Protótipo de 16/12/2026, atrás de flag. Nada na loja aponta para ele. Mostra **todas as regiões lançadas numa tela só**: o Sul sempre; Norte e Centro-Oeste
quando o CMS as lança (`launchedRegions()`, a mesma regra do resto da loja, então o mapa nunca mostra uma região cujas páginas não são públicas).

## Ligar e desligar

| `MAPA_CIDADES` | O que responde |
| --- | --- |
| sem valor (ou outro) | nada: `/mapa`, `/api/mapa/estados`, `/api/mapa/<região>` e `/api/mapa/<região>/divisas` dão 404 |
| `on` | a página (sempre `noindex`) e as rotas de dados; as de `<região>` só respondem para região lançada |

A variável é lida em tempo de execução (`src/lib/mapa/flag.ts`), como `MEU_PEQUENO_MUNDO`. No Railway, mudar a variável redeploya o contêiner.
Sem painel por enquanto: é só a variável.

## O que a pessoa vê (zoom)

- **Abaixo de ~4,4:** só estados. Os que têm estampa ficam na cor da **sua** região (verde-oliva no Sul, azul-petróleo no Norte, terracota no Centro-Oeste), com a sigla e a contagem
  de cidades; os outros ficam claros, só com a sigla. A abertura enquadra as regiões lançadas (as três: ~3,75 no desktop, ~2,7 no celular), então abre só com estados.
  Os rótulos não se sobrepõem (colisão ligada: onde dois colidem, fica o do estado maior, `ordem` = posição por área) e mudam com o zoom, em três camadas: **só a sigla**
  abaixo de 3,6 (PR, SC e RS ficam a ~24 px no celular; duas linhas não cabem), **sigla + contagem** daí em diante, e o **DF** (um ponto de estado) só a partir de 4,2: mais longe,
  a âncora dele escapava da colisão com o Goiás e o rótulo "DF" ia parar em cima do estado maior. `queryRenderedFeatures` só devolve os símbolos colocados, então o e2e confere
  quais rótulos estão de fato na tela (os 13 estados, sem o DF; no celular de 390 px e no desktop; num celular de 360×640 o mapa abre no zoom mínimo e o SC perde o rótulo).
- **A partir de ~4,4:** as **divisas entre os municípios** entram por cima do estado, em fio fino (dourado sobre o verde).
- **De ~4,7 a ~6,0:** as cidades entram no lugar dos rótulos (troca curta): bolhas com a contagem (agrupamento) e, mais perto, um ponto por cidade.
- **A partir de ~6,0:** o estado vira papel e ficam os pontos, as divisas (agora em verde suave) e, de ~7, os nomes (os da vitrine curada, `SHOWCASE`, ganham a disputa de rótulos).
  A faixa de troca (5,6 → 6,0) é curta de propósito: no meio dela o estado é um cinza chapado, e nenhuma vista de repouso pode cair ali, nem na troca de rótulos
  por cidades (4,72 → 4,86). Ao tocar num estado, `zoomDeRepouso` (em `estilo.ts`) segura o zoom em **≥ 4,9** (um Amazonas enquadrado no celular ficaria em ~3,8, sem cidade nenhuma:
  o estado é cortado, e é isso que aproximar significa) e move para o lado mais próximo quem cairia na faixa 5,6 – 6,0 (MT no desktop: 5,68 → 5,55).
  Medido nos 14 estados, desktop e celular: nenhum repouso cai em faixa. Os do Sul não mudaram (RS 6,16, SC 6,86, PR 6,59 no desktop).
- **Busca:** o campo no alto do painel (todos os estados do painel) filtra as cidades do mapa pelo nome, sem acento, e escolher uma leva a câmera até ela
  (zoom 8,4) e abre o painel dela, igual ao toque no ponto. Teclado: setas escolhem, Enter confirma, Esc fecha a lista. Sem resultado, oferece "Quero minha cidade".
  No celular, enquanto o campo tem foco o painel ocupa a tela toda (os resultados ficam acima do teclado) e "Cancelar" devolve o mapa.
- **Toque num estado:** a câmera vai até ele e o painel mostra as cidades em destaque + "Ver as camisetas de X" (página do estado, na região **dele**: `/norte/pa`).
  Estado sem estampa (Bahia, por exemplo) diz isso e leva a "Quero minha cidade" (na primeira região do mapa).
- **Painel de abertura:** com mais de uma região, a legenda (Sul · Norte · Centro-Oeste, com a cor e a contagem de cidades) é também o jeito de ir até a região;
  "Ver o mapa todo" enquadra todas. Com uma região só (o servidor padrão, sem CMS), o painel é o de antes.
- **Toque numa cidade (ou num destaque do painel):** a câmera pousa nela (zoom 8,4) e o painel mostra os modelos, com foto e preço, cada um indo para a INK
  (a mesma `GET /api/cidades/<região>/<uf>/<cidade>` da jornada "Sua cidade", com a região **da cidade**: nada no mapa é "a" região), e "Ver tudo de X" leva à página da cidade.
- **Toque num agrupamento:** aproxima até ele se abrir.

Todos os limiares de zoom estão em `src/components/mapa/estilo.ts` (e só lá).

## Cores: cada região com a sua

O mapa lê as paletas de `REGION_THEME` (`src/lib/theme/region-theme.ts`, o único lugar com hex regional; nada de cor copiada no mapa): **verde-oliva** `#4d543d` e
**dourado-areia** `#d6ba8d` no Sul, **azul-petróleo** `#234b50` e **mostarda** `#d4b873` no Norte, **terracota** `#8c3b1f` e **ouro** `#e39a2d` no Centro-Oeste.
A cor principal pinta o estado com estampa, os pontos de perto e o anel da seleção; o destaque, os contornos, as divisas e as bolhas sobre a cor principal.
O **chão** é a média dos `heroWash` das regiões que estão no mapa (os três são cremes quentes: nenhuma região empresta o tom do chão às outras); um mapa só do Sul
tem o chão do Sul (`#ece4d4`), como antes.

- **Uma camada por região** (`uf-com-sul`, `divisas-norte`, `cidade-centro-oeste`…), cada uma lendo só os elementos da sua região pelo filtro `r`. Não é capricho: no MapLibre, uma cor
  que depende **do zoom e de uma propriedade na mesma expressão** é avaliada em zooms inteiros (5, 6…) e misturada entre eles, o que transforma a troca curta para papel (5,6 → 6,0)
  numa troca lenta (em 5,49 o estado já aparecia desbotado). Por isso toda cor que desbota com o zoom é constante dentro da camada, e o teste da paleta proíbe
  zoom e `get` juntos numa pintura. Só o que não varia com o zoom (halo dos rótulos, anel da cidade selecionada) escolhe a cor por propriedade.
- **Agrupamentos** atravessam a divisa entre regiões (PR/MS, GO/TO, MT/RO): cada cidade leva `r` e o agrupamento soma quantas há de cada região (`clusterProperties`); ele toma a
  cor da região da maioria.
- **O painel** tem a cor da região do que está escolhido (borda, divisores e hover dos chips, pelas variáveis `--region-*`); sem nada escolhido, com várias regiões,
  usa a tinta da marca (preto e um fio quente), porque nenhuma região é "a" região; com uma só, a dela. Seguindo a regra do sistema de cores (cor identifica a região, estrutura
  identifica a marca): o botão principal continua preto. Dourado nunca é texto sobre fundo claro (não passa AA).

## Dados (independentes do desenho do mapa)

| Arquivo / rota | O que é |
| --- | --- |
| `data/geo/mapa-ufs.json` | 27 estados (GeoJSON), da malha pública do IBGE. Gerado por `npm run mapa:ufs` (`scripts/build-mapa-ufs.mts`); nunca baixado em tempo de execução |
| `GET /api/mapa/estados` | esse arquivo, com cache de 1 dia no navegador e 1 semana na CDN |
| `data/geo/mapa-divisas-<região>.json` | (sul, norte, centro-oeste) as **divisas internas** entre os municípios (um MultiLineString por estado): da malha municipal do IBGE (TopoJSON), mantendo só os arcos compartilhados por dois municípios, então cada divisa aparece **uma vez** (polígonos desenhariam duas, e uma linha translúcida dobraria de opacidade) e o contorno do estado e a costa ficam com as camadas dos estados. Gerado por `npm run mapa:divisas -- --regiao=norte` (`scripts/build-mapa-divisas.mts`, também `--qualidade=`); nunca baixado em tempo de execução. O DF é um município só: conjunto vazio, não erro. Boa Esperança do Norte (MT, criado em 2025) ainda não está na malha do IBGE (`SEM_MALHA` no script) |
| `GET /api/mapa/<região>/divisas` | esse arquivo (404 para região sem arquivo ou não lançada), mesmo cache de `estados`. O mapa só o busca **depois do primeiro quadro pronto** (`idle`), uma região por vez (o Sul não espera o Norte): é decoração, a abertura não espera por ele e, se falhar, estados e cidades seguem funcionando |
| `GET /api/mapa/<região>` | (uma por região lançada; o mapa pede todas em paralelo e, se uma falhar, segue com as outras) cidades com estampa à venda: nome, UF, slug, lat/lon (centroide do município), nº de modelos e posição na vitrine; mais `sp`, os lugares com estampa **sem centroide** (só a busca os lista: ver `pontos.ts`). ISR de 1 h, como `/api/cidades/<região>`; 503 sem cache enquanto o catálogo não está pronto |
| `src/lib/mapa/busca.ts` | a busca por nome (pura, com teste): sem acento, início do nome antes de "no meio", vitrine desempata (depois o nome, depois o estado), "gramado rs" separa cidades de mesmo nome. Busca nas cidades com ponto **e** nos lugares sem ponto |
| `src/lib/mapa/pontos.ts` | a junção lugar → centroide (pura, com teste). Lugar sem centroide (**as 35 RAs do DF, 104 produtos com Boa Esperança do Norte/MT**) não vira ponto: não vai para um lugar errado. `lugaresSemPonto` lista esses lugares à parte (`MapaSemPonto`, resposta `sp`); o mapa mostra o DF só com Brasília (1 cidade, 2 modelos), e as RAs aparecem **na busca** |
| `src/lib/mapa/regioes.ts` | a região de um estado (`regiaoDaUf`) e os estados de um conjunto de regiões (pura, com teste): o que um toque pertence é a região do **estado**, não um parâmetro |

Trocar a biblioteca do mapa (MapLibre → d3, por exemplo) só mexe em `src/components/mapa/`.

## MapLibre: o que precisa saber

- Pacote **fixado** em `6.22.0`. O worker dele (`public/mapa/maplibre-gl-worker.mjs`, ~525 KB) é servido de `public/` porque o bundler não o emite para o navegador;
  ele **tem de ter a mesma versão** do pacote. Ao atualizar: `npm run mapa:worker` e commitar (o teste `tests/unit/mapa.test.ts` falha enquanto diferirem).
- Os glifos dos rótulos (`public/mapa/fonts/OpenSans-Semibold/0-255.pbf`, Open Sans, Apache 2.0) ficam no próprio site: o mapa não chama nenhum servidor de terceiros.
  A faixa 0–255 cobre todos os acentos do português.
- A biblioteca e o CSS dela só entram em `/mapa` (`next/dynamic`, `ssr: false`); conferido no build: nenhuma outra rota os referencia.
- Peso na primeira abertura (gzip): MapLibre ~300 KB + worker ~150 KB + estados ~70 KB + cidades (Sul ~25 KB, Norte ~10 KB, Centro-Oeste ~10 KB) + fonte ~42 KB; mais as divisas,
  **Sul ~58 KB, Norte ~69 KB, Centro-Oeste ~52 KB** (~178 KB gzip, 650 KB brutos; chegam depois do primeiro quadro). Total do `/mapa` com as três regiões: ~780 KB gzip.
  O `next start` não comprime essas respostas (a Cloudflare comprime na borda).
- Divisas na qualidade `minima` do IBGE (Sul 12,6 mil pontos, Norte 13,5 mil, Centro-Oeste 10,4 mil): de perto os municípios ficam levemente facetados (cerca de 1 km por faceta). A `intermediaria`
  fica mais suave, mas pesa ~194 KB gzip só para o Sul (três vezes isso nas três regiões) (`npm run mapa:divisas -- --qualidade=intermediaria`); e uma simplificação por cima quase não reduz (o IBGE já entrega pontos esparsos).
- Fora de produção, `window.__mapa` expõe o mapa para QA (o e2e usa).

## Testes

- `tests/unit/mapa.test.ts`: junção com os dados reais (toda cidade do Sul e do Norte tem centroide; a única lacuna do Centro-Oeste é Boa Esperança do Norte), a região de cada estado,
  integridade dos 27 estados e das divisas das três regiões (só linhas, tudo dentro da caixa do estado, DF vazio), a busca (acento, ordem, desempate, limite, lugares sem ponto) e `lugaresSemPonto`, a paleta vinda do tema
  (chão do Sul sozinho = `#ece4d4`), as camadas (ids únicos, um conjunto por região, **nenhuma cor com zoom e propriedade juntos**), o zoom de repouso e a versão do worker.
- `tests/e2e/mapa.spec.ts` (o `playwright.config.ts` sobe o servidor com `MAPA_CIDADES=on`, só o Sul lançado; WebGL headless pede `--use-angle=swiftshader`): é a regressão do
  comportamento de uma região só: abertura, divisas carregadas e chão da paleta, toque num estado afastado (um agrupamento invisível interceptava o toque), estado sem estampa,
  cidade → modelos → INK, busca (acento, teclado, sem resultado), fechar, celular (folha embaixo, busca em tela cheia e "Cancelar").
- **Rodar o e2e do Sul com o `next dev` frio, numa máquina muito carregada, falhou aqui** em "Fechar e Ver a região toda" (4 de 4): o mapa voltava à abertura e o painel perdia a seleção no meio do
  teste (provavelmente o Next recarregando a página depois da primeira compilação; não confirmei a causa). Com o servidor aquecido (abrir `/mapa` e a API uma vez no servidor que o Playwright
  reaproveita, `reuseExistingServer`) passaram 10 de 10. Se falhar só ali, aquecer e rodar de novo antes de procurar bug.
- `tests/e2e-regions/mapa-regioes.spec.ts` (`playwright.regions.config.ts`: CMS ligado e Norte/Centro-Oeste lançados): as três regiões juntas: legenda e totais, cor de cada região,
  toque em PA e GO (link na região do estado, cor do painel, repouso fora das faixas), busca "belem" e "goiania" (cada uma no endpoint da sua região), busca "ceilandia" (RA do DF, sem ponto: enquadra o DF, contorna, abre a jornada) e "boa esperança do norte", Bahia, divisas das três regiões,
  a legenda leva à região, "Ver o mapa todo" depois de um toque volta ao enquadramento da abertura (regressão do padding), e no celular os maiores estados mostram cidades.

## Limites conhecidos / próximos passos

- **DF:** as 35 RAs (Taguatinga, Ceilândia…) não têm centroide (o IBGE só publica o município de Brasília), então não são pontos do mapa. Elas (e Boa Esperança do Norte/MT, a única
  cidade sem malha) **entram na busca, sem ponto**: escolher uma enquadra o estado (nunca mais perto que uma cidade, zoom 8,4), contorna o estado com a cor da região (não há ponto para
  acender) e abre o painel dela, com o `/api/cidades/<região>/<uf>/<slug>` de sempre (o subtítulo diz "Distrito Federal · Região Administrativa"). Os totais do painel de abertura e a
  contagem do estado ("1 cidade" no DF) contam só o que tem ponto. Pôr as RAs como pontos pede uma fonte de coordenadas (a malha oficial do GDF, por exemplo); inventar coordenada está fora de questão.
- Norte e Centro-Oeste só aparecem se o CMS as lançar (`launchedRegions()`); em produção, hoje, depende do que está publicado. Sem o CMS ligado, o mapa é o do Sul, como antes.
- Sem medição (GA4): nenhum evento `origens_mapa_*` ainda.
- A busca (campo com setas/Enter) é a alternativa de teclado para escolher a cidade; o MapLibre aceita setas e +/- com o mapa focado.
- Com a busca e a legenda, a folha do celular ficou mais alta; a margem da câmera é medida na folha (não é um número fixo). Na cidade, sobra menos espaço para os cards: rolam.
- `easeTo` com `padding` grava o espaçamento na câmera e o `fitBounds` seguinte soma o dele por cima (e "Ver o mapa todo" depois de tocar num estado caía no zoom mínimo no celular).
  Todo movimento até uma caixa passa por `enquadrar` (`easeTo` com o padding explícito); nos testes e capturas, deslocar com `panBy`.
- O MapLibre avalia em zooms inteiros uma cor que depende de zoom e propriedade juntos: ver "Cores".
- Cidades de uma mesma UF aparecem todas com 6–8 modelos, então o tamanho do ponto não diz nada; por isso é uniforme.
- O cache ISR de `/api/mapa/<região>` guarda também os 404 (mesmo padrão de `/api/cidades/<região>`). Por isso lançar ou recolher uma região no CMS leva **até 1 h** para chegar ao mapa:
  a página lê o CMS na hora e pede a região, mas se a resposta ainda for a antiga o mapa segue sem ela (e avisa no console) em vez de falhar. Conferido no `next start`, uma configuração
  por vez: desligado → tudo 404; só o Sul → Norte e Centro-Oeste 404 (dados e divisas); três regiões → tudo 200. (Dois servidores sobre o mesmo `.next` dividem esse cache e se contaminam.)
