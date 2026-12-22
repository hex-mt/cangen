/** Which pairs of voices in a larger texture a pattern can be given to. */
import { isFourth, isPerfectConsonance } from './intervals';
import type { Shape } from './transforms';

export type VoicePair = 'any' | 'inner' | 'upper';

export const VOICE_PAIRS: { id: VoicePair; label: string; detail: string }[] = [
  {
    id: 'any',
    label: 'Any voice pair',
    detail: 'No fourths, and nothing that would trouble the outer voices.',
  },
  {
    id: 'inner',
    label: 'Not ideal as outer voices',
    detail: 'Direct motion to a perfect consonance, or perfect consonances throughout.',
  },
  {
    id: 'upper',
    label: 'Upper voices only',
    detail: 'Contains a fourth, so it needs a lower voice for support.',
  },
];

export function voicePairOf([i, j, k, n]: Shape): VoicePair {
  if (isFourth(k) || isFourth(n)) return 'upper';

  const perfects = [k, n].filter(isPerfectConsonance).length;
  const similarMotion = i * j > 0;
  if (similarMotion && perfects > 0) return 'inner';

  // Perfect consonances throughout are acceptable only when nothing really
  // moves: the model returns to its first note over one unchanging interval.
  const isStatic = i + j === 0 && Math.abs(k) === Math.abs(n);
  if (perfects === 2 && !isStatic) return 'inner';

  return 'any';
}
