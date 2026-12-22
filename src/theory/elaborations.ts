/**
 * Elaborations: ways of moving through a model's melodic intervals.
 *
 * An elaboration never changes where a line goes, only when it takes each
 * step. It is encoded as the onset of every step, in grid units from the
 * structural note it leaves. The interval ends after `length` units:
 *
 *   D3 over 4 units, onsets 2,3,4   two passing notes: 2 1 1, then the arrival
 *   D1 over 4 units, onset 6        arrives two units late: a suspension
 *
 * Elaborations go into both voices, so the result is still a canon. Partners
 * are heard together, so only one of a pair can be elaborated. While it moves,
 * the other voice holds, and between two consonances that oblique motion is
 * correct by construction. The single exception is passing motion whose last
 * step runs parallel with a step in the other voice.
 *
 * A passing elaboration can also be supported. The other voice then moves to a
 * new consonance beneath or above each passing note, instead of holding.
 */
import { type Grid, strengthAt } from './grids';
import { isDissonant, isFourth, isPerfectInterval, OCTAVE, simpleSize } from './intervals';
import {
  awkwardLeaps, type CanonicModel, isOpen, isSound, lengthOf, modelOf, nextSlot, partnerOf,
  verticalsOf, voicePairOfModel,
} from './model';
import type { Pattern } from './patterns';
import {
  applyReduction, gapsIn, isReducible, type Reduction, regionsOf, roomFor, trimmedLengths,
} from './reductions';
import { isSoundModel } from './transforms';
import type { VoicePair } from './voicePairs';

export interface Elaboration {
  /** Which of the model's melodic intervals, from 0. */
  slot: number;
  onsets: readonly number[];
  /**
   * Where the other voice goes under each passing note, in steps from the
   * structural note it would otherwise hold.
   */
  support?: readonly number[];
  /** A suspension cut down to its essentials, to be filled again. */
  reduction?: Reduction;
}

/** The interval has room for passing notes. */
export const canPass = (interval: number) => Math.abs(interval) >= 2;

/** Only a descending step can be suspended. */
export const canSuspend = (interval: number) => interval === -1;

/** How late the arrival is, in units: 0 unless this is a suspension. */
export const delayOf = (model: CanonicModel, { slot, onsets }: Elaboration) =>
  Math.max(0, onsets[onsets.length - 1] - lengthOf(model, slot));

export const isSuspension = (model: CanonicModel, elaboration: Elaboration) =>
  delayOf(model, elaboration) > 0;

/** Whether anything at all can be done with a pattern. */
export function canElaborate(pattern: Pattern): boolean {
  const model = modelOf(pattern, 1);
  return model.intervals.some((interval, slot) =>
    canSuspend(interval) || (canPass(interval) && parallelFrom(model, slot) === null));
}

/* Validity ---------------------------------------------------------------- */

/**
 * The perfect consonance (0 or 4) that passing motion would approach in
 * parallel, or null. It happens when the other voice moves by step in the same
 * direction, so the last passing step runs alongside it.
 */
export function parallelFrom(model: CanonicModel, slot: number): number | null {
  const partner = partnerOf(model, slot);
  if (model.intervals[partner] !== Math.sign(model.intervals[slot])) return null;
  const verticals = verticalsOf(model);
  return [nextSlot(model, slot), nextSlot(model, partner)]
    .map((arrival) => simpleSize(verticals[arrival]))
    .find((size) => size === 0 || size === 4) ?? null;
}

/**
 * The proportions a suspension may have, held part to resolution. All are
 * binary or ternary, and multiples such as 4:2 count as the same ratio.
 */
const HELD_RATIOS = [[1, 1], [2, 1], [1, 2], [3, 1]];

const isProportioned = (held: number, resolution: number) =>
  HELD_RATIOS.some(([a, b]) => held * b === resolution * a);

