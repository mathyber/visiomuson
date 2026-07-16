import { ChevronUp, ChevronDown, Eye, EyeOff } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import { WarpSidebarSection, CropSidebarSection, TransformSidebarSection } from '../Transform.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../../visualizer/transform.js';
import { useT } from '../../i18n/index.js';
import type { Layer, LayerProcessorInstance, LayerProcessorType } from '../../api/client.js';
import { isLayerWarpActive, buildLayerPostFxFilter } from '@shared/renderUtils.js';
import { defaultProcessorInstances } from '@shared/modules/resolveProcessorChain.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import LabeledToggle from '../LabeledToggle.js';
import { FieldSlider } from '../FieldSlider.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

interface Props {
  activeLayer: Layer;
  onLayerChange: (id: string, patch: LayerPatch) => void;
}

/**
 * The fixed post-stack (crop/pulse/warp/transform/motion/postFx) as a reorderable chain —
 * migration phase 6b, later split into independent Transform/Motion steps. Reuses each step's
 * existing detail controls unchanged (`WarpSidebarSection`, `CropSidebarSection`,
 * `TransformSidebarSection`, plus the pulse/motion/postFx bodies that used to live inline in the
 * old fixed `layerAnimation`/`layerPostFx` sections); this component only adds ordering + bypass
 * around them. Reorder is up/down buttons only (no drag-and-drop) and there's no `mix` slider yet
 * — both explicitly deferred by the user for phase 6b.
 */
export default function ModuleChainList({ activeLayer, onLayerChange }: Props) {
  const isShape = resolveGeneratorType(activeLayer) === 'shape';

  const cl = activeLayer.cropLeft ?? 0, cr = activeLayer.cropRight ?? 0;
  const ct = activeLayer.cropTop ?? 0, cb = activeLayer.cropBottom ?? 0;
  const autoActive = {
    hasCrop: cl > 0 || cr > 0 || ct > 0 || cb > 0,
    // Shape has its own independent `shapeParams.pulseMode` pulse, baked into `drawShape` itself —
    // it never participates in this generic chain, same exclusion the render engines apply.
    pulseActive: !!activeLayer.pulse && !isShape,
    warpActive: isLayerWarpActive(activeLayer.warp),
    postFxActive: !!buildLayerPostFxFilter(activeLayer),
  };

  const storedInstances = (activeLayer.processors && activeLayer.processors.length > 0)
    ? activeLayer.processors
    : defaultProcessorInstances(autoActive);
  // Filter after resolving defaults (not before) so an existing `layer.processors` that predates
  // this exclusion — or a default list computed before we knew the layer was shape — never lets a
  // stray 'pulse' entry sneak into what's rendered or re-persisted for a shape layer.
  const instances = isShape ? storedInstances.filter(inst => inst.type !== 'pulse') : storedInstances;

  const persist = (next: LayerProcessorInstance[]) => {
    onLayerChange(activeLayer.id, { processors: next });
  };

  const moveStep = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= instances.length) return;
    const next = [...instances];
    [next[index], next[target]] = [next[target], next[index]];
    persist(next);
  };

  const toggleEnabled = (type: LayerProcessorType) => {
    persist(instances.map(inst => inst.type === type ? { ...inst, enabled: !inst.enabled } : inst));
  };

  return (
    <>
      {instances.map((inst, index) => (
        <ChainItem
          key={inst.type}
          enabled={inst.enabled}
          isFirst={index === 0}
          isLast={index === instances.length - 1}
          onMoveUp={() => moveStep(index, -1)}
          onMoveDown={() => moveStep(index, 1)}
          onToggleEnabled={() => toggleEnabled(inst.type)}
        >
          <StepBody type={inst.type} activeLayer={activeLayer} onLayerChange={onLayerChange} />
        </ChainItem>
      ))}
    </>
  );
}

function ChainItem({
  enabled, isFirst, isLast, onMoveUp, onMoveDown, onToggleEnabled, children,
}: {
  enabled: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onToggleEnabled: () => void;
  children: React.ReactNode;
}) {
  const { t } = useT();
  return (
    <div className="module-chain-item" style={{ opacity: enabled ? 1 : 0.55 }}>
      <div className="sb-section-actions" style={{ padding: '2px 8px', gap: 2 }}>
        <button className="sb-reset-btn btn-icon" title={t('moduleChainMoveUp')} disabled={isFirst} onClick={onMoveUp}>
          <ChevronUp size={13} />
        </button>
        <button className="sb-reset-btn btn-icon" title={t('moduleChainMoveDown')} disabled={isLast} onClick={onMoveDown}>
          <ChevronDown size={13} />
        </button>
        <button className="sb-reset-btn btn-icon" title={enabled ? t('moduleChainDisable') : t('moduleChainEnable')} onClick={onToggleEnabled}>
          {enabled ? <Eye size={13} /> : <EyeOff size={13} />}
        </button>
      </div>
      {children}
    </div>
  );
}

