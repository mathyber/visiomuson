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

/** Deterministic PRNG (mulberry32) — particle homes must come out identical every build so preview/export/recording match. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Mode { amp: number; m: number; n: number; phase: number }

/**
 * Closed-form Chladni standing-wave height field (superposition of `cos(mπx)cos(nπy) − cos(nπx)cos(mπy)`
 * terms) plus its analytic gradient — shared math between the plate's vertex shader (GPU) and the sand
 * particles' node-seeking below (CPU), so both agree on where the nodal lines actually are.
 */
function dispAndGrad(x: number, y: number, modes: Mode[]): { d: number; gx: number; gy: number } {
  let d = 0, gx = 0, gy = 0;
  for (let i = 0; i < modes.length; i++) {
    const { amp, m, n, phase } = modes[i]!;
    const mx = m * Math.PI * x + phase;
    const ny = n * Math.PI * y;
    const nx = n * Math.PI * x;
    const my = m * Math.PI * y + phase;
    const cmx = Math.cos(mx), smx = Math.sin(mx);
    const cny = Math.cos(ny), sny = Math.sin(ny);
    const cnx = Math.cos(nx), snx = Math.sin(nx);
    const cmy = Math.cos(my), smy = Math.sin(my);

    d += amp * (cmx * cny - cnx * cmy);
    gx += amp * (-m * Math.PI * smx * cny + n * Math.PI * snx * cmy);
    gy += amp * (-n * Math.PI * cmx * sny + m * Math.PI * cnx * smy);
  }
  return { d, gx, gy };
}

const PLATE_SIZE = 6;
// Fixed (m,n) mode pairs — deliberately asymmetric (not just (k,k+1)) so the resulting figures
// aren't plain grids/checkerboards. `modeComplexity` scales all of them together at render time.
const MODE_PAIRS: Array<[number, number]> = [[1, 2], [2, 3], [1, 3], [3, 4], [2, 5], [4, 5], [3, 5], [5, 6]];
const MODE_COUNT = MODE_PAIRS.length;
// Which of the 30 1/3-octave bands drives each mode's amplitude — spread across the spectrum,
// skipping the noisiest sub-bass/air extremes.
const BAND_INDICES = [2, 6, 9, 13, 16, 20, 23, 27];

const PLATE_VERTEX_SHADER = /* glsl */ `
  uniform float uAmp[${MODE_COUNT}];
  uniform float uM[${MODE_COUNT}];
  uniform float uN[${MODE_COUNT}];
  uniform float uPhase[${MODE_COUNT}];
  uniform float uHalfSize;

  varying float vIntensity;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  const float PI = 3.14159265359;

  void main() {
    float x = position.x / uHalfSize;
    float y = position.y / uHalfSize;

    float disp = 0.0;
    float ddx = 0.0;
    float ddy = 0.0;
    float maxAmp = 0.0001;

    for (int i = 0; i < ${MODE_COUNT}; i++) {
      float a = uAmp[i];
      float m = uM[i];
      float n = uN[i];
      float ph = uPhase[i];
      float mx = m * PI * x + ph;
      float ny = n * PI * y;
      float nx = n * PI * x;
      float my = m * PI * y + ph;
      float cmx = cos(mx), smx = sin(mx);
      float cny = cos(ny), sny = sin(ny);
      float cnx = cos(nx), snx = sin(nx);
      float cmy = cos(my), smy = sin(my);

      disp += a * (cmx * cny - cnx * cmy);
      ddx += a * (-m * PI * smx * cny + n * PI * snx * cmy);
      ddy += a * (-n * PI * cmx * sny + m * PI * cnx * smy);
      maxAmp += a;
    }

    vIntensity = clamp(abs(disp) / maxAmp, 0.0, 1.0);

    vec3 displaced = position + normal * disp;
    vec3 localNormal = normalize(vec3(-ddx / uHalfSize, -ddy / uHalfSize, 1.0));
    vNormalW = normalize(normalMatrix * localNormal);
    vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPos.xyz;

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const PLATE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColorNode;
  uniform vec3 uColorGlow;
  uniform vec3 uColorRim;
  uniform vec3 uLightDir;

  varying float vIntensity;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(gl_FrontFacing ? vNormalW : -vNormalW);
    vec3 L = normalize(uLightDir);
    float diff = max(dot(N, L), 0.4);

    // Gamma-lift the raw intensity so mid/low areas (most of the plate, most of the time)
    // read as lit surface rather than near-black — a flat mix(node, glow, vIntensity) left
    // everything outside the peaks looking gloomy.
    float glowT = pow(vIntensity, 0.6);
    vec3 base = mix(uColorNode, uColorGlow, glowT) + uColorGlow * 0.05;

    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 1.5);
    base += uColorRim * fres * 0.7;

    gl_FragColor = vec4(base * diff, 1.0);
  }
`;

