# Centróides dos municípios e "município mais próximo" (sem polígonos, sem rede)

Contexto: para sugerir "a camiseta da cidade onde você está", o navegador entrega latitude e longitude (com a permissão da pessoa). A conta "qual cidade fica mais perto" é feita **no aparelho**: a coordenada nunca é enviada nem guardada. Para isso o site carrega uma tabela pequena, com o ponto central e o raio de cada município, e uma função pura que escolhe o mais próximo. Nenhuma chamada de rede acontece em tempo de execução: a rede só existe no script que gera a tabela.

Complementa `docs/decisions/0004-editorial-mesoregion-navigation.md` (a geografia de navegação). Esta tabela não entra na navegação nem substitui `data/geo/municipios.json`: é só a posição de cada município.

## Peças

| Arquivo | O que é |
| --- | --- |
| `data/geo/centroides.json` | A tabela, versionada no git. Gerada, nunca editada à mão. |
| `src/lib/geo/centroids.ts` | `haversineKm`, `nearestMunicipalities` e os tipos (`CentroidTable`...). **Puro**: sem I/O, sem Node, sem `server-only`; roda também no navegador. |
| `scripts/build-centroids.mts` | Gera a tabela a partir das malhas municipais do IBGE. Só em desenvolvimento. |
| `scripts/centroid-geometry.ts` | A geometria do script (centróide por área e raio), separada para ser testada. O site nunca a importa. |
| `tests/unit/centroids.test.ts` | Integridade da tabela, lugares reais, entradas inválidas, regra de ordenação e a geometria. |

## A tabela

```json
{ "v": 1, "fonte": "IBGE malhas v3 (qualidade=intermediaria)", "geradoEm": "2026-12-04",
  "municipios": { "4314902": [-30.095, -51.1643, 12.5], ... } }
```

Cada linha é `[latitude, longitude, raioKm]` (latitude e longitude com 4 casas, raio com 1) e a chave é o código IBGE de 7 dígitos, como texto. Uma linha por município no arquivo, para o diff do git ser legível. Cobre 5.570 dos 5.571 municípios de `data/geo/municipios-brasil.json` (a exceção é a lacuna declarada abaixo) e 2.108 dos 2.109 de `municipios.json`, as três regiões da loja (o Sul inteiro, os 1.191). Só entram municípios dessas listas: o que a malha traz e não é município fica de fora.

### Tamanhos reais

| Recorte | Linhas | Arquivo | gzip |
| --- | ---: | ---: | ---: |
| Completa (Brasil) | 5.570 | 194,3 KB | 67,2 KB |
| Sul + Norte + Centro-Oeste | 2.108 | 73,9 KB | 26,3 KB |
| Só o Sul (PR, SC, RS) | 1.191 | 41,8 KB | 14,4 KB |

Cada linha tem uns 34 bytes; só a chave (o código de 7 dígitos entre aspas) são ~10. O formato não encolhe muito mais sem mudar a chave. Por isso: **carregar a tabela com `import()` dinâmico, depois que a pessoa der a permissão** (como `loadBrazilCities`), nunca no pacote inicial do navegador. Quem só precisa de uma região pode passar `ids` à função (a tabela inteira continua sendo baixada) ou, se o tamanho pesar, gerar um recorte por região.

## Como regenerar

```bash
npx tsx scripts/build-centroids.mts                       # qualidade "intermediaria" (padrão): ~12 MB baixados, ~30 s
npx tsx scripts/build-centroids.mts --qualidade=minima    # ~3,5 MB, mas veja "Por que intermediaria"
```

O script faz 27 requisições (uma por UF) a `https://servicodados.ibge.gov.br/api/v3/malhas/estados/<código da UF>?intrarregiao=municipio&formato=application/vnd.geo+json&qualidade=<...>`, com 600 ms entre elas e até 4 tentativas por UF em erro de rede ou 5xx/429. Recusa-se a escrever se faltar qualquer município das três regiões da loja (fora a lacuna declarada abaixo), se a resposta não tiver a forma esperada ou se o total cair mais de 1% em relação ao arquivo que já existe. Rodar de novo no mesmo dia dá o mesmo arquivo. Quando o IBGE publicar uma malha nova, regenerar e conferir o diff; o teste de integridade avisa se algo saiu do lugar.

### O que o script calcula

- **Centróide ponderado pela área**, pela fórmula de Gauss (shoelace), numa projeção plana local com cos(latitude) por vértice (senoidal). Essa projeção preserva áreas, então o peso de cada parte de um `MultiPolygon` (ilhas, enclaves) e a subtração dos buracos saem certos até num município do tamanho de Altamira (PA). O sentido do anel (horário ou anti-horário) não importa.
- **Raio equivalente** = `sqrt(área / π)` em km: o raio do círculo com a mesma área do município.
- **Uma exceção deliberada a "somar todas as partes"**: uma parte separada a mais de 150 km da maior (ilha oceânica) fica de fora. Só Vitória (ES) tem uma, a ilha da Trindade a 1.100 km: somada, ela puxava o centróide da cidade 120 km para dentro do mar. Entre os 41 `MultiPolygon` das malhas, nenhum outro é afetado.

### Por que `intermediaria` e não `minima`

A malha mínima simplifica tanto os municípios pequenos que Taboão da Serra (SP) vira um quadrilátero de 0,6 km² (a área real é ~20 km²) e Cabedelo (PB) 3,9 km² (real ~32 km²). O centróide quase não sente (mediana de erro 0,2 km), mas o **raio** sim, e é o raio que decide quem vence perto da divisa. Medido contra a qualidade máxima em PB, SC e SP: erro de área no percentil 99 de 17% a 24% (pior caso ~90%) na mínima, e ~2% (pior caso 12%) na intermediária. O tamanho da tabela final é o mesmo. O campo `fonte` da tabela diz qual qualidade foi usada.

