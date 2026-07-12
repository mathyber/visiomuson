// WebGL/Three.js scene builders for "3d" layers (registered in shared/threeD/registry.ts).
// Shared by both render paths (VisualizerEngine, OfflineRenderWorker) and the picker preview
// via OffscreenCanvas, which both the main thread and workers support — see CLAUDE.md's
// "Adding new Layer fields" checklist.
// Still a diagnostic prototype (see CLAUDE.md context) — used to test whether WebGL layers
// are worth building out further.
import type * as ThreeNS from 'three';
import type { AudioData } from '@shared/audioData.js';
import type { Test3dSceneKind } from '@shared/threeD/registry.js';

interface BaseState {
  canvas: OffscreenCanvas;
  renderer: ThreeNS.WebGLRenderer;
  scene: ThreeNS.Scene;
  camera: ThreeNS.PerspectiveCamera;
  w: number;
  h: number;
}

interface GridState extends BaseState {
  kind: 'grid';
  group: ThreeNS.Group;
  geometry: ThreeNS.BufferGeometry;
  materials: ThreeNS.MeshStandardMaterial[];
  count: number;
  geometryKind: string;
}

interface TunnelRing {
  mesh: ThreeNS.Mesh;
  material: ThreeNS.MeshStandardMaterial;
}

interface TunnelState extends BaseState {
  kind: 'tunnel';
  group: ThreeNS.Group;
  geometry: ThreeNS.BufferGeometry;
  rings: TunnelRing[];
  ringCount: number;
}

export type Test3dLayerState = GridState | TunnelState;

let threeModulePromise: Promise<typeof ThreeNS> | null = null;