interface PlateUniforms {
  uAmp: { value: Float32Array };
  uM: { value: Float32Array };
  uN: { value: Float32Array };
  uPhase: { value: Float32Array };
  uHalfSize: { value: number };
  uColorNode: { value: ThreeNS.Color };
  uColorGlow: { value: ThreeNS.Color };
  uColorRim: { value: ThreeNS.Color };
  uLightDir: { value: ThreeNS.Vector3 };
}

export class CymaticPlateScene extends BaseThreeDScene {
  readonly name = 'Cymatic Plate';

  private THREE!: typeof ThreeNS;
  private group!: ThreeNS.Group;
  private plateGeometry!: ThreeNS.PlaneGeometry;
  private plateMaterial!: ThreeNS.ShaderMaterial;
  private uniforms!: PlateUniforms;
  private particleGeometry!: ThreeNS.BufferGeometry;
  private particleMaterial!: ThreeNS.PointsMaterial;
  private particlePositions!: Float32Array;
  private particleColors!: Float32Array;
  private particleTint!: Float32Array;
  private homeX!: Float32Array;
  private homeY!: Float32Array;
  private wanderSeed!: Float32Array;
  private paletteColorCache: ThreeNS.Color[] = [];
  private resolution = 96;
  private particleCount = 1800;

