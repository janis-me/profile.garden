import type { TemplateSet } from '@profile-garden/assets';
import { KeyboardControls } from '@react-three/drei';
import { Canvas, extend, type ThreeToJSXElements, useFrame, useThree } from '@react-three/fiber';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three/webgpu';
import { TemplateBaker } from '../assets/TemplateBaker.tsx';
import { Residents } from '../avatar/Residents.tsx';
import { usePlayerFigure } from '../avatar/usePlayerFigure.ts';
import { Visitors } from '../avatar/Visitors.tsx';
import { Wings } from '../life/Wings.tsx';
import { Atmosphere } from '../look/Atmosphere.tsx';
import { drawPicture, setView } from '../look/capture.ts';
import { createRenderPipeline, type PostOptions } from '../look/postprocessing.ts';
import { MapCamera } from '../map/MapCamera.tsx';
import { PhotoCamera } from '../photo/PhotoCamera.tsx';
import { FlyCamera } from '../player/FlyCamera.tsx';
import { GameCamera } from '../player/GameCamera.tsx';
import { MOVE_KEYS } from '../player/keys.ts';
import { MouseLook } from '../player/MouseLook.tsx';
import { Playground } from '../playground/Playground.tsx';
import { EditMode } from '../plot/EditMode.tsx';
import { PlotFocus } from '../plot/PlotFocus.tsx';
import { useStore } from '../plot/store.ts';
import { PlotScreens } from '../screens/PlotScreens.tsx';
import { type UrlOptions, usePrefs, VIEW_DISTANCE } from '../settings.ts';
import { Soundscape } from '../sound/Soundscape.tsx';
import { RINGS } from '../world/lod.ts';
import { World } from '../world/World.tsx';
import { defaultsFor, readDevice } from './device.ts';
import { Hud } from './Hud.tsx';
import { Intro } from './Intro.tsx';
import { useIntro } from './intro.ts';
import { LoadingScreen } from './LoadingScreen.tsx';
import type { Game } from './load.ts';
import { Resolution } from './Resolution.tsx';
import { Rising } from './Rising.tsx';
import { createFrameStats, type FrameStats } from './stats.ts';
import { useUi } from './ui.ts';
import { useGame } from './useGame.ts';

declare module '@react-three/fiber' {
  interface ThreeElements extends Omit<ThreeToJSXElements<typeof THREE>, 'pMREMGenerator'> {}
}
// R3F's JSX elements for the WebGPU build of three
extend(THREE as never);

// physics and the character controller are large; they load while the world does
const walker = import('../player/Walker.tsx').then(m => ({ default: m.Walker }));
const Walker = lazy(() => walker);

/** The far plane sits a little beyond the view distance, where the fog is already opaque. */
const FAR_PLANE = 1.2;

/**
 * Whether to draw with WebGL2, once the device is known; its default settings are in use by then, so nothing is built
 * for others first.
 */
function useWebGL(forceWebGL: boolean): boolean | null {
  const [webgl, setWebGL] = useState<boolean | null>(null);
  useEffect(() => {
    void readDevice(forceWebGL).then(device => {
      usePrefs.getState().setDefaults(defaultsFor(device.signals));
      setWebGL(device.webgl);
    });
  }, [forceWebGL]);
  return webgl;
}

export function App({ options }: { options: UrlOptions }) {
  const webgl = useWebGL(options.forceWebGL);
  const [stats] = useState(createFrameStats);
  const [templates, setTemplates] = useState<TemplateSet | null>(null);
  const state = useGame(options, templates);

  // the first frames of the world are slow on every device
  const arrived = useIntro(s => s.stage === 'done');
  const view = usePrefs(s => s.viewDistance);
  const high = usePrefs(s => s.quality === 'high');
  const post = useMemo<PostOptions>(() => ({ ao: high, bloom: high, smaa: high }), [high]);
  const createRenderer = useCallback(
    async (props: object) => {
      const renderer = new THREE.WebGPURenderer({
        ...(props as ConstructorParameters<typeof THREE.WebGPURenderer>[0]),
        // anti-aliasing happens in post (SMAA or FXAA), after the scene pass
        antialias: false,
        forceWebGL: webgl === true,
        powerPreference: 'high-performance',
      });
      await renderer.init();
      return renderer;
    },
    [webgl],
  );
  return (
    <>
      {webgl === null ? null : (
        <Canvas
          camera={{ fov: 60, near: 0.5, far: VIEW_DISTANCE.default * FAR_PLANE }}
          gl={createRenderer}
          shadows={high ? 'percentage' : false}
        >
          <FarPlane viewDistance={view} />
          <Atmosphere shadows={high} />
          <RenderLoop stats={stats} post={post} />
          {arrived && <Resolution />}
          {templates === null && <TemplateBaker onBaked={setTemplates} />}
          {state.phase === 'ready' && <Scene game={state.game} />}
        </Canvas>
      )}
      {state.phase === 'ready' ? <Hud game={state.game} stats={stats} webgl={webgl === true} /> : null}
      <LoadingScreen state={state} />
    </>
  );
}

