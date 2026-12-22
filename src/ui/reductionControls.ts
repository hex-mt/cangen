/**
 * The controls for one suspension's reduction: how far to trim it, then what
 * to put in its strike and gaps.
 */
import { noteValue } from '../score/rhythm';
import {
  delayOf, type Elaboration, type Filling, gapFillingsFor, reduce, strikesFor, trim, trimsFor,
} from '../theory/elaborations';
import type { Grid } from '../theory/grids';
import { describeMotion, ordinalName, signed } from '../theory/intervals';
import type { CanonicModel } from '../theory/model';
import { type GapPlace, gapsIn, isFilled, type Reduction } from '../theory/reductions';
import { h } from './dom';
import { panelAttributes, type Tab, tabList } from './tabs';

interface ReductionContext {
  model: CanonicModel;
  grid: Grid;
  jv: number;
  suspension: Elaboration;
  /** Everything a reduction would have to live with. */
  others: readonly Elaboration[];
  /** What reducing would sweep away, in words. */
  cleared: string[];
  isPossible: boolean;
  /** The part being filled: 0 for the strike, then the gaps. */
  part: number;
  openPart: (part: number) => void;
  choose: (reduced: Elaboration) => void;
  remove: () => void;
}

const GAP_NAMES: Record<GapPlace, string> = { before: 'Gap before', after: 'Gap after', between: 'Gap' };

/** What the voice with the suspension is doing around each gap. */
const OWN_VOICE: Record<GapPlace, string> = {
  before: 'The voice about to be suspended',
  after: 'The voice that has just resolved',
  between: 'The voice about to be suspended',
};
const OTHER_VOICE: Record<GapPlace, string> = {
  before: 'The other voice', after: 'The other voice', between: 'The voice that has just resolved',
};

export function reductionControls(context: ReductionContext): Node[] {
  const { model, suspension, cleared, isPossible, choose, remove } = context;
  const heading = h('h5', {}, 'Reduce');
  const { reduction } = suspension;
  if (!reduction) {
    if (!isPossible) return [heading, h('p', {}, 'This suspension can’t be reduced here, because the notes around it are already part of something else.')];
    return [
      heading,
      h('p', {}, `Cut the suspension down to its essential notes and choose new ones for the rest.${
        cleared.length ? ` This clears ${cleared.join(' and ')}, which overlaps it.` : ''}`),
      h('button', { type: 'button', class: 'button', 'data-choice': 'reduce', onclick: () => choose(reduce(model, suspension)) }, 'Reduce'),
    ];
  }

  const places = gapsIn(model, { slot: suspension.slot, delay: delayOf(model, suspension) }, reduction);
  const part = Math.min(context.part, places.length);
  return [
    heading,
    h('p', {}, isFilled(reduction)
      ? 'Everything is filled in.'
      : 'Rests show what is left to fill in. It happens in both voices.'),
    ...trimSwitches(context, reduction),
    partTabs(context, reduction, places, part),
    part === 0 ? strikeOptions(context, reduction) : gapOptions(context, reduction, places[part - 1], part - 1),
    h('button', { type: 'button', class: 'text-button', onclick: remove }, 'Undo the reduction'),
  ];
}

/* Trimming ---------------------------------------------------------------- */

function trimSwitches({ model, grid, suspension, choose }: ReductionContext, reduction: Reduction): Node[] {
  const lengths = trimsFor(model, suspension, grid);
  const names = { preparation: 'Preparation', resolution: 'Resolution' };
  return (['preparation', 'resolution'] as const)
    .filter((side) => lengths[side].length > 1)
    .map((side) => h(
      'div',
      { class: 'trim' },
      h('span', { id: `trim-${side}` }, names[side]),
      h('div', { class: 'segmented', role: 'radiogroup', 'aria-labelledby': `trim-${side}` }, ...lengths[side].map((length, index) => h(
        'label',
        {},
        h('input', {
          type: 'radio',
          name: `trim-${side}`,
          'data-choice': `trim ${side} ${length}`,
          checked: reduction[side] === length,
          onchange: () => choose(trim(model, suspension, { ...reduction, [side]: length })),
        }),
        h('span', {}, index === lengths[side].length - 1 ? 'Full length' : lengthName(length, grid.unit)),
      ))),
    ));
}

const VALUE_NAMES: Record<number, string> = { 1: 'Whole', 2: 'Half', 4: 'Quarter', 8: '8th', 16: '16th' };

function lengthName(units: number, unit: number): string {
  const { dur, dots } = noteValue(units, unit);
  return dots ? `Dotted ${VALUE_NAMES[dur].toLowerCase()}` : VALUE_NAMES[dur];
}

