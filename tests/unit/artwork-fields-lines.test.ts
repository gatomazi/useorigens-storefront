import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { ArtworkFields } from "@/components/customization/ArtworkEditor";
import { lendas } from "../fixtures/lendas-base";

const render = (values: Record<string, string> = {}, errors: Record<string, string> = {}) =>
  renderToStaticMarkup(createElement(ArtworkFields, { base: lendas(), values, onChange: () => {}, errors, uid: "t" }));
/** The colour ticked in one line's group: the markup lists `checked` before `value`, so read the tag, not the order. */
const ticked = (group: string) => [...group.matchAll(/<input type="radio"[^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes('checked=""')).map((tag) => /value="([^"]+)"/.exec(tag)![1]);
const lineInputs = (html: string) => [...html.matchAll(/id="t-artwork-(linha\d)"/g)].map((m) => m[1]);

describe("campos do Lendas na tela", () => {
  test("começa com 4 linhas, só a primeira obrigatória, e oferece adicionar mais duas", () => {
    const html = render();
    expect(lineInputs(html)).toEqual(["linha1", "linha2", "linha3", "linha4"]);
    expect(html).toContain("Linha 1</label>");
    expect(html).toContain("Linha 2<span class=\"text-ink-mute\"> (opcional)</span>");
    expect(html).toContain("+ Adicionar linha");
    expect(html).toContain("Tirar a linha 4");
  });

  test("cada linha tem um grupo de 6 cores e começa na cor da posição", () => {
    const html = render();
    expect(html.match(/role="radiogroup"/g)).toHaveLength(4);
    const first = html.slice(html.indexOf('aria-label="Cor da linha 1"'), html.indexOf('aria-label="Cor da linha 2"'));
    expect([...first.matchAll(/<input type="radio"[^>]*>/g)]).toHaveLength(6);
    expect(ticked(first)).toEqual(["#d46a3a"]); // a linha 1 começa no laranja
    expect(first).toContain("Laranja"); // o nome da cor escolhida
    const third = html.slice(html.indexOf('aria-label="Cor da linha 3"'), html.indexOf('aria-label="Cor da linha 4"'));
    expect(ticked(third)).toEqual(["#2f6f68"]);
  });

  test("a cor escolhida fica marcada e as bolinhas têm nome para o leitor de tela", () => {
    const html = render({ cor2: "#026495" });
    const second = html.slice(html.indexOf('aria-label="Cor da linha 2"'), html.indexOf('aria-label="Cor da linha 3"'));
    expect(ticked(second)).toEqual(["#026495"]);
    expect(second).toContain('<span class="sr-only">Azul</span>');
  });

  test("uma linha preenchida além das 4 abre a 5ª e a 6ª só depois", () => {
    expect(lineInputs(render({ linha5: "Corredor" }))).toEqual(["linha1", "linha2", "linha3", "linha4", "linha5"]);
    const six = render({ linha6: "Lenda" });
    expect(lineInputs(six)).toEqual(["linha1", "linha2", "linha3", "linha4", "linha5", "linha6"]);
    expect(six).not.toContain("+ Adicionar linha");
  });

  test("mostra o erro de cada linha e o da cor", () => {
    const html = render({}, { "artwork.linha1": "Linha 1: escreva o texto da linha", "artwork.cor2": "Cor da linha 2: escolha uma das cores da lista" });
    expect(html).toContain("Linha 1: escreva o texto da linha");
    expect(html).toContain("Cor da linha 2: escolha uma das cores da lista");
  });
});
