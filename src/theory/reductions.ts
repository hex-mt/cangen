/**
 * Reductions: cutting a suspension down to what is essential, and refilling
 * the rest.
 *
 * What is essential is the suspended voice's three notes (preparation,
 * suspension, resolution) and the verticals at the preparation and the
 * resolution. The outer notes may also be trimmed: the preparation from its
 * start, the resolution from its end. That leaves two kinds of space:
 *
 *   the strike   what the other voice does as the suspension begins
 *   the gaps     whatever the trimming opened up, in both voices
 *
 * A strike can be any interval, since the suspended note is accounted for by
 * its resolution. A gap takes a fixed consonance, which leaves it open to
 * further elaboration.
 *
 * It all happens twice, once in each voice, half a cycle apart.
 */
import {
  type CanonicModel, consonantAt, isLocked, lengthOf, nextSlot, partnerOf, positionsOf,
} from './model';

/** Lengths are in units. Positions are steps from the note that was there. */
export interface Reduction {
  /** How much of the preparation is kept, up to the suspension. */
  preparation: number;
  /** How much of the resolution is kept. */
  resolution: number;
  /** Null until filled. */
  strike: number | null;
  /**
   * The voices' positions in each gap, or null until filled. The voice with
   * the suspension comes first.
   */
  gaps: (readonly [number, number] | null)[];
}

/**
 * Where a gap lies. In a pattern the resolution of one suspension runs into
 * the preparation of the next, so there is only one, between them.
 */
export type GapPlace = 'before' | 'after' | 'between';

/** A suspension by the interval it delays and how late it is. */
interface Suspended {
  slot: number;
  delay: number;
}

/** The space a preparation or resolution could fill if it weren't trimmed. */
export function roomFor(model: CanonicModel, { slot, delay }: Suspended) {
  const region = nextSlot(model, slot);
  const resolution = lengthOf(model, region) - delay;
  return { preparation: isShort(model) ? resolution : lengthOf(model, slot), resolution };
}

const isShort = ({ intervals }: CanonicModel) => intervals.length === 2;

/** The gaps that trimming to these lengths leaves. */
export function gapsIn(
  model: CanonicModel, suspended: Suspended, { preparation, resolution }: Pick<Reduction, 'preparation' | 'resolution'>,
): GapPlace[] {
  const room = roomFor(model, suspended);
  if (isShort(model)) return preparation + resolution < room.resolution ? ['between'] : [];
  return [
    ...(preparation < room.preparation ? ['before' as const] : []),
    ...(resolution < room.resolution ? ['after' as const] : []),
  ];
}

/**
 * How short each outer note may be: as long as the suspension, or half that if
 * the suspension is longer than an eighth note. Untrimmed is always possible.
 */
export function trimmedLengths(room: number, delay: number, unit: number): number[] {
  const isLong = delay * 8 > unit;
  const shorter = [...(isLong && delay % 2 === 0 ? [delay / 2] : []), delay].filter((length) => length < room);
  return [...shorter, room];
}

/** The intervals whose time a reduction takes over, in both voices. */
export function regionsOf(model: CanonicModel, slot: number): number[] {
  const region = nextSlot(model, slot);
  return [...new Set([slot, partnerOf(model, slot), region, partnerOf(model, region)])];
}

export function isReducible(model: CanonicModel, { slot, delay }: Suspended, reduction: Reduction): boolean {
  const room = roomFor(model, { slot, delay });
  const isTrim = (length: number, most: number) =>
    length === most || (length < most && (length === delay || length * 2 === delay));
  const positions = [reduction.strike, ...reduction.gaps.flat()].filter((position) => position !== null);
  return regionsOf(model, slot).every((region) => consonantAt(model, region) && !isLocked(model, region))
    && isTrim(reduction.preparation, room.preparation)
    && isTrim(reduction.resolution, room.resolution)
    && [reduction.preparation, reduction.resolution, ...positions].every(Number.isInteger)
    && reduction.preparation > 0 && reduction.resolution > 0
    && reduction.gaps.length === gapsIn(model, { slot, delay }, reduction).length
    && reduction.gaps.every((gap) => gap === null || gap.length === 2);
}

