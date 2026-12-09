# Contagem regressiva (timer do Natal na home)

Uma **faixa fina** da home com os **dias : horas : minutos** que faltam para uma data, o título e um botão discreto. Convive com o resto da página sem ser a
evidência dela: **60 px de altura** no desktop e no tablet, **80 px** no celular. Some sozinha quando a data chega. É uma **composição da "Campanha regional"**
(como a "Dividida"), então se liga, move, esconde e publica pelo painel como qualquer seção.

- **Desktop/tablet:** uma linha (título, os números, o botão com contorno). Em telas de 1280 px ou mais, o **subtítulo** aparece pequeno ao lado do título (na mesma
  linha, truncado se for comprido); em telas menores ele não aparece, para a faixa não crescer.
- **Celular:** duas linhas curtas (título; números e o botão). Ali o botão é só a **seta** (as palavras não cabem ao lado dos números); o texto dele continua para o
  leitor de tela e aparece inteiro a partir de 640 px.

## Como colocar (painel)

1. **Home → Adicionar seção → Campanha regional.**
2. No editor da seção, em **Composição**, escolha **Contagem regressiva**.
3. Preencha:
   - **A contagem termina em**: data e hora **de Brasília** (ex.: `24/12/2026 23:59`). Sem a data a faixa não aparece e a publicação é recusada.
   - **Título** (ex.: "Falta pouco para o Natal") e **Subtítulo** (só aparece em telas de 1280 px ou mais).
   - **Botão** (opcional): "Ver camisetas de Natal" → coleção Natal. Um botão que não leva a lugar nenhum na região é deixado de fora e a faixa continua.
   - **Cor de fundo**: sólida ou degradê (ex.: o vermelho do Natal `#a8322d`). Sem cor, usa a da região. O texto fica branco sobre fundo escuro e escuro sobre fundo
     claro; o painel avisa (e bloqueia o publicar) se a cor deixar o texto ilegível.
4. Arraste a seção para logo abaixo do banner e **Publicar**.

Foto: a composição não usa imagem (só a cor); a foto da seção é ignorada.

## Como funciona

- **Ao vivo:** o navegador do cliente conta com o relógio dele e atualiza **uma vez por minuto**, no minuto exato da contagem (não numa grade fixa).
- **Cache:** a home da região é regenerada a cada 60 s (ISR, `revalidate = 60`). O HTML que sai do servidor traz os números do instante em que a página foi
  gerada (o mesmo que o navegador desenha na primeira pintura, sem erro de hidratação); em seguida o relógio do cliente assume, então no máximo o número
  "pula" de uns poucos minutos para o certo logo depois de a página abrir. Depois de publicar, a faixa leva cerca de 1 minuto para aparecer.
- **Fim:** quando chega a data, a faixa inteira some no navegador, mesmo que o HTML em cache ainda a traga. A página gerada depois da data já nem a inclui.
  Uma data que já passou não bloqueia a publicação (a faixa simplesmente não aparece); sem data, bloqueia.
- **Leitor de tela:** os números são decoração (`aria-hidden`); ele recebe a frase "Faltam 15 dias, 2 horas e 32 minutos" (sem anunciar a cada minuto).
- **Horário:** Brasília não tem horário de verão (UTC−3 fixo). A data é guardada como `2026-12-24T23:59:00-03:00` em `countdownEndsAt`.

## Limites

- Só na **home da loja** (as seções do painel); não aparece na faixa do topo nem na INK.
- A faixa do topo continua contando só **dias inteiros** (`{faltam}`), sem relógio ao vivo.
- Em Norte e Centro-Oeste (que seguem a Sul) a faixa vem junto; se o botão não levar a lugar nenhum lá (ex.: um modelo de personalização que a região não tem), perde só o
  botão e o contador continua (diferente das outras campanhas, que saem inteiras).

## Onde está no código

- `src/lib/site-config/countdown.ts` — conta pura (dias, horas, minutos; quando acordar de novo).
- `src/components/home/CountdownBand.tsx` — a faixa (cliente: relógio, esconde no fim).
- `src/components/home/HomeSections.tsx` — `campaign` com `variant: "countdown"`.
- `src/lib/site-config/schema.ts` — composição `countdown` e o campo `countdownEndsAt`; `section-form.ts` lê o campo (data de Brasília → instante).
- `src/lib/admin/validate-draft.ts` — publicação recusada sem data; legibilidade julgada como a da "Dividida".
- Testes: `tests/unit/contagem-regressiva.test.ts`, `tests/e2e-countdown/` (`npm run test:countdown`).
