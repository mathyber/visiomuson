import type { ModuleDefinition } from './shared/modules/types.js';
import { SHARED_MODULE_REGISTRY } from './shared/modules/registry.js';
import { THREE_D_REGISTRY } from './threeDEffects/registry.js';

/**
 * Full federated module registry, including 3D scenes. Kept out of `shared/modules/registry.ts`
 * on purpose — `threeDEffects/` depends on `three`, which `shared/` never loads (see CLAUDE.md's
 * 3D-effects section) — this file is the frontend-only merge point, same reasoning as
 * `test3dLayer.ts` already living outside `shared/`.
 *
 * Not consumed by either render path yet — see `shared/modules/registry.ts` for why.
 */
export const MODULE_REGISTRY: Record<string, ModuleDefinition> = { ...SHARED_MODULE_REGISTRY };

for (const [name, def] of Object.entries(THREE_D_REGISTRY)) {
  MODULE_REGISTRY[`3d:${name}`] = {
    kind: 'scene',
    ctor: def.ctor,
    icon: def.icon,
    label: def.label,
    slot: 'generator',
    params: def.params,
  };
}
