// Generic WebGL/Three.js runtime for "3d" layers. Scene-specific logic lives entirely in
// frontend/src/visualizer/threeDEffects/*.ts (one class per effect, mirrors shared/effects/BaseEffect.ts) —
// this file only owns what's common to every 3D effect: canvas/renderer/camera/base-lighting setup,
// lazy module loading, resize, and dispatching build()/update()/dispose() to the active scene instance.
// Shared by both render paths (VisualizerEngine, OfflineRenderWorker) and the picker preview via
// OffscreenCanvas, which both the main thread and workers support — see CLAUDE.md's
// "Adding new Layer fields" checklist.
// Still a diagnostic prototype (see CLAUDE.md context) — used to test whether WebGL layers
// are worth building out further.
import type * as ThreeNS from 'three';
import type { AudioData } from '@shared/audioData.js';
import { THREE_D_REGISTRY, type ThreeDEffectName } from './threeDEffects/registry.js';
import type { BaseThreeDScene } from './threeDEffects/BaseThreeDScene.js';

export interface Test3dLayerState {
  canvas: OffscreenCanvas;
  renderer: ThreeNS.WebGLRenderer;
  scene: ThreeNS.Scene;
  camera: ThreeNS.PerspectiveCamera;
  sceneInstance: BaseThreeDScene;
  effectName: ThreeDEffectName;
  w: number;
  h: number;
}

let threeModulePromise: Promise<typeof ThreeNS> | null = null;

/** Lazily loads three.js so it never bloats the main bundle unless a 3D layer is actually used. */
export function loadThreeModule(): Promise<typeof ThreeNS> {
  threeModulePromise ??= import('three');
  return threeModulePromise;
}

export function buildTest3dLayerState(
  THREE: typeof ThreeNS,
  effectName: ThreeDEffectName,
  w: number,
  h: number,
  params: Record<string, unknown>,
): Test3dLayerState {
  const canvas = new OffscreenCanvas(w, h);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, w / Math.max(1, h), 0.1, 100);
  camera.position.set(0, 0, 9);

  // Baseline lighting every scene gets for free; effects may add more of their own in build().
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
  dirLight.position.set(3, 5, 6);
  scene.add(dirLight);

  const sceneInstance = new THREE_D_REGISTRY[effectName].ctor();
  sceneInstance.build(scene, camera, THREE, params);

  return { canvas, renderer, scene, camera, sceneInstance, effectName, w, h };
}

/** Whether the cached state must be torn down and rebuilt (effect switched, or a structural param changed) vs. just re-rendered. */
export function test3dStateNeedsRebuild(
  state: Test3dLayerState,
  effectName: ThreeDEffectName,
  params: Record<string, unknown>,
): boolean {
  if (state.effectName !== effectName) return true;
  return state.sceneInstance.needsRebuild(params);
}

export function disposeTest3dLayerState(state: Test3dLayerState): void {
  state.sceneInstance.dispose();
  state.renderer.dispose();
}

/**
 * Renders one frame and returns the backing canvas for `drawImage`. `timeSec` is elapsed
 * audio/preview time so preview/recording/export stay in sync. `contentScale` is
 * `Layer.generatorContentScale` (default 1) — applied as `camera.zoom` *before* this frame's
 * render, not as a post-render raster shrink: the scene's clipping happens against the camera's
 * frustum during render, so a raster-level shrink of an already-rendered frame can't recover
 * geometry the frustum already cut off at the old (zoom 1) framing, it would just shrink the
 * still-clipped result. Driving `camera.zoom` re-renders with a wider effective view instead, so
 * content that was clipped at scale 1 actually becomes visible, pulled inward.
 */
export function renderTest3dLayer(
  state: Test3dLayerState,
  w: number,
  h: number,
  timeSec: number,
  audioData: AudioData | null,
  palette: string[],
  params: Record<string, unknown>,
  contentScale = 1,
): OffscreenCanvas {
  if (state.w !== w || state.h !== h) {
    state.renderer.setSize(w, h, false);
    state.camera.aspect = w / Math.max(1, h);
    state.w = w;
    state.h = h;
  }
  state.sceneInstance.update(state.camera, timeSec, audioData, palette, params);
  state.camera.zoom = contentScale;
  state.camera.updateProjectionMatrix();
  state.renderer.render(state.scene, state.camera);
  return state.canvas;
}
