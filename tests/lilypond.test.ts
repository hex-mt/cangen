import { LilyPond, SPN, TonalContext } from 'meantonal';
import { assert, test } from 'vitest';
import { readRoute } from '../src/route';
import { toDiscordCommand } from '../src/score/lilypond';
import { type Articulation, levelScoreOf, type Score, scoreOf } from '../src/score/score';
import { writeOut } from '../src/score/written';
import { resolveLevels } from '../src/theory/levels';
import { PATTERNS } from '../src/theory/patterns';

const C_MAJOR = TonalContext.fromStrings('C', 'major');

function scoreAt(url: string, context = C_MAJOR, articulation?: Articulation): Score {
  const { pattern, levels } = readRoute(url);
  const resolved = resolveLevels(PATTERNS[pattern!], levels);
  return resolved.length
    ? levelScoreOf(resolved[resolved.length - 1], '', context, articulation)
    : scoreOf(PATTERNS[pattern!], context, articulation);
}
const commandFor = (...args: Parameters<typeof scoreAt>) => toDiscordCommand(scoreAt(...args));

test('a pattern becomes a command', () => {
  assert.strictEqual(
    commandFor('?pattern=157'),
    "!lp simple << { c'2 g d' a e' b } \\\\ { e,2 b' f c' g d' } >>",
  );
});

test('relative pitches lead back to the notes of the score', () => {
  const contexts = [C_MAJOR, TonalContext.fromStrings('Ab', 'major'), TonalContext.fromStrings('C#', 'minor')];
  PATTERNS.forEach((_, index) => {
    const score = scoreAt(`?pattern=${index}&level1=4-4-4`, contexts[index % 3]);
    // One long line, read by Meantonal: the second voice follows the first.
    const tokens = toDiscordCommand(score).replace(/^.*?<<|[{}\\~>]|\d\.?/g, ' ').trim().split(/\s+/);
    const parser = LilyPond.relative(SPN.toPitch('C4'));
    const read = tokens.map((token) => SPN.fromPitch(parser.toPitch(token)));
    const written = (['voice1', 'voice2'] as const).flatMap((voice) =>
      writeOut(score, voice).map(({ note }) => SPN.fromPitch(note!.pitch)));
    assert.deepEqual(read, written, PATTERNS[index].name);
  });
});

test('keys and metres come first, when they are needed', () => {
  const command = commandFor('?pattern=157&level1=6-8-8', TonalContext.fromStrings('Eb', 'major'));
  assert.match(command, /^!lp simple \\key ees \\major \\time 6\/8 << \{ [a-g]/);
  assert.match(commandFor('?pattern=157', TonalContext.fromStrings('F#', 'minor')), /^!lp simple \\key fis \\minor <</);
  assert.match(commandFor('?pattern=157&level1=4-4-4'), /^!lp simple << /);
});

test('ties, rests and articulation come through', () => {
  const suspended = '?pattern=136&level1=3-4-4*2.4';
  assert.include(commandFor(suspended), '2.~');
  assert.notInclude(commandFor(suspended, C_MAJOR, { holdRepeats: false, restrikeSuspensions: true }), '~');
  assert.match(commandFor('?pattern=94&level1=4-4-4*2.2_4.-1&level2=4-4-8*4.6.r2_2_x_x_x'), /\{ r4 /);
});
