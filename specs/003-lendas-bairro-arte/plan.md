# Plan: Lendas e "Seu bairro" em modo Arte

Spec: ./spec.md · Status: aprovado pelo dono em 03/12/2026 · Date: 2026-12-03

## Achados que mudam o desenho
- **A cor por camada já existe no desenho.** `ArtworkEdit` leva `color`, e `composeArtwork` aplica a cor de cada camada. Hoje `fieldEdits` só repete a cor da base. Cor por linha é, no motor, só **ler a escolha do cliente em vez da cor da base**. O renderizador (`renderer.ts`) e o servidor (`render-server.ts`, mesmo `paintProject`) não mudam para o Lendas.
- **Seis camadas de texto fixas servem, sem "campo de várias linhas".** O gerador do `arte-lojas` põe cada linha num passo fixo (altura das maiúsculas menos 62 px, a 822 px de fonte), alinhada à esquerda. Isso é exatamente uma camada por linha, com `boxWidth` para encolher a linha comprida. A arte cresce para baixo com mais linhas, como as artes que já estão na loja.
- **O modelo Lendas já tem `lineGroup`** (linhas 4 a 6) e `fields`. Se o modelo ganhar `studioArts`, o modo Arte só liga quando a primeira base carrega (`CustomizerForm`: `studio = firstBase && studioArts.length`). A página só cai no formulário de hoje com a base faltando se o `CustomizerPageView` e a ação de envio deixarem (correção do T8: hoje a página mostrava "base indisponível"; o T8 muda isso só para modelos que mantêm `lineGroup`/`fields`).
- **A solicitação já guarda a arte** (`values.artwork`, aberta no painel e no estúdio). O novo é só carregar a cor de cada linha.
- **Fonte:** a Handelson Six cobre todas as letras do português (conferi A–Z, acentos, Ç, Ñ, hífen e apóstrofo). O arquivo diz "© 2016 Mika Melvas", **sem licença de uso na web**. A base leva a fonte embutida, e `publicArtworkBase` entrega a base ao navegador de qualquer visitante: a fonte seria baixável. Ver "Risco da fonte".
- **Os acentos do gerador cortam no topo** (o til do "MÃE" na primeira linha sai cortado no PNG de exemplo) e **o acento do Ú cai na linha de cima**, que é o visual atual da loja. A base deixa folga no topo e mantém a sobreposição de acentos.
- **O Q desce.** O gerador aumenta o passo (560 em vez de 486 px) quando há "Q". Com passo fixo, a cauda do Q toca a linha de baixo; calibro o passo olhando as imagens (T3).
- **Para a fase 2:** a lista de cidades já traz o código do IBGE (`BrazilCity.id`, `data/geo/municipios-brasil.json`), e a malha do IBGE usa o mesmo código (`codarea`). O mapa se liga à cidade pelo código, sem casar nomes.

## Entrega em dois PRs
- **PR 1, "Lendas em modo Arte"** (R1–R5, R10–R14): campo de escolha, linha opcional, base do Lendas, tela, testes, passos de painel.
- **PR 2, "Seu bairro em modo Arte"** (R6–R9): escolha DE/DA/DO no texto, camada de mapa, base, aviso, testes, passos de painel.

## Risco da fonte (decisão do dono antes de publicar)
A Handelson Six é fonte comercial. Imprimir camiseta com ela é o que a loja já faz hoje. O que muda é **entregar o arquivo da fonte a cada visitante** para a prévia ao vivo. Três saídas:
1. O dono confirma que a licença permite uso na web (ou compra a licença web). Segue o desenho abaixo.
2. A prévia do Lendas vira **imagem desenhada pelo servidor**, a cada pausa na digitação (uns 300 ms), e o navegador nunca recebe a fonte. Custa um desenho por pausa (já existe o `renderProjectPng`) e a prévia não é instantânea.
3. Trocar por uma fonte livre parecida. Perde a textura exata do Lendas.
**Recomendo 1 se a licença permitir, senão 2.** O restante do plano vale para as duas; a 2 troca a tarefa T7.

## Fase 1: Lendas

