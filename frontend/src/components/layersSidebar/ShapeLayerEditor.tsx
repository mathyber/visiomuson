import SidebarSection from '../SidebarSection.js';
import ToggleSwitch from '../ToggleSwitch.js';
import { SliderRange, SliderSelect, SliderValueWithReset } from '../Sidebar.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';

const DEFAULT_SHAPE_SIZE = 200;

interface Props {
  activeLayer: Layer;
  shapeAspectLocked: boolean;
  onToggleShapeAspectLock: (checked: boolean) => void;
  onShapeSizeChange: (dimension: 'width' | 'height', value: number) => void;
  onShapeSizeReset: (dimension: 'width' | 'height') => void;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function ShapeLayerEditor({
  activeLayer,
  shapeAspectLocked,
  onToggleShapeAspectLock,
  onShapeSizeChange,
  onShapeSizeReset,
  onLayerChange,
}: Props) {
  const { t } = useT();
  return (
    <>
      <SidebarSection title={t('shapeKind')}>
        <SliderSelect
          label={t('shapeKind')}
          value={activeLayer.shapeKind ?? 'rect'}
          onChange={(value) => onLayerChange(activeLayer.id, { shapeKind: value as Layer['shapeKind'] })}
          options={[
            { value: 'rect', label: t('shapeRect') },
            { value: 'ellipse', label: t('shapeEllipse') },
            { value: 'line', label: t('shapeLine') },
            { value: 'polygon', label: t('shapePolygon') },
            { value: 'heart', label: t('shapeHeart') },
            { value: 'star', label: t('shapeStar') },
          ]}
        />
      </SidebarSection>
      <SidebarSection title={t('shapeStyle')}>
        <SliderSelect
          label={t('shapeRenderMode')}
          value={activeLayer.shapeStyle?.renderMode ?? 'fill+stroke'}
          onChange={(value) => onLayerChange(activeLayer.id, {
            shapeStyle: { ...(activeLayer.shapeStyle ?? {}), renderMode: value as NonNullable<Layer['shapeStyle']>['renderMode'] },
          })}
          options={[
            { value: 'fill', label: t('shapeFill') },
            { value: 'stroke', label: t('shapeStroke') },
            { value: 'fill+stroke', label: t('shapeFillStroke') },
          ]}
        />
        {(activeLayer.shapeKind !== 'line') && (activeLayer.shapeStyle?.renderMode ?? 'fill+stroke') !== 'stroke' && (
          <>
            <div className="sb-row">
              <span className="sb-slider-label sb-slider-label--full">{t('shapeFillColor')}</span>
              <input
                type="color"
                value={activeLayer.shapeStyle?.fillColor ?? '#ffffff'}
                onChange={(e) => onLayerChange(activeLayer.id, {
                  shapeStyle: { ...(activeLayer.shapeStyle ?? {}), fillColor: e.target.value },
                })}
                className="sb-color-input"
                style={{ width: 48 }}
              />
            </div>
            <SliderRange
              label={t('shapeFillOpacity')}
              valueDisplay={(
                <SliderValueWithReset
                  value={`${Math.round((activeLayer.shapeStyle?.fillOpacity ?? 0.18) * 100)}%`}
                  title={t('resetTransform')}
                  onReset={() => onLayerChange(activeLayer.id, {
                    shapeStyle: { ...(activeLayer.shapeStyle ?? {}), fillOpacity: 0.18 },
                  })}
                />
              )}
              min={0}
              max={1}
              step={0.05}
              value={activeLayer.shapeStyle?.fillOpacity ?? 0.18}
              onChange={(value) => onLayerChange(activeLayer.id, {
                shapeStyle: { ...(activeLayer.shapeStyle ?? {}), fillOpacity: value },
              })}
            />
          </>
        )}
        {(activeLayer.shapeStyle?.renderMode ?? 'fill+stroke') !== 'fill' && (
          <>
            <div className="sb-row">
              <span className="sb-slider-label sb-slider-label--full">{t('shapeStrokeColor')}</span>
              <input
                type="color"
                value={activeLayer.shapeStyle?.strokeColor ?? '#ffffff'}
                onChange={(e) => onLayerChange(activeLayer.id, {
                  shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeColor: e.target.value },
                })}
                className="sb-color-input"
                style={{ width: 48 }}
              />
            </div>
            <SliderRange
              label={t('shapeStrokeOpacity')}
              valueDisplay={(
                <SliderValueWithReset
                  value={`${Math.round((activeLayer.shapeStyle?.strokeOpacity ?? 1) * 100)}%`}
                  title={t('resetTransform')}
                  onReset={() => onLayerChange(activeLayer.id, {
                    shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeOpacity: 1 },
                  })}
                />
              )}
              min={0}
              max={1}
              step={0.05}
              value={activeLayer.shapeStyle?.strokeOpacity ?? 1}
              onChange={(value) => onLayerChange(activeLayer.id, {
                shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeOpacity: value },
              })}
            />
            <SliderRange
              label={t('shapeStrokeWidth')}
              valueDisplay={(
                <SliderValueWithReset
                  value={`${Math.round(activeLayer.shapeStyle?.strokeWidth ?? 4)}px`}
                  title={t('resetTransform')}
                  onReset={() => onLayerChange(activeLayer.id, {
                    shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeWidth: 4 },
                  })}
                />
              )}
              min={1}
              max={60}
              step={1}
              value={activeLayer.shapeStyle?.strokeWidth ?? 4}
              onChange={(value) => onLayerChange(activeLayer.id, {
                shapeStyle: { ...(activeLayer.shapeStyle ?? {}), strokeWidth: value },
              })}
            />
          </>
        )}
      </SidebarSection>
      <SidebarSection title={t('shapeGeometry')}>
        {activeLayer.shapeKind !== 'line' && (
          <div className="sb-row">
            <span className="sb-slider-label sb-slider-label--full"><span>{t('shapeLockAspect')}</span></span>
            <ToggleSwitch checked={shapeAspectLocked} onChange={onToggleShapeAspectLock} />
          </div>
        )}
        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('shapeWidth')}</span>
              <SliderValueWithReset
                value={`${Math.round(activeLayer.shapeGeometry?.width ?? DEFAULT_SHAPE_SIZE)}`}
              title={t('resetTransform')}
              onReset={() => onShapeSizeReset('width')}
            />
          </span>
          <input
            className="sb-param-number-input"
            type="number"
            min={1}
            max={5000}
            step={1}
            value={Math.round(activeLayer.shapeGeometry?.width ?? DEFAULT_SHAPE_SIZE)}
            onChange={(e) => {
              const next = Number.parseInt(e.target.value, 10);
              if (!Number.isFinite(next)) return;
              onShapeSizeChange('width', next);
            }}
          />
        </div>
        {activeLayer.shapeKind !== 'line' && (
          <div className="sb-slider-row">
            <span className="sb-slider-label">
              <span>{t('shapeHeight')}</span>
              <SliderValueWithReset
                value={`${Math.round(activeLayer.shapeGeometry?.height ?? DEFAULT_SHAPE_SIZE)}`}
                title={t('resetTransform')}
                onReset={() => onShapeSizeReset('height')}
              />
            </span>
            <input
              className="sb-param-number-input"
              type="number"
              min={1}
              max={5000}
              step={1}
              value={Math.round(activeLayer.shapeGeometry?.height ?? DEFAULT_SHAPE_SIZE)}
              onChange={(e) => {
                const next = Number.parseInt(e.target.value, 10);
                if (!Number.isFinite(next)) return;
                onShapeSizeChange('height', next);
              }}
            />
          </div>
        )}
        {activeLayer.shapeKind === 'rect' && (
          <SliderRange
            label={t('shapeCornerRadius')}
            valueDisplay={(
              <SliderValueWithReset
                value={`${Math.round(activeLayer.shapeGeometry?.cornerRadius ?? 0)}`}
                title={t('resetTransform')}
                onReset={() => onLayerChange(activeLayer.id, {
                  shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), cornerRadius: 0 },
                })}
              />
            )}
            min={0}
            max={100}
            step={1}
            value={activeLayer.shapeGeometry?.cornerRadius ?? 0}
            onChange={(value) => onLayerChange(activeLayer.id, {
              shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), cornerRadius: value },
            })}
          />
        )}
        {activeLayer.shapeKind === 'polygon' && (
          <SliderRange
            label={t('shapeSides')}
            valueDisplay={(
              <SliderValueWithReset
                value={`${Math.round(activeLayer.shapeGeometry?.sides ?? 5)}`}
                title={t('resetTransform')}
                onReset={() => onLayerChange(activeLayer.id, {
                  shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), sides: 5 },
                })}
              />
            )}
            min={3}
            max={16}
            step={1}
            value={activeLayer.shapeGeometry?.sides ?? 5}
            onChange={(value) => onLayerChange(activeLayer.id, {
              shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), sides: value },
            })}
          />
        )}
        {activeLayer.shapeKind === 'line' && (
          <SliderSelect
            label={t('shapeLineCap')}
            value={activeLayer.shapeGeometry?.lineCap ?? 'round'}
            onChange={(value) => onLayerChange(activeLayer.id, {
              shapeGeometry: { ...(activeLayer.shapeGeometry ?? {}), lineCap: value as NonNullable<Layer['shapeGeometry']>['lineCap'] },
            })}
            options={[
              { value: 'butt', label: t('shapeLineCapButt') },
              { value: 'round', label: t('shapeLineCapRound') },
              { value: 'square', label: t('shapeLineCapSquare') },
            ]}
          />
        )}
      </SidebarSection>
      <SidebarSection title={t('shapeDistribution')}>
        <div className="sb-slider-row">
          <span className="sb-slider-label">
            <span>{t('shapeRepeatCount')}</span>
            <SliderValueWithReset
              value={`${Math.round(activeLayer.shapeRepeat?.repeatCount ?? 1)}`}
              title={t('resetTransform')}
              onReset={() => onLayerChange(activeLayer.id, {
                shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), repeatCount: 1 },
              })}
            />
          </span>
          <input
            className="sb-param-number-input"
            type="number"
            min={1}
            max={1000}
            step={1}
            value={Math.round(activeLayer.shapeRepeat?.repeatCount ?? 1)}
            onChange={(e) => {
              const next = Number.parseInt(e.target.value, 10);
              if (!Number.isFinite(next)) return;
              const clamped = Math.max(1, Math.min(1000, next));
              onLayerChange(activeLayer.id, {
                shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), repeatCount: clamped },
              });
            }}
          />
        </div>
        {(activeLayer.shapeRepeat?.repeatCount ?? 1) > 1 && (
          <>
            <SliderSelect
              label={t('shapeLayout')}
              value={activeLayer.shapeRepeat?.layout ?? 'grid'}
              onChange={(value) => onLayerChange(activeLayer.id, {
                shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), layout: value as NonNullable<Layer['shapeRepeat']>['layout'] },
              })}
              options={[
                { value: 'grid', label: t('shapeGrid') },
                { value: 'radial', label: t('shapeRadial') },
              ]}
            />
            {(activeLayer.shapeRepeat?.layout ?? 'grid') === 'grid' ? (
              <>
                <SliderRange
                  label={t('shapeGapX')}
                  valueDisplay={(
                    <SliderValueWithReset
                      value={`${Math.round(activeLayer.shapeRepeat?.gapX ?? 12)}`}
                      title={t('resetTransform')}
                      onReset={() => onLayerChange(activeLayer.id, {
                        shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), gapX: 12 },
                      })}
                    />
                  )}
                  min={0}
                  max={200}
                  step={1}
                  value={activeLayer.shapeRepeat?.gapX ?? 12}
                  onChange={(value) => onLayerChange(activeLayer.id, {
                    shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), gapX: value },
                  })}
                />
                <SliderRange
                  label={t('shapeGapY')}
                  valueDisplay={(
                    <SliderValueWithReset
                      value={`${Math.round(activeLayer.shapeRepeat?.gapY ?? 12)}`}
                      title={t('resetTransform')}
                      onReset={() => onLayerChange(activeLayer.id, {
                        shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), gapY: 12 },
                      })}
                    />
                  )}
                  min={0}
                  max={200}
                  step={1}
                  value={activeLayer.shapeRepeat?.gapY ?? 12}
                  onChange={(value) => onLayerChange(activeLayer.id, {
                    shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), gapY: value },
                  })}
                />
              </>
            ) : (
              <>
                <SliderRange
                  label={t('shapeRadialRadius')}
                  valueDisplay={(
                    <SliderValueWithReset
                      value={`${Math.round(activeLayer.shapeRepeat?.radialRadius ?? 25)}`}
                      title={t('resetTransform')}
                      onReset={() => onLayerChange(activeLayer.id, {
                        shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), radialRadius: 25 },
                      })}
                    />
                  )}
                  min={0}
                  max={300}
                  step={1}
                  value={activeLayer.shapeRepeat?.radialRadius ?? 25}
                  onChange={(value) => onLayerChange(activeLayer.id, {
                    shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), radialRadius: value },
                  })}
                />
                <SliderRange
                  label={t('shapeRadialStartAngle')}
                  valueDisplay={(
                    <SliderValueWithReset
                      value={`${Math.round(activeLayer.shapeRepeat?.radialStartAngle ?? 0)}°`}
                      title={t('resetTransform')}
                      onReset={() => onLayerChange(activeLayer.id, {
                        shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), radialStartAngle: 0 },
                      })}
                    />
                  )}
                  min={-360}
                  max={360}
                  step={1}
                  value={activeLayer.shapeRepeat?.radialStartAngle ?? 0}
                  onChange={(value) => onLayerChange(activeLayer.id, {
                    shapeRepeat: { ...(activeLayer.shapeRepeat ?? {}), radialStartAngle: value },
                  })}
                />
              </>
            )}
          </>
        )}
      </SidebarSection>
      <SidebarSection title={t('layerAnimation')}>
        <SliderSelect
          label={t('shapePulseMode')}
          value={activeLayer.shapeAudio?.pulseMode ?? 'scale'}
          onChange={(value) => onLayerChange(activeLayer.id, {
            shapeAudio: { ...(activeLayer.shapeAudio ?? {}), pulseMode: value as NonNullable<Layer['shapeAudio']>['pulseMode'] },
          })}
          options={[
            { value: 'none', label: t('shapePulseNone') },
            { value: 'scale', label: t('shapePulseScale') },
            { value: 'strokeWidth', label: t('shapePulseStrokeWidth') },
            { value: 'fillOpacity', label: t('shapePulseFillOpacity') },
          ]}
        />
        {(activeLayer.shapeAudio?.pulseMode ?? 'scale') !== 'none' && (
          <SliderRange
            label={t('shapePulseAmount')}
            valueDisplay={(
              <SliderValueWithReset
                value={`${Math.round((activeLayer.shapeAudio?.pulseAmount ?? 0.3) * 100)}%`}
                title={t('resetTransform')}
                onReset={() => onLayerChange(activeLayer.id, {
                  shapeAudio: { ...(activeLayer.shapeAudio ?? {}), pulseAmount: 0.3 },
                })}
              />
            )}
            min={0}
            max={1}
            step={0.05}
            value={activeLayer.shapeAudio?.pulseAmount ?? 0.3}
            onChange={(value) => onLayerChange(activeLayer.id, {
              shapeAudio: { ...(activeLayer.shapeAudio ?? {}), pulseAmount: value },
            })}
          />
        )}
      </SidebarSection>
    </>
  );
}
