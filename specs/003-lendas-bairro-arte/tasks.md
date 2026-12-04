# Tarefas: Lendas e "Seu bairro" em modo Arte

Spec: [spec.md](spec.md) · Plano: [plan.md](plan.md)

Regra de todas: ao fim de cada tarefa, rodar `npm run typecheck`, o vitest da área e o `eslint` dos arquivos tocados, ler o próprio diff (no máximo 5 pontos: o que mudou, o que cada parte não óbvia faz, se seguiu o `How`, riscos) e só então commitar (`<tipo>: <título>`, em português). Nada de merge, deploy, publicação no painel ou pedido de teste em produção sem o OK do dono. PR com o corpo em português e capturas de 1440×900 e 390×844 do que muda. Testes que leem `data/generated` precisam da cópia local (ver T1). A licença da Handelson Six para uso na web foi confirmada pelo dono em 03/12/2026.

## PR 1 · Lendas (`feat/arte-lendas-bairro`, worktree `useorigens-arte-ao-vivo`)

- [x] **T1. Worktree em dia e spec no repo** (entrega)
  - How: trazer a `main` (traz o #214) para a branch com `git merge origin/main`; copiar `data/generated`, `data/admin-dev` e `.env.local` do checkout principal e clonar `node_modules` com `cp -cR`; commitar `specs/003-lendas-bairro-arte/` sozinho.
  - Verify: `npm run typecheck` e `npx vitest run tests/unit/customization-artwork-fields.test.ts tests/unit/customizer-form.test.ts` passam antes de qualquer mudança.
- [x] **T2. Tipos do campo de escolha e da linha opcional** (R3, R4)
  - How: em `model.ts`, `TextSlot` ganha `optional?: boolean` e `choice?: SlotChoice` (`{ field, label, target: "color", options: {value,label}[], default }`); o `slot()` do `parseProject` valida: 2 a 8 opções, cores `#RRGGBB`, `default` entre as opções, `field` no padrão dos campos e diferente do campo do texto e dos outros `choice` da base.
  - Verify: teste novo em `print-studio.test.ts`: base válida passa; recusa `default` fora das opções, cor inválida, 1 e 9 opções, `field` repetido, `target` desconhecido; as bases de Placa e Natal continuam abrindo.
- [x] **T3. Campos e textos da arte com escolha e linha opcional** (R2, R3, R10)
  - How: em `artwork.ts`, `ArtworkField` ganha `optional`, `options` e `for`, e `input` aceita `"choice"` e `"line"` (a linha do Lendas: letras, números e , . ' - & ! ?, até 18; a regra de nome dos sobrenomes não deixaria "PAI,"); `artworkFields` devolve o texto e, logo depois, o campo de escolha ligado a ele (`linha1, cor1, linha2, …`); `fieldEdits` usa a cor escolhida (se estiver nas opções) no lugar da cor da base e gera texto vazio para linha opcional vazia; `initialFieldValues` põe o `default` da escolha.
  - Verify: `customization-artwork-fields.test.ts` com uma base de 6 camadas no formato do Lendas: ordem dos campos, cor padrão por posição, cor escolhida vai para a camada certa, linha opcional vazia não desenha, posição/fonte/tamanho iguais antes e depois.
- [x] **T4. Validação e resumo da escolha, no navegador e no servidor** (R2, R4, R5, R14)
  - How: `validateArtworkFields` aceita linha opcional vazia, recusa uma linha opcional preenchida depois de uma vazia ("Preencha a linha 5 antes da linha 6"), recusa escolha fora das opções e trata escolha ausente como o `default`; `fieldDisplay`/`fieldsSummary`/`fieldAnswer` mostram o **nome** da opção; o `RequestArtwork.fields` guarda `cor1…cor6` com o valor `#RRGGBB`.
  - Verify: testes: 4, 5 e 6 linhas ok; 3 recusada; 6 sem 5 recusada; cor fora da paleta recusada; `<`/`>` e caractere de controle recusados; o pedido guarda texto e cor por linha; `loadRequestArtwork` recompõe a mesma arte (`customization-artwork-action.test.ts`).
- [x] **T5. Fonte Handelson Six no estúdio** (R1)
  - How: copiar `arte-lojas/font/handelson/handelson-six.otf` para `assets/print-studio/fonts/HandelsonSix-Regular.otf`; registrar em `font-server.ts` (`font-handelson-six`, peso 400); anotar a origem e a confirmação de licença do dono no `FONTES-GOOGLE.md` (ou arquivo vizinho).
  - Verify: `print-studio-fonts.test.ts` lista a fonte e o servidor a registra em `GlobalFonts` sem erro; teste de cobertura: todas as letras Latin-1 do `NAME` têm glifo (já conferi: nenhuma falta).
- [x] **T6. Base do Lendas e prévia de conferência** (R1, R10)
  - How: `scripts/lendas-base.py` (Pillow, como `placa-base.py`) grava `lendas.origens.json`: tela 4270×4900, fundo transparente, seis camadas `linha1…linha6` com a fonte embutida, `upper`, esquerda, `boxWidth` na largura útil, tamanho 634 px (a escala 634/822 do gerador), passo de 560/822 (o do gerador quando há Q), espaçamento calculado para a tinta sair com a largura do gerador, folga no topo para o til, bloco centrado na tela (`groupId` + `blockCenter`, opção nova e opt-in do desenho: linhas alinhadas à esquerda entre si, centradas pela linha mais larga), linhas 5 e 6 `optional`, escolha de cor com as 6 cores do `gerar_estampa_escrita.py`; `scripts/lendas-previa.mts` desenha a base com o renderizador do site.
  - Verify: `parseProject` abre o JSON; com "PAI, / GAÚCHO / PESCADOR / CHURRASQUEIRO" e com 6 linhas, a prévia do site e a do `gerar_estampa_escrita.py` (mesmas palavras) lado a lado: proporções e cores iguais, til do "MÃE" inteiro, o Q não esconde a linha de baixo (calibrar o passo olhando as imagens); `python3 scripts/lendas-base.py` roda do zero.
- [x] **T7. Tela: linhas com bolinhas de cor, adicionar e remover** (R2, R3, R10)
  - How: em `ArtworkFields` (`ArtworkEditor.tsx`), o campo com `for` vira parte do bloco da linha: input + fileira de bolinhas (`role="radiogroup"`, nome da cor, foco visível, alvo ≥ 44 px); linhas opcionais aparecem com "Adicionar linha" (até 6) e "Remover" na última; em `CustomizerForm`, `showingExample` e `previewValues` só usam o exemplo nas linhas obrigatórias; `fieldsCopy` ganha os textos de "linhas" ("Escreva as linhas da sua estampa", "Conferi as linhas e as cores").
  - Verify: `customizer-form.test.ts`: escolher cor muda o desenho da prévia; adicionar até a 6ª e remover; linha opcional vazia fica vazia na prévia; leitor de tela lê "Cor da linha 2: Dourado"; capturas desktop e celular com o Lendas de teste.
- [x] **T8. Outras telas que leem os campos e a volta ao formulário de hoje** (R12, R13)
  - How: `PersonalizationLive`, a seção de página do painel e `ProductWaiting` ignoram campos de escolha (usam o `default`); a tela da solicitação no painel mostra "Cor da linha 1: Laranja" com o nome da opção; o fallback precisou de código (o plano supunha que já existia): `CustomizerPageView` mostra o formulário de linhas, em vez de "base indisponível", quando a base não abre e o modelo mantém `lineGroup`/`fields`; `submitCustomizationAction` aceita o envio sem arte nesse caso (modelos só com editor, como Natal e Placa, seguem exigindo a arte); o resumo da solicitação traz o nome da cor e pula as linhas vazias (`artworkAnswerLines`); o banner ao vivo não "digita" a cor nem mostra o exemplo de uma linha opcional vazia.
  - Verify: teste novo: modelo com `lineGroup` + `studioArts` e base que não carrega mostra o formulário de linhas de hoje; teste do preço (`model-price.test.ts`) com o Lendas; `personalization-hub.test.ts` com o Lendas com e sem `studioArts`.
- [x] **T9. Verificação ponta a ponta local, documentação e PR 1** (R1–R5, entrega)
  - How: servidor local com pacote de teste que traga o Lendas com a base; digitar, trocar cores, adicionar e remover linha, enviar a solicitação (a chave `PERSONALIZACAO_SO_SOLICITACAO` ligada) e abrir a solicitação no painel de teste; `docs/personalizacao-editor.md` ganha a seção "Lendas: linhas e cores" (como trocar a base, a paleta e o limite de linhas); `gh pr create` em português.
  - Verify: capturas 1440×900 e 390×844; `npm run typecheck`, `npm run lint` e `npx vitest run` sem falha nova (as 2 falhas antigas de `pg-stores.test.ts` e o erro antigo de lint do `CityJourney.tsx` não contam); PR aberto.
- [x] **T10. Passos de painel do Lendas** (dados, com o login do dono, depois do PR 1 no ar)
  - How: importar `lendas.origens.json` em `/admin/estampas`, conferir a prévia, "Salvar como modelo"; no modelo Lendas ligar a arte (`studioArts`), **manter** `lineGroup` e `fields`; olhar o rascunho antes de publicar (publicar leva mudanças de terceiros); publicar o modelo; pedido de teste e cancelar no mesmo dia.
  - Verify: `/sul/personalizar/lendas` no ar com prévia ao vivo, cor por linha e preço, no desktop e no celular; pedido de teste chega na fila com o texto e a cor de cada linha, e a arte abre no estúdio.

## PR 2 · Seu bairro (`feat/arte-bairro`, worktree novo a partir da `main` depois do PR 1)

- [x] **T11. Escolha que preenche o texto (DE, DA, DO)** (R6)
  - How: `SlotChoice.target` aceita `"text"`; o `template` usa `{artigo}` (ex.: "LÁ {artigo} {bairro}"); `fieldEdits` troca `{artigo}` pelo valor escolhido; `default` = "DE".
  - Verify: testes de `parseProject` e de `fieldEdits` ("LÁ DE SCHARLAU", "LÁ DA SCHARLAU", "LÁ DO CENTRO"); recusa `{artigo}` sem escolha ligada.
- [x] **T12. Dados dos mapas de RS, SC e PR** (R7)
  - How: `scripts/malha-sul.mjs` (hoje `scripts/build-malhas.mts`, dos 27 estados em arquivos separados: T17) baixa a malha municipal do IBGE (`api/v3/malhas/estados/{43,42,41}?intrarregiao=municipio`), simplifica os traços (limite de tamanho, ≤ 400 KB juntos) e grava `src/lib/print-studio/maps/sul.json` com o contorno do estado e o desenho de cada município por código IBGE.
  - Verify: os 1.191 códigos de `data/geo/municipios-brasil.json` (RS, SC, PR) têm desenho; o arquivo pesa no máximo o limite; o script roda do zero.
- [x] **T13. Camada de mapa no estúdio** (R7, R10)
  - How: o mapa é uma camada de imagem com `map` (`slot` de cidade, cores de traço e de destaque; a imagem só dá a proporção da caixa), o que deixa o estúdio e a lista de camadas como estão, em vez de um terceiro tipo de camada; `parseProject` valida; `renderer.ts` desenha com `Path2D` o estado da cidade escolhida e pinta o município (o mesmo `paintProject` serve ao navegador e ao servidor); sem cidade, mostra o exemplo; os dados do mapa carregam sob demanda, só na página do modelo.
  - Verify: testes de `parseProject` e de desenho (navegador simulado e servidor `renderProjectPng`): Scharlau/São Leopoldo, Foz do Iguaçu, Florianópolis e o menor município de cada estado, comparados por imagem; as bases de Placa, Natal e Lendas desenham igual a antes.
- [x] **T14. Base do "Seu bairro" e aviso na página** (R6, R7, R8, R9)
  - How: `scripts/bairro-base.py` grava `bairro.origens.json` com a camada de mapa, "LÁ {artigo} {bairro}" na Kesong (`font/xiangcui-kesong`, fonte registrada como no T5), campo de cidade, campo de bairro e a escolha DE/DA/DO; `fieldsCopy` e o formulário mostram, abaixo da prévia, "Esta é só uma prévia para você visualizar. A arte final é criada pela nossa equipe depois do pedido." quando a base tem camada de mapa; a solicitação guarda cidade, estado e bairro como hoje.
  - Verify: testes do aviso (aparece só em base com mapa), do envio e do pedido; prévia local de Scharlau (referência) e de outra cidade de cada estado; capturas 1440×900 e 390×844; PR 2 aberto.
- [x] **T15. Passos de painel do "Seu bairro"** (superado pelo T15 refeito, abaixo) (dados, com o login do dono, depois do PR 2 no ar)
  - How: importar `bairro.origens.json`, salvar como modelo, ligar a arte ao modelo "Seu bairro" (`cz-ded831b5`) mantendo os campos de hoje como volta; publicar; pedido de teste e cancelar.
  - Verify: `/sul/personalizar/seu-bairro` no ar com prévia ao vivo (mapa do estado, município pintado, DE/DA/DO), aviso e preço; pedido de teste na fila.

## Fora das tarefas (continua com o dono)
- Publicar o "Preço mostrado" 129,90 nos 4 modelos (pedido separado, não é desta spec).
- Tags de município nas artes da INK.
- A chamada do bairro na home vive no tema Natal da Sul: ao voltar para Original, Editorial ou Black Friday ela não vem junto (copiar a seção para o tema).

## Revisão de 04/12 (R7: só a escrita, sem mapa)
- [x] **T16. Prévia do Seu bairro só com texto e sublinhado, uma base por região** (R7, R8, R10)
  - How: `TextLayer.underline` (traço, ponto na ponta, `skip` de palavras: o traço começa no nome, depois de "LÁ DE") desenhado pelo mesmo `paintProject`; `TextSlot.silent` faz a pergunta da cidade valer para o pedido sem imprimir; `scripts/bairro-base.py` gera as 6 bases (3 regiões × escura/clara) com a cor do sublinhado de cada região do `UF_CONFIG` do gerador.
  - Verify: testes do sublinhado (começo, fim, ponto, sem palavra, redimensionar), do `silent` e do aviso; prévias das 6 bases conferidas contra uma arte da Origem (traço 35 px abaixo da linha de base); ida e volta das bases pelo modelo com diferença zero.
- [x] **T17. Mapa limpo do estado e quebra de linha da Origem no Seu bairro** (R7)
  - How: os dados passam a um arquivo por estado (27, 1,1 MB; só o escolhido é baixado); `MapSpec` perde o destaque; `TextLayer.lead` quebra a linha pela largura, como `calcular_linhas`; o estado escolhido chega à prévia pela chave `cidade:uf` antes de a cidade ser escolhida.
  - Verify: `print-studio-map`, `print-studio-lead` (os mesmos casos do `calcular_linhas`, com a fonte real) e `seu-bairro-arte`; prints em `docs/screenshots/bairro-arte/`.
- [x] **T15 (refeito de novo). Passos de painel do Seu bairro com as bases novas (texto, sublinhado e mapa)** (04/12/2026)
  - Feito: bases `seu-bairro-sul-escura` e `-clara` importadas e ligadas ao modelo da Sul; publicado pelo dono (releases 276 e 278). Pedido de teste da Sul enviado e cancelado (HPN7VKFA).
- [x] **T18. Seu bairro e Lendas nas três regiões** (04/12/2026, pedido do dono: "demais lojas também precisam")
  - How: "Copiar de outra região" (Sul → Norte e Centro-Oeste) cria cada modelo como rascunho desativado; no Seu bairro, ligar as bases da própria região (`seu-bairro-norte-*` e `seu-bairro-centro-oeste-*`, que só mudam a cor do sublinhado) e um criativo por região como "Mockup da página" (Belém/Nazaré e Goiânia/Setor Bueno, com o mapa a cerca de 40% da largura da camiseta); no Lendas, as mesmas bases da Sul. Chamada da home: "Aparece em" da seção "Peça a estampa do seu bairro" com as três regiões (a home de Norte e Centro-Oeste segue a da Sul).
  - Verify: releases 280 e 281 (Seu bairro Norte e Centro-Oeste) e a publicação do Lendas e da home conferidas no ar, no desktop e no celular; um pedido de teste por modelo e região (Seu bairro: Sul, Norte e Centro-Oeste; Lendas: Sul, Norte e Centro-Oeste), todos cancelados.

