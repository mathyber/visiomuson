// Diagnostic prototype for WebGL/Three.js layer types ("3d" layers, registered in shared/threeD/registry.ts).
// Shared by both render paths (VisualizerEngine, OfflineRenderWorker) via OffscreenCanvas,
// which both the main thread and workers support — see CLAUDE.md's "Adding new Layer fields" checklist.
// Purpose: measure real render cost before deciding whether full 3D support is worth building.
import type * as ThreeNS from 'three';

export interface Test3dLayerState {
  canvas: OffscreenCanvas;
  renderer: ThreeNS.WebGLRenderer;
  scene: ThreeNS.Scene;
  camera: ThreeNS.PerspectiveCamera;
  group: ThreeNS.Group;
  geometry: ThreeNS.BufferGeometry;
  materials: ThreeNS.MeshStandardMaterial[];
  count: number;
  geometryKind: string;
  w: number;
  h: number;
}

let threeModulePromise: Promise<typeof ThreeNS> | null = null;

/** Lazily loads three.js so it never bloats the main bundle unless a 3D layer is actually used. */
export function loadThreeModule(): Promise<typeof ThreeNS> {
  threeModulePromise ??= import('three');
  return threeModulePromise;
}

function buildGeometry(THREE: typeof ThreeNS, kind: string): ThreeNS.BufferGeometry {
  switch (kind) {
    case 'box': return new THREE.BoxGeometry(1, 1, 1);
    case 'sphere': return new THREE.SphereGeometry(0.65, 24, 16);
    case 'torus':
    default: return new THREE.TorusGeometry(0.5, 0.22, 16, 32);
  }
}

export function buildTest3dLayerState(
  THREE: typeof ThreeNS,
  w: number,
  h: number,
  count: number,
  geometryKind: string,
): Test3dLayerState {
  const canvas = new OffscreenCanvas(w, h);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, w / Math.max(1, h), 0.1, 100);
  camera.position.set(0, 0, 9);

  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
  dirLight.position.set(3, 5, 6);
  scene.add(dirLight);

  const geometry = buildGeometry(THREE, geometryKind);
  const group = new THREE.Group();
  const materials: ThreeNS.MeshStandardMaterial[] = [];
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  const spacing = 1.6;
  for (let i = 0; i < count; i++) {
    // Each object gets its own material (vs. one shared material) so the palette
    // can paint them individually — geometry stays shared, so this is still cheap.
    const material = new THREE.MeshStandardMaterial({ metalness: 0.2, roughness: 0.4 });
    materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    const col = i % cols;
    const row = Math.floor(i / cols);
    mesh.position.set((col - (cols - 1) / 2) * spacing, (row - (cols - 1) / 2) * spacing, 0);
    group.add(mesh);
  }
  scene.add(group);

  return { canvas, renderer, scene, camera, group, geometry, materials, count, geometryKind, w, h };
}

export function disposeTest3dLayerState(state: Test3dLayerState): void {
  state.geometry.dispose();
  for (const material of state.materials) material.dispose();
  state.renderer.dispose();
}

function applyPalette(materials: ThreeNS.MeshStandardMaterial[], palette: string[]): void {
  if (palette.length === 0) return;
  for (let i = 0; i < materials.length; i++) {
    materials[i].color.set(palette[i % palette.length]);
  }
}

/** Renders one frame and returns the backing canvas for `drawImage`. Rotation/scale are pure functions of time/audio for preview↔export consistency, matching the rest of the render pipeline. */
export function renderTest3dLayer(
  state: Test3dLayerState,
  w: number,
  h: number,
  timeSec: number,
  bass: number,
  palette: string[],
): OffscreenCanvas {
  if (state.w !== w || state.h !== h) {
    state.renderer.setSize(w, h, false);
    state.camera.aspect = w / Math.max(1, h);
    state.camera.updateProjectionMatrix();
    state.w = w;
    state.h = h;
  }
  applyPalette(state.materials, palette);
  state.group.rotation.y = timeSec * 0.6;
  state.group.rotation.x = timeSec * 0.35;
  state.group.scale.setScalar(1 + bass * 0.5);
  state.renderer.render(state.scene, state.camera);
  return state.canvas;
}
