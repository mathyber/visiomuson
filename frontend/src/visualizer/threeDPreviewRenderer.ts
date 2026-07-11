import type { AudioData } from '@shared/audioData.js';
import type { Ctx2D } from '@shared/canvas.js';
import type { PreviewRenderer } from '../components/VisualPickerPreviewCanvas.js';
import { getThreeDEffectDefaults, type ThreeDEffectName } from '@shared/threeD/registry.js';
import {
  loadThreeModule,
  buildTest3dLayerState,
  disposeTest3dLayerState,
  renderTest3dLayer,
  type Test3dLayerState,
} from './test3dLayer.js';

/** Adapts the WebGL 3D-effect renderer to the picker modal's synchronous `PreviewRenderer.draw()` contract. */
export class ThreeDPreviewRenderer implements PreviewRenderer {
  private threeModule: typeof import('three') | null = null;
  private threeLoadStarted = false;
  private state: Test3dLayerState | null = null;
  private elapsedSec = 0;

  constructor(private readonly effectName: ThreeDEffectName) {}

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: Record<string, unknown> = {}): void {
    this.elapsedSec += data.deltaTime || 0;
    if (!this.threeModule) {
      if (!this.threeLoadStarted) {
        this.threeLoadStarted = true;
        void loadThreeModule().then(mod => { this.threeModule = mod; });
      }
      return;
    }
    const resolved = { ...getThreeDEffectDefaults(this.effectName), ...params };
    const count = Math.max(1, Math.min(500, Math.round(Number(resolved.count) || 50)));
    const geometryKind = String(resolved.geometry ?? 'torus');
    if (!this.state || this.state.count !== count || this.state.geometryKind !== geometryKind) {
      if (this.state) disposeTest3dLayerState(this.state);
      this.state = buildTest3dLayerState(this.threeModule, width, height, count, geometryKind);
    }
    const canvas = renderTest3dLayer(this.state, width, height, this.elapsedSec, data.bass ?? 0, palette);
    (ctx as unknown as CanvasRenderingContext2D).drawImage(canvas, 0, 0, width, height);
  }
}
