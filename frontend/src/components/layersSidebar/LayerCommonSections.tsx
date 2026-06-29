import SidebarSection from '../SidebarSection.js';
import { SliderSelect } from '../Sidebar.js';
import { AudioSidebarSection } from '../AudioSettings.js';
import { TransformSidebarSection, CropSidebarSection, WarpSidebarSection } from '../Transform.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../../visualizer/transform.js';
import { DEFAULT_PALETTE, getPalette } from '../../visualizer/palettes.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import LabeledToggle from '../LabeledToggle.js';
import { FieldSlider } from '../FieldSlider.js';
import PaletteColorsBlock from '../PaletteColorsBlock.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };
const BLEND_MODES = [
  { value: 'source-over', labelKey: 'blendNormal' },
  { value: 'screen', labelKey: 'blendScreen' },
  { value: 'lighter', labelKey: 'blendLighter' },
  { value: 'multiply', labelKey: 'blendMultiply' },
] as const;

interface Props {
  activeLayer: Layer;
  globalSensitivity: number;
  globalSmoothing: number;
  onLayerChange: (id: string, patch: LayerPatch) => void;
}

export default function LayerCommonSections({
  activeLayer,
  globalSensitivity,
  globalSmoothing,
  onLayerChange,
}: Props) {
  const { t } = useT();
  const paletteEnabled = activeLayer.layerType === 'effect' || activeLayer.layerType === 'spectrum';
  const showPulseAnimation = activeLayer.layerType !== 'shape';
  const resolvedPalette = (
    activeLayer.customPalette && activeLayer.customPalette.length > 0
      ? activeLayer.customPalette
      : getPalette(activeLayer.palette ?? DEFAULT_PALETTE)
  );

  return (
    <>
      <SidebarSection title={t('layerAppearance')}>
        {paletteEnabled && (
          <PaletteColorsBlock
            reactKeyPrefix={activeLayer.id}
            colors={resolvedPalette}
            onPresetSelect={(name) => {
              onLayerChange(activeLayer.id, { palette: 'custom', customPalette: getPalette(name) });
            }}
            onColorChange={(colorIdx, hex) => {
              const next = [...resolvedPalette];
              next[colorIdx] = hex;
              onLayerChange(activeLayer.id, { palette: 'custom', customPalette: next });
            }}
            onColorRemove={(colorIdx) => {
              if (resolvedPalette.length <= 1) return;
              onLayerChange(activeLayer.id, {
                palette: 'custom',
                customPalette: resolvedPalette.filter((_, i) => i !== colorIdx),
              });
            }}
            onColorAdd={() => {
              onLayerChange(activeLayer.id, {
                palette: 'custom',
                customPalette: [...resolvedPalette, '#ffffff'],
              });
            }}
            onColorReorder={(fromIndex, toIndex) => {
              const next = [...resolvedPalette];
              const [moved] = next.splice(fromIndex, 1);
              next.splice(toIndex, 0, moved);
              onLayerChange(activeLayer.id, { palette: 'custom', customPalette: next });
            }}
          />
        )}
        <FieldSlider
          label={'opacity'}
          min={0}
          max={1}
          step={0.05}
          value={activeLayer.opacity}
          onChange={v => onLayerChange(activeLayer.id, { opacity: v })}
          getValueString={v => `${Math.round(v * 100)}%`}
          defaultValue={1}
        />
        <SliderSelect
          label={t('blendMode')}
          value={activeLayer.blendMode}
          onChange={(value) => onLayerChange(activeLayer.id, { blendMode: value })}
          options={BLEND_MODES.map(m => ({ value: m.value, label: t(m.labelKey) }))}
        />
      </SidebarSection>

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

      <AudioSidebarSection
        sensitivity={activeLayer.layerSensitivity ?? globalSensitivity}
        smoothing={activeLayer.layerSmoothing ?? globalSmoothing}
        beatSensitivity={1}
        defaultSensitivity={globalSensitivity}
        defaultSmoothing={globalSmoothing}
        onSensitivityChange={(value) => onLayerChange(activeLayer.id, {
          layerSensitivity: Math.abs(value - globalSensitivity) <= 1e-6 ? undefined : value,
        })}
        onSmoothingChange={(value) => onLayerChange(activeLayer.id, {
          layerSmoothing: Math.abs(value - globalSmoothing) <= 1e-6 ? undefined : value,
        })}
        onBeatSensitivityChange={() => {}}
      />

      <SidebarSection title={t('sectionCrossingDetector')}>
        <LabeledToggle
          label={t('beatSourceCrossing')}
          checked={activeLayer.beatSource === 'crossing'}
          onChange={v => onLayerChange(activeLayer.id, { beatSource: v ? 'crossing' : undefined })}
        />
      </SidebarSection>

      {showPulseAnimation && (
        <SidebarSection title={t('layerAnimation')}>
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
        </SidebarSection>
      )}

      <WarpSidebarSection
        warp={activeLayer.warp}
        onChange={(patch) => onLayerChange(activeLayer.id, { warp: patch })}
      />

      <TransformSidebarSection
        transform={{ ...DEFAULT_TRANSFORM, ...(activeLayer.transform ?? {}) } as EffectTransform}
        onChange={(patch) => onLayerChange(activeLayer.id, { transform: { ...patch } })}
        label='layerTransform'
      />

      <CropSidebarSection
        crop={activeLayer}
        onChange={(patch) => onLayerChange(activeLayer.id, { ...patch })}
        label='layerCrop'
      />
    </>
  );
}