/** Whether a set of elaborations can be applied to a model together. */
export function areCompatible(model: CanonicModel, elaborations: readonly Elaboration[]): boolean {
  const slots = new Set(elaborations.map(({ slot }) => slot));
  if (slots.size < elaborations.length) return false;
  if (elaborations.some(({ slot }) => slots.has(partnerOf(model, slot)))) return false;
  if (!elaborations.every((elaboration) => isWellFormed(model, elaboration))) return false;

  if (reductionsOverlap(model, elaborations)) return false;

  // The rest depends on what supports and reductions have done to the model.
  const supported = applySupports(model, elaborations);
  if (elaborations.some(({ support }) => support)
    && !(isSound(supported.model) && awkwardLeaps(supported.model) <= awkwardLeaps(model))) return false;
  const derived = applyAll(model, elaborations);
  if (elaborations.some(({ reduction }) => reduction) && !isSound(derived.model)) return false;
  return derived.elaborations.every((elaboration) =>
    isWellFormed({ ...derived.model, rests: [] }, elaboration)
    && (!isSuspension(derived.model, elaboration)
      || resolvesInTime(derived.model, elaboration, derived.elaborations)));
}

/** A reduction needs the time around its suspension to itself. */
function reductionsOverlap(model: CanonicModel, elaborations: readonly Elaboration[]): boolean {
  return elaborations.some((reduced) => reduced.reduction
    && elaborations.some((other) => other !== reduced && isClearedBy(model, reduced, other)));
}

/** Whether a reduction sweeps another elaboration away. */
export function isClearedBy(model: CanonicModel, reduced: Elaboration, other: Elaboration): boolean {
  if (!reduced.reduction) return false;
  const regions = regionsOf(model, reduced.slot);
  return regions.includes(other.slot)
    || (isSuspension(model, other) && regions.includes(nextSlot(model, other.slot)));
}

function isWellFormed(model: CanonicModel, elaboration: Elaboration): boolean {
  const { slot, onsets, support, reduction } = elaboration;
  const interval = model.intervals[slot];
  const length = lengthOf(model, slot);
  if (interval === undefined || ![...onsets, ...(support ?? [])].every(Number.isInteger)) return false;

  if (!isOpen(model, slot)) return false;

  if (canSuspend(interval)) {
    return onsets.length === 1 && onsets[0] > length && !support
      && lengthOf(model, nextSlot(model, slot)) > onsets[0] - length
      && (!reduction || isReducible(model, { slot, delay: onsets[0] - length }, reduction));
  }
  return canPass(interval) && !reduction
    && onsets.length === Math.abs(interval)
    && onsets[0] > 0
    && onsets.every((onset, index) => index === 0 || onset > onsets[index - 1])
    && onsets[onsets.length - 1] === length
    && (support ? support.length === onsets.length - 1 : parallelFrom(model, slot) === null);
}

/**
 * A suspension must resolve before anything else moves, and be in proportion
 * with its note of resolution. Once it has, its region is consonant again and
 * passing motion can follow.
 */
function resolvesInTime(model: CanonicModel, suspension: Elaboration, all: readonly Elaboration[]): boolean {
  const held = delayOf(model, suspension);
  const region = nextSlot(model, suspension.slot);
  const firstOnset = (slot: number) => {
    const elaboration = all.find((other) => other.slot === slot);
    return elaboration && !isSuspension(model, elaboration) ? elaboration.onsets[0] : lengthOf(model, slot);
  };
  // The other voice arrives at its own next note while this one resolves.
  if (firstOnset(partnerOf(model, region)) <= held) return false;
  return isProportioned(held, firstOnset(region) - held);
}

/* Going deeper ------------------------------------------------------------ */

/**
 * Turn each supported elaboration into structure. Its passing notes and their
 * supports become notes of a longer model. Everything else is carried over.
 */
export function applySupports(
  model: CanonicModel,
  elaborations: readonly Elaboration[],
): { model: CanonicModel; elaborations: Elaboration[] } {
  const half = model.intervals.length / 2;
  const first: number[] = [];
  const second: number[] = [];
  const starts: number[] = [];
  const newIndex: number[] = [];

  for (let slot = 0; slot < half; slot++) {
    const partner = slot + half;
    newIndex.push(first.length);
    const supported = elaborations.find((elaboration) =>
      elaboration.support && (elaboration.slot === slot || elaboration.slot === partner));
    if (!supported?.support) {
      first.push(model.intervals[slot]);
      second.push(model.intervals[partner]);
      starts.push(model.starts[slot]);
      continue;
    }
    const steps = supported.onsets.map(() => Math.sign(model.intervals[supported.slot]));
    const supports = movesOf(supported.support, model.intervals[partnerOf(model, supported.slot)]);
    first.push(...(supported.slot === slot ? steps : supports));
    second.push(...(supported.slot === slot ? supports : steps));
    starts.push(...[0, ...supported.onsets.slice(0, -1)].map((onset) => model.starts[slot] + onset));
  }

  // Elaborating never touches a tie, so it only moves along.
  const moved = (slot: number) => newIndex[slot % half] + (slot >= half ? first.length : 0);
  return {
    model: {
      ...model,
      intervals: [...first, ...second],
      starts: [...starts, ...starts.map((start) => start + model.span)],
      tied: model.tied?.map(moved),
    },
    elaborations: elaborations.filter(({ support }) => !support).map((elaboration) => ({
      ...elaboration, slot: moved(elaboration.slot),
    })),
  };
}

