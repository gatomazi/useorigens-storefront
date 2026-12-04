# Spec 003: Lendas e "Seu bairro" em modo Arte

Status: **aprovada pelo dono em 03/12/2026** (R7 ajustado no plano e revisado em 04/12) · Date: 2026-12-03 · Pedido do dono: "precisamos manter um padrão, placa da cidade e sobrenome já estão. Agora precisaríamos deixar lendas e bairro também… adicionar a fonte e modificar apenas a escrita no modo Arte conforme a pessoa digita, e permitir trocar as cores no lendas para cada linha. O projeto arte-lojas tem como é feito as escritas, dá pra pegar a fonte de lá e a base das escritas."

## O pedido, em duas frases
Placa e Natal mostram a estampa mudando enquanto o cliente digita (modo Arte), com fonte, posição e cor travadas. Lendas e "Seu bairro" ainda são formulários com uma foto parada; o dono quer os dois no mesmo padrão, e no Lendas quer também escolher a cor de cada linha.

## Respostas do dono (03/12/2026)
1. A textura "desgastada" do Lendas **faz parte da fonte**: não há camada por cima.
2. "Seu bairro": **mapa do estado + "LÁ DE {bairro}"**, com um aviso de que a arte final é criada depois e a prévia é só para visualizar.
3. Cores do Lendas: as **padrão do código de geração do `arte-lojas`**.
4. Envio: **só solicitação**, como hoje.
5. Ordem: **Lendas primeiro**, depois "Seu bairro".
6. "DE", "DA" ou "DO": **o cliente escolhe**, para combinar com o nome do bairro.
7. Município pintado no mapa: **sim, se o custo for baixo**. Custo medido em 03/12 (ver R7): é baixo, então entra.

## O que existe hoje (verificado no código e no `arte-lojas`)
- Modo Arte: uma *base* do estúdio (`.origens.json`) tem camadas de texto com *campo* (`slot`); a loja mostra um input por campo, a prévia redesenha a camiseta na hora e o servidor desenha a mesma arte. Só o texto muda: o resto fica travado, **inclusive a cor**.
- Já existem campos de **cidade** (lista do IBGE) e de **placa**. **Não existe** campo de várias linhas nem cor escolhida pelo cliente.
- **Lendas no `arte-lojas`** = `gerar_estampa_escrita.py`: fonte **Handelson Six** (`font/handelson/handelson-six.otf`), texto em maiúsculas, alinhado à esquerda, uma palavra por linha, espaçamento entre letras e entre linhas negativos, linha que passa da largura encolhe sozinha. **Cores por linha, nesta ordem:** laranja `#D46A3A`, dourado `#C9A33A`, verde-azulado `#2F6F68`, cinza `#9A9A9A`, azul `#026495`, bege `#D6C1A3`. A arte é a mesma para camiseta clara e escura.
- **Origem no `arte-lojas`** = `gerar_arte_completa.py`: "LÁ DE {CIDADE}" na fonte **Kesong** (`font/xiangcui-kesong`), mapa do estado em `svg_estados`, posição do município em `arte-completa/posicionamento-*.png`. A Sul tem RS, SC e PR.
- A INK está com a criação de produto pela API desligada: tudo é **solicitação** (chave `PERSONALIZACAO_SO_SOLICITACAO` ligada).

## Requisitos

### Fase 1: Lendas
- R1: Quando o cliente digita uma linha do Lendas, a camiseta da prévia mostra a linha em maiúsculas na Handelson Six, com o mesmo visual dos produtos Lendas que já estão na loja, na hora. (Como encaixar no espaço fixo da estampa fica para o `plan.md`: o gerador do `arte-lojas` deixa a largura crescer; aqui ela é fixa.)
- R2: O Lendas tem de 1 a 6 linhas, começando com 4 na tela; o cliente adiciona e remove dentro desse intervalo e a prévia acompanha. Cada linha tem até 18 caracteres. (Conferido em 03/12 no modelo no ar: `min` 1, `initial` 4, `max` 6, `maxLength` 18; a primeira versão desta spec dizia "4 a 6" por engano.)
- R3: Cada linha tem uma cor que o cliente escolhe entre as **6 cores da paleta** acima; a prévia muda na hora. Cada linha começa na cor da sua posição (1ª laranja, 2ª dourado, 3ª verde-azulado, 4ª cinza, 5ª azul, 6ª bege).
- R4: O servidor refaz a mesma arte da prévia e recusa cor fora da paleta, linha fora do limite e caracteres que a fonte não desenha.
- R5: A solicitação do Lendas guarda o texto e a cor de cada linha e a arte desenhada (a mesma da prévia), para a equipe não refazer. (Reaproveita o que já existe: a solicitação guarda `values.artwork` e o painel abre a arte no estúdio; o novo é carregar várias linhas e a cor de cada uma.)

