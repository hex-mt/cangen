import { assert, test } from 'vitest';
import { levelScoreOf, type Score, scoreOf } from '../src/score/score';
import {
  areCompatible, canElaborate, canPass, canSuspend, type Elaboration, parallelFrom,
  gapFillingsFor, optionsFor, reduce, strikesFor, supportsFor, suspensionsIn, trim, trimsFor,
} from '../src/theory/elaborations';
import { GRIDS, type Grid, refinementsOf, spanOf } from '../src/theory/grids';
import { isDissonant, isPerfectConsonance } from '../src/theory/intervals';
import {
  canGoDeeper, type Level, nextGrid, refit, regrid, resolveLevels, type ResolvedLevel,
} from '../src/theory/levels';
import { isSound, modelName, modelOf, partnerOf, verticalsOf } from '../src/theory/model';
import { type Pattern, PATTERNS } from '../src/theory/patterns';
import { KEYS } from '../src/theory/pitch';

const gridOf = (id: string) => GRIDS.find((grid) => grid.id === id)!;
const patternOf = (name: string) => PATTERNS.find((pattern) => pattern.name === name)!;
const inGrid = (pattern: Pattern, grid: Grid) => modelOf(pattern, spanOf(grid));
const C_MAJOR = KEYS[0].context;
const QUARTERS = gridOf('4-4-4');
const EIGHTHS = gridOf('4-4-8');

const scoreWith = (pattern: Pattern, grid: Grid, elaboration: Elaboration) => {
  const model = inGrid(pattern, grid);
  const elaborations = [elaboration];
  return levelScoreOf({
    grid, model, elaborations, grids: [], inherited: [], carried: [], result: { model, elaborations },
  }, pattern.name, C_MAJOR);
};

/* These read the finished score, knowing nothing of how it was made. */

const attack = (score: Score, voice: 'voice1' | 'voice2', time: number) =>
  score.voices[voice].findIndex((note) => note.onset === time);

/** Every moment after the first when both voices move at once. */
const jointMoves = (score: Score) => score.figures.flatMap(({ onset, interval }, index) => {
  const [a, b] = [attack(score, 'voice1', onset), attack(score, 'voice2', onset)];
  if (a < 1 || b < 1) return [];
  const { voice1, voice2 } = score.voices;
  return [{
    onset,
    interval,
    before: score.figures[index - 1].interval,
    moves: [
      voice1[a - 1].pitch.stepsTo(voice1[a].pitch), voice2[b - 1].pitch.stepsTo(voice2[b].pitch),
    ],
  }];
});

const hasParallels = (score: Score) => jointMoves(score).some(({ interval, before, moves: [a, b] }) =>
  a * b > 0 && isPerfectConsonance(interval) && (interval - before) % 7 === 0);

/** Voice I repeats Voice II a bar later, whatever has been done to them. */
function isCanon({ voices: { voice1, voice2 }, model: { span } }: Score): boolean {
  // The first two bars start cleanly and the last is plain, so look between.
  const line = (voice: typeof voice1, from: number) => {
    const notes = voice.filter(({ onset }) => onset >= from && onset < from + span * 2);
    return notes.map(({ onset, pitch }) => `${onset - from}:${notes[0].pitch.stepsTo(pitch)}`).join(' ');
  };
  return line(voice1, span * 2) === line(voice2, span);
}

/* Single elaborations ------------------------------------------------------ */

test('passing motion is flagged exactly where it makes parallels', () => {
  const flagged: string[] = [];
  for (const pattern of PATTERNS) {
    const model = inGrid(pattern, EIGHTHS);
    for (const slot of [0, 1].filter((s) => canPass(pattern.model[s]))) {
      const isFlagged = parallelFrom(model, slot) !== null;
      if (isFlagged) flagged.push(`${pattern.name} ${slot}`);
      // A flagged interval can only be filled with a support that avoids them.
      assert.isTrue(optionsFor(model, slot, EIGHTHS).every(({ support }) => !!support === isFlagged));
      // Any rhythm will do, since only the last step matters.
      const size = Math.abs(pattern.model[slot]);
      const onsets = Array.from({ length: size }, (_, index) => (index === size - 1 ? 8 : index + 1));
      const score = scoreWith(pattern, EIGHTHS, { slot, onsets });
      assert.strictEqual(hasParallels(score), isFlagged, `${pattern.name} ${slot}`);
    }
  }
  assert.deepEqual(flagged, ['D1D2:4,3 1', 'D1D2:5,4 1', 'U2U1:4,3 0', 'U2U1:5,4 0']);
});

