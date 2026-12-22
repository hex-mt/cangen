/** Spells lengths of time as note values, tying where the metre needs it. */

/** A stretch of a bar, in units, that one written note can fill. */
export interface Piece {
  onset: number;
  duration: number;
}

/** Lengths one note can have: powers of two, and those dotted once. */
const isWritable = (units: number) => [1, 2, 3, 4, 6, 8, 12, 16].includes(units);

/**
 * Split a note lying within one bar into written notes. The bar is described
 * by its nested divisions, and a note may only cross one of them in the usual
 * syncopations.
 */
export function spell(onset: number, duration: number, divisions: readonly number[]): Piece[] {
  return split(onset, onset + duration, 0, divisions);
}

function split(from: number, to: number, start: number, divisions: readonly number[]): Piece[] {
  const whole: Piece[] = [{ onset: from, duration: to - from }];
  if (divisions.length === 0) return whole;

  const [division, ...inner] = divisions;
  const part = inner.reduce((product, value) => product * value, 1);
  const [a, b] = [from - start, to - start];
  if (isWritable(b - a) && (
    (a % part === 0 && b % part === 0) || isUsualSyncopation(a, b, division, part, inner)
  )) return whole;

  // Otherwise cut at the first division inside the note.
  const partStart = Math.floor(a / part) * part;
  const cut = partStart + part;
  if (b <= cut) return split(from, to, start + partStart, inner);
  return [
    ...split(from, start + cut, start + partStart, inner),
    ...split(start + cut, to, start, divisions),
  ];
}

function isUsualSyncopation(a: number, b: number, division: number, part: number, inner: readonly number[]) {
  if (inner[0] !== 2) return false;
  const half = part / 2;
  // In duple time: 1 2 1, and the dotted 3 1 and 1 3.
  if (division === 2) return [[half, 3 * half], [0, 3 * half], [half, 4 * half]].some(([x, y]) => a === x && b === y);
  // In triple time: a beat's length starting halfway through a beat.
  return b - a === part && a % part === half;
}

/** The MEI duration of a number of units: { dur: 2, dots: 1 }. */
export function noteValue(units: number, unit: number): { dur: number; dots: 0 | 1 } {
  return units % 3 === 0
    ? { dur: (unit * 3) / (units * 2), dots: 1 }
    : { dur: unit / units, dots: 0 };
}

/** Durations written in numbers: 4 for a quarter note, "2." when dotted. */
export function valueNames(onset: number, duration: number, divisions: readonly number[], unit: number): string {
  return spell(onset, duration, divisions).map((piece) => {
    const { dur, dots } = noteValue(piece.duration, unit);
    return `${dur}${'.'.repeat(dots)}`;
  }).join('~');
}
