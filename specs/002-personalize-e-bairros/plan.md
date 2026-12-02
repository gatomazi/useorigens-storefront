# Plan: Página "Personalize a sua" completa, link no topo e pedido de estampa para bairros

Status: approved · Date: 2026-12-01 · Spec: `spec.md` (aprovada). Ajuste do dono em 01/12/2026: canecas não entram na página.

## Achados que mudam o desenho
- **O bloco "Peça o seu" (R6, R7) não precisa de template novo.** A Campanha com `variant: "split"` já desenha a imagem de um lado e o texto do outro, e quando o botão aponta para um modelo de personalização (`Destination.kind = "customizer"`) usa a imagem de página do modelo (`HomeSections.tsx`, `customizerFigure`). `campaignLeadsNowhere` já esconde a campanha quando o modelo está inativo ou é de outra região. A campanha é aceita na home e em páginas. Então R6 e R7 viram configuração no painel, não código.
- **O menu só sabe apontar para seções da home.** O caminho limpo é um quarto destino conhecido, `personalize`: o editor do Menu já lista os destinos de `NAV_DESTINATIONS` (nome, ordem, visível), o cabeçalho do site e o da INK (`siteNavbar`) leem a mesma lista.
- **O formulário de solicitação só tem campos de texto livre.** O autocomplete de cidade (`CityField`, lista do IBGE) só existe dentro do editor de arte. Para R11 o campo de cidade precisa existir no formulário de solicitação.
- **A chave de compra direta (R17) tem só 2 pontos de decisão**: `startProductsAction` e `CustomizerPageView` (`direct`). O preço no card (`hub.ts`) sai de qualquer jeito pelo R2.
- **Enviar solicitação já nunca fala com a INK** (`submitCustomizationAction` só grava no banco), então R12 vale por construção; o teste fixa isso.
- Produto de Scharlau: INK `4671451`, "Scharlau | Origem Localidade RS" (hoje excluído do índice por `city-not-found`; entra no site com a tag "São Leopoldo", tarefa de dados fora desta spec).

## Entrega em dois PRs
- **PR A, "Lista e menu"** (R1–R5, R8–R10, R16): vem primeiro porque tira o preço dos cards, que o dono quer já.
- **PR B, "Só solicitação"** (R11–R15, R17 e documentação): campo de cidade, chave global, passo a passo da equipe.
- Passos de painel (R5, R6, R7 e a criação do modelo) são **dados**, feitos com o dono depois do PR B no ar; ficam descritos no fim.

## PR A: lista e menu

### A1. Uma lista de modelos para a página, a busca e o menu (R1–R4)
- `src/lib/customization/hub.ts`: `personalizationCards` passa a aceitar todo modelo de camiseta ativo (fonte INK), com imagem de página no pacote, com ou sem editor de arte, na ordem do painel. Sai `cardPrice` e os campos `price`/`fullPrice` do card. Cada card ganha `cta`: "Personalizar" (tem `studioArts`) ou "Solicitar" (não tem).
- Sai o filtro `studioArts?.length`. **Fica** o `isUmaPencaSource`: canecas e outros artigos seguem só em "Outros artigos" (`createYourOwnCards`, sem mudança), por decisão do dono.
- `src/components/umapenca/CreateYourOwnCard.tsx`: sem preço; botão vem de `card.cta ?? cta`. `src/lib/umapenca/customizer-cards.ts`: remover `price`/`fullPrice` do tipo.
- `src/app/[region]/personalizar/page.tsx` e `HomeSections.tsx` (`personalization-models`): usam `card.cta`; sai a frase "e compra na hora, na loja Use Origens" e a variável `instant`.
- `src/lib/search/global-index.ts`: os documentos `cz:<id>` dos modelos de camiseta passam a usar a mesma função da lista (hoje listam todo ativo com imagem, mesmo se a imagem não estiver no pacote). Extrair `listablePersonalizationModels(doc, media)` em `hub.ts` e usar nos dois. Os modelos da Uma Penca (canecas) seguem como estão na busca.
- R4 não muda: sem cards, 404.
- Trade-off: manter `price` opcional no tipo "para o futuro" foi recusado. O dono não quer preço, e um campo sem uso convida a voltar.

