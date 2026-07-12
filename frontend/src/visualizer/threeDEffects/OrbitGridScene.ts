import type * as ThreeNS from 'three';
import type { AudioData } from '@shared/audioData.js';
import { BaseThreeDScene, type ThreeDEffectDefinition, type ThreeDEffectParams } from './BaseThreeDScene.js';

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

function buildGeometry(THREE: typeof ThreeNS, kind: string): ThreeNS.BufferGeometry {
  switch (kind) {
    case 'box': return new THREE.BoxGeometry(1, 1, 1);
    case 'sphere': return new THREE.SphereGeometry(0.65, 24, 16);
    case 'torus':
    default: return new THREE.TorusGeometry(0.5, 0.22, 16, 32);
  }
}

export class OrbitGridScene extends BaseThreeDScene {
  readonly name = 'Orbit Grid';

  private group!: ThreeNS.Group;
  private geometry!: ThreeNS.BufferGeometry;
  private materials: ThreeNS.MeshStandardMaterial[] = [];
  private count = 0;
  private geometryKind = 'torus';

  build(scene: ThreeNS.Scene, camera: ThreeNS.PerspectiveCamera, THREE: typeof ThreeNS, params: ThreeDEffectParams): void {
    camera.position.set(0, 0, 9);
    camera.fov = 50;
    camera.updateProjectionMatrix();

    this.count = clampInt(params.count, 1, 500, 50);
    this.geometryKind = String(params.geometry ?? 'torus');
    this.geometry = buildGeometry(THREE, this.geometryKind);
    this.group = new THREE.Group();
    this.materials = [];

    const cols = Math.max(1, Math.ceil(Math.sqrt(this.count)));
    const spacing = 1.6;
    for (let i = 0; i < this.count; i++) {
      // Each object gets its own material (vs. one shared material) so the palette
      // can paint them individually — geometry stays shared, so this is still cheap.
      const material = new THREE.MeshStandardMaterial({ metalness: 0.2, roughness: 0.4 });
      this.materials.push(material);
      const mesh = new THREE.Mesh(this.geometry, material);
      const col = i % cols;
      const row = Math.floor(i / cols);
      mesh.position.set((col - (cols - 1) / 2) * spacing, (row - (cols - 1) / 2) * spacing, 0);
      this.group.add(mesh);
    }
    scene.add(this.group);
  }

  update(_camera: ThreeNS.PerspectiveCamera, timeSec: number, audioData: AudioData | null, palette: string[]): void {
    if (palette.length > 0) {
      for (let i = 0; i < this.materials.length; i++) {
        this.materials[i].color.set(palette[i % palette.length]);
      }
    }
    this.group.rotation.y = timeSec * 0.6;
    this.group.rotation.x = timeSec * 0.35;
    this.group.scale.setScalar(1 + (audioData?.bass ?? 0) * 0.5);
  }

  dispose(): void {
    this.geometry.dispose();
    for (const material of this.materials) material.dispose();
  }

  needsRebuild(params: ThreeDEffectParams): boolean {
    return this.count !== clampInt(params.count, 1, 500, 50)
      || this.geometryKind !== String(params.geometry ?? 'torus');
  }
}

export const orbitGridDefinition: ThreeDEffectDefinition = {
  ctor: OrbitGridScene,
  icon: '◈',
  label: { en: 'Orbit Grid (3D)', ru: 'Орбитальная сетка (3D)' },
  audioBias: { bassBoost: 1.2, trebleBoost: 0.8, speed: 1 },
  params: {
    count: {
      type: 'number',
      label: { en: 'Object count', ru: 'Кол-во объектов' },
      default: 50,
      min: 1,
      max: 500,
      step: 1,
      ui: 'slider',
    },
    geometry: {
      type: 'select',
      label: { en: 'Geometry', ru: 'Геометрия' },
      default: 'torus',
      options: [
        { value: 'box', label: { en: 'Box', ru: 'Куб' } },
        { value: 'torus', label: { en: 'Torus', ru: 'Тор' } },
        { value: 'sphere', label: { en: 'Sphere', ru: 'Сфера' } },
      ],
    },
  },
};
