/**
 * Spins a pattern's four intervals out into two melodies: Voice I, and Voice II
 * from which the verticals are measured. Both sound from the first note, as the
 * pattern is a slice of the sequence, not its beginning.
 */
import type { Pattern } from '../theory/patterns';

/** Notes per voice when showing a pattern: the model and two repeats. */
export const DISPLAY_LENGTH = 6;

export const VOICE_IDS = ['voice1', 'voice2'] as const;
export type VoiceId = (typeof VOICE_IDS)[number];

/** Staff positions for each voice, in steps from the middle line. */
export type Realisation = Record<VoiceId, number[]>;

export function realise({ shape: [i, j, k] }: Pattern, length = DISPLAY_LENGTH): Realisation {
  const voice2 = [0];
  const voice1 = [k];
  for (let t = 1; t < length; t++) {
    voice2.push(voice2[t - 1] + (t % 2 ? i : j));
    voice1.push(voice1[t - 1] + (t % 2 ? j : i));
  }

  const all = [...voice2, ...voice1];
  const high = Math.max(...all);
  const low = Math.min(...all);
  const offset = Math.floor((high - low) / 2) - high;
  const centre = (voice: number[]) => voice.map((position) => position + offset);
  return { voice1: centre(voice1), voice2: centre(voice2) };
}
