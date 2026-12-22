/** A row (or two) of tabs. The caller draws the panel for whichever is chosen. */
import { h } from './dom';

export interface Tab {
  label: Node | string;
  /** Said after the label: what state the thing is in. */
  status: string;
  tone: 'plain' | 'done' | 'muted';
}

interface TabListOptions {
  /** Names the list, and prefixes the ids that tie tabs to their panel. */
  name: string;
  label: string;
  selected: number;
  /** Tabs to a row. Arrow keys move up and down between rows. */
  columns: number;
  select: (index: number) => void;
}

export const panelAttributes = (name: string, selected: number) => ({
  role: 'tabpanel', id: `${name}-panel`, 'aria-labelledby': `${name}-tab-${selected}`,
});

export function tabList(tabs: Tab[], { name, label, selected, columns, select }: TabListOptions): HTMLElement {
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
  return h(
    'div',
    {
      class: 'tabs',
      role: 'tablist',
      'aria-label': label,
      style: `--columns: ${columns}`,
      onkeydown: (event: KeyboardEvent) => {
        const next = selected + (steps[event.key] ?? NaN);
        if (!(next in tabs)) return;
        event.preventDefault();
        select(next);
      },
    },
    ...tabs.map(({ label: content, status, tone }, index) => h(
      'button',
      {
        type: 'button',
        role: 'tab',
        class: `tab is-${tone}`,
        id: `${name}-tab-${index}`,
        'aria-selected': String(index === selected),
        'aria-controls': `${name}-panel`,
        tabindex: index === selected ? '0' : '-1',
        'data-choice': `${name} ${index}`,
        onclick: () => select(index),
      },
      h('b', {}, content),
      h('span', { class: 'tab-status' }, status),
    )),
  );
}
