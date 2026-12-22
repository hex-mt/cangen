/** Writes a score as MEI, the format Verovio engraves. */
import { type TonalContext } from 'meantonal';
import { signed } from '../theory/intervals';
import { signatureOf } from '../theory/pitch';
import { VOICE_IDS, type VoiceId } from './realise';
import { noteValue } from './rhythm';
import type { Score } from './score';
import { barLengthOf, writeOut, type Written } from './written';

const ACCIDENTALS: Record<string, string> = { '-2': 'ff', '-1': 'f', 0: 'n', 1: 's', 2: 'x' };

export function toMei(score: Score): string {
  const barLength = barLengthOf(score);
  const barCount = Math.ceil(score.length / barLength);
  const written = { voice1: writeOut(score, 'voice1'), voice2: writeOut(score, 'voice2') };
  // Control events count in beats of the metre, or quarter notes without one.
  const beatsPerUnit = (score.meter?.unit ?? 4) / score.unit;

  const bars = Array.from({ length: barCount }, (_, bar) => {
    const layers = VOICE_IDS.map((voice, index) => {
      const notes = written[voice].filter((note) => note.bar === bar);
      return `<layer n="${index + 1}">${beamed(notes, score, voice)}</layer>`;
    });
    const ties = VOICE_IDS.flatMap((voice) => written[voice].flatMap((note, index, all) =>
      (note.bar === bar && note.isTied
        ? [`<tie type="${voice}" startid="#${note.id}" endid="#${all[index + 1].id}"/>`] : [])));
    const figures = score.figures
      .filter(({ onset }) => Math.floor(onset / barLength) === bar)
      .map(({ onset, interval }) =>
        `<harm staff="1" place="below" tstamp="${1 + (onset % barLength) * beatsPerUnit}">${signed(interval)}</harm>`);
    // The sequence could go on, so the last bar is left open.
    const barline = bar === barCount - 1 ? ' right="invis"' : '';
    return `<measure n="${bar + 1}"${barline}><staff n="1">${layers.join('')}</staff>${ties.join('')}${figures.join('')}</measure>`;
  });

  const meter = score.meter
    ? `<meterSig count="${score.meter.count}" unit="${score.meter.unit}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">
<meiHead><fileDesc><titleStmt><title>${score.title}</title></titleStmt><pubStmt/></fileDesc></meiHead>
<music><body><mdiv><score>
<scoreDef><staffGrp><staffDef n="1" lines="5"><clef shape="G" line="2"/><keySig sig="${signature(score.context)}"/>${meter}</staffDef></staffGrp></scoreDef>
<section>${bars.join('\n')}</section>
</score></mdiv></body></music></mei>`;
}

/** A beat in units: a quarter note, or a dotted one in compound metres. */
function beatLength({ meter, unit }: Score): number {
  const isCompound = meter?.unit === 8 && meter.count % 3 === 0;
  return isCompound ? (unit * 3) / 8 : unit / 4;
}

/** Join neighbouring short notes that fall in the same beat. */
function beamed(notes: Written[], score: Score, voice: VoiceId): string {
  const beat = beatLength(score);
  const beatOf = ({ onset }: Written) => Math.floor(onset / beat);
  const isShort = ({ note, duration }: Written) => note && noteValue(duration, score.unit).dur >= 8;
  const groups: Written[][] = [];
  for (const note of notes) {
    const group = groups[groups.length - 1];
    if (group && isShort(note) && isShort(group[0]) && beatOf(note) === beatOf(group[0])) group.push(note);
    else groups.push([note]);
  }
  return groups.map((group) => {
    const content = group.map((note) => element(note, voice, score)).join('');
    return group.length > 1 ? `<beam type="${voice}">${content}</beam>` : content;
  }).join('');
}

function element({ id, note, duration }: Written, voice: VoiceId, { unit, context }: Score): string {
  const { dur, dots } = noteValue(duration, unit);
  const value = `type="${voice}" dur="${dur}"${dots ? ` dots="${dots}"` : ''}`;
  if (!note) return `<rest ${value}/>`;

  const { pitch } = note;
  const { accidental } = pitch;
  const inKey = pitch.snapTo(context).accidental === accidental;
  // An accidental the signature already covers is recorded but not printed.
  const attribute = inKey ? 'accid.ges' : 'accid';
  const accid = inKey && accidental === 0 ? '' : ` ${attribute}="${ACCIDENTALS[accidental]}"`;
  return `<note xml:id="${id}" ${value} pname="${pitch.letter.toLowerCase()}" oct="${pitch.octave}"${accid}/>`;
}

function signature(context: TonalContext): string {
  const fifths = signatureOf(context);
  return fifths === 0 ? '0' : `${Math.abs(fifths)}${fifths > 0 ? 's' : 'f'}`;
}