test('suspensions are named as they sound', () => {
  for (const pattern of PATTERNS) {
    const model = inGrid(pattern, QUARTERS);
    for (const slot of [0, 1].filter((s) => canSuspend(pattern.model[s]))) {
      const score = scoreWith(pattern, QUARTERS, { slot, onsets: [6] });
      assert.isFalse(hasParallels(score), pattern.name);
      for (const { voice, name } of suspensionsIn(model, slot)) {
        const bar = (voice === 'voice2' ? slot : 1 - slot) + 1;
        const [held, resolved] = [0, 2].map((unit) =>
          Math.abs(score.figures.find(({ onset }) => onset === bar * 4 + unit)!.interval));
        const [from, to] = name.split('–').map((n) => Number(n) - 1);
        assert.strictEqual((held - from) % 7, 0, `${pattern.name} ${voice} ${name}`);
        assert.strictEqual((resolved - to) % 7, 0, `${pattern.name} ${voice} ${name}`);
      }
    }
  }
});

test('suspensions into perfect intervals need a third voice', () => {
  const describe = (name: string, slot: number) => suspensionsIn(inGrid(patternOf(name), QUARTERS), slot)
    .map((s) => `${s.voice} ${s.name}${s.needsThirdVoice ? ' *' : ''}`);
  assert.deepEqual(describe('U3D1:4,0', 1), ['voice1 2–1 *', 'voice2 4–5 *']);
  assert.deepEqual(describe('U1D1:7,5', 1), ['voice1 7–6', 'voice2 7–8 *']);
  assert.deepEqual(describe('U3D1:9,5', 1), ['voice1 7–6', 'voice2 2–3']);
});

test('rhythms are listed for each grid, weak positions first', () => {
  const rhythms = (name: string, slot: number, id: string) =>
    optionsFor(inGrid(patternOf(name), gridOf(id)), slot, gridOf(id)).map(({ onsets }) => onsets);
  assert.deepEqual(rhythms('U4D3:5,-2', 1, '3-4-4'), [[1, 2, 3]]);
  assert.deepEqual(rhythms('U4D3:5,-2', 1, '4-4-4'), [[1, 3, 4], [2, 3, 4], [1, 2, 4]]);
  assert.deepEqual(rhythms('U4D3:5,-2', 1, '2-4-4'), []);
  assert.strictEqual(rhythms('U7D1:5,-3', 0, '4-4-8').length, 7);
});

test('suspensions keep to binary and ternary proportions', () => {
  const ratios = (id: string) => {
    const grid = gridOf(id);
    const span = spanOf(grid);
    return optionsFor(inGrid(patternOf('U3D1:9,5'), grid), 1, grid)
      .map(({ onsets: [onset] }) => `${onset - span}:${2 * span - onset}`);
  };
  assert.deepEqual(ratios('2-4-4'), ['1:1']);
  assert.deepEqual(ratios('3-4-4'), ['1:2', '2:1']);
  assert.deepEqual(ratios('4-4-4'), ['2:2', '3:1']);
  assert.deepEqual(ratios('6-8-8'), ['3:3', '2:4', '4:2']);
  assert.deepEqual(ratios('3-4-8'), ['2:4', '4:2', '3:3']);
  assert.deepEqual(ratios('4-4-8'), ['4:4', '6:2']);
});

test('impossible elaborations are refused', () => {
  const allows = (name: string, elaboration: Elaboration) =>
    areCompatible(inGrid(patternOf(name), QUARTERS), [elaboration]);
  assert.isTrue(allows('U4D3:5,-2', { slot: 1, onsets: [2, 3, 4] }));
  assert.isFalse(allows('U4D3:5,-2', { slot: 1, onsets: [3, 2, 4] }));
  assert.isFalse(allows('U4D3:5,-2', { slot: 1, onsets: [6] }));
  assert.isFalse(allows('U4D3:5,-2', { slot: 5, onsets: [6] }));
  assert.isFalse(allows('D1D2:5,4', { slot: 1, onsets: [2, 4] }));
  assert.isTrue(allows('D1D2:5,4', { slot: 0, onsets: [6] }));
  assert.isFalse(allows('D1D2:5,4', { slot: 0, onsets: [5] })); // held too briefly
  assert.isFalse(canElaborate(patternOf('SS:0,0')));
});

