/**
 * Checks the generator against the output of the original 2023 app, captured
 * in fixtures/original-patterns.json. Deliberate differences are listed here.
 */
import { assert, test } from 'vitest';
import { PATTERNS, type Relation, type RelationId } from '../src/theory/patterns';
import { allRootSequences, normalise } from '../src/theory/rootSequences';
import original from './fixtures/original-patterns.json';

const linkName = (relation: Relation | null) => (relation && !relation.self ? PATTERNS[relation.index].name : null);
const differences = (key: RelationId) => PATTERNS
  .map((pattern, i) => [pattern.name, original[i][key], linkName(pattern.relations[key])])
  .filter(([, before, after]) => before !== after);

test('same patterns, in the same order', () => {
  assert.deepEqual(PATTERNS.map((p) => p.name), original.map((p) => p.name));
  assert.deepEqual(PATTERNS.map((p) => [...p.shape]), original.map((p) => p.shape));
});

test('same indices, entries, aliases and voice pairs', () => {
  PATTERNS.forEach((pattern, i) => {
    const before = original[i];
    assert.strictEqual(pattern.jv, before.jv, pattern.name);
    assert.deepEqual([...pattern.entry], before.entry, pattern.name);
    assert.strictEqual(pattern.aliasName ?? pattern.name, before.alias, pattern.name);
    assert.strictEqual(pattern.voicePair, before.voicePair, pattern.name);
  });
});

test('same root sequences', () => {
  PATTERNS.forEach((pattern, i) => {
    assert.deepEqual(
      pattern.rootSequences.map((s) => s.motion.join()).sort(),
      original[i].rootSequences.map((s) => s.join()).sort(),
      pattern.name,
    );
  });
});

test('every pattern is the canonical one of its pair of aliases', () => {
  assert.ok(PATTERNS.every(({ model: [a, b] }) => a >= b));
});

test('same retrogrades', () => {
  PATTERNS.forEach((pattern, i) => {
    assert.strictEqual(PATTERNS[pattern.relations.retrograde!.index].name, original[i].retrograde);
  });
});

test('same note swaps, with one dead link repaired', () => {
  assert.deepEqual(differences('noteSwap'), [['U7D7:7,-7', 'SS:7,7', 'SS:0,0']]);
});

test('same octave swaps, with missing backlinks filled in', () => {
  const changed = differences('octaveSwap');
  assert.ok(changed.every(([, before]) => before === null), 'no existing link changed');
  assert.deepEqual(changed.map(([name, , after]) => `${name} > ${after}`), [
    'SD1:3,2 > U7D1:10,2',
    'SD1:4,3 > U7D1:4,-4',
    'SD1:5,4 > U7D1:5,-3',
    'U1D5:9,3 > U2U1:3,2',
    'U2D5:9,2 > U2U2:2,2',
    'U2D5:10,3 > U2U2:3,3',
  ]);
});

test('there are 28 root sequences, each with one stable spelling', () => {
  const all = allRootSequences();
  assert.strictEqual(all.length, 28);
  assert.strictEqual(all.filter((s) => s.name).length, 12);
  for (const { motion: [a, b] } of all) {
    assert.deepEqual(normalise(a, b), [a, b]);
    assert.deepEqual(normalise(b - 7, a + 7), [a, b]);
  }
  const used = new Set(PATTERNS.flatMap((p) => p.rootSequences.map((s) => s.id)));
  assert.strictEqual(used.size, 28);
});

test('a model and its entry intervals define one pattern', () => {
  const definitions = PATTERNS.map(({ model, entry }) => `${model}:${entry}`);
  assert.strictEqual(new Set(definitions).size, PATTERNS.length);
});

test('the examples in the guide are right', () => {
  const sharing = PATTERNS.filter((pattern) => pattern.name.startsWith('U3D4:'));
  assert.strictEqual(sharing.length, 5);
  assert.strictEqual(sharing.find((pattern) => pattern.name === 'U3D4:5,-2')?.aliasName, 'D4U3:-2,5');
});
