/**
 * Root sequences: the two-step root motions a pattern could imply.
 *
 * With only two voices the harmony is open, so every triad that contains each
 * vertical consonance is considered, and every pairing of them is kept.
 */
import { melodicName, pitchClass } from './intervals';
import type { Shape } from './transforms';

export interface RootSequence {
  /** e.g. "U3D4" */
  id: string;
  motion: readonly [number, number];
  /** What it is usually called, for the common ones. */
  name: string | null;
}

/**
 * Where the root can lie, in steps from the lower note of each consonance.
 * Thirds and sixths belong to two triads, fourths and fifths to one. A unison
 * or octave could be the root, third or fifth of a triad.
 */
const POSSIBLE_ROOTS: Record<number, readonly number[]> = {
  0: [0, -2, -4],
  2: [0, -2],
  3: [-4],
  4: [0],
  5: [-2, -4],
};

const COMMON_NAMES: Record<string, string> = {
  U3D4: 'Descending 5ths',
  U4D3: 'Ascending 5ths',
  U1D3: 'Descending 5–6 (Romanesca)',
  U3D2: 'Ascending 5–6 (Monte)',
  U3D1: 'Antiromanesca',
  D2D2: 'Descending 3rds',
  D1D1: 'Descending fauxbourdon',
  U1U1: 'Ascending fauxbourdon',
  U3S: 'Descending 5ths with a stationary root',
  SD3: 'Ascending 5ths with a stationary root',
  SD2: 'Descending 3rds with a stationary root',
  U2D4: 'Descending 3rds with interpolated Vs',
};

/** All root sequences a pattern supports. */
export function rootSequencesOf([i, j, k, n]: Shape): RootSequence[] {
  const found = new Map<string, RootSequence>();
  for (const first of POSSIBLE_ROOTS[pitchClass(k)]) {
    for (const second of POSSIBLE_ROOTS[pitchClass(n)]) {
      const motion = i + second - first;
      const sequence = describe(normalise(motion, i + j - motion));
      found.set(sequence.id, sequence);
    }
  }
  return [...found.values()].sort(byMotion);
}

/** Every distinct root sequence that exists: 28 in all, common ones first. */
export function allRootSequences(): RootSequence[] {
  const all = new Map<string, RootSequence>();
  for (let a = 0; a < 7; a++) {
    for (let b = a; b < 7; b++) {
      const sequence = describe(normalise(a, b));
      all.set(sequence.id, sequence);
    }
  }
  const common = Object.keys(COMMON_NAMES).map((id) => all.get(id)!);
  const others = [...all.values()].filter((sequence) => !sequence.name).sort(byMotion);
  return [...common, ...others];
}

/**
 * Choose one spelling for each pair of root motions. No motion exceeds a 5th;
 * among what is left, take the least overall drift, then the smaller leaps.
 * The larger (more upward) motion is written first.
 */
export function normalise(a: number, b: number): RootSequence['motion'] {
  let best = { cost: Infinity, motion: [a, b] as RootSequence['motion'] };
  for (const x of spellings(a)) {
    for (const y of spellings(b)) {
      const cost = Math.abs(x + y) * 10 + Math.abs(x) + Math.abs(y);
      if (cost < best.cost) best = { cost, motion: [Math.max(x, y), Math.min(x, y)] };
    }
  }
  return best.motion;
}

const spellings = (interval: number) => {
  const up = pitchClass(interval);
  return [up, up - 7].filter((x) => Math.abs(x) <= 4);
};

const describe = (motion: RootSequence['motion']): RootSequence => {
  const id = motion.map(melodicName).join('');
  return { id, motion, name: COMMON_NAMES[id] ?? null };
};

const byMotion = (x: RootSequence, y: RootSequence) => y.motion[0] - x.motion[0] || y.motion[1] - x.motion[1];
