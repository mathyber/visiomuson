import { useMemo } from 'react';
import PaletteColorsBlock from './PaletteColorsBlock.js';
import type { Layer } from '../api/client.js';
import { collectOrderedUniqueLayerColors } from '../layerColorRemap.js';

interface Props {
  layers: Layer[];
  onProjectLayerColorChange: (index: number, newHex: string) => void;
  onProjectLayerColorRemove: (index: number) => void;
  onProjectLayerColorAdd: () => void;
  onProjectPalettePresetSelect: (presetName: string) => void;
}

export default function ProjectLayerColorsSection({
  layers,
  onProjectLayerColorChange,
  onProjectLayerColorRemove,
  onProjectLayerColorAdd,
  onProjectPalettePresetSelect,
}: Props) {
  const colors = useMemo(() => collectOrderedUniqueLayerColors(layers), [layers]);

  return (
    <PaletteColorsBlock
      containerStyle={{ marginTop: 10 }}
      reactKeyPrefix="project-colors"
      colors={colors}
      onPresetSelect={onProjectPalettePresetSelect}
      onColorChange={onProjectLayerColorChange}
      onColorRemove={onProjectLayerColorRemove}
      onColorAdd={onProjectLayerColorAdd}
      allowRemoveLast
    />
  );
}
