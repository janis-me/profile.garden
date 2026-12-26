// Reads the picture on the screen, through the same post-processing, at any size. The render loop (app/App.tsx) says
// what draws it; the photo mode and automated screenshots use it.
import * as THREE from 'three/webgpu';

/** What draws the game's picture. */
interface View {
  renderer: THREE.WebGPURenderer;
  camera: THREE.PerspectiveCamera;
  render(): void;
}

/** A picture other than the one on the screen: its size in pixels and its vertical field of view in degrees. */
export interface Shot {
  width: number;
  height: number;
  fov: number;
}

let view: View | null = null;
const size = new THREE.Vector2();

export function setView(v: View | null): void {
  view = v;
}

/**
 * Draws a frame and has it read from the canvas at once, because the browser keeps it only until the end of the task.
 * With a `shot`, the renderer takes that size for this one frame and goes back before anything is shown; the game's
 * next frame then fills the canvas again. `read` should encode the canvas (`toBlob`, `toDataURL`): drawing a WebGPU
 * canvas into another one gives nothing in Chromium with Vulkan.
 */
export function drawPicture<T>(read: (canvas: HTMLCanvasElement) => T, shot?: Shot): T {
  if (!view) {
    throw new Error('nothing is drawn yet');
  }
  const { renderer, camera, render } = view;
  const { fov, aspect } = camera;
  const ratio = renderer.getPixelRatio();
  renderer.getSize(size);
  if (shot) {
    renderer.setDrawingBufferSize(shot.width, shot.height, 1);
    camera.fov = shot.fov;
    camera.aspect = shot.width / shot.height;
    camera.updateProjectionMatrix();
  }
  try {
    render();
    return read(renderer.domElement);
  } finally {
    if (shot) {
      renderer.setDrawingBufferSize(size.x, size.y, ratio);
      camera.fov = fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
  }
}