### Lacuna conhecida: Boa Esperança do Norte (MT, 5101837)

O IBGE lista o município na API de localidades, mas não serve malha dele em nenhuma qualidade (a malha de MT traz 141 municípios, não 142, e `/malhas/municipios/5101837` responde 500). Sem polígono não há centróide, e **não inventamos coordenada**: ele fica fora da tabela (`KNOWN_MESH_GAPS` no script, `MESH_GAPS` no teste) e quem estiver lá recebe um vizinho. O script continua pedindo; no dia em que o IBGE publicar, ele passa a ser medido sem mudar nada, e o teste de integridade falha de propósito para lembrar de esvaziar as duas listas. Qualquer **outro** município das três regiões sem centróide aborta a geração.

## A regra de escolha: por que o raio

`nearestMunicipalities(tabela, lat, lon, { ids?, limit = 3, maxKm = 60 })` devolve `{ id, distanceKm, inside }[]` ordenado por:

1. `inside` primeiro: a distância até o centróide é no máximo o raio (o ponto está dentro do "círculo equivalente");
2. depois a menor distância até a **borda** do círculo, `max(0, distância − raio)`;
3. depois a menor distância até o centróide (também desempata dois círculos que contêm o ponto; por fim, o código do município, para a ordem ser estável).

Fica de fora quem tem a borda a mais de `maxKm` (padrão 60 km). Coordenada inválida (não numérica, NaN/Infinity, latitude fora de −90..90, longitude fora de −180..180), `limit < 1` ou `maxKm < 0` devolvem `[]`. `ids` restringe a busca (códigos como texto ou número; repetidos contam uma vez; desconhecidos são ignorados).

Ordenar só pela distância até o centróide dá o ponto ao vizinho pequeno sempre que o município grande tem o centro longe. Casos reais (a posição é o centro da cidade, que cai dentro do polígono do IBGE):

- **Cuiabá (−15,6014; −56,0979)**: o centróide de Várzea Grande está a 16,1 km, o de Cuiabá a 29,9 km. Só pela distância ganharia Várzea Grande. Mas o raio de Cuiabá é 37,2 km (o ponto está dentro) e o de Várzea Grande é 15,2 km (fora por 0,9 km). Cuiabá vence.
- **Manaus (−3,1190; −60,0217)**: o centróide de Manaus está a 60,9 km e o raio é 60,4 km (0,5 km de borda); o de Careiro da Várzea está a 50,5 km, mas com raio de 29 km fica a 21,5 km da borda. Vence a borda mais perto, Manaus.

Medição de apoio (desenvolvimento, contra os polígonos do IBGE; não faz parte do teste): sorteando pontos dentro do território e perguntando qual município o ponto realmente está, a regra acerta o primeiro em **~80% (Sul) e ~73% (Norte e Centro-Oeste)** dos pontos sorteados por área, contra ~72% e ~62% da distância pura ao centróide, e o município certo está entre os três primeiros em ~98,5% (Sul) e ~95% (Norte e Centro-Oeste). Sorteando um ponto por município (dá mais peso aos pequenos) o ganho é menor: ~81% contra ~79% no Sul.

## Limites conhecidos (leia antes de depender disto)

- **O centróide mais perto não é "o município que contém o ponto".** Não há polígonos no site. Perto de uma divisa o vizinho pode ganhar, e o primeiro resultado erra em ~1 de cada 5 pontos sorteados. Por isso a função devolve até 3 candidatos: o certo está entre eles em ~98% dos casos no Sul. Use como "você está perto de…" com confirmação, não como fato.
- **Cidade na ponta de um município grande.** O centro urbano nem sempre fica perto do centróide do município: **Campo Grande (MS)** está a 62 km do próprio centróide (raio 51 km) e Jaraguari ganha o primeiro lugar; **Belém (PA)**, com metade do território em ilhas, tem o centróide a 24 km e Barcarena ganha; **Rio de Janeiro**, no Centro, devolve Niterói primeiro e o Rio em segundo. Nos três a cidade certa continua entre os três primeiros. Resolver de vez pede a **sede** do município (a coordenada da cidade), que esta tabela não tem.
- **Manaus passa raspando** (0,5 km de borda, ver acima): um recálculo com outra versão da malha pode mudar quem vence ali. O teste de lugares reais cobre isso.
- **O centróide pode cair fora do município** (municípios em forma de ferradura, ou com enclaves e ilhas); o raio é do círculo de mesma área, não do contorno.
- **Distrito Federal**: todo o DF é um único município (Brasília, 5300108), então qualquer ponto em Taguatinga, Ceilândia etc. responde Brasília. As Regiões Administrativas (`df-ra:<slug>`, `src/lib/geo/administrative-regions.ts`) não têm coordenada nesta tabela.
- **Boa Esperança do Norte (MT)** não está na tabela (acima).
- A malha é uma simplificação: o raio e o centróide têm a precisão de uma malha, não de um levantamento (erro de centróide mediano de ~0,02 km e de área ~2% na qualidade intermediária).
- Esfera, não elipsoide: o erro da `haversineKm` é menor que 0,5%, sobra para uma conta de "qual cidade".

## Privacidade

A função recebe a coordenada e devolve códigos de município; não faz I/O, não guarda nada e não registra nada. Quem a chamar deve manter a coordenada no aparelho: não enviar ao servidor, não gravar em cookie, `localStorage`, evento de analytics ou log. O que pode seguir adiante, se for preciso, é o **código do município escolhido**, nunca a coordenada.