/** Lazily loads three.js so it never bloats the main bundle unless a 3D layer is actually used. */
export function loadThreeModule(): Promise<typeof ThreeNS> {
  threeModulePromise ??= import('three');
  return threeModulePromise;
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function createBaseScene(THREE: typeof ThreeNS, w: number, h: number): BaseState {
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

  return { canvas, renderer, scene, camera, w, h };
}

// ── Grid: a grid of spinning objects, audio-pulsed on bass ─────────────────

function buildGridGeometry(THREE: typeof ThreeNS, kind: string): ThreeNS.BufferGeometry {
  switch (kind) {
    case 'box': return new THREE.BoxGeometry(1, 1, 1);
    case 'sphere': return new THREE.SphereGeometry(0.65, 24, 16);
    case 'torus':
    default: return new THREE.TorusGeometry(0.5, 0.22, 16, 32);
  }
}

function buildGridState(THREE: typeof ThreeNS, w: number, h: number, params: Record<string, unknown>): GridState {
  const base = createBaseScene(THREE, w, h);
  const count = clampInt(params.count, 1, 500, 50);
  const geometryKind = String(params.geometry ?? 'torus');

  const geometry = buildGridGeometry(THREE, geometryKind);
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
  base.scene.add(group);

  return { ...base, kind: 'grid', group, geometry, materials, count, geometryKind };
}

function renderGrid(state: GridState, timeSec: number, audioData: AudioData | null, palette: string[]): void {
  if (palette.length > 0) {
    for (let i = 0; i < state.materials.length; i++) {
      state.materials[i].color.set(palette[i % palette.length]);
    }
  }
  state.group.rotation.y = timeSec * 0.6;
  state.group.rotation.x = timeSec * 0.35;
  state.group.scale.setScalar(1 + (audioData?.bass ?? 0) * 0.5);
}

// ── Tunnel: rings flying toward camera, radius/color driven by the spectrum ─

const TUNNEL_RING_SPACING = 1.1;

function buildTunnelState(THREE: typeof ThreeNS, w: number, h: number, params: Record<string, unknown>): TunnelState {
  const base = createBaseScene(THREE, w, h);
  base.camera.position.set(0, 0, 1.5);
  base.camera.fov = 70;
  base.camera.updateProjectionMatrix();

  const ringCount = clampInt(params.ringCount, 8, 80, 32);
  const tunnelLength = ringCount * TUNNEL_RING_SPACING;
  // Fades far rings into black — the single biggest cue that this is a receding 3D space, not flat concentric circles.
  base.scene.fog = new THREE.Fog(0x000000, TUNNEL_RING_SPACING * 1.5, tunnelLength * 0.85);

  // Thicker, higher-segment tube than a "flat ring" needs — visible curvature is what sells the 3D read once tilted.
  const geometry = new THREE.TorusGeometry(1, 0.09, 12, 64);
  const group = new THREE.Group();
  const rings: TunnelRing[] = [];
  for (let i = 0; i < ringCount; i++) {
    const material = new THREE.MeshStandardMaterial({
      metalness: 0.35,
      roughness: 0.25,
      transparent: true,
      emissive: 0x000000,
    });
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    rings.push({ mesh, material });
  }
  base.scene.add(group);

  // Headlight-style point light travelling with the camera, so near rings pick up a bright specular glint.
  const headlight = new THREE.PointLight(0xffffff, 3, tunnelLength * 0.6);
  headlight.position.set(0, 0, 1.5);
  base.scene.add(headlight);

  return { ...base, kind: 'tunnel', group, geometry, rings, ringCount };
}

const TUNNEL_FLOW_SPEED = 2.2;
const TUNNEL_FADE_ZONE = 0.12; // fraction of tunnel length faded in/out at the far wrap seam
const TUNNEL_PATH_TURNS = 1.4; // how many times the tunnel corkscrews over its own length
const TUNNEL_PATH_RADIUS = 0.6; // how far the tube winds off the center axis

function renderTunnel(state: TunnelState, timeSec: number, audioData: AudioData | null, palette: string[], params: Record<string, unknown>): void {
  const speed = clampNum(params.speed, 0.1, 4, 1);
  const twist = clampNum(params.twist, 0, 2, 0.4);
  const pulseAmount = clampNum(params.pulseAmount, 0, 2, 0.8);
  const bands = audioData?.octaveBands;
  const bass = audioData?.bass ?? 0;

  const ringCount = state.ringCount;
  const tunnelLength = ringCount * TUNNEL_RING_SPACING;
  const flow = timeSec * speed * TUNNEL_FLOW_SPEED;

  // Rotating the whole (now off-axis) path around Z reads as the tunnel corkscrewing —
  // rotating a lone ring around its own hole-axis is a no-op on a plain torus, so this
  // only actually does something because the per-ring path offset below breaks that symmetry.
  state.group.rotation.z = timeSec * twist * 0.3;
  state.camera.rotation.z = Math.sin(timeSec * 0.15) * 0.05;

  for (let i = 0; i < ringCount; i++) {
    const { mesh, material } = state.rings[i];
    const rawZ = i * TUNNEL_RING_SPACING - flow;
    const wrapped = ((rawZ % tunnelLength) + tunnelLength) % tunnelLength;
    const z = -wrapped;
    const depthT = wrapped / tunnelLength; // 0 = at camera, 1 = far end

    // Winding path: the tube curls off-axis with depth instead of running straight down Z,
    // so rings sweep across the frame as they approach — real parallax, not just scaling up.
    const pathAngle = depthT * Math.PI * 2 * TUNNEL_PATH_TURNS;
    mesh.position.set(
      Math.sin(pathAngle) * TUNNEL_PATH_RADIUS,
      Math.cos(pathAngle * 0.7) * TUNNEL_PATH_RADIUS,
      z,
    );

    // Tilt each ring off dead-on so its tube surface catches the light as a visible curve, not a flat disc.
    mesh.rotation.x = 0.35 + Math.sin(i * 0.6) * 0.25;
    mesh.rotation.y = Math.cos(i * 0.45 + timeSec * 0.15) * 0.3;

    const bandIdx = bands ? Math.min(bands.length - 1, Math.floor((i / ringCount) * bands.length)) : 0;
    const bandEnergy = bands ? bands[bandIdx] : bass;

    const radius = 0.9 + bandEnergy * pulseAmount * 1.3;
    mesh.scale.set(radius, radius, 1);

    const color = palette.length > 0 ? palette[i % palette.length] : '#4fc3f7';
    material.color.set(color);
    material.emissive.set(color);
    material.emissiveIntensity = 0.5 + bandEnergy * 1.5;

    // Fade near/far wrap seam so rings don't visibly pop in/out.
    const nearFade = Math.min(1, depthT / TUNNEL_FADE_ZONE);
    const farFade = Math.min(1, (1 - depthT) / TUNNEL_FADE_ZONE);
    material.opacity = Math.max(0, Math.min(nearFade, farFade, 1));
  }
}

// ── Shared entry points ─────────────────────────────────────────────────────

export function buildTest3dLayerState(
  THREE: typeof ThreeNS,
  sceneKind: Test3dSceneKind,
  w: number,
  h: number,
  params: Record<string, unknown>,
): Test3dLayerState {
  return sceneKind === 'tunnel'
    ? buildTunnelState(THREE, w, h, params)
    : buildGridState(THREE, w, h, params);
}

/** Whether the cached state was built for a different scene/geometry and must be rebuilt (vs. just re-rendered). */
export function test3dStateNeedsRebuild(
  state: Test3dLayerState,
  sceneKind: Test3dSceneKind,
  params: Record<string, unknown>,
): boolean {
  if (state.kind !== sceneKind) return true;
  if (state.kind === 'grid') {
    return state.count !== clampInt(params.count, 1, 500, 50)
      || state.geometryKind !== String(params.geometry ?? 'torus');
  }
  return state.ringCount !== clampInt(params.ringCount, 8, 80, 32);
}

export function disposeTest3dLayerState(state: Test3dLayerState): void {
  state.geometry.dispose();
  if (state.kind === 'grid') {
    for (const material of state.materials) material.dispose();
  } else {
    for (const ring of state.rings) ring.material.dispose();
  }
  state.renderer.dispose();
}

/** Renders one frame and returns the backing canvas for `drawImage`. Motion is a pure function of time/audio for preview↔export consistency, matching the rest of the render pipeline. */
export function renderTest3dLayer(
  state: Test3dLayerState,
  w: number,
  h: number,
  timeSec: number,
  audioData: AudioData | null,
  palette: string[],
  params: Record<string, unknown>,
): OffscreenCanvas {
  if (state.w !== w || state.h !== h) {
    state.renderer.setSize(w, h, false);
    state.camera.aspect = w / Math.max(1, h);
    state.camera.updateProjectionMatrix();
    state.w = w;
    state.h = h;
  }
  if (state.kind === 'grid') {
    renderGrid(state, timeSec, audioData, palette);
  } else {
    renderTunnel(state, timeSec, audioData, palette, params);
  }
  state.renderer.render(state.scene, state.camera);
  return state.canvas;
}
