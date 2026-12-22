# 2×2 Canonic Sequence Explorer

Every viable canonic sequence for two voices with a two-note melodic model, set note against note. There are 256. Filter them by melodic interval, voice pair, index of vertical shift, entry interval and root sequence, then see, hear and transform each one.

## Running it

```bash
npm install
npm run dev      # development server
npm test         # tests
npm run build    # type-check, then build static files into dist/
```

`dist/` uses relative URLs, so it can be served from any folder on any static host. It has to be served: opening `dist/index.html` straight from disk won't work.

## How it fits together

```
src/
  main.ts          app state, URL and views
  filters.ts       filter facets, matching and counts
  route.ts         what the URL says is open
  theory/          what the patterns are
    intervals.ts       generic interval arithmetic and naming
    transforms.ts      alias, retrograde, note swap, octave swap
    rootSequences.ts   root sequences a pattern can support
    voicePairs.ts      where a pattern can sit in a texture
    patterns.ts        generates and links the 256 patterns
    grids.ts           metres, as nested divisions of a bar
    model.ts           canonic models of any length
    elaborations.ts    passing motion, suspensions and supports
    reductions.ts      cutting suspensions to their essentials and refilling them
    levels.ts          levels of elaboration, from a pattern down
    pitch.ts           places generic steps in a key
  score/           how a pattern is written
    realise.ts         four intervals → two melodies of any length
    score.ts           melodies + key + elaboration → notated pitches
    rhythm.ts          lengths of time → note values and ties
    written.ts         score → written notes, ties and rests
    mei.ts             score → MEI
    lilypond.ts        score → LilyPond command for a Discord bot
    engraver.ts        MEI → SVG, by Verovio in a worker
    ScoreView.ts       the score on the page
    annotations.ts     labels drawn over the score
    contour.ts         the small outlines in the pattern list
  audio/player.ts  playback
  ui/              filters, pattern list, pattern details, elaboration, theme
  styles/
```

### Abstract patterns, concrete pitches

A *pattern* is a melodic model (two melodic intervals) together with a particular pair of vertical intervals. A pair of entry intervals would define it equally well, as each pair determines the other. Many patterns can share one model.

Patterns are abstract. Their intervals are generic, and plain signed integers are the right encoding: diatonic steps counted from zero, positive upwards. Everything in `theory/` except `pitch.ts` works this way, as do the filters.

A pattern is also cyclical. It is defined as a slice from somewhere in the middle of the sequence, with both voices already moving, so the voices are called Voice I and Voice II and neither is the leader. Either could begin: a deployment decides by removing the other’s first note. Models that are cyclic permutations of each other therefore give the same patterns, sliced one note apart. These are *aliases*, and they are collapsed together: only the canonical version is generated, the one written AB:C,D with A ≥ B.

A pattern only acquires pitches when it is deployed in a key. That happens once, in `pitchAt()`: the number of steps becomes the x coordinate of a [Meantonal](https://meantonal.org) `Pitch`, which is snapped to a `TonalContext`. Notation and playback both read the resulting `Score`.

### Elaborations and levels

An elaboration changes when a line takes each step, never where it goes, so it is encoded as one onset per step on the rhythmic grid. The last onset falls on the next structural note for passing motion, and after it for a suspension. A D3 with onsets 2, 3, 4 over 4 units is a half note and two passing quarters.

Elaborations act on a `CanonicModel`: any even number of melodic intervals, with their timing and first vertical. A pattern is the case with two. Intervals half a cycle apart are *partners*, always heard together, so only one of a pair can be elaborated. While it moves the other voice holds, which between two consonances is correct by construction.

A passing elaboration can be *supported*: the other voice moves to a consonance under each passing note. A support is heard as x when Voice II has the passing note and −Jv − x when Voice I does, and both must be consonances, so supports are the fixed consonances at the pattern's index. `applySupports()` turns supported elaborations into a longer model, which is the next *level*. Unsupported ones are carried down as ornament.

A suspension can be *reduced* to its essentials and refilled (`reductions.ts`). The model that results has notes marked `tied`, which are suspensions that are now structure, and `rests`, which are notes still to be chosen. The verticals at a strike may be dissonant, so intervals that begin or end there are closed to elaboration (`isOpen()`). A level with rests in it can't be gone below.

`areCompatible()` is the one place that decides whether a set of elaborations is allowed. The tests run hundreds of random chains and check the finished scores for parallels, struck dissonances and broken canons.

How notes are *articulated* is separate from all this. Holding repeated notes and restriking suspensions are choices made when a score is written (`Articulation` in `score.ts`), so they never affect what a model is or what can be done to it.

### Things to know before changing it

- **Pattern order is public.** `?pattern=150` is an index into the generated list, so changing the order breaks existing links. The tests compare the list with the original 2023 app's output.
- **Scores can be any length.** The last argument of `scoreOf()` sets the number of notes, and Verovio wraps them onto as many systems as the width needs. MEI output currently assumes one staff and two voices.
- **Note ids are stable** (`voice1-0`, `voice2-3`). Playback highlighting, annotations and the gliding notes all rely on them.

## Ideas

- Intrinsic potential for doubling at imperfect consonances
- Text search
- Derivative patterns built on suspended ones
- Triplet divisions at deeper levels
- Testing compatibility with another pattern that shares a root sequence, for double-canonic deployment, and generating the derivative requirements
- MIDI and MusicXML export
- A native app with something like Tauri
