/**
 * Rhythmic grids: how a bar is divided.
 *
 * Divisions are nested, from large to small, so 6/8 and 3/4 are different
 * metres with the same number of units. In a pattern, one structural note
 * fills one bar. Deeper models have several to the bar.
 */
export interface Grid {
  id: string;
  divisions: readonly number[];
  /** The note value of one unit: 4 is a quarter note, 8 an eighth. */
  unit: number;
  meter: { count: number; unit: number };
}

const grid = (divisions: readonly number[], unit: number, count: number, meterUnit: number): Grid => ({
  id: `${count}-${meterUnit}-${unit}`, divisions, unit, meter: { count, unit: meterUnit },
});

export const GRIDS: Grid[] = [
  grid([2], 4, 2, 4),
  grid([3], 4, 3, 4),
  grid([2, 2], 4, 4, 4),
  grid([2, 3], 8, 6, 8),
  grid([3, 2], 8, 3, 4),
  grid([2, 2, 2], 8, 4, 4),
];

export const DEFAULT_GRID = GRIDS[2];

const FINEST_UNIT = 16;

/** The same metre in the same units, then in halves of them, and so on. */
export function refinementsOf(start: Grid): Grid[] {
  const { divisions, unit, meter } = start;
  if (unit * 2 > FINEST_UNIT) return [start];
  return [start, ...refinementsOf(grid([...divisions, 2], unit * 2, meter.count, meter.unit))];
}

/** The number of units in a bar. */
export const spanOf = ({ divisions }: Pick<Grid, 'divisions'>) =>
  divisions.reduce((product, division) => product * division, 1);

/** How strong a position is: 0 on the smallest division, rising from there. */
export function strengthAt({ divisions }: Grid, position: number): number {
  let strength = 0;
  let size = 1;
  for (const division of [...divisions].reverse()) {
    size *= division;
    if (position % size !== 0) return strength;
    strength++;
  }
  return strength;
}
