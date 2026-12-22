/**
 * Interval arithmetic.
 *
 * Every interval in this app is a signed number of diatonic steps, counted
 * from zero: 0 = unison, 1 = second, 4 = fifth, 7 = octave. Positive is up.
 * They are generic, with no quality. Meantonal takes over once a pattern is
 * placed in a key (see pitch.ts).
 */

export const OCTAVE = 7;

/** The size of an interval once direction and octaves are removed (0–6). */
export const simpleSize = (interval: number) => Math.abs(interval % OCTAVE);

/** The upward pitch-class distance of an interval (0–6). A step down is 6. */
export const pitchClass = (interval: number) => ((interval % OCTAVE) + OCTAVE) % OCTAVE;

/** Seconds and sevenths. Fourths are allowed here and flagged separately. */
export const isDissonant = (interval: number) => [1, 6].includes(simpleSize(interval));

export const isFourth = (interval: number) => simpleSize(interval) === 3;

/** Unisons, fifths and their compounds. */
export const isPerfectConsonance = (interval: number) => [0, 4].includes(simpleSize(interval));

/** Unisons, fourths, fifths and their compounds. */
export const isPerfectInterval = (interval: number) => [0, 3, 4].includes(simpleSize(interval));

/** Invert at the octave, preserving unisons: up a 3rd becomes down a 6th. */
export function invertAtOctave(interval: number): number {
  const simple = interval % OCTAVE;
  if (simple === 0) return 0;
  return simple > 0 ? simple - OCTAVE : simple + OCTAVE;
}

/** "U3", "D4" or "S": a melodic interval as it appears in a pattern's name. */
export function melodicName(interval: number): string {
  if (interval === 0) return 'S';
  return `${interval > 0 ? 'U' : 'D'}${Math.abs(interval)}`;
}

/** "↗3", "↘4" or "→0": an entrance interval. */
export function entryName(interval: number): string {
  const arrow = interval > 0 ? '↗' : interval < 0 ? '↘' : '→';
  return `${arrow}${Math.abs(interval)}`;
}

/** A true minus sign, for display. */
export const signed = (n: number) => String(n).replace('-', '−');

const ORDINALS = [
  'unison', '2nd', '3rd', '4th', '5th', '6th', '7th', 'octave',
  '9th', '10th', '11th', '12th', '13th', '14th', '15th',
];

/** Conventional name in words: 4 becomes "5th", −2 becomes "3rd". */
export const ordinalName = (interval: number) =>
  ORDINALS[Math.abs(interval)] ?? `${Math.abs(interval) + 1}th`;

/** "up a 4th", "down an octave", "unison". */
export function describeMotion(interval: number): string {
  if (interval === 0) return 'unison';
  const name = ordinalName(interval);
  const article = /^(octave|11th)$/.test(name) ? 'an' : 'a';
  return `${interval > 0 ? 'up' : 'down'} ${article} ${name}`;
}
