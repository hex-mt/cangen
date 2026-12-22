import { assert, test } from 'vitest';
import { spell, valueNames } from '../src/score/rhythm';
import { GRIDS, refinementsOf, spanOf } from '../src/theory/grids';

const EVERY_GRID = GRIDS.flatMap(refinementsOf);

test('notes are spelled to suit the metre', () => {
  const names = (onset: number, duration: number, id: string) => {
    const { divisions, unit } = EVERY_GRID.find((grid) => grid.id === id)!;
    return valueNames(onset, duration, divisions, unit);
  };
  assert.strictEqual(names(0, 3, '3-4-4'), '2.');
  assert.strictEqual(names(0, 4, '4-4-4'), '1');
  assert.strictEqual(names(1, 2, '4-4-4'), '2');
  assert.strictEqual(names(0, 5, '6-8-8'), '4.~4');
  assert.strictEqual(names(1, 4, '6-8-8'), '4~4');
  assert.strictEqual(names(1, 2, '3-4-8'), '4');
  assert.strictEqual(names(3, 2, '4-4-8'), '8~8');
  assert.strictEqual(names(0, 5, '4-4-8'), '2~8');
});

test('nothing is lost, and every piece can be written with one note', () => {
  for (const { divisions } of EVERY_GRID) {
    const span = spanOf({ divisions });
    for (let from = 0; from < span; from++) {
      for (let length = 1; from + length <= span; length++) {
        const pieces = spell(from, length, divisions);
        assert.strictEqual(pieces.reduce((sum, piece) => sum + piece.duration, 0), length);
        assert.ok(pieces.every(({ duration }) => [1, 2, 3, 4, 6, 8, 12, 16].includes(duration)));
      }
    }
  }
});
