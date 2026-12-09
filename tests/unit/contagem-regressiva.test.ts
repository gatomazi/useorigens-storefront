import { describe, expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { applyOp } from "@/lib/admin/draft-ops";
import { parseSectionForm } from "@/lib/admin/section-form";
import { collectionProblems, sectionReadability } from "@/lib/admin/validate-draft";
import { CountdownBand } from "@/components/home/CountdownBand";
import { SectionEditorForm } from "@/components/admin/SectionEditorForm";
import { countdownParts, countdownSentence, msToNextMinute, twoDigits } from "@/lib/site-config/countdown";
import { diffDocs } from "@/lib/admin/diff";
import { validateScopeDoc, validateSection, variantsOf, type ScopeDoc, type Section } from "@/lib/site-config/schema";
import { buildSeedBundle } from "@/lib/site-config/seed";

const seed = (): ScopeDoc => structuredClone(buildSeedBundle({ metaPixelId: null, ga4MeasurementId: null }).docs.sul);
const form = (o: Record<string, string>) => ({ get: (n: string) => (n in o ? o[n] : null) });
const ctx = () => ({ newId: () => "c1" });

/** Natal 2026, as the owner asked: until 24/12 at 23:59, Brasília time. */
const END = "2026-12-24T23:59:00-03:00";
const END_MS = Date.parse(END);
const at = (iso: string) => Date.parse(iso);

const countdown = (extra: Partial<Section> = {}): Section => ({
  id: "natal-timer", anchor: "natal", headingId: "natal-title", template: "campaign", variant: "countdown", active: true,
  title: "Falta pouco para o Natal", subtitle: "Peça até o prazo.", countdownEndsAt: END,
  appearance: { fill: { kind: "solid", color: "#a8322d" }, focal: { mobile: { x: 50, y: 50 }, desktop: { x: 50, y: 50 } }, overlay: { preset: "none" } },
  ...extra,
});

describe("the countdown arithmetic", () => {
  test("given 15 days, 2 hours and 32 minutes to go, then the parts say exactly that", () => {
    expect(countdownParts(END_MS, at("2026-12-09T21:27:00-03:00"))).toEqual({ done: false, days: 15, hours: 2, minutes: 32 });
  });

  test("given less than a minute left, then it still shows 00:00:00 and is not done; at the moment, and after it, it is done", () => {
    expect(countdownParts(END_MS, END_MS - 59_000)).toEqual({ done: false, days: 0, hours: 0, minutes: 0 });
    expect(countdownParts(END_MS, END_MS).done).toBe(true);
    expect(countdownParts(END_MS, END_MS + 5).done).toBe(true);
  });

  test("given the day Brasília has no daylight saving time, then a day is always 24 hours (the offset is fixed at -03:00)", () => {
    expect(countdownParts(at("2026-12-25T00:00:00-03:00"), at("2026-12-24T00:00:00-03:00"))).toEqual({ done: false, days: 1, hours: 0, minutes: 0 });
  });

  test("given any instant, when the browser sleeps msToNextMinute, then the minutes shown go down by exactly one", () => {
    for (const offset of [0, 1, 999, 30_000, 59_999, 60_000, 61_234, 3_600_000, 123_456_789]) {
      const now = END_MS - 10 * 86_400_000 - offset;
      const before = countdownParts(END_MS, now);
      const after = countdownParts(END_MS, now + msToNextMinute(END_MS, now));
      const total = (p: typeof before) => p.days * 1440 + p.hours * 60 + p.minutes;
      expect(total(after)).toBe(total(before) - 1);
    }
  });

  test("given the moment has passed, then there is nothing to wait for", () => {
    expect(msToNextMinute(END_MS, END_MS)).toBe(0);
    expect(msToNextMinute(END_MS, END_MS + 1000)).toBe(0);
  });

  test("given the parts, then the screen reader's sentence is plain Portuguese with the right plurals", () => {
    expect(countdownSentence({ done: false, days: 15, hours: 2, minutes: 32 })).toBe("Faltam 15 dias, 2 horas e 32 minutos");
    expect(countdownSentence({ done: false, days: 1, hours: 1, minutes: 1 })).toBe("Faltam 1 dia, 1 hora e 1 minuto");
    expect(countdownSentence({ done: false, days: 0, hours: 0, minutes: 1 })).toBe("Falta 0 dias, 0 horas e 1 minuto");
    expect(countdownSentence({ done: true, days: 0, hours: 0, minutes: 0 })).toBe("");
    expect([twoDigits(0), twoDigits(6), twoDigits(32)]).toEqual(["00", "06", "32"]);
  });
});

describe("the countdown as a composition of the regional campaign", () => {
  test("is one of the campaign's compositions, next to the split", () => {
    expect(variantsOf("campaign")).toEqual(["split", "countdown"]);
  });

  test("a countdown with its end validates; one with no end yet also validates (a draft), and is refused only at publish time", () => {
    expect(validateSection(countdown()).ok).toBe(true);
    const { countdownEndsAt: _ignored, ...bare } = countdown();
    expect(validateSection(bare as Section).ok).toBe(true);
  });

  test("the end only belongs to the countdown composition, and only as an ISO date-time with its offset", () => {
    expect(validateSection(countdown({ variant: "split" })).ok).toBe(false);
    expect(validateSection({ ...countdown(), variant: undefined } as Section).ok).toBe(false);
    expect(validateSection(countdown({ countdownEndsAt: "24/12/2026 23:59" })).ok).toBe(false);
    expect(validateSection(countdown({ countdownEndsAt: "2026-12-24T23:59" })).ok).toBe(false); // no offset: ambiguous
    expect(validateSection(countdown({ countdownEndsAt: "2026-12-24T23:59:00Z" })).ok).toBe(true);
    const hero = seed().home!.sections.find((s) => s.template === "hero")!;
    expect(validateSection({ ...hero, countdownEndsAt: END } as Section).ok).toBe(false);
  });

  test("the editor's form turns the Brasília date-time into the stored instant, and only when the composition is the countdown", () => {
    const campaign = seed().home!.sections.find((s) => s.template === "campaign")!;
    const patch = parseSectionForm(form({ title: "Falta pouco para o Natal", variant_present: "1", variant: "countdown", countdown_ends: "2026-12-24T23:59" }), campaign);
    expect(patch.variant).toBe("countdown");
    expect(patch.countdownEndsAt).toBe(END);
    // Switching to another composition clears it (a stale end never lingers under a split campaign).
    expect(parseSectionForm(form({ variant_present: "1", variant: "split", countdown_ends: "2026-12-24T23:59" }), campaign).countdownEndsAt).toBeUndefined();
    expect(parseSectionForm(form({ variant_present: "1", variant: "", countdown_ends: "2026-12-24T23:59" }), campaign).countdownEndsAt).toBeUndefined();
    // Empty or half-typed: nothing is stored.
    expect(parseSectionForm(form({ variant_present: "1", variant: "countdown", countdown_ends: "" }), campaign).countdownEndsAt).toBeUndefined();
    expect(parseSectionForm(form({ variant_present: "1", variant: "countdown", countdown_ends: "amanhã" }), campaign).countdownEndsAt).toBeUndefined();
  });

  test("applied to the Sul home, the patch keeps the whole document valid, and turning it back to the split drops the end", () => {
    const doc = seed();
    const campaign = doc.home!.sections.find((s) => s.template === "campaign")!;
    const on = applyOp(doc, { type: "update", id: campaign.id, patch: parseSectionForm(form({ title: "Falta pouco para o Natal", variant_present: "1", variant: "countdown", countdown_ends: "2026-12-24T23:59" }), campaign) }, ctx());
    if (!on.ok) throw new Error(on.errors.join("; "));
    expect(validateScopeDoc(on.doc).ok).toBe(true);
    const saved = on.doc.home!.sections.find((s) => s.id === campaign.id)!;
    expect([saved.variant, saved.countdownEndsAt]).toEqual(["countdown", END]);
    const off = applyOp(on.doc, { type: "update", id: campaign.id, patch: parseSectionForm(form({ variant_present: "1", variant: "split" }), saved) }, ctx());
    if (!off.ok) throw new Error(off.errors.join("; "));
    const back = off.doc.home!.sections.find((s) => s.id === campaign.id)!;
    expect([back.variant, back.countdownEndsAt]).toEqual(["split", undefined]);
  });

  test("the publish screen names the change, and a countdown with no end blocks the publish", () => {
    const published = seed();
    const draft = structuredClone(published);
    const campaign = draft.home!.sections.find((s) => s.template === "campaign")!;
    Object.assign(campaign, { variant: "countdown", countdownEndsAt: END });
    expect(diffDocs(published, draft).map((c) => c.text).join(" | ")).toMatch(/fim da contagem regressiva/);
    expect(collectionProblems(draft).filter((p) => /contagem/.test(p))).toEqual([]);
    delete campaign.countdownEndsAt;
    expect(collectionProblems(draft).some((p) => /falta a data em que a contagem regressiva termina/.test(p))).toBe(true);
    campaign.active = false;
    expect(collectionProblems(draft).some((p) => /contagem/.test(p))).toBe(false); // a switched-off section blocks nothing
  });

  test("the colour is judged like the split campaign's panel: Natal red under white text passes, a mid grey that neither white nor ink can read on does not", () => {
    expect(sectionReadability(countdown()).filter((i) => i.level === "blocking")).toEqual([]);
    const grey = countdown({ appearance: { ...countdown().appearance, fill: { kind: "solid", color: "#9c9c9c" } } });
    expect(sectionReadability(grey).some((i) => i.level === "blocking")).toBe(true);
    expect(sectionReadability(countdown({ appearance: { ...countdown().appearance, fill: { kind: "none" } } }))).toEqual([]);
  });
});

describe("the band on the page", () => {
  const band = (renderedAt: number, extra: Partial<Parameters<typeof CountdownBand>[0]> = {}) =>
    renderToStaticMarkup(createElement(CountdownBand, { anchor: "natal", headingId: "natal-title", title: "Falta pouco para o Natal", endsAt: END_MS, renderedAt, light: true, ...extra }));

  test("the first paint (the server's HTML) shows the digits of the instant the page was built, with their labels", () => {
    const html = band(at("2026-12-09T21:27:00-03:00"));
    expect(html).toContain('id="natal"');
    expect(html).toContain('aria-labelledby="natal-title"');
    expect(html).toContain("Falta pouco para o Natal");
    expect(html.match(/data-testid="countdown-days"[^>]*>(\d+)</)?.[1]).toBe("15");
    expect(html.match(/data-testid="countdown-hours"[^>]*>(\d+)</)?.[1]).toBe("02");
    expect(html.match(/data-testid="countdown-minutes"[^>]*>(\d+)</)?.[1]).toBe("32");
    expect(html).toContain(">dias<");
    expect(html).toContain(">horas<");
    expect(html).toContain(">min<");
    expect(html).toContain("Faltam 15 dias, 2 horas e 32 minutos");
  });

  test("the digits are hidden from a screen reader (it gets the sentence instead), and the heading is the band's name", () => {
    const html = band(at("2026-12-09T21:27:00-03:00"));
    expect(html).toMatch(/aria-hidden="true"[^>]*data-testid="countdown-digits"/);
    expect(html).toMatch(/class="sr-only"[^>]*data-testid="countdown-sentence"/);
  });

  test("the button shows only when there is one, and white text goes with a dark panel, ink with a light one", () => {
    expect(band(at("2026-12-09T21:27:00-03:00"))).not.toContain("countdown-cta");
    const withButton = band(at("2026-12-09T21:27:00-03:00"), { cta: { label: "Ver Natal", href: "/sul/colecoes/natal" } });
    expect(withButton).toContain('href="/sul/colecoes/natal"');
    expect(withButton).toContain("Ver Natal");
    // A quiet outlined button (not the page's filled one): the strip is not the headline. White on a dark panel, ink on a light one.
    expect(withButton).toContain("border-2 border-current");
    expect(withButton).toContain("hover:bg-white hover:text-ink");
    expect(withButton).toContain("text-white");
    const onLight = band(at("2026-12-09T21:27:00-03:00"), { light: false, cta: { label: "Ver", href: "/x" } });
    expect(onLight).toContain("text-ink");
    expect(onLight).toContain("hover:bg-ink hover:text-white");
  });

  test("without a panel of its own it is painted with the region's colour", () => {
    expect(band(at("2026-12-09T21:27:00-03:00"))).toContain("bg-region-primary");
  });

  test("a page built after the moment draws nothing at all", () => {
    expect(band(END_MS)).toBe("");
    expect(band(END_MS + 3_600_000)).toBe("");
  });
});

describe("the editor's screen", () => {
  const editor = (section: Section) =>
    renderToStaticMarkup(createElement(SectionEditorForm, { section, rev: 1, scope: "sul", media: [], collections: [], action: async () => {} }));

  test("the countdown is one of the campaign's compositions, and picking it shows the end date in Brasília time, filled in from what is saved", () => {
    const html = editor(countdown());
    expect(html).toContain("Contagem regressiva");
    expect(html).toMatch(/data-testid="variant-countdown"[^>]*checked|checked[^>]*data-testid="variant-countdown"/);
    expect(html).toContain('name="countdown_ends"');
    expect(html).toContain('type="datetime-local"');
    expect(html).toContain('value="2026-12-24T23:59"');
    expect(html).toContain("horário de Brasília");
  });

  test("a campaign that is not a countdown offers the composition but not the date", () => {
    const html = editor(countdown({ variant: "split", countdownEndsAt: undefined }));
    expect(html).toContain("Contagem regressiva");
    expect(html).not.toContain('name="countdown_ends"');
  });

  test("a countdown with no end yet shows an empty date field", () => {
    const { countdownEndsAt: _end, ...bare } = countdown();
    const html = editor(bare as Section);
    expect(html).toContain('name="countdown_ends"');
    expect(html).not.toContain('value="2026-12-24T23:59"');
  });
});