/* Filling in --------------------------------------------------------------- */

function partTabs(
  { model, suspension, others, openPart }: ReductionContext, reduction: Reduction, places: GapPlace[], part: number,
): HTMLElement {
  const statusOf = (fillings: Filling[], positions: readonly number[] | null) =>
    (positions && fillings.find((filling) => filling.positions.join() === positions.join())?.verticals
      .map(ordinalName).join(' / ')) ?? 'Empty';
  const { strike, gaps } = reduction;
  const tabs: Tab[] = [
    { label: 'Strike', status: statusOf(strike === null ? [] : strikesFor(model, suspension, others), strike === null ? null : [strike]), tone: 'plain' },
    ...places.map((place, index): Tab => ({
      label: GAP_NAMES[place],
      status: statusOf(gaps[index] ? gapFillingsFor(model, suspension, index, others) : [], gaps[index]),
      tone: 'plain',
    })),
  ];
  return tabList(tabs, {
    name: 'part', label: 'Parts to fill in', selected: part, columns: tabs.length, select: openPart,
  });
}

function strikeOptions({ model, suspension, others, choose }: ReductionContext, reduction: Reduction): HTMLElement {
  const strikes = strikesFor(model, suspension, others);
  return h(
    'div',
    panelAttributes('part', 0),
    h('p', {}, 'The note struck against the suspension can be any interval. It moves on as the suspension resolves.'),
    h('div', { class: 'supports' }, ...strikes.map((filling) => {
      const [strike] = filling.positions;
      return optionButton(filling, filling.moves[0], {
        id: `strike ${strike}`,
        isChosen: strike === reduction.strike,
        note: strike === 0 ? 'As it was' : '',
        verticals: true,
        onclick: () => choose({ ...suspension, reduction: { ...reduction, strike } }),
      });
    })),
  );
}

/** A gap is chosen a voice at a time. The first choice brings the easiest second. */
function gapOptions(
  { model, suspension, others, jv, choose }: ReductionContext, reduction: Reduction, place: GapPlace, index: number,
): HTMLElement {
  const fillings = gapFillingsFor(model, suspension, index, others);
  const current = reduction.gaps[index];
  const put = ({ positions }: Filling) => choose({
    ...suspension,
    reduction: {
      ...reduction,
      gaps: reduction.gaps.map((gap, i) => (i === index ? [positions[0], positions[1]] as const : gap)),
    },
  });

  const firsts = new Map<number, Filling>();
  for (const filling of fillings) {
    if (!firsts.has(filling.positions[0])) firsts.set(filling.positions[0], filling);
  }
  const byEffort = [...firsts.values()].sort((a, b) => Math.abs(a.moves[0]) - Math.abs(b.moves[0]));
  const seconds = current ? fillings.filter(({ positions }) => positions[0] === current[0]) : [];

  return h(
    'div',
    panelAttributes('part', index + 1),
    h('p', {}, fillings.length
      ? `A gap takes a fixed consonance at Jv = ${signed(jv)}.`
      : 'Nothing fits here with what’s around it. Try a different strike or length.'),
    ...(fillings.length ? [
      h('p', { class: 'voice-label' }, OWN_VOICE[place]),
      h('div', { class: 'supports' }, ...byEffort.map((filling) => optionButton(filling, filling.moves[0], {
        id: `gap ${index} own ${filling.positions[0]}`,
        isChosen: filling.positions[0] === current?.[0],
        onclick: () => put(filling),
      }))),
    ] : []),
    ...(seconds.length ? [
      h('p', { class: 'voice-label' }, OTHER_VOICE[place]),
      h('div', { class: 'supports' }, ...seconds.map((filling) => optionButton(filling, filling.moves[1], {
        id: `gap ${index} other ${filling.positions[1]}`,
        isChosen: filling.positions[1] === current?.[1],
        note: filling.voicePair === 'upper' ? 'Upper voices only' : '',
        verticals: true,
        onclick: () => put(filling),
      }))),
    ] : []),
  );
}

function optionButton(filling: Filling, move: number, { id, isChosen, note, verticals, onclick }: {
  id: string; isChosen: boolean; note?: string; verticals?: boolean; onclick: () => void;
}): HTMLElement {
  const motion = describeMotion(move);
  return h(
    'button',
    { type: 'button', class: 'support', 'aria-pressed': String(isChosen), 'data-choice': id, onclick },
    h('b', {}, move === 0 ? 'Stay on the note' : motion[0].toUpperCase() + motion.slice(1)),
    verticals ? h('span', {}, filling.verticals.map(ordinalName).join(' / ')) : null,
    note ? h('span', { class: 'support-note' }, note) : null,
  );
}