### Contratos
```ts
// model.ts
type TextSlot = { …; optional?: boolean; choice?: SlotChoice };
type SlotChoice = { field: string; label: string; target: "color"; options: { value: string; label: string }[]; default: string };
// artwork.ts
type ArtworkField = { …; optional?: boolean; options?: { value: string; label: string }[]; for?: string };
// input "choice": o campo de escolha (cor); `for` liga o campo à linha dele; o default é o `example`.
```
- `artworkFields` devolve, por camada com campo, o texto e, se houver `choice`, o campo de escolha ligado a ele (`for`). Ordem: `linha1, cor1, linha2, cor2, …`.
- `fieldEdits`: `color` = a escolha do cliente (se estiver nas opções), senão a cor da camada. Texto vazio em linha opcional = camada sem desenho.
- `validateArtworkFields`: linha opcional vazia é aceita; uma linha preenchida sem a anterior preenchida é recusada ("preencha a linha 5 antes da 6"); resposta de escolha fora das opções é recusada; escolha ausente vale o default. O servidor roda a mesma função (o navegador nunca é confiável).
- `fieldDisplay`/`fieldsSummary`: escolha mostra o **nome** da opção ("Laranja"); a solicitação mostra "Cor da linha 1: Laranja".
- `parseProject` (`model.ts`): valida `optional` e `choice` (campo, rótulo, cores `#RRGGBB`, 2 a 8 opções, `default` dentro das opções, `target` só "color").
- Paleta (do `gerar_estampa_escrita.py`): Laranja `#D46A3A`, Dourado `#C9A33A`, Verde-azulado `#2F6F68`, Cinza `#9A9A9A`, Azul `#026495`, Bege `#D6C1A3`. Linha *n* começa na cor *n*.

### Base do Lendas (`scripts/lendas-base.py`, Pillow, como `placa-base.py`)
- Tela 4270×4900 (a das outras bases), fundo transparente, sem imagem. Seis camadas `linha1..linha6`, fonte `font-handelson-six` embutida, `textCase: "upper"`, alinhadas à esquerda, `letterSpacing` de −3,3% do tamanho (−37 px a 822 px do gerador), `boxWidth` ≈ largura útil (a linha que passa disso encolhe sozinha, mantendo o centro vertical).
- Tamanho: a mesma proporção do gerador para a tela de 4270 px: 822 × 4270 / 5532 ≈ **634 px**. "CHURRASQUEIRO" (13 letras) fica com ~3.700 px (87% da largura); acima disso a linha encolhe.
- Passo vertical = altura das maiúsculas menos o recuo do gerador, escalados; primeira linha com folga no topo para o til. Só a linha 1 é obrigatória (como o Lendas de hoje: de 1 a 6 linhas, 4 na tela de início, 18 letras); as linhas 2 a 6 são `optional`, com `input: "line"`. Exemplos: "PAI,", "GAÚCHO", "PESCADOR", "CHURRASQUEIRO" (a arte do mockup de hoje).
- `scripts/lendas-previa.mts` (como `placa-previa.mts`): desenha a base com o renderizador do site, para conferir contra `gerar_estampa_escrita.py` com as mesmas palavras.

### Tela (`ArtworkEditor.tsx` → `ArtworkFields`, `CustomizerForm.tsx`)
- `ArtworkFields` hoje faz um input por campo. Com campos de escolha, a linha vira um bloco: input da linha + uma fileira de bolinhas de cor (radio, com nome e foco visível, alvo de toque ≥ 44 px). Linhas 5 e 6: botão "Adicionar linha" (até 6) e "Remover" na última.
- A prévia usa o exemplo só nas linhas **obrigatórias** vazias; linha opcional vazia fica vazia (`showingExample`/`previewValues` do `CustomizerForm` ajustados).
- Os outros consumidores de `artworkFields` tratam o campo de escolha: `PersonalizationLive` (banner ao vivo) e a seção de página do painel só usam campos de texto e ignoram os de escolha; `ProductWaiting` usa os defaults.
- Texto da página: `fieldsCopy` ganha o caso "linhas" ("Escreva as linhas da sua estampa", "Conferi as linhas e as cores").

### Passos de painel (dados, com o login do dono)
1. Importar `lendas.origens.json` em `/admin/estampas`, conferir a prévia, "Salvar como modelo".
2. No modelo Lendas, ligar a arte (`studioArts`) e **manter** `lineGroup` e `fields` (a volta ao formulário de hoje).
3. Publicar o modelo; fazer um pedido de teste e cancelar.