/** Apply supports, then reductions, leaving only what ornaments the result. */
export function applyAll(
  model: CanonicModel, elaborations: readonly Elaboration[],
): { model: CanonicModel; elaborations: Elaboration[] } {
  let result = applySupports(model, elaborations);
  for (;;) {
    const reduced = result.elaborations.find(({ reduction }) => reduction);
    if (!reduced?.reduction) return result;
    const suspended = { slot: reduced.slot, delay: delayOf(result.model, reduced) };
    const { model: next, newIndex } = applyReduction(result.model, suspended, reduced.reduction);
    result = {
      model: next,
      elaborations: result.elaborations.filter((other) => other !== reduced)
        .map((other) => ({ ...other, slot: newIndex[other.slot] })),
    };
  }
}

/** The melodic intervals that visit each support and end where the line would. */
export const movesOf = (support: readonly number[], interval: number) =>
  [...support, interval].map((position, index) => position - (support[index - 1] ?? 0));

/* Options ----------------------------------------------------------------- */

/**
 * Every way to place the passing notes, those on weaker positions first. Where
 * holding would make parallels, each comes with a support that avoids them.
 */
export function passingOptions(
  model: CanonicModel, slot: number, grid: Grid, others: readonly Elaboration[] = [],
): Elaboration[] {
  const length = lengthOf(model, slot);
  const start = model.starts[slot] % model.span;
  const strength = (onsets: number[]) =>
    onsets.reduce((sum, onset) => sum + strengthAt(grid, start + onset), 0);
  return choose(range(1, length - 1), Math.abs(model.intervals[slot]) - 1)
    .sort((a, b) => strength(a) - strength(b) || compareLate(a, b))
    .flatMap((passing): Elaboration[] => {
      const elaboration = { slot, onsets: [...passing, length] };
      if (parallelFrom(model, slot) === null) {
        return areCompatible(model, [...others, elaboration]) ? [elaboration] : [];
      }
      const [support] = supportsFor(model, elaboration, others);
      return support ? [{ ...elaboration, support: support.positions }] : [];
    });
}

/** On ties, prefer to keep the structural note for longer. */
function compareLate(a: number[], b: number[]): number {
  const index = a.findIndex((onset, i) => onset !== b[i]);
  return index < 0 ? 0 : b[index] - a[index];
}

/** Every well-proportioned delay, those resolving on stronger positions first. */
export function suspensionOptions(
  model: CanonicModel, slot: number, grid: Grid, others: readonly Elaboration[] = [],
): Elaboration[] {
  const length = lengthOf(model, slot);
  const region = nextSlot(model, slot);
  const strength = (delay: number) => strengthAt(grid, (model.starts[region] % model.span) + delay);
  return range(1, lengthOf(model, region) - 1)
    .sort((a, b) => strength(b) - strength(a) || a - b)
    .map((delay) => ({ slot, onsets: [length + delay] }))
    .filter((elaboration) => areCompatible(model, [...others, elaboration]));
}

/** Everything that can be done with one interval, alongside what already is. */
export function optionsFor(
  model: CanonicModel, slot: number, grid: Grid, others: readonly Elaboration[] = [],
): Elaboration[] {
  const interval = model.intervals[slot];
  if (canSuspend(interval)) return suspensionOptions(model, slot, grid, others);
  return canPass(interval) ? passingOptions(model, slot, grid, others) : [];
}

export interface Support {
  positions: number[];
  /** The other voice's new line. */
  moves: number[];
  /**
   * The vertical at each passing note: first when Voice II has the passing
   * notes, then when Voice I does. Each pair adds up to −Jv.
   */
  verticals: [number, number][];
  /** Where the resulting model can sit in a texture. */
  voicePair: VoicePair;
}

const PAIR_ORDER: VoicePair[] = ['any', 'inner', 'upper'];

