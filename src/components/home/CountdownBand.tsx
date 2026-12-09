"use client";

import { useEffect, useState, type ReactNode } from "react";
import { countdownParts, countdownSentence, msToNextMinute, twoDigits } from "@/lib/site-config/countdown";

/**
 * The "Contagem regressiva" composition of the regional campaign: a SLIM strip with the days, hours and minutes left until `endsAt`. It lives on the
 * page without being its headline: one row on a desktop (title, the counter, a quiet outlined button), two short rows on a phone (title; counter and
 * button). It carries its own colour (`panel`, the section's fill; none = the region's colour) and takes its text colour from it (`light` = white text,
 * as the split campaign does). The text under the title shows only from 1280px, on the same row, so the strip never grows taller for it.
 *
 * The page is cached (ISR), so the server cannot know the minute the visitor reads it: the first render uses the instant the page was built (the same
 * as the server's HTML, no hydration mismatch), then the browser's own clock takes over at once and wakes up once a minute, on the minute of the
 * countdown. At zero the whole strip is gone, whatever the cached HTML still says (the server leaves it out too once it has built a page after that
 * moment). The digits are decoration for the eyes; a screen reader gets the sentence, which changes every minute but is never announced on its own.
 */
export function CountdownBand({ anchor, headingId, title, subtitle, endsAt, renderedAt, cta, light, panel }: {
  anchor: string;
  headingId: string;
  title: string;
  subtitle?: string;
  /** The instant the countdown reaches zero (epoch ms). */
  endsAt: number;
  /** The instant the page was built (epoch ms): what both sides draw first. */
  renderedAt: number;
  cta?: { label: string; href: string };
  light: boolean;
  panel?: ReactNode;
}) {
  const [now, setNow] = useState(renderedAt);

  useEffect(() => {
    let timer: number | undefined;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t < endsAt) timer = window.setTimeout(tick, msToNextMinute(endsAt, t));
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [endsAt]);

  const left = countdownParts(endsAt, now);
  if (left.done) return null;

  return (
    <section id={anchor} aria-labelledby={headingId} className={`relative isolate overflow-hidden ${light ? "text-white" : "text-ink"}`} data-testid="countdown-band">
      {panel ?? <div aria-hidden="true" className="absolute inset-0 -z-10 bg-region-primary" />}
      <div className="wrap flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 py-2.5 sm:py-3">
        <div className="flex min-w-0 items-baseline gap-x-5 max-sm:basis-full sm:flex-1">
          <h2 id={headingId} className="font-display text-[1.125rem] font-extrabold uppercase leading-none tracking-[0.02em] sm:whitespace-nowrap sm:text-[1.375rem]">
            {title}
          </h2>
          {subtitle && <p className={`hidden min-w-0 truncate text-[0.875rem] leading-snug xl:block ${light ? "text-white/85" : "text-ink-soft"}`}>{subtitle}</p>}
        </div>
        <p className="sr-only" data-testid="countdown-sentence">{countdownSentence(left)}</p>
        <div className="flex items-center gap-4 max-sm:basis-full max-sm:justify-between sm:gap-6">
          <div aria-hidden="true" className="flex items-baseline gap-1.5 sm:gap-2.5" data-testid="countdown-digits">
            <Unit value={left.days} label="dias" testId="countdown-days" />
            <Colon />
            <Unit value={left.hours} label="horas" testId="countdown-hours" />
            <Colon />
            <Unit value={left.minutes} label="min" testId="countdown-minutes" />
          </div>
          {cta && (
            <a
              href={cta.href}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap border-2 border-current text-[0.75rem] font-bold uppercase tracking-[0.06em] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto sm:min-w-0 sm:px-3.5 ${light ? "hover:bg-white hover:text-ink" : "hover:bg-ink hover:text-white"}`}
              data-testid="countdown-cta"
            >
              {/* On a phone the button is just the arrow (the words do not fit beside the counter); the label stays for a screen reader. */}
              <span className="sr-only sm:not-sr-only sm:min-w-0 sm:truncate">{cta.label}</span>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

const DIGITS = "font-display text-[1.625rem] font-extrabold leading-none tabular-nums sm:text-[2rem]";

function Unit({ value, label, testId }: { value: number; label: string; testId: string }) {
  return (
    <span className="inline-flex items-baseline gap-1">
      <span className={DIGITS} data-testid={testId}>{twoDigits(value)}</span>
      <span className="text-[0.625rem] font-bold uppercase tracking-[0.1em] opacity-80 sm:text-[0.6875rem]">{label}</span>
    </span>
  );
}

function Colon() {
  return <span aria-hidden="true" className="font-display text-[1.25rem] font-extrabold leading-none opacity-60 sm:text-[1.5rem]">:</span>;
}
