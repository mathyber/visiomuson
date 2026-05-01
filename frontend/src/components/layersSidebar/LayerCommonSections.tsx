import { Palette } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import SidebarSection from '../SidebarSection.js';
import ToggleSwitch from '../ToggleSwitch.js';
import { SliderRange, SliderSelect, SliderValueWithReset } from '../Sidebar.js';
import { AudioSidebarSection } from '../AudioSettings.js';
import { TransformSidebarSection, CropSidebarSection } from '../Transform.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../../visualizer/transform.js';
import { DEFAULT_PALETTE, getPalette, getPaletteNames } from '../../visualizer/palettes.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';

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
  const [showPalettePresets, setShowPalettePresets] = useState(false);
  const palettePopupRef = useRef<HTMLDivElement | null>(null);
  const paletteEnabled = activeLayer.layerType === 'effect' || activeLayer.layerType === 'spectrum';
  const showPulseAnimation = activeLayer.layerType !== 'shape';
  const presetNames = getPaletteNames();
  const resolvedPalette = (
    activeLayer.customPalette && activeLayer.customPalette.length > 0
      ? activeLayer.customPalette
      : getPalette(activeLayer.palette ?? DEFAULT_PALETTE)
  );

  useEffect(() => {
    if (!showPalettePresets) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!palettePopupRef.current) return;
      if (!palettePopupRef.current.contains(event.target as Node)) {
        setShowPalettePresets(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showPalettePresets]);

  return (
    <>
      <SidebarSection title={t('layerAppearance')}>
        {paletteEnabled && (
          <>
            <div className="custom-palette">
              <div className="custom-palette-header">
                <span className="custom-palette-title">{t('paletteColorsTitle')}</span>
                <div className="palette-picker-anchor" ref={palettePopupRef}>
                  <button
                    type="button"
                    className={`sb-reset-btn btn-icon palette-choose-button-icon${showPalettePresets ? ' active' : ''}`}
                    onClick={() => setShowPalettePresets((v) => !v)}
                    aria-expanded={showPalettePresets}
                    title={t('choosePalette')}
                    aria-label={t('choosePalette')}
                  >
                    <Palette size={12} />
                  </button>
                  {showPalettePresets && (
                    <div className="palette-presets-popup">
                      <div className="palette-presets-inline-grid">
                        {presetNames.map((name) => {
                          const colors = getPalette(name);
                          const gradient = `linear-gradient(90deg, ${colors.join(', ')})`;
                          const displayName = name.charAt(0).toUpperCase() + name.slice(1);
                          return (
                            <button
                              key={name}
                              type="button"
                              className="palette-preset-option"
                              title={displayName}
                              onClick={() => {
                                onLayerChange(activeLayer.id, { palette: 'custom', customPalette: colors });
                                setShowPalettePresets(false);
                              }}
                            >
                              <span className="palette-preset-swatch" style={{ background: gradient }} />
                              <span className="palette-preset-name">{displayName}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div className="custom-palette-row">
                {resolvedPalette.map((color, colorIdx) => (
                  <div key={`${activeLayer.id}-color-${colorIdx}`} className="custom-color">
                    <input
                      type="color"
                      value={color}
                      title={color}
                      onChange={(e) => {
                        const next = [...resolvedPalette];
                        next[colorIdx] = e.target.value;
                        onLayerChange(activeLayer.id, { palette: 'custom', customPalette: next });
                      }}
                    />
                    <button
                      className="color-remove"
                      disabled={resolvedPalette.length <= 1}
                      onClick={() => {
                        if (resolvedPalette.length <= 1) return;
                        onLayerChange(activeLayer.id, {
                          palette: 'custom',
                          customPalette: resolvedPalette.filter((_, i) => i !== colorIdx),
                        });
                      }}
                    >×</button>
                  </div>
                ))}
                <button
                  className="color-add"
                  onClick={() => {
                    onLayerChange(activeLayer.id, {
                      palette: 'custom',
                      customPalette: [...resolvedPalette, '#ffffff'],
                    });
                  }}
                >
                  + {t('addColor')}
                </button>
              </div>
            </div>
          </>
        )}
        <SliderRange
          label={t('opacity')}
          valueDisplay={(
            <SliderValueWithReset
              value={`${Math.round(activeLayer.opacity * 100)}%`}
              title={t('resetTransform')}
              onReset={() => onLayerChange(activeLayer.id, { opacity: 1 })}
            />
          )}
          min={0}
          max={1}
          step={0.05}
          value={activeLayer.opacity}
          onChange={(value) => onLayerChange(activeLayer.id, { opacity: value })}
        />
        <SliderSelect
          label={t('blendMode')}
          value={activeLayer.blendMode}
          onChange={(value) => onLayerChange(activeLayer.id, { blendMode: value })}
          options={BLEND_MODES.map(m => ({ value: m.value, label: t(m.labelKey) }))}
        />
      </SidebarSection>

      <SidebarSection title={t('layerPostFx')}>
        <SliderRange
          label={t('postFxBlur')}
          valueDisplay={(
            <SliderValueWithReset
              value={`${(activeLayer.postFx?.blurPx ?? 0).toFixed(1)}px`}
              title={t('resetTransform')}
              onReset={() => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), blurPx: 0 } })}
            />
          )}
          min={0}
          max={64}
          step={0.5}
          value={activeLayer.postFx?.blurPx ?? 0}
          onChange={(value) => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), blurPx: value } })}
        />
        <SliderRange
          label={t('postFxBrightness')}
          valueDisplay={(
            <SliderValueWithReset
              value={`${Math.round((activeLayer.postFx?.brightness ?? 1) * 100)}%`}
              title={t('resetTransform')}
              onReset={() => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), brightness: 1 } })}
            />
          )}
          min={0}
          max={3}
          step={0.05}
          value={activeLayer.postFx?.brightness ?? 1}
          onChange={(value) => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), brightness: value } })}
        />
      </SidebarSection>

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

      {showPulseAnimation && (
        <SidebarSection title={t('layerAnimation')}>
          <div className="sb-row">
            <span className="sb-slider-label sb-slider-label--full"><span>{t('imagePulse')}</span></span>
            <ToggleSwitch checked={!!activeLayer.pulse} onChange={v => onLayerChange(activeLayer.id, { pulse: v })} />
          </div>
          {activeLayer.pulse && (
            <SliderRange
              label={t('pulseIntensity')}
              valueDisplay={`${((activeLayer.pulseIntensity ?? 0.3) * 100).toFixed(0)}%`}
              min={0}
              max={1}
              step={0.05}
              value={activeLayer.pulseIntensity ?? 0.3}
              onChange={(value) => onLayerChange(activeLayer.id, { pulseIntensity: value })}
            />
          )}
        </SidebarSection>
      )}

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