/**
 * Every way to support a passing elaboration. A support is heard as one
 * interval when Voice II has the passing note, and as another when Voice I
 * does. It must be a consonance both times: a fixed consonance at the index
 * the pattern elaborates at.
 */
export function supportsFor(
  model: CanonicModel, elaboration: Elaboration, others: readonly Elaboration[] = [],
): Support[] {
  const { slot, onsets } = elaboration;
  const partner = partnerOf(model, slot);
  const direction = Math.sign(model.intervals[slot]);
  const verticals = verticalsOf(model);
  const found: Support[] = [];

  const extend = (positions: number[], pairs: [number, number][]) => {
    const index = positions.length;
    const from = positions[index - 1] ?? 0;
    if (index === onsets.length - 1) {
      const candidate = { slot, onsets, support: positions };
      if (!areCompatible(model, [...others, candidate])) return;
      const { model: result } = applySupports(model, [candidate]);
      found.push({
        positions,
        moves: movesOf(positions, model.intervals[partner]),
        verticals: pairs,
        voicePair: voicePairOfModel(result),
      });
      return;
    }
    const passing = direction * (index + 1);
    for (let position = from - OCTAVE; position <= from + OCTAVE; position++) {
      const pair: [number, number] = [
        verticals[slot] + position - passing,
        verticals[partner] - position + passing,
      ];
      const move = position - from;
      const previous = index > 0 ? from - (positions[index - 2] ?? 0) : 0;
      if (pair.some(isDissonant) || !isSoundModel(previous, move)) continue;
      extend([...positions, position], [...pairs, pair]);
    }
  };
  extend([], []);

  const effort = ({ moves }: Support) => moves.reduce((sum, move) => sum + Math.abs(move), 0);
  return found.sort((a, b) =>
    PAIR_ORDER.indexOf(a.voicePair) - PAIR_ORDER.indexOf(b.voicePair) || effort(a) - effort(b));
}

/* Reductions -------------------------------------------------------------- */

/** A suspension cut to its essentials and trimmed to its own length, unfilled. */
export function reduce(model: CanonicModel, suspension: Elaboration): Elaboration {
  const suspended = { slot: suspension.slot, delay: delayOf(model, suspension) };
  const room = roomFor(model, suspended);
  return trim(model, suspension, {
    preparation: Math.min(suspended.delay, room.preparation),
    resolution: Math.min(suspended.delay, room.resolution),
  });
}

/** Trim the outer notes differently. The strike is kept, and the gaps start again. */
export function trim(
  model: CanonicModel, suspension: Elaboration, lengths: Pick<Reduction, 'preparation' | 'resolution'>,
): Elaboration {
  const suspended = { slot: suspension.slot, delay: delayOf(model, suspension) };
  return {
    ...suspension,
    reduction: {
      ...lengths,
      strike: suspension.reduction?.strike ?? null,
      gaps: gapsIn(model, suspended, lengths).map(() => null),
    },
  };
}

/** The lengths the outer notes can be trimmed to. */
export function trimsFor(model: CanonicModel, suspension: Elaboration, grid: Grid) {
  const delay = delayOf(model, suspension);
  const room = roomFor(model, { slot: suspension.slot, delay });
  return {
    preparation: trimmedLengths(room.preparation, delay, grid.unit),
    resolution: trimmedLengths(room.resolution, delay, grid.unit),
  };
}

export interface Filling {
  /** Positions, from the notes that were there: one for a strike, two for a gap. */
  positions: number[];
  /** How each voice gets there from its note before. */
  moves: number[];
  /** The verticals in its two places. They add up to −Jv. */
  verticals: [number, number];
  voicePair: VoicePair;
}

/** Every note the other voice could strike as the suspension begins. */
export function strikesFor(
  model: CanonicModel, reduced: Elaboration, others: readonly Elaboration[] = [],
): Filling[] {
  const partner = partnerOf(model, reduced.slot);
  const region = nextSlot(model, partner);
  const verticals = verticalsOf(model);
  // Before resolving, the suspended voice is a step higher than it will be.
  const [inVoice1, inVoice2] = [verticals[nextSlot(model, reduced.slot)] - 1, verticals[region] + 1];
  const approach = model.intervals[partner];
  return MOVES
    .map((move): Filling => {
      const strike = move - approach;
      return {
        positions: [strike],
        moves: [move],
        verticals: [inVoice1 + strike, inVoice2 - strike],
        voicePair: 'any',
      };
    })
    .filter(({ positions: [strike] }) => areCompatible(model, [
      ...others, { ...reduced, reduction: { ...reduced.reduction!, strike } },
    ]))
    .sort((a, b) => Math.abs(a.moves[0]) - Math.abs(b.moves[0]));
}

