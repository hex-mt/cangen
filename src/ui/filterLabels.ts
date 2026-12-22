/** How each facet and its options are worded. */
import type { FacetId, MatchMode, Option } from '../filters';
import { describeMotion, entryName, melodicName, signed } from '../theory/intervals';
import { jvType } from '../theory/patterns';
import { allRootSequences } from '../theory/rootSequences';
import { VOICE_PAIRS } from '../theory/voicePairs';

interface FacetLabels {
  title: string;
  hint: string;
  /** The option as written on its button. */
  option: (value: Option) => string;
  /** The option in words, for its tooltip. */
  describe: (value: Option) => string;
  /** The option once it stands alone, among the active filters. */
  chip?: (value: Option) => string;
  modes?: Record<MatchMode, string>;
}

const byId = <T extends { id: string }>(items: T[]) =>
  new Map<Option, T>(items.map((item) => [item.id, item]));
const pairs = byId(VOICE_PAIRS);
const roots = byId(allRootSequences());

/** Model, Jv and entry options are always numbers. */
const numeric = (write: (value: number) => string) => (value: Option) => write(Number(value));

export const LABELS: Record<FacetId, FacetLabels> = {
  model: {
    title: 'Melodic model',
    hint: 'The melodic intervals of the two-note model.',
    option: numeric(melodicName),
    describe: numeric(describeMotion),
    modes: { any: 'Contains any', only: 'Uses only' },
  },
  voicePair: {
    title: 'Voice pair',
    hint: 'Where the pattern can sit in a larger texture.',
    option: (id) => pairs.get(id)!.label,
    describe: (id) => pairs.get(id)!.detail,
  },
  jv: {
    title: 'Vertical shift (Jv)',
    hint: 'The index the pattern elaborates at.',
    option: numeric(signed),
    describe: numeric((jv) => `${jvType(jv) === 1 ? 'First' : 'Second'} type`),
    chip: numeric((jv) => `Jv ${signed(jv)}`),
  },
  entry: {
    title: 'Entry intervals',
    hint: 'From one voice to the next, whichever begins.',
    option: numeric(entryName),
    describe: numeric(describeMotion),
    modes: { any: 'Contains any', only: 'Uses only' },
    chip: numeric((interval) => `Entry ${entryName(interval)}`),
  },
  root: {
    title: 'Root sequence',
    hint: 'Root motions the verticals can be mapped onto.',
    option: String,
    describe: (id) => roots.get(id)!.name ?? roots.get(id)!.motion.map(describeMotion).join(', '),
  },
};
