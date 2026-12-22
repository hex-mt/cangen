/** Writes a score as a command for a Discord bot that renders LilyPond. */
import { LilyPond, Pitch, SPN, type TonalContext } from 'meantonal';
import type { VoiceId } from './realise';
import { noteValue } from './rhythm';
import type { Score } from './score';
import { writeOut } from './written';

/** Modes as Meantonal numbers them, in fifths from Lydian. */
const MODES = ['lydian', 'major', 'mixolydian', 'dorian', 'minor', 'phrygian', 'locrian'];

/** Where the bot's relative mode starts. */
const MIDDLE_C = SPN.toPitch('C4');

/**
 * The bot reads its music in LilyPond's relative mode, where each note is taken
 * to be the nearest of its name to the last, and the second voice carries on
 * from the end of the first.
 */
export function toDiscordCommand(score: Score): string {
  const upper = voice(score, 'voice1', MIDDLE_C);
  const lower = voice(score, 'voice2', upper.last);
  return ['!lp simple', ...preamble(score), `<< { ${upper.text} } \\\\ { ${lower.text} } >>`].join(' ');
}

/** The key and metre, unless LilyPond would assume them anyway. */
function preamble({ context, meter }: Score): string[] {
  const { count, unit } = meter ?? { count: 4, unit: 4 };
  return [
    ...(context.tonic.chroma === 0 && MODES[context.mode] === 'major' ? [] : [key(context)]),
    ...(count === 4 && unit === 4 ? [] : [`\\time ${count}/${unit}`]),
  ];
}

function key({ tonic, mode }: TonalContext): string {
  return `\\key ${nameOf(Pitch.fromChroma(tonic.chroma, 4))} \\${MODES[mode]}`;
}

/**
 * One voice, and the pitch it ends on, given the pitch before it. As usual in
 * LilyPond, a length holds until it changes.
 */
function voice(score: Score, id: VoiceId, from: Pitch): { text: string; last: Pitch } {
  let last = from;
  let previousLength = '';
  const written = writeOut(score, id).map(({ note, duration, isTied }) => {
    const { dur, dots } = noteValue(duration, score.unit);
    const length = `${dur}${'.'.repeat(dots)}`;
    const shownLength = length === previousLength ? '' : length;
    previousLength = length;
    if (!note) return `r${shownLength}`;

    const name = relativeName(note.pitch, last);
    last = note.pitch;
    return `${name}${shownLength}${isTied ? '~' : ''}`;
  });
  return { text: written.join(' '), last };
}

const nameOf = (pitch: Pitch) => LilyPond.fromPitch(pitch).replace(/[',]/g, '');

/** Up to a fourth either way needs no mark. Beyond that, one for each octave. */
function relativeName(pitch: Pitch, previous: Pitch): string {
  const octaves = Math.floor((previous.stepsTo(pitch) + 3) / 7);
  return nameOf(pitch) + (octaves < 0 ? ',' : "'").repeat(Math.abs(octaves));
}
