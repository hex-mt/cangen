import { assert, test } from 'vitest';
import { PATTERNS } from '../src/theory/patterns';
import {
  countOptions, emptyFilters, type FacetId, type Filters, type MatchMode, matches, type Option,
} from '../src/filters';

type Choices = Partial<Record<FacetId, { values: Option[]; mode?: MatchMode }>>;

const select = (choices: Choices) => {
  const filters = emptyFilters();
  for (const [id, { values, mode = 'any' }] of Object.entries(choices)) {
    filters[id as FacetId] = { selected: new Set(values), mode };
  }
  return filters;
};
const names = (filters: Filters) => PATTERNS.filter((p) => matches(p, filters)).map((p) => p.name);

test('nothing selected shows everything', () => {
  assert.strictEqual(names(emptyFilters()).length, 256);
});

test('"any" needs one interval, "only" needs both', () => {
  const any = names(select({ model: { values: [2] } }));
  const only = names(select({ model: { values: [2, -1], mode: 'only' } }));
  assert.ok(any.every((name) => name.includes('U2')));
  assert.ok(only.length > 0 && only.every((name) => /^(U2D1|U2U2|D1D1):/.test(name)));
});

test('voice pairs partition the set', () => {
  const sizes = ['any', 'inner', 'upper'].map((id) => names(select({ voicePair: { values: [id] } })).length);
  assert.deepEqual(sizes, [132, 24, 100]);
});

test('facets combine, and counts predict the result of choosing an option', () => {
  const filters = select({ voicePair: { values: ['any'] }, root: { values: ['U3D4'] } });
  for (const [jv, count] of countOptions(PATTERNS, filters, 'jv')) {
    filters.jv.selected = new Set([jv]);
    assert.strictEqual(names(filters).length, count, `Jv ${jv}`);
    filters.jv.selected = new Set();
  }
});
