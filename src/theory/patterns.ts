/**
 * Generates every 2×2 canonic sequence.
 *
 * The order of PATTERNS is part of the app's public interface: a pattern's
 * index is what appears in ?pattern= links, so it must not change.
 */
import { OCTAVE, isDissonant, melodicName, simpleSize } from './intervals';
import { type RootSequence, rootSequencesOf } from './rootSequences';
import { type VoicePair, voicePairOf } from './voicePairs';
import {
  alias, entryIntervals, hasParallelPerfects, isSoundModel,
  noteSwap, octaveSwap, retrograde, sameShape, type Shape,
} from './transforms';

export type RelationId = 'retrograde' | 'noteSwap' | 'octaveSwap';

/** A link to another pattern. `self` means the transformation changes nothing. */
export interface Relation {
  index: number;
  self: boolean;
}

/** A melodic model with one particular pair of verticals (or of entries). */
export interface Pattern {
  index: number;
  name: string;
  shape: Shape;
  /** The melodic intervals of the two-note melodic model. */
  model: readonly [number, number];
  /** The two vertical intervals, from Voice II up to Voice I. */
  verticals: readonly [number, number];
  /** From Voice II to Voice I, then from Voice I to Voice II. */
  entry: readonly [number, number];
  jv: number;
  voicePair: VoicePair;
  rootSequences: RootSequence[];
  /** Null when the pattern is its own alias. */
  aliasName: string | null;
  /** Null where a transformation has no viable result. */
  relations: Record<RelationId, Relation | null>;
}

/** "U3D4:5,-2" */
export const patternName = ([i, j, k, n]: Shape) => `${melodicName(i)}${melodicName(j)}:${k},${n}`;

/**
 * The index of vertical shift at which the two verticals trade places
 * (k becomes −n, and n becomes −k), kept within two octaves.
 */
export function elaborationIndex([, , k, n]: Shape): number {
  let jv = -(k + n);
  while (jv < -13) jv += OCTAVE;
  return jv + 0;
}

/** First type: the index is itself a unison, 4th, 5th or compound of one. */
export const jvType = (jv: number): 1 | 2 => ([0, 3, 4].includes(simpleSize(jv)) ? 1 : 2);

function* shapes(): Generator<Shape> {
  for (let i = -OCTAVE; i <= OCTAVE; i++) {
    // Models that are cyclic permutations of each other give the same
    // patterns, so only the canonical one, with i ≥ j, is generated.
    for (let j = -OCTAVE; j <= i; j++) {
      if (!isSoundModel(i, j)) continue;
      for (let k = 0; k < i - j + OCTAVE; k++) {
        const shape: Shape = [i, j, k, k + j - i];
        if (isSoundCounterpoint(shape)) yield shape;
      }
    }
  }
}

function isSoundCounterpoint(shape: Shape): boolean {
  const [i, j, k, n] = shape;
  if (isDissonant(k) || isDissonant(n)) return false;
  // The second vertical stays within an octave, except octave against octave.
  if (Math.abs(n) >= OCTAVE && !(k === OCTAVE && n === -OCTAVE)) return false;
  if (hasParallelPerfects(shape)) return false;
  // Contrary motion between a perfect consonance and its own compound.
  if (i - OCTAVE === j && (k === 7 || k === 11)) return false;
  // The remaining voice crossings duplicate patterns already in the set.
  return k >= Math.abs(n);
}

function buildPatterns(): Pattern[] {
  const patterns: Pattern[] = [...shapes()].map((shape, index) => ({
    index,
    shape,
    name: patternName(shape),
    model: [shape[0], shape[1]],
    verticals: [shape[2], shape[3]],
    entry: entryIntervals(shape),
    jv: elaborationIndex(shape),
    voicePair: voicePairOf(shape),
    rootSequences: rootSequencesOf(shape),
    aliasName: sameShape(shape, alias(shape)) ? null : patternName(alias(shape)),
    relations: { retrograde: null, noteSwap: null, octaveSwap: null },
  }));

  const byName = new Map(patterns.map((pattern) => [pattern.name, pattern]));
  const find = (shape: Shape | null) => (shape && byName.get(patternName(shape))) ?? null;

  // Relations point at other patterns, so they wait until the set is complete.
  const octaveSwaps = patterns.map(({ shape }) => find(octaveSwap(shape)));

  for (const pattern of patterns) {
    pattern.relations = {
      retrograde: relation(pattern, find(retrograde(pattern.shape))),
      noteSwap: pattern.verticals[1] === 0
        ? relation(pattern, pattern)
        : relation(pattern, find(withinOctave(noteSwap(pattern.shape)))),
      // Several patterns can swap to one. Where a pattern has no swap of its
      // own, link back to the first pattern that swaps to it.
      octaveSwap: relation(
        pattern,
        octaveSwaps[pattern.index] ?? patterns[octaveSwaps.indexOf(pattern)] ?? null,
      ),
    };
  }
  return patterns;
}

const relation = (from: Pattern, to: Pattern | null): Relation | null =>
  to && { index: to.index, self: to === from };

/** Octave against octave above a static model is the unison pattern SS:0,0. */
function withinOctave(shape: Shape | null): Shape | null {
  if (!shape) return null;
  const [i, j, k, n] = shape;
  return k >= OCTAVE && n >= OCTAVE ? [i, j, k - OCTAVE, n - OCTAVE] : shape;
}

export const PATTERNS = buildPatterns();
