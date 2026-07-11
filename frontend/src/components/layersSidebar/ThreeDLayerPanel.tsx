import type { Layer } from '../../api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import SchemaParamsPanel from '../SchemaParamsPanel.js';

interface Props {
  activeLayer: Layer;
  commonProps: LayerCommonProps;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

// Diagnostic prototype: no i18n, plain English labels — throwaway until we decide 3D is worth pursuing.
const TEST_3D_SCHEMA: ParamSchema = {
  test3dCount: {
    type: 'number',
    label: { en: 'Object count', ru: 'Кол-во объектов' },
    default: 50,
    min: 1,
    max: 500,
    step: 1,
    ui: 'slider',
  },
  test3dGeometry: {
    type: 'select',
    label: { en: 'Geometry', ru: 'Геометрия' },
    default: 'torus',
    options: [
      { value: 'box', label: { en: 'Box', ru: 'Куб' } },
      { value: 'torus', label: { en: 'Torus', ru: 'Тор' } },
      { value: 'sphere', label: { en: 'Sphere', ru: 'Сфера' } },
    ],
  },
};

export default function ThreeDLayerPanel({ activeLayer, commonProps, onLayerChange }: Props) {
  const current = {
    test3dCount: activeLayer.test3dCount ?? 50,
    test3dGeometry: activeLayer.test3dGeometry ?? 'torus',
  };
  return (
    <LayerEditorFrame
      specific={(
        <div style={{ opacity: 0.7, fontSize: 12, padding: '4px 0' }}>
          Diagnostic prototype — live preview only, not recorded/exported yet.
        </div>
      )}
      sections={[
        <SchemaParamsPanel
          key="3d-params"
          title="3D (test)"
          schema={TEST_3D_SCHEMA}
          current={current}
          onChange={(params) => onLayerChange(activeLayer.id, params as Partial<Layer>)}
          resetTitle="Reset"
        />,
      ]}
      commonProps={commonProps}
    />
  );
}
