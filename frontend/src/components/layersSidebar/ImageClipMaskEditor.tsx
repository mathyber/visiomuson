import { useEffect, useState } from 'react';
import SidebarSection from '../SidebarSection.js';
import { SliderSelect, SliderValueWithReset } from '../Sidebar.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import LabeledToggle from '../LabeledToggle.js';
import { FieldSlider } from '../FieldSlider.js';
import { SHAPE_KINDS, type ShapeKind, isImageClipMaskActive } from '@shared/renderUtils.js';
import { SHAPE_KIND_LABEL_KEY } from '../../layers/shapeKindLabels.js';
import { defaultImageClipMaskPatch } from '../../layers/layerFactories.js';

const DEFAULT_CLIP_SIZE = 200;

const IMAGE_CLIP_SHAPE_KINDS = SHAPE_KINDS.filter((k): k is Exclude<ShapeKind, 'line'> => k !== 'line');

interface Props {
  activeLayer: Layer;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function ImageClipMaskEditor({ activeLayer, onLayerChange }: Props) {
  const { t } = useT();
  const [aspectLocked, setAspectLocked] = useState(true);
  useEffect(() => {
    setAspectLocked(true);
  }, [activeLayer.id]);

  useEffect(() => {
    if (activeLayer.imageClipShapeKind === 'line') {
      onLayerChange(activeLayer.id, { imageClipShapeKind: 'rect' });
    }
  }, [activeLayer.id, activeLayer.imageClipShapeKind, onLayerChange]);

  const maskOn = isImageClipMaskActive(activeLayer);
  const kind = activeLayer.imageClipShapeKind;
  const effectiveKind: Exclude<ShapeKind, 'line'> | undefined =
    kind && kind !== 'line' ? kind : kind === 'line' ? 'rect' : undefined;

  const onClipSizeChange = (dimension: 'width' | 'height', rawValue: number) => {
    const nextValue = Math.max(1, Math.min(5000, Math.round(rawValue)));
    const g = activeLayer.imageClipGeometry ?? {};
    const currentWidth = g.width ?? DEFAULT_CLIP_SIZE;
    const currentHeight = g.height ?? DEFAULT_CLIP_SIZE;
    const nextGeometry = { ...g };

    if (dimension === 'width') nextGeometry.width = nextValue;
    else nextGeometry.height = nextValue;

    const clipKind = activeLayer.imageClipShapeKind;
    if (clipKind && clipKind !== 'line' && aspectLocked) {
      if (dimension === 'width') {
        const ratio = currentHeight / Math.max(1, currentWidth);
        nextGeometry.height = Math.max(1, Math.min(5000, Math.round(nextValue * ratio)));
      } else {
        const ratio = currentWidth / Math.max(1, currentHeight);
        nextGeometry.width = Math.max(1, Math.min(5000, Math.round(nextValue * ratio)));
      }
    }

    onLayerChange(activeLayer.id, { imageClipGeometry: nextGeometry });
  };

  const onClipSizeReset = (dimension: 'width' | 'height') => {
    const g = activeLayer.imageClipGeometry ?? {};
    const clipKind = activeLayer.imageClipShapeKind;
    if (clipKind && clipKind !== 'line' && aspectLocked) {
      onLayerChange(activeLayer.id, {
        imageClipGeometry: { ...g, width: DEFAULT_CLIP_SIZE, height: DEFAULT_CLIP_SIZE },
      });
      return;
    }
    onLayerChange(activeLayer.id, {
      imageClipGeometry: { ...g, [dimension]: DEFAULT_CLIP_SIZE },
    });
  };

  return (
    <SidebarSection title={t('imageClipMaskSection')}>
      <LabeledToggle
        label={t('imageClipMaskApply')}
        checked={maskOn}
        onChange={(checked) => {
          if (checked) {
            const k = activeLayer.imageClipShapeKind;
            if (k && k !== 'line') {
              onLayerChange(activeLayer.id, { imageClipMaskEnabled: true });
            } else {
              onLayerChange(activeLayer.id, defaultImageClipMaskPatch('rect'));
            }
          } else {
            onLayerChange(activeLayer.id, { imageClipMaskEnabled: false });
          }
        }}
      />

      {maskOn && (
        <>
          <SliderSelect
            label={t('shapeKind')}
            value={effectiveKind ?? 'rect'}
            onChange={(value) => {
              const next = value as Exclude<ShapeKind, 'line'>;
              onLayerChange(activeLayer.id, {
                imageClipMaskEnabled: true,
                imageClipShapeKind: next,
              });
            }}
            options={IMAGE_CLIP_SHAPE_KINDS.map((value) => ({
              value,
              label: t(SHAPE_KIND_LABEL_KEY[value]),
            }))}
          />

          {effectiveKind && (
            <>
              <LabeledToggle
                label={t('shapeLockAspect')}
                checked={aspectLocked}
                onChange={setAspectLocked}
              />
              <div className="sb-slider-row">
                <span className="sb-slider-label">
                  <span>{t('shapeWidth')}</span>
                  <SliderValueWithReset
                    value={`${Math.round(activeLayer.imageClipGeometry?.width ?? DEFAULT_CLIP_SIZE)}`}
                    title={t('resetTransform')}
                    onReset={() => onClipSizeReset('width')}
                  />
                </span>
                <input
                  className="sb-param-number-input"
                  type="number"
                  min={1}
                  max={5000}
                  step={1}
                  value={Math.round(activeLayer.imageClipGeometry?.width ?? DEFAULT_CLIP_SIZE)}
                  onChange={(e) => {
                    const next = Number.parseInt(e.target.value, 10);
                    if (!Number.isFinite(next)) return;
                    onClipSizeChange('width', next);
                  }}
                />
              </div>
              <div className="sb-slider-row">
                <span className="sb-slider-label">
                  <span>{t('shapeHeight')}</span>
                  <SliderValueWithReset
                    value={`${Math.round(activeLayer.imageClipGeometry?.height ?? DEFAULT_CLIP_SIZE)}`}
                    title={t('resetTransform')}
                    onReset={() => onClipSizeReset('height')}
                  />
                </span>
                <input
                  className="sb-param-number-input"
                  type="number"
                  min={1}
                  max={5000}
                  step={1}
                  value={Math.round(activeLayer.imageClipGeometry?.height ?? DEFAULT_CLIP_SIZE)}
                  onChange={(e) => {
                    const next = Number.parseInt(e.target.value, 10);
                    if (!Number.isFinite(next)) return;
                    onClipSizeChange('height', next);
                  }}
                />
              </div>
              {effectiveKind === 'rect' && (
                <FieldSlider
                  label={'shapeCornerRadius'}
                  min={0}
                  max={100}
                  step={1}
                  value={activeLayer.imageClipGeometry?.cornerRadius ?? 0}
                  defaultValue={0}
                  onChange={(value) => onLayerChange(activeLayer.id, {
                    imageClipGeometry: { ...(activeLayer.imageClipGeometry ?? {}), cornerRadius: value },
                  })}
                />
              )}
              {effectiveKind === 'polygon' && (
                <FieldSlider
                  label={'shapeSides'}
                  min={3}
                  max={16}
                  step={1}
                  value={activeLayer.imageClipGeometry?.sides ?? 5}
                  defaultValue={5}
                  onChange={(value) => onLayerChange(activeLayer.id, {
                    imageClipGeometry: { ...(activeLayer.imageClipGeometry ?? {}), sides: value },
                  })}
                />
              )}
              <FieldSlider
                label={'imageClipPanX'}
                min={-1}
                max={1}
                step={0.05}
                value={activeLayer.imageClipPanX ?? 0}
                defaultValue={0}
                getValueString={(v) => `${Math.round(v * 100)}%`}
                onChange={(value) => onLayerChange(activeLayer.id, { imageClipPanX: value })}
              />
              <FieldSlider
                label={'imageClipPanY'}
                min={-1}
                max={1}
                step={0.05}
                value={activeLayer.imageClipPanY ?? 0}
                defaultValue={0}
                getValueString={(v) => `${Math.round(v * 100)}%`}
                onChange={(value) => onLayerChange(activeLayer.id, { imageClipPanY: value })}
              />
            </>
          )}
        </>
      )}
    </SidebarSection>
  );
}
