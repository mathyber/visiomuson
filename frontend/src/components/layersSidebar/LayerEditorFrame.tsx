import { Fragment } from 'react';
import type { Layer } from '../../api/client.js';
import type { EffectTransform } from '../../visualizer/transform.js';
import LayerCommonSections from './LayerCommonSections.js';
import LayerRealThumbnail from './LayerRealThumbnail.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

export interface LayerCommonProps {
  activeLayer: Layer;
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
      <div className="layer-specific-section">
        <LayerRealThumbnail layer={commonProps.activeLayer} />
        {specific}
      </div>
      {sections.map((section, idx) => <Fragment key={`layer-section-${idx}`}>{section}</Fragment>)}
      <LayerCommonSections {...commonProps} />
    </div>
  );
}
