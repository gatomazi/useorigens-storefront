# Tarefas: página "Personalize a sua" completa, link no topo e pedido de estampa para bairros

Spec: [spec.md](spec.md) · Plano: [plan.md](plan.md)

Regra de todas: ao fim de cada tarefa, rodar `npm run typecheck`, o vitest da área e o `eslint` dos arquivos tocados, ler o próprio diff (no máximo 5 pontos: o que mudou, o que cada parte não óbvia faz, se seguiu o `How`, riscos) e só então commitar (`<tipo>: <título>`, em português). Nada de merge, deploy ou liga da chave em produção sem o OK do dono. PR com o corpo em português e capturas de 1440×900 e 390×844 do que muda. Testes que leem `data/generated` precisam da cópia local (ver T1).

## PR A · lista e menu (`feat/personalize-hub`, worktree `useorigens-personalize-hub`)

- [x] **T1. Worktree pronta e spec no repo** (entrega)
  - How: copiar `data/generated`, `data/admin-dev` e `.env.local` do checkout principal e clonar `node_modules` com `cp -cR`; commitar `specs/002-personalize-e-bairros/` sozinho.
  - Verify: `npm run typecheck` e `npx vitest run tests/unit/personalization-page.test.ts tests/unit/personalization-hub.test.ts` passam antes de qualquer mudança.
- [x] **T2. Lista de modelos: camisetas com ou sem editor, sem caneca, sem preço** (R1, R2, R3, R4)
  - How: em `hub.ts`, `personalizationCards` deixa de exigir `studioArts` (mantém a exclusão de Uma Penca), perde `cardPrice` e ganha `cta`; extrair `listablePersonalizationModels(doc, media)` e usá-la em `global-index.ts` para os modelos de camiseta.
  - Verify: `personalization-hub.test.ts` e `global-search.test.ts` com casos novos (só solicitação aparece, caneca não, nenhum `price`, `cta` certo, sem imagem no pacote some, busca e lista iguais).
- [x] **T3. Cards e textos sem preço** (R2)
  - How: `CreateYourOwnCard` sem `price`/`fullPrice` e com o botão de `card.cta`; `personalizar/page.tsx` e o bloco `personalization-models` da `HomeSections` usam `card.cta`; sai a frase "compra na hora" e a variável `instant`; `customizer-cards.ts` perde os campos de preço.
  - Verify: `personalization-page.test.ts` (renderização do card e do texto da lista simples); `grep -rn "compra na hora" src` sem resultado na seção; captura de `/sul/personalizar` (preço ausente).
- [x] **T4. Destino `personalize` no menu** (R8, R9)
  - How: `NAV_DESTINATIONS` ganha `personalize` e `NAV_DESTINATION_LABEL` o nome "Personalize"; `NavigationInput.personalizeHref?` faz `navData` acrescentar o link depois dos da home; sem `personalizeHref`, sem link.
  - Verify: `navigation-config.test.ts` (rótulo, ordem e `visible` editáveis; sem `personalizeHref` não aparece; documento publicado antigo com 3 links continua válido).
- [x] **T5. O menu sabe quando a página tem cards e o editor mostra o link** (R9, R10)
  - How: `regionChrome` calcula `personalizeHref` com `personalizationCards(doc, media, region).length > 0` do pacote publicado; `NavigationEditor.tsx` (estado inicial e `toConfig`), `navegacao/page.tsx` e `aparencia/page.tsx` passam o mesmo dado; `siteNavbar` não muda.
  - Verify: `navbar.test.ts` com caso novo (o link chega a `bar` e `blocks` com endereço completo; sem cards, não chega); `header-links.test.ts` sem regressão.
