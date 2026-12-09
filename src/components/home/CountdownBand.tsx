"use client";

import { useEffect, useState, type ReactNode } from "react";
import { countdownParts, countdownSentence, msToNextMinute, twoDigits } from "@/lib/site-config/countdown";

/**
 * The "Contagem regressiva" composition of the regional campaign: a band with the days, hours and minutes left until `endsAt`, the title and text on the
 * left and the button under the digits. It carries its own colour (`panel`, the section's fill; none = the region's colour) and takes its text colour
 * from it (`light` = white text, as the split campaign does).
 *
 * The page is cached (ISR), so the server cannot know the minute the visitor reads it: the first render uses the instant the page was built (the same
 * as the server's HTML, no hydration mismatch), then the browser's own clock takes over at once and wakes up once a minute, on the minute of the
 * countdown. At zero the whole band is gone, whatever the cached HTML still says (the server leaves it out too once it has built a page after that moment).
 * The digits are decoration for the eyes; a screen reader gets the sentence, which changes every minute but is never announced on its own.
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
      <div className="wrap grid gap-8 py-10 sm:py-12 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-16 lg:py-14">
        <div>
          <span aria-hidden="true" className="mb-4 block h-[3px] w-12 bg-region-accent" />
          <h2 id={headingId} className="font-display text-[clamp(2rem,4.4vw,3.75rem)] font-extrabold uppercase leading-[0.95] tracking-[0.004em] [text-wrap:balance]">
            {title}
          </h2>
          {subtitle && <p className={`t-body mt-4 max-w-md ${light ? "text-white/85" : "text-ink-soft"}`}>{subtitle}</p>}
        </div>
        <div className="flex flex-col items-start gap-6 lg:items-end">
          <p className="sr-only" data-testid="countdown-sentence">{countdownSentence(left)}</p>
          <div aria-hidden="true" className="flex items-start gap-2 sm:gap-4" data-testid="countdown-digits">
            <Unit value={left.days} label="dias" testId="countdown-days" />
            <Colon />
            <Unit value={left.hours} label="horas" testId="countdown-hours" />
            <Colon />
            <Unit value={left.minutes} label="min" testId="countdown-minutes" />
          </div>
          {cta && (
            <a href={cta.href} className={`btn ${light ? "btn-light" : ""}`} data-testid="countdown-cta">
              {cta.label}
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

const DIGITS = "font-display text-[clamp(3.5rem,15vw,5.5rem)] font-extrabold leading-none tabular-nums";

function Unit({ value, label, testId }: { value: number; label: string; testId: string }) {
  return (
    <div className="flex min-w-[3.4ch] flex-col items-center sm:min-w-[3.1ch]">
      <span className={DIGITS} data-testid={testId}>{twoDigits(value)}</span>
      <span className="mt-2 text-[0.6875rem] font-bold uppercase tracking-[0.14em] opacity-80 sm:text-[0.75rem]">{label}</span>
    </div>
  );
}

function Colon() {
  return <span className={`${DIGITS} opacity-60`}>:</span>;
}