### A2. Link "Personalize" no menu (R8–R10)
- `navigation-schema.ts`: `NAV_DESTINATIONS = ["styles", "speech", "states", "personalize"]`. Documentos já publicados com 3 links continuam válidos.
- `navigation.ts`: `NAV_DESTINATION_LABEL.personalize = "Personalize"`; `NavigationInput.personalizeHref?: string`; `navData` acrescenta, depois dos links da home, `{ label: "Personalize", href, destination: "personalize" }` quando `personalizeHref` existe. Posição padrão: depois dos links da home e antes das coleções; o dono muda a ordem no Menu.
- `chrome.ts` (`regionChrome`): calcula `personalizeHref = personalizationHubHref(region)` quando `personalizationCards(doc, media, region).length > 0` (R9), usando a mídia do pacote publicado. Sem home configurável ligada, sem link, como os outros do painel.
- `navbar.ts` (`siteNavbar`) já lê `regionChrome`; o link chega a `bar` e `blocks` do cabeçalho da INK (R10) sem código novo. Um teste prova.
- Painel: `NavigationEditor.tsx` (estado inicial e `toConfig` listam os destinos à mão: acrescentar `personalize`), e `navegacao/page.tsx` e `aparencia/page.tsx` passam `personalizeHref` à prévia. `navigation-form.ts` e `diff.ts` já são genéricos.
- Trade-off considerado: um link "livre" (qualquer URL) no menu. Recusado: o esquema diz que "nada é URL livre", de propósito (um link do painel nunca vira redirecionamento externo).

### A3. Testes e verificação do PR A
- `tests/unit/personalization-page.test.ts` (existe, 108 linhas): modelo só por solicitação aparece; caneca (Uma Penca) não aparece; nenhum card tem `price`; `cta` certo; modelo sem imagem no pacote some; a busca lista o mesmo conjunto de camisetas e continua achando a caneca.
- `tests/unit/navigation-config.test.ts`: o destino `personalize` entra no editor, respeita rótulo, ordem e `visible`; não aparece sem `personalizeHref`; documento antigo sem o link continua válido.
- Novo teste de `siteNavbar`: `bar` e `blocks` trazem o link com endereço completo.
- Visual (regra do projeto): `/sul/personalizar` em 1440×900 e 390×844, sem preço, 4 cards na Sul; menu no desktop e no celular.

## PR B: só solicitação

### B1. Campo de cidade no formulário de solicitação (R11)
- `schema.ts`: `CustomField.type: "text" | "city"`; o validador aceita os dois (hoje recusa tudo que não é `text`).
- `validate.ts`: `validateSubmission(m, input, checks?)`; para `type: "city"` exige "Nome/UF" (`parseCityValue`) e, no servidor, `cityExists` (a lista do IBGE já usada pelo editor de arte, `brazil-cities-server`). Mensagem: "escolha a cidade na lista". `summaryOf` e o resumo ao vivo mostram "Nome (UF)".
- `actions.ts` (`submitCustomizationAction`): passa `cityExists`.
- `CustomizerForm.tsx`: no campo `city` desenha o `CityField` (estado e cidade, com sugestões), no lugar do campo de texto. Resto do formulário (contato, confirmação, envio) igual.
- Painel (`customizer-form.ts` + o editor de campos da página do modelo): escolher o tipo "Cidade (lista do IBGE)" ou "Texto"; tipo salvo no campo.
- O resumo e a fila já mostram um campo por linha com o rótulo: "Cidade: Nova Esperança do Sul (RS)" e "Bairro: …" (R13), sem tela nova.
- Trade-off: dar ao "Seu bairro" um editor de arte só para ter o autocomplete foi recusado: criaria um fluxo de arte e preços que o dono quer longe disso.