- [x] **T6. Verificação visual e PR A** (R16, entrega)
  - How: subir o servidor local com um pacote de teste que tenha Natal, Placa, Lendas e um modelo só por solicitação; abrir desktop 1440×900 e celular 390×844 em `/sul/personalizar`, no menu do topo e no menu do celular; `gh pr create` com corpo em português.
  - Verify: capturas anexadas; `npm run typecheck`, `npm run lint` e `npx vitest run` sem falha nova (as 2 falhas antigas de `pg-stores.test.ts` não contam); PR aberto.

## PR B · só solicitação (`feat/personalize-solicitacao`, worktree novo, a partir da `main` depois do PR A)

- [x] **T7. Campo de cidade no modelo e na validação** (R11)
  - How: `CustomField.type: "text" | "city"` no `schema.ts`; `validateSubmission(m, input, checks?)` exige "Nome/UF" (`parseCityValue`) e, no servidor, `cityExists`; `summaryOf` e o resumo ao vivo mostram "Nome (UF)".
  - Verify: `customization-validate.test.ts` (cidade válida, sem UF, fora da lista, UF trocada, campo vazio obrigatório e opcional); o `schema` recusa `type` desconhecido.
- [x] **T8. Campo de cidade no formulário, no envio e no painel** (R11, R13)
  - How: `submitCustomizationAction` passa `cityExists` (lista do IBGE no servidor); `CustomizerForm` desenha o `CityField` no campo `city`; `customizer-form.ts` e o editor de campos do painel escolhem o tipo ("Texto" ou "Cidade (lista do IBGE)").
  - Verify: `customizer-form.test.ts` e `customization-artwork-action.test.ts` com casos novos; captura do formulário "Seu bairro" de teste (desktop e celular) com autocomplete; a fila mostra "Cidade: … (UF)" e "Bairro: …" em linhas separadas.
- [x] **T9. Chave `PERSONALIZACAO_SO_SOLICITACAO`** (R17)
  - How: `request-only.ts` (puro) com `requestOnly(env)` e `effectiveDirectPurchase(model, env)`; usado só em `startProductsAction` (responde `fallback: true`) e em `CustomizerPageView` (`direct`); aviso fixo no painel de Personalização quando ligada; `.env.example` documenta, desligada.
  - Verify: `request-only.test.ts` novo (ligada/desligada, valores `on`/`1`/`true`, modelo sem compra direta, valores estranhos); com a chave ligada, o formulário de Natal local fica em "Enviar solicitação".
- [x] **T10. Fixar que o envio nunca fala com a INK e os limites** (R12, R14)
  - How: teste que mocka `inkProductClientFor`/`startProductJob` e prova que `submitCustomizationAction` não chama nenhum, e que `startProductsAction` com a chave ligada não chega ao cliente; casos de bairro vazio, só espaços, `<`, emoji e texto longo.
  - Verify: `npx vitest run` do arquivo novo; o teste falha se alguém ligar o envio ao cliente da INK (conferido ao quebrar de propósito uma vez e desfazer).
- [x] **T11. Documentação para a equipe** (R15)
  - How: `docs/personalizacao-editor.md` ganha "Pedido de estampa para bairro (só solicitação)": modelo, campos, a Campanha em duas metades apontando para ele; `docs/ink/painel-manual.md` ganha o passo da equipe (nome "<Bairro> | Origem Personalizado <UF>", tag com o município, conferir "Lugares de <cidade>" depois do sync).
  - Verify: leitura do texto contra o código; nenhum comando que use a API de produto da INK.
- [x] **T12. Verificação visual e PR B** (R11–R15, R17, entrega)
  - How: com a chave ligada e desligada, enviar um pedido de teste do "Seu bairro" no ambiente local e ver a página de acompanhamento e a fila no painel; capturas desktop e celular; `gh pr create`.
  - Verify: capturas anexadas; `npm run typecheck`, `npm run lint` e `npx vitest run` sem falha nova; PR aberto.

