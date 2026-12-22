/** The list of patterns, and the chips showing which filters are active. */
import { FACET_IDS, type FacetId, type Filters, type Option } from '../filters';
import { contourMarkup } from '../score/contour';
import type { Pattern } from '../theory/patterns';
import { fromMarkup, h, icon } from './dom';
import { LABELS } from './filterLabels';

export interface PatternListActions {
  open: (index: number) => void;
  toggle: (facet: FacetId, value: Option) => void;
  clear: (facet: FacetId) => void;
  clearAll: () => void;
}

export class PatternList {
  readonly elements: HTMLElement[];
  #actions: PatternListActions;
  #items: HTMLLIElement[];
  #chips = h('div', { class: 'active-filters' });
  #empty: HTMLElement;

  constructor(patterns: Pattern[], actions: PatternListActions) {
    this.#actions = actions;
    this.#items = patterns.map((pattern) => {
      const link = h(
        'a',
        {
          class: 'list-item',
          href: `?pattern=${pattern.index}`,
          onclick: (event: MouseEvent) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return; // new tab
            event.preventDefault();
            actions.open(pattern.index);
          },
        },
        patternCode(pattern.name),
        fromMarkup(contourMarkup(pattern)),
      );
      return h('li', {}, link);
    });
    this.#empty = h(
      'div',
      { class: 'empty-list', hidden: true },
      h('p', {}, 'No patterns match all of these filters.'),
      h('button', { type: 'button', class: 'button', onclick: actions.clearAll }, 'Clear filters'),
    );
    this.elements = [this.#chips, this.#empty, h('ul', { class: 'pattern-list' }, ...this.#items)];
  }

  update(visible: Pattern[], filters: Filters) {
    const shown = new Set(visible.map((pattern) => pattern.index));
    this.#items.forEach((item, index) => { item.hidden = !shown.has(index); });
    this.#empty.hidden = visible.length > 0;
    this.#chips.replaceChildren(...this.#activeChips(filters));
  }

  select(index: number) {
    this.#items.forEach((item, i) => {
      const link = item.firstElementChild!;
      if (i === index) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
    this.#items[index]?.scrollIntoView({ block: 'nearest' });
  }

  #activeChips(filters: Filters): HTMLElement[] {
    return FACET_IDS.flatMap((id) => {
      const { selected } = filters[id];
      const { title, option, chip = option } = LABELS[id];
      // A long selection reads better as one chip than as twenty.
      if (selected.size > 4) {
        return [this.#chip(`${title}: ${selected.size} selected`, () => this.#actions.clear(id))];
      }
      return [...selected].map((value) => this.#chip(chip(value), () => this.#actions.toggle(id, value)));
    });
  }

  #chip(label: string, remove: () => void) {
    return h('button', { type: 'button', class: 'chip', title: `Remove ${label}`, onclick: remove }, label, icon('close'));
  }
}

/** A pattern's name, with the verticals set lighter than the melodic model. */
export function patternCode(name: string) {
  const [model, verticals] = name.split(':');
  return h('span', { class: 'code' }, model, h('span', { class: 'code-verticals' }, `:${verticals}`));
}
