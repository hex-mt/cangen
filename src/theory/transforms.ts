/**
 * Transformations of a pattern's shape.
 *
 * A shape is [i, j, k, n]:
 *   i, j  the melodic intervals of the two-note melodic model
 *   k, n  the two vertical intervals, measured from Voice II up to Voice I
 * The four are bound by n = k + j − i.
 *
 * A shape is a slice from somewhere in the middle of an endless sequence. As
 * the sequence begins, Voice II moves by i while Voice I moves by j, and then
 * they trade. Neither voice leads: that is settled only when the pattern is
 * deployed, and one voice drops its first note so that the other can begin.
 *
 * All functions are pure and return new shapes.
 */
import { OCTAVE, invertAtOctave } from './intervals';

export type Shape = readonly [i: number, j: number, k: number, n: number];

export const sameShape = (a: Shape, b: Shape) => a.every((value, index) => value === b[index]);

/** Whether a two-note model is melodically sound. */
export function isSoundModel(i: number, j: number): boolean {
  const a = Math.abs(i);
  const b = Math.abs(j);
  if (a > OCTAVE || b > OCTAVE) return false;
  if (a === 6 || b === 6) return false;
  // A leap larger than a third must be recovered by motion the other way.
  const hasLeap = a > 2 || b > 2;
  return !(hasLeap && i * j > 0);
}

/** Both voices moving together between unisons, octaves or fifths. */
export const hasParallelPerfects = ([i, j, k]: Shape) =>
  i !== 0 && i === j && (k === 0 || k === 4);

/**
 * The same pattern under the other cyclic permutation of its model, which is
 * the sequence sliced one note later. The canonical version has i ≥ j.
 */
export const alias = ([i, j, k, n]: Shape): Shape => [j, i, n, k];

/** The sequence read backwards. */
export const retrograde = ([i, j, k, n]: Shape): Shape => [-j + 0, -i + 0, k, n];

/**
 * The distance from a note in one voice to the next note in the other: from
 * Voice II to Voice I, then from Voice I to Voice II. Whichever voice begins,
 * its own interval comes first and the other brings it to its repeat.
 */
export const entryIntervals = ([i, , k, n]: Shape): readonly [number, number] => [i + n, i - k];

/** The two voices trade every other note. Null when the result is unsound. */
export function noteSwap(shape: Shape): Shape | null {
  const [a, b] = entryIntervals(shape);
  const [, , k, n] = shape;
  const swapped: Shape = [a, b, k, -n + 0];
  // With a unison there is nothing to trade: the pattern swaps to itself.
  if (n === 0 || !isSoundModel(a, b) || hasParallelPerfects(swapped)) return null;
  return swapped;
}

/**
 * Alternate notes of each voice move by an octave, and the result is brought
 * back into a normal range. Null when no sound, distinct pattern results.
 */
export function octaveSwap(shape: Shape): Shape | null {
  const [i, j, k, n] = shape;
  let swapped = reduceVerticals([j + OCTAVE, i - OCTAVE, n + OCTAVE, k - OCTAVE]);

  if (!isUsableSwap(swapped, shape)) swapped = reduceModel(swapped);
  if (swapped[0] < swapped[1]) swapped = alias(swapped);

  const contraryFifths = swapped[2] === 11 && swapped[3] === 4;
  if (!isUsableSwap(swapped, shape) || contraryFifths || hasParallelPerfects(swapped)) return null;
  const [a, b, c, d] = swapped;
  return [a + 0, b + 0, c + 0, d + 0]; // turns −0 into 0
}

const isUsableSwap = (swapped: Shape, original: Shape) =>
  isSoundModel(swapped[0], swapped[1]) && !sameShape(swapped, original);

/** Shift both verticals by octaves until at least one is simple and upward. */
function reduceVerticals([i, j, k, n]: Shape): Shape {
  while (k >= OCTAVE && n >= OCTAVE) [k, n] = [k - OCTAVE, n - OCTAVE];
  while (k < 0 && n < 0) [k, n] = [k + OCTAVE, n + OCTAVE];
  return [i, j, k, n];
}

/** Replace oversized leaps by their octave equivalents, one step at a time. */
function reduceModel(shape: Shape): Shape {
  let [i, j, k] = shape;
  const settle = () => { [i, j, k] = reduceVerticals([i, j, k, k + j - i]); };

  if (Math.abs(i) < 3) { j = invertAtOctave(j); settle(); }
  if (Math.abs(j) < 3) { i = invertAtOctave(i); settle(); }
  if (Math.abs(i) > OCTAVE) { i %= OCTAVE; settle(); }
  if (Math.abs(j) > OCTAVE) { j %= OCTAVE; settle(); }
  return [i, j, k, k + j - i];
}
