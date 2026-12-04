"""Bases "Seu bairro" para o editor do cliente: "LÁ DE / DA / DO {BAIRRO}" na fonte da Origem, o sublinhado do nome e o mapa limpo do estado embaixo,
uma base por região.

Uso (dependência: pillow; a venv de arte-lojas tem):
  ../arte-lojas/.venv/bin/python scripts/bairro-base.py output/bairro-base [sul] [norte] [centro-oeste]

A composição é a da Origem do `arte-lojas/gerar_arte_completa.py`: tela 4270×4900, texto centrado no alto em Kesong a 230 px (letra clara na camiseta
escura, preta na clara), com a linha de base em 241 como lá (o acento do "Á" encosta no y 50), e o sublinhado do nome (11 px, 50 px a mais à direita
e um ponto de 20 px de raio na ponta). A quebra de linha também é a da Origem (`calcular_linhas`, `TextLayer.lead`): "LÁ DE NOME" numa linha se couber em
3600 px; senão "LÁ DE" numa linha e o nome na outra; senão o nome é dividido no ponto em que as duas linhas ficam mais parecidas. Duas linhas
ficam a 230 px uma da outra (o `lineHeight` 1 da base): a Origem usa 1,2 vezes a altura da tinta, que dá 229 px.

O mapa é o do estado que o cliente escolhe, com todos os municípios em traço fino e nenhum marcado (`ImageLayer.map`, dados em
`src/lib/print-studio/maps/estados/`): só dá noção do que vem; a arte final, com o município marcado, é feita pela equipe depois do pedido. A camada
de mapa é também a pergunta da cidade (estado primeiro, depois a cidade), que segue com o pedido para a equipe.

Uma base por região porque a cor do sublinhado é a da região na Origem (`UF_CONFIG` do gerador): bege/oliva no Sul, laranja/marrom no Centro-Oeste,
verde/azul no Norte (a primeira cor vai na camiseta escura, a segunda na clara). Sem região na linha de comando, gera as três. Ordem das perguntas:
cidade, artigo (DE, DA ou DO) e bairro.

Gera `seu-bairro-{regiao}-escura.origens.json` e `seu-bairro-{regiao}-clara.origens.json` (importar em /admin/estampas → conferir → Salvar como modelo;
no modelo, a versão leva a escura como base e a clara como "camiseta clara").
"""
import base64, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT_FILE = ROOT / "assets" / "print-studio" / "fonts" / "XiangcuiKesong-Maiusculas.ttf"
FONT = {"id": "font-xiangcui-kesong", "name": "Xiangcui Kesong", "weight": 400}
WIDTH, HEIGHT = 4270, 4900

TEXT_SIZE = 230   # FONT_SIZE da Origem
TEXT_BOX = 3600   # MAX_TEXT_W da Origem: o que passar disso quebra a linha
TEXT_TOP = 90     # topo das maiúsculas (altura 151 em Kesong 230): a linha de base fica em 241 e o acento do "Á", em 50, como na Origem
LEAD = 2          # "LÁ DE": as palavras que abrem o texto, antes do nome
MAP_TOP, MAP_SIZE, MAP_STROKE = 650, 3600, 10  # caixa do mapa embaixo do texto (a Origem põe o mapa aí) e a espessura do traço
# O mapa é desenhado pelos dados do estado; a imagem da camada só dá a proporção da caixa (1:1).
PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
# Sublinhado da Origem (LINE_WIDTH, LINE_EXT, CIRCLE_RADIUS). Medido numa arte pronta (Botuverá): o centro do traço fica 35 px abaixo da linha de base e ele
# começa no nome, depois de "LÁ DE" (`skip: 2` palavras; com o nome em outra linha, ele é sublinhado inteiro), e vai até o fim do nome mais 50 px, com o ponto na ponta.
UNDERLINE = {"width": 11, "gap": 35, "extension": 50, "circle": 20, "skip": 2}

# região -> (nome, cor do sublinhado na camiseta escura, cor na clara), do UF_CONFIG de arte-lojas/gerar_arte_completa.py
REGIONS = {
    "sul": ("Sul", "#d6ba8d", "#4d543d"),
    "centro-oeste": ("Centro-Oeste", "#e39a2d", "#5a2e1b"),
    "norte": ("Norte", "#a8c686", "#2f5d73"),
}
# (sufixo do arquivo, nome, cor da letra)
SHIRTS = [("escura", "camiseta escura", "#f2f0ef"), ("clara", "camiseta clara", "#000000")]
ARTICLES = [{"value": a, "label": a} for a in ("DE", "DA", "DO")]


def data_url(raw: bytes, mime: str) -> str:
    return f"data:{mime};base64,{base64.b64encode(raw).decode()}"


def project(name: str, text_color: str, line_color: str) -> dict:
    # O mapa limpo do estado: é também a pergunta da cidade, que não imprime nada (só o desenho do estado escolhido).
    map_layer = {
        "id": "mapa", "kind": "image", "name": "Mapa do estado (só prévia)", "x": (WIDTH - MAP_SIZE) // 2, "y": MAP_TOP, "visible": True, "width": MAP_SIZE,
        "asset": {"dataUrl": PIXEL, "name": "mapa.png", "width": 1, "height": 1},
        "map": {"slot": {"field": "cidade", "label": "Cidade", "template": "{cidade}", "textCase": "upper", "maxLength": 60, "example": "São Leopoldo/RS",
                         "input": "city"}, "ink": text_color, "stroke": MAP_STROKE},
    }
    text_layer = {
        "id": "bairro", "kind": "text", "name": "Lá de {bairro}", "text": "LÁ DE SCHARLAU", "x": (WIDTH - TEXT_BOX) // 2, "y": TEXT_TOP, "visible": True,
        "fontId": FONT["id"], "fontSize": TEXT_SIZE, "weight": FONT["weight"], "color": text_color, "letterSpacing": 0, "lineHeight": 1, "align": "center",
        "boxWidth": TEXT_BOX, "lead": LEAD, "underline": {"color": line_color, **UNDERLINE},
        "slot": {"field": "bairro", "label": "Bairro", "template": "LÁ {artigo} {bairro}", "textCase": "upper", "maxLength": 30, "example": "Scharlau",
                 "input": "line",
                 "choice": {"field": "artigo", "label": "Artigo", "target": "text", "options": ARTICLES, "default": "DE"}},
    }
    return {"version": 1, "name": name, "width": WIDTH, "height": HEIGHT, "dpi": 300, "background": None, "layers": [map_layer, text_layer],
            "fonts": [{**FONT, "dataUrl": data_url(FONT_FILE.read_bytes(), "application/octet-stream")}], "reference": None}


def main():
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "output/bairro-base")
    wanted = sys.argv[2:] or list(REGIONS)
    unknown = [r for r in wanted if r not in REGIONS]
    if unknown:
        raise SystemExit(f"Região desconhecida: {', '.join(unknown)} (use {', '.join(REGIONS)})")
    out.mkdir(parents=True, exist_ok=True)
    for region in wanted:
        label, on_dark, on_light = REGIONS[region]
        for suffix, shirt, text_color in SHIRTS:
            line_color = on_dark if suffix == "escura" else on_light
            target = out / f"seu-bairro-{region}-{suffix}.origens.json"
            target.write_text(json.dumps(project(f"Seu bairro · {label} · {shirt}", text_color, line_color), ensure_ascii=False))
            print("gravado", target)


if __name__ == "__main__":
    main()
