/**
 * Filtering. Each facet lists its options and reads the matching values from a
 * pattern. An empty selection places no restriction.
 */
import type { Pattern } from './theory/patterns';
import { allRootSequences } from './theory/rootSequences';
import { VOICE_PAIRS } from './theory/voicePairs';

export type FacetId = 'model' | 'voicePair' | 'jv' | 'entry' | 'root';
export type Option = number | string;

/** "any": at least one of the pattern's values is selected. "only": all are. */
export type MatchMode = 'any' | 'only';

export type Filters = Record<FacetId, { selected: Set<Option>; mode: MatchMode }>;

interface Facet {
  options: Option[];
  valuesOf: (pattern: Pattern) => readonly Option[];
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, n) => from + n * Math.sign(to - from));

export const FACETS: Record<FacetId, Facet> = {
  model: {
    options: [0, 1, 2, 3, 4, 5, 7, -1, -2, -3, -4, -5, -7],
    valuesOf: (pattern) => pattern.model,
  },
  voicePair: {
    options: VOICE_PAIRS.map((pair) => pair.id),
    valuesOf: (pattern) => [pattern.voicePair],
  },
  jv: {
    options: range(0, -13),
    valuesOf: (pattern) => [pattern.jv],
  },
  entry: {
    options: [0, ...range(1, 12), ...range(-1, -12)],
    valuesOf: (pattern) => pattern.entry,
  },
  root: {
    options: allRootSequences().map((sequence) => sequence.id),
    valuesOf: (pattern) => pattern.rootSequences.map((sequence) => sequence.id),
  },
};

export const FACET_IDS = Object.keys(FACETS) as FacetId[];

export const emptyFilters = () => Object.fromEntries(
  FACET_IDS.map((id) => [id, { selected: new Set(), mode: 'any' }]),
) as Filters;

function passesFacet(pattern: Pattern, id: FacetId, { selected, mode }: Filters[FacetId]): boolean {
  if (selected.size === 0) return true;
  const values = FACETS[id].valuesOf(pattern);
  return mode === 'only'
    ? values.every((value) => selected.has(value))
    : values.some((value) => selected.has(value));
}

export const matches = (pattern: Pattern, filters: Filters) =>
  FACET_IDS.every((id) => passesFacet(pattern, id, filters[id]));

/**
 * How many patterns each option of a facet contributes, given every other
 * facet's current selection.
 */
export function countOptions(
  patterns: Pattern[],
  filters: Filters,
  id: FacetId,
): Map<Option, number> {
  const { selected, mode } = filters[id];
  const { options, valuesOf } = FACETS[id];
  const others = FACET_IDS.filter((other) => other !== id);
  const pool = patterns
    .filter((pattern) => others.every((other) => passesFacet(pattern, other, filters[other])))
    .map(valuesOf);

  return new Map(options.map((option) => [
    option,
    pool.filter((values) => values.includes(option)
      && (mode === 'any' || values.every((v) => v === option || selected.has(v)))).length,
  ]));
}
