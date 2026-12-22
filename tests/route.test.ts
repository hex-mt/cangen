import { assert, test } from 'vitest';
import { readRoute, writeRoute } from '../src/route';
import { PATTERNS } from '../src/theory/patterns';

const index = (name: string) => PATTERNS.findIndex((pattern) => pattern.name === name);

test('URLs survive a round trip', () => {
  const urls = [
    '', '?pattern=0', '?pattern=150&level1=4-4-4',
    `?pattern=${index('U4D3:5,-2')}&level1=4-4-4*2.2_3_4`,
    `?pattern=${index('U3D1:9,5')}&level1=3-4-4*2.4`,
    `?pattern=${index('U1D2:5,2')}&level1=4-4-4*2.2_4.2&level2=4-4-8*1.2_4*4.5`,
    `?pattern=${index('U1D2:5,2')}&level1=4-4-4*2.2_4.-1&level2=4-4-16`,
    `?pattern=${index('U2D2:9,5')}&level1=4-4-4*2.2_4.-1&level2=4-4-8*4.6.r2_2_x_x_x`,
    `?pattern=${index('U2D2:9,5')}&level1=4-4-4*2.2_4.-1&level2=4-4-8*4.6.r2_2_2_3_1&level3=4-4-16`,
  ];
  for (const url of urls) assert.strictEqual(writeRoute(readRoute(url)), url);
});

test('nonsense in the URL is ignored', () => {
  for (const url of ['?pattern=999', '?pattern=abc', '?pattern=-1', '?pattern=', '?level1=4-4-4']) {
    assert.deepEqual(readRoute(url), { pattern: null, levels: [] });
  }
  const levels = (url: string) => writeRoute(readRoute(`?pattern=${index('U1D2:5,2')}&${url}`)).split('&').slice(1);
  assert.deepEqual(levels('level1=5-5-5'), []);
  assert.deepEqual(levels('level1=4-4-4*2.4_2'), ['level1=4-4-4']);
  assert.deepEqual(levels('level1=4-4-4*2.2_4.x*9.9*.*2'), ['level1=4-4-4']);
  assert.deepEqual(levels('level1=4-4-4*2.2_4.r1_1_x'), ['level1=4-4-4']);
  // A level needs a support above it, and a grid no coarser.
  assert.deepEqual(levels('level1=4-4-4*2.2_4&level2=4-4-8'), ['level1=4-4-4*2.2_4']);
  assert.deepEqual(levels('level1=4-4-8*2.4_8.2&level2=4-4-4'), ['level1=4-4-8*2.4_8.2']);
});
