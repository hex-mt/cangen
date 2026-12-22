/**
 * Elaborating a pattern, one level at a time: choosing a grid, a rhythm for
 * each interval, and supports for passing notes.
 */
import { valueNames } from '../score/rhythm';
import { levelScoreOf } from '../score/score';
import {
  areCompatible, canPass, canSuspend, type Elaboration, isClearedBy, isSuspension, optionsFor, parallelFrom, reduce,
  type Support, supportsFor, type Suspension, suspensionsIn,
} from '../theory/elaborations';
import type { Grid } from '../theory/grids';
import { describeMotion, melodicName, ordinalName, signed } from '../theory/intervals';
import { canGoDeeper, type Level, nextGrid, refit, regrid, type ResolvedLevel, resolveLevels } from '../theory/levels';
import { isLocked, isOpen, lengthOf, nextSlot, partnerOf, voicePairOfModel } from '../theory/model';
import type { Pattern } from '../theory/patterns';
import { isFilled } from '../theory/reductions';
import { fromMarkup, h, icon } from './dom';
import { patternCode } from './PatternList';
import { reductionControls } from './reductionControls';
import { rhythmShape } from './rhythmShape';
import type { ScorePanel } from './ScorePanel';
import { panelAttributes, type Tab, tabList } from './tabs';

export interface ElaborationActions {
  /** Change the current level. */
  change: (levels: Level[]) => void;
  /** Add a level below. */
  deeper: (levels: Level[]) => void;
  /** Return to an earlier level, discarding those below it. */
  up: (levels: Level[]) => void;
  back: () => void;
}

/** How many rhythms to offer before asking whether to show the rest. */
const FIRST_FEW = 6;
/** More than this is no longer a choice anyone can make. */
const MOST = 48;

const UNIT_NAMES: Record<number, string> = { 4: 'quarters', 8: '8ths', 16: '16ths' };
const VOICE_NAMES: Record<Suspension['voice'], string> = { voice1: 'Voice I', voice2: 'Voice II' };

export class ElaborationStage {
  readonly element: HTMLElement;
  #scorePanel: ScorePanel;
  #actions: ElaborationActions;
  #title = h('h2', { class: 'pattern-title' });
  #chain = h('nav', { class: 'chain', 'aria-label': 'Levels' });
  #intro = h('p', { class: 'elaboration-intro' });
  #scoreSlot = h('div');
  #gridTitle = h('h3', { id: 'grid-title' });
  #grids = h('div', { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'grid-title' });
  #tabs = h('div', { class: 'interval-tabs' });
  #panel = h('div', { class: 'interval-panel' });
  #deeper = h('div', { class: 'deeper' });

  #pattern!: Pattern;
  #levels: ResolvedLevel[] = [];
  /** The interval whose panel is open, and the passing note within it. */
  #slot = 0;
  #note = 0;
  /** The part of a reduction being filled in. */
  #part = 0;
  /** Lists of rhythms that have been opened in full. */
  #expanded = new Set<string>();

