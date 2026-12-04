// Prévia exata da base do Lendas, pelo mesmo desenho do servidor que cria a arte: cada exemplo vira um PNG sobre camiseta preta e branca, com as
// linhas coladas ao topo. Serve para conferir tamanho, espaçamento, cores e o encolhimento das linhas compridas contra `gerar_estampa_escrita.py`
// (as mesmas palavras) antes de importar a base no estúdio.
//
//   NODE_OPTIONS=--conditions=react-server npx tsx scripts/lendas-previa.mts output/lendas-base/lendas.origens.json output/lendas-base
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { composeArtwork, fieldEdits, validateArtworkFields } from "../src/lib/customization/artwork";
import { parseProjectFile } from "../src/lib/print-studio/model";
import { renderProjectPng } from "../src/lib/print-studio/render-server";

const [file = "output/lendas-base/lendas.origens.json", out = "output/lendas-base"] = process.argv.slice(2);
const base = parseProjectFile(readFileSync(file, "utf8"));
const SAMPLES: Record<string, Record<string, string>> = {
  quatro: { linha1: "Pai,", linha2: "Gaúcho", linha3: "Pescador", linha4: "Churrasqueiro" },
  mae: { linha1: "Mãe", linha2: "Gaúcha", linha3: "Caiaqueira", linha4: "Lenda" },
  seis: { linha1: "Pai", linha2: "Paranaense", linha3: "Corredor", linha4: "Lenda", linha5: "Trilheiro", linha6: "Ciclista" },
  larga: { linha1: "Mato-Grossense", linha2: "Quilombola Sertão", linha3: "Guarani-Kaiowá" },
  cores: { linha1: "Vovô", cor1: "#026495", linha2: "Gaúcho", cor2: "#d6c1a3", linha3: "Lenda", cor3: "#d46a3a" },
  uma: { linha1: "Lenda" },
};
for (const [name, values] of Object.entries(SAMPLES)) {
  const checked = validateArtworkFields(base, "previa", values);
  if (!checked.ok) throw new Error(`${name}: ${checked.errors.map((e) => e.message).join("; ")}`);
  const png = await renderProjectPng(composeArtwork(base, fieldEdits(base, values)), 1400);
  for (const [shirt, background] of [["branca", "#ffffff"], ["preta", "#151515"]] as const) {
    const target = path.join(out, `previa-${name}-${shirt}.png`);
    writeFileSync(target, await sharp(png).flatten({ background }).extract({ left: 0, top: 0, width: 1400, height: 1100 }).png().toBuffer());
  }
  console.log(name, checked.artwork.layers.map((l) => `${l.text}[${l.color}]`).join(" | "));
}
