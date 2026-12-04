import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const css = readFileSync("src/components/customization/ArtworkEditor.module.css", "utf8");
const rule = (selector: string) => new RegExp(`(?:^|\\n)${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

describe("prévia da arte: a visão \"Só a arte\"", () => {
  test("a caixa da arte é o bloco de referência da camada absoluta, para a arte não escapar dela", () => {
    // `.layer` é absoluta e preenche o palco da camiseta; na visão "Só a arte" ela está dentro de `.canvasWrap`, que então precisa ser posicionada.
    expect(rule(".layer, .zoomed")).toMatch(/position:\s*absolute/);
    expect(rule(".canvasWrap")).toMatch(/position:\s*relative/);
    expect(rule(".stage")).toMatch(/position:\s*relative/);
  });
});