  constructor(scorePanel: ScorePanel, actions: ElaborationActions) {
    this.#scorePanel = scorePanel;
    this.#actions = actions;
    this.element = h(
      'article',
      { class: 'elaboration' },
      h(
        'header',
        { class: 'elaboration-header' },
        h('button', { type: 'button', class: 'button', onclick: actions.back }, icon('back'), 'Back to patterns'),
        this.#title,
      ),
      this.#chain,
      this.#intro,
      this.#scoreSlot,
      h('section', { class: 'meters' }, this.#gridTitle, this.#grids),
      h('section', { class: 'intervals' }, h('h3', {}, 'Melodic model'), this.#tabs, this.#panel),
      this.#deeper,
    );
  }

  get #level(): ResolvedLevel {
    return this.#levels[this.#levels.length - 1];
  }

  show(pattern: Pattern, levels: readonly Level[]) {
    const isSameModel = pattern === this.#pattern && levels.length === this.#levels.length;
    this.#pattern = pattern;
    this.#levels = resolveLevels(pattern, levels);
    if (!isSameModel) this.#openFirst();

    this.#scoreSlot.append(this.#scorePanel.element);
    this.#scorePanel.show((context, articulation) =>
      levelScoreOf(this.#level, `${pattern.name}, level ${this.#levels.length}`, context, articulation));
    this.#render();
  }

  /** Start on the first interval that something can be done with. */
  #openFirst() {
    const slots = this.#slotsToOffer();
    this.#slot = slots.find((slot) => this.#stateOf(slot).tone !== 'muted') ?? 0;
    this.#note = 0;
    this.#part = 0;
  }

  /** Draw everything but the score. */
  #render() {
    const level = this.#level;
    const isFirst = this.#levels.length === 1;
    // Rebuilding would drop the focus from the control just used.
    const focused = this.element.contains(document.activeElement)
      ? document.activeElement?.getAttribute('data-choice') : null;

    this.#title.replaceChildren('Elaborate ', patternCode(this.#pattern.name));
    this.#chain.replaceChildren(this.#chainItems());
    this.#intro.textContent = isFirst
      ? 'Choose a metre, then one interval to elaborate. It is elaborated in both voices.'
      : 'Elaborate as many intervals as fit together. Each is elaborated in both voices.';
    this.#gridTitle.textContent = isFirst ? 'Metre' : 'Divide the bar into';
    this.#grids.replaceChildren(...level.grids.map((grid) => this.#gridOption(grid, isFirst)));
    this.#renderIntervals();
    this.#showDeeper();
    this.#scorePanel.mark(level.model, this.#slot);

    if (focused) this.element.querySelector<HTMLElement>(`[data-choice="${focused}"]`)?.focus();
  }