### B2. Chave "só solicitação" (R12, R17)
- Novo `src/lib/customization/request-only.ts` (puro): `requestOnly(env)` lê `PERSONALIZACAO_SO_SOLICITACAO` (`on`/`1`/`true`) e `effectiveDirectPurchase(model, env)` devolve `model.directPurchase` só se `enabled` e a chave estiver desligada.
- Usado nos dois pontos que decidem a compra direta: `startProductsAction` (com a chave ligada responde `fallback: true`, o formulário cai na solicitação) e `CustomizerPageView` (`direct`). Nenhum outro ponto precisa dela (os demais leem o preço só para exibir no painel; o preço sai do site pelo R2).
- Com `direct=false` o formulário de um modelo com editor de arte já funciona como solicitação (arte escolhida mais contato): é o caminho que existia antes da compra direta.
- Painel (`personalizacao/page.tsx`): aviso fixo quando a chave está ligada ("Compra direta pausada: todos os modelos recebem solicitações"), para ninguém procurar o motivo.
- `.env.example` documenta a chave, desligada. **Quem liga em produção é o dono, com o OK dele naquele momento** (R17).

### B3. Teste de R12 e dos limites (R12, R14)
- Teste que fixa que o caminho de envio não importa nem chama o cliente de produto da INK (`products-server`, `ink-product-client`) e que, com a chave ligada, `startProductsAction` não chega ao cliente.
- R14: os limites já existem em `submitCustomizationAction` (10 envios por IP em 10 min, tamanhos e caracteres validados, chave de idempotência). Teste confirma bairro vazio, só espaços, `<`, emoji e texto longo.

### B4. Documentação (R15)
- `docs/personalizacao-editor.md`: como montar o modelo "Seu bairro" (campo Cidade do tipo lista do IBGE, campo Bairro, sem editor de arte, sem compra direta) e a página com a Campanha em duas metades apontando para ele.
- `docs/ink/painel-manual.md`: passo da equipe depois de um pedido (nome "<Bairro> | Origem Personalizado <UF>", tag com o município, conferir "Lugares de <cidade>" depois do sync diário). O manual já diz que a API está off.

### B5. Testes e verificação do PR B
- `tests/unit/` para `validate` (cidade válida, inválida, fora da lista, UF trocada), `request-only` (chave, modelo sem compra direta, valores estranhos) e `summaryOf` com cidade.
- Integração com o armazenamento de solicitações já existente (`tests/integration`, se o banco estiver disponível) para o pedido do "Seu bairro".
- Visual em 1440 e 390: formulário "Seu bairro" com autocomplete, envio, página de acompanhamento.

## PR C: preço na página do modelo (R18, pedido do dono em 02/12/2026)
- Dado: `Customizer.price?: string` ("129.90", mesmo formato da INK, validado por `PRICE` em `schema.ts`). Ausente = a página não mostra preço (canecas da Uma Penca e modelos sem valor).
- Regra de exibição, uma função pura em `src/lib/customization/price.ts`: `shownPrice(model, direct, now)`. Com a compra direta valendo (`direct`), devolve `directPrices(model.directPurchase, "camiseta", now)` (o preço que a INK recebe, com o promocional na janela); senão `model.price`. Nunca mostra um valor diferente do que seria cobrado.
- Tela: `ModelPrice` (componente puro) acima do botão de envio do `CustomizerForm`; "Camiseta personalizada R$ 129,90" (riscado + promocional quando há). Só a página do modelo; hub, Campanha, home, menu e busca seguem sem preço (R2).
- Painel: campo "Preço mostrado na página (R$)" no editor do modelo; só é lido quando o formulário o traz (um formulário aberto antes do deploy não apaga o preço).
- Dados (D7): 129,90 nos quatro modelos, publicando cada um.
- Fora: preço por versão (Infantil) fora da compra direta; o valor que a INK cobra de verdade continua sendo o do produto que a equipe cria.