function StepBody({ type, activeLayer, onLayerChange }: {
  type: LayerProcessorType;
  activeLayer: Layer;
  onLayerChange: (id: string, patch: LayerPatch) => void;
}) {
  switch (type) {
    case 'crop':
      return (
        <CropSidebarSection
          crop={activeLayer}
          onChange={(patch) => onLayerChange(activeLayer.id, { ...patch })}
          label='layerCrop'
        />
      );
    case 'pulse':
      return <PulseStepBody activeLayer={activeLayer} onLayerChange={onLayerChange} />;
    case 'warp':
      return (
        <WarpSidebarSection
          warp={activeLayer.warp}
          onChange={(patch) => onLayerChange(activeLayer.id, { warp: patch })}
        />
      );
    case 'transform':
      return (
        <TransformSidebarSection
          transform={{ ...DEFAULT_TRANSFORM, ...(activeLayer.transform ?? {}) } as EffectTransform}
          onChange={(patch) => onLayerChange(activeLayer.id, { transform: { ...patch } })}
          label='layerTransform'
        />
      );
    case 'layerMotion':
      return <MotionStepBody activeLayer={activeLayer} onLayerChange={onLayerChange} />;
    case 'postFx':
      return <PostFxStepBody activeLayer={activeLayer} onLayerChange={onLayerChange} />;
  }
}

function PulseStepBody({ activeLayer, onLayerChange }: {
  activeLayer: Layer;
  onLayerChange: (id: string, patch: LayerPatch) => void;
}) {
  const { t } = useT();
  return (
    <SidebarSection title={t('imagePulse')}>
      <LabeledToggle
        label={t('imagePulse')}
        checked={!!activeLayer.pulse}
        onChange={v => onLayerChange(activeLayer.id, { pulse: v })}
      />
      {activeLayer.pulse && (
        <FieldSlider
          label={'pulseIntensity'}
          min={0}
          max={1}
          step={0.05}
          value={activeLayer.pulseIntensity ?? 0.3}
          onChange={v => onLayerChange(activeLayer.id, { pulseIntensity: v })}
          getValueString={v => `${Math.round(v * 100)}%`}
          defaultValue={0.3}
        />
      )}
    </SidebarSection>
  );
}

