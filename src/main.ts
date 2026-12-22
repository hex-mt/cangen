/** Holds the app's state and connects the parts of the interface. */
import '@fontsource-variable/figtree/index.css';
import './styles/tokens.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/score.css';
import { emptyFilters, type FacetId, type MatchMode, matches, type Option } from './filters';
import { readRoute, type Route, writeRoute } from './route';
import { DEFAULT_GRID } from './theory/grids';
import type { Level } from './theory/levels';
import { PATTERNS } from './theory/patterns';
import { confirm } from './ui/confirm';
import { ElaborationStage } from './ui/ElaborationStage';
import { FilterPanel } from './ui/FilterPanel';
import { PatternDetail } from './ui/PatternDetail';
import { PatternList } from './ui/PatternList';
import { ScorePanel } from './ui/ScorePanel';
import { setUpTheme } from './ui/theme';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const filterSheet = $('filters');
const guide = $<HTMLDialogElement>('guide');
const clearButtons = document.querySelectorAll<HTMLElement>('[data-clear-all]');
// These match layout.css.
const wideScreen = matchMedia('(min-width: 1100px)');
const sharedView = matchMedia('(min-width: 760px)');

const state = {
  filters: emptyFilters(),
  visible: PATTERNS,
  current: 0, // index of the open pattern
  depth: 0, // how many levels of elaboration are open
};

/* Actions ----------------------------------------------------------------- */

function toggle(facet: FacetId, value: Option) {
  const { selected } = state.filters[facet];
  if (!selected.delete(value)) selected.add(value);
  refresh();
}

function setSelection(facet: FacetId, values: Option[]) {
  state.filters[facet].selected = new Set(values);
  refresh();
}

function setMode(facet: FacetId, mode: MatchMode) {
  state.filters[facet].mode = mode;
  refresh();
}

function clearAll() {
  state.filters = emptyFilters();
  refresh();
}

function navigate(route: Route, { replace = false } = {}) {
  const url = location.pathname + writeRoute(route);
  if (url !== location.pathname + location.search) {
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  }
  showFromUrl();
}

const open = (index: number) => navigate({ pattern: index, levels: [] });
const close = () => navigate({ pattern: null, levels: [] });

const elaborate = () =>
  navigate({ pattern: state.current, levels: [{ grid: DEFAULT_GRID, elaborations: [] }] });

const openLevels = (levels: Level[], options?: { replace: boolean }) =>
  navigate({ pattern: state.current, levels }, options);

/** Go back up to an earlier level, first checking that what's below can go. */
async function goUp(levels: Level[]) {
  const below = readRoute(location.search).levels.slice(levels.length);
  const agreed = !hasElaborations(below) || await confirm({
    title: 'Go back up?',
    detail: 'This throws away your elaborations below that level.',
    confirm: 'Discard and go up',
    cancel: 'Stay here',
  });
  if (agreed) openLevels(levels);
}

/** Return to choosing a pattern, first checking that any elaborations can go. */
async function leaveElaboration() {
  const agreed = !hasElaborations(readRoute(location.search).levels) || await confirm({
    title: 'Go back to the patterns?',
    detail: `This throws away everything you’ve done with ${PATTERNS[state.current].name}.`,
    confirm: 'Discard and go back',
    cancel: 'Keep elaborating',
  });
  if (!agreed) return;
  // Where the list and pattern share the view, keep the pattern open.
  if (sharedView.matches) open(state.current);
  else close();
}

const hasElaborations = (levels: Level[]) => levels.some(({ elaborations }) => elaborations.length > 0);

/** Move through the listed patterns. From outside them, start at the first. */
function step(by: 1 | -1) {
  const place = state.visible.indexOf(PATTERNS[state.current]);
  const next = place < 0 ? state.visible[0] : state.visible[place + by];
  if (next) open(next.index);
}

function openRandom() {
  const others = state.visible.filter((pattern) => pattern.index !== state.current);
  const pool = others.length ? others : state.visible;
  if (pool.length) open(pool[Math.floor(Math.random() * pool.length)].index);
}

/* Views -------------------------------------------------------------------- */

const panel = new FilterPanel({ toggle, setSelection, setMode });
const list = new PatternList(PATTERNS, {
  open, toggle, clearAll, clear: (facet) => setSelection(facet, []),
});
const scorePanel = new ScorePanel();
const detail = new PatternDetail(PATTERNS, scorePanel, { open, step, close, toggle, elaborate });
const elaborationStage = new ElaborationStage(scorePanel, {
  // Trying out rhythms shouldn't fill the browser's history.
  change: (levels) => openLevels(levels, { replace: true }),
  deeper: (levels) => openLevels(levels),
  up: goUp,
  back: leaveElaboration,
});

