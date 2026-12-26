// What the device can do, for the settings a player starts with, and the graphics interface to draw with. These are a few
// plain signals and no benchmark: governor.ts adapts the resolution to what the device really manages. The library for
// this, detect-gpu, loads tables of benchmarks from a CDN and knows GPUs only by the name WebGL gives them, which
// Safari and Firefox hide.
import { isTouch } from '../ui/touch.ts';

export interface DeviceSignals {
  /** The main pointer is a finger: phones and tablets. */
  touch: boolean;
  /** Logical processors. */
  cores: number | null;
  /** Memory (GB, a rough step); only Chromium tells. */
  memory: number | null;
  /** All that the browser says about the graphics card, in lower case. Often only its maker, or nothing. */
  gpu: string;
}

/** Settings that depend on the device (settings.ts). */
export interface DeviceDefaults {
  quality: 'high' | 'low';
  viewDistance: number;
}

const DEFAULTS = {
  strong: { quality: 'high', viewDistance: 760 },
  weak: { quality: 'low', viewDistance: 500 },
  /** Drawn by the processor. */
  software: { quality: 'low', viewDistance: 250 },
} as const satisfies Record<string, DeviceDefaults>;

const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software/;
const MOBILE = /adreno|qualcomm|mali|\barm\b|powervr|img-tec|xclipse/;
/** Intel's own names: its graphics cards are Arc, or an architecture that ends in hp or hpg. */
const INTEL_CARD = /\barc\b|hpg?\b/;
/** A computer with less than this is an old or a small one. */
const FEW_CORES = 4;
const LITTLE_MEMORY = 4;

export function defaultsFor({ touch, cores, memory, gpu }: DeviceSignals): DeviceDefaults {
  if (SOFTWARE.test(gpu)) {
    return DEFAULTS.software;
  }
  if (touch || MOBILE.test(gpu) || (gpu.includes('intel') && !INTEL_CARD.test(gpu))) {
    return DEFAULTS.weak;
  }
  if (gpu.includes('nvidia')) {
    return DEFAULTS.strong;
  }
  const small = (cores !== null && cores <= FEW_CORES) || (memory !== null && memory <= LITTLE_MEMORY);
  return small ? DEFAULTS.weak : DEFAULTS.strong;
}

/** The parts of WebGPU and of navigator that TypeScript's DOM types do not have. */
interface Browser {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  gpu?: {
    requestAdapter(options: { powerPreference: 'high-performance' }): Promise<{
      info?: { vendor: string; architecture: string; description: string; isFallbackAdapter?: boolean };
    } | null>;
  };
}

/** What draws on WebGPU; null when there is no WebGPU or only a software one. */
async function webgpuName({ gpu }: Browser): Promise<string | null> {
  const adapter = await gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  if (!adapter) {
    return null;
  }
  const { info } = adapter;
  const name = info ? `${info.vendor} ${info.architecture} ${info.description}`.toLowerCase() : '';
  return info?.isFallbackAdapter || SOFTWARE.test(name) ? null : name;
}

/** What draws on WebGL2; empty when the browser hides it. */
function webglName(): string {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  const names = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = gl?.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) as unknown;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return typeof name === 'string' ? name.toLowerCase() : '';
}

export interface Device {
  signals: DeviceSignals;
  /**
   * Draw with WebGL2: asked for, or because WebGPU is missing or drawn by the processor. Software WebGPU
   * (SwiftShader) shows nothing but the sky, and its WebGL2 the whole world.
   */
  webgl: boolean;
}

export async function readDevice(forceWebGL: boolean): Promise<Device> {
  const browser = navigator as Browser;
  const webgpu = forceWebGL ? null : await webgpuName(browser);
  return {
    signals: {
      touch: isTouch(),
      cores: browser.hardwareConcurrency ?? null,
      memory: browser.deviceMemory ?? null,
      gpu: webgpu ?? webglName(),
    },
    webgl: webgpu === null,
  };
}
