"""Bases "Seu bairro" para o editor do cliente: o mapa do estado da cidade com o município pintado, e "LÁ DE / DA / DO {BAIRRO}" em cima.

Uso (dependência: pillow; a venv de arte-lojas tem):
  ../arte-lojas/.venv/bin/python scripts/bairro-base.py output/bairro-base

A composição é a da Origem do `arte-lojas/gerar_arte_completa.py`: tela 4270×4900, texto centrado no alto em Kesong a 230 px, o mapa do estado
logo abaixo (a Origem usa 3.307 px de largura no RS), cores da camiseta escura (letra clara) e da clara (letra preta). O mapa é uma camada de imagem
com `map` (o que o estúdio entende como uma imagem; o desenho dos municípios vem de `src/lib/print-studio/maps/sul.json`, gerado por
`scripts/build-malha-sul.mts`) e a figura só dá a proporção da caixa do mapa.

Duas perguntas em uma só base para RS, SC e PR: a cidade (a camada do mapa) e o bairro (o texto), com a escolha DE, DA ou DO entre os dois no texto.
Fica de fora o fio que a Origem liga do nome ao município: a prévia é só uma ilustração, e a arte final é feita pela equipe depois do pedido.

Gera `seu-bairro-escura.origens.json` e `seu-bairro-clara.origens.json` (importar em /admin/estampas → conferir → Salvar como modelo; no modelo,
a versão leva a escura como base e a clara como "camiseta clara").
"""
import base64, io, json, pathlib, sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT_FILE = ROOT / "assets" / "print-studio" / "fonts" / "XiangcuiKesong-Maiusculas.ttf"
FONT = {"id": "font-xiangcui-kesong", "name": "Xiangcui Kesong", "weight": 400}
WIDTH, HEIGHT = 4270, 4900

TEXT_SIZE = 230   # FONT_SIZE da Origem
TEXT_BOX = 3600   # MAX_TEXT_W da Origem: o nome que passar disso encolhe
TEXT_TOP = 150    # topo das maiúsculas; folga para o acento do "Á" (a Origem o deixa encostar no alto)
MAP_X, MAP_Y, MAP_W, MAP_H = 480, 640, 3310, 3300

# (arquivo, nome, cor da letra, cor das linhas do mapa, cor do município)
VARIANTS = [
    ("seu-bairro-escura", "Seu bairro · camiseta escura", "#f2f0ef", "#f2f0ef", "#e3a72f"),
    ("seu-bairro-clara", "Seu bairro · camiseta clara", "#000000", "#4d543d", "#b07a12"),
]
ARTICLES = [{"value": a, "label": a} for a in ("DE", "DA", "DO")]


def data_url(raw: bytes, mime: str) -> str:
    return f"data:{mime};base64,{base64.b64encode(raw).decode()}"


def placeholder() -> str:
    """A transparent picture with the map box's proportions: the renderer draws the map in its place."""
    buf = io.BytesIO()
    Image.new("RGBA", (MAP_W // 10, MAP_H // 10), (0, 0, 0, 0)).save(buf, "PNG", optimize=True)
    return data_url(buf.getvalue(), "image/png")


def project(name: str, text_color: str, ink: str, highlight: str) -> dict:
    map_layer = {
        "id": "mapa", "kind": "image", "name": "Mapa do estado", "x": MAP_X, "y": MAP_Y, "visible": True, "width": MAP_W,
        "asset": {"dataUrl": placeholder(), "name": "mapa.png", "width": MAP_W // 10, "height": MAP_H // 10},
        "map": {"ink": ink, "highlight": highlight, "stroke": 4,
                "slot": {"field": "cidade", "label": "Cidade", "template": "{cidade}", "textCase": "upper", "maxLength": 60,
                         "example": "São Leopoldo/RS", "input": "city"}},
    }
    text_layer = {
        "id": "bairro", "kind": "text", "name": "Lá de {bairro}", "text": "LÁ DE SCHARLAU", "x": (WIDTH - TEXT_BOX) // 2, "y": TEXT_TOP, "visible": True,
        "fontId": FONT["id"], "fontSize": TEXT_SIZE, "weight": FONT["weight"], "color": text_color, "letterSpacing": 0, "lineHeight": 1, "align": "center",
        "boxWidth": TEXT_BOX,
        "slot": {"field": "bairro", "label": "Bairro", "template": "LÁ {artigo} {bairro}", "textCase": "upper", "maxLength": 30, "example": "Scharlau",
                 "input": "line",
                 "choice": {"field": "artigo", "label": "Artigo", "target": "text", "options": ARTICLES, "default": "DE"}},
    }
    return {"version": 1, "name": name, "width": WIDTH, "height": HEIGHT, "dpi": 300, "background": None, "layers": [map_layer, text_layer],
            "fonts": [{**FONT, "dataUrl": data_url(FONT_FILE.read_bytes(), "application/octet-stream")}], "reference": None}


def main():
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "output/bairro-base")
    out.mkdir(parents=True, exist_ok=True)
    for slug, name, text_color, ink, highlight in VARIANTS:
        (out / f"{slug}.origens.json").write_text(json.dumps(project(name, text_color, ink, highlight), ensure_ascii=False))
        print("gravado", out / f"{slug}.origens.json")


if __name__ == "__main__":
    main()