## Fase 2: Seu bairro (resumo; detalho depois que a fase 1 estiver no ar)
- **Escolha de texto:** `SlotChoice.target: "text"`, com `{artigo}` no `template` ("LÁ {artigo} {bairro}"), opções DE, DA, DO. Reaproveita todo o campo de escolha da fase 1.
- **Camada de mapa** (`kind: "map"`, nova em `model.ts`): `{ x, y, width, cityField, … }`. Ela desenha o estado da cidade escolhida e pinta o município. `renderer.ts` desenha com `Path2D` (navegador e servidor com o mesmo código); sem cidade escolhida, mostra o exemplo (Scharlau, São Leopoldo).
- **Uma base só para RS, SC e PR** (ajuste da spec: o mapa acompanha o estado da cidade; três bases obrigariam o cliente a escolher a arte pelo estado). Os dados vêm de `scripts/malha-sul.mjs` (revisado em 04/12: `scripts/build-malhas.mts`, um arquivo por estado, 27 estados, sem destaque do município), que baixa a malha do IBGE, simplifica os traços e grava `src/lib/print-studio/maps/sul.json` (alvo: ≤ 400 KB juntos, carregado só na página do modelo). A conferência roda nos 1.191 municípios: cada código da lista de cidades tem desenho.
- **Aviso** (R8) logo abaixo da prévia, só nas bases com camada de mapa.
- **Conferência visual:** Scharlau (já temos a camiseta de referência), São Leopoldo, Foz do Iguaçu, Florianópolis e o município menor de cada estado.

## Erros, tempos, repetição
- Fonte não abre: o estúdio já mostra "A fonte não abriu" e a página fica no formulário de hoje.
- Base não carrega: formulário de hoje (R12), com teste.
- Cor fora da paleta, linha fora de ordem ou texto fora das letras da fonte: erro de campo, no navegador e no servidor.
- Pedido de teste em produção: cancelado no mesmo dia.

## Concorrência e estado
- Nada novo no servidor. A solicitação já é gravada uma vez por envio (limite por IP existente). A base é imutável: o cliente nunca muda posição, fonte nem tamanho.

## Requisito → implementação → teste
| Req | Onde | Teste |
| --- | --- | --- |
| R1 | `scripts/lendas-base.py` (camadas, fonte, tamanho, passo); renderizador existente | `scripts/lendas-previa.mts` contra o `gerar_estampa_escrita.py`; teste de unidade da base: 6 camadas, fonte embutida, `boxWidth` |
| R2 | `optional` + validação de ordem; "Adicionar/Remover linha" | `customization-artwork-fields.test.ts`: 4 linhas ok, 6 ok, linha 6 sem 5 recusada, 3 linhas recusada |
| R3 | `SlotChoice` (cor); bolinhas na tela; `fieldEdits` | teste: cada linha sai na cor escolhida; padrão é a cor da posição; componente: escolher cor muda o desenho |
| R4 | `validateArtworkFields` (servidor e navegador) | teste: cor fora da paleta, 7ª linha, caractere que a fonte não desenha, texto com `<`/`>` |
| R5 | `RequestArtwork.fields` com `cor1…cor6` + `layers` com a cor; painel mostra o nome da cor | teste: pedido guarda texto e cor por linha; `loadRequestArtwork` recompõe a mesma arte |
| R10 | base imutável; `composeArtwork` só troca texto e cor | teste: posição, fonte e tamanho iguais antes e depois de editar |
| R11 | nenhuma chamada nova à INK | teste existente de "só solicitação" cobre Lendas |
| R12 | `studio = firstBase && studioArts.length` | teste: sem a base, o Lendas renderiza o `lineGroup` de hoje |
| R13 | `ModelPrice` e `hub.ts` inalterados | teste de preço existente com o Lendas |
| R14 | `problemWith` + `NAME` + lista de palavras do pedido | testes existentes + o caso do Lendas |
| R6–R9 | fase 2 | detalhados na fase 2 |

## Trade-offs
- **Seis camadas fixas** em vez de uma camada multilinha com `lineColors`: a multilinha pediria um campo de várias linhas, cor por linha dentro da camada e mudanças maiores no renderizador. As seis camadas reaproveitam o desenho e a validação de hoje. Custo: o número máximo de linhas fica gravado na base (6, o mesmo limite de hoje).
- **Bloco centrado na horizontal pela linha mais larga** (`blockCenter` + `groupId`, opção nova e opt-in do desenho, 15 linhas): sem ela, as linhas curtas ficariam coladas à esquerda na camiseta, e a loja mostra o bloco centrado (a INK corta a margem do PNG do gerador). O desenho das outras bases não muda.
- **Arte que cresce para baixo** em vez de centrar o bloco na vertical: é como as artes do Lendas já saem do gerador. Se o dono preferir o bloco centrado, a base muda de posição (um número por camada), sem código.
- **Campo de escolha genérico** (cor agora, DE/DA/DO depois) em vez de dois campos especiais: uma peça só, validada num lugar só.
- Com 10x mais modelos: `artworkFields` virava um arquivo de tipos de campo (texto, cidade, placa, escolha) em vez de `if` por `input`.
