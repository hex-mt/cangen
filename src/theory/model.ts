/**
 * Canonic models of any length, laid out in time.
 *
 * A pattern is the shortest kind, with two melodic intervals. Supporting an
 * elaboration splits its intervals and gives a longer model with the same
 * properties, so everything that works on a pattern works on that too.
 *
 * Voice II starts the slice on the first interval, and Voice I half a cycle
 * further on. Intervals half a cycle apart are therefore always heard
 * together, one in each voice: they are partners. The two halves of the cycle
 * share one rhythm.
 */
import type { Grid } from './grids';
import { spanOf } from './grids';
import { isDissonant, isFourth, isPerfectConsonance, melodicName, OCTAVE } from './intervals';
import type { Pattern } from './patterns';
import { isSoundModel } from './transforms';
import type { VoicePair } from './voicePairs';

export interface CanonicModel {
  /** The melodic intervals, cyclical and always even in number. */
  intervals: readonly number[];
  /** When each interval begins, in units from the start of the cycle. */
  starts: readonly number[];
  /** Half a cycle, in units: the distance between the voices, and one bar. */
  span: number;
  /** The first vertical, from Voice II up to Voice I. */
  vertical: number;
  /** Notes tied over to the next, as suspensions. */
  tied?: readonly number[];
  /** Notes still to be chosen. Their positions are placeholders. */
  rests?: readonly number[];
}

export function modelOf({ model, verticals }: Pattern, span: number): CanonicModel {
  return { intervals: model, starts: [0, span], span, vertical: verticals[0] };
}

export const partnerOf = ({ intervals }: CanonicModel, slot: number) =>
  (slot + intervals.length / 2) % intervals.length;

export const nextSlot = ({ intervals }: CanonicModel, slot: number) => (slot + 1) % intervals.length;

/** How long an interval has before the next structural note. */
export const lengthOf = ({ starts, span }: CanonicModel, slot: number) =>
  (starts[slot + 1] ?? span * 2) - starts[slot];

/** Each note's position from the first, and how far the line moves in a cycle. */
export function positionsOf({ intervals }: CanonicModel): { positions: number[]; drift: number } {
  const positions = [0];
  for (const interval of intervals) positions.push(positions[positions.length - 1] + interval);
  return { positions: positions.slice(0, -1), drift: positions[positions.length - 1] };
}

/** A suspension's tie and its resolution can't be touched again. */
export const isLocked = (model: CanonicModel, slot: number) =>
  (model.tied ?? []).some((tied) => tied === slot || nextSlot(model, tied) === slot);

/** Whether an interval's first vertical is a consonance, in both its places. */
export const consonantAt = (model: CanonicModel, slot: number) => {
  const verticals = verticalsOf(model);
  return !isDissonant(verticals[slot]) && !isDissonant(verticals[partnerOf(model, slot)]);
};

/**
 * Whether an interval can be elaborated: it has consonances at both ends, and
 * isn't part of a suspension already.
 */
export const isOpen = (model: CanonicModel, slot: number) =>
  !isLocked(model, slot) && !hasRests(model)
  && consonantAt(model, slot) && consonantAt(model, nextSlot(model, slot));

export const hasRests = ({ rests }: CanonicModel) => !!rests?.length;

/** The moments when a suspension begins, in either voice. */
export const isStrike = (model: CanonicModel, slot: number) =>
  [slot, partnerOf(model, slot)].some((place) =>
    (model.tied ?? []).some((tied) => nextSlot(model, tied) === place));

/** The vertical at the start of each interval. */
export function verticalsOf(model: CanonicModel): number[] {
  const verticals = [model.vertical];
  for (let slot = 0; slot < model.intervals.length - 1; slot++) {
    verticals.push(verticals[slot] + model.intervals[partnerOf(model, slot)] - model.intervals[slot]);
  }
  return verticals;
}

/** The shape of a model at a glance, for tests and debugging: "U2D1D1D1:5,2,2,5". */
export const modelName = (model: CanonicModel) =>
  `${model.intervals.map(melodicName).join('')}:${verticalsOf(model).join(',')}`;

/** The same model counted in finer units. */
export function refine(model: CanonicModel, grid: Grid): CanonicModel {
  const factor = spanOf(grid) / model.span;
  return { ...model, starts: model.starts.map((start) => start * factor), span: model.span * factor };
}

/** Two perfect consonances of the same kind in a row, with both voices moving. */
function makesParallels(before: number, after: number, move1: number, move2: number): boolean {
  if (move1 === 0 || move2 === 0) return false;
  if (!isPerfectConsonance(after) || (after - before) % OCTAVE !== 0) return false;
  // Similar motion, or contrary motion to the compound of the same interval.
  return move1 * move2 > 0 || before * after >= 0;
}

/**
 * Whether the counterpoint holds up: consonances everywhere but at strikes, no
 * parallels, and no melodic sevenths or anything wider than an octave.
 */
export function isSound(model: CanonicModel): boolean {
  const { intervals } = model;
  const verticals = verticalsOf(model);
  const isSilent = (slot: number) =>
    [slot, partnerOf(model, slot)].some((place) => model.rests?.includes(place));

  return intervals.every((interval, slot) => {
    if (isSilent(slot)) return true;
    if (isDissonant(verticals[slot]) && !isStrike(model, slot)) return false;
    const next = nextSlot(model, slot);
    return isSilent(next) || (isSoundModel(interval, 0)
      && !makesParallels(verticals[slot], verticals[next], intervals[partnerOf(model, slot)], interval));
  });
}

/** How many leaps larger than a third carry on in the same direction. */
export const awkwardLeaps = (model: CanonicModel) =>
  model.intervals.filter((interval, slot) => !isSoundModel(interval, model.intervals[nextSlot(model, slot)])).length;

/** Where a longer model can sit in a texture, by the same rules as patterns. */
export function voicePairOfModel(model: CanonicModel): VoicePair {
  const verticals = verticalsOf(model);
  // A fourth in a strike is a suspension's business, not the texture's.
  if (verticals.some((vertical, slot) => isFourth(vertical) && !isStrike(model, slot))) return 'upper';
  const hasDirect = model.intervals.some((interval, slot) =>
    interval * model.intervals[partnerOf(model, slot)] > 0
    && isPerfectConsonance(verticals[nextSlot(model, slot)]));
  return hasDirect ? 'inner' : 'any';
}