- [x] **T13. Preço na página do modelo** (R18)
  - How: `Customizer.price?` ("129.90", validado como os preços da INK) + campo "Preço mostrado" no editor do modelo; `shownPrice(model, direct, now)` devolve o preço da compra direta (com promoção) quando ela vale e senão `model.price`; a página passa o resultado ao formulário, que mostra `ModelPrice` acima do botão. Nenhum outro lugar muda.
  - Verify: testes do auxiliar, do campo do painel, do esquema e da marcação; as páginas de Natal, Placa, Lendas e Seu bairro mostram "R$ 129,90" depois de preenchido no painel e os cards do hub seguem sem preço.

- [x] **T14. Preço nos cards** (R19)
  - How: `price`/`fullPrice` voltam ao cartão; `personalizationCards` os preenche com `shownPrice(model, now)` e `shownPrice` passa a olhar a chave sozinha; a página do modelo usa a mesma função.
  - Verify: testes do hub, do cartão, da promoção e do preço; `/sul/personalizar` mostra "R$ 129,90" em cada card com preço (capturas desktop e celular) e a Campanha segue sem preço.

## Dados e painel (depois do PR B no ar; o dono entra no painel ou acompanha)

Não são tarefas de código. Cada passo só começa com o OK do dono.

- [ ] **D1. Mockup de Scharlau** (R6)
  - How: ler o produto INK 4671451 pelo conector (só leitura), montar a imagem de página com a camiseta no mesmo formato dos outros modelos e mostrar ao dono.
  - Verify: o dono aprova a imagem; sem aprovação, nada sobe.
- [ ] **D2. Criar o modelo "Seu bairro" no painel** (R11)
  - How: Personalização → novo modelo de camiseta, categoria INK da Lendas (`152191`, suposição a confirmar), campos Cidade (tipo lista do IBGE, obrigatório) e Bairro (texto, obrigatório), sem editor de arte, sem compra direta, imagem de página = o mockup.
  - Verify: a prévia do painel mostra o formulário; um pedido de teste (cidade de teste, contato do dono) aparece na fila e é cancelado.
- [ ] **D3. Montar a página "Personalize a sua" e os blocos** (R5, R6)
  - How: Personalização → Montar a página; acrescentar os Banners ao vivo dos modelos com editor, a Campanha em duas metades "Peça o seu bairro" com botão para o modelo "Seu bairro" e os cards; olhar o rascunho antes (publicar leva mudanças de terceiros; se houver alheias, parar e perguntar).
  - Verify: a prévia do painel em desktop e celular.
- [ ] **D4. Menu e home** (R7, R8)
  - How: Menu → conferir "Personalize" (nome, posição, visível); a Campanha "Peça o seu bairro" na home só se o dono quiser, fora do ar até ele decidir.
  - Verify: prévia do menu; nenhuma home publicada ganha o bloco sem o dono publicar.
- [ ] **D5. Publicar e conferir em produção** (R16)
  - How: publicar com o OK do dono; conferir `/sul/personalizar`, `/sul` (menu desktop e celular), o cabeçalho de uma página de produto da INK e um pedido de teste.
  - Verify: capturas de produção; pedido de teste cancelado.
- [ ] **D6. Ligar a chave em produção** (R17)
  - How: com o OK do dono naquele momento, `railway variables --set PERSONALIZACAO_SO_SOLICITACAO=on` no serviço `useorigens-storefront`, e conferir Natal e Placa nas três regiões.
  - Verify: o formulário de cada modelo termina em "Enviar solicitação"; nenhum produto novo na INK; logs sem erro de criação.
- [ ] **D7. Preço 129,90 nos quatro modelos** (R18)
  - How: com o PR do T13 no ar, preencher "Preço mostrado" = 129,90 em Natal em família, Placa da sua cidade, Lendas e Seu bairro e publicar cada modelo, com o OK do dono.
  - Verify: as quatro páginas mostram "R$ 129,90" acima do botão e os quatro cards de `/sul/personalizar` mostram o mesmo valor; a campanha e a home continuam sem preço.
