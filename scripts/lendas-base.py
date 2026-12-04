"""Base "Lendas" para o editor do cliente: seis linhas de texto empilhadas (a primeira obrigatória), cada uma com a sua cor para o cliente escolher.

Uso (dependência: pillow; a venv de arte-lojas tem):
  ../arte-lojas/.venv/bin/python scripts/lendas-base.py output/lendas-base

A arte é a do `arte-lojas/gerar_estampa_escrita.py` (fonte Handelson Six, maiúsculas, alinhada à esquerda, uma palavra por linha, linhas coladas
umas nas outras, cores laranja, dourado, verde-azulado, cinza, azul e bege nessa ordem). As medidas do gerador (a 822 px de fonte, numa tela que
cresce com a palavra mais larga) são escaladas para a tela fixa de 4270×4900 das bases do estúdio:

- tamanho: 634 px (a escala 634/822 do gerador); o passo entre linhas na mesma proporção;
- espaçamento entre letras: o gerador soma a largura da TINTA de cada letra mais -37 px; o navegador soma o AVANÇO da letra mais o espaçamento. O
  espaçamento daqui é calculado para a palavra sair com a mesma largura de tinta que no gerador (impresso na tela para conferir);
- `boxWidth`: a linha que passar dele encolhe sozinha e continua alinhada à esquerda (o gerador deixa a tela crescer; aqui ela é fixa);
- `blockCenter` + `groupId`: as seis linhas ficam alinhadas à esquerda entre si e o bloco é centrado na tela pela linha mais larga, como a camiseta
  da loja aparece (o gerador deixa uma margem enorme à direita, que a INK corta);
- só a linha 1 é obrigatória (o Lendas de hoje aceita de 1 a 6 linhas); as linhas 2 a 6 podem ficar vazias e então não desenham nada.

Gera `lendas.origens.json` (importar em /admin/estampas → conferir → Salvar como modelo). A prévia exata sai do renderizador do site
(scripts/lendas-previa.mts), não daqui.
"""
import base64, json, pathlib, sys

from PIL import ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT_FILE = ROOT / "assets" / "print-studio" / "fonts" / "HandelsonSix-Maiusculas.otf"
FONT = {"id": "font-handelson-six", "name": "Handelson Six", "weight": 400}

# Do gerador (ESCALA 1,25): fonte 822 px, tracking -37 px. O passo entre linhas é 486 px, mas sobe para 560 px quando alguma palavra tem Q (a cauda
# desce além da linha): como o passo da base é fixo, vale o maior, que é o da camiseta da loja ("PAI, GAÚCHO, PESCADOR, CHURRASQUEIRO").
GEN_SIZE, GEN_TRACKING, GEN_STEP = 822, -37, 560
WIDTH, HEIGHT = 4270, 4900
SIZE = 634
K = SIZE / GEN_SIZE
# Palavras de referência para calibrar o espaçamento (as do mockup e dos produtos da loja).
SAMPLE = ["PAI", "GAUCHO", "PESCADOR", "CHURRASQUEIRO", "CAIAQUEIRA", "PARANAENSE", "CORREDOR", "TRILHEIRO", "CICLISTA", "LENDA"]

PALETTE = [("#d46a3a", "Laranja"), ("#c9a33a", "Dourado"), ("#2f6f68", "Verde-azulado"), ("#9a9a9a", "Cinza"), ("#026495", "Azul"), ("#d6c1a3", "Bege")]
EXAMPLES = ["PAI,", "GAÚCHO", "PESCADOR", "CHURRASQUEIRO", "", ""]

TOP = 330        # topo das maiúsculas da linha 1; folga acima para o til e o acento (o gerador corta o til do "MÃE" na tela)
LEFT = 200       # margem da tela; "CHURRASQUEIRO" (13 letras, 3.700 px) cabe sem encolher na caixa de 3.870 px
BOX = WIDTH - 2 * LEFT


def data_url(raw: bytes, mime: str) -> str:
    return f"data:{mime};base64,{base64.b64encode(raw).decode()}"


def calibrate() -> tuple[float, float]:
    """(espaçamento entre letras, altura das maiúsculas) em px da tela de 4270.

    Largura da tinta no gerador: Σ(tinta de cada letra) + tracking por intervalo. No navegador: Σ(avanço) + espaçamento por intervalo. Igualando,
    o espaçamento é o tracking mais a média de (tinta - avanço) das letras.
    """
    font = ImageFont.truetype(str(FONT_FILE), GEN_SIZE)
    diffs = []
    for word in SAMPLE:
        for ch in word[:-1]:
            left, _, right, _ = font.getbbox(ch)
            diffs.append((right - left) - font.getlength(ch))
    spacing = (GEN_TRACKING + sum(diffs) / len(diffs)) * K
    left, top, right, bottom = font.getbbox("H")
    return round(spacing, 1), (bottom - top) * K


def main():
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "output/lendas-base")
    out.mkdir(parents=True, exist_ok=True)
    spacing, cap = calibrate()
    step = GEN_STEP * K
    print(f"fonte {SIZE}px · espaçamento {spacing}px · maiúsculas {cap:.1f}px · passo {step:.1f}px · caixa {BOX}px")
    layers = []
    for i, (example, (color, _)) in enumerate(zip(EXAMPLES, PALETTE), start=1):
        slot = {"field": f"linha{i}", "label": f"Linha {i}", "template": f"{{linha{i}}}", "textCase": "upper", "maxLength": 18, "example": example, "input": "line",
                **({"optional": True} if i > 1 else {}),
                "choice": {"field": f"cor{i}", "label": f"Cor da linha {i}", "target": "color", "default": color,
                           "options": [{"value": value, "label": label} for value, label in PALETTE]}}
        # Caixa fixa: o renderizador põe a linha de base em y + altura do "H" e, se a linha encolher, mantém o centro vertical das maiúsculas.
        layers.append({"id": f"linha{i}", "kind": "text", "name": f"Linha {i}", "text": example, "x": LEFT, "y": round(TOP + (i - 1) * step, 1), "visible": True,
                       "fontId": FONT["id"], "fontSize": SIZE, "weight": FONT["weight"], "color": color, "letterSpacing": spacing, "lineHeight": 1,
                       "align": "left", "boxWidth": BOX, "groupId": "lendas", "blockCenter": True, "slot": slot})
    project = {"version": 1, "name": "Lendas · linhas e cores", "width": WIDTH, "height": HEIGHT, "dpi": 300, "background": None, "layers": layers,
               "fonts": [{**FONT, "dataUrl": data_url(FONT_FILE.read_bytes(), "application/octet-stream")}], "reference": None}
    (out / "lendas.origens.json").write_text(json.dumps(project, ensure_ascii=False))
    print("gravado", out / "lendas.origens.json")


if __name__ == "__main__":
    main()
