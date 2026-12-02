# Spec: Página "Personalize a sua" completa, link no topo e pedido de estampa para bairros

Status: approved (spec) · Date: 2026-12-01 · Respostas do dono em 01/12/2026 e 02/12/2026 (preço na página do modelo, R18; preço nos cards, R19): "no topo" = menu superior; mockup do "Seu bairro" a partir da camiseta de Scharlau; chave do R17 aprovada; **a seção de personalização não mostra preço**; canecas não entram na página; plano aprovado.

Origem: pedido do dono em 29/11–01/12/2026. A INK desligou a criação e a edição de produto pela API (403, desde ~06/11/2026; ver `docs/ink/painel-manual.md` §1). Então a loja não pode criar a camiseta "por debaixo dos panos": o pedido de bairro volta a ser uma **solicitação** que a equipe atende à mão. O dono também quer uma página com blocos para todas as personalizações da loja, no topo do site.

## Goal
Dar ao cliente um lugar só, visível no topo, onde ele vê tudo o que pode personalizar e pede a estampa do seu bairro, sem que o site crie produto na INK. Dar à equipe a fila de pedidos já existente, com cidade/UF e bairro bem preenchidos.

## O que existe hoje (produção, 01/12/2026)
- `/<região>/personalizar` existe e a página composta pelo painel (`personalize-a-sua`) **não está montada em nenhuma região**: aparece a lista simples, com 2 cards (Natal em família e Placa da sua cidade) em Sul, Norte e Centro-Oeste.
- A Sul tem 4 modelos ativos (Lendas, Canecas, Natal, Placa); Norte e Centro-Oeste, 2 (Natal e Placa). **Lendas não aparece na página**: a lista só aceita modelos com editor de arte (`personalizationCards`), e a busca do site já lista todos os ativos de camiseta. As duas listas discordam. As Canecas ficam em "Outros artigos" e **não entram** na página (decisão do dono, 01/12/2026: já estão todas lá).
- **Os cards da página mostram preço hoje** (R$ 119,90 em `/sul/personalizar`, na Placa, e em `/norte/personalizar`), e o texto da lista simples promete "compra na hora". O dono não quer preço na seção de personalização. As páginas dos modelos não mostram preço.
- Blocos de página já prontos: Topo da página, Banner ao vivo (um modelo com editor de arte por bloco), Estampas personalizáveis (cards), Campanha, Grade de imagens, Carrossel. Os dois blocos de personalização só existem em página, nunca na home.
- O menu do topo só aceita links para seções da home (Estilos, Fala daqui, Estados e seções marcadas "mostrar no menu"). Não há link livre para uma página.
- O caminho de solicitação nunca saiu do código: formulário, fila em Personalização → Solicitações, página privada do cliente `/<região>/personalizar/solicitacao/<token>`, contato visível só no painel.

## Requirements

Lista de modelos (página e busca)
- R1: Quando a região tem modelos ativos de personalização, a página `/<região>/personalizar` deve mostrar um card para cada um, na ordem do painel: de camiseta, com editor de arte ou só por solicitação (como Lendas e o novo "Seu bairro"). Modelos de caneca e de outros artigos da Uma Penca ficam fora da página, como hoje (têm a sua própria lista em "Outros artigos"). Um modelo que não pode ter card (sem imagem no pacote publicado, de outra região) fica de fora, nunca um card quebrado.
- R2: Nenhum card, bloco ou texto da seção de personalização (página `/<região>/personalizar`, Banner ao vivo, "Peça o seu", cards da lista simples) mostra preço, promoção ou a frase "compra na hora", seja o modelo de compra direta ou não. Um card de modelo com editor de arte tem o botão "Personalizar"; um de modelo só por solicitação, "Solicitar".
- R3: A lista da página (simples e bloco "Estampas personalizáveis") e a busca do site devem listar os mesmos modelos de camiseta. A busca continua achando as canecas, como hoje.
- R4: Quando a região não tem nenhum modelo para listar, a página continua respondendo 404 e o link do topo (R9) não aparece.

Blocos da página
- R5: O painel deve permitir montar a página "Personalize a sua" com um bloco por personalização: Banner ao vivo (modelos com editor de arte, um bloco para cada), o novo bloco "Peça o seu" (R6) e os cards (R1). A ordem e a visibilidade de cada bloco são do dono.
- R6: Existe um bloco novo, "Peça o seu", ligado a um modelo só por solicitação: título e texto editáveis, a imagem do modelo e um botão que abre o formulário do modelo (padrão "Solicitar"). Some sozinho quando o modelo está inativo, sem imagem ou é de outra região.
- R7: O bloco "Peça o seu" também pode ser adicionado à **home** pelo painel (Home → Componentes). Nenhuma home publicada o ganha sem o dono adicionar e publicar.

Link no topo
- R8: A região deve ter, no menu do topo e no menu do celular, um link "Personalize" para `/<região>/personalizar`. O nome, a posição e a visibilidade são editáveis no painel.
- R9: O link só aparece enquanto a página tem ao menos um card (R4). Nenhuma região fica com link para página vazia.
- R10: O cabeçalho que a loja envia para as páginas de produto da INK (Worker) deve trazer o mesmo link, na mesma ordem.

Modelo "Seu bairro" (só solicitação)
- R11: Quando o cliente abre o modelo "Seu bairro", deve escolher a cidade numa lista do IBGE (nome e UF), escrever o bairro e deixar um contato (WhatsApp ou e-mail) e enviar a solicitação.
- R12: Enviar a solicitação nunca deve criar nem alterar produto na INK, nem tentar. O cliente recebe a página privada de acompanhamento e a mensagem de que a equipe vai criar a estampa e entrar em contato.
- R13: Na fila Personalização → Solicitações, o pedido mostra cidade/UF e bairro separados (para a equipe lançar a tag do município na arte) e o contato.
- R14: Os pedidos têm o mesmo limite de abuso das outras solicitações (campos validados, tamanho máximo, sem envio repetido em sequência).
- R15: O passo manual da equipe fica documentado: criar a arte na INK, nome "<Bairro> | Origem Personalizado <UF>", tag com o nome do município (já resolvido no código: a arte entra em "Lugares de <cidade>"), conferir no sync diário.

