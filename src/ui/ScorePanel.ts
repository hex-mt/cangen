/**
 * The score with its controls: playback, key and annotations. There is one,
 * and it moves between stages, so notes can glide from a pattern into its
 * elaboration.
 */
import type { TonalContext } from 'meantonal';
import { Player } from '../audio/player';
import { ANNOTATIONS } from '../score/annotations';
import { toDiscordCommand } from '../score/lilypond';
import { VOICE_IDS } from '../score/realise';
import { type Articulation, PLAIN_ARTICULATION, type Score } from '../score/score';
import { ScoreView } from '../score/ScoreView';
import type { CanonicModel } from '../theory/model';
import { KEYS } from '../theory/pitch';
import { h, icon } from './dom';

/** Writes the score to show, in whichever key and articulation are chosen. */
type Writer = (context: TonalContext, articulation: Articulation) => Score;

const COPY = 'Copy LilyPond';

export class ScorePanel {
  readonly element: HTMLElement;
  #player = new Player();
  #view = new ScoreView();
  #key = KEYS[0];
  #articulation = { ...PLAIN_ARTICULATION };
  #shown: { write: Writer; score: Score } | null = null;
  #marked: { model: CanonicModel; slot: number } | null = null;
  #repeats = this.#option('Hold repeated notes', 'holdRepeats');
  #suspensions = this.#option('Restrike suspensions', 'restrikeSuspensions');
  #options = h('div', { class: 'score-options' }, this.#repeats, this.#suspensions);
  #playButton = h('button', { type: 'button', class: 'button button-primary play', onclick: () => this.togglePlay() });

  #copyButton = h('button', {
    type: 'button',
    class: 'button copy',
    title: 'Copy this score as a LilyPond command for Discord',
    onclick: () => this.#copy(),
  }, COPY);
  #copyTimer = 0;

  constructor() {
    this.#showPlaying(false);
    this.element = h(
      'div',
      {},
      this.#view.element,
      h('div', { class: 'score-controls' }, this.#playButton, this.#keySelect(), this.#copyButton, legend(), this.#annotationSwitch()),
      this.#options,
    );
  }

  show(write: Writer) {
    this.#shown = { write, score: write(this.#key.context, this.#articulation) };
    this.#marked = null;
    this.#draw();
  }

  /** Write the same thing again, in another key or articulation. */
  #rewrite() {
    if (!this.#shown) return;
    this.#shown.score = this.#shown.write(this.#key.context, this.#articulation);
    this.#draw();
  }

  #draw() {
    this.stop();
    const { score } = this.#shown!;
    this.#view.mark(this.#marked);
    this.#view.show(score);
    this.#repeats.hidden = !score.has.repeats;
    this.#suspensions.hidden = !score.has.suspensions;
    this.#options.hidden = this.#repeats.hidden && this.#suspensions.hidden;
  }

  #option(label: string, choice: keyof Articulation) {
    return h(
      'label',
      {},
      h('input', {
        type: 'checkbox',
        onchange: (event: Event) => {
          this.#articulation[choice] = (event.target as HTMLInputElement).checked;
          this.#rewrite();
        },
      }),
      label,
    );
  }

  /** Point out one of a model's intervals, in both voices. */
  mark(model: CanonicModel, slot: number) {
    this.#marked = { model, slot };
    this.#view.mark(this.#marked);
  }

  togglePlay() {
    if (this.#player.isPlaying || !this.#shown) {
      this.stop();
      return;
    }
    const { score } = this.#shown;
    this.#player.play(score, (unit) => {
      this.#view.highlight(unit === null ? null : soundingAt(score, unit));
      this.#showPlaying(unit !== null);
    });
  }

  async #copy() {
    if (!this.#shown) return;
    let message = 'Copied';
    try {
      await navigator.clipboard.writeText(toDiscordCommand(this.#shown.score));
    } catch (error) {
      console.error(error);
      message = 'Couldn’t copy';
    }
    this.#copyButton.textContent = message;
    clearTimeout(this.#copyTimer);
    this.#copyTimer = window.setTimeout(() => { this.#copyButton.textContent = COPY; }, 2000);
  }

  stop() {
    this.#player.stop();
  }

  #showPlaying(playing: boolean) {
    this.#playButton.replaceChildren(icon(playing ? 'stop' : 'play'), playing ? 'Stop' : 'Play');
  }

  #keySelect() {
    return h(
      'select',
      {
        class: 'button key-select',
        'aria-label': 'Key',
        title: 'Key',
        onchange: (event: Event) => {
          const { value } = event.target as HTMLSelectElement;
          this.#key = KEYS.find((key) => key.id === value) ?? this.#key;
          this.#rewrite();
        },
      },
      ...['major', 'minor'].map((mode) => h(
        'optgroup',
        { label: mode === 'major' ? 'Major' : 'Minor' },
        ...KEYS.filter((key) => key.mode === mode).map((key) => h('option', { value: key.id }, key.label)),
      )),
    );
  }

  #annotationSwitch() {
    return h(
      'div',
      { class: 'segmented', role: 'radiogroup', 'aria-label': 'Show on score' },
      ...ANNOTATIONS.map(({ id, label }, index) => h(
        'label',
        {},
        h('input', {
          type: 'radio', name: 'annotation', value: id, checked: index === 0, onchange: () => this.#view.annotate(id),
        }),
        h('span', {}, label),
      )),
    );
  }
}

const soundingAt = ({ voices }: Score, unit: number) => new Set(
  VOICE_IDS.flatMap((voice) => voices[voice]
    .filter(({ onset, duration }) => onset <= unit && unit < onset + duration)
    .map(({ id }) => id)),
);

const legend = () => h(
  'div',
  { class: 'legend' },
  h('span', { class: 'legend-voice1' }, 'Voice I'),
  h('span', { class: 'legend-voice2' }, 'Voice II'),
);