function MotionStepBody({ activeLayer, onLayerChange }: {
  activeLayer: Layer;
  onLayerChange: (id: string, patch: LayerPatch) => void;
}) {
  const { t } = useT();
  return (
      <SidebarSection title={t('layerMotion')}>
        <LabeledToggle
          label={t('layerSpin')}
          checked={!!activeLayer.spin}
          onChange={v => onLayerChange(activeLayer.id, { spin: v })}
        />
        {activeLayer.spin && (
          <FieldSlider
            label={'layerSpinSpeed'}
            min={-360}
            max={360}
            step={1}
            value={activeLayer.spinSpeedDegPerSec ?? 45}
            onChange={v => onLayerChange(activeLayer.id, { spinSpeedDegPerSec: v })}
            getValueString={v => `${Math.round(v)}°/s`}
            defaultValue={45}
          />
        )}
        <LabeledToggle
          label={t('layerSwing')}
          checked={!!activeLayer.swing}
          onChange={v => onLayerChange(activeLayer.id, { swing: v })}
        />
        {activeLayer.swing && (
          <>
            <FieldSlider
              label={'layerSwingAmplitude'}
              min={0}
              max={180}
              step={1}
              value={activeLayer.swingAmplitudeDeg ?? 15}
              onChange={v => onLayerChange(activeLayer.id, { swingAmplitudeDeg: v })}
              getValueString={v => `${Math.round(v)}°`}
              defaultValue={15}
            />
            <FieldSlider
              label={'layerSwingSpeed'}
              min={0.05}
              max={5}
              step={0.05}
              value={activeLayer.swingSpeedHz ?? 0.5}
              onChange={v => onLayerChange(activeLayer.id, { swingSpeedHz: v })}
              getValueString={v => `${v.toFixed(2)} Hz`}
              defaultValue={0.5}
            />
          </>
        )}
        <LabeledToggle
          label={t('layerSway')}
          checked={!!activeLayer.sway}
          onChange={v => onLayerChange(activeLayer.id, { sway: v })}
        />
        {activeLayer.sway && (
          <>
            <FieldSlider
              label={'layerSwayAmplitudeX'}
              min={0}
              max={100}
              step={0.5}
              value={activeLayer.swayAmplitudeX ?? 5}
              onChange={v => onLayerChange(activeLayer.id, { swayAmplitudeX: v })}
              getValueString={v => `${v.toFixed(1)}%`}
              defaultValue={5}
            />
            <FieldSlider
              label={'layerSwayAmplitudeY'}
              min={0}
              max={100}
              step={0.5}
              value={activeLayer.swayAmplitudeY ?? 0}
              onChange={v => onLayerChange(activeLayer.id, { swayAmplitudeY: v })}
              getValueString={v => `${v.toFixed(1)}%`}
              defaultValue={0}
            />
            <FieldSlider
              label={'layerSwaySpeed'}
              min={0.05}
              max={5}
              step={0.05}
              value={activeLayer.swaySpeedHz ?? 0.5}
              onChange={v => onLayerChange(activeLayer.id, { swaySpeedHz: v })}
              getValueString={v => `${v.toFixed(2)} Hz`}
              defaultValue={0.5}
            />
            <FieldSlider
              label={'layerSwayPhase'}
              min={0}
              max={360}
              step={1}
              value={activeLayer.swayPhase ?? 90}
              onChange={v => onLayerChange(activeLayer.id, { swayPhase: v })}
              getValueString={v => `${Math.round(v)}°`}
              defaultValue={90}
            />
          </>
        )}
        <LabeledToggle
          label={t('layerPanZoom')}
          checked={!!activeLayer.panZoom}
          onChange={v => onLayerChange(activeLayer.id, { panZoom: v })}
        />
        {activeLayer.panZoom && (
          <>
            <FieldSlider
              label={'layerPanZoomZoomTo'}
              min={1}
              max={2}
              step={0.01}
              value={activeLayer.panZoomZoomTo ?? 1.15}
              onChange={v => onLayerChange(activeLayer.id, { panZoomZoomTo: v })}
              getValueString={v => `${Math.round(v * 100)}%`}
              defaultValue={1.15}
            />
            <FieldSlider
              label={'layerPanZoomX'}
              min={-1}
              max={1}
              step={0.05}
              value={activeLayer.panZoomX ?? 0}
              onChange={v => onLayerChange(activeLayer.id, { panZoomX: v })}
              getValueString={v => `${Math.round(v * 100)}%`}
              defaultValue={0}
            />
            <FieldSlider
              label={'layerPanZoomY'}
              min={-1}
              max={1}
              step={0.05}
              value={activeLayer.panZoomY ?? 0}
              onChange={v => onLayerChange(activeLayer.id, { panZoomY: v })}
              getValueString={v => `${Math.round(v * 100)}%`}
              defaultValue={0}
            />
            <FieldSlider
              label={'layerPanZoomSpeed'}
              min={0.1}
              max={5}
              step={0.1}
              value={activeLayer.panZoomSpeed ?? 1}
              onChange={v => onLayerChange(activeLayer.id, { panZoomSpeed: v })}
              getValueString={v => `${v.toFixed(1)}×`}
              defaultValue={1}
            />
          </>
        )}
      </SidebarSection>
  );
}

function PostFxStepBody({ activeLayer, onLayerChange }: {
  activeLayer: Layer;
  onLayerChange: (id: string, patch: LayerPatch) => void;
}) {
  const { t } = useT();
  return (
    <SidebarSection title={t('layerPostFx')}>
      <FieldSlider
        label={'postFxBlur'}
        min={0}
        max={64}
        step={0.5}
        value={activeLayer.postFx?.blurPx ?? 0}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), blurPx: v } })}
        getValueString={v => `${v.toFixed(1)}px`}
        defaultValue={0}
      />
      <FieldSlider
        label={'postFxBrightness'}
        min={0}
        max={3}
        step={0.05}
        value={activeLayer.postFx?.brightness ?? 1}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), brightness: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={1}
      />
    </SidebarSection>
  );
}
