import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Counts what the engine asks of Web Audio. */
function fakeAudio() {
  const calls = { contexts: 0, sources: 0, fetches: 0 };
  const state = { now: 'running' };
  const param = { setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
  class Context {
    public destination = {};
    public sampleRate = 10;
    public currentTime = 0;
    public constructor() {
      calls.contexts++;
      state.now = 'running';
    }
    public get state() {
      return state.now;
    }
    public createGain = () => ({ gain: param, connect: (to: object) => to });
    public createBuffer = () => ({ getChannelData: () => new Float32Array(30) });
    public decodeAudioData = () => Promise.resolve({});
    public suspend = () => {
      state.now = 'suspended';
      return Promise.resolve();
    };
    public resume = () => {
      state.now = 'running';
      return Promise.resolve();
    };
  }
  class AudioNode {
    public gain = param;
    public connect = (to: object) => to;
    public start = () => {
      calls.sources++;
    };
  }
  vi.stubGlobal('AudioContext', Context);
  for (const name of ['AudioBufferSourceNode', 'BiquadFilterNode', 'GainNode']) {
    vi.stubGlobal(name, AudioNode);
  }
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('fetch', () => {
    calls.fetches++;
    return Promise.resolve(new Response(''));
  });
  return { calls, state };
}

describe('sound engine', () => {
  let audio: ReturnType<typeof fakeAudio>;
  beforeEach(() => {
    vi.resetModules();
    audio = fakeAudio();
  });
  afterEach(() => vi.unstubAllGlobals());
  const engine = async () => (await import('../src/sound/engine.ts')).sound;

  it('starts and loads nothing while it is off, and starts at once when it is turned on', async () => {
    const sound = await engine();
    sound.setVolume(0);
    sound.start();
    sound.play('click');
    expect(audio.calls).toEqual({ contexts: 0, sources: 0, fetches: 0 });
    sound.setVolume(0.6);
    expect(audio.calls.contexts).toBe(1);
    expect(audio.calls.fetches).toBeGreaterThan(0);
  });

  it('waits for a click or a key before it starts', async () => {
    const sound = await engine();
    sound.setVolume(0.6);
    expect(audio.calls.contexts).toBe(0);
    sound.start();
    expect(audio.calls.contexts).toBe(1);
  });

  it('stands still when it is turned off, also for the page coming back and another click', async () => {
    const sound = await engine();
    sound.setVolume(0.6);
    sound.start();
    const { sources } = audio.calls;
    sound.setVolume(0);
    expect(audio.state.now).toBe('suspended');
    sound.awake(true);
    sound.start();
    expect(audio.state.now).toBe('suspended');
    // before the browser has suspended it
    audio.state.now = 'running';
    sound.play('step sand');
    expect(audio.calls.sources).toBe(sources);
    sound.setVolume(0.6);
    expect(audio.calls.contexts).toBe(1);
    expect(audio.state.now).toBe('running');
  });
});
