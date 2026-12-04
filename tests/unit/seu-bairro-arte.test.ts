import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { ArtworkFields } from "@/components/customization/ArtworkEditor";
import { artworkFields, composeArtwork, fieldEdits, fieldsCopy, initialFieldValues, previewNotice, stateAnswers, stateKey, validateArtworkInput } from "@/lib/customization/artwork";
import { lendas } from "../fixtures/lendas-base";
import { bairro, bairroTemplateId } from "../fixtures/bairro-base";

const render = (values: Record<string, string> = {}, errors: Record<string, string> = {}) =>
  renderToStaticMarkup(createElement(ArtworkFields, { base: bairro(), values, onChange: () => {}, errors, uid: "t" }));
const ticked = (group: string) => [...group.matchAll(/<input type="radio"[^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes('checked=""')).map((tag) => /value="([^"]+)"/.exec(tag)![1]);

describe("\"Seu bairro\" em modo Arte", () => {
  test("pergunta a cidade, o artigo e o bairro, nessa ordem", () => {
    expect(artworkFields(bairro()).map((f) => [f.id, f.input])).toEqual([["cidade", "city"], ["artigo", "choice"], ["bairro", "line"]]);
    expect(initialFieldValues(bairro())).toEqual({ cidade: "São Leopoldo/RS", artigo: "DE", bairro: "Scharlau" });
  });

  test("a cidade só escolhe o mapa do estado: o artigo e o bairro dão o texto, com o sublinhado do nome", () => {
    const edits = fieldEdits(bairro(), { cidade: "Florianópolis/SC", artigo: "DO", bairro: "centro" });
    expect(edits.map((e) => [e.id, e.text])).toEqual([["mapa", "Florianópolis/SC"], ["bairro", "LÁ DO CENTRO"]]);
    const composed = composeArtwork(bairro(), edits);
    expect(composed.layers[0]).toMatchObject({ kind: "image", map: { city: "Florianópolis/SC", ink: "#f2f0ef" } });
    expect(composed.layers[1]).toMatchObject({ kind: "text", text: "LÁ DO CENTRO", color: "#f2f0ef", lead: 2, underline: { color: "#d6ba8d", skip: 2 } });
  });

  test("o estado escolhido mostra o mapa antes da cidade; sem estado, sem mapa; a cidade da lista vale se não houver estado", () => {
    const state = (answers: Record<string, string>) => fieldEdits(bairro(), { artigo: "DE", bairro: "Centro", ...answers })[0].text;
    expect(state({ cidade: "", [stateKey("cidade")]: "MT" })).toBe("/MT");
    expect(state({ cidade: "São Leopoldo/RS", [stateKey("cidade")]: "" })).toBe(""); // o exemplo da prévia não conta
    expect(state({ cidade: "Cuiabá/MT", [stateKey("cidade")]: "MT" })).toBe("Cuiabá/MT");
    expect(state({ cidade: "São Leopoldo/RS", [stateKey("cidade")]: "SC" })).toBe("/SC"); // trocou o estado e a cidade ainda não
    expect(state({ cidade: "São Leopoldo/RS" })).toBe("São Leopoldo/RS"); // um pedido guardado só tem a cidade
    expect(state({ cidade: "", [stateKey("cidade")]: "XX" })).toBe("");
    expect(stateAnswers(artworkFields(bairro()), { cidade: "Cuiabá/MT" })).toEqual({ "cidade:uf": "MT" });
    expect(stateAnswers(artworkFields(bairro()), { cidade: "", "cidade:uf": "AM" })).toEqual({ "cidade:uf": "AM" });
    expect(stateAnswers(artworkFields(bairro()), {})).toEqual({ "cidade:uf": "" });
  });

  test("o servidor exige a cidade da lista e o bairro, aceita DE, DA e DO e guarda a cidade como o painel a lê", () => {
    const check = (fields: Record<string, string>, cityExists = () => true) => validateArtworkInput(bairro(), bairroTemplateId, { fields }, { cityExists });
    const ok = check({ cidade: "São Leopoldo/RS", artigo: "DA", bairro: "Scharlau" });
    expect(ok.ok && ok.artwork.fields?.map((f) => [f.id, f.value])).toEqual([["cidade", "São Leopoldo/RS"], ["artigo", "DA"], ["bairro", "Scharlau"]]);
    expect(ok.ok && ok.artwork.layers.map((l) => l.text)).toEqual(["São Leopoldo/RS", "LÁ DA SCHARLAU"]);
    expect((check({ artigo: "DE", bairro: "Scharlau" }) as { errors: { key: string }[] }).errors.map((e) => e.key)).toEqual(["artwork.cidade"]);
    expect((check({ cidade: "São Leopoldo/RS" }) as { errors: { key: string }[] }).errors.map((e) => e.key)).toEqual(["artwork.bairro"]);
    expect((check({ cidade: "Cidade Inventada/RS", bairro: "Centro" }, () => false) as { errors: { key: string }[] }).errors.map((e) => e.key)).toEqual(["artwork.cidade"]);
    expect((check({ cidade: "São Leopoldo/RS", artigo: "EM", bairro: "Centro" }) as { errors: { key: string }[] }).errors.map((e) => e.key)).toEqual(["artwork.artigo"]);
  });

  test("a tela mostra a cidade, DE/DA/DO com o DE marcado antes do bairro, e o bairro", () => {
    const html = render();
    expect(html.indexOf("Cidade")).toBeLessThan(html.indexOf("Artigo"));
    expect(html.indexOf("Artigo")).toBeLessThan(html.indexOf("Bairro"));
    const group = html.slice(html.indexOf('role="radiogroup"'), html.indexOf("</label></div>", html.indexOf('role="radiogroup"')) + 14);
    expect([...group.matchAll(/<span>(DE|DA|DO)<\/span>/g)].map((m) => m[1])).toEqual(["DE", "DA", "DO"]);
    expect(ticked(group)).toEqual(["DE"]);
    expect(ticked(render({ artigo: "DO" }).slice(render({ artigo: "DO" }).indexOf('role="radiogroup"')))).toEqual(["DO"]);
    expect(html).not.toContain("Adicionar linha"); // uma linha só: sem adicionar nem tirar
    expect(html).not.toContain("Cor da linha"); // o bairro não tem cor para escolher
  });

  test("os textos da página falam da estampa em geral, não de linhas", () => {
    expect(fieldsCopy(bairro())).toMatchObject({ legend: "Personalize a estampa", check: "Conferi o que vai na estampa" });
  });

  test("a base com o mapa do estado avisa que a prévia é uma ilustração", () => {
    expect(previewNotice(bairro())).toBe("Esta é só uma prévia para você visualizar. A arte final é criada pela nossa equipe depois do pedido.");
    expect(previewNotice(lendas())).toBeNull();
    const hidden = bairro();
    hidden.layers[0].visible = false; // sem o mapa, nada a avisar
    expect(previewNotice(hidden)).toBeNull();
  });
});