### Fase 2: Seu bairro
- R6: Quando o cliente escolhe a cidade, escolhe "DE", "DA" ou "DO" e digita o bairro, a prévia mostra "LÁ {DE|DA|DO} {BAIRRO}" na fonte Kesong da Origem, na hora. Começa em "DE", que combina com qualquer nome.
- R7 (revisado em 04/12, duas vezes, por pedido do dono): a prévia segue a arte da Origem. No alto, "LÁ {DE|DA|DO} {BAIRRO}" na fonte da arte, com o **sublinhado do nome** (ele cresce com o texto) e a **quebra de linha da Origem**: uma linha se couber na caixa; senão "LÁ DE" numa linha e o nome na de baixo; senão o nome dividido onde as duas linhas ficam mais parecidas. Embaixo, o **mapa limpo do estado que o cliente escolheu** (todos os municípios em traço fino, nenhum marcado), que aparece assim que o estado é escolhido, antes da cidade, e vale para os 27 estados. Sem estado, sem mapa. Motivo da primeira revisão: com o mapa só de RS, SC e PR, um cliente de outro estado acharia que não dá para fazer a estampa dele; motivo da segunda: o dono quer a imagem do estado dele, só sem marcar o município. **Uma base por região** (Sul, Norte, Centro-Oeste), cada uma com a cor do sublinhado da região na Origem (bege/oliva, verde/azul, laranja/marrom; a primeira cor na camiseta escura, a segunda na clara). A cidade continua sendo perguntada e guardada no pedido. O município marcado e o fio até ele ficam para a arte final da equipe.
- R8: Perto da prévia aparece o aviso: "Esta é só uma prévia para você visualizar. A arte final é criada pela nossa equipe depois do pedido." (ASSUMPTION: texto meu, o dono ajusta.)
- R9: A solicitação do "Seu bairro" guarda cidade, estado e bairro, como hoje. A prévia não é prometida como arte final.

### Os dois
- R10: Fonte, posição e tamanho das bases ficam travados; o cliente só muda o texto (e, no Lendas, a cor das linhas).
- R11: O envio continua sendo solicitação, sem INK.
- R12: Se a base de um modelo faltar ou não carregar, a página cai no formulário de hoje, sem erro.
- R13: O preço (R$ 129,90) continua na página do modelo e no card.
- R14: As regras de texto de hoje valem nos dois (letras latinas com acentos, limites, lista de palavras ofensivas onde já se aplica).

## Riscos que a spec já conhece
- A Handelson Six precisa desenhar todas as letras do português (Ç, Ã, Õ, acentos). O estúdio já confere a cobertura Latin-1 de cada fonte ao preparar a base; se faltar glifo, o campo recusa a letra em vez de desenhar um quadrado (R4).
- A fonte vai ser servida ao navegador de todo visitante para a prévia ao vivo. `font/handelson/` tem só o `.otf`, sem arquivo de licença: conferir se a licença permite uso na web (a Kesong e as fontes de Placa/Natal já estão nessa situação).
- O estúdio hoje não tem campo de várias linhas nem campo de escolha para o cliente: são peças novas e mexem em `schema`/`artwork.ts`, no editor de bases e no servidor. A **cor de cada linha** (Lendas) e o **DE/DA/DO** (bairro) são o mesmo tipo de campo, "escolha uma entre N", então a peça é construída uma vez na fase 1.
- O mapa pintado é uma camada nova do estúdio (hoje só existem texto e imagem). Ela precisa ser desenhada igual no navegador e no servidor, e conferida contra os municípios de RS, SC e PR (1.191 no total).
- Só dá para testar a arte final na loja de produção para Natal e Placa (a base não existe no ambiente local); para Lendas e "Seu bairro" eu crio as bases no repositório, então testo local.

## Fora do escopo
Compra direta/produto na INK; o cliente mudar fonte, posição ou tamanho; cores fora da paleta; município marcado no mapa (R7); arte final do bairro feita pelo site. O Seu bairro e o Lendas valem nas três regiões (Sul, Norte e Centro-Oeste) desde 04/12/2026; o Seu bairro usa uma base por região.
