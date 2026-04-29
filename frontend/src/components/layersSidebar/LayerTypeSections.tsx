import type { Layer } from '../../api/client.js';

type ResolvedLayerType = 'text' | 'image' | 'shape' | 'effect' | 'spectrum';

interface Props {
  activeLayer: Layer;
  effectSpectrumCommonSection: React.ReactNode;
  effectParamsSection: React.ReactNode;
  spectrumCommonSection: React.ReactNode;
  spectrumParamsSection: React.ReactNode;
  includeEffectSpectrumCommon: boolean;
}

export default function LayerTypeSections({
  activeLayer,
  effectSpectrumCommonSection,
  effectParamsSection,
  spectrumCommonSection,
  spectrumParamsSection,
  includeEffectSpectrumCommon,
}: Props): React.ReactNode[] {
  const layerType = (activeLayer.layerType ?? 'effect') as ResolvedLayerType;

  const sectionsByType: Record<ResolvedLayerType, React.ReactNode[]> = {
    text: [],
    image: [],
    shape: [],
    effect: [
      includeEffectSpectrumCommon ? effectSpectrumCommonSection : null,
      effectParamsSection,
    ].filter(Boolean) as React.ReactNode[],
    spectrum: [
      spectrumCommonSection,
      spectrumParamsSection,
    ],
  };

  return sectionsByType[layerType];
}
