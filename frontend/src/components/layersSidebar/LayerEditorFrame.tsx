import type { Layer } from '../../api/client.js';
import type { EffectTransform } from '../../visualizer/transform.js';
import LayerCommonSections from './LayerCommonSections.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

export interface LayerCommonProps {
  activeLayer: Layer;
  t: (key: any) => string;
  paletteEnabled: boolean;
  blendModes: Array<{ value: string; label: string }>;
  globalSensitivity: number;
  globalSmoothing: number;
  onLayerChange: (id: string, patch: LayerPatch) => void;
}

interface Props {
  specific: React.ReactNode;
  sections?: React.ReactNode[];
  commonProps: LayerCommonProps;
}

export default function LayerEditorFrame({ specific, sections = [], commonProps }: Props) {
  return (
    <div className="layer-body">
      {specific}
      {sections.map((section, idx) => <div key={`layer-section-${idx}`}>{section}</div>)}
      <LayerCommonSections {...commonProps} />
    </div>
  );
}
