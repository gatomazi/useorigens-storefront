# Mapa das origens (`/mapa`) — protótipo

Mapa interativo: de longe aparecem os **estados**, de perto as **cidades**, e tocar em qualquer um mostra as camisetas dele.
Protótipo de 16/12/2026, só com a região Sul, atrás de flag. Nada na loja aponta para ele.

## Ligar e desligar

| `MAPA_CIDADES` | O que responde |
| --- | --- |
| sem valor (ou outro) | nada: `/mapa`, `/api/mapa/estados` e `/api/mapa/<região>` dão 404 |
| `on` | a página (sempre `noindex`) e as duas rotas de dados |

A variável é lida em tempo de execução (`src/lib/mapa/flag.ts`), como `MEU_PEQUENO_MUNDO`. No Railway, mudar a variável redeploya o contêiner.
Sem painel por enquanto: é só a variável.

## O que a pessoa vê (zoom)

- **Abaixo de ~4,7:** só estados. Os que têm estampa ficam pretos, com a sigla e a contagem de cidades; os outros ficam claros, só com a sigla.
- **De ~4,7 a ~6,8:** as cidades entram no lugar dos rótulos (troca curta, para nenhuma vista de repouso cair no meio dela): bolhas com a contagem (agrupamento) e, mais perto, um ponto por cidade.
- **A partir de ~6,8:** o estado vira papel e ficam só os pontos com os nomes (os da vitrine curada, `SHOWCASE`, ganham a disputa de rótulos).
- **Toque num estado:** a câmera vai até ele e o painel mostra as cidades em destaque + "Ver as camisetas de X" (página do estado).
  Estado sem estampa diz isso e leva a "Quero minha cidade".
- **Toque numa cidade (ou num destaque do painel):** a câmera pousa nela (zoom 8,4) e o painel mostra os modelos, com foto e preço, cada um indo para a INK
  (a mesma `GET /api/cidades/<região>/<uf>/<cidade>` da jornada "Sua cidade"), e "Ver tudo de X" leva à página da cidade.
- **Toque num agrupamento:** aproxima até ele se abrir.
- "Prefere buscar pelo nome?" abre a jornada "Sua cidade" (`/sul?abrir=cidade`), que também é a alternativa para quem não usa o mapa.

Todos os limiares de zoom e cores estão em `src/components/mapa/estilo.ts` (e só lá).

## Dados (independentes do desenho do mapa)

| Arquivo / rota | O que é |
| --- | --- |
| `data/geo/mapa-ufs.json` | 27 estados (GeoJSON), da malha pública do IBGE. Gerado por `npm run mapa:ufs` (`scripts/build-mapa-ufs.mts`); nunca baixado em tempo de execução |
| `GET /api/mapa/estados` | esse arquivo, com cache de 1 dia no navegador e 1 semana na CDN |
| `GET /api/mapa/<região>` | cidades com estampa à venda: nome, UF, slug, lat/lon (centroide do município), nº de modelos e posição na vitrine. ISR de 1 h, como `/api/cidades/<região>`; 503 sem cache enquanto o catálogo não está pronto |
| `src/lib/mapa/pontos.ts` | a junção lugar → centroide (pura, com teste). Lugar sem centroide (RA do DF, Boa Esperança do Norte/MT) fica fora do mapa em vez de ir para um lugar errado |

Trocar a biblioteca do mapa (MapLibre → d3, por exemplo) só mexe em `src/components/mapa/`.

## MapLibre: o que precisa saber

- Pacote **fixado** em `6.22.0`. O worker dele (`public/mapa/maplibre-gl-worker.mjs`, ~525 KB) é servido de `public/` porque o bundler não o emite para o navegador;
  ele **tem de ter a mesma versão** do pacote. Ao atualizar: `npm run mapa:worker` e commitar (o teste `tests/unit/mapa.test.ts` falha enquanto diferirem).
- Os glifos dos rótulos (`public/mapa/fonts/OpenSans-Semibold/0-255.pbf`, Open Sans, Apache 2.0) ficam no próprio site: o mapa não chama nenhum servidor de terceiros.
  A faixa 0–255 cobre todos os acentos do português.
- A biblioteca e o CSS dela só entram em `/mapa` (`next/dynamic`, `ssr: false`); conferido no build: nenhuma outra rota os referencia.
- Peso na primeira abertura (gzip): MapLibre ~300 KB + worker ~150 KB + estados ~70 KB + cidades do Sul ~25 KB + fonte ~42 KB.
- Fora de produção, `window.__mapa` expõe o mapa para QA (o e2e usa).

## Testes

- `tests/unit/mapa.test.ts`: junção com os dados reais (toda cidade do Sul tem centroide), integridade dos 27 estados, versão do worker.
- `tests/e2e/mapa.spec.ts` (o `playwright.config.ts` sobe o servidor com `MAPA_CIDADES=on`; WebGL headless pede `--use-angle=swiftshader`):
  abertura, toque num estado afastado (regressão: um agrupamento invisível interceptava o toque), estado sem estampa, cidade → modelos → INK, fechar, celular (folha embaixo).

## Limites conhecidos / próximos passos

- Só Sul. Norte e Centro-Oeste: `region` já é parâmetro da página e da rota; falta decidir se o mapa mostra as três (a loja única vende as três).
- Sem medição (GA4): nenhum evento `origens_mapa_*` ainda.
- O mapa não tem alternativa de teclado para escolher a cidade além do "Prefere buscar pelo nome?" (o MapLibre aceita setas e +/- com o mapa focado).
- Cidades de uma mesma UF aparecem todas com 6–8 modelos, então o tamanho do ponto não diz nada; por isso é uniforme.
- O cache ISR de `/api/mapa/<região>` guarda também os 404 (mesmo padrão de `/api/cidades/<região>`).
