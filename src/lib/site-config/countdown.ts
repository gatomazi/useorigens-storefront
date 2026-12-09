/**
 * The "Contagem regressiva" composition of the regional campaign: how many whole days, hours and minutes are left until an instant. Pure (no I/O, no
 * `server-only`): the home's block (server first paint and the browser's clock), the CMS editor's validator and the tests all run these same rules.
 */

export type CountdownParts = {
  /** The moment has come: the block is gone (never "0 : 0 : 0" left on the page). */
  done: boolean;
  days: number;
  hours: number;
  minutes: number;
};

const MINUTE = 60_000;

/**
 * Whole days, hours and minutes between `now` and `endsAt` (both in epoch ms). The minutes are floored, so "0 minutes" lasts the whole last minute and
 * the block disappears exactly at `endsAt`. `done` once `now` is at or past it.
 */
export function countdownParts(endsAt: number, now: number): CountdownParts {
  const left = endsAt - now;
  if (!(left > 0)) return { done: true, days: 0, hours: 0, minutes: 0 };
  const total = Math.floor(left / MINUTE);
  return { done: false, days: Math.floor(total / 1440), hours: Math.floor((total % 1440) / 60), minutes: total % 60 };
}

/**
 * How long until the displayed minutes change (ms), so the browser wakes once a minute, on the minute of the countdown, not on a fixed grid: the
 * display (floored) flips as soon as what is left drops below a whole number of minutes, which takes `left % 1 minute` more milliseconds (and a hair
 * more when it sits exactly on one). A few ms past it, so the timer never fires just before the flip.
 */
export function msToNextMinute(endsAt: number, now: number): number {
  const left = endsAt - now;
  if (!(left > 0)) return 0;
  return (left % MINUTE) + 25;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The sentence a screen reader gets in place of the digits: "Faltam 15 dias, 6 horas e 32 minutos" (what they count to is the band's title). */
export function countdownSentence(p: CountdownParts): string {
  if (p.done) return "";
  const parts = [plural(p.days, "dia", "dias"), plural(p.hours, "hora", "horas"), plural(p.minutes, "minuto", "minutos")];
  // "Falta" only for the last minute ("Falta 0 dias, 0 horas e 1 minuto"); anything longer is plural.
  const verb = p.days === 0 && p.hours === 0 && p.minutes <= 1 ? "Falta" : "Faltam";
  return `${verb} ${parts[0]}, ${parts[1]} e ${parts[2]}`;
}

/** Two digits, as a clock shows them ("06"). */
export const twoDigits = (n: number): string => String(n).padStart(2, "0");
