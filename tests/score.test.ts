import { SPN, TonalContext } from 'meantonal';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import { assert, test } from 'vitest';
import { toMei } from '../src/score/mei';
import { realise } from '../src/score/realise';
import { levelScoreOf, scoreOf } from '../src/score/score';
import { readRoute } from '../src/route';
import { resolveLevels } from '../src/theory/levels';
import { PATTERNS } from '../src/theory/patterns';
import { KEYS, pitchAt, signatureOf } from '../src/theory/pitch';

const inKey = (tonic: string, mode: string) => TonalContext.fromStrings(tonic, mode);

test('the voices form a canon at the stated intervals', () => {
  for (const pattern of PATTERNS) {
    const { voice2, voice1 } = realise(pattern, 12);
    voice2.forEach((position, t) => {
      assert.strictEqual(voice1[t] - position, pattern.verticals[t % 2], pattern.name);
    });
    // Whichever voice begins, the other copies it a note later throughout.
    for (let t = 1; t < voice2.length; t++) {
      assert.strictEqual(voice1[t] - voice2[t - 1], pattern.entry[0], pattern.name);
      assert.strictEqual(voice2[t] - voice1[t - 1], pattern.entry[1], pattern.name);
    }
  }
});

test('steps snap to the pitches of a key', () => {
  const scale = (context: TonalContext) =>
    [-6, -5, -4, -3, -2, -1, 0].map((position) => SPN.fromPitch(pitchAt(position, context))).join(' ');
  assert.strictEqual(scale(inKey('C', 'major')), 'C4 D4 E4 F4 G4 A4 B4');
  assert.strictEqual(scale(inKey('A', 'major')), 'C#4 D4 E4 F#4 G#4 A4 B4');
  assert.strictEqual(scale(inKey('C', 'minor')), 'C4 D4 Eb4 F4 G4 Ab4 Bb4');
});

test('key signatures', () => {
  assert.strictEqual(signatureOf(inKey('C', 'major')), 0);
  assert.strictEqual(signatureOf(inKey('A', 'minor')), 0);
  assert.strictEqual(signatureOf(inKey('D', 'dorian')), 0);
  assert.strictEqual(signatureOf(inKey('E', 'major')), 4);
  assert.strictEqual(signatureOf(inKey('F', 'minor')), -4);
  assert.ok(KEYS.every((key) => Math.abs(signatureOf(key.context)) <= 6));
});

test('Verovio engraves every note, and wraps long scores', async () => {
  const toolkit = new VerovioToolkit(await createVerovioModule());
  toolkit.setOptions({ pageWidth: 1400, pageHeight: 60000, breaks: 'auto' });
  const engrave = (length: number, context = inKey('C', 'major')) => {
    assert.ok(toolkit.loadData(toMei(scoreOf(PATTERNS[150], context, undefined, length))));
    const svg = toolkit.renderToSVG(1);
    const count = (name: string) => svg.match(new RegExp(`class="${name}[ "]`, 'g'))?.length ?? 0;
    return { notes: count('note'), systems: count('system'), accidentals: count('keyAccid') };
  };
  assert.deepEqual(engrave(6, inKey('A', 'major')), { notes: 12, systems: 1, accidentals: 3 });
  const long = engrave(48);
  assert.strictEqual(long.notes, 96);
  assert.ok(long.systems > 1);
});

test('short notes are beamed by the beat, however fine the grid', () => {
  const beams = (url: string) => {
    const { pattern, levels } = readRoute(url);
    const resolved = resolveLevels(PATTERNS[pattern!], levels);
    const mei = toMei(levelScoreOf(resolved[resolved.length - 1], '', inKey('C', 'major')));
    return [...mei.matchAll(/<beam type="voice\d">(.*?)<\/beam>/g)].map(([, notes]) => notes.match(/<note /g)!.length);
  };
  const base = '?pattern=58&level1=4-4-4*2.2_4.2';
  assert.deepEqual(new Set(beams(`${base}&level2=4-4-8*1.2_4*4.5`)), new Set([2]));
  assert.deepEqual(
    beams(`${base}&level2=4-4-16*1.4_8*4.10`), beams(`${base}&level2=4-4-8*1.2_4*4.5`),
  );
  // In 6/8 a beat holds three.
  assert.include(beams('?pattern=157&level1=6-8-8*1.1_2_3_6'), 3);
});