/* Supports and deeper levels ------------------------------------------------ */

const example = patternOf('U1D2:5,2');
const supported: Level = { grid: QUARTERS, elaborations: [{ slot: 1, onsets: [2, 4], support: [2] }] };

test('supporting the D2 of U1D2:5,2 gives U2D1D1D1:5,2,2,5', () => {
  const supports = supportsFor(inGrid(example, QUARTERS), { slot: 1, onsets: [2, 4] });
  const chosen = supports.find(({ positions }) => positions[0] === 2)!;
  assert.deepEqual(chosen.moves, [2, -1]);
  assert.deepEqual(chosen.verticals, [[5, 2]]);
  assert.strictEqual(chosen.voicePair, 'any');
  const [level] = resolveLevels(example, [supported]);
  assert.strictEqual(modelName(level.result.model), 'U2D1D1D1:5,2,2,5');
  assert.deepEqual(level.result.model.starts, [0, 2, 4, 6]);
  assert.strictEqual(nextGrid(level).id, '4-4-8');
});

test('supports are the fixed consonances at the index the pattern elaborates at', () => {
  for (const pattern of PATTERNS) {
    const model = inGrid(pattern, EIGHTHS);
    for (const slot of [0, 1].filter((s) => Math.abs(pattern.model[s]) === 2)) {
      for (const { verticals: [[a, b]], positions } of supportsFor(model, { slot, onsets: [4, 8] })) {
        assert.isFalse(isDissonant(a) || isDissonant(b));
        assert.strictEqual((a + b + pattern.jv) % 7, 0, `${pattern.name} ${positions}`);
      }
    }
  }
});

test('in U2D1D1D1, each elaboration rules out only its partner', () => {
  const [, { model }] = resolveLevels(example, [supported, { grid: EIGHTHS, elaborations: [] }]);
  const fill = (onset: number) => ({ slot: 0, onsets: [onset, 4] });
  const suspend = (slot: number, delay: number) => ({ slot, onsets: [4 + delay] });
  assert.strictEqual(partnerOf(model, 0), 2);
  assert.isFalse([1, 2, 3].some((delay) => areCompatible(model, [fill(2), suspend(2, delay)])));
  // The others are free, so long as they resolve before the passing note.
  // The third D1 leads into the U2 itself, so its resolution is cut short.
  assert.isTrue(areCompatible(model, [fill(2), suspend(3, 1)]));
  assert.isFalse(areCompatible(model, [fill(2), suspend(3, 2)]));
  // The first resolves in one voice while the other fills its U2.
  assert.isTrue(areCompatible(model, [fill(3), suspend(1, 2)]));
  assert.isFalse(areCompatible(model, [fill(2), suspend(1, 2)]));
  assert.isFalse(areCompatible(model, [{ slot: 1, onsets: [6] }, { slot: 3, onsets: [6] }]));
  assert.isTrue(areCompatible(model, [{ slot: 1, onsets: [6] }, { slot: 2, onsets: [6] }]));
});

/** A repeatable source of chance. */
function* chance(seed: number): Generator<number> {
  for (let state = seed; ;) {
    state = (state * 1103515245 + 12345) % 2147483648;
    yield state / 2147483648;
  }
}

