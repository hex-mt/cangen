/** Everything about one pattern: score, playback, properties and relations. */
import type { FacetId, Filters, Option } from '../filters';
import { contourMarkup } from '../score/contour';
import { scoreOf } from '../score/score';
import { canElaborate } from '../theory/elaborations';
import { describeMotion, entryName, signed } from '../theory/intervals';
import { jvType, type Pattern, type RelationId } from '../theory/patterns';
import { VOICE_PAIRS } from '../theory/voicePairs';
import { fromMarkup, h, icon } from './dom';
import { patternCode } from './PatternList';
import type { ScorePanel } from './ScorePanel';

export interface DetailActions {
  open: (index: number) => void;
  step: (by: 1 | -1) => void;
  close: () => void;
  toggle: (facet: FacetId, value: Option) => void;
  elaborate: () => void;
}

const RELATIONS: { id: RelationId; label: string; hint: string }[] = [
  { id: 'retrograde', label: 'Retrograde', hint: 'Read backwards' },
  { id: 'noteSwap', label: 'Note swap', hint: 'Voices trade every other note' },
  { id: 'octaveSwap', label: 'Octave swap', hint: 'Alternate notes move by an octave' },
];

export class PatternDetail {
  readonly element: HTMLElement;
  #patterns: Pattern[];
  #actions: DetailActions;
  #scorePanel: ScorePanel;
  #pattern: Pattern | null = null;
  #filterButtons: { button: HTMLElement; facet: FacetId; value: Option }[] = [];

  #title = h('h2', { class: 'pattern-title' });
  #position = h('span', { class: 'pattern-position' });
  #voicePair = h('p', { class: 'voice-pair' });
  #properties = h('dl', { class: 'properties' });
  #relations = h('div', { class: 'relations' });
  #scoreSlot = h('div');
  #elaborate = h('section', { class: 'next-stage' });
  #previous = stepButton('back', 'Previous pattern', () => this.#actions.step(-1));
  #next = stepButton('forward', 'Next pattern', () => this.#actions.step(1));

  constructor(patterns: Pattern[], scorePanel: ScorePanel, actions: DetailActions) {
    this.#patterns = patterns;
    this.#actions = actions;
    this.#scorePanel = scorePanel;
    this.element = h(
      'article',
      { class: 'pattern' },
      h(
        'header',
        { class: 'pattern-header' },
        h('button', { type: 'button', class: 'button back-button', onclick: actions.close }, icon('back'), 'Patterns'),
        this.#title,
        h('div', { class: 'stepper' }, this.#position, this.#previous, this.#next),
      ),
      this.#voicePair,
      this.#scoreSlot,
      this.#elaborate,
      this.#properties,
      h('section', { class: 'related' }, h('h3', {}, 'Related patterns'), this.#relations),
    );
  }

  show(pattern: Pattern) {
    this.#scoreSlot.append(this.#scorePanel.element); // it may be on another stage
    this.#scorePanel.show((context, articulation) => scoreOf(pattern, context, articulation));
    if (pattern === this.#pattern) return;
    this.#pattern = pattern;
    this.#title.replaceChildren(...patternCode(pattern.name).childNodes);

    const pair = VOICE_PAIRS.find(({ id }) => id === pattern.voicePair)!;
    this.#voicePair.replaceChildren(h('strong', {}, pair.label), ` ${pair.detail}`);

    this.#elaborate.replaceChildren(...(canElaborate(pattern)
      ? [
        h('p', {}, 'Fill in or suspend one of this pattern’s melodic intervals.'),
        h('button', { type: 'button', class: 'button button-primary', onclick: this.#actions.elaborate }, 'Elaborate', icon('forward')),
      ]
      : [h('p', {}, 'This pattern has no interval to fill in or suspend.')]));

    this.#filterButtons = [];
    this.#properties.replaceChildren(...this.#propertiesOf(pattern));
    this.#relations.replaceChildren(...RELATIONS.map((relation) => this.#relation(pattern, relation)));
  }

  /** Reflect the current filters and this pattern's place in the list. */
  update(visible: Pattern[], filters: Filters) {
    for (const { button, facet, value } of this.#filterButtons) {
      button.setAttribute('aria-pressed', String(filters[facet].selected.has(value)));
    }
    const place = visible.findIndex((pattern) => pattern === this.#pattern);
    this.#position.textContent = place < 0 ? 'Not in list' : `${place + 1} of ${visible.length}`;
    this.#previous.disabled = visible.length === 0 || place === 0;
    this.#next.disabled = visible.length === 0 || place === visible.length - 1;
  }

  #propertiesOf(pattern: Pattern): HTMLElement[] {
    const type = jvType(pattern.jv);
    return [
      property('Elaborates at', this.#filterButton('jv', pattern.jv, [
        h('sup', {}, String(type)), h('em', {}, 'Jv'), ` = ${signed(pattern.jv)}`,
      ], `${type === 1 ? 'First' : 'Second'} type`)),
      property('Entry intervals', ...pattern.entry.map((interval) =>
        this.#filterButton('entry', interval, [entryName(interval)], describeMotion(interval)))),
      property('Root sequences', ...pattern.rootSequences.map((sequence) => this.#filterButton(
        'root',
        sequence.id,
        [h('b', {}, sequence.id), sequence.name ? ` ${sequence.name}` : ''],
        sequence.motion.map(describeMotion).join(', '),
      ))),
      property('Alias', h('span', { class: 'plain-value' }, pattern.aliasName ? patternCode(pattern.aliasName) : 'None: both intervals of the model are the same')),
    ];
  }

  /** A value that can be tapped to filter by it. */
  #filterButton(facet: FacetId, value: Option, content: (Node | string)[], description: string) {
    const button = h('button', {
      type: 'button',
      class: 'value',
      title: `${description}. Filter by this`,
      onclick: () => this.#actions.toggle(facet, value),
    }, ...content);
    this.#filterButtons.push({ button, facet, value });
    return button;
  }

  #relation(pattern: Pattern, { id, label, hint }: (typeof RELATIONS)[number]): HTMLElement {
    const relation = pattern.relations[id];
    const heading = [h('span', { class: 'relation-label' }, label), h('span', { class: 'relation-hint' }, hint)];
    if (!relation || relation.self) {
      return h(
        'div',
        { class: 'relation is-absent' },
        ...heading,
        h('span', { class: 'relation-none' }, relation ? 'Gives the same pattern' : 'No viable pattern'),
      );
    }
    const target = this.#patterns[relation.index];
    return h(
      'button',
      { type: 'button', class: 'relation', onclick: () => this.#actions.open(target.index) },
      ...heading,
      patternCode(target.name),
      fromMarkup(contourMarkup(target)),
    );
  }
}

const property = (name: string, ...values: Node[]) =>
  h('div', { class: 'property' }, h('dt', {}, name), h('dd', {}, ...values));

const stepButton = (name: 'back' | 'forward', label: string, onclick: () => void) =>
  h('button', { type: 'button', class: 'button icon-button', 'aria-label': label, title: label, onclick }, icon(name));
