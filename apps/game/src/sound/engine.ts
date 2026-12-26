// Plays all sounds with Web Audio: loops of filtered noise made here (wind, water, wheels) and the effects of effects.ts.
// Browsers start sound only after a click or a key, so nothing is loaded or running before that, nor while the volume
// is 0.
import { SOUNDS } from '@profile-garden/assets';
import { between, type Effect, effect } from './effects.ts';

type Recording = keyof typeof SOUNDS;

/** What effects are made with. Times are those of the audio clock (s). */
export interface Voice {
  /** One of the recordings of a sound, a little higher or lower each time. */
  recording(t: number, name: Recording, gain: number): void;
  tone(t: number, type: OscillatorType, from: number, to: number, seconds: number, gain: number, pan?: number): void;
  /** Noise around a pitch. */
  burst(t: number, hz: number, seconds: number, gain: number): void;
}

/** How loud each loop is now, 0 to 1. */
interface Loops {
  wind: number;
  water: number;
  wheels: number;
}

type LoopName = keyof Loops;

/** Filter of each loop, and its gain at 1. */
const LOOPS: Record<LoopName, { type: BiquadFilterType; hz: number; q: number; gain: number }> = {
  wind: { type: 'lowpass', hz: 340, q: 0.4, gain: 0.1 },
  water: { type: 'bandpass', hz: 950, q: 0.35, gain: 0.16 },
  wheels: { type: 'bandpass', hz: 210, q: 0.8, gain: 0.5 },
};

const BIRD_PAUSE = [1.5, 7] as const;
const NOISE_SECONDS = 3;

/** A recording is played up to this much faster or slower. */
const DETUNE = 0.09;

class SoundEngine implements Voice {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly loops = new Map<LoopName, GainNode>();
  private readonly recordings = new Map<Recording, AudioBuffer[]>();
  private volume = 0;
  /** The player has clicked or pressed a key, so the browser lets sound start. */
  private allowed: boolean = false;
  private nextBird = 0;

  /** 0 to 1; at 0 nothing runs, and nothing is loaded that was not needed before. */
  public setVolume(volume: number): void {
    this.volume = volume;
    const { context, master } = this;
    if (context && master) {
      // loudness is heard roughly as the square root of the gain
      master.gain.setTargetAtTime(volume * volume, context.currentTime, 0.05);
      this.awake(!document.hidden);
    } else if (this.allowed) {
      this.start();
    }
  }

  /** Call from a click or a key press. */
  public start(): void {
    this.allowed = true;
    if (this.context?.state === 'suspended') {
      // a key that browsers do not count (Esc) made it
      this.awake(!document.hidden);
    }
    if (this.context || this.volume === 0) {
      return;
    }
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = this.volume * this.volume;
    master.connect(context.destination);
    const noise = context.createBuffer(1, context.sampleRate * NOISE_SECONDS, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.context = context;
    this.master = master;
    this.noise = noise;
    for (const name of Object.keys(LOOPS) as LoopName[]) {
      const { type, hz, q } = LOOPS[name];
      const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
      const filter = new BiquadFilterNode(context, { type, frequency: hz, Q: q });
      const gain = new GainNode(context, { gain: 0 });
      source.connect(filter).connect(gain).connect(master);
      source.start(0, Math.random() * NOISE_SECONDS);
      this.loops.set(name, gain);
    }
    this.nextBird = context.currentTime + between(...BIRD_PAUSE);
    for (const name of Object.keys(SOUNDS) as Recording[]) {
      void this.load(context, name);
    }
  }

  /** Until a recording is there (or if it never comes) its effect is silent; sound is not worth an error. */
  private async load(context: AudioContext, name: Recording): Promise<void> {
    try {
      const buffers = SOUNDS[name].map(async url => {
        const response = await fetch(url);
        return context.decodeAudioData(await response.arrayBuffer());
      });
      this.recordings.set(name, await Promise.all(buffers));
    } catch (e) {
      console.warn(`sound ${name} did not load`, e);
    }
  }

  /** Silent while the page is in the background. */
  public awake(on: boolean): void {
    const { context } = this;
    if (context) {
      void (on && this.volume > 0 ? context.resume() : context.suspend());
    }
  }

  /** Call every now and then with what is around the player. */
  public update(loops: Loops, birds: boolean): void {
    const { context } = this;
    if (context?.state !== 'running' || this.volume === 0) {
      return;
    }
    const t = context.currentTime;
    for (const [name, node] of this.loops) {
      node.gain.setTargetAtTime(Math.min(1, loops[name]) * LOOPS[name].gain, t, 0.12);
    }
    if (t > this.nextBird) {
      this.nextBird = t + between(...BIRD_PAUSE);
      if (birds) {
        this.play('bird');
      }
    }
  }

  public play(name: Effect): void {
    const { context } = this;
    // the context is suspended a moment after the sounds were turned off
    if (context?.state === 'running' && this.volume > 0) {
      effect(name)(this, context.currentTime);
    }
  }

  public recording(t: number, name: Recording, gain: number): void {
    const { context, master } = this;
    const takes = this.recordings.get(name);
    if (!(context && master && takes)) {
      return;
    }
    const source = new AudioBufferSourceNode(context, {
      buffer: takes[Math.floor(Math.random() * takes.length)],
      playbackRate: between(1 - DETUNE, 1 + DETUNE),
    });
    source.connect(new GainNode(context, { gain })).connect(master);
    source.start(t);
  }

  public tone(t: number, type: OscillatorType, from: number, to: number, seconds: number, gain: number, pan = 0): void {
    const { context, master } = this;
    if (!(context && master)) {
      return;
    }
    const osc = new OscillatorNode(context, { type, frequency: from });
    osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
    this.shape(osc, t, seconds, gain).connect(new StereoPannerNode(context, { pan })).connect(master);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  public burst(t: number, hz: number, seconds: number, gain: number): void {
    const { context, master, noise } = this;
    if (!(context && master && noise)) {
      return;
    }
    const source = new AudioBufferSourceNode(context, { buffer: noise });
    const filter = new BiquadFilterNode(context, { type: 'bandpass', frequency: hz, Q: 0.8 });
    source.connect(filter);
    this.shape(filter, t, seconds, gain).connect(master);
    source.start(t, Math.random() * (NOISE_SECONDS - 1), seconds + 0.05);
  }

  /** In fast, out slowly. */
  private shape(from: AudioNode, t: number, seconds: number, gain: number): GainNode {
    const g = new GainNode(from.context, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    from.connect(g);
    return g;
  }
}

export const sound = new SoundEngine();