test('hundreds of random chains stay correct and canonic at every level', () => {
  const random = chance(7);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random.next().value! * items.length)];
  let reductions = 0;

  /** Reduce a suspension and fill it again, if it can be done. */
  const reduceAtRandom = (level: ResolvedLevel, elaboration: Elaboration, others: Elaboration[]): Elaboration => {
    const { model, grid } = level;
    if (!canSuspend(model.intervals[elaboration.slot]) || random.next().value! < 0.3) return elaboration;
    const trims = trimsFor(model, elaboration, grid);
    let reduced = trim(model, elaboration, {
      preparation: pick(trims.preparation), resolution: pick(trims.resolution),
    });
    if (!areCompatible(model, [...others, reduced])) return elaboration;
    const strikes = strikesFor(model, reduced, others);
    if (!strikes.length) return elaboration;
    reduced = { ...reduced, reduction: { ...reduced.reduction!, strike: pick(strikes).positions[0] } };
    for (let gap = 0; gap < reduced.reduction!.gaps.length; gap++) {
      const fillings = gapFillingsFor(model, reduced, gap, others);
      if (!fillings.length) return elaboration;
      const chosen = pick(fillings).positions as [number, number];
      reduced = { ...reduced, reduction: {
        ...reduced.reduction!, gaps: reduced.reduction!.gaps.map((old, index) => (index === gap ? chosen : old)),
      } };
    }
    reductions++;
    return reduced;
  };

  let deepest = 0;
  let [levelCount, manyAtOnce] = [0, 0];

  for (let run = 0; run < 600; run++) {
    const pattern = pick(PATTERNS);
    const levels: Level[] = [{ grid: pick(GRIDS), elaborations: [] }];
    for (let depth = 1; depth <= 4; depth++) {
      let resolved = resolveLevels(pattern, levels);
      assert.strictEqual(resolved.length, depth);
      const level: ResolvedLevel = resolved[depth - 1];
      const { model, carried, grid } = level;
      for (const slot of model.intervals.map((_, s) => s).sort(() => random.next().value! - 0.5)) {
        const others = [...carried, ...levels[depth - 1].elaborations];
        const options = Math.abs(model.intervals[slot]) < 6 ? optionsFor(model, slot, grid, others) : [];
        if (!options.length || random.next().value! < 0.2) continue;
        const elaboration = pick(options);
        const supports = canPass(model.intervals[slot]) && elaboration.onsets.length <= 4
          ? supportsFor(model, elaboration, others) : [];
        if (supports.length && random.next().value! < 0.8) {
          levels[depth - 1].elaborations.push({ ...elaboration, support: pick(supports).positions });
        } else {
          levels[depth - 1].elaborations.push(reduceAtRandom(level, elaboration, others));
        }
      }

      resolved = resolveLevels(pattern, levels);
      const done = resolved[depth - 1];
      const label = `${pattern.name} ${JSON.stringify(levels)}`;
      assert.strictEqual(done.elaborations.length, levels[depth - 1].elaborations.length, label);
      const isChanged = resolved.some(canGoDeeper);
      if (isChanged) assert.isTrue(isSound(done.result.model), label);

      const score = levelScoreOf(done, label, C_MAJOR);
      assert.isTrue(isCanon(score), label);
      // Nothing is left hanging: the last vertical is a consonance.
      const last = score.figures[score.figures.length - 1];
      assert.isFalse(isDissonant(last.interval), label);
      assert.isFalse(hasParallels(score), label);
      // Whenever both voices move together, they land on a consonance, unless
      // the one that should have moved is suspended.
      assert.isTrue(jointMoves(score).every(({ interval }) => !isDissonant(interval)), label);
      // The pattern's index survives at every level.
      const verticals = verticalsOf(done.result.model);
      verticals.forEach((vertical, slot) => assert.strictEqual(
        vertical + verticals[partnerOf(done.result.model, slot)], pattern.verticals[0] + pattern.verticals[1], label,
      ));

      levelCount++;
      deepest = Math.max(deepest, depth);
      if (done.elaborations.length > 1) manyAtOnce++;
      if (!canGoDeeper(done) || done.result.model.intervals.length > 40) break;
      levels.push({ grid: pick(refinementsOf(done.grid)), elaborations: [] });
    }
  }
  console.info(`random chains: ${levelCount} levels, deepest ${deepest}, ${manyAtOnce} with several elaborations, ${reductions} reductions`);
  assert.ok(deepest >= 4 && manyAtOnce > 50 && reductions > 50);
}, 60000);

test('changing the grid keeps what it can', () => {
  const finer = regrid(example, [supported], EIGHTHS);
  assert.deepEqual(finer[0].elaborations, [{ slot: 1, onsets: [4, 8], support: [2] }]);
  const triple = regrid(example, [supported], gridOf('3-4-4'));
  assert.deepEqual(triple[0].elaborations, [{ slot: 1, onsets: [2, 3], support: [2] }]);
});