/** Every fixed consonance that could fill a gap, easiest lines first. */
export function gapFillingsFor(
  model: CanonicModel, reduced: Elaboration, gap: number, others: readonly Elaboration[] = [],
): Filling[] {
  const reduction = reduced.reduction!;
  const filled = (filling: readonly [number, number]): Elaboration => ({
    ...reduced, reduction: { ...reduction, gaps: reduction.gaps.map((old, index) => (index === gap ? filling : old)) },
  });
  // Find the gap in the reduced model, to see what surrounds it.
  const empty = applyAll(model, [{ ...reduced, reduction: { ...reduction, gaps: reduction.gaps.map(() => null) } }]);
  const place = gapsIn(model, { slot: reduced.slot, delay: delayOf(model, reduced) }, reduction)[gap];
  const start = model.starts[place === 'after' ? nextSlot(model, reduced.slot) : reduced.slot]
    + (place === 'before' ? 0 : delayOf(model, reduced) + reduction.resolution);
  const own = empty.model.starts.indexOf(start);
  const other = partnerOf(empty.model, own);
  const verticals = verticalsOf(empty.model);
  const before = (slot: number) => empty.model.intervals[(slot || empty.model.intervals.length) - 1];

  return MOVES.flatMap((ownMove) => MOVES.map((otherMove): Filling => {
    const positions = [ownMove - before(own), otherMove - before(other)];
    const change = positions[1] - positions[0];
    return {
      positions,
      moves: [ownMove, otherMove],
      verticals: [verticals[own] + change, verticals[other] - change],
      voicePair: 'any',
    };
  }))
    .filter((filling) => !filling.verticals.some(isDissonant)
      && areCompatible(model, [...others, filled(filling.positions as [number, number])]))
    .map((filling) => ({ ...filling, voicePair: filling.verticals.some(isFourth) ? 'upper' as const : 'any' as const }))
    .sort((a, b) => PAIR_ORDER.indexOf(a.voicePair) - PAIR_ORDER.indexOf(b.voicePair)
      || Math.abs(a.moves[0]) + Math.abs(a.moves[1]) - Math.abs(b.moves[0]) - Math.abs(b.moves[1]));
}

/** Melodic intervals up to an octave, without sevenths. */
const MOVES = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 7, -7];

/* Suspensions ------------------------------------------------------------- */

export interface Suspension {
  voice: 'voice1' | 'voice2';
  /** In conventional numbering, e.g. "7–6". */
  name: string;
  /**
   * Suspensions into imperfect consonances stand by themselves. Those into
   * perfect intervals need a third voice to be valid.
   */
  needsThirdVoice: boolean;
}

/**
 * The two suspensions made by delaying one descending step. The voices take
 * turns with each interval, so the same delay gives one suspension in each.
 */
export function suspensionsIn(model: CanonicModel, slot: number): Suspension[] {
  const verticals = verticalsOf(model);
  return [
    suspension('voice1', verticals[nextSlot(model, partnerOf(model, slot))]),
    suspension('voice2', verticals[nextSlot(model, slot)]),
  ];
}

function suspension(voice: Suspension['voice'], resolution: number): Suspension {
  // A suspended voice is still one step above the note it resolves to.
  const suspended = resolution + (voice === 'voice1' ? 1 : -1);
  const needsThirdVoice = isPerfectInterval(resolution);
  // Name compounds by their simple form, but keep 9–8 apart from 2–1.
  const isOctave = resolution !== 0 && simpleSize(resolution) === 0;
  const to = isOctave ? OCTAVE : simpleSize(resolution);
  const from = to + Math.sign(Math.abs(suspended) - Math.abs(resolution));
  return { voice, name: `${from + 1}–${to + 1}`, needsThirdVoice };
}

/* Helpers ----------------------------------------------------------------- */

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);

/** Every ascending selection of `size` items. */
function choose(items: number[], size: number): number[][] {
  if (size === 0) return [[]];
  return items.flatMap((item, index) =>
    choose(items.slice(index + 1), size - 1).map((rest) => [item, ...rest]));
}
