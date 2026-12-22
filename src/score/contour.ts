/** A small outline of both voices, for scanning many patterns at once. */
import type { Pattern } from '../theory/patterns';
import { DISPLAY_LENGTH, realise, VOICE_IDS } from './realise';

const STEP = 1.3;
const COLUMN = 13;
const PADDING = 3;
const REACH = 13; // the furthest any pattern strays from its centre
const WIDTH = COLUMN * (DISPLAY_LENGTH - 1) + PADDING * 2;
const HEIGHT = REACH * 2 * STEP + PADDING * 2;

/** Returns markup rather than elements: the list draws 256 of these. */
export function contourMarkup(pattern: Pattern): string {
  const voices = realise(pattern);
  const lines = VOICE_IDS.map((voice) => {
    const points = voices[voice].map((position, t) =>
      [PADDING + t * COLUMN, (HEIGHT / 2 - position * STEP).toFixed(1)]);
    const dots = points.map(([x, y]) => `M${x} ${y}h0`).join('');
    return `<g class="contour-${voice}"><polyline points="${points.join(' ')}"/><path d="${dots}"/></g>`;
  });
  return `<svg class="contour" viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true">${lines.join('')}</svg>`;
}