test('elaborations that depend on each other survive in any order', () => {
  // The suspension is 1:1 only because the passing note follows it.
  const fill = { slot: 0, onsets: [2, 4], support: [-2] };
  const suspended = { slot: 3, onsets: [5] };
  for (const elaborations of [[fill, suspended], [suspended, fill]]) {
    const levels = [supported, { grid: EIGHTHS, elaborations }];
    assert.strictEqual(resolveLevels(example, levels)[1].elaborations.length, 2);
    assert.deepEqual(refit(example, levels)[1].elaborations, [fill, suspended]);
  }
  // Without the passing note it needs a longer delay, which it gets.
  const alone = refit(example, [supported, { grid: EIGHTHS, elaborations: [suspended] }]);
  assert.deepEqual(alone[1].elaborations, [{ slot: 3, onsets: [6] }]);
});

test('a plain pattern is still written as it was', () => {
  const score = scoreOf(patternOf('U4D5:14,5'), C_MAJOR);
  assert.deepEqual(score.figures.map(({ interval }) => interval), [14, 5, 14, 5, 14, 5]);
  assert.deepEqual(score.voices.voice1.map(({ id }) => id).slice(0, 2), ['voice1-0', 'voice1-1']);
});

/* Reductions ----------------------------------------------------------------- */

/** U2D2:9,5 filled, supported, and suspended: the user's own example. */
const reducible = patternOf('U2D2:9,5');
const above: Level = { grid: QUARTERS, elaborations: [{ slot: 1, onsets: [2, 4], support: [-1] }] };
const levelsWith = (...elaborations: Elaboration[]) =>
  resolveLevels(reducible, [above, { grid: EIGHTHS, elaborations }]);

/** One bar of a voice, as letter names per quarter note, with "-" for rests. */
const spelled = (level: ResolvedLevel, voice: 'voice1' | 'voice2') => {
  const score = levelScoreOf(level, '', C_MAJOR);
  return Array.from({ length: 8 }, (_, index) => {
    const time = 16 + index * 2; // two bars in, where nothing is starting up
    const sounds = <T extends { onset: number; duration: number }>(item: T) =>
      item.onset <= time && time < item.onset + item.duration;
    return score.voices[voice].find(sounds)?.pitch.letter ?? (score.rests[voice].some(sounds) ? '-' : '?');
  }).join('');
};
/** Whether a level reads like this. The app centres scores, so any transposition will do. */
const reads = (level: ResolvedLevel, voice1: string, voice2: string) =>
  Array.from({ length: 7 }, (_, steps) => (letters: string) =>
    letters.replace(/[A-G]/g, (letter) => 'ABCDEFG'[('ABCDEFG'.indexOf(letter) + steps) % 7]))
    .some((shift) => spelled(level, 'voice1') === shift(voice1) && spelled(level, 'voice2') === shift(voice2));

test('the worked example reduces and refills as written', () => {
  const [first, second] = [{ slot: 3, onsets: [6] }, { slot: 0, onsets: [6] }];
  const [, suspended] = levelsWith(first, second);
  assert.isTrue(reads(suspended, 'AAGGGFFE', 'GFFEAAGG'));

  // Reducing one suspension sweeps away the one that overlaps it.
  const { model } = suspended;
  const reduced = reduce(model, first);
  const [, tentative] = resolveLevels(reducible, refit(reducible, [
    above, { grid: EIGHTHS, elaborations: [reduced, second] },
  ]));
  assert.deepEqual(tentative.elaborations, [reduced]);
  assert.isTrue(reads(tentative, '-A-GGF-E', 'GF-E-A-G'));
  assert.isFalse(canGoDeeper(tentative));

  // C against G: an 11th when Voice II is suspended, a 5th when Voice I is.
  const strike = strikesFor(model, reduced).find(({ verticals }) => verticals.join() === '10,4')!;
  const struck = { ...reduced, reduction: { ...reduced.reduction!, strike: strike.positions[0] } };
  const gap = gapFillingsFor(model, struck, 0).find(({ positions }) => positions.join() === '3,1')!;
  assert.deepEqual([...gap.verticals].sort((a, b) => a - b), [3, 11]);
  const filled = { ...struck, reduction: { ...struck.reduction, gaps: [gap.positions as [number, number]] } };

  const [, done] = levelsWith(filled);
  assert.isTrue(reads(done, 'CACGGFFE', 'GFFECACG'));
  assert.isTrue(canGoDeeper(done));
});

