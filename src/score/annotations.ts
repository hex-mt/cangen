/** Labels drawn over the engraved score, joining one note to another. */
import { entryName, melodicName } from '../theory/intervals';
import { type CanonicModel, lengthOf, verticalsOf } from '../theory/model';
import { svg } from '../ui/dom';
import type { VoiceId } from './realise';
import { noteId } from './score';

export type AnnotationId = 'verticals' | 'model' | 'entry' | 'none';

export const ANNOTATIONS: { id: AnnotationId; label: string }[] = [
  { id: 'verticals', label: 'Verticals' },
  { id: 'model', label: 'Model' },
  { id: 'entry', label: 'Entries' },
  { id: 'none', label: 'None' },
];

export interface Point {
  x: number;
  y: number;
}

export interface Connection {
  from: string;
  to: string;
  label: string;
  /** Which side of the line the label sits on. */
  side: 'above' | 'below';
  style: VoiceId | 'neutral';
}

/** One interval of a model, where each voice first has it. */
export function intervalConnections(model: CanonicModel, slot: number): Connection[] {
  const label = melodicName(model.intervals[slot]);
  const [from, to] = [model.starts[slot], model.starts[slot] + lengthOf(model, slot)]
    .map((time) => time / model.span);
  return [
    { from: noteId('voice2', from), to: noteId('voice2', to), label, side: 'below', style: 'voice2' },
    { from: noteId('voice1', from + 1), to: noteId('voice1', to + 1), label, side: 'above', style: 'voice1' },
  ];
}

/** Verticals are part of the engraving itself, so they need nothing here. */
export function connectionsFor(id: AnnotationId, model: CanonicModel): Connection[] {
  if (id === 'model') {
    // One statement of the model in each voice, half a cycle apart.
    return model.intervals.flatMap((_, slot) => intervalConnections(model, slot));
  }
  if (id === 'entry') {
    const half = model.intervals.length / 2;
    const sum = (intervals: readonly number[]) => intervals.reduce((total, interval) => total + interval, 0);
    const toVoice1 = verticalsOf(model)[half] + sum(model.intervals.slice(0, half));
    const toVoice2 = sum(model.intervals) - toVoice1;
    return [
      { from: noteId('voice2', 0), to: noteId('voice1', 1), label: entryName(toVoice1), side: 'above', style: 'neutral' },
      { from: noteId('voice1', 1), to: noteId('voice2', 2), label: entryName(toVoice2), side: 'above', style: 'neutral' },
    ];
  }
  return [];
}

/** A soft highlight around an interval, from its first note to its last. */
export function drawHighlight({ style }: Connection, a: Point, b: Point): SVGElement {
  const margin = 11;
  return svg('rect', {
    class: `mark-highlight ${style}`,
    x: Math.min(a.x, b.x) - margin,
    y: Math.min(a.y, b.y) - margin,
    width: Math.abs(b.x - a.x) + margin * 2,
    height: Math.abs(b.y - a.y) + margin * 2,
    rx: margin,
  });
}

/** A dashed line that stops short of both noteheads, with its label beside it. */
export function drawConnection({ label, side, style }: Connection, a: Point, b: Point): SVGElement[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const along = (ratio: number): Point => ({ x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio });
  const gap = Math.min(13 / length, 0.3);
  const [start, end, middle] = [along(gap), along(1 - gap), along(0.5)];
  const direction = side === 'above' ? 1 : -1;
  const offset = {
    x: ((b.y - a.y) / length) * 14 * direction,
    y: ((a.x - b.x) / length) * 14 * direction,
  };
  return [
    svg('path', { class: `mark-line ${style}`, d: `M${start.x} ${start.y}L${end.x} ${end.y}` }),
    svg('text', { class: `mark-text ${style}`, x: middle.x + offset.x, y: middle.y + offset.y + 5 }, label),
  ];
}
