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

/** Deterministic PRNG (mulberry32) — re-seeded fresh every call below, never advanced across frames. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Combines a beam slot index with its cycle number into one seed — same (slot, cycle) always reseeds identically. */
function hashSeed(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263 + 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function randomOnSphere(rand: () => number, radius: number, THREE: typeof ThreeNS): ThreeNS.Vector3 {
  const u = rand() * 2 - 1;
  const theta = rand() * Math.PI * 2;
  const s = Math.sqrt(Math.max(0, 1 - u * u));
  return new THREE.Vector3(s * Math.cos(theta) * radius, u * radius, s * Math.sin(theta) * radius);
}

/**
 * Solves for the [tMin, tMax] range along the line `base + t*dir` that stays inside the camera's
 * view frustum — the camera sits on the world +Z axis at `camZ`, looking at the origin with no
 * roll, so the frustum is a right pyramid and each of its 4 side planes gives one linear
 * inequality in `t` (Depth(t) = camZ - z(t) is itself affine in t). Intersecting all 4 (plus the
 * "in front of the camera" constraint) yields the exact segment that reaches from edge to edge of
 * the screen — this is what makes every ray span the full frame regardless of its angle, instead
 * of being capped by an arbitrary fixed length. Returns null on the rare degenerate line that
 * never enters the frustum at all.
 */
function frustumClipT(
  base: ThreeNS.Vector3, dir: ThreeNS.Vector3, camZ: number, tanH: number, tanV: number, maxAbsT: number,
): { tMin: number; tMax: number } | null {
  let tMin = -maxAbsT;
  let tMax = maxAbsT;

  // `a*t <= d`: if a>0 it caps tMax, if a<0 it floors tMin, if a==0 the bound is either always
  // true (d>=0, ignore) or never true (d<0, the whole line fails this plane).
  const applyBound = (a: number, d: number): boolean => {
    if (Math.abs(a) < 1e-9) return d >= -1e-6;
    if (a > 0) tMax = Math.min(tMax, d / a);
    else tMin = Math.max(tMin, d / a);
    return true;
  };

  const depthAtBase = camZ - base.z;
  // Stay a small margin in front of the camera rather than exactly at its plane.
  if (!applyBound(dir.z, depthAtBase - 0.05)) return null;
  if (!applyBound(dir.x + tanH * dir.z, tanH * depthAtBase - base.x)) return null;
  if (!applyBound(-dir.x + tanH * dir.z, tanH * depthAtBase + base.x)) return null;
  if (!applyBound(dir.y + tanV * dir.z, tanV * depthAtBase - base.y)) return null;
  if (!applyBound(-dir.y + tanV * dir.z, tanV * depthAtBase + base.y)) return null;

  if (tMin >= tMax) return null;
  return { tMin, tMax };
}

// Both the core and glow tube share this vertex shader — it hands the fragment shader a world
// normal and world position so brightness can depend on viewing angle instead of being a flat fill.
const TUBE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  void main() {
    vNormalW = normalize(normalMatrix * normal);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

// A cylinder's side normal always points straight out from its axis, so N·V is ~1 on the strip
// facing the camera and falls to ~0 at the silhouette edges — mixing toward white there paints a
// glossy highlight running down the middle of the tube, which is what reads as "round" rather than
// "a flat stroke" from any viewing angle. `cameraPosition` is auto-injected by three.js ShaderMaterial
// (see CymaticPlateScene's fragment shader for the same convention).
const TUBE_CORE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float highlight = pow(ndotv, 6.0);
    vec3 col = mix(uColor * 0.6, vec3(1.0), highlight);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// Inverse of the core's highlight: brightest at the silhouette (grazing) edge, giving the glow
// layer a soft halo that rims the tube instead of a flat translucent slab.
const TUBE_GLOW_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float rim = pow(1.0 - ndotv, 2.0);
    float alpha = (0.22 + rim * 0.85) * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

// Camera-facing quad with a soft radial hot core — the "shining at the viewer" glare a beam shows
// when it points close to the view axis, where the tube geometry itself would otherwise foreshorten
// to nothing (it has no end caps, so looking straight down its barrel shows nothing at all on its own).
const FLARE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLARE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float halo = smoothstep(1.0, 0.0, d);
    float hot = smoothstep(0.4, 0.0, d);
    vec3 col = mix(uColor, vec3(1.0), hot);
    float alpha = halo * halo * uIntensity;
    gl_FragColor = vec4(col, alpha);
  }
`;

const RAY_CORE_RADIUS = 0.026;
const RAY_GLOW_RADIUS = 0.1;
const FALLBACK_COLORS = ['#ff3b3b', '#4fc3f7', '#fff44f', '#7cffb2'];
const UP = { x: 0, y: 1, z: 0 };

interface RaySlot {
  coreMesh: ThreeNS.Mesh;
  coreMaterial: ThreeNS.ShaderMaterial;
  coreColor: ThreeNS.Color;
  glowMesh: ThreeNS.Mesh;
  glowMaterial: ThreeNS.ShaderMaterial;
  glowColor: ThreeNS.Color;
  flareMesh: ThreeNS.Mesh;
  flareMaterial: ThreeNS.ShaderMaterial;
  flareColor: ThreeNS.Color;
}

export class LaserRaysScene extends BaseThreeDScene {
  readonly name = 'Laser Rays';

  private THREE!: typeof ThreeNS;
  private group!: ThreeNS.Group;
  private flareGroup!: ThreeNS.Group;
  private beamGeometry!: ThreeNS.CylinderGeometry;
  private flareGeometry!: ThreeNS.PlaneGeometry;
  private slots: RaySlot[] = [];
  private rayCount = 14;

  private applyCameraFraming(camera: ThreeNS.PerspectiveCamera, volumeRadius: number): void {
    const fovDeg = 50;
    const aspect = camera.aspect || 16 / 9;
    const vFovRad = (fovDeg * Math.PI) / 180;
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);
    // Extra headroom beyond the sphere itself — beams overscan past the shell, so framing to the
    // bare volumeRadius would clip their tips.
    const extent = volumeRadius * 1.55;
    const distForWidth = extent / Math.tan(hFovRad / 2);
    const distForHeight = extent / Math.tan(vFovRad / 2);
    const dist = Math.max(distForWidth, distForHeight, 3) * 1.05;

    camera.fov = fovDeg;
    camera.position.set(0, 0, dist);
    camera.updateProjectionMatrix();
    camera.lookAt(0, 0, 0);
  }

  build(scene: ThreeNS.Scene, camera: ThreeNS.PerspectiveCamera, THREE: typeof ThreeNS, params: ThreeDEffectParams): void {
    this.THREE = THREE;
    this.rayCount = clampInt(params.rayCount, 4, 28, 14);

    this.applyCameraFraming(camera, clampNum(params.volumeRadius, 2, 8, 4.2));

    this.group = new THREE.Group();
    // Open-ended (no caps) unit cylinder along local +Y, scaled per-beam at update time — cheap:
    // one shared geometry, only transform/material differ per slot (same trick as OrbitGridScene).
    this.beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);

    // Flares live directly in the scene (not `this.group`) and are positioned/sized in world space
    // each frame — they billboard to face the camera directly, so they must stay outside the
    // rotating group rather than fight its rotation.
    this.flareGroup = new THREE.Group();
    this.flareGeometry = new THREE.PlaneGeometry(1, 1);

    this.slots = [];
    for (let i = 0; i < this.rayCount; i++) {
      const coreColor = new THREE.Color('#ffffff');
      const coreMaterial = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: coreColor } } as unknown as Record<string, ThreeNS.IUniform>,
        vertexShader: TUBE_VERTEX_SHADER,
        fragmentShader: TUBE_CORE_FRAGMENT_SHADER,
        depthTest: true,
      });
      const coreMesh = new THREE.Mesh(this.beamGeometry, coreMaterial);
      coreMesh.visible = false;
      this.group.add(coreMesh);

      const glowColor = new THREE.Color('#ffffff');
      const glowMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: glowColor },
          uOpacity: { value: 0.35 },
        } as unknown as Record<string, ThreeNS.IUniform>,
        vertexShader: TUBE_VERTEX_SHADER,
        fragmentShader: TUBE_GLOW_FRAGMENT_SHADER,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      const glowMesh = new THREE.Mesh(this.beamGeometry, glowMaterial);
      glowMesh.visible = false;
      this.group.add(glowMesh);

      const flareColor = new THREE.Color('#ffffff');
      const flareMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: flareColor },
          uIntensity: { value: 0 },
        } as unknown as Record<string, ThreeNS.IUniform>,
        vertexShader: FLARE_VERTEX_SHADER,
        fragmentShader: FLARE_FRAGMENT_SHADER,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      const flareMesh = new THREE.Mesh(this.flareGeometry, flareMaterial);
      flareMesh.visible = false;
      this.flareGroup.add(flareMesh);

      this.slots.push({
        coreMesh, coreMaterial, coreColor,
        glowMesh, glowMaterial, glowColor,
        flareMesh, flareMaterial, flareColor,
      });
    }

    scene.add(this.group);
    scene.add(this.flareGroup);
  }

  update(camera: ThreeNS.PerspectiveCamera, timeSec: number, audioData: AudioData | null, palette: string[], params: ThreeDEffectParams): void {
    const THREE = this.THREE;
    const volumeRadius = clampNum(params.volumeRadius, 2, 8, 4.2);
    const minThickness = clampNum(params.minThickness, 0.2, 4, 0.5);
    const maxThicknessRaw = clampNum(params.maxThickness, 0.2, 5, 1.8);
    const maxThickness = Math.max(minThickness, maxThicknessRaw);
    const minLifeSec = clampNum(params.minLifeSec, 0.06, 2, 0.18);
    const maxLifeSecRaw = clampNum(params.maxLifeSec, 0.08, 3, 0.6);
    const maxLifeSec = Math.max(minLifeSec, maxLifeSecRaw);
    const spawnRate = clampNum(params.spawnRate, 1, 60, 10);
    const glow = clampNum(params.glow, 0, 2.5, 0.9);
    const opacitySpread = clampNum(params.opacitySpread, 0, 1, 0.25);
    const pulseAmount = clampNum(params.pulseAmount, 0, 2.5, 1.1);
    const flareIntensity = clampNum(params.flareIntensity, 0, 2.5, 1.2);
    const rotateEnabled = typeof params.rotateEnabled === 'boolean' ? params.rotateEnabled : true;
    const spin = clampNum(params.spin, -1, 1, 0.12);
    const baseAngleYRad = (clampNum(params.baseAngleY, 0, 360, 0) * Math.PI) / 180;
    const baseAngleXRad = (clampNum(params.baseAngleX, 0, 360, 0) * Math.PI) / 180;

    const hideSlot = (slot: RaySlot): void => {
      slot.coreMesh.visible = false;
      slot.glowMesh.visible = false;
      slot.flareMesh.visible = false;
    };

    this.applyCameraFraming(camera, volumeRadius);

    if (rotateEnabled) {
      this.group.rotation.y = baseAngleYRad + timeSec * spin;
      this.group.rotation.x = baseAngleXRad + timeSec * spin * 0.6;
    } else {
      this.group.rotation.y = baseAngleYRad;
      this.group.rotation.x = baseAngleXRad;
    }

    const bass = audioData?.bass ?? 0;
    const kick = audioData?.kick ?? 0;
    const bassBoost = 1 + Math.min(1, bass * 0.6 + kick * 0.4) * pulseAmount;
    const glowOpacityBase = Math.min(0.9, (0.28 + bass * 0.3) * (0.5 + glow * 0.5));

    const colors = palette.length > 0 ? palette : FALLBACK_COLORS;
    // Average period across the pool ≈ rayCount / spawnRate, so `spawnRate` reads as "beams per
    // second" the same way it does on the 2D Laser Beams effect, independent of pool size.
    const basePeriod = Math.max(minLifeSec + 0.05, this.rayCount / spawnRate);

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]!;
      if (i >= this.rayCount) {
        hideSlot(slot);
        continue;
      }

      const phaseRand = mulberry32(hashSeed(i, 0));
      const phaseFrac = phaseRand();
      const jitter = phaseRand();
      const period = basePeriod * (0.75 + jitter * 0.5);

      const tcRaw = timeSec + phaseFrac * period * 7.3;
      const cycleIndex = Math.floor(tcRaw / period);
      const tc = tcRaw - cycleIndex * period;

      const rand = mulberry32(hashSeed(i, cycleIndex + 1));
      const life = Math.min(minLifeSec + rand() * (maxLifeSec - minLifeSec), period - 0.02);

      if (tc >= life || life <= 0) {
        hideSlot(slot);
        continue;
      }

      const base = randomOnSphere(rand, volumeRadius, THREE);
      let far = randomOnSphere(rand, volumeRadius, THREE);
      for (let attempt = 0; attempt < 3; attempt++) {
        const dot = base.dot(far) / (volumeRadius * volumeRadius);
        if (dot < 0.55) break;
        far = randomOnSphere(rand, volumeRadius, THREE);
      }

      const localDir = far.clone().sub(base);
      const dirLen = localDir.length();
      if (dirLen < 1e-4) {
        hideSlot(slot);
        continue;
      }
      localDir.multiplyScalar(1 / dirLen);

      // `base`/`localDir` only pick a line's position and orientation through the volume — its
      // actual rendered length always comes from clipping that line against the camera frustum
      // (below), so it fills the frame edge to edge no matter which direction it points. Clipping
      // happens in world space (the camera doesn't rotate with the group), but since the group
      // only rotates about the origin, the resulting t-range is identical in local space too.
      const worldBase = base.clone().applyQuaternion(this.group.quaternion);
      const worldDir = localDir.clone().applyQuaternion(this.group.quaternion);
      const tanV = Math.tan(((camera.fov ?? 50) * Math.PI) / 360);
      const tanH = tanV * (camera.aspect || 16 / 9);
      const clip = frustumClipT(worldBase, worldDir, camera.position.z, tanH, tanV, camera.position.z * 3);
      if (!clip) {
        hideSlot(slot);
        continue;
      }

      // A little padding past the exact frustum edges so beams visibly poke past the frame
      // border rather than terminating with a hard cut right at it.
      const pad = (clip.tMax - clip.tMin) * 0.06;
      const tMin = clip.tMin - pad;
      const tMax = clip.tMax + pad;
      const start = base.clone().addScaledVector(localDir, tMin);
      const end = base.clone().addScaledVector(localDir, tMax);
      const fullLength = tMax - tMin;
      const mid = start.clone().add(end).multiplyScalar(0.5);

      const tScale = minThickness + rand() * (maxThickness - minThickness);
      const coreRadius = RAY_CORE_RADIUS * tScale * bassBoost;
      const glowRadius = RAY_GLOW_RADIUS * tScale * (0.6 + glow * 0.5) * bassBoost;

      const colorIndex = Math.floor(rand() * colors.length);
      const alphaMul = 1 - rand() * opacitySpread;
      const color = colors[((colorIndex % colors.length) + colors.length) % colors.length]!;

      // Fade in/out envelope over the beam's own lifetime — same shape as the 2D effect.
      const t = life > 1e-6 ? tc / life : 1;
      const envelope = t < 0.12 ? t / 0.12 : (t > 0.82 ? Math.max(0, (1 - t) / 0.18) : 1);
      const flicker = 0.9 + 0.1 * Math.sin(timeSec * 50 + i * 13.7);

      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(UP.x, UP.y, UP.z), localDir);

      slot.coreMesh.position.copy(mid);
      slot.coreMesh.quaternion.copy(quat);
      slot.coreMesh.scale.set(coreRadius, fullLength, coreRadius);
      slot.coreMesh.visible = true;
      slot.coreColor.set(color);

      slot.glowMesh.position.copy(mid);
      slot.glowMesh.quaternion.copy(quat);
      slot.glowMesh.scale.set(glowRadius, fullLength, glowRadius);
      slot.glowMesh.visible = true;
      slot.glowColor.set(color);
      slot.glowMaterial.uniforms.uOpacity!.value = Math.min(0.95, glowOpacityBase * envelope * flicker * alphaMul);

      // "Shining at the observer": worldDir.z close to ±1 means this beam runs nearly parallel to
      // the view axis, where the open-ended tube alone would foreshorten to nothing — a billboarded
      // glare at whichever tip sits closer to the camera sells the beam as coming straight at you.
      // Deliberately uses `clip.tMin`/`clip.tMax` (the exact, un-padded frustum bounds), not the
      // padded `tMin`/`tMax` used for the tube's own geometry above — for beams aligned closely
      // enough with the view axis to trigger a strong flare, that padding is exactly what pushed
      // the near tip past the camera's actual near-clip plane (sometimes fully behind it),
      // leaving the single most eye-catching flares silently unrendered.
      const flareAlign = Math.pow(Math.abs(worldDir.z), 2.5);
      if (flareAlign > 0.002 && flareIntensity > 0.001) {
        const clipSpan = clip.tMax - clip.tMin;
        // Pull 3% in from the true frustum edge for float-precision headroom, same idea as the
        // padding above but inward instead of outward.
        const safeTMin = clip.tMin + clipSpan * 0.03;
        const safeTMax = clip.tMax - clipSpan * 0.03;
        const worldStartZ = worldBase.z + safeTMin * worldDir.z;
        const worldEndZ = worldBase.z + safeTMax * worldDir.z;
        const nearIsStart = worldStartZ > worldEndZ;
        const worldNear = worldBase.clone().addScaledVector(worldDir, nearIsStart ? safeTMin : safeTMax);
        const depthFromCamera = Math.max(camera.near + 0.05, camera.position.z - worldNear.z);

        slot.flareMesh.position.copy(worldNear);
        slot.flareMesh.quaternion.copy(camera.quaternion);
        const flareSize = depthFromCamera * 0.26 * tanV * (0.6 + tScale * 0.4) * (0.7 + flareAlign * 1.6);
        slot.flareMesh.scale.set(flareSize, flareSize, flareSize);
        slot.flareMesh.visible = true;
        slot.flareColor.set(color);
        slot.flareMaterial.uniforms.uIntensity!.value =
          Math.min(1, flareAlign * flareIntensity * envelope * alphaMul * (0.6 + bassBoost * 0.4));
      } else {
        slot.flareMesh.visible = false;
      }
    }
  }

  dispose(): void {
    this.beamGeometry.dispose();
    this.flareGeometry.dispose();
    for (const slot of this.slots) {
      slot.coreMaterial.dispose();
      slot.glowMaterial.dispose();
      slot.flareMaterial.dispose();
    }
  }

  needsRebuild(params: ThreeDEffectParams): boolean {
    return this.rayCount !== clampInt(params.rayCount, 4, 28, 14);
  }
}

export const laserRaysDefinition: ThreeDEffectDefinition = {
  ctor: LaserRaysScene,
  icon: '⟋',
  label: { en: 'Laser Rays (3D)', ru: 'Лазерные лучи (3D)' },
  audioBias: { bassBoost: 1.15, trebleBoost: 1.2, speed: 1.1 },
  params: {
    rayCount: {
      type: 'number',
      label: { en: 'Ray count', ru: 'Кол-во лучей' },
      default: 14,
      min: 4,
      max: 28,
      step: 1,
      ui: 'slider',
    },
    volumeRadius: {
      type: 'number',
      label: { en: 'Volume size', ru: 'Размер объёма' },
      default: 4.2,
      min: 2,
      max: 8,
      step: 0.1,
      ui: 'slider',
    },
    minThickness: {
      type: 'number',
      label: { en: 'Min thickness', ru: 'Мин. толщина' },
      default: 0.5,
      min: 0.2,
      max: 4,
      step: 0.05,
      ui: 'slider',
    },
    maxThickness: {
      type: 'number',
      label: { en: 'Max thickness', ru: 'Макс. толщина' },
      default: 1.8,
      min: 0.2,
      max: 5,
      step: 0.05,
      ui: 'slider',
    },
    minLifeSec: {
      type: 'number',
      label: { en: 'Min lifetime (s)', ru: 'Мин. время (с)' },
      default: 0.18,
      min: 0.06,
      max: 2,
      step: 0.02,
      ui: 'slider',
    },
    maxLifeSec: {
      type: 'number',
      label: { en: 'Max lifetime (s)', ru: 'Макс. время (с)' },
      default: 0.6,
      min: 0.08,
      max: 3,
      step: 0.05,
      ui: 'slider',
    },
    spawnRate: {
      type: 'number',
      label: { en: 'Spawn rate', ru: 'Частота' },
      default: 10,
      min: 1,
      max: 60,
      step: 1,
      ui: 'slider',
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 0.9,
      min: 0,
      max: 2.5,
      step: 0.05,
      ui: 'slider',
    },
    opacitySpread: {
      type: 'number',
      label: { en: 'Opacity spread', ru: 'Разброс прозрачности' },
      default: 0.25,
      min: 0,
      max: 1,
      step: 0.05,
      ui: 'slider',
    },
    pulseAmount: {
      type: 'number',
      label: { en: 'Audio pulse', ru: 'Реакция на аудио' },
      default: 1.1,
      min: 0,
      max: 2.5,
      step: 0.05,
      ui: 'slider',
    },
    flareIntensity: {
      type: 'number',
      label: { en: 'Viewer glare', ru: 'Блик на камеру' },
      default: 1.2,
      min: 0,
      max: 2.5,
      step: 0.05,
      ui: 'slider',
    },
    rotateEnabled: {
      type: 'boolean',
      label: { en: 'Rotation enabled', ru: 'Вращение включено' },
      default: true,
    },
    spin: {
      type: 'number',
      label: { en: 'Spin speed', ru: 'Скорость вращения' },
      default: 0.12,
      min: -1,
      max: 1,
      step: 0.01,
      ui: 'slider',
    },
    baseAngleY: {
      type: 'number',
      label: { en: 'Base angle Y (°)', ru: 'Начальный угол Y (°)' },
      default: 0,
      min: 0,
      max: 360,
      step: 1,
      ui: 'slider',
    },
    baseAngleX: {
      type: 'number',
      label: { en: 'Base angle X (°)', ru: 'Начальный угол X (°)' },
      default: 0,
      min: 0,
      max: 360,
      step: 1,
      ui: 'slider',
    },
  },
};
