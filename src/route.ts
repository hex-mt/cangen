/**
 * What is open, as the URL says it:
 *   ?pattern=150                      a pattern
 *   ?pattern=150&level1=4-4-4         its elaboration stage
 *   ?pattern=58&level1=4-4-4*2.2_4.2&level2=4-4-8
 *
 * Each level is a grid, then its elaborations after asterisks. These are an
 * interval, its onsets, and any supports: "2.2_4.2" fills the second interval
 * with onsets 2 and 4, supported 2 steps up. A reduced suspension has an "r"
 * instead, with its trimmed lengths, its strike, then each gap: "4.6.r2_2_2_3_1".
 * An "x" is unfilled. Anything impossible is ignored.
 */
import type { Elaboration } from './theory/elaborations';
import { type Grid, GRIDS, refinementsOf } from './theory/grids';
import { type Level, resolveLevels } from './theory/levels';
import { PATTERNS } from './theory/patterns';
import type { Reduction } from './theory/reductions';

export interface Route {
  /** Index of the open pattern, or null for the list. */
  pattern: number | null;
  /** Empty unless the elaboration stage is open. */
  levels: Level[];
}

const EVERY_GRID = new Map<string, Grid>(GRIDS.flatMap(refinementsOf).map((grid) => [grid.id, grid]));

export function readRoute(search: string): Route {
  const params = new URLSearchParams(search);
  const value = params.get('pattern') ?? '';
  const pattern = /^\d+$/.test(value) && Number(value) in PATTERNS ? Number(value) : null;
  if (pattern === null) return { pattern, levels: [] };

  const levels: Level[] = [];
  for (let depth = 1; params.has(`level${depth}`); depth++) {
    const [gridId, ...elaborations] = params.get(`level${depth}`)!.split('*');
    const grid = EVERY_GRID.get(gridId);
    if (!grid) break;
    levels.push({ grid, elaborations: elaborations.map(readElaboration) });
  }
  const valid = resolveLevels(PATTERNS[pattern], levels);
  return { pattern, levels: valid.map(({ grid, elaborations }) => ({ grid, elaborations })) };
}

export function writeRoute({ pattern, levels }: Route): string {
  if (pattern === null) return '';
  const params = new URLSearchParams({ pattern: String(pattern) });
  levels.forEach(({ grid, elaborations }, index) =>
    params.set(`level${index + 1}`, [grid.id, ...elaborations.map(writeElaboration)].join('*')));
  return `?${params}`;
}

const numbers = (part: string) => part.split('_').map((number) => (number === '' ? NaN : Number(number)));

function readElaboration(text: string): Elaboration {
  const [slot, onsets = '', extra] = text.split('.');
  const elaboration = { slot: Number(slot) - 1, onsets: numbers(onsets) };
  if (extra === undefined) return elaboration;
  return extra.startsWith('r')
    ? { ...elaboration, reduction: readReduction(extra.slice(1)) }
    : { ...elaboration, support: numbers(extra) };
}

const writeElaboration = ({ slot, onsets, support, reduction }: Elaboration) => [
  slot + 1,
  onsets.join('_'),
  ...(support ? [support.join('_')] : []),
  ...(reduction ? [writeReduction(reduction)] : []),
].join('.');

function readReduction(text: string): Reduction {
  const [preparation, resolution, strike, ...fillings] = text.split('_')
    .map((part) => (part === 'x' ? null : numbers(part)[0]));
  const gaps: Reduction['gaps'] = [];
  for (let index = 0; index < fillings.length; index += 2) {
    const [own, other = NaN] = [fillings[index], fillings[index + 1]];
    gaps.push(own === null || other === null ? null : [own, other]);
  }
  return { preparation: preparation ?? NaN, resolution: resolution ?? NaN, strike: strike ?? null, gaps };
}

const writeReduction = ({ preparation, resolution, strike, gaps }: Reduction) =>
  `r${[preparation, resolution, strike ?? 'x', ...gaps.flatMap((gap): readonly (number | string)[] => gap ?? ['x', 'x'])].join('_')}`;
