import SidebarSection from '../SidebarSection.js';
import { SliderRange, SliderValueWithReset } from '../Sidebar.js';

interface NumericSchemaEntry {
  type: string;
  min?: number;
  max?: number;
  step?: number;
  default: number | boolean | string;
  label: { en: string; ru: string };
}

interface Props {
  lang: 'ru' | 'en';
  title: string;
  resetTitle: string;
  schema: Record<string, NumericSchemaEntry>;
  current: Record<string, number>;
  onResetParam: (key: string, defaultValue: number) => void;
  onChangeParam: (key: string, value: number) => void;
}

export default function SpectrumProcessingPanel({
  lang,
  title,
  resetTitle,
  schema,
  current,
  onResetParam,
  onChangeParam,
}: Props) {
  return (
    <SidebarSection title={title}>
      {Object.entries(schema).map(([key, def]) => {
        if (def.type !== 'number') return null;
        const fallback = typeof def.default === 'number' ? def.default : 0;
        const numericValue = typeof current[key] === 'number' ? current[key] : fallback;
        return (
          <SliderRange
            key={key}
            label={def.label[lang]}
            valueDisplay={(
              <SliderValueWithReset
                value={String(numericValue)}
                title={resetTitle}
                onReset={() => onResetParam(key, fallback)}
              />
            )}
            min={def.min ?? 0}
            max={def.max ?? 1}
            step={def.step ?? 1}
            value={numericValue}
            onChange={(value) => onChangeParam(key, value)}
          />
        );
      })}
    </SidebarSection>
  );
}
