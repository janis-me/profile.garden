import type { TemplateSet } from '@profile-garden/assets';
import { Canvas, extend, type ThreeToJSXElements, useFrame, useThree } from '@react-three/fiber';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import * as THREE from 'three/webgpu';
import { TemplateBaker } from '../assets/TemplateBaker.tsx';
import { FlyCamera } from '../player/FlyCamera.tsx';
import type { Settings } from '../settings.ts';
import { World } from '../world/World.tsx';
import { Hud } from './Hud.tsx';
import type { Game } from './load.ts';
import { createFrameStats, type FrameStats } from './stats.ts';
import { useGame } from './useGame.ts';

declare module '@react-three/fiber' {
  interface ThreeElements extends Omit<ThreeToJSXElements<typeof THREE>, 'pMREMGenerator'> {}
}
// R3F's JSX elements for the WebGPU build of three
extend(THREE as never);

// physics and the character controller are large and only needed for walking
const Walker = lazy(() => import('../player/Walker.tsx').then(m => ({ default: m.Walker })));

const SKY = new THREE.Color('#b9d3e6');
/** Fog starts and ends at these shares of the view distance; the far plane sits a little beyond. */
const FOG_NEAR = 0.68;
const FOG_FAR = 1.03;
const FAR_PLANE = 1.2;

export function App({ settings }: { settings: Settings }) {
  const [stats] = useState(createFrameStats);
  const [templates, setTemplates] = useState<TemplateSet | null>(null);
  const state = useGame(settings, templates);

  const view = settings.viewDistance;
  const createRenderer = useCallback(
    async (props: object) => {
      const renderer = new THREE.WebGPURenderer({
        ...(props as ConstructorParameters<typeof THREE.WebGPURenderer>[0]),
        antialias: true,
        forceWebGL: settings.forceWebGL,
        powerPreference: 'high-performance',
      });
      await renderer.init();
      return renderer;
    },
    [settings.forceWebGL],
  );
  return (
    <>
      <Canvas
        camera={{ fov: 60, near: 0.5, far: view * FAR_PLANE }}
        gl={createRenderer}
        scene={{ background: SKY, fog: new THREE.Fog(SKY, view * FOG_NEAR, view * FOG_FAR) }}
      >
        <hemisphereLight args={['#dfefff', '#6b5a3a', 1.4]} />
        <directionalLight position={[300, 400, 150]} intensity={2.2} color="#fff2dc" />
        <RenderLoop stats={stats} />
        {templates === null && <TemplateBaker onBaked={setTemplates} />}
        {state.phase === 'ready' && <Scene game={state.game} settings={settings} />}
      </Canvas>
      {state.phase === 'ready' ? (
        <Hud game={state.game} stats={stats} settings={settings} />
      ) : (
        <p className="overlay status">{state.message}</p>
      )}
    </>
  );
}

function Scene({ game, settings }: { game: Game; settings: Settings }) {
  return (
    <>
      <World manager={game.manager} signs={game.signs} player={game.player} />
      {settings.mode === 'walk' ? (
        <Suspense fallback={null}>
          <Walker manager={game.manager} player={game.player} />
        </Suspense>
      ) : (
        <FlyCamera player={game.player} />
      )}
    </>
  );
}

/**
 * Renders the frame itself (a frame callback with a priority replaces R3F's own render), so the renderer's counters can be
 * read right after the render, before the next frame resets them.
 */
function RenderLoop({ stats }: { stats: FrameStats }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    if (!import.meta.env.DEV) {
      return;
    }
    // automated screenshots: page.screenshot() does not capture a WebGPU canvas in headless Chromium
    const w = window as { __capture?: () => string };
    w.__capture = () => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/png');
    };
    return () => {
      delete w.__capture;
    };
  }, [gl, scene, camera]);
  useFrame((_, delta) => {
    gl.render(scene, camera);
    const renderer = gl as unknown as THREE.WebGPURenderer;
    const backend = renderer.backend as { isWebGPUBackend?: boolean };
    stats.backend = backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    stats.fps = stats.fps * 0.95 + (1 / Math.max(delta, 1e-3)) * 0.05;
    stats.drawCalls = renderer.info.render.drawCalls;
    stats.triangles = renderer.info.render.triangles;
  }, 1);
  return null;
}
