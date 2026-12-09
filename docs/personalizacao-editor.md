# Editor de personalização do cliente

Um modelo de personalização pode usar uma base do [Estúdio de estampas](estampas.md). Nesse modo, o cliente edita a arte em `/{region}/personalizar/{slug}`, confere a prévia e envia uma solicitação para a equipe. O envio não é uma compra, não reserva um produto, não cria produtos automaticamente e não envia mensagens ao cliente.

## Preparar e publicar

1. Em `/admin/estampas`, prepare a composição e use **Salvar como modelo**. O salvamento cria uma base imutável com suas camadas, imagens e fontes incorporadas.
2. Abra `/admin/personalizacao/[id]` e, na seção **Editor de arte para o cliente**, adicione a arte com essa base (veja [Várias artes numa página](#várias-artes-numa-página)).
3. Salve o rascunho do modelo de personalização. Use a prévia interativa para trocar textos, fontes e cores e testar o formulário. **Testar o envio (prévia)** não registra uma solicitação.
4. Publique o modelo de personalização para disponibilizar o vínculo na loja, respeitando os requisitos de ativação já existentes.

Quando há uma arte vinculada, os controles da arte substituem os campos de texto e o grupo de linhas do formulário público. Sem vínculo, o formulário anterior continua em uso. Os campos de contato, a confirmação de uso do contato e o acompanhamento da solicitação continuam iguais.

## O que o cliente pode editar

- Cada camada de texto visível oferece texto, fonte e cor. São permitidos até **200 caracteres por texto**, sem ultrapassar a quantidade de linhas daquele texto na base.
- **Fonte** oferece as fontes padrão do estúdio e as fontes incorporadas à base. **Mont** aparece uma única vez; ao escolhê-la, **Variação** mostra seus cortes incorporados àquela base, como **Extraleve**, **Regular**, **Regular itálico**, **Negrito** e **Pesado**. Cada escolha usa o arquivo real do corte. O cliente não envia novos arquivos de fonte nem acessa cortes ausentes da base.
- Posições, logos, imagens e dimensões seguem a composição original. Textos longos diminuem proporcionalmente para caber na largura disponível.
- A prévia acompanha as escolhas. Ela abre **Na camiseta**: a arte sobre a foto de uma camiseta lisa (nove cores, em `public/personalizacao/camisetas/`; lista em `src/lib/customization/shirts.ts`, com o enquadramento 800 × 820 dos mockups da INK), na área de estampa medida num mockup da INK (`.printArea` em `ArtworkEditor.module.css`), então ela aparece no tamanho e no lugar em que a INK mostra (um logo de peito fica no peito). **Só a arte** mostra a arte ampliada. Quando a arte não tem versão clara e escura, a cor da camiseta (ou do fundo) na prévia serve só para conferir o contraste; não muda o produto nem compõe o PNG.

## Várias artes numa página

Um modelo pode oferecer várias artes (até 8), e o cliente escolhe qual personalizar. Cada arte tem uma ou mais **versões** (até 3, por exemplo Adulto e Infantil, com nome obrigatório quando há mais de uma) e cada versão tem a base para **camisetas escuras e coloridas** e, opcional, a base para **camisetas branca e cinza** (a arte em tinta escura). A página mostra **Escolha a arte** com mais de uma arte e **Versão** quando a arte tem mais de uma. **Veja em outra cor de camiseta** troca a foto entre as nove cores só para visualizar (a cor o cliente escolhe na compra): nas camisetas branca e cinza aparece a base "branca e cinza", nas demais a outra. No celular, os seletores ficam logo abaixo da prévia.

- Todas as bases do modelo precisam pedir os mesmos campos (por exemplo, só o sobrenome): o cliente escreve uma vez e troca de arte sem perder o que escreveu. O painel recusa o salvamento quando não pedem.
- A página leva só a base da primeira arte (cada base carrega a arte em tamanho real, de 0,5 a 4 MB). As outras são buscadas quando o cliente as escolhe, e só as bases do próprio modelo publicado são servidas.
- A solicitação registra a **Arte escolhida** (por exemplo, "Eu vim pela ceia · Infantil · Eu vim pelo presente"), sem a cor da camiseta, e o nome da base que estava na prévia. O produto leva as duas versões: arte escura nas camisetas branca e cinza, arte clara nas demais.

O cliente informa nome, ao menos um canal de contato e a confirmação solicitada. **Salvar e enviar solicitação** guarda as escolhas na fila existente e mostra uma referência. O link **Ver minha solicitação** também apresenta a prévia da arte, além do resumo e do andamento. Não há galeria pública, upload de PNG pelo cliente nem geração de produto nessa etapa.


### No celular (95% do acesso)

A página segue uma ordem só: título com uma frase, prévia na camiseta (com **Tela cheia**), os quadradinhos de cor, **1. Escolha a arte** (miniaturas com "Silva", servidas recortadas por `/api/personalizar/{região}/{modelo}/miniatura/{base}`, só para bases do modelo publicado; na prévia do painel, `/admin/estampas/miniatura/{base}`), **Versão** (miniaturas com "Adulto" / "Infantil"), **2. Escreva o sobrenome** e **3. Como falamos com você?**. O aviso de que não é compra aparece uma vez, curto, junto do botão.

- **Textos de apoio num "i"** (`InfoTip`): como escrever o sobrenome, a cor só para visualizar (e que a equipe confere a arte), o limite de artes por solicitação, quais contatos informar, como o contato é usado e o que acontece ao enviar. O "i" abre a dica com um toque, ela é anunciada a leitores de tela e fecha com Esc ou com um toque fora. A dica do sobrenome também é a descrição do campo para leitores de tela. Com um campo só, o rótulo do campo fica só para leitores de tela (o título da etapa já diz), e o contador de letras aparece a partir de 5 letras do limite.
- O sobrenome começa **vazio** ("Ex.: Silva"); enquanto vazio, a prévia mostra o exemplo e avisa "É só um exemplo. Escreva o seu sobrenome", que leva ao campo.
- **Ver como ficou na camiseta** (logo abaixo do campo, só no celular, na cor da região: o oliva da barra do topo no Sul) e **Tela cheia** abrem a prévia em tela inteira com o campo em cima (cabe acima do teclado) e as cores embaixo, em no máximo duas linhas e sem rolar para o lado: dá para escrever e ver ao mesmo tempo. As artes e versões não aparecem ali, para um toque não trocar a arte escolhida; elas ficam só na página. Só o miolo da tela cheia rola; o cabeçalho com **Pronto** fica sempre visível (a janela é `overflow-clip`, e o miolo é `relative` para conter os botões de opção invisíveis das cores e das artes, que antes esticavam a janela em celulares mais baixos e levavam o cabeçalho embora).
- A fileira **Na camiseta · Só a arte · Tela cheia** quebra linha quando falta espaço (celular de 320 px).
- **Várias artes na mesma solicitação**: "Incluir outra arte com o mesmo sobrenome" (até 4, por exemplo Adulto e Infantil). A solicitação guarda a primeira em `values.artwork` e as outras em `values.moreArtwork`; o resumo numera as artes, e o painel mostra e abre cada uma no estúdio (`/admin/estampas?solicitacao=…&arte=2`).
- O texto das bases geradas traz o exemplo do campo ("Silva"), então a miniatura salva pelo estúdio já mostra o exemplo.
## Bases com campo (só o sobrenome)

Uma camada de texto pode ter um **campo** (`slot` em `model.ts`): um modelo de texto com `{campo}`, como `NATAL DOS {sobrenome}`, um rótulo, um limite de caracteres e a caixa das letras (`upper`, `title` ou `none`). Se a base tem pelo menos uma camada com campo, a loja mostra **um input por campo** (camadas com o mesmo campo compartilham a resposta) e **trava todo o resto**: textos, fontes, cores e posições. O navegador envia só `{ sobrenome: "..." }`; o servidor monta os textos a partir da base.

- Aceita letras latinas (com todos os acentos do português), espaço, hífen, apóstrofo e ponto. Maiúsculas ou inicial maiúscula são aplicadas automaticamente; em `title`, "da", "dos", "de" etc. ficam minúsculos no meio do nome.
- **Caixa fixa** (`boxWidth`): o texto alinha dentro da caixa, então um nome centralizado continua no eixo da arte, e diminui para caber quando é longo. A linha de base é ancorada na altura do "H", para acentos não deslocarem a composição; ao diminuir, o centro vertical se mantém.
- **Arco** (`arc`, raio em px): o texto é desenhado letra a letra num arco para cima, centrado na caixa; a largura da caixa vira o maior arco antes de diminuir. Não aplica pares de kerning entre letras.
- **Contorno** (`stroke`, px): contorno na cor do próprio texto, para encorpar uma fonte leve.
- **"dos" automático** (`dropParticle`): onde a arte já diz "dos" ("NATAL DOS {sobrenome}", ou "ceia dos" desenhado acima), um "da/das/do/dos" no começo da resposta sai, então "dos Santos" vira "NATAL DOS SANTOS". "De", "Di" e "Du" ficam, porque fazem parte de sobrenomes como De Lucca e Di Napoli. "Dos" serve para qualquer sobrenome: é o plural da família ("os Silva", "os Oliveira").
- **Quebra de linha** (`maxLines`): sobrenome composto vira linhas equilibradas, com as partículas presas à palavra seguinte ("Silva Pereira / dos Santos", "Costa / e Silva"). As linhas extras entram embaixo; no arco, em arcos concêntricos menores.
- **Arte que desce** (`pushedBy` na camada de imagem): a imagem desce a altura das linhas extras do texto indicado, então a arte embaixo do nome acompanha a quebra.
- **Tipo do campo** (`input`): sem ele, o cliente escreve letras (o sobrenome). Com `input: "city"`, escolhe o estado e depois a cidade, com autocomplete, entre os 5.571 municípios do IBGE (`data/geo/municipios-brasil.json`, gerado por `scripts/build-municipios-brasil.mts`). A resposta é guardada como `Nome/UF`, sai na arte como `UF - NOME`, e o servidor confere se a cidade existe na lista. Com `input: "plate"`, o cliente digita 3 letras e 4 números, que saem como `ABC-1234` (o hífen entra sozinho). A cidade não passa pela lista de palavras para a equipe (nomes reais como "Pau dos Ferros" e "Pau Brasil"), mas a placa passa, inclusive por siglas ofensivas de 3 letras.
- Com campos de cidade ou placa, a página fala da estampa em geral ("Personalize a estampa", "Conferi o que vai na estampa"); só as bases de sobrenome mantêm o texto do sobrenome.
- O resumo da solicitação mostra o que o cliente digitou e o **texto como sai na arte**.

O estúdio preserva esses campos ao abrir e salvar, e renderiza arco, contorno e a arte que desce, mas ainda não tem controles para editá-los: ajuste pelo `.json`.

### Página "Personalize a sua" e banner ao vivo

`/<região>/personalizar` reúne os modelos de **camiseta**: com editor de arte (botão "Personalizar") ou só por solicitação (botão "Solicitar"). Cada card mostra o **preço do modelo** (campo "Preço mostrado", ver "Preço na página do modelo"), como um card de produto; um modelo sem preço preenchido fica sem preço. Nunca promete "compra na hora", seja o modelo de compra direta ou não. Canecas e outros artigos da Uma Penca ficam só em "Outros artigos". Sem nada montado, mostra a lista simples (`src/lib/customization/hub.ts`, a mesma lista que a busca do site usa para as camisetas). Em **Personalização → Montar a página Personalize a sua**, ela vira uma página do CMS (hotpage `personalize-a-sua`, servida em `/<região>/personalizar`; o endereço `/h/` redireciona) com dois blocos só de página:

- **Banner ao vivo** (`personalization-live`): título e texto, os campos do modelo e a camiseta com a arte mudando enquanto o cliente digita. Até alguém tocar, ele "digita" sozinho os exemplos do painel (uma linha por exemplo, respostas na ordem dos campos separadas por " | ", cidade como Nome/UF; o editor aponta a linha que não serve). Para fora da tela e com "reduzir movimento". A arte só baixa quando o banner chega perto da tela, por GET cacheável (`/api/personalizar/<região>/<modelo>/base/<arte>`). O botão leva o que o cliente escreveu (não os exemplos) para a página do modelo pela sessão da aba, nunca pelo endereço (GA4 e pixel leem a URL). A cor do painel de texto é a aparência do bloco.
- **Estampas personalizáveis** (`personalization-models`): os cards dos modelos publicados.
- **Peça o seu** não é um bloco novo: é uma **Campanha** na composição **"Dividida"** (foto de um lado, texto do outro) cujo botão aponta para um modelo de personalização ("Página de personalização (um modelo)"). Sem foto própria, a imagem é a imagem de página do modelo, e a campanha some sozinha se o modelo estiver desligado ou for de outra região. Vale na página e, se o dono quiser, na **home** (Home → Componentes → Campanha regional), fora do ar até ele adicionar e publicar.
- **Link no menu**: o menu superior e o do celular ganham "Personalize" (e o cabeçalho que a loja envia às páginas de produto da INK) enquanto a página tiver ao menos um card. Nome, posição e visibilidade em **Menu → Links do bloco Comprar**.

Uma região que segue as páginas da Sul mostra o seu modelo de mesmo endereço; sem ele, o banner some.

### Placa · UF e cidade

A arte da placa cinza antiga (`~/Downloads/Estampas Personalizaveis - Lote 1.png`) vira base com `scripts/placa-base.py`, na fonte Origens Placa embutida:

```zsh
../arte-lojas/.venv/bin/python scripts/placa-base.py "$HOME/Downloads/Estampas Personalizaveis - Lote 1.png" output/placa-base   # pillow, numpy
npx tsx --conditions=react-server scripts/placa-previa.mts                                                                    # prévia exata
```

O script apaga os dois textos (o miolo da placa é preto liso) e põe uma camada de cidade (`input: "city"`, caixa dentro da moldura de cima) e uma de placa (`input: "plate"`, espaçamento fixo de 6% do tamanho, porque a fonte é mais larga que as letras do PNG). Cidade longa ("MT - VILA BELA DA SANTÍSSIMA TRINDADE") e placa larga ("WMW-8888") encolhem e continuam centradas. É uma arte só para todas as cores: na camiseta preta sobram a moldura e as letras prata. A prévia sai do mesmo desenho do servidor que cria a arte na INK, sobre camiseta branca e preta.

Para pôr no ar: o código precisa estar em produção antes da base (o estúdio antigo descartaria o tipo dos campos ao importar). Depois, importar o `.origens.json` em Estampas, **Salvar como modelo**, criar o modelo de personalização com essa arte, ligar a compra direta, escolher a categoria na INK e publicar.

### Natal em família

As artes de `~/Downloads/Estampas Familia Natal 2` vêm em pares com o mesmo desenho: o PNG ímpar é para **camiseta clara** (tinta escura) e o par para **camiseta escura** (tinta clara). Viram bases com `scripts/natal-bases.py`:

```zsh
python3 scripts/natal-bases.py "$HOME/Downloads/Estampas Familia Natal 2" output/natal-bases --preview   # pillow, numpy, scipy
```

Sai um `<slug>-clara.origens.json` e um `<slug>-escura.origens.json` por arte, com "· camiseta clara/escura" no nome. A cor do texto novo é lida do sobrenome original de cada PNG, e a posição também é medida em cada um (as duas versões diferem alguns pixels). Os critérios de apagar usam posição e tamanho, não cor, e o script para com erro se não encontrar o sobrenome no lugar esperado.

O script apaga o sobrenome do PNG (uma zona em volta do nome, incluindo o halo quase transparente que as artes trazem, preservando árvores, estrela, mesa etc.) e põe no lugar a camada com o campo. Medidas, fontes e zonas ficam no topo do script, medidas no PNG da camiseta clara.

| PNGs | Base | Texto | Fonte |
| --- | --- | --- | --- |
| 1, 2 | universitário | `{SOBRENOME}` em arco, com contorno; composto quebra em 2 arcos e a arte desce | Graduate |
| 3, 4 | eu vim pela ceia | `NATAL DOS {SOBRENOME}` | Montserrat SemiBold |
| 5, 6 | eu vim pelo presente | `NATAL DOS {SOBRENOME}` | Montserrat SemiBold |
| 7, 8 | ceia dos | `{Sobrenome}` | Caveat |
| 9, 10 | árvore (peito) | `{SOBRENOME}` espaçado | Montserrat SemiBold |
| 11, 12 | pavê ou pacumê | `NATAL DOS {SOBRENOME}` | Caveat Brush |

As quatro fontes (OFL) ficam em `assets/print-studio/fonts/` e também entram na biblioteca do estúdio. A Graduate é mais leve e larga que a letra universitária original; o contorno compensa parte disso. Para trocar por outra fonte, coloque o arquivo em `assets/print-studio/fonts/`, registre em `font-server.ts` e no `FONTS` do script, e gere de novo.

Para publicar em produção: em cada um dos 12 `.origens.json`, `/admin/estampas` → **Importar modelo** → conferir → **Salvar como modelo**. Depois, em `/admin/personalizacao`, um único modelo "Natal em família" (coleção, mockup) com cinco artes: Universitário, Eu vim pela ceia (versões "Adulto", com a base "eu vim pela ceia", e "Infantil", com "eu vim pelo presente"), Ceia dos, Árvore e Pavê ou pacumê, cada versão com a base escura e a clara. Salvar e publicar o modelo.

### Lendas: linhas e cores

A estampa "Lendas" (`PAI, / GAÚCHO / PESCADOR / CHURRASQUEIRO`, uma palavra por linha, cada linha numa cor) é a do `arte-lojas/gerar_estampa_escrita.py`. A base vira em `scripts/lendas-base.py`:

```zsh
../arte-lojas/.venv/bin/python scripts/lendas-base.py output/lendas-base     # só pillow
NODE_OPTIONS=--conditions=react-server npx tsx scripts/lendas-previa.mts output/lendas-base/lendas.origens.json output/lendas-base
```

A segunda linha desenha amostras (4 linhas, 6 linhas, palavra comprida, uma linha só, cores trocadas) com o mesmo desenho do site, sobre camiseta preta e branca. Para conferir contra o gerador, rode `gerar_estampa_escrita.py` com as mesmas palavras e ponha os dois lado a lado: as letras, as cores e a textura saem iguais; o passo entre linhas é o do gerador quando há "Q".

- **Seis linhas fixas**, `Linha 1` a `Linha 6`, cada uma com o seu campo (`linha1…linha6`, tipo `line`: letras, números e `, . ' - & ! ?`, até 18, sempre em maiúsculas). Só a primeira é obrigatória, como no Lendas de hoje (de 1 a 6 linhas, 4 na tela de início). Uma linha vazia não desenha nada.
- **A cor de cada linha** é um campo de escolha (`cor1…cor6`) com as 6 cores do gerador, nesta ordem: Laranja `#D46A3A`, Dourado `#C9A33A`, Verde-azulado `#2F6F68`, Cinza `#9A9A9A`, Azul `#026495`, Bege `#D6C1A3`. Cada linha começa na cor da sua posição. O servidor recusa qualquer cor fora dessa lista. Para mudar a paleta, edite `PALETTE` no script e gere a base de novo.
- **A fonte** é a Handelson Six (© Mika Melvas; o dono confirmou em 03/12/2026 que pode ir para a web). O arquivo do repositório é um recorte só com maiúsculas, números e pontuação (323 KB); a origem e o comando do recorte estão em `assets/print-studio/fonts/FONTES-GOOGLE.md`.
- **O bloco** de linhas fica centrado na camiseta pela linha mais larga, com as linhas alinhadas à esquerda entre si (`groupId` + `blockCenter`, opção da camada de texto). Linha que passa de 3.870 px encolhe sozinha.
- **Na solicitação**: o cliente vê "Linha 1 · Pai, / Cor da linha 1 · Laranja"; a equipe vê o mesmo e abre a arte (com as cores) no estúdio. Linhas vazias e a cor delas não aparecem.
- **Se a base não abrir**, a página mostra o formulário de linhas de hoje (o modelo mantém "Linhas da camiseta") e aceita o envio sem arte. Vale só para modelo que **mantém `lineGroup` ou campos** junto com a arte: Natal e Placa não têm, e seguem mostrando "base indisponível". Por isso, **ao ligar a arte no modelo Lendas, não apague os campos nem as linhas do modelo** (o painel guarda os dois juntos; `customizer-form.test.ts` fixa isso).

Para publicar em produção: `/admin/estampas` → **Importar modelo** (`lendas.origens.json`) → conferir → **Salvar como modelo**. Depois, em `/admin/personalizacao`, no modelo Lendas, ligar a arte "Lendas" (uma versão, a base salva) e salvar; olhar o rascunho; publicar o modelo.

### Seu bairro: "LÁ DE / DA / DO {BAIRRO}", o sublinhado e o mapa limpo do estado

A prévia segue a arte da Origem (`arte-lojas/gerar_arte_completa.py`): "LÁ DE {NOME}" em Kesong no alto com o sublinhado do nome, e **embaixo o mapa do estado que o cliente escolheu**, com todos os municípios em traço fino e **nenhum marcado**. O mapa aparece assim que o **estado** é escolhido (antes da cidade) e muda quando ele troca de estado; sem estado, não há mapa. É só para dar noção: a arte final, com o município marcado, é feita pela equipe depois do pedido. As bases saem de `scripts/bairro-base.py`:

```zsh
../arte-lojas/.venv/bin/python scripts/bairro-base.py output/bairro-base [sul] [norte] [centro-oeste]   # só pillow; sem região, gera as três
NODE_OPTIONS=--conditions=react-server npx tsx scripts/bairro-previa.mts output/bairro-base               # amostras com o mesmo desenho do site
npx tsx scripts/build-malhas.mts                                                                          # refaz os mapas dos 27 estados (malha do IBGE)
```

- **Três perguntas**, nesta ordem: a **Cidade** (Estado e depois a cidade, lista do IBGE; é a pergunta da camada de mapa: vai com o pedido para a equipe), o **Artigo** (DE, DA ou DO, antes do bairro: é o que combina com o nome) e o **Bairro** (uma linha, até 30 letras). Sem resposta, a prévia mostra o exemplo (Scharlau) e nenhum mapa.
- **Quebra de linha como a da Origem** (`TextLayer.lead`: as 2 primeiras palavras, "LÁ DE", abrem o texto; o desenho decide pela largura, `boxWidth` 3600 px a 230 px de fonte): cabendo, uma linha só ("LÁ DE SÃO LEOPOLDO"); senão "LÁ DE" numa linha e o nome na de baixo ("LÁ DE" / "SÃO SEBASTIÃO DO PARAÍSO"); se nem o nome cabe sozinho, o nome é dividido no ponto em que as duas linhas ficam mais parecidas ("LÁ DE SANTA" / "TEREZINHA DE ITAIPU"). As linhas ficam a 230 px uma da outra, como na Origem. Uma palavra só mais larga que a caixa encolhe. O mesmo desenho vale no navegador e no servidor.
- **O sublinhado** é `TextLayer.underline`: traço de 11 px 35 px abaixo da linha de base (medido numa arte pronta da Origem), que vai até o fim da última linha mais 50 px e termina num ponto de 20 px de raio. Numa linha só ele começa no nome (`skip: 2` palavras: "LÁ DE" fica de fora); com o nome na linha de baixo, ele cobre a linha inteira (as palavras puladas já ficaram na linha de cima). O fio que a Origem liga do nome ao município **não** entra.
- **O mapa** é `ImageLayer.map`: os dados de cada estado ficam em `src/lib/print-studio/maps/estados/<UF>.json` (27 arquivos de 9 a 155 KB, 1,1 MB no total; a página baixa só o do estado escolhido), gerados por `scripts/build-malhas.mts` a partir da malha municipal do IBGE (Fernando de Noronha fica de fora, para não encolher Pernambuco). O desenho é centrado na caixa da camada e encostado no topo dela. O estado escolhido chega à prévia antes da cidade pela chave `cidade:uf` das respostas (`stateKey` em `artwork.ts`); o servidor só lê a cidade, e a chave nunca vai para o pedido.
- **Uma base por região**, porque a cor do sublinhado é a da região na Origem (`UF_CONFIG`): Sul bege (`#d6ba8d`) na camiseta escura e oliva (`#4d543d`) na clara; Centro-Oeste laranja (`#e39a2d`) e marrom (`#5a2e1b`); Norte verde (`#a8c686`) e azul (`#2f5d73`). Cada região tem a escura (letra e mapa claros) e a clara (letra e mapa pretos): `seu-bairro-{regiao}-escura` e `-clara`. O mapa mostra o estado que o cliente escolher, de qualquer região.
- **Nas três regiões** (04/12/2026): o modelo existe na Sul, na Norte e na Centro-Oeste. Para levar um modelo a outra região, troque a região no topo do painel, abra **Personalização → Copiar de outra região**, escolha a Sul e o modelo, revise e confirme: a cópia nasce desativada, só no rascunho. Depois, no modelo copiado, ligue as bases da região (no Seu bairro, `seu-bairro-norte-*` ou `seu-bairro-centro-oeste-*`; o Lendas usa as mesmas da Sul), troque o "Mockup da página" por um criativo da região, marque "Modelo ativo" e salve o rascunho. Publicar é por região (`/admin/publicar`, "Publicar modelo"). A chamada "Peça a estampa do seu bairro" da home é uma seção da Sul: a home de Norte e Centro-Oeste segue a da Sul, e "Aparece em" do editor da seção diz em quais regiões ela entra. Ela vive no tema Natal; nos outros temas é preciso copiá-la.
- **O criativo da página** (foto da pessoa com a camiseta) é gerado com a arte real da Origem de um bairro da região (`arte-lojas/gerar_arte_completa.py` com o texto do bairro e o mapa e o município da cidade) e uma camiseta lisa com a estampa no tamanho certo como referência de escala: o mapa fica em cerca de 40% da largura da camiseta, de manga a manga. Sem a referência de escala, a IA faz a estampa grande demais (cerca de 50%).
- **O aviso** "Esta é só uma prévia para você visualizar. A arte final é criada pela nossa equipe depois do pedido." aparece logo abaixo da prévia, em base com camada de mapa (ou com pergunta `silent`, que as primeiras bases do bairro usavam).
- **Fonte**: Xiangcui Kesong (OFL 1.1), recorte só com maiúsculas, números e pontuação (23 KB; o original tem 20 MB). Detalhes e o comando em `FONTES-GOOGLE.md`.

Para publicar em produção: `/admin/estampas` → **Importar modelo** na escura e na clara da região → conferir → **Salvar como modelo** (uma de cada vez). Depois, em `/admin/personalizacao`, no modelo "Seu bairro" da região, ligar a arte "Seu bairro" com **uma versão** (a escura em "camisetas escuras e coloridas" e a clara em "branca, cinza e amarela") e salvar; **manter os campos Cidade e Bairro do modelo** (a volta ao formulário de hoje se a base não abrir); olhar o rascunho e publicar.

## Pedido de estampa para bairro (só solicitação)

Enquanto a INK mantém desligada a criação de produto pela API, a estampa de um bairro **não é criada pelo site**: o cliente faz um pedido e a equipe cria a arte e o produto à mão, pelo painel da INK.

**O modelo "Seu bairro"** (Personalização → Novo modelo, camiseta):
- **Campos**: `Cidade`, tipo **Cidade (lista do IBGE)**, obrigatório; `Bairro`, tipo texto livre, obrigatório, até 60 caracteres. Nada de editor de arte nem compra direta.
- **O cliente** escolhe o estado, depois a cidade na lista (a resposta fica "Nome/UF" e a fila mostra "Cidade (UF)", sem erro de escrita), escreve o bairro, deixa o contato (nome e WhatsApp ou e-mail) e confirma. O envio só grava a solicitação: o código do envio **nunca** chama a INK (`tests/unit/customization-request-safety.test.ts` fixa isso).
- **A equipe** atende em Personalização → Solicitações (`Recebida → Em criação → Arte pronta → Cliente contatado`), com a cidade e o bairro em linhas separadas e o contato só no painel. O passo a passo da arte e do produto está em `docs/ink/painel-manual.md` ("Atender um pedido de estampa de bairro").
- **Na loja**: o card "Seu bairro" na página Personalize a sua (botão "Solicitar") e, se a página estiver montada, uma Campanha "Dividida" "Peça o seu bairro" com o botão para o modelo.

## Preço na página do modelo

Cada modelo de camiseta tem o campo **Preço mostrado na página (R$)** (Personalização → o modelo, logo abaixo da descrição; ex.: `129,90`). O valor aparece acima do botão de envio da página do modelo ("Camiseta personalizada R$ 129,90"), para o cliente ver quanto custa antes de pedir ou criar. Vazio = a página não mostra preço (é o caso das canecas da Uma Penca).

- **Na página do modelo e nos cards da página Personalize a sua** (a lista simples e o bloco de cards), com o mesmo valor. A Campanha "Peça o seu bairro", o bloco da home, o menu e a busca continuam sem preço.
- **Compra direta ligada** (e a chave de só solicitação desligada): a página mostra o preço da compra direta, o mesmo que a INK recebe, com o promocional na frente e o normal riscado dentro da janela da promoção. O campo "Preço mostrado" fica de reserva e volta a valer quando a compra direta desliga.
- **Hoje** (chave `PERSONALIZACAO_SO_SOLICITACAO` ligada) todos os modelos são solicitação e mostram o preço do campo. O valor que a INK cobra de verdade é o do produto que a equipe cria: mantenha os dois iguais.
- Depois de mudar o valor, publique o modelo (**Publicar página de personalização**). Um formulário aberto antes desta versão não apaga o preço ao salvar.
- **Modelo que vive na INK**: o card mostra o preço e a promoção do produto na INK; o Preço mostrado só vale até a INK responder (veja [Modelo que vive na INK](#modelo-que-vive-na-ink)).

## Compra direta na INK

Num modelo com artes de **campo** (só o sobrenome), **Compra direta na INK** (na página do modelo) troca a solicitação para a equipe pela compra na hora: o cliente escreve o sobrenome, toca em **Criar minha camiseta**, espera cerca de 1 minuto numa tela própria e vai para o produto na loja. Desligada por padrão; a solicitação continua sendo o plano B.

- **Pausa geral — "só solicitação"**: a variável do servidor `PERSONALIZACAO_SO_SOLICITACAO` (`on`, `1` ou `true`) faz **todo modelo** funcionar como solicitação, sem mexer no painel nem publicar: `startProductsAction` responde com o plano B antes de tocar na INK, e a página do modelo deixa de oferecer a criação (`src/lib/customization/request-only.ts`, o único ponto que decide). Um aviso aparece em Personalização enquanto estiver ligada. Desligar (vazia ou `off`) devolve a compra direta de cada modelo como está no painel. Serve para o período em que a INK mantém a API de produtos desligada.
- **O que o servidor faz** (`src/lib/customization/product-worker.ts`): desenha as duas artes em 4270 × 4900 a partir das bases imutáveis, com o mesmo `paintProject` da prévia, num canvas nativo (`@napi-rs/canvas`, `src/lib/print-studio/render-server.ts`); cria um produto **oculto** na INK (`visible_in_store: false`, tags `personalizado` e `personalizado-<modelo>`, preço do painel) com a arte escura nas camisetas branca, cinza e amarela e a clara nas outras (a mesma tabela da prévia, `SHIRT_COLORS` em `shirts.ts`); espera a foto da INK por até 60 s e manda o cliente para o link (com a campanha da visita, `carryCampaign`). Um trabalho por vez no processo (cada render ocupa ~84 MB).
- **Reaproveitamento**: o mesmo texto na mesma versão da arte é o mesmo produto (`productJobKey`): o segundo "Silva" vai direto, sem espera.
- **Segurança**: a chave de idempotência da INK é o id do trabalho, para sempre a mesma; um 409 "indeterminado" ou um erro depois de a INK ter o produto vira **Conferir na INK** (uma pessoa procura o produto pelo nome antes de qualquer coisa). Nomes com palavrões, ofensas ou links (`review-words.ts`, palavra inteira: "Cunha" e "Pinto" passam), o teto do dia (`CUSTOMIZATION_PRODUCTS_DAILY_CAP`, padrão 300 produtos novos em 24 h), 10 tentativas por pessoa em 10 min e qualquer erro levam ao formulário curto de contato, que registra a solicitação de sempre.
- **Antes de criar**: a caixa obrigatória **Conferi a escrita de “Silva”** (com o texto digitado; mudar o texto desmarca), porque o produto é permanente. "Ver como ficou" abre a tela cheia.
- **Espera** (`ProductWaiting.tsx`): a arte do cliente gira pelas cores da peça a cada 2 s; as etapas são as reais (arte, criação na loja, fotos, abrindo), consultadas em `GET /api/personalizar/produto/<id>` (sem cache; retoma um trabalho largado). Embaixo: **Continuar navegando** (fecha a tela; a criação segue), **Cancelar e editar** (volta ao sobrenome e tira o pedido do aviso; o trabalho no servidor não é interrompido, porque outro cliente com o mesmo nome pode estar esperando por ele, e um produto que ninguém abre fica oculto) e **Prefere receber o link?** (o contato da equipe, com **Continuar aguardando** para voltar às etapas). Depois de 3 minutos ou de um erro, a página oferece o contato sozinha.
- **Aviso flutuante** (`ProductTracker.tsx`, no layout da região): os pedidos em andamento ficam guardados neste navegador (`product-tracker.ts`, até 24 h) e um botão no centro de baixo de todas as páginas (entre os cupons e o chat, acima da barra de cookies) mostra "Criando camiseta…"; ao ficar pronta ele pisca ("Camiseta pronta!") e o toque abre o painel com a foto da INK e **Ver minha camiseta**. Consulta o estado a cada 5 s, só com a aba visível e nenhum diálogo aberto. Os ids também vão para o cookie `uo_produtos` do domínio `.useorigens.com.br`, e o Worker na frente da INK (repositório worker-lojas, funcionalidade em `WIDGET_FEATURES`, `docs/produto-em-criacao.md` de lá) mostra o mesmo aviso nas páginas da loja, consultando `/__origens/produto/<id>`, que repassa para `GET /api/personalizar/produto/<id>` daqui com a chave do visitante (`x-origens-visitor`). O cookie é a lista comum: tirar um pedido de um lado tira do outro.
- **Minhas Estampas** (antes "Meus Lugares"; `/meus-lugares` redireciona para `/<região>/minhas-estampas`): uma camiseta pronta entra lá sozinha como "Personalizada" e fica depois que o aviso some. Como ela é oculta na INK (fora do catálogo sincronizado), o site a reconhece pela tabela da compra direta (`resolveAnyProductDisplay`) na atualização da lista, no "Comprar minha lista" e no próximo item da lista que o Worker pede: várias camisetas usam a mesma lista de próximos produtos das estampas salvas. A foto só vem do CDN da INK; sem ela, a camiseta lisa do site.
- **Camiseta Infantil**: cada versão diz a peça na INK (**Peça na INK**: Camiseta = tipo 1, Camiseta Infantil = tipo 2). A Infantil tem 6 cores (sem vermelho, verde e rosa) e a prévia mostra só elas. O preço da Infantil é obrigatório quando uma versão é infantil.
- **Produtos criados** (`/admin/personalizacao/produtos`): todos os produtos que a compra direta fez, com nome, arte, estado, número e link na INK. A INK não apaga produtos: para tirar um do ar, oculte ou edite no painel da INK.
- **Banco**: tabela `customization_product` (migração `0011_customization_products`). Sem ela aplicada, a página continua com a solicitação.
- **Ambientes**: só a produção fala com a INK de verdade, com `INK_WRITE_TOKEN_SUL`. Fora dela (ou sem o token) entra um simulador com os tempos do piloto (30 s para criar, 20 s para a foto; `FAKE_INK_CREATE_MS`/`FAKE_INK_PHOTO_MS`), para que um sobrenome digitado no computador nunca vire produto permanente. `INK_PRODUCTS_LIVE=on` liga a INK real fora da produção; use só de propósito.
- **Piloto (27/10/2026)**: o produto 5143876, "Silva | Natal em Família Universitário", oculto, foi criado pela API para medir: ~31 s para criar (envio de 19,6 MB de casa), foto ~20 s depois, abre e vende pelo link, fora da busca da INK. O desenho no servidor bate com o do navegador nas 12 bases (mesma área de tinta, ±2 px; nas letras manuscritas da "Ceia dos" o ajuste entre letras varia até ~1,5 mm na camiseta).

## Modelo que vive na INK

É o modelo cujo produto de personalização foi criado no painel da INK como **Personalizável Automático** (loja única, `loja.useorigens.com.br/useorigens`): o cliente escreve o sobrenome, a cidade ou a placa lá, na página do produto, e compra ali. O site fica só com a vitrine do modelo (card, banner, busca): **não usa o formulário, o editor de arte, a compra direta nem a fila de solicitações**.

**A página lista sozinha os produtos da INK (categoria "Personalizáveis").** Não é preciso criar um modelo no CMS para cada produto: a página **Personalize a sua** (`/<região>/personalizar`) e a seção da home mostram, **antes** dos modelos do CMS, todo produto **publicado** da categoria da INK dos personalizáveis, com o **nome, a foto e o preço/promoção da própria INK**; o clique abre o produto na INK. A variável `customizable_by_buyer` da API **não serve** para isso (vem `false` nos "Personalizável Automático"; conferido em 09/12/2026 nos 8 produtos e nos antigos de pedido sob medida).

- **Como entra um produto novo:** crie a categoria **Personalizáveis** no painel da INK (visível, para poder escolhê-la no passo 2 do produto; a API devolve também os ocultos da categoria), ponha o produto nela e **publique** (um produto não publicado nunca aparece). Em até ~3 horas ele aparece na página, sozinho; sem a categoria, a página mostra só os modelos do CMS e a procura se repete a cada 15 min.
- **Outro nome de categoria:** variável do servidor `INK_PERSONALIZAVEIS_CATEGORIA` (nome, slug ou número; padrão `personalizaveis`). **Prefira o número** (aparece na URL da categoria no painel e em `GET /v1/stores/collections`): com o nome, a primeira atualização varre todas as categorias da loja (a INK manda os ids de produto de todas: ~9 MB, ~20 s) até achar a certa; com o número é um GET pequeno. Depois de achada, o número fica guardado no arquivo.
- **Modelos antigos do CMS:** um modelo ativo **sem** o endereço da INK (por exemplo o antigo "Lendas" ou "Placa da sua cidade", que usam o formulário do site) continua aparecendo **ao lado** do produto da INK com o mesmo nome. Desative-o no painel (ou dê a ele o endereço da INK) junto com a criação da categoria.
- **Controle pelo CMS:** um modelo que tem o **endereço da INK** desse produto passa a mandar nele (título, texto, ordem, preço mostrado até a INK responder); com o modelo **desativado**, o produto some da página. Produto da categoria sem foto da INK não aparece.
- **Onde fica o dado:** `<CATALOG_SNAPSHOT_DIR>/loja-unica/personalizaveis.json` (campos `categoryId` e `list`), atualizado em segundo plano; a página só lê o arquivo.
- **O que não entra automático:** a busca do site e o link "Personalize" do menu continuam dependendo de pelo menos um modelo ativo no CMS (o "Seu bairro" cumpre isso hoje).

**Como preencher.** Personalização → o modelo → campo **Personalização na INK (endereço do produto)**: cole `https://loja.useorigens.com.br/useorigens/product/<slug>`. O painel limpa a barra do fim e o `?utm_…`, e só aceita produto dessa loja (`https`, `loja.useorigens.com.br`); qualquer outra coisa é recusada. Vazio = o formulário do site, como antes. Canecas e ecobags (Uma Penca) nunca têm esse campo.

**O que muda quando preenchido.** Tudo que leva ao modelo vai direto ao produto da INK: o card da página **Personalize a sua** e o da seção da home (botão **Personalizar**), o primeiro card de um carrossel, os botões e blocos que apontam para o modelo, o banner ao vivo e o resultado da busca (que segue o link com a campanha). O endereço `/<região>/personalizar/<slug>` responde 307 para a INK (link antigo, favorito, resultado salvo); num modelo que já tinha página, a versão em cache dela ainda é servida por até 1 h depois de publicar. Os links do próprio site levam `utm_*`/`fbclid` junto; o 307 **não** leva (página em cache), então **anúncio deve apontar direto para o endereço da INK**. A página do modelo continua fora do sitemap e com `noindex` (já era assim). Na pré-visualização do painel o modelo mostra só para onde leva.

**O preço do card vem da INK.** O card mostra o preço e a promoção do próprio produto na INK (o "de" riscado e o "por"), como um card de produto. Ele sai de um arquivo no servidor, `<CATALOG_SNAPSHOT_DIR>/loja-unica/personalizaveis.json` (local: `data/generated/loja-unica/`), que a página só lê:

- Sem arquivo, ou com mais de **3 horas**, a visita seguinte dispara a atualização em segundo plano (leitura da API da INK com `INK_TOKEN_SUL`, no ritmo de 1 pedido a cada 1,5 s: um GET por produto já conhecido; um produto novo é procurado entre os criados desde 01/12/2026, até 10 páginas). O preço novo aparece na visita **depois** dela, mais o cache da página (a home e **Personalize a sua** 60 s: a primeira visita só *inicia* a atualização, então a lista aparece na regeneração seguinte, em até ~1–2 min; antes eram 1 h).
- **O botão de sincronização e o publicar não são necessários**: o arquivo é independente do catálogo (esses produtos são ocultos e a sincronização só lê o que está visível) e a atualização é sozinha.
- Se a INK falhar, fica o último preço (nova tentativa em 15 min). Sem o token no servidor, sem o arquivo ou com um endereço que a INK não lista (erro de digitação, produto apagado), vale o **Preço mostrado** do modelo, que não tem promoção riscada: preencha com o que a INK cobra hoje (99,90) para o card nunca mostrar outro valor. Um endereço que a INK não lista é procurado de novo a cada 15 minutos, nunca a cada visita (um modelo recém-publicado nessa situação pode levar até 15 min a mais para ganhar o preço).
- A procura de um produto novo olha só os últimos ~1.000 criados, então **cole o endereço logo depois de criar o produto na INK**.

**Para validar e publicar o modelo** valem as mesmas regras de qualquer modelo de camiseta, menos a de campos: precisa de uma **coleção** real da loja (o painel exige uma e ela não é usada na vitrine do modelo na INK), do **mockup da página** (vira a imagem do card) e de **Modelo ativo** marcado. Não precisa de campo, grupo de linhas nem arte do estúdio.

### Criar os modelos do Natal (um por estampa)

Os produtos já existem na INK, ocultos da vitrine (**Disponibilizar na loja** desligado), de 124,90 por 99,90. Cada modelo do site aponta para o seu:

| Modelo no site | Endereço do produto (`https://loja.useorigens.com.br/useorigens/product/…`) |
| --- | --- |
| Natal em família · Universitário | `natal-em-familia-universitario` |
| Natal em família · Eu vim pela ceia | `natal-em-familia-eu-vim-pela-ceia` |
| Natal em família · Ceia dos | `natal-em-familia-ceia-dos` |
| Natal em família · Árvore no peito | `natal-em-familia-arvore-no-peito` |
| Natal em família · Pavê ou pacumê | `natal-em-familia-pave-ou-pacume` |
| Natal em família · Infantil | `natal-em-familia-infantil` |
| Placa Preta da sua cidade | `placa-da-sua-cidade-teste-interno` |
| Lendas | `lendas-1365725d-48bb-4bf5-91a8-05ba17371550` |

1. Em **Personalização**, crie o primeiro modelo (**Novo modelo**: nome, coleção da INK e, se quiser, o endereço **do site**, o final de `/<região>/personalizar/…`; o endereço da INK vai depois, no editor) ou use **Duplicar** num modelo pronto. **Ao duplicar, troque o endereço da INK**: a cópia nasce com o mesmo e dois cards levariam ao mesmo produto.
2. No editor: escolha o **mockup da página** (a foto da camiseta daquela estampa), cole o **endereço da INK**, preencha **Preço mostrado** com `99,90` e marque **Modelo ativo**. Confira na pré-visualização (ela mostra o endereço de destino) e use **Publicar página de personalização**. Cada modelo se publica sozinho.
3. Repita para as outras estampas. O modelo antigo **Natal em família** (uma página com cinco artes) continua existindo: deixá-lo ativo mostra os cards novos ao lado do antigo; desativar e publicar o tira do ar. A decisão é do dono. O tema Natal da home liga a campanha "Colocar o meu sobrenome" ao modelo de endereço `natal-em-familia` (o antigo): antes de desativá-lo, troque o destino desse botão para um dos modelos novos (o painel recusa publicar um botão que leva a um modelo desativado).
4. Confira no site (**Personalize a sua**, a home e a busca por "natal"): cada card com o "R$ 124,90" riscado e "R$ 99,90", e o clique abre o produto na INK. O preço pode levar algumas horas para aparecer no primeiro uso (veja acima); até lá vale o Preço mostrado.

## Atender no estúdio

Em `/admin/personalizacao/solicitacoes/[id]`, a equipe vê a composição em canvas, o resumo e **Abrir arte no estúdio**. O link abre `/admin/estampas?solicitacao=ID`; o servidor verifica a permissão para editar a região da solicitação antes de carregar a arte.

O estúdio inicia com a base e as escolhas recebidas. Se houver um rascunho local dessa solicitação no navegador, ele é restaurado. Esse rascunho fica isolado do rascunho geral e dos rascunhos de outras solicitações; ele não substitui o salvamento no servidor.

**Salvar estampa** cria uma nova arte independente e preserva a composição original enviada pelo cliente. A equipe gera e salva o PNG pelo estúdio, prepara o produto na loja de origem e realiza o contato manualmente, usando o fluxo de atendimento existente.

## Dados e conservação das bases

A solicitação guarda `templateId`, `templateName` e as edições canônicas de cada texto, incluindo identificadores e nomes das fontes e cores. Esses dados ficam no JSON de valores já existente: `values.artwork` no store em arquivo e na coluna `request_values` do Postgres. A extensão não exige migração. Novas escolhas explícitas de variação podem guardar o peso confiável da fonte na solicitação; solicitações e composições antigas preservam seu fallback de peso.

A composição é reconstruída a partir da base imutável. Referências de imagem e camadas ocultas são excluídas da base entregue ao cliente; a biblioteca privada do estúdio não se torna uma galeria pública. Preserve as bases vinculadas e inclua o diretório de estampas no backup descrito em [Armazenamento e Railway](estampas.md#armazenamento-e-railway).

Se a base estiver ausente ou inválida, a página de personalização não permite enviar uma nova solicitação. Nas solicitações já salvas, o resumo permanece disponível, mas a prévia e a abertura no estúdio dependem da base original.

## Verificação desta extensão

Na implementação inicial, passaram o typecheck, o ESLint direcionado e **189 testes em 17 arquivos**, incluindo a ação pública, validação da arte, os dois backends de solicitações, fontes, estúdio, schema e CMS. A revisão estática confirmou as correções de normalização dos textos e recuperação do rascunho da solicitação.

No ajuste da família Mont em 20/10/2026, passaram o typecheck, o ESLint direcionado e **19 testes em 5 arquivos afetados**; o detector mecânico não apontou problemas. A prévia SSR local respondeu HTTP 200, com uma opção Mont em **Fonte** por texto. Essa verificação foi limitada ao ajuste de fontes e não representa uma nova execução da bateria de 189 testes nem uma validação visual.

A comparação estática conferiu o uso da tipografia existente (`t-h3`, `t-small`, `t-label`), dos botões da loja e do painel e de controles retangulares com borda e foco visível. A extensão herda os tokens regionais e a linguagem de `globals.css`; não estabelece uma nova identidade visual ou um novo sistema de design.

**A validação visual permanece pendente.** Não há screenshots válidos nem E2E de navegador desta extensão: a navegação local pelo navegador não foi autorizada nesta sessão. A revisão estática e os testes automatizados não comprovam o resultado renderizado em desktop ou celular.
