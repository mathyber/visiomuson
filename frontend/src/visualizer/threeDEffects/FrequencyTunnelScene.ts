import type * as ThreeNS from 'three';
import type { AudioData } from '@shared/audioData.js';
import { BaseThreeDScene, type ThreeDEffectDefinition, type ThreeDEffectParams } from './BaseThreeDScene.js';

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

interface TunnelRing {
  mesh: ThreeNS.Mesh;
  material: ThreeNS.MeshStandardMaterial;
}

const RING_SPACING = 1.1;
const FLOW_SPEED = 2.2;
const FADE_ZONE = 0.12; // fraction of tunnel length faded in/out at the far wrap seam
const PATH_TURNS = 1.4; // how many times the tunnel corkscrews over its own length
const PATH_RADIUS = 0.6; // how far the tube winds off the center axis

export class FrequencyTunnelScene extends BaseThreeDScene {
  readonly name = 'Frequency Tunnel';

  private group!: ThreeNS.Group;
  private geometry!: ThreeNS.BufferGeometry;
  private rings: TunnelRing[] = [];
  private ringCount = 0;

  build(scene: ThreeNS.Scene, camera: ThreeNS.PerspectiveCamera, THREE: typeof ThreeNS, params: ThreeDEffectParams): void {
    camera.position.set(0, 0, 1.5);
    camera.fov = 70;
    camera.updateProjectionMatrix();

    this.ringCount = clampInt(params.ringCount, 8, 80, 32);
    const tunnelLength = this.ringCount * RING_SPACING;
    // Fades far rings into black — the single biggest cue that this is a receding 3D space, not flat concentric circles.
    scene.fog = new THREE.Fog(0x000000, RING_SPACING * 1.5, tunnelLength * 0.85);

    // Thicker, higher-segment tube than a "flat ring" needs — visible curvature is what sells the 3D read once tilted.
    this.geometry = new THREE.TorusGeometry(1, 0.09, 12, 64);
    this.group = new THREE.Group();
    this.rings = [];
    for (let i = 0; i < this.ringCount; i++) {
      const material = new THREE.MeshStandardMaterial({
        metalness: 0.35,
        roughness: 0.25,
        transparent: true,
        emissive: 0x000000,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      this.group.add(mesh);
      this.rings.push({ mesh, material });
    }
    scene.add(this.group);

    // Headlight-style point light travelling with the camera, so near rings pick up a bright specular glint.
    const headlight = new THREE.PointLight(0xffffff, 3, tunnelLength * 0.6);
    headlight.position.set(0, 0, 1.5);
    scene.add(headlight);
  }

  update(camera: ThreeNS.PerspectiveCamera, timeSec: number, audioData: AudioData | null, palette: string[], params: ThreeDEffectParams): void {
    const speed = clampNum(params.speed, 0.1, 4, 1);
    const twist = clampNum(params.twist, 0, 2, 0.4);
    const pulseAmount = clampNum(params.pulseAmount, 0, 2, 0.8);
    const bands = audioData?.octaveBands;
    const bass = audioData?.bass ?? 0;

    const tunnelLength = this.ringCount * RING_SPACING;
    const flow = timeSec * speed * FLOW_SPEED;

    // Rotating the whole (now off-axis) path around Z reads as the tunnel corkscrewing —
    // rotating a lone ring around its own hole-axis is a no-op on a plain torus, so this
    // only actually does something because the per-ring path offset below breaks that symmetry.
    this.group.rotation.z = timeSec * twist * 0.3;
    camera.rotation.z = Math.sin(timeSec * 0.15) * 0.05;

    for (let i = 0; i < this.ringCount; i++) {
      const { mesh, material } = this.rings[i];
      const rawZ = i * RING_SPACING - flow;
      const wrapped = ((rawZ % tunnelLength) + tunnelLength) % tunnelLength;
      const z = -wrapped;
      const depthT = wrapped / tunnelLength; // 0 = at camera, 1 = far end

      // Winding path: the tube curls off-axis with depth instead of running straight down Z,
      // so rings sweep across the frame as they approach — real parallax, not just scaling up.
      const pathAngle = depthT * Math.PI * 2 * PATH_TURNS;
      mesh.position.set(
        Math.sin(pathAngle) * PATH_RADIUS,
        Math.cos(pathAngle * 0.7) * PATH_RADIUS,
        z,
      );

      // Tilt each ring off dead-on so its tube surface catches the light as a visible curve, not a flat disc.
      mesh.rotation.x = 0.35 + Math.sin(i * 0.6) * 0.25;
      mesh.rotation.y = Math.cos(i * 0.45 + timeSec * 0.15) * 0.3;

      const bandIdx = bands ? Math.min(bands.length - 1, Math.floor((i / this.ringCount) * bands.length)) : 0;
      const bandEnergy = bands ? bands[bandIdx] : bass;

      const radius = 0.9 + bandEnergy * pulseAmount * 1.3;
      mesh.scale.set(radius, radius, 1);

      const color = palette.length > 0 ? palette[i % palette.length] : '#4fc3f7';
      material.color.set(color);
      material.emissive.set(color);
      material.emissiveIntensity = 0.5 + bandEnergy * 1.5;

      // Fade near/far wrap seam so rings don't visibly pop in/out.
      const nearFade = Math.min(1, depthT / FADE_ZONE);
      const farFade = Math.min(1, (1 - depthT) / FADE_ZONE);
      material.opacity = Math.max(0, Math.min(nearFade, farFade, 1));
    }
  }

  dispose(): void {
    this.geometry.dispose();
    for (const ring of this.rings) ring.material.dispose();
  }

  needsRebuild(params: ThreeDEffectParams): boolean {
    return this.ringCount !== clampInt(params.ringCount, 8, 80, 32);
  }
}

export const frequencyTunnelDefinition: ThreeDEffectDefinition = {
  ctor: FrequencyTunnelScene,
  icon: '◎',
  label: { en: 'Frequency Tunnel (3D)', ru: 'Частотный тоннель (3D)' },
  audioBias: { bassBoost: 1.3, trebleBoost: 1.15, speed: 1.2 },
  params: {
    ringCount: {
      type: 'number',
      label: { en: 'Ring count', ru: 'Кол-во колец' },
      default: 32,
      min: 8,
      max: 80,
      step: 1,
      ui: 'slider',
    },
    speed: {
      type: 'number',
      label: { en: 'Flight speed', ru: 'Скорость полёта' },
      default: 1,
      min: 0.1,
      max: 4,
      step: 0.1,
      ui: 'slider',
    },
    twist: {
      type: 'number',
      label: { en: 'Twist', ru: 'Закрутка' },
      default: 0.4,
      min: 0,
      max: 2,
      step: 0.05,
      ui: 'slider',
    },
    pulseAmount: {
      type: 'number',
      label: { en: 'Audio pulse', ru: 'Реакция на аудио' },
      default: 0.8,
      min: 0,
      max: 2,
      step: 0.05,
      ui: 'slider',
    },
  },
};
