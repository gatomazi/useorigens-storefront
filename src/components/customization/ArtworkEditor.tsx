"use client";

import { artworkFields, artworkFonts, editableTexts, fieldHint, fieldNote, fieldsCopy, stateKey, typedPlate, type ArtworkEdit, type ArtworkField } from "@/lib/customization/artwork";
import type { PrintProject } from "@/lib/print-studio/model";
import { fontFamilyId, groupFontOptions, preferredFontVariant } from "@/lib/print-studio/font-options";
import { useState, type ReactNode } from "react";
import { CityField } from "./CityField";
import { InfoTip } from "./InfoTip";
import styles from "./ArtworkEditor.module.css";

export function ArtworkEditor({ base, edits, onChange, errors, uid }: { base: PrintProject; edits: ArtworkEdit[]; onChange: (edits: ArtworkEdit[]) => void; errors: Record<string, string>; uid: string }) {
  const fonts = artworkFonts(base);
  const families = groupFontOptions(fonts);
  const change = (id: string, patch: Partial<ArtworkEdit>) => onChange(edits.map((edit) => edit.id === id ? { ...edit, ...patch } : edit));
  return (
    <fieldset className={styles.editor}>
      <legend className="t-h3">Deixe a arte com a sua cara</legend>
      <p className="t-small text-ink-mute">Troque os textos, a fonte e a cor de cada trecho. A prévia acompanha suas escolhas; textos longos diminuem para caber na largura da arte.</p>
      {errors.artwork && <p className={styles.error} role="alert">{errors.artwork}</p>}
      {editableTexts(base).map((layer, index) => {
        const edit = edits.find((e) => e.id === layer.id)!;
        const id = `${uid}-artwork-${layer.id}`;
        const error = errors[`artwork.${layer.id}`];
        const family = families.find((f) => f.id === fontFamilyId(edit.fontId))!;
        const hasVariants = family.id === "mont";
        return (
          <div key={layer.id} className={styles.textGroup}>
            <label className="t-label block" htmlFor={id}>{layer.name || `Texto ${index + 1}`}</label>
            <textarea id={id} value={edit.text} onChange={(e) => change(layer.id, { text: e.target.value })} rows={2} maxLength={200} className={styles.textarea} aria-invalid={Boolean(error)} aria-describedby={`${id}-help`} />
            <div className={styles.help} id={`${id}-help`}><span className={error ? styles.error : undefined} role={error ? "alert" : undefined}>{error ?? "Até 200 caracteres"}</span><span>{[...edit.text].length}/200</span></div>
            <div className={`${styles.styles} ${hasVariants ? styles.withVariants : ""}`}>
              <label htmlFor={`${id}-font`}>Fonte<select id={`${id}-font`} value={family.id} onChange={(e) => {
                const next = families.find((f) => f.id === e.target.value)!;
                const weight = families.flatMap((f) => f.variants).find((f) => f.id === edit.fontId)?.weight ?? layer.weight;
                const variant = preferredFontVariant(next, weight);
                change(layer.id, { fontId: variant.id, weight: variant.weight });
              }}>{families.map((font) => <option key={font.id} value={font.id}>{font.name}</option>)}</select></label>
              {hasVariants && <label htmlFor={`${id}-variant`}>Variação<select id={`${id}-variant`} value={edit.fontId} onChange={(e) => {
                const variant = family.variants.find((v) => v.id === e.target.value)!;
                change(layer.id, { fontId: variant.id, weight: variant.weight });
              }}>{family.variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name}</option>)}</select></label>}
              <label htmlFor={`${id}-color`}>Cor da escrita<span className={styles.colorControl}><input id={`${id}-color`} type="color" value={edit.color} onChange={(e) => change(layer.id, { color: e.target.value })} /><span>{edit.color.toUpperCase()}</span></span></label>
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}

/**
 * The fields of a base with text slots: the surname, or a plate and a city. How to fill each sits behind an "i" (and is the field's description
 * for screen readers); a free text's counter shows only near the limit. With a single field the legend already names it, so its label is for
 * screen readers only and the legend carries the "i". `compact`: the full-screen view, where the legend is hidden and the labels show.
 * `children` follow the fields (e.g. the button that opens that view).
 */
/** The lines of a stacked text start as this many on screen; the customer adds up to the base's last line and takes the extra ones away. */
const INITIAL_LINES = 4;

/** One round swatch per option of a pick-one field (the colour of a line); the name of the picked one is written beside them. */
function Swatches({ id, field, value, onChange, error }: { id: string; field: ArtworkField; value: string; onChange: (value: string) => void; error?: string }) {
  const current = (value || field.example).toLowerCase();
  return (
    <div className={styles.swatchRow}>
      <div className={styles.swatches} role="radiogroup" aria-label={field.label} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-help` : undefined}>
        {field.options?.map((option) => (
          <label key={option.value} className={styles.swatch} title={option.label}>
            <input type="radio" name={id} value={option.value} checked={option.value === current} onChange={() => onChange(option.value)} className={styles.swatchInput} />
            <span className={styles.swatchDot} style={{ background: option.value }} aria-hidden="true" />
            <span className="sr-only">{option.label}</span>
          </label>
        ))}
        <span className={styles.swatchName} aria-hidden="true">{field.options?.find((o) => o.value === current)?.label}</span>
      </div>
      {error && <span id={`${id}-help`} className={styles.error} role="alert">{error}</span>}
    </div>
  );
}

/** The words of a text pick-one field ("DE", "DA", "DO"): one button-like choice each, the picked one filled in. */
function ChoicePills({ id, field, value, onChange, error }: { id: string; field: ArtworkField; value: string; onChange: (value: string) => void; error?: string }) {
  const current = (value || field.example).toUpperCase();
  return (
    <div className={styles.swatchRow}>
      <span className="t-label" id={`${id}-legend`}>{field.label}</span>
      <div className={styles.pills} role="radiogroup" aria-labelledby={`${id}-legend`} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-help` : undefined}>
        {field.options?.map((option) => (
          <label key={option.value} className={styles.pill}>
            <input type="radio" name={id} value={option.value} checked={option.value === current} onChange={() => onChange(option.value)} className={styles.pillInput} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {error && <span id={`${id}-help`} className={styles.error} role="alert">{error}</span>}
    </div>
  );
}

export function ArtworkFields({ base, values, onChange, errors, uid, legend, compact = false, children }: { base: PrintProject; values: Record<string, string>; onChange: (values: Record<string, string>) => void; errors: Record<string, string>; uid: string; legend?: ReactNode; compact?: boolean; children?: ReactNode }) {
  const allFields = artworkFields(base);
  // The lines of a stacked text: the first always, the optional ones as far as the customer has opened them (or filled them).
  const lines = allFields.filter((f) => f.input === "line");
  const [opened, setOpened] = useState(INITIAL_LINES);
  const lastFilled = lines.reduce((last, f, i) => (values[f.id]?.trim() ? i : last), -1);
  const shown = Math.min(lines.length, Math.max(opened, lastFilled + 1));
  const hidden = new Set(lines.slice(shown).flatMap((f) => [f.id, allFields.find((o) => o.for === f.id)?.id]));
  const fields = allFields.filter((f) => f.input !== "choice" && !hidden.has(f.id));
  const single = fields.length === 1;
  const addLine = () => {
    setOpened(shown + 1);
    const next = lines[shown];
    if (next) requestAnimationFrame(() => document.getElementById(`${uid}-artwork-${next.id}`)?.focus());
  };
  const removeLine = () => {
    const last = lines[shown - 1];
    setOpened(shown - 1);
    onChange({ ...values, [last.id]: "" });
  };
  const tipFor = (field: ArtworkField) => <InfoTip label={field.input === "city" ? "Como escolher" : "Como escrever"}>{fieldHint(field)}</InfoTip>;
  const tip = single ? tipFor(fields[0]) : null;
  legend ??= fieldsCopy(base).legend;
  return (
    <fieldset className={compact ? styles.compactFields : styles.fields}>
      <legend className={compact ? "sr-only" : "t-h3"}>{legend}{!compact && tip}</legend>
      {errors.artwork && <p className={styles.error} role="alert">{errors.artwork}</p>}
      {fields.map((field) => {
        const id = `${uid}-artwork-${field.id}`;
        const error = errors[`artwork.${field.id}`];
        const value = values[field.id] ?? "";
        const count = [...value].length;
        const set = (next: string) => onChange({ ...values, [field.id]: next });
        const note = fieldNote(field);
        const help = (
          <div className={styles.help} id={`${id}-help`}>
            {error ? <span className={styles.error} role="alert">{error}</span> : note ? <span>{note}</span> : <span className="sr-only">{fieldHint(field)}</span>}
            {(!field.input || field.input === "line") && count >= field.maxLength - 5 && <span className={`ml-auto ${count > field.maxLength ? styles.error : ""}`}>{count}/{field.maxLength}</span>}
          </div>
        );
        if (field.input === "line") {
          const pick = allFields.find((o) => o.for === field.id);
          const first = field.id === lines[0].id;
          return (
            <div key={field.id} className={`${styles.textGroup} ${styles.lineGroup}`}>
              {/* A word of the text ("LÁ DE …") comes before the text it opens. */}
              {pick?.pick === "text" && <ChoicePills id={`${id}-artigo`} field={pick} value={values[pick.id] ?? ""} onChange={(next) => onChange({ ...values, [pick.id]: next })} error={errors[`artwork.${pick.id}`]} />}
              <div className="flex items-center"><label className="t-label" htmlFor={id}>{field.label}{field.optional && <span className="text-ink-mute"> (opcional)</span>}</label>{first && tipFor(field)}</div>
              <input id={id} value={value} onChange={(e) => set(e.target.value)} maxLength={field.maxLength} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder={field.example ? `Ex.: ${field.example}` : undefined} className={styles.textarea} aria-invalid={Boolean(error)} aria-describedby={`${id}-help`} />
              {help}
              {pick?.pick === "color" && <Swatches id={`${id}-cor`} field={pick} value={values[pick.id] ?? ""} onChange={(next) => onChange({ ...values, [pick.id]: next })} error={errors[`artwork.${pick.id}`]} />}
            </div>
          );
        }
        if (field.input === "city") return (
          <div key={field.id} className={styles.textGroup}>
            <CityField id={id} label={field.label} tip={single ? compact && tip : tipFor(field)} value={value} onChange={(next, uf) => onChange({ ...values, [field.id]: next, [stateKey(field.id)]: uf })} error={error} describedBy={`${id}-help`} />
            {help}
          </div>
        );
        return (
          <div key={field.id} className={styles.textGroup}>
            <div className={!compact && single ? "sr-only" : "flex items-center"}><label className="t-label" htmlFor={id}>{field.label}</label>{single ? compact && tip : tipFor(field)}</div>
            {field.input === "plate"
              // Letters, then digits: the phone keyboard turns numeric once the 3 letters are in.
              ? <input id={id} value={value} onChange={(e) => set(typedPlate(e.target.value))} maxLength={8} inputMode={/^[A-Z]{3}/.test(value) ? "numeric" : "text"} autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} placeholder={`Ex.: ${field.example}`} className={styles.textarea} aria-invalid={Boolean(error)} aria-describedby={`${id}-help`} />
              : <input id={id} value={value} onChange={(e) => set(e.target.value)} maxLength={field.maxLength} autoComplete="family-name" autoCapitalize="words" spellCheck={false} placeholder={`Ex.: ${field.example}`} className={styles.textarea} aria-invalid={Boolean(error)} aria-describedby={`${id}-help`} />}
            {help}
          </div>
        );
      })}
      {lines.length > INITIAL_LINES - 1 && (
        <div className={styles.lineActions}>
          {shown < lines.length && <button type="button" className="btn btn-ghost" onClick={addLine}>+ Adicionar linha</button>}
          {shown > 1 && <button type="button" className="btn btn-ghost" onClick={removeLine}>Tirar a linha {shown}</button>}
        </div>
      )}
      {children}
    </fieldset>
  );
}