  private applyCameraFraming(camera: ThreeNS.PerspectiveCamera, tiltDeg: number, azimuthRad: number): void {
    const fovDeg = 50;
    const aspect = camera.aspect || 16 / 9;
    const vFov = (fovDeg * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const distForWidth = (PLATE_SIZE / 2) / Math.tan(hFov / 2);
    const distForDepth = ((PLATE_SIZE / 2) * 1.2) / Math.tan(vFov / 2);
    const distForHeight = 2.4 / Math.tan(vFov / 2);
    const dist = Math.max(distForWidth, distForDepth, distForHeight, 4) * 1.08;

    const elevRad = (tiltDeg * Math.PI) / 180;
    const horizR = dist * Math.cos(elevRad);
    camera.fov = fovDeg;
    camera.position.set(horizR * Math.sin(azimuthRad), dist * Math.sin(elevRad), horizR * Math.cos(azimuthRad));
    camera.updateProjectionMatrix();
    camera.lookAt(0, 0, 0);
  }

  build(scene: ThreeNS.Scene, camera: ThreeNS.PerspectiveCamera, THREE: typeof ThreeNS, params: ThreeDEffectParams): void {
    this.THREE = THREE;
    this.resolution = clampInt(params.resolution, 32, 160, 96);
    this.particleCount = clampInt(params.particleCount, 300, 3500, 1800);

    this.applyCameraFraming(camera, clampNum(params.cameraTilt, 0, 70, 24), 0);

    this.group = new THREE.Group();
    // Local Z (the plane's face normal) becomes world "up" after this — the plate's own displacement
    // direction and the particles' local z both read as "height" without any per-axis remapping below.
    this.group.rotation.x = -Math.PI / 2;

    this.plateGeometry = new THREE.PlaneGeometry(PLATE_SIZE, PLATE_SIZE, this.resolution, this.resolution);

    this.uniforms = {
      uAmp: { value: new Float32Array(MODE_COUNT) },
      uM: { value: new Float32Array(MODE_COUNT) },
      uN: { value: new Float32Array(MODE_COUNT) },
      uPhase: { value: new Float32Array(MODE_COUNT) },
      uHalfSize: { value: PLATE_SIZE / 2 },
      uColorNode: { value: new THREE.Color('#232b42') },
      uColorGlow: { value: new THREE.Color('#4fc3f7') },
      uColorRim: { value: new THREE.Color('#ffffff') },
      uLightDir: { value: new THREE.Vector3(0.4, 1, 0.6) },
    };

    this.plateMaterial = new THREE.ShaderMaterial({
      uniforms: this.uniforms as unknown as Record<string, ThreeNS.IUniform>,
      vertexShader: PLATE_VERTEX_SHADER,
      fragmentShader: PLATE_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
    });

    this.group.add(new THREE.Mesh(this.plateGeometry, this.plateMaterial));

    // Sand: seeded home positions ("if the plate were silent") that each frame settle toward the
    // nearest nodal line by a fixed, from-scratch Newton search (see update()) — never an accumulated
    // velocity, so a scrubbed/out-of-order timeSec still lands on the exact same grain layout.
    const rand = mulberry32(this.resolution * 1013 + this.particleCount * 7 + 3);
    this.homeX = new Float32Array(this.particleCount);
    this.homeY = new Float32Array(this.particleCount);
    this.wanderSeed = new Float32Array(this.particleCount);
    this.particleTint = new Float32Array(this.particleCount);
    this.particlePositions = new Float32Array(this.particleCount * 3);
    this.particleColors = new Float32Array(this.particleCount * 3);
    for (let i = 0; i < this.particleCount; i++) {
      this.homeX[i] = (rand() * 2 - 1) * 0.92;
      this.homeY[i] = (rand() * 2 - 1) * 0.92;
      this.wanderSeed[i] = rand();
      this.particleTint[i] = 0.75 + rand() * 0.45;
      this.particlePositions[i * 3] = this.homeX[i]! * (PLATE_SIZE / 2);
      this.particlePositions[i * 3 + 1] = this.homeY[i]! * (PLATE_SIZE / 2);
      this.particlePositions[i * 3 + 2] = 0.02;
      this.particleColors[i * 3] = 1;
      this.particleColors[i * 3 + 1] = 1;
      this.particleColors[i * 3 + 2] = 1;
    }
    this.particleGeometry = new THREE.BufferGeometry();
    this.particleGeometry.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleGeometry.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    this.particleMaterial = new THREE.PointsMaterial({ vertexColors: true, size: 0.045, sizeAttenuation: true });
    this.group.add(new THREE.Points(this.particleGeometry, this.particleMaterial));

    scene.add(this.group);
  }

  update(camera: ThreeNS.PerspectiveCamera, timeSec: number, audioData: AudioData | null, palette: string[], params: ThreeDEffectParams): void {
    const waveAmplitude = clampNum(params.waveAmplitude, 0, 3, 1.2);
    const modeComplexity = clampNum(params.modeComplexity, 0.4, 2.5, 1.0);
    const settleSharpness = clampInt(params.settleSharpness, 1, 6, 4);
    const kickStrength = clampNum(params.kickStrength, 0, 3, 1.3);
    const baseTilt = clampNum(params.cameraTilt, 0, 70, 24);
    const tiltReactivity = clampNum(params.tiltReactivity, 0, 1, 0.5);
    const rotateSpeed = clampNum(params.rotateSpeed, -1, 1, 0.12);

    const bands = audioData?.octaveBands;
    const modes: Mode[] = new Array(MODE_COUNT);
    for (let k = 0; k < MODE_COUNT; k++) {
      const energy = bands ? (bands[BAND_INDICES[k]!] ?? 0) : 0;
      // Idle floor keeps the plate visibly "alive" in silence, each mode drifting at its own slow
      // rate — without it the pattern would be a flat mirror whenever the track goes quiet.
      const idleFloor = 0.12 + 0.05 * Math.sin(timeSec * (0.2 + k * 0.05) + k);
      const [baseM, baseN] = MODE_PAIRS[k]!;
      modes[k] = {
        amp: (energy * 0.9 + idleFloor * 0.35) * waveAmplitude,
        m: baseM * modeComplexity,
        n: baseN * modeComplexity,
        phase: timeSec * (0.15 + k * 0.045),
      };
    }

    const u = this.uniforms;
    for (let k = 0; k < MODE_COUNT; k++) {
      u.uAmp.value[k] = modes[k]!.amp;
      u.uM.value[k] = modes[k]!.m;
      u.uN.value[k] = modes[k]!.n;
      u.uPhase.value[k] = modes[k]!.phase;
    }
    if (palette.length > 0) u.uColorGlow.value.set(palette[0]!);
    u.uColorRim.value.set(palette.length > 1 ? palette[1]! : (palette[0] ?? '#ffffff'));
    // Base plate tone stays tied to the palette (not a fixed navy) so it never reads as a generic
    // dark slab — a light neutral lerped toward the glow color.
    u.uColorNode.value.set('#232b42').lerp(u.uColorGlow.value, 0.35);

    const THREE = this.THREE;
    const paletteSource = palette.length > 0 ? palette : ['#f2e6c9'];
    if (this.paletteColorCache.length !== paletteSource.length) {
      this.paletteColorCache = paletteSource.map(hex => new THREE.Color(hex));
    } else {
      for (let k = 0; k < paletteSource.length; k++) this.paletteColorCache[k]!.set(paletteSource[k]!);
    }

    const tiltDeg = Math.min(70, baseTilt + (audioData?.energySmoothed ?? 0) * tiltReactivity * 40);
    this.applyCameraFraming(camera, tiltDeg, timeSec * rotateSpeed);

    // A struck plate's sand scatters, then resettles into the (new) nodal lines — driven straight off
    // the kick/onset envelopes rather than an edge-detected "hit" event, since those envelopes already
    // rise-and-decay across a hit on their own.
    const agitation = Math.min(1, (audioData?.kick ?? 0) * kickStrength + (audioData?.onsetStrength ?? 0) * kickStrength * 0.4);
    const settledAmount = 1 - agitation;
    const positions = this.particlePositions;
    const halfSize = PLATE_SIZE / 2;
    for (let i = 0; i < this.particleCount; i++) {
      const wobbleX = 0.05 * Math.sin(timeSec * 0.6 + this.wanderSeed[i]! * Math.PI * 2);
      const wobbleY = 0.05 * Math.cos(timeSec * 0.5 + this.wanderSeed[i]! * Math.PI * 2 * 1.3);
      const hx = clampNum(this.homeX[i]! + wobbleX, -0.96, 0.96, 0);
      const hy = clampNum(this.homeY[i]! + wobbleY, -0.96, 0.96, 0);

      // Newton search for the nearest zero-crossing, always restarted from the fixed home anchor
      // (never from last frame's result) — keeps this a pure function of (timeSec, audioData).
      let sx = hx, sy = hy;
      for (let it = 0; it < settleSharpness; it++) {
        const { d, gx, gy } = dispAndGrad(sx, sy, modes);
        const g2 = gx * gx + gy * gy + 1e-4;
        const step = d / g2;
        sx = clampNum(sx - step * gx, -0.98, 0.98, sx);
        sy = clampNum(sy - step * gy, -0.98, 0.98, sy);
      }

      const fx = hx + (sx - hx) * settledAmount;
      const fy = hy + (sy - hy) * settledAmount;
      const { d: height } = dispAndGrad(fx, fy, modes);

      positions[i * 3] = fx * halfSize;
      positions[i * 3 + 1] = fy * halfSize;
      positions[i * 3 + 2] = height + 0.02;

      const paletteColor = this.paletteColorCache[i % this.paletteColorCache.length]!;
      const tint = this.particleTint[i]!;
      this.particleColors[i * 3] = paletteColor.r * tint;
      this.particleColors[i * 3 + 1] = paletteColor.g * tint;
      this.particleColors[i * 3 + 2] = paletteColor.b * tint;
    }
    this.particleGeometry.attributes.position!.needsUpdate = true;
    this.particleGeometry.attributes.color!.needsUpdate = true;
  }

  dispose(): void {
    this.plateGeometry.dispose();
    this.plateMaterial.dispose();
    this.particleGeometry.dispose();
    this.particleMaterial.dispose();
  }

  needsRebuild(params: ThreeDEffectParams): boolean {
    return this.resolution !== clampInt(params.resolution, 32, 160, 96)
      || this.particleCount !== clampInt(params.particleCount, 300, 3500, 1800);
  }
}

export const cymaticPlateDefinition: ThreeDEffectDefinition = {
  ctor: CymaticPlateScene,
  icon: '✺',
  label: { en: 'Cymatic Plate (3D)', ru: 'Хладниева пластина (3D)' },
  audioBias: { bassBoost: 1.1, trebleBoost: 1.3, speed: 1 },
  params: {
    resolution: {
      type: 'number',
      label: { en: 'Plate resolution', ru: 'Разрешение пластины' },
      default: 96,
      min: 32,
      max: 160,
      step: 8,
      ui: 'slider',
    },
    particleCount: {
      type: 'number',
      label: { en: 'Sand grain count', ru: 'Кол-во песчинок' },
      default: 1800,
      min: 300,
      max: 3500,
      step: 100,
      ui: 'slider',
    },
    waveAmplitude: {
      type: 'number',
      label: { en: 'Wave amplitude', ru: 'Амплитуда волны' },
      default: 1.2,
      min: 0,
      max: 3,
      step: 0.05,
      ui: 'slider',
    },
    modeComplexity: {
      type: 'number',
      label: { en: 'Pattern complexity', ru: 'Сложность узора' },
      default: 1,
      min: 0.4,
      max: 2.5,
      step: 0.05,
      ui: 'slider',
    },
    settleSharpness: {
      type: 'number',
      label: { en: 'Sand settle sharpness', ru: 'Чёткость оседания песка' },
      default: 4,
      min: 1,
      max: 6,
      step: 1,
      ui: 'slider',
    },
    kickStrength: {
      type: 'number',
      label: { en: 'Kick scatter strength', ru: 'Сила разброса на кике' },
      default: 1.3,
      min: 0,
      max: 3,
      step: 0.05,
      ui: 'slider',
    },
    cameraTilt: {
      type: 'number',
      label: { en: 'Camera tilt (°)', ru: 'Наклон камеры (°)' },
      default: 24,
      min: 0,
      max: 70,
      step: 1,
      ui: 'slider',
    },
    tiltReactivity: {
      type: 'number',
      label: { en: 'Tilt audio reactivity', ru: 'Реакция наклона на звук' },
      default: 0.5,
      min: 0,
      max: 1,
      step: 0.02,
      ui: 'slider',
    },
    rotateSpeed: {
      type: 'number',
      label: { en: 'Orbit speed', ru: 'Скорость облёта камеры' },
      default: 0.12,
      min: -1,
      max: 1,
      step: 0.01,
      ui: 'slider',
    },
  },
};
