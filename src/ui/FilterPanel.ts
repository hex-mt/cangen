/** The filter controls. Built once, then updated in place. */
import {
  countOptions, FACET_IDS, FACETS, type FacetId, type Filters, type MatchMode, type Option,
} from '../filters';
import { jvType, type Pattern } from '../theory/patterns';
import { allRootSequences } from '../theory/rootSequences';
import { h } from './dom';
import { LABELS } from './filterLabels';

export interface FilterActions {
  toggle: (facet: FacetId, value: Option) => void;
  setSelection: (facet: FacetId, values: Option[]) => void;
  setMode: (facet: FacetId, mode: MatchMode) => void;
}

const ROOT_NAMES = new Map<Option, string | null>(allRootSequences().map(({ id, name }) => [id, name]));

/** A block of options: small cells in a grid, or full-width rows. */
interface Group {
  style: 'grid' | 'grid-seven' | 'grid-wide' | 'rows';
  includes: (option: Option) => boolean;
  nameOf?: (option: Option) => string | null | undefined;
}

const BY_DIRECTION: Group[] = [
  { style: 'grid', includes: (value) => value === 0 },
  { style: 'grid', includes: (value) => Number(value) > 0 },
  { style: 'grid', includes: (value) => Number(value) < 0 },
];

const GROUPS: Record<FacetId, Group[]> = {
  model: BY_DIRECTION,
  voicePair: [{ style: 'rows', includes: () => true }],
  jv: [{ style: 'grid-seven', includes: () => true }],
  entry: BY_DIRECTION,
  root: [
    { style: 'rows', includes: (id) => !!ROOT_NAMES.get(id), nameOf: (id) => ROOT_NAMES.get(id) },
    { style: 'grid-wide', includes: (id) => !ROOT_NAMES.get(id) },
  ],
};

/** One-tap selections offered with a facet. */
const PRESETS: Partial<Record<FacetId, { label: string; values: Option[] }[]>> = {
  jv: [
    { label: 'First type', values: FACETS.jv.options.filter((jv) => jvType(Number(jv)) === 1) },
    { label: 'Second type', values: FACETS.jv.options.filter((jv) => jvType(Number(jv)) === 2) },
  ],
  root: [{ label: 'All common', values: FACETS.root.options.filter((id) => ROOT_NAMES.get(id)) }],
};

/** The parts of a facet that change as filters do. */
interface FacetControls {
  buttons: Map<Option, { button: HTMLButtonElement; count: HTMLElement }>;
  modes: HTMLInputElement[];
  tools: HTMLElement;
}

export class FilterPanel {
  readonly element: HTMLElement;
  #actions: FilterActions;
  #facets = new Map<FacetId, FacetControls>();

  constructor(actions: FilterActions) {
    this.#actions = actions;
    this.element = h('div', { class: 'facets' }, ...FACET_IDS.map((id) => this.#facet(id)));
  }

  update(patterns: Pattern[], filters: Filters) {
    for (const [id, { buttons, modes, tools }] of this.#facets) {
      const { selected, mode } = filters[id];
      const counts = countOptions(patterns, filters, id);
      for (const [option, { button, count }] of buttons) {
        const total = counts.get(option) ?? 0;
        button.setAttribute('aria-pressed', String(selected.has(option)));
        button.classList.toggle('is-empty', total === 0);
        count.textContent = String(total);
        count.setAttribute('aria-label', `${total} patterns`);
      }
      tools.hidden = selected.size === 0;
      for (const input of modes) input.checked = input.value === mode;
    }
  }

  #facet(id: FacetId): HTMLElement {
    const { title, hint, modes } = LABELS[id];
    const { options } = FACETS[id];
    const buttons: FacetControls['buttons'] = new Map();
    const isSelected = (option: Option) =>
      buttons.get(option)?.button.getAttribute('aria-pressed') === 'true';

    const setTo = (values: () => Option[]) => () => this.#actions.setSelection(id, values());
    const tools = h(
      'span',
      { class: 'facet-tools' },
      textButton('Invert', setTo(() => options.filter((option) => !isSelected(option))), 'Select everything except these'),
      textButton('Clear', setTo(() => [])),
    );
    const modeInputs = Object.keys(modes ?? {}).map((mode) => h('input', {
      type: 'radio',
      name: `mode-${id}`,
      value: mode,
      onchange: () => this.#actions.setMode(id, mode as MatchMode),
    }));
    this.#facets.set(id, { buttons, modes: modeInputs, tools });

    const presets = PRESETS[id]?.map(({ label, values }) => textButton(label, setTo(() => values)));
    return h(
      'section',
      { class: 'facet', 'aria-labelledby': `facet-${id}` },
      h('header', { class: 'facet-header' }, h('h3', { id: `facet-${id}` }, title), tools),
      h('p', { class: 'facet-hint' }, hint),
      modes && h(
        'div',
        { class: 'segmented', role: 'radiogroup', 'aria-label': `${title} matching` },
        ...modeInputs.map((input) => h('label', {}, input, h('span', {}, modes[input.value as MatchMode]))),
      ),
      presets && h('div', { class: 'facet-presets' }, ...presets),
      ...GROUPS[id].map(({ style, includes, nameOf }) => h(
        'div',
        { class: `options options-${style}` },
        ...options.filter(includes).map((option) => {
          const count = h('span', { class: 'option-count' });
          const button = this.#optionButton(id, option, count, nameOf?.(option));
          buttons.set(option, { button, count });
          return button;
        }),
      )),
    );
  }

  #optionButton(id: FacetId, option: Option, count: HTMLElement, name?: string | null) {
    const { option: label, describe } = LABELS[id];
    return h(
      'button',
      {
        type: 'button',
        class: 'option',
        title: describe(option),
        onclick: () => this.#actions.toggle(id, option),
      },
      h('span', { class: 'option-label' }, label(option)),
      name ? h('span', { class: 'option-name' }, name) : null,
      count,
    );
  }
}

const textButton = (label: string, onclick: () => void, title?: string) =>
  h('button', { type: 'button', class: 'text-button', onclick, title }, label);
