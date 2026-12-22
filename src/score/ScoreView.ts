/**
 * The large score: engraved by Verovio, re-flowed to fit its container.
 *
 * Notes keep their ids from one score to the next, so when the pattern changes
 * each note glides from its old place to its new one.
 */
import type { CanonicModel } from '../theory/model';
import { fromMarkup, h, svg } from '../ui/dom';
import { type AnnotationId, type Connection, connectionsFor, drawConnection, drawHighlight, intervalConnections, type Point } from './annotations';
import { Engraver } from './engraver';
import { toMei } from './mei';
import type { Score } from './score';
import { TIED } from './written';

const STAFF_SPACE = { narrow: 8, wide: 10 }; // pixels
const GLIDE: KeyframeAnimationOptions = { duration: 450, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' };

export class ScoreView {
  readonly element: HTMLElement;
  #engraver = new Engraver();
  #engraving = h('div', { class: 'engraving' });
  #marks = svg('svg', { class: 'score-marks', 'aria-hidden': 'true' });
  #message = h('p', { class: 'score-message', role: 'status' }, 'Loading the score…');
  #annotation: AnnotationId = 'verticals';
  #score: Score | null = null;
  #marked: { model: CanonicModel; slot: number } | null = null;
  #request = 0;
  #width = 0;
  /** Set until a new score has been drawn, however often it is re-flowed first. */
  #isNew = false;

  constructor() {
    this.element = h(
      'figure',
      { class: 'score-view', role: 'img', 'data-annotation': this.#annotation },
      this.#engraving,
      this.#marks,
      this.#message,
    );
    new ResizeObserver(() => {
      const width = Math.floor(this.element.clientWidth);
      if (width === 0 || width === this.#width) return;
      this.#width = width;
      void this.#engrave();
    }).observe(this.element);
  }

  show(score: Score) {
    this.#score = score;
    this.element.setAttribute('aria-label', `Score of ${score.title}`);
    this.#isNew = true;
    if (this.#width > 0) void this.#engrave();
  }

  /** Point out one interval, in both voices, whatever else is shown. */
  mark(marked: { model: CanonicModel; slot: number } | null) {
    this.#marked = marked;
    this.#drawMarks();
  }

  annotate(id: AnnotationId) {
    this.#annotation = id;
    this.element.dataset.annotation = id;
    this.#drawMarks();
  }

  /** Emphasise the notes with these ids, or stop when given null. */
  highlight(sounding: Set<string> | null) {
    this.element.classList.toggle('is-playing', sounding !== null);
    for (const [id, note] of this.#notes()) {
      note.classList.toggle('is-sounding', sounding?.has(id.split(TIED)[0]) ?? false);
    }
  }

  async #engrave() {
    if (!this.#score) return;
    const request = ++this.#request;
    let markup: string;
    try {
      markup = await this.#engraver.engrave({
        mei: toMei(this.#score),
        width: this.#width,
        staffSpace: this.#width < 520 ? STAFF_SPACE.narrow : STAFF_SPACE.wide,
      });
    } catch (error) {
      console.error(error);
      this.#message.textContent = 'The score could not be drawn. Reload the page to try again.';
      this.#message.hidden = false;
      return;
    }
    if (request !== this.#request) return; // a newer score is on its way

    const before = this.#positions();
    this.#engraving.replaceChildren(fromMarkup(markup));
    this.#message.hidden = true;
    this.#drawMarks();
    if (this.#isNew) this.#glideFrom(before);
    this.#isNew = false;
  }

  #notes(): Map<string, SVGGElement> {
    const notes = this.#engraving.querySelectorAll<SVGGElement>('g.note');
    return new Map([...notes].map((note) => [note.id, note]));
  }

  /** The centre of each notehead, in pixels from the score's top left. */
  #positions(): Map<string, Point> {
    const origin = this.element.getBoundingClientRect();
    return new Map([...this.#notes()].map(([id, note]) => {
      const box = (note.querySelector('.notehead') ?? note).getBoundingClientRect();
      return [id, {
        x: box.x + box.width / 2 - origin.x,
        y: box.y + box.height / 2 - origin.y,
      }];
    }));
  }

  #glideFrom(before: Map<string, Point>) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const after = this.#positions();
    for (const [id, note] of this.#notes()) {
      const [from, to] = [before.get(id), after.get(id)];
      const zoom = note.getScreenCTM()?.a;
      if (!from || !to || !zoom) continue;
      const shift = `translate(${(from.x - to.x) / zoom}px, ${(from.y - to.y) / zoom}px)`;
      note.animate([{ transform: shift }, { transform: 'none' }], GLIDE);
    }
  }

  #drawMarks() {
    const positions = this.#positions();
    const draw = (
      connections: Connection[], shape: (connection: Connection, from: Point, to: Point) => SVGElement[],
    ) => connections.flatMap((connection) => {
      const [from, to] = [connection.from, connection.to]
        .map((id) => positions.get(this.#score?.held.get(id) ?? id));
      // Notes on different systems run right to left. Leave those unmarked.
      return from && to && from.x < to.x ? shape(connection, from, to) : [];
    });

    const marked = this.#marked ? intervalConnections(this.#marked.model, this.#marked.slot) : [];
    const connections = this.#score ? connectionsFor(this.#annotation, this.#score.model) : [];
    this.#marks.replaceChildren(
      ...draw(marked, (...place) => [drawHighlight(...place)]),
      ...draw(connections, drawConnection),
    );
  }
}
