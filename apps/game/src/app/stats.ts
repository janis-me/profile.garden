/** Frame statistics written inside the canvas and read by the HUD. */
export interface FrameStats {
  backend: string;
  fps: number;
  drawCalls: number;
  triangles: number;
}

export const createFrameStats = (): FrameStats => ({ backend: '', fps: 0, drawCalls: 0, triangles: 0 });