## PR D: preço nos cards (R19, pedido do dono em 02/12/2026)
- `CreateYourOwnCard` (tipo) volta a ter `price?`/`fullPrice?` ("R$ 129,90"; promocional + normal riscado); o componente os desenha na linha de preço de um card de produto e no `aria-label`.
- `personalizationCards(doc, media, region, now)` preenche os dois a partir de `shownPrice(model, now)`. `shownPrice` passa a decidir a compra direta sozinha (`effectiveDirectPurchase`, respeita a chave), de modo que a página do modelo e o card nunca discordam.
- Texto do painel (Personalização) e doc atualizados; a Campanha, o bloco da home, o menu e a busca seguem sem preço.

## Passos de painel e dados (depois do PR B no ar; precisam do login do dono)
1. **Mockup de Scharlau**: ler o produto 4671451 (só leitura, pelo conector), montar a imagem de página com a camiseta (formato dos outros modelos, vizinho de `pageMockup`), mostrar ao dono. Sem aprovação, não sobe.
2. **Subir a imagem** na biblioteca de mídia do painel.
3. **Criar o modelo "Seu bairro"**: tipo Camiseta, categoria INK da Lendas (`152191`, suposição aberta), campos Cidade (lista) e Bairro (texto, obrigatório), sem editor de arte, sem compra direta, imagem de página = o mockup.
4. **Montar a página** (Personalização → Montar a página Personalize a sua) e acrescentar os blocos: Banner ao vivo (um por modelo com editor de arte), Campanha em duas metades "Peça o seu bairro" (botão: modelo "Seu bairro"), cards. Opcional: a mesma Campanha na home, fora do ar até o dono querer.
5. **Menu**: conferir "Personalize" em Menu (nome, posição); publicar.
6. **Antes de publicar**: ler o rascunho. Publicar leva mudanças de qualquer pessoa; se houver alheias, parar e perguntar.
7. **Depois de publicar**: conferir `/sul/personalizar`, `/sul` (menu), o envio de um pedido de teste (cidade de teste, contato do próprio dono) e cancelar o pedido no painel.

## Requisitos → onde → teste
| Req | Onde | Teste |
|---|---|---|
| R1, R3 | A1 `hub.ts`, `global-index.ts` | `personalization-page.test.ts` |
| R2 | A1 `CreateYourOwnCard`, `page.tsx`, `HomeSections` | idem + visual |
| R4, R9 | A1, A2 `chrome.ts` | `navigation-config.test.ts` |
| R5 | A1 (cards) + painel (passo 4) | visual |
| R6, R7 | nenhum código (Campanha em duas metades); passo 4 | visual em produção |
| R8, R10 | A2 | `navigation-config.test.ts`, teste de `siteNavbar` |
| R11, R13 | B1 | `validate` + visual |
| R12, R14 | B3 | teste de B3 |
| R15 | B4 | revisão do texto |
| R16 | A1, A2 só acendem com o dono publicando o menu; passo 6 | visual |
| R17 | B2 | `request-only.test.ts` |
| R18 | C1 `price.ts`, `ModelPrice`, `CustomizerForm`, `customizer-form.ts` + painel | `model-price.test.ts`, `customizer-form.test.ts` |
| R19 | D1 `hub.ts`, `CreateYourOwnCard`, `customizer-cards.ts` | `personalization-hub.test.ts`, `create-your-own-card.test.ts`, `promo-personalizada.test.ts` |

## Riscos
- **Menu do cabeçalho da INK (Worker)**: o Worker lê a lista pronta; um link a mais deve aparecer sem deploy dele. Confirmo no preview antes de dizer que está pronto.
- **Documento publicado sem `personalize`**: o link nasce visível por padrão. Aceitável (o dono pediu o link), e ele pode ocultar.
- **Cards da Sul passam de 2 para 3** em `/sul/personalizar` (Lendas entra, sem preço) e para 4 com o "Seu bairro". Canecas ficam de fora. Aviso na entrega.
- **Painel**: o editor de campos de modelo é um componente de cliente grande; o campo novo é pequeno, mas o teste visual no painel é obrigatório.

## O que muda se o volume crescer 10x
Nada na lista (estática, 1 h de revalidação). A fila de solicitações é a mesma tabela de hoje; a equipe é o gargalo, não o código.
