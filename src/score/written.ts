/** Turns a score's notes into the notes and rests that get written down. */
import type { VoiceId } from './realise';
import { spell } from './rhythm';
import type { Score, ScoreNote } from './score';

/** Added to a note's id for the notes tied on to it. */
export const TIED = '-tied-';

/** All or part of a score note, within one bar. */
export interface Written {
  id: string;
  /** Null for a rest. */
  note: ScoreNote | null;
  /** Whether it is tied to the next. */
  isTied: boolean;
  bar: number;
  /** Units from the start of the bar. */
  onset: number;
  duration: number;
}

export const barLengthOf = ({ bar }: Score) => bar.reduce((product, division) => product * division, 1);

/** One voice, cut at the barlines and then into written values. */
export function writeOut(score: Score, voice: VoiceId): Written[] {
  return [
    ...score.voices[voice].flatMap((note) => cut(note, note, score)),
    ...score.rests[voice].flatMap((rest) => cut(rest, null, score)),
  ].sort((a, b) => a.bar - b.bar || a.onset - b.onset);
}

function cut(
  { onset, duration }: { onset: number; duration: number }, note: ScoreNote | null, score: Score,
): Written[] {
  const barLength = barLengthOf(score);
  const pieces: Pick<Written, 'bar' | 'onset' | 'duration'>[] = [];
  const end = onset + duration;
  for (let from = onset; from < end;) {
    const bar = Math.floor(from / barLength);
    const to = Math.min(end, (bar + 1) * barLength);
    pieces.push(...spell(from - bar * barLength, to - from, score.bar).map((piece) => ({ ...piece, bar })));
    from = to;
  }
  return pieces.map((piece, index) => ({
    ...piece,
    note,
    id: note ? `${note.id}${index ? `${TIED}${index}` : ''}` : '',
    isTied: note !== null && index < pieces.length - 1,
  }));
}
