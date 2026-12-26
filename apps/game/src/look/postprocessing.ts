// The frame after the scene render, as one TSL node graph (three's RenderPipeline; runs on WebGPU and on the WebGL2
// fallback): ambient occlusion, bloom, tone mapping, a colour grade and anti-aliasing.

import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import {
  dot,
  Fn,
  float,
  length,
  mix,
  mrt,
  normalView,
  output,
  packNormalToRGB,
  pass,
  renderOutput,
  sample,
  screenUV,
  smoothstep,
  uniform,
  unpackRGBToNormal,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { reveal } from './reveal.ts';

export interface PostOptions {
  /** Screen-space ambient occlusion at half resolution. */
  ao: boolean;
  /** A soft glow around bright things. */
  bloom: boolean;
  /** SMAA (sharper, a little more expensive) instead of FXAA. */
  smaa: boolean;
}

type Node = THREE.Node<'vec3'>;

const grade = {
  /** Below 1 opens up the shadows and middle tones, towards the light colours of the map. */
  gamma: uniform(0.86),
  /** 1 keeps the colours; above 1 is more saturated. */
  saturation: uniform(1.12),
  contrast: uniform(1.06),
  /** Added to shadows and multiplied into highlights, as linear rgb. */
  lift: uniform(new THREE.Color(0.006, 0.004, 0.012)),
  gain: uniform(new THREE.Color(1.03, 1.0, 0.95)),
  vignette: uniform(0.22),
  aoStrength: uniform(0.75),
  bloomStrength: uniform(0.18),
};

/** Colour grade in display space: gamma, saturation, contrast around mid grey, lift and gain, and a soft vignette. */
const graded = Fn(([color]: [Node]) => {
  const open = color.max(0).pow(vec3(grade.gamma));
  const luma = dot(open, vec3(0.2126, 0.7152, 0.0722));
  const saturated = mix(vec3(luma), open, grade.saturation);
  const contrasted = saturated.sub(0.5).mul(grade.contrast).add(0.5);
  const lifted = contrasted.mul(grade.gain).add(grade.lift);
  const edge = smoothstep(0.45, 1.1, length(screenUV.sub(0.5)).mul(1.4));
  return lifted.mul(float(1).sub(edge.mul(grade.vignette))).clamp(0, 1);
});

export function createRenderPipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  options: PostOptions,
): THREE.RenderPipeline {
  const scenePass = pass(scene, camera);
  let color: Node = scenePass.getTextureNode('output').rgb;
  if (options.ao) {
    scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView) }));
    // 8 bits per channel are enough for normals and halve the bandwidth
    scenePass.getTexture('normal').type = THREE.UnsignedByteType;
    const normals = scenePass.getTextureNode('normal');
    const aoPass = ao(
      scenePass.getTextureNode('depth'),
      sample(uv => unpackRGBToNormal(normals.sample(uv))),
      camera,
    );
    aoPass.resolutionScale = 0.5;
    aoPass.radius.value = 1.2;
    aoPass.distanceFallOff.value = 0.8;
    aoPass.thickness.value = 1.5;
    // it would draw what the fog hides at the start
    const strength = grade.aoStrength.mul(smoothstep(20, 120, reveal.sight));
    color = color.mul(mix(float(1), aoPass.getTextureNode().x, strength));
  }
  const hdr = options.bloom ? color.add(bloom(vec4(color, 1), grade.bloomStrength, 0.45, 0.82).rgb) : color;
  const display = vec4(graded(renderOutput(vec4(hdr, 1)).rgb), 1);

  const pipeline = new THREE.RenderPipeline(renderer);
  // tone mapping and sRGB happen in renderOutput above, so the grade sees display colours
  pipeline.outputColorTransform = false;
  pipeline.outputNode = options.smaa ? smaa(display) : fxaa(display);
  return pipeline;
}
