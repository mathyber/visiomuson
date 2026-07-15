import SidebarSection from '../SidebarSection.js';
import { SliderSelect } from '../Sidebar.js';
import { InlineLabeledNumberInput } from '../InlineLabeledSelect.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import LabeledToggle from '../LabeledToggle.js';
import { FieldSlider } from '../FieldSlider.js';
import { SHAPE_KINDS } from '@shared/renderUtils.js';
import { SHAPE_STYLE_SCHEMA, SHAPE_GEOMETRY_SCHEMA, SHAPE_DISTRIBUTION_SCHEMA, SHAPE_PULSE_SCHEMA, SHAPE_GATE_KEYS } from '@shared/shapeSchema.js';
import { SHAPE_KIND_LABEL_KEY } from '../../layers/shapeKindLabels.js';
import SchemaParamsPanel from '../SchemaParamsPanel.js';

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
  const shapeKind = activeLayer.shapeKind ?? 'rect';
  const params = activeLayer.shapeParams ?? {};
  const renderMode = (params.renderMode as string | undefined) ?? 'fill+stroke';
  const repeatCount = typeof params.repeatCount === 'number' ? params.repeatCount : 1;
  const layout = (params.layout as string | undefined) ?? 'grid';

  // Gate values derived here (not stored) because `visibleWhen` can only test one field for exact
  // equality — see `shapeSchema.ts`'s comment on why compound conditions need this indirection.
  const current = {
    ...params,
    shapeKind,
    showFill: shapeKind !== 'line' && renderMode !== 'stroke',
    showStroke: renderMode !== 'fill',
    hasRepeat: repeatCount > 1,
    showGridRepeat: repeatCount > 1 && layout === 'grid',
    showRadialRepeat: repeatCount > 1 && layout === 'radial',
  };

  // `next` comes back already pruned to whichever ONE of the four section schemas the edited
  // control belongs to (`SchemaParamsPanel`'s own `pruneHiddenParams` only knows its own schema) —
  // it is a partial update, not the full params bag. Merge onto the existing `shapeParams` rather
  // than replacing it, or editing e.g. fill opacity in the Style panel would silently drop
  // width/height/repeatCount/pulseMode/etc. from storage (they'd fall back to `drawShape`'s bare
  // defaults, which is exactly the "shape shrinks to tiny" bug this comment is here to prevent).
  const handleParamsChange = (next: Record<string, unknown>) => {
    const patch = { ...next };
    for (const key of SHAPE_GATE_KEYS) delete patch[key];
    onLayerChange(activeLayer.id, { shapeParams: { ...(activeLayer.shapeParams ?? {}), ...patch } });
  };

  return (
    <>
      <SidebarSection title={t('shapeKind')}>
        <SliderSelect
          label={t('shapeKind')}
          value={shapeKind}
          onChange={(value) => onLayerChange(activeLayer.id, { shapeKind: value as Layer['shapeKind'] })}
          options={SHAPE_KINDS.map((value) => ({ value, label: t(SHAPE_KIND_LABEL_KEY[value]) }))}
        />
      </SidebarSection>
      <SchemaParamsPanel
        title={t('shapeStyle')}
        schema={SHAPE_STYLE_SCHEMA}
        current={current}
        onChange={handleParamsChange}
        resetTitle={t('resetTransform')}
      />
      <SidebarSection title={t('shapeGeometry')}>
        {shapeKind !== 'line' && (
          <LabeledToggle
            label={t('shapeLockAspect')}
            checked={shapeAspectLocked}
            onChange={onToggleShapeAspectLock}
          />
        )}
        <InlineLabeledNumberInput
          label={t('shapeWidth')}
          integer
          value={Math.round((params.width as number | undefined) ?? DEFAULT_SHAPE_SIZE)}
          min={1}
          max={5000}
          step={1}
          onChange={(next) => onShapeSizeChange('width', next)}
          resetTitle={t('resetTransform')}
          onReset={() => onShapeSizeReset('width')}
        />
        {shapeKind !== 'line' && (
          <InlineLabeledNumberInput
            label={t('shapeHeight')}
            integer
            value={Math.round((params.height as number | undefined) ?? DEFAULT_SHAPE_SIZE)}
            min={1}
            max={5000}
            step={1}
            onChange={(next) => onShapeSizeChange('height', next)}
            resetTitle={t('resetTransform')}
            onReset={() => onShapeSizeReset('height')}
          />
        )}
      </SidebarSection>
      <SchemaParamsPanel
        title={t('shapeGeometry')}
        schema={SHAPE_GEOMETRY_SCHEMA}
        current={current}
        onChange={handleParamsChange}
        resetTitle={t('resetTransform')}
      />
      <SchemaParamsPanel
        title={t('shapeDistribution')}
        schema={SHAPE_DISTRIBUTION_SCHEMA}
        current={current}
        onChange={handleParamsChange}
        resetTitle={t('resetTransform')}
      />
      <SchemaParamsPanel
        title={t('layerAnimation')}
        schema={SHAPE_PULSE_SCHEMA}
        current={current}
        onChange={handleParamsChange}
        resetTitle={t('resetTransform')}
      />
      <SidebarSection title={t('layerAnimation')}>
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
            defaultValue={45}
            getValueString={v => `${Math.round(v)}°/s`}
            onChange={(value) => onLayerChange(activeLayer.id, { spinSpeedDegPerSec: value })}
          />
        )}
      </SidebarSection>
    </>
  );
}
