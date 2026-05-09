import { Fragment } from 'react';
import type { Layer } from '../../api/client.js';
import type { EffectTransform } from '../../visualizer/transform.js';
import LayerCommonSections from './LayerCommonSections.js';
import LayerRealThumbnail from './LayerRealThumbnail.js';
import { getLayerDisplayName, getLayerTypeLabel } from './layerPresentation.js';
import { useT } from '../../i18n/index.js';
import { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';
import { EffectLayerPreviewData } from '../LayersSidebar.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

export interface LayerCommonProps {
  activeLayer: Layer;
  globalSensitivity: number;
  globalSmoothing: number;
  onLayerChange: (id: string, patch: LayerPatch) => void;
  effectLayerPreviewData: EffectLayerPreviewData;
  spectrumStylePreviewData: SpectrumStylePreviewData;
}

interface Props {
  specific: React.ReactNode;
  sections?: React.ReactNode[];
  commonProps: LayerCommonProps;
}

export default function LayerEditorFrame({ specific, sections = [], commonProps }: Props) {
  const { t, lang } = useT();

  const label = <div className="sb-label">
    {commonProps.activeLayer ? getLayerDisplayName(commonProps.activeLayer, t, lang, commonProps.effectLayerPreviewData, commonProps.spectrumStylePreviewData, 24) : '—'}
  </div>

  return (
    <div className="layer-body">
      <div className="layers-bottom-header">
        {commonProps.activeLayer && (
          <span className="layers-bottom-type">{getLayerTypeLabel(commonProps.activeLayer, t)}</span>
        )}
        {label}
      </div>
      <div className="layer-specific-section">
        <div className="layer-specific-header">
          <LayerRealThumbnail layer={commonProps.activeLayer} />
          {label}
        </div>
        {specific}
      </div>
      {sections.map((section, idx) => <Fragment key={`layer-section-${idx}`}>{section}</Fragment>)}
      <LayerCommonSections {...commonProps} />
    </div>
  );
}
