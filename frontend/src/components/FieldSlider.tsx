import { TranslationKey, useT } from "../i18n";
import { SliderRange, SliderValueWithReset } from "./Sidebar";

export type GetValueString = (value: number) => string;

export type NumericFieldDef = {
    label: TranslationKey;
    min: number;
    max: number;
    step: number;
    getValueString?: GetValueString;
};

export type FieldSettings = Omit<NumericFieldDef, 'label'>;

export function FieldSlider({
    label,
    min,
    max,
    step,
    value,
    defaultValue,
    resetLabel,
    onChange,
    getValueString,
}: {
    label: TranslationKey;
    min: number;
    max: number;
    step: number;
    value: number;
    defaultValue: number;
    resetLabel?: TranslationKey;
    onChange: (value: number) => void;
    getValueString?: GetValueString;
}) {
    const { t } = useT();
    return (
        <SliderRange
            label={t(label)}
            valueDisplay={
                <SliderValueWithReset
                    value={getValueString ? getValueString(value) : String(value)}
                    title={t(resetLabel ?? 'resetTransform')}
                    onReset={() => onChange(defaultValue)}
                />
            }
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={onChange}
        />
    );
}