$('filter-options').append(panel.element);
$('list-body').append(...list.elements);
$('pattern-pane').append(detail.element);
$('elaboration-pane').append(elaborationStage.element);

function refresh() {
  const { filters } = state;
  state.visible = PATTERNS.filter((pattern) => matches(pattern, filters));
  const total = state.visible.length;
  const active = Object.values(filters).reduce((sum, { selected }) => sum + selected.size, 0);

  panel.update(PATTERNS, filters);
  list.update(state.visible, filters);
  detail.update(state.visible, filters);

  const noun = total === 1 ? 'pattern' : 'patterns';
  $('pattern-count').textContent = `${total} ${noun}`;
  $('show-patterns').textContent = `Show ${total} ${noun}`;
  $('open-filters').textContent = active ? `Filters (${active})` : 'Filters';
  $<HTMLButtonElement>('random').disabled = total === 0;
  for (const button of clearButtons) button.hidden = active === 0;
}

/** Which pane is showing. On wide screens the list and pattern share the view. */
type View = 'list' | 'pattern' | 'elaboration';

function showFromUrl() {
  const { pattern: index, levels } = readRoute(location.search);
  const isElaborating = levels.length > 0;
  const view: View = isElaborating ? 'elaboration' : index === null ? 'list' : 'pattern';
  const isNewView = document.body.dataset.view !== view || levels.length !== state.depth;
  state.depth = levels.length;
  document.body.dataset.view = view;

  state.current = index ?? state.current;
  const pattern = PATTERNS[state.current];
  list.select(state.current);
  $('elaboration-pane').classList.toggle('is-open', isElaborating);
  if (isElaborating) {
    elaborationStage.show(pattern, levels);
  } else {
    detail.show(pattern);
    detail.update(state.visible, state.filters);
  }
  if (isNewView) $(view === 'elaboration' ? 'elaboration-pane' : 'pattern-pane').scrollTop = 0;
  updateInert();

  const title = '2×2 Canonic Sequences';
  document.title = index === null ? title : `${isElaborating ? 'Elaborating ' : ''}${pattern.name} – ${title}`;
}

/* Filter sheet, for screens too narrow to show the filters beside the list -- */

function setSheet(isOpen: boolean) {
  const wasOpen = document.body.classList.contains('filters-open');
  document.body.classList.toggle('filters-open', isOpen);
  updateInert();
  if (isOpen && !wideScreen.matches) $('close-filters').focus();
  else if (wasOpen) $('open-filters').focus();
}

/** Keep the keyboard out of whatever is covered. */
function updateInert() {
  const underSheet = document.body.classList.contains('filters-open') && !wideScreen.matches;
  const underStage = document.body.dataset.view === 'elaboration';
  $('header').inert = underSheet;
  for (const id of ['list-pane', 'pattern-pane']) $(id).inert = underSheet || underStage;
  filterSheet.inert = underStage || (!underSheet && !wideScreen.matches);
}

$('open-filters').addEventListener('click', () => setSheet(true));
for (const id of ['close-filters', 'show-patterns', 'filters-backdrop']) {
  $(id).addEventListener('click', () => setSheet(false));
}
wideScreen.addEventListener('change', () => setSheet(false));

/* Everything else ---------------------------------------------------------- */

for (const button of clearButtons) {
  button.addEventListener('click', clearAll);
}
$('random').addEventListener('click', openRandom);
$('open-guide').addEventListener('click', () => guide.showModal());
guide.addEventListener('click', (event) => {
  if (event.target === guide) guide.close(); // the backdrop
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setSheet(false);
  const isBusy = document.querySelector('dialog[open]') !== null || document.body.classList.contains('filters-open')
    || event.metaKey || event.ctrlKey || event.altKey || (event.target as Element).matches('input, select');
  if (isBusy) return;
  if (event.key === 'p') scorePanel.togglePlay();
  if (document.body.dataset.view === 'elaboration') return;
  if (event.key === 'ArrowLeft') step(-1);
  if (event.key === 'ArrowRight') step(1);
});

window.addEventListener('popstate', showFromUrl);
setUpTheme($('toggle-theme'));
setSheet(false);
showFromUrl();
refresh();