Entrega e segurança
- R16: Nenhuma mudança de comportamento aparece em produção sem o dono publicar: sem a página montada, a home e o menu atuais continuam iguais, exceto R1–R4 (a lista simples passa a mostrar os modelos que faltam, sem preço) e o link do topo (R8), que o dono pode ocultar.
- R17: Uma chave de ambiente (`PERSONALIZACAO_SO_SOLICITACAO`), **aprovada pelo dono em 01/12/2026**, faz todo modelo funcionar como solicitação enquanto a INK estiver off: nenhum modelo cria produto e o envio vira solicitação com a página de acompanhamento (R12). O código sai com a chave desligada; quem liga em produção é o dono, depois do deploy, com o OK dele naquele momento. Todo ponto que decide "compra direta" passa por um único auxiliar que respeita a chave.
- R18: **Pedido do dono em 02/12/2026** ("adicione o preço nas personalizadas, hoje não tem antes de criar, e nem na página de personalização"; valor: R$ 129,90). A página de cada modelo de camiseta (`/[região]/personalizar/<slug>`) mostra o preço acima do botão de envio, para o cliente ver o valor antes de pedir ou criar. O preço é um dado do modelo (campo "Preço mostrado" no painel, `Customizer.price`, "129.90"), editável por modelo. Com a compra direta valendo, a página mostra o preço que a INK vai receber (normal e promocional, riscado), nunca outro. **Continuam sem preço** os cards do hub, a Campanha "Peça o seu bairro", o bloco da home, o menu e a busca (regra do R2 intacta).
- R19: **Pedido do dono em 02/12/2026** ("senti falta do preço no próprio card, na página /personalizar, semelhante a como se fosse um produto"). Substitui, só para os cards, a parte do R2 que proibia preço: cada card de modelo de camiseta mostra o preço do modelo (mesma regra do R18: o da compra direta quando ela vale, com a promoção riscada; senão o campo "Preço mostrado"), na linha de preço de um card de produto, e nada quando o modelo não tem preço. O resto do R2 fica: sem a frase "compra na hora", e a Campanha "Peça o seu bairro", o bloco da home, o menu e a busca seguem sem preço.

## Non-functional
- A página continua estática com revalidação de 1 h; não chama a INK para listar modelos.
- Celular 390 px e desktop 1440 px sem rolagem horizontal; mesmo visual das páginas de lista do site.
- Falha: se a imagem do modelo não está no pacote, o card some e o resto da página funciona.
- A solicitação não depende da INK estar no ar.

## Edge cases
- Modelo ativo sem imagem de página (o painel já recusa ativar).
- Norte e Centro-Oeste não têm Lendas nem Canecas: a página lista só o que a região tem.
- Cidade com nome repetido em estados diferentes (a lista traz a UF).
- Cliente digita bairro com emoji, texto longo ou só espaços.
- A página composta existe no painel mas todos os blocos estão vazios: continua 404 e sem link no topo.
- `/<região>/h/personalize-a-sua` continua redirecionando para `/<região>/personalizar`.
- Dono oculta o link do topo mas a página segue no ar.

## Out of scope
- Canecas e outros artigos da Uma Penca na página (ficam em "Outros artigos").
- Criar produto ou tag na INK pelo código (a API está off).
- Aplicar as tags de município nas artes personalizadas existentes (tarefa de dados, pela tela do painel da INK, depois da aprovação do dono).
- Galeria "já feitas" com artes de bairro/localidade existentes dentro do bloco (pode virar o spec 003).
- O balão do assistente listar artes personalizadas.
- Seção "Avaliações de clientes" no painel de produção (depende do login do dono).
- Altura Trek.
- Mudar `sitemap`/indexação de `/personalizar` (segue como está).

## Open questions / assumptions
- RESOLVIDO: "colocamos no topo" = link no menu superior (R8).
- ASSUMPTION: o formulário do bairro tem só cidade, bairro e contato (pergunta 2 sem resposta). Foto de referência e texto livre ficam de fora da primeira versão.
- ASSUMPTION: o bloco da home (R7) é o bloco "Peça o seu" do bairro, não os cards (a lista de cards da home fica para depois).
- ASSUMPTION: a primeira versão do "Seu bairro" vale para as três regiões, com a mesma imagem de página.
- RESOLVIDO: a imagem de página do "Seu bairro" é um mockup feito com a camiseta de Scharlau. O dono aprova a imagem antes de ela entrar no painel; subir a imagem no painel precisa de login.
- PERGUNTA: o modelo exige uma categoria da INK de origem (`source`). Sugestão: a mesma categoria de Lendas (um modelo só de solicitação), até você indicar outra.
- RESOLVIDO: a chave do R17 entra. Hoje Placa (Sul, Norte e Centro-Oeste) e Natal (Norte e Centro-Oeste) ainda tentam criar produto na INK e esbarram no 403 (Natal da Sul já está com compra direta desligada). Não verifiquei o que o cliente vê quando falha; o código tem um "plano B" que oferece a solicitação à equipe.
- Passos do painel (você faz ou acompanha; precisa de login): criar o modelo "Seu bairro", **Montar a página Personalize a sua**, acrescentar os blocos, publicar. Publicar leva as mudanças não publicadas de qualquer pessoa, então olho o rascunho antes.
