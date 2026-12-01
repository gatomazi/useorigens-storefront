import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { CustomFieldsEditor, type EditableField } from "@/components/admin/CustomFieldsEditor";

const html = (initial: EditableField[]) => renderToStaticMarkup(createElement(CustomFieldsEditor, { initial }));
const hidden = (out: string): EditableField[] => JSON.parse(out.match(/name="fields_json" value="([^"]*)"/)![1].replaceAll("&quot;", '"').replaceAll("&amp;", "&"));

describe("the model editor's fields", () => {
  test("a city field shows its type and only what the customer's list needs: no length, example or starting value", () => {
    const out = html([{ key: "cidade", type: "city", label: "Cidade", required: true, maxLength: 60 }]);
    expect(out).toContain('<option value="city" selected="">Cidade (lista do IBGE)</option>');
    expect(out).toContain("Rótulo (o que o cliente vê)");
    expect(out).toContain("Texto de ajuda (opcional)");
    for (const gone of ["Máximo de caracteres", "Exemplo (placeholder)", "Valor inicial (opcional)"]) expect(out).not.toContain(gone);
  });

  test("a text field, or one saved before the type existed, is a free text with all of its settings", () => {
    for (const row of [{ key: "bairro", type: "text" as const }, { key: "legenda" }]) {
      const out = html([{ ...row, label: "Campo", required: false, maxLength: 30 }]);
      expect(out).toContain('<option value="text" selected="">Texto livre</option>');
      for (const there of ["Máximo de caracteres", "Exemplo (placeholder)", "Valor inicial (opcional)"]) expect(out).toContain(there);
    }
  });

  test("the type travels with the list the server parses", () => {
    expect(hidden(html([{ key: "cidade", type: "city", label: "Cidade", required: true, maxLength: 60 }]))[0]).toMatchObject({ key: "cidade", type: "city" });
  });
});
