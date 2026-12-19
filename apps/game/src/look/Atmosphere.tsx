// Sky, fog and lights of the scene. The sun casts cascaded shadows (three's CSMShadowNode): sharp near the player,
// coarser further out, none past SHADOW_DISTANCE, where the fog has already taken most of the contrast.
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import * as THREE from 'three/webgpu';
import { AMBIENT_LIGHT, createFogNode, SUN_DIRECTION, SUN_LIGHT, skyNode } from './atmosphere.ts';

const SHADOW_DISTANCE = 280;
const SHADOW_MAP = 2048;

export function Atmosphere({ viewDistance, shadows }: { viewDistance: number; shadows: boolean }) {
  const { scene } = useThree();
  useEffect(() => {
    scene.backgroundNode = skyNode;
    scene.fogNode = createFogNode(viewDistance);
    return () => {
      scene.backgroundNode = null;
      scene.fogNode = null;
    };
  }, [scene, viewDistance]);
  return (
    <>
      <hemisphereLight args={[AMBIENT_LIGHT.sky, AMBIENT_LIGHT.ground, AMBIENT_LIGHT.intensity]} />
      <Sun shadows={shadows} />
    </>
  );
}

function Sun({ shadows }: { shadows: boolean }) {
  const { scene } = useThree();
  const light = useMemo(() => {
    const l = new THREE.DirectionalLight(SUN_LIGHT.color, SUN_LIGHT.intensity);
    // only the direction matters: the cascades place their own shadow cameras around the view
    l.position.copy(SUN_DIRECTION).multiplyScalar(100);
    if (shadows) {
      l.castShadow = true;
      l.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
      l.shadow.camera.near = 1;
      l.shadow.camera.far = 1200;
      l.shadow.bias = -0.0003;
      l.shadow.normalBias = 0.05;
      const csm = new CSMShadowNode(l, { cascades: 3, maxFar: SHADOW_DISTANCE, mode: 'practical', lightMargin: 120 });
      csm.fade = true;
      l.shadow.shadowNode = csm;
    }
    return l;
  }, [shadows]);
  useEffect(() => {
    scene.add(light, light.target);
    return () => {
      scene.remove(light, light.target);
      light.dispose();
    };
  }, [scene, light]);
  return null;
}
