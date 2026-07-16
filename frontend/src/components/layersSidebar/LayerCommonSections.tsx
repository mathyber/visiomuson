import SidebarSection from '../SidebarSection.js';
import { SliderSelect } from '../Sidebar.js';
import { AudioSidebarSection } from '../AudioSettings.js';
import { type EffectTransform } from '../../visualizer/transform.js';
import { DEFAULT_PALETTE, getPalette } from '../../visualizer/palettes.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import type { CrossingConfig } from '@shared/audioDefaults.js';
import LabeledToggle from '../LabeledToggle.js';
import { FieldSlider } from '../FieldSlider.js';
import PaletteColorsBlock from '../PaletteColorsBlock.js';
import ModuleChainList from './ModuleChainList.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';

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
  crossingDetectors: CrossingConfig[];
  onLayerChange: (id: string, patch: LayerPatch) => void;
}

export default function LayerCommonSections({
  activeLayer,
  globalSensitivity,
  globalSmoothing,
  crossingDetectors,
  onLayerChange,
}: Props) {
  const { t } = useT();
  const generatorType = resolveGeneratorType(activeLayer);
  const paletteEnabled = generatorType === 'effect' || generatorType === 'spectrum' || generatorType === '3d';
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

      {crossingDetectors.length > 1 && (generatorType === 'effect' || generatorType === 'spectrum') && (
        <SidebarSection title={t('layerCrossingSources')}>
          {crossingDetectors.map((det, i) => {
            const sources = activeLayer.crossingSources ?? [];
            const checked = sources.length === 0 ? i === 0 : sources.includes(i);
            return (
              <LabeledToggle
                key={i}
                label={det.label}
                checked={checked}
                onChange={(on) => {
                  const current = activeLayer.crossingSources ?? [];
                  const effective = current.length === 0 ? [0] : current;
                  const next = on
                    ? effective.includes(i) ? effective : [...effective, i].sort((a, b) => a - b)
                    : effective.filter(s => s !== i);
                  onLayerChange(activeLayer.id, { crossingSources: next.length === 1 && next[0] === 0 ? [] : next });
                }}
              />
            );
          })}
        </SidebarSection>
      )}

      <AudioSidebarSection
        sensitivity={activeLayer.layerSensitivity ?? globalSensitivity}
        smoothing={activeLayer.layerSmoothing ?? globalSmoothing}
        defaultSensitivity={globalSensitivity}
        defaultSmoothing={globalSmoothing}
        onSensitivityChange={(value) => onLayerChange(activeLayer.id, {
          layerSensitivity: Math.abs(value - globalSensitivity) <= 1e-6 ? undefined : value,
        })}
        onSmoothingChange={(value) => onLayerChange(activeLayer.id, {
          layerSmoothing: Math.abs(value - globalSmoothing) <= 1e-6 ? undefined : value,
        })}
      />

      <ModuleChainList activeLayer={activeLayer} onLayerChange={onLayerChange} />
    </>
  );
}
