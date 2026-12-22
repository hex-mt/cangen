/** A small picture of an elaboration: its steps, and where the interval ends. */

const WIDTH = 120;
const HEIGHT = 40;
const MARGIN = 6;

/**
 * Returns markup covering an interval and the one after it, `length` and
 * `nextLength` units long.
 */
export function rhythmShape(
  interval: number, onsets: readonly number[], length: number, nextLength: number,
): string {
  const total = length + nextLength;
  const xOf = (time: number) => (time / total) * WIDTH;
  const rise = (HEIGHT - MARGIN * 2) / onsets.length;
  const yOf = (step: number) => (interval < 0 ? MARGIN + step * rise : HEIGHT - MARGIN - step * rise);

  const line = (step: number, from: number, to: number, isStructural: boolean) =>
    `<path class="rhythm-line${isStructural ? ' is-structural' : ''}" d="M${xOf(from) + 1} ${yOf(step)}H${xOf(to) - 1}"/>`;

  const times = [0, ...onsets, total];
  const lines = times.slice(0, -1).map((time, step) =>
    line(step, time, times[step + 1], step === 0 || step === onsets.length));
  // A suspension is the part held past the end of its interval.
  const arrival = onsets[onsets.length - 1];
  if (arrival > length) lines.push(line(onsets.length - 1, length, arrival, false));
  return `<svg class="rhythm-shape" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">${
    lines.join('')}<path class="rhythm-bar" d="M${xOf(length)} 0V${HEIGHT}"/></svg>`;
}
