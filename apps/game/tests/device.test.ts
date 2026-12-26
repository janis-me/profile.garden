import { describe, expect, it } from 'vitest';
import { type DeviceSignals, defaultsFor } from '../src/app/device.ts';
import { VIEW_DISTANCE } from '../src/settings.ts';

const pc = (gpu: string, more: Partial<DeviceSignals> = {}): DeviceSignals => ({
  touch: false,
  cores: 8,
  memory: 16,
  gpu,
  ...more,
});
const quality = (s: DeviceSignals) => defaultsFor(s).quality;

describe('defaultsFor', () => {
  it('gives a desktop the full look at the usual view distance', () => {
    const full = { quality: 'high', viewDistance: VIEW_DISTANCE.default };
    expect(defaultsFor(pc('nvidia blackwell '))).toEqual(full);
    expect(defaultsFor(pc('amd rdna-2 '))).toEqual(full);
    expect(defaultsFor(pc('apple metal-3 '))).toEqual(full);
  });

  it('goes easy on phones and tablets, whatever else they say', () => {
    const phone = defaultsFor(pc('', { touch: true }));
    expect(phone.quality).toBe('low');
    expect(phone.viewDistance).toBeLessThan(VIEW_DISTANCE.default);
    expect(quality(pc('qualcomm adreno-7xx '))).toBe('low');
    expect(quality(pc('arm valhall '))).toBe('low');
    expect(quality(pc('mali-g710'))).toBe('low');
  });

  it('knows the graphics inside Intel processors from its cards', () => {
    expect(quality(pc('intel gen-12lp '))).toBe('low');
    expect(quality(pc('angle (intel, mesa intel(r) uhd graphics 620 (kbl gt2), opengl 4.6)'))).toBe('low');
    expect(quality(pc('intel xe-2hpg '))).toBe('high');
    expect(quality(pc('angle (intel, intel(r) arc(tm) a770 graphics direct3d11)'))).toBe('high');
  });

  it('draws least when the processor has to draw', () => {
    const software = defaultsFor(pc('angle (google, vulkan 1.3.0 (swiftshader device (subzero)), swiftshader driver)'));
    expect(software.quality).toBe('low');
    expect(software.viewDistance).toBeLessThan(defaultsFor(pc('', { touch: true })).viewDistance);
    expect(defaultsFor(pc('llvmpipe (llvm 19.1.7, 256 bits)'))).toEqual(software);
  });

  it('judges by the rest of the computer when the browser hides the graphics card', () => {
    expect(quality(pc('', { cores: null, memory: null }))).toBe('high');
    expect(quality(pc('', { memory: null }))).toBe('high');
    expect(quality(pc('', { cores: 4 }))).toBe('low');
    expect(quality(pc('', { memory: 4 }))).toBe('low');
    // an old processor with a good card
    expect(quality(pc('nvidia pascal ', { cores: 4 }))).toBe('high');
  });
});
