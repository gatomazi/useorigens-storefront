# Fontes do Google Fonts

Usadas nas bases "Natal em família" e oferecidas na biblioteca do estúdio. Todas estão sob a SIL Open Font License 1.1 (texto em `OFL.txt`), que permite uso comercial e incorporação em estampas.

| Arquivo | Família | Origem |
| --- | --- | --- |
| `Graduate-Regular.ttf` | Graduate (Eduardo Tunni) | fonts.google.com/specimen/Graduate |
| `Caveat-Regular.ttf` | Caveat (Impallari Type) | fonts.google.com/specimen/Caveat |
| `CaveatBrush-Regular.ttf` | Caveat Brush (Impallari Type) | fonts.google.com/specimen/Caveat+Brush |
| `Montserrat-SemiBold.ttf` | Montserrat SemiBold (Julieta Ulanovsky) | fonts.google.com/specimen/Montserrat |

Os arquivos são o recorte "latin" do Fontsource (ASCII + Latin-1, com todos os acentos do português).

## Fonte própria

`OrigensPlaca-Regular.ttf` (Origens Placa) é da Use Origens: desenhada para a estampa da placa (pacote `OrigensPlaca-Pacote.zip`, 29/10/2026), com A–Z, 0–9, os acentos do português e números de largura igual. Sem restrição de incorporação. Cobre o nome de todos os 5.571 municípios do IBGE.

## Fonte comprada: Handelson Six

`HandelsonSix-Maiusculas.otf` (Handelson Six, © 2016 Mika Melvas) é a fonte da estampa "Lendas" (a mesma do `arte-lojas/gerar_estampa_escrita.py`, com a textura desgastada no próprio desenho das letras). Não é livre: o dono confirmou em 03/12/2026 que pode ser usada na web (a base a entrega ao navegador do cliente para a prévia ao vivo).

O arquivo do repositório é um **recorte** do original (`arte-lojas/font/handelson/handelson-six.otf`, 660 KB): só maiúsculas, números, pontuação e os acentos do Latin-1 (323 KB), porque a estampa sempre escreve em maiúsculas. O original continua só no `arte-lojas`. Para refazer o recorte:

```
python -m fontTools.subset handelson-six.otf --layout-features=kern --output-file=HandelsonSix-Maiusculas.otf \
  --unicodes=U+0020-0040,U+0041-005A,U+005B-0060,U+00A0-00BF,U+00C0-00DE,U+0178,U+2018-2019
```

## Xiangcui Kesong (a letra de "LÁ DE …" da Origem)

`XiangcuiKesong-Maiusculas.ttf` é um **recorte** da Xiangcui Kesong (香萃刻宋, `arte-lojas/font/xiangcui-kesong/kesong-latest.ttf`, 20 MB por causa dos caracteres chineses): só maiúsculas, números e pontuação do Latin-1 (23 KB). Licença SIL Open Font License 1.1 (`OFL-XiangcuiKesong.txt`): uso comercial e na web livres, recorte permitido. Usada na estampa "Seu bairro". Para refazer o recorte:

```
python -m fontTools.subset kesong-latest.ttf --layout-features=kern --output-file=XiangcuiKesong-Maiusculas.ttf \
  --unicodes=U+0020-0040,U+0041-005A,U+005B-0060,U+00A0-00BF,U+00C0-00DE,U+0178,U+2018-2019
```