export const isFilled = ({ strike, gaps }: Reduction) => strike !== null && gaps.every((gap) => gap !== null);

interface Note {
  /** Units from the start of its region. */
  at: number;
  position: number;
  isRest?: boolean;
  isTied?: boolean;
}

/**
 * Write a reduction into the model. The suspension becomes a tied note, and
 * anything unfilled becomes a rest. Also returns where each untouched interval
 * has moved to.
 */
export function applyReduction(
  model: CanonicModel, { slot, delay }: Suspended, reduction: Reduction,
): { model: CanonicModel; newIndex: number[] } {
  const count = model.intervals.length;
  const { positions, drift } = positionsOf(model);
  const region = nextSlot(model, slot);
  const [slotPartner, regionPartner] = [partnerOf(model, slot), partnerOf(model, region)];
  const { preparation, resolution, strike } = reduction;

  const places = gapsIn(model, { slot, delay }, reduction);
  const filling = (place: GapPlace, voice: 0 | 1, base: number): Omit<Note, 'at'> => {
    const gap = reduction.gaps[places.indexOf(place)];
    return { position: base + (gap?.[voice] ?? 0), isRest: !gap };
  };
  const struck = (base: number): Note => ({ at: 0, position: base + (strike ?? 0), isRest: strike === null });

  const notes: Note[][] = positions.map((position) => [{ at: 0, position }]);
  if (isShort(model)) {
    // One region holds the end of one suspension and the start of the other.
    const [own, other] = [positions[slot], positions[region]];
    notes[slot] = [struck(own), { at: delay, position: own }];
    notes[region] = [{ at: 0, position: other + 1 }, { at: delay, position: other }];
    if (places.length) {
      const [from, to] = [delay + resolution, lengthOf(model, slot) - preparation];
      notes[slot].push({ at: from, ...filling('between', 0, own) }, { at: to, position: own });
      notes[region].push({ at: from, ...filling('between', 1, other) }, { at: to, position: other });
    }
  } else {
    const prepared = lengthOf(model, slot) - preparation;
    const before = (voice: 0 | 1, base: number): Note[] => [
      ...(places.includes('before') ? [{ at: 0, ...filling('before', voice, base) }] : []),
      { at: prepared, position: base },
    ];
    const after = (voice: 0 | 1, base: number): Note[] => [
      { at: delay, position: base },
      ...(places.includes('after') ? [{ at: delay + resolution, ...filling('after', voice, base) }] : []),
    ];
    notes[slot] = before(0, positions[slot]);
    notes[slotPartner] = before(1, positions[slotPartner]);
    notes[region] = [{ at: 0, position: positions[region] + 1 }, ...after(0, positions[region])];
    notes[regionPartner] = [struck(positions[regionPartner]), ...after(1, positions[regionPartner])];
  }
  notes[slot][notes[slot].length - 1].isTied = true;
  for (const old of model.tied ?? []) notes[old][notes[old].length - 1].isTied = true;
  for (const old of model.rests ?? []) notes[old][0].isRest = true;

  const newIndex: number[] = [];
  const line = notes.flatMap((list, index) => {
    newIndex.push(notes.slice(0, index).flat().length);
    return list.map((note) => ({ ...note, time: model.starts[index] + note.at }));
  });
  const indicesWhere = (test: (note: Note) => boolean | undefined) =>
    line.flatMap((note, index) => (test(note) ? [index] : []));
  const half = newIndex[count / 2];
  const voiceOffset = model.vertical - (positions[count / 2] - positions[0]);

  return {
    newIndex,
    model: {
      intervals: line.map(({ position }, index) =>
        (line[index + 1]?.position ?? line[0].position + drift) - position),
      starts: line.map(({ time }) => time),
      span: model.span,
      vertical: line[half].position - line[0].position + voiceOffset,
      tied: indicesWhere((note) => note.isTied),
      rests: indicesWhere((note) => note.isRest),
    },
  };
}