function Scene({ game }: { game: Game }) {
  const quality = usePrefs(s => s.quality);
  const view = usePrefs(s => s.viewDistance);
  useEffect(() => game.manager.setViewDistance(view), [game, view]);
  useEffect(() => game.manager.setRings(RINGS[quality]), [game, quality]);
  // in edit mode the editor owns the plot, and the free camera uses the card's keys to fly
  const editing = useStore(game.editor.store, s => s.phase !== 'off');
  const walking = useUi(s => s.camera === 'walk');
  return (
    <>
      <World
        manager={game.manager}
        cover={game.cover}
        grass={quality === 'high'}
        profiles={game.profiles}
        player={game.player}
      />
      <Rising>
        <Residents game={game} />
        <Visitors game={game} />
        <Playground game={game} />
        <PlotScreens game={game} />
      </Rising>
      <Wings player={game.player} ground={game.manager} />
      <Soundscape game={game} />
      <Intro game={game} />
      <GameCamera />
      <PhotoCamera player={game.player} manager={game.manager} />
      <MapCamera player={game.player} />
      <KeyboardControls map={MOVE_KEYS}>
        <Controller game={game} />
      </KeyboardControls>
      {editing || !walking ? null : <PlotFocus game={game} />}
    </>
  );
}

/** Moves the far plane with the view distance; it sits a little beyond it, where the fog is already opaque. */
function FarPlane({ viewDistance }: { viewDistance: number }) {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  useEffect(() => {
    camera.far = viewDistance * FAR_PLANE;
    camera.updateProjectionMatrix();
  }, [camera, viewDistance]);
  return null;
}

/** What drives the camera: edit mode replaces the walker or the free camera, which come back where it left off. */
function Controller({ game }: { game: Game }) {
  const editing = useStore(game.editor.store, s => s.phase !== 'off');
  const camera = useUi(s => s.camera);
  const colliders = usePrefs(s => s.debug.colliders);
  const me = usePlayerFigure(game);
  if (editing) {
    return <EditMode editor={game.editor} seed={game.snapshot.manifest.seed} geoms={game.items} />;
  }
  return (
    <>
      <MouseLook />
      {camera === 'fly' ? (
        <FlyCamera player={game.player} bounds={game.snapshot.manifest.bounds} />
      ) : (
        <Suspense fallback={null}>
          <Walker
            manager={game.manager}
            snapshot={game.snapshot}
            player={game.player}
            characters={game.characters}
            figure={me?.figure ?? null}
            colliders={colliders}
          />
        </Suspense>
      )}
    </>
  );
}

/**
 * Renders the frame itself through the post-processing pipeline (a frame callback with a priority replaces R3F's own
 * render), so the renderer's counters can be read right after the render, before the next frame resets them.
 */
function RenderLoop({ stats, post }: { stats: FrameStats; post: PostOptions }) {
  const { gl, scene, camera } = useThree();
  const renderer = gl as unknown as THREE.WebGPURenderer;
  const pipeline = useMemo(() => createRenderPipeline(renderer, scene, camera, post), [renderer, scene, camera, post]);
  useEffect(() => () => pipeline.dispose(), [pipeline]);
  useEffect(() => {
    setView({ renderer, camera: camera as THREE.PerspectiveCamera, render: () => pipeline.render() });
    if (import.meta.env.DEV) {
      // automated screenshots: page.screenshot() does not capture a WebGPU canvas in headless Chromium
      (window as { __capture?: () => string }).__capture = () => drawPicture(canvas => canvas.toDataURL('image/png'));
    }
    return () => setView(null);
  }, [renderer, camera, pipeline]);
  useFrame((_, delta) => {
    pipeline.render();
    const backend = renderer.backend as { isWebGPUBackend?: boolean };
    stats.backend = backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    stats.fps = stats.fps * 0.95 + (1 / Math.max(delta, 1e-3)) * 0.05;
    stats.drawCalls = renderer.info.render.drawCalls;
    stats.triangles = renderer.info.render.triangles;
  }, 1);
  return null;
}