test('trimming goes down to the suspension, or half of a long one', () => {
  const { model } = levelsWith()[1];
  assert.deepEqual(trimsFor(model, { slot: 3, onsets: [6] }, EIGHTHS), { preparation: [1, 2, 4], resolution: [1, 2] });
  const [grid] = refinementsOf(gridOf('4-4-8')).slice(-1);
  const fine = resolveLevels(reducible, [above, { grid, elaborations: [] }])[1].model;
  // An eighth note isn't long, so it can't be halved.
  assert.deepEqual(trimsFor(fine, { slot: 3, onsets: [10] }, grid).preparation, [2, 8]);
});

test('strikes can be dissonant, and what follows them stays closed', () => {
  const { model } = levelsWith()[1];
  const reduced = trim(model, { slot: 3, onsets: [6] }, { preparation: 4, resolution: 2 });
  const strikes = strikesFor(model, reduced);
  assert.isTrue(strikes.some(({ verticals }) => verticals.some(isDissonant)));
  const dissonant = strikes.find(({ verticals }) => verticals.some(isDissonant))!;
  const [, , below] = resolveLevels(reducible, [
    above,
    { grid: EIGHTHS, elaborations: [{ ...reduced, reduction: { ...reduced.reduction!, strike: dissonant.positions[0] } }] },
    { grid: EIGHTHS, elaborations: [] },
  ]);
  const { tied = [] } = below.model;
  assert.strictEqual(tied.length, 1);
  for (const slot of [tied[0], tied[0] + 1].map((s) => s % below.model.intervals.length)) {
    assert.isEmpty(optionsFor(below.model, slot, EIGHTHS));
    assert.isEmpty(optionsFor(below.model, partnerOf(below.model, slot), EIGHTHS));
  }
});

/* Articulation --------------------------------------------------------------- */

const notesOf = ({ voices }: Score, voice: 'voice1' | 'voice2') =>
  voices[voice].map(({ onset, duration, pitch }) => ({ onset, duration, step: voices[voice][0].pitch.stepsTo(pitch) }));

test('repeated notes can be held as one', () => {
  const pattern = PATTERNS.find(({ model }) => model[0] === 2 && model[1] === 0)!;
  const plain = scoreOf(pattern, C_MAJOR);
  const held = scoreOf(pattern, C_MAJOR, { holdRepeats: true, restrikeSuspensions: false });
  assert.isTrue(plain.has.repeats);
  assert.deepEqual(notesOf(held, 'voice2').map(({ onset, duration }) => [onset, duration]), [[0, 1], [1, 2], [3, 2], [5, 1]]);
  assert.strictEqual(held.held.get('voice2-2'), 'voice2-1');
  assert.isFalse(scoreOf(patternOf('U4D3:5,-2'), C_MAJOR).has.repeats);
  // Nothing sounds different but the attacks.
  const sounding = (score: Score, time: number) => (['voice1', 'voice2'] as const).map((voice) =>
    score.voices[voice].findLast(({ onset }) => onset <= time)!.pitch.midi);
  for (let time = 0; time < 6; time++) assert.deepEqual(sounding(held, time), sounding(plain, time));
});

test('suspensions can be struck again, even when repeats are held', () => {
  const [level] = resolveLevels(patternOf('U3D1:9,5'), [
    { grid: QUARTERS, elaborations: [{ slot: 1, onsets: [6] }] },
  ]);
  const start = (holdRepeats: boolean, restrikeSuspensions: boolean) =>
    notesOf(levelScoreOf(level, '', C_MAJOR, { holdRepeats, restrikeSuspensions }), 'voice2').slice(1, 4);
  assert.deepEqual(start(false, false), [
    { onset: 4, duration: 6, step: 3 }, { onset: 10, duration: 2, step: 2 }, { onset: 12, duration: 6, step: 5 },
  ]);
  const restruck = [
    { onset: 4, duration: 4, step: 3 }, { onset: 8, duration: 2, step: 3 }, { onset: 10, duration: 2, step: 2 },
  ];
  assert.deepEqual(start(false, true), restruck);
  assert.deepEqual(start(true, true), restruck);
});
