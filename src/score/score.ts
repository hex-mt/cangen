/**
 * The score model: what is written, independent of how it is drawn or played.
 * MEI export, playback and the on-screen score all read from this.
 */
import type { Pitch, TonalContext } from 'meantonal';
import { delayOf, type Elaboration, isSuspension } from '../theory/elaborations';
import type { Grid } from '../theory/grids';
import type { ResolvedLevel } from '../theory/levels';
import { type CanonicModel, isStrike, lengthOf, modelOf } from '../theory/model';
import type { Pattern } from '../theory/patterns';
import { pitchAt } from '../theory/pitch';
import { DISPLAY_LENGTH, VOICE_IDS, type VoiceId } from './realise';

/** Onsets and durations are counted in the score's units. */
export interface ScoreNote {
  /** Stable from one score to the next: the voice, and where the note belongs. */
  id: string;
  pitch: Pitch;
  onset: number;
  duration: number;
}

export interface Score {
  title: string;
  context: TonalContext;
  /** The model whose notes are the score's structure. */
  model: CanonicModel;
  /** The note value of one unit: 2 is a half note, 4 a quarter. */
  unit: number;
  /** The nested divisions of a bar, whose product is its length in units. */
  bar: readonly number[];
  /** Null for a pattern that hasn't been given a metre yet. */
  meter: Grid['meter'] | null;
  voices: Record<VoiceId, ScoreNote[]>;
  /** How long the whole extract is, in units. */
  length: number;
  /** Time still to be filled in each voice. */
  rests: Record<VoiceId, { onset: number; duration: number }[]>;
  /** The vertical interval at each onset, from Voice II up to Voice I. */
  figures: { onset: number; interval: number }[];
  /** Notes that aren't written, by the id of the held note they belong to. */
  held: Map<string, string>;
  /** Which of the articulation choices make any difference here. */
  has: { repeats: boolean; suspensions: boolean };
}

/** How notes that stay on one pitch are written and played. */
export interface Articulation {
  /** Join repeated notes into one longer note. */
  holdRepeats: boolean;
  /** Strike a suspended note again on the beat, instead of tying it over. */
  restrikeSuspensions: boolean;
}

export const PLAIN_ARTICULATION: Articulation = { holdRepeats: false, restrikeSuspensions: false };

/**
 * Notes are identified by the time they belong to, counted in structural notes
 * of the pattern: "voice1-0", "voice2-2.5". A suspended note keeps the place
 * it is late for.
 */
export const noteId = (voice: VoiceId, time: number) => `${voice}-${Number(time.toFixed(4))}`;

/** A line before it has pitches: positions in steps, from wherever it starts. */
interface Step {
  id: string;
  position: number;
  onset: number;
  /** A suspended note struck again. It looks like a repeat but isn't one. */
  isRestruck?: boolean;
  /** The same note still sounding, as a suspension. */
  isTied?: boolean;
  /** Not chosen yet, so nothing sounds. */
  isRest?: boolean;
}

/** The pattern alone, note against note, with one statement of its model a bar. */
export function scoreOf(
  pattern: Pattern, context: TonalContext, articulation = PLAIN_ARTICULATION, length = DISPLAY_LENGTH,
): Score {
  return write({
    title: pattern.name, context, model: modelOf(pattern, 1), unit: 2, bar: [2], meter: null,
  }, [], articulation, length);
}

/** One level of elaboration, with everything that ornaments it. */
export function levelScoreOf(
  { grid, result: { model, elaborations } }: ResolvedLevel,
  title: string,
  context: TonalContext,
  articulation = PLAIN_ARTICULATION,
  length = DISPLAY_LENGTH,
): Score {
  return write({
    title, context, model, unit: grid.unit, bar: grid.divisions, meter: grid.meter,
  }, elaborations, articulation, length);
}

/**
 * Write out both voices for a number of structural notes of the pattern. The
 * last is left plain, so that the extract ends at rest.
 */