  #open(slot: number) {
    this.#slot = slot;
    this.#note = 0;
    this.#part = 0;
    this.#render();
    this.element.querySelector<HTMLElement>(`[data-choice="interval ${slot}"]`)?.focus();
  }

  /** Put an elaboration on its interval, or clear the interval given null. */
  #choose(slot: number, elaboration: Elaboration | null) {
    const others = this.#level.elaborations.filter((other) => other.slot !== slot);
    this.#actions.change(refit(this.#pattern, [
      ...this.#levels.slice(0, -1),
      { grid: this.#level.grid, elaborations: elaboration ? [elaboration, ...others] : others },
    ]));
  }

  /** When both intervals of a pattern are the same, one stands for both. */
  #slotsToOffer(): number[] {
    const { intervals } = this.#level.model;
    return intervals.length === 2 && intervals[0] === intervals[1] ? [0] : intervals.map((_, slot) => slot);
  }

  /* Levels ---------------------------------------------------------------- */

  #chainItems(): Node {
    return h('ol', {}, ...this.#levels.map((_, index) => {
      const name = `Level ${index + 1}`;
      return h('li', {}, index === this.#levels.length - 1
        ? h('span', { 'aria-current': 'step' }, name)
        : h('button', {
          type: 'button',
          class: 'text-button',
          title: 'Go back up to here',
          onclick: () => this.#actions.up(this.#levels.slice(0, index + 1)),
        }, name));
    }));
  }

  #showDeeper() {
    const level = this.#level;
    this.#deeper.hidden = !canGoDeeper(level);
    if (this.#deeper.hidden) return;
    const next = this.#levels.length + 1;
    this.#deeper.replaceChildren(
      h('p', {}, `What you’ve added becomes part of the model at level ${next}, where it can be elaborated too.`),
      h('button', {
        type: 'button',
        class: 'button button-primary',
        onclick: () => this.#actions.deeper([...this.#levels, { grid: nextGrid(level), elaborations: [] }]),
      }, `Go to level ${next}`, icon('forward')),
    );
  }

  #gridOption(grid: Grid, isFirst: boolean) {
    const { count, unit } = grid.meter;
    return h(
      'label',
      {},
      h('input', {
        type: 'radio',
        name: 'grid',
        'data-choice': `grid ${grid.id}`,
        checked: grid.id === this.#level.grid.id,
        onchange: () => this.#actions.change(regrid(this.#pattern, this.#levels, grid)),
      }),
      h('span', {}, isFirst ? `${count}/${unit} in ${UNIT_NAMES[grid.unit]}` : UNIT_NAMES[grid.unit]),
    );
  }

  /* Intervals ------------------------------------------------------------- */

  #renderIntervals() {
    const { model } = this.#level;
    const slots = this.#slotsToOffer();
    const isLong = slots.length > 2;
    this.#tabs.replaceChildren(
      ...(isLong ? [h('p', {}, 'Intervals in the same column are heard together, so only one of the two can be elaborated.')] : []),
      tabList(slots.map((slot) => ({ label: melodicName(model.intervals[slot]), ...this.#stateOf(slot) })), {
        name: 'interval',
        label: 'Melodic intervals',
        selected: this.#slot,
        // Partners are half a cycle apart, so two rows put them together.
        columns: isLong ? slots.length / 2 : slots.length,
        select: (slot) => this.#open(slot),
      }),
    );

    const interval = model.intervals[this.#slot];
    const attributes = Object.entries(panelAttributes('interval', this.#slot));
    for (const [name, value] of attributes) this.#panel.setAttribute(name, value);
    this.#panel.replaceChildren(
      h(
        'h4',
        { class: 'interval-title' },
        `${melodicName(interval)} `,
        h('span', {}, [
          interval === 0 ? 'same note' : describeMotion(interval),
          ...(isLong ? [`interval ${this.#slot + 1} of ${slots.length}`] : []),
        ].join(', ')),
      ),
      ...this.#slotContent(this.#slot),
    );
  }

  /** What has been done with an interval, or whether anything can be. */
  #stateOf(slot: number): Pick<Tab, 'status' | 'tone'> {
    const { model, grid, carried, elaborations } = this.#level;
    const describe = (elaboration: Elaboration): string => {
      if (elaboration.reduction) return isFilled(elaboration.reduction) ? 'Reduced' : 'To fill in';
      if (isSuspension(model, elaboration)) return 'Suspended';
      return elaboration.support ? 'Supported' : 'Filled';
    };
    const current = elaborations.find((elaboration) => elaboration.slot === slot);
    if (current) return { status: describe(current), tone: 'done' };
    const settled = carried.find((elaboration) => elaboration.slot === slot);
    if (settled) return { status: describe(settled), tone: 'muted' };

    if (isLocked(model, slot)) return { status: model.intervals[slot] === 0 ? 'Tied' : 'Resolves', tone: 'muted' };

    const others = [...carried, ...elaborations];
    const isFree = !others.some((elaboration) => elaboration.slot === partnerOf(model, slot))
      && optionsFor(model, slot, grid, others).length > 0;
    if (!isFree) return { status: '–', tone: 'muted' };
    return { status: canSuspend(model.intervals[slot]) ? 'Suspend' : 'Fill in', tone: 'plain' };
  }

  #slotContent(slot: number): Node[] {
    const { model, carried, elaborations, grid } = this.#level;
    const interval = model.intervals[slot];
    const all = [...carried, ...elaborations];
    const note = (text: string) => [h('p', {}, text)];

    if (isLocked(model, slot)) {
      return note(interval === 0
        ? 'This note is held over as a suspension, so it stays as it is.'
        : 'This is a suspension resolving, so it stays as it is.');
    }
    if (interval === 0) return note('The note doesn’t move, so there is nothing to fill in or delay.');
    if (!canPass(interval) && !canSuspend(interval)) {
      return note('A step has no room for passing notes, and only a descending one can be suspended.');
    }
    const settled = carried.find((elaboration) => elaboration.slot === slot);
    if (settled) {
      return isSuspension(model, settled)
        ? [
          h('div', { class: 'elaboration-choice' }, h('p', {}, 'Suspended at a level above.'), ...this.#suspensionNotes(slot)),
          this.#reductionOf(settled),
        ]
        : note('Filled in at a level above.');
    }

    const partner = partnerOf(model, slot);
    if (all.some((elaboration) => elaboration.slot === partner)) {
      const name = melodicName(model.intervals[partner]);
      return [
        ...note(`Not available while the ${name} heard with it is elaborated.`),
        h('button', { type: 'button', class: 'text-button', onclick: () => this.#open(partner) }, `Go to that ${name}`),
      ];
    }

    if (!isOpen(model, slot)) {
      return note('Not available, because a dissonant strike is heard at one end of it.');
    }

    const others = all.filter((elaboration) => elaboration.slot !== slot);
    const options = optionsFor(model, slot, grid, others);
    const current = elaborations.find((elaboration) => elaboration.slot === slot) ?? null;
    const isPassing = canPass(interval);
    return [
      h(
        'div',
        { class: 'elaboration-choice' },
        h('h5', {}, isPassing ? 'Passing motion' : 'Suspension'),
        ...(isPassing ? this.#parallelNotice(slot, options) : this.#suspensionNotes(slot)),
        ...(options.length ? this.#rhythms(slot, options, current) : [this.#whyNot(slot, others)]),
      ),
      ...(current ? [isPassing
        ? h('div', { class: 'support-choice' }, ...this.#supports(current, others))
        : this.#reductionOf(current)] : []),
    ];
  }

  /** A suspension's reduction, or the offer of one. */
  #reductionOf(suspension: Elaboration): HTMLElement {
    const { model, grid, inherited, elaborations } = this.#level;
    const { slot } = suspension;
    const reduced = suspension.reduction ? suspension : reduce(model, suspension);
    const isInherited = inherited.some((elaboration) => elaboration.slot === slot);
    const own = elaborations.filter((elaboration) => elaboration.slot !== slot);
    const all = [...inherited.filter((elaboration) => elaboration.slot !== slot), ...own];
    const others = all.filter((other) => !isClearedBy(model, reduced, other));
    const cleared = all.filter((other) => isClearedBy(model, reduced, other)).map((other) =>
      `the ${isSuspension(model, other) ? 'suspension' : 'passing motion'} on the ${melodicName(model.intervals[other.slot])} at interval ${other.slot + 1}`);
    const { reduction: _, ...unreduced } = suspension;

    return h('div', { class: 'support-choice' }, ...reductionControls({
      model,
      grid,
      jv: this.#pattern.jv,
      suspension,
      others,
      cleared,
      isPossible: areCompatible(model, [...others, reduced]),
      part: this.#part,
      openPart: (part) => {
        this.#part = part;
        this.#render();
        this.element.querySelector<HTMLElement>(`[data-choice="part ${part}"]`)?.focus();
      },
      choose: (elaboration) => this.#choose(slot, elaboration),
      remove: () => this.#choose(slot, isInherited ? null : unreduced),
    }));
  }

  #whyNot(slot: number, others: readonly Elaboration[]): Node {
    const { model, grid } = this.#level;
    const interval = model.intervals[slot];
    if (canPass(interval) && parallelFrom(model, slot) !== null) return h('p', {}, 'No support avoids them.');
    if (canPass(interval) && Math.abs(interval) > lengthOf(model, slot)) {
      return h('p', {}, `Needs finer notes: there have to be ${Math.abs(interval)} before the next structural note.`);
    }
    return h('p', {}, others.length && optionsFor(model, slot, grid).length
      ? 'No rhythm fits with your other elaborations. A suspension has to resolve before the next passing note in either voice.'
      : 'No rhythm fits here. Finer notes may help.');
  }

  #rhythms(slot: number, options: Elaboration[], current: Elaboration | null): Node[] {
    const { model } = this.#level;
    const id = `${this.#levels.length} ${slot} ${this.#level.grid.id}`;
    const isCurrent = ({ onsets }: Elaboration) => onsets.join() === current?.onsets.join();
    const offered = options.slice(0, MOST);
    const showAll = this.#expanded.has(id) || offered.length <= FIRST_FEW + 1
      || offered.findIndex(isCurrent) >= FIRST_FEW;

    const list = h('div', { class: 'rhythms' }, ...(showAll ? offered : offered.slice(0, FIRST_FEW)).map((option) => h(
      'button',
      {
        type: 'button',
        class: 'rhythm',
        'aria-pressed': String(isCurrent(option)),
        'data-choice': `rhythm ${slot} ${option.onsets.join('-')}`,
        onclick: () => this.#choose(slot, isCurrent(option) ? null : this.#keepSupport(option, current)),
      },
      fromMarkup(rhythmShape(
        model.intervals[slot], option.onsets, lengthOf(model, slot), lengthOf(model, nextSlot(model, slot)),
      )),
      h('span', { class: 'rhythm-values' }, this.#describeRhythm(option)),
    )));
    if (showAll) return [list];
    return [list, h('button', {
      type: 'button',
      class: 'text-button more-rhythms',
      onclick: () => {
        this.#expanded.add(id);
        this.show(this.#pattern, this.#levels);
      },
    }, options.length > MOST ? `Show ${MOST} of ${options.length} rhythms` : `Show all ${options.length} rhythms`)];
  }

  /** A new rhythm keeps its supports if it can, or starts its reduction again. */
  #keepSupport(option: Elaboration, current: Elaboration | null): Elaboration {
    if (current?.reduction) return reduce(this.#level.model, option);
    if (!current?.support) return option;
    const { model, carried, elaborations } = this.#level;
    const kept = { ...option, support: current.support };
    const others = elaborations.filter(({ slot }) => slot !== option.slot);
    return areCompatible(model, [...carried, ...others, kept]) ? kept : option;
  }

  /** Note values up to the arrival. A tilde is a tie, and | a barline. */
  #describeRhythm({ slot, onsets }: Elaboration): string {
    const { model, grid } = this.#level;
    const value = (from: number, to: number) =>
      valueNames(from % model.span, to - from, grid.divisions, grid.unit);
    const start = model.starts[slot];
    const end = start + lengthOf(model, slot);
    const arrival = start + onsets[onsets.length - 1];
    if (arrival === end) {
      return [0, ...onsets.slice(0, -1)]
        .map((onset, index) => value(start + onset, start + onsets[index])).join(' ');
    }
    const resolution = value(arrival, end + lengthOf(model, nextSlot(model, slot)));
    return end % model.span === 0
      ? `${value(start, end)}~|${value(end, arrival)} ${resolution}`
      : `${value(start, arrival)} ${resolution}`;
  }

  /* Suspensions and parallels ---------------------------------------------- */

  #suspensionNotes(slot: number): Node[] {
    const suspensions = suspensionsIn(this.#level.model, slot);
    const weak = suspensions.filter((suspension) => suspension.needsThirdVoice);
    return [
      h('ul', { class: 'suspensions' }, ...suspensions.map(({ voice, name }) =>
        h('li', {}, h('span', { class: voice }, `${VOICE_NAMES[voice]} `), h('b', {}, name)))),
      ...(weak.length ? [h('p', { class: 'notice' }, thirdVoiceNotice(weak, suspensions))] : []),
    ];
  }

  #parallelNotice(slot: number, options: Elaboration[]): Node[] {
    const { model } = this.#level;
    const parallel = parallelFrom(model, slot);
    if (parallel === null) return [];
    const kind = parallel === 4 ? '5ths' : 'octaves';
    const other = melodicName(model.intervals[partnerOf(model, slot)]);
    return [h('p', { class: 'notice' }, `On its own, the last passing step would move in parallel ${kind} with the other voice’s ${other}. ${
      options.length ? 'A support avoids them, so one is included.' : ''}`)];
  }

  /* Supports --------------------------------------------------------------- */

  #supports(current: Elaboration, others: readonly Elaboration[]): Node[] {
    const { model } = this.#level;
    const supports = supportsFor(model, current, others);
    const heading = h('h5', {}, 'Support');
    if (supports.length === 0) {
      return [heading, h('p', {}, 'No fixed consonance here gives the other voice a good line.')];
    }
    const chosen = supports.find(({ positions }) => positions.join() === current.support?.join());
    const partner = model.intervals[partnerOf(model, current.slot)];
    const { support: _, ...unsupported } = current;
    const isOptional = parallelFrom(model, current.slot) === null;
    const count = current.onsets.length - 1;

    return [
      heading,
      h('p', {}, chosen
        ? `The other voice’s ${melodicName(partner)} becomes ${chosen.moves.map(melodicName).join('')}.`
        : `The other voice can move to a fixed consonance at Jv = ${signed(this.#pattern.jv)} instead of holding still.`),
      ...(chosen && count > 1 ? [this.#noteTabs(chosen)] : []),
      this.#supportOptions(current, supports, chosen, chosen ? this.#note : 0),
      ...(chosen && isOptional ? [h('button', {
        type: 'button', class: 'text-button', onclick: () => this.#choose(current.slot, unsupported),
      }, count > 1 ? 'Remove supports' : 'Remove support')] : []),
    ];
  }

  /** One tab for each passing note, showing how the other voice moves under it. */
  #noteTabs(chosen: Support): HTMLElement {
    const notes = chosen.positions.map((_, index): Tab => ({
      label: melodicName(chosen.moves[index]), status: `Note ${index + 1}`, tone: 'plain',
    }));
    return tabList(notes, {
      name: 'note',
      label: 'Passing notes',
      selected: this.#note,
      columns: notes.length,
      select: (index) => {
        this.#note = index;
        this.#render();
        this.element.querySelector<HTMLElement>(`[data-choice="note ${index}"]`)?.focus();
      },
    });
  }

  /**
   * The choices for one passing note, given those before it. Any choice brings
   * the easiest line for the notes that follow.
   */
  #supportOptions(
    current: Elaboration, supports: Support[], chosen: Support | undefined, index: number,
  ): HTMLElement {
    const isReachable = ({ positions }: Support) =>
      positions.slice(0, index).every((position, i) => position === chosen?.positions[i]);
    const best = new Map<number, Support>();
    for (const support of supports.filter(isReachable)) {
      if (!best.has(support.positions[index])) best.set(support.positions[index], support);
    }
    const usual = PAIR_NOTES[voicePairOfModel(this.#level.model)];

    const isTabbed = chosen && chosen.positions.length > 1;
    return h(
      'div',
      { class: 'supports', ...(isTabbed ? panelAttributes('note', index) : {}) },
      ...[...best.values()].map((support) => {
        const isChosen = chosen?.positions[index] === support.positions[index];
        const note = PAIR_NOTES[support.voicePair];
        return h(
          'button',
          {
            type: 'button',
            class: 'support',
            'aria-pressed': String(isChosen),
            'data-choice': `support ${current.slot} ${index} ${support.positions[index]}`,
            onclick: () => this.#choose(current.slot, { ...current, support: support.positions }),
          },
          h('b', {}, support.moves[index] === 0 ? 'Repeat the note' : capitalise(describeMotion(support.moves[index]))),
          h('span', {}, support.verticals[index].map(ordinalName).join(' / ')),
          note !== usual && note ? h('span', { class: 'support-note' }, note) : null,
        );
      }),
    );
  }
}

const PAIR_NOTES = { any: '', inner: 'Not ideal as outer voices', upper: 'Upper voices only' };

const capitalise = (text: string) => text[0].toUpperCase() + text.slice(1);

function thirdVoiceNotice(weak: Suspension[], all: Suspension[]): string {
  const names = [...new Set(weak.map(({ name }) => name))];
  const subject = weak.length === all.length && names.length === 1
    ? `The ${names[0]} in both voices` : `The ${names.join(' and the ')}`;
  return `${subject} ${names.length > 1
    ? 'resolve to perfect intervals, so they need' : 'resolves to a perfect interval, so it needs'} a third voice to be valid.`;
}
