import type { AudioData } from '@shared/audioData.js';
import type { Ctx2D } from '@shared/canvas.js';
import type { PreviewRenderer } from '../components/VisualPickerPreviewCanvas.js';
import { getThreeDEffectDefaults, getThreeDSceneKind, type ThreeDEffectName } from '@shared/threeD/registry.js';
import {
  loadThreeModule,
  buildTest3dLayerState,
  disposeTest3dLayerState,
  renderTest3dLayer,
  test3dStateNeedsRebuild,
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
    const sceneKind = getThreeDSceneKind(this.effectName);
    const resolved = { ...getThreeDEffectDefaults(this.effectName), ...params };
    if (!this.state || test3dStateNeedsRebuild(this.state, sceneKind, resolved)) {
      if (this.state) disposeTest3dLayerState(this.state);
      this.state = buildTest3dLayerState(this.threeModule, sceneKind, width, height, resolved);
    }
    const canvas = renderTest3dLayer(this.state, width, height, this.elapsedSec, data, palette, resolved);
    (ctx as unknown as CanvasRenderingContext2D).drawImage(canvas, 0, 0, width, height);
  }
}