function write(
  rest: Omit<Score, 'length' | 'voices' | 'rests' | 'figures' | 'held' | 'has'>,
  elaborations: readonly Elaboration[],
  { holdRepeats, restrikeSuspensions }: Articulation,
  length: number,
): Score {
  const { model, context } = rest;
  const lines: Record<VoiceId, Step[]> = {
    voice1: lineOf('voice1', model, elaborations, restrikeSuspensions, length),
    voice2: lineOf('voice2', model, elaborations, restrikeSuspensions, length),
  };
  const isRepeat = (step: Step, index: number, line: Step[]) => {
    const previous = line[index - 1];
    return !!previous && !previous.isRest && !step.isRest && !step.isRestruck
      && step.position === previous.position;
  };
  const has = {
    repeats: VOICE_IDS.some((voice) => lines[voice].some((step, index, line) =>
      !step.isTied && isRepeat(step, index, line))),
    suspensions: !!model.tied?.length || elaborations.some((elaboration) => isSuspension(model, elaboration)),
  };

  const held = new Map<string, string>();
  for (const voice of VOICE_IDS) {
    lines[voice] = lines[voice].filter((step, index, line) => {
      if (!step.isTied && !(holdRepeats && isRepeat(step, index, line))) return true;
      const previous = line[index - 1].id;
      held.set(step.id, held.get(previous) ?? previous);
      return false;
    });
  }

  // Centre the whole extract on the middle line of the staff.
  const positions = VOICE_IDS.flatMap((voice) => lines[voice].filter((step) => !step.isRest).map((step) => step.position));
  const [high, low] = [Math.max(...positions), Math.min(...positions)];
  const offset = Math.floor((high - low) / 2) - high;

  const end = length * model.span;
  const lasting = (voice: VoiceId) => lines[voice].map((step, index, line) =>
    ({ ...step, duration: (line[index + 1]?.onset ?? end) - step.onset }));
  const notes = (voice: VoiceId): ScoreNote[] => lasting(voice)
    .filter(({ isRest }) => !isRest)
    .map(({ id, position, onset, duration }) => ({ id, pitch: pitchAt(position + offset, context), onset, duration }));
  const rests = (voice: VoiceId) => lasting(voice)
    .filter(({ isRest }) => isRest).map(({ onset, duration }) => ({ onset, duration }));

  const stepAt = (voice: VoiceId, time: number) => lines[voice].findLast((step) => step.onset <= time)!;
  const onsets = new Set(VOICE_IDS.flatMap((voice) => lines[voice].map((step) => step.onset)));
  const figures = [...onsets].sort((a, b) => a - b).flatMap((onset) => {
    const [upper, lower] = [stepAt('voice1', onset), stepAt('voice2', onset)];
    return upper.isRest || lower.isRest ? [] : [{ onset, interval: upper.position - lower.position }];
  });

  return {
    ...rest,
    length: end,
    voices: { voice1: notes('voice1'), voice2: notes('voice2') },
    rests: { voice1: rests('voice1'), voice2: rests('voice2') },
    figures,
    held,
    has,
  };
}

/**
 * When the last note begins. It would be the last bar's downbeat, but if that
 * is a suspension the extract waits for it to resolve.
 */
function lastNoteOf(model: CanonicModel, length: number): number {
  const downbeat = (length - 1) * model.span;
  const slot = model.starts.indexOf(downbeat % (model.span * 2));
  return isStrike(model, slot) ? downbeat + lengthOf(model, slot) : downbeat;
}

function lineOf(
  voice: VoiceId,
  model: CanonicModel,
  elaborations: readonly Elaboration[],
  restrikeSuspensions: boolean,
  length: number,
): Step[] {
  const { intervals, starts, span } = model;
  const count = intervals.length;
  const lastNote = lastNoteOf(model, length);
  const id = (time: number) => noteId(voice, time / span);

  // Voice I is half a cycle ahead in the model, and starts at the vertical.
  const ahead = voice === 'voice1' ? count / 2 : 0;
  const timeOf = (index: number) =>
    starts[(index + ahead) % count] + Math.floor((index + ahead) / count) * span * 2 - (ahead ? span : 0);

  const line: Step[] = [];
  let position = voice === 'voice1' ? model.vertical : 0;
  let delay = 0; // the slice begins with both voices in place
  for (let index = 0; timeOf(index) <= lastNote; index++) {
    const slot = (index + ahead) % count;
    const time = timeOf(index);
    if (delay && restrikeSuspensions) {
      const suspended = line[line.length - 1].position;
      line.push({ id: `${id(time)}-restruck`, position: suspended, onset: time, isRestruck: true });
    }
    // A tie runs from the note before, so the slice can't begin with one.
    const isTied = index > 0 && !!model.tied?.includes((slot || count) - 1);
    line.push({
      id: id(time),
      position,
      onset: time + delay,
      isRest: model.rests?.includes(slot),
      isTied: isTied && !restrikeSuspensions,
      isRestruck: isTied && restrikeSuspensions,
    });

    const elaboration = timeOf(index + 1) <= lastNote
      ? elaborations.find((candidate) => candidate.slot === slot) : undefined;
    delay = elaboration ? delayOf(model, elaboration) : 0;
    if (elaboration && !isSuspension(model, elaboration)) {
      const direction = Math.sign(intervals[slot]);
      elaboration.onsets.slice(0, -1).forEach((onset, step) => line.push({
        id: id(time + onset), position: position + direction * (step + 1), onset: time + onset,
      }));
    }
    position += intervals[slot];
  }
  return line;
}
