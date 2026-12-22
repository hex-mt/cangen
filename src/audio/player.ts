/** Plays a score's voices with the Web Audio API. */
import { type Pitch, TuningMap } from 'meantonal';
import { type VoiceId, VOICE_IDS } from '../score/realise';
import type { Score } from '../score/score';

/** Seconds per unit, by the unit's note value. */
const UNIT_LENGTH: Record<number, number> = { 2: 0.62, 4: 0.42, 8: 0.24, 16: 0.14 };
const LEAD_IN = 0.06;
const TUNING = TuningMap.fromEDO(12);

interface Timbre {
  wave: OscillatorType;
  pan: number;
  level: number;
  cutoff: [start: number, end: number];
}

const TIMBRES: Record<VoiceId, Timbre> = {
  voice2: { wave: 'triangle', pan: -0.5, level: 0.22, cutoff: [2000, 750] },
  voice1: { wave: 'sawtooth', pan: 0.5, level: 0.13, cutoff: [1000, 500] },
};

type TimeListener = (unit: number | null) => void;

export class Player {
  #context: AudioContext | null = null;
  #output: GainNode | null = null;
  #frame = 0;
  #onTime: TimeListener = () => {};

  get isPlaying() {
    return this.#output !== null;
  }

  /** onTime is called as each unit begins, then with null at the end. */
  play({ voices, unit, length }: Score, onTime: TimeListener) {
    this.stop();
    // Browsers only allow audio after a click, so the context is made here.
    const context = (this.#context ??= new AudioContext());
    void context.resume();
    const output = new GainNode(context);
    output.connect(context.destination);
    this.#output = output;
    this.#onTime = onTime;

    const start = context.currentTime + LEAD_IN;
    const seconds = UNIT_LENGTH[unit];
    for (const voice of VOICE_IDS) {
      for (const { pitch, onset, duration } of voices[voice]) {
        playNote(output, pitch, TIMBRES[voice], start + onset * seconds, duration * seconds);
      }
    }
    this.#follow(context, start, seconds, length);
  }

  stop() {
    const output = this.#output;
    if (!output) return;
    cancelAnimationFrame(this.#frame);
    this.#output = null;
    // A short fade avoids a click.
    output.gain.setTargetAtTime(0, output.context.currentTime, 0.015);
    setTimeout(() => output.disconnect(), 120);
    this.#onTime(null);
  }

  /** Report each unit of time as it passes. */
  #follow(context: AudioContext, start: number, seconds: number, end: number) {
    let current = -1;
    const tick = () => {
      const unit = Math.floor((context.currentTime - start) / seconds);
      if (unit >= end) {
        this.stop();
        return;
      }
      if (unit !== current && unit >= 0) {
        current = unit;
        this.#onTime(unit);
      }
      this.#frame = requestAnimationFrame(tick);
    };
    tick();
  }
}

function playNote(output: GainNode, pitch: Pitch, timbre: Timbre, start: number, length: number) {
  const { context } = output;
  const { wave, pan, level, cutoff } = timbre;
  const end = start + length;
  const oscillator = new OscillatorNode(context, { type: wave, frequency: TUNING.toHz(pitch) });
  const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: cutoff[0] });
  const envelope = new GainNode(context, { gain: 0 });
  const panner = new StereoPannerNode(context, { pan });

  filter.frequency.setValueAtTime(cutoff[0], start);
  filter.frequency.linearRampToValueAtTime(cutoff[1], end);
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(level, start + 0.02);
  envelope.gain.linearRampToValueAtTime(level * 0.65, end - 0.05);
  envelope.gain.linearRampToValueAtTime(0, end);

  oscillator.connect(filter).connect(envelope).connect(panner).connect(output);
  oscillator.start(start);
  oscillator.stop(end);
}
