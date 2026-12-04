// Prévia exata das bases do "Seu bairro", pelo mesmo desenho do servidor: cada exemplo vira um PNG sobre camiseta escura (a base escura) e clara (a
// base clara), uma por região. Serve para conferir a composição, o sublinhado, a cor de cada região, o mapa do estado e a quebra de linha de um
// bairro comprido antes de importar as bases.
//
//   NODE_OPTIONS=--conditions=react-server npx tsx scripts/bairro-previa.mts output/bairro-base
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { composeArtwork, fieldEdits, validateArtworkFields } from "../src/lib/customization/artwork";
import { parseProjectFile } from "../src/lib/print-studio/model";
import { renderProjectPng } from "../src/lib/print-studio/render-server";

const out = process.argv[2] ?? "output/bairro-base";
const SAMPLES: Record<string, Record<string, string>> = {
  scharlau: { cidade: "São Leopoldo/RS", artigo: "DA", bairro: "Scharlau" },
  centro: { cidade: "Florianópolis/SC", artigo: "DO", bairro: "Centro" },
  foz: { cidade: "Foz do Iguaçu/PR", artigo: "DE", bairro: "Vila Portes" },
  longo: { cidade: "Santa Terezinha de Itaipu/PR", artigo: "DA", bairro: "Jardim Botânico Alto" },
  quebra: { cidade: "Manaus/AM", artigo: "DO", bairro: "Conjunto Cidade Nova Norte" },
  mg: { cidade: "Belo Horizonte/MG", artigo: "DE", bairro: "Savassi" },
};
const SHIRTS = [["escura", "#151515"], ["clara", "#ffffff"]] as const;
for (const [region, shirt] of ["sul", "norte", "centro-oeste"].flatMap((r) => SHIRTS.map(([s, c]) => [r, c, s] as const).map(([r2, c2, s2]) => [`${r2}-${s2}`, c2] as const))) {
  const slug = `seu-bairro-${region}`;
  const base = parseProjectFile(readFileSync(path.join(out, `${slug}.origens.json`), "utf8"));
  for (const [name, values] of Object.entries(SAMPLES)) {
    const checked = validateArtworkFields(base, "previa", values);
    if (!checked.ok) throw new Error(`${name}: ${checked.errors.map((e) => e.message).join("; ")}`);
    const png = await renderProjectPng(composeArtwork(base, fieldEdits(base, values)), 1000);
    writeFileSync(path.join(out, `previa-${region}-${name}.png`), await sharp(png).flatten({ background: shirt }).png().toBuffer());
    if (region === "sul-escura") console.log(name, checked.artwork.layers.map((l) => l.text).filter(Boolean).join(" | "));
  }
}
