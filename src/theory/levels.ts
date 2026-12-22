/**
 * Levels of elaboration, from a pattern downwards.
 *
 * At each level some intervals are elaborated. Supported elaborations then
 * become the structure of the next level, and unsupported ones are carried
 * down as they are.
 */
import { applyAll, areCompatible, type Elaboration, isClearedBy, optionsFor } from './elaborations';
import { type Grid, GRIDS, refinementsOf, spanOf } from './grids';
import { type CanonicModel, hasRests, lengthOf, modelOf, refine } from './model';
import type { Pattern } from './patterns';

/** What has been chosen at one level. */
export interface Level {
  grid: Grid;
  elaborations: Elaboration[];
}

/** A level worked out in full. */
export interface ResolvedLevel extends Level {
  model: CanonicModel;
  /** Ornaments from the levels above, as they arrive here. */
  inherited: Elaboration[];
  /** Those of them that no reduction here has swept away. */
  carried: Elaboration[];
  /** The grids to choose from. */
  grids: Grid[];
  /** The model below this one, with everything still ornamenting it. */
  result: { model: CanonicModel; elaborations: Elaboration[] };
}

/** Supports and reductions give a new model, once nothing is left to fill. */
export const canGoDeeper = ({ elaborations, result }: ResolvedLevel) =>
  elaborations.some(({ support, reduction }) => support || reduction) && !hasRests(result.model);

/** What remains of the levels above, given what is done here. */
export const carriedPast = (
  model: CanonicModel, inherited: readonly Elaboration[], elaborations: readonly Elaboration[],
) => inherited.filter((old) => !elaborations.some((elaboration) =>
  elaboration.reduction && (elaboration.slot === old.slot || isClearedBy(model, elaboration, old))));

/**
 * Work through the levels in order. Anything that isn't possible is dropped,
 * along with every level below it.
 */
export function resolveLevels(pattern: Pattern, levels: readonly Level[]): ResolvedLevel[] {
  const resolved: ResolvedLevel[] = [];
  for (const { grid, elaborations } of levels) {
    const above = resolved[resolved.length - 1];
    if (above && !canGoDeeper(above)) break;
    const grids = above ? refinementsOf(above.grid) : GRIDS;
    if (!grids.some(({ id }) => id === grid.id)) break;

    const { model, inherited } = above
      ? carryDown(above, grid) : { model: modelOf(pattern, spanOf(grid)), inherited: [] };
    const kept = compatibleAmong(model, inherited, elaborations);
    const carried = carriedPast(model, inherited, kept);
    resolved.push({
      grid, grids, model, inherited, carried, elaborations: kept, result: applyAll(model, [...carried, ...kept]),
    });
    if (kept.length < elaborations.length) break;
  }
  return resolved;
}

/**
 * As many of these as work together. They are judged as a set first, since one
 * can depend on another: a suspension may only be in proportion because of the
 * passing note that follows its resolution.
 */
function compatibleAmong(
  model: CanonicModel, inherited: readonly Elaboration[], elaborations: readonly Elaboration[],
): Elaboration[] {
  const works = (set: readonly Elaboration[]) =>
    areCompatible(model, [...carriedPast(model, inherited, set), ...set]);
  if (works(elaborations)) return [...elaborations];
  const kept: Elaboration[] = [];
  for (const elaboration of elaborations) {
    if (works([...kept, elaboration])) kept.push(elaboration);
  }
  return kept;
}

/** Express what a level leaves behind in the units of the next. */
function carryDown({ grid: from, result }: ResolvedLevel, grid: Grid) {
  const factor = spanOf(grid) / spanOf(from);
  return {
    model: refine(result.model, grid),
    inherited: result.elaborations.map((elaboration) =>
      ({ ...elaboration, onsets: elaboration.onsets.map((onset) => onset * factor) })),
  };
}

/**
 * Move the last level to another grid, keeping each elaboration as it is where
 * the new units allow.
 */
export function regrid(pattern: Pattern, levels: readonly Level[], grid: Grid): Level[] {
  const last = levels[levels.length - 1];
  const factor = spanOf(grid) / spanOf(last.grid);
  const elaborations = last.elaborations.map((elaboration): Elaboration => ({
    ...elaboration,
    onsets: elaboration.onsets.map((onset) => onset * factor),
    ...(elaboration.reduction && {
      reduction: {
        ...elaboration.reduction,
        preparation: elaboration.reduction.preparation * factor,
        resolution: elaboration.reduction.resolution * factor,
      },
    }),
  }));
  return refit(pattern, [...levels.slice(0, -1), { grid, elaborations }]);
}

/**
 * Make the last level's elaborations work together after a change, the first
 * taking priority. One that no longer fits gets the nearest rhythm that does,
 * and is dropped only if there is none.
 */
export function refit(pattern: Pattern, levels: readonly Level[]): Level[] {
  const above = levels.slice(0, -1);
  const { grid, elaborations } = levels[levels.length - 1];
  const inOrder = (list: Elaboration[]) => [...list].sort((a, b) => a.slot - b.slot);
  const { model, inherited } = resolveLevels(pattern, [...above, { grid, elaborations: [] }])[above.length];
  const past = (set: readonly Elaboration[]) => carriedPast(model, inherited, set);
  if (areCompatible(model, [...past(elaborations), ...elaborations])) return [...above, { grid, elaborations: inOrder(elaborations) }];

  const kept: Elaboration[] = [];
  for (const elaboration of elaborations) {
    const others = [...past(kept), ...kept];
    const fits = (candidate: Elaboration) =>
      areCompatible(model, [...past([...kept, candidate]), ...kept, candidate]);
    const distance = ({ onsets }: Elaboration) => onsets.reduce(
      (sum, onset, index) => sum + Math.abs(onset - (elaboration.onsets[index] ?? 0)), 0);
    const nearest = [
      elaboration,
      ...optionsFor(model, elaboration.slot, grid, others)
        .sort((a, b) => distance(a) - distance(b))
        .flatMap((option) => (elaboration.support ? [{ ...option, support: elaboration.support }, option] : [option])),
    ].find(fits);
    if (nearest) kept.push(nearest);
  }
  return [...above, { grid, elaborations: inOrder(kept) }];
}

/** The coarsest grid with room in every interval to combine elaborations. */
export function nextGrid({ grid, result: { model } }: ResolvedLevel): Grid {
  const shortest = Math.min(...model.intervals.map((_, slot) => lengthOf(model, slot)));
  const grids = refinementsOf(grid);
  return grids.find((finer) => (shortest * spanOf(finer)) / spanOf(grid) >= 4) ?? grids[grids.length - 1];
}
