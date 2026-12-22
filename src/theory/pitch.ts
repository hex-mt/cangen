/** Where generic diatonic steps become real pitches, by way of Meantonal. */
import { Pitch, TonalContext } from 'meantonal';

/** Steps from C-1 to the middle line of the treble staff, B4. */
const MIDDLE_LINE = 41;

/**
 * Take a staff position (in steps from the middle line) to the pitch it has in
 * a key. A vector of n whole steps spans n letter names, so the count of steps
 * can stand as the x coordinate, and snapping corrects each note's accidental.
 */
export const pitchAt = (position: number, context: TonalContext): Pitch =>
  new Pitch(MIDDLE_LINE + position, 0).snapTo(context);

/** Modes are numbered in fifths from Lydian = 0; the signature follows. */
export const signatureOf = (context: TonalContext): number =>
  context.tonic.chroma + 1 - context.mode;

const TONICS = {
  major: ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F'],
  minor: ['A', 'E', 'B', 'F#', 'C#', 'G#', 'Eb', 'Bb', 'F', 'C', 'G', 'D'],
};

export interface Key {
  id: string;
  label: string;
  mode: string;
  context: TonalContext;
}

export const KEYS: Key[] = Object.entries(TONICS).flatMap(([mode, tonics]) =>
  tonics.map((tonic) => ({
    id: `${tonic} ${mode}`,
    label: `${tonic.replace('#', '♯').replace('b', '♭')} ${mode}`,
    mode,
    context: TonalContext.fromStrings(tonic, mode),
  })));
