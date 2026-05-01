import { TranslationKey, useT } from "../i18n";
import { SliderRange, SliderValueWithReset } from "./Sidebar";

export type GetValueString = (value: number) => string;

export type NumericFieldDef = {
    label: TranslationKey | string;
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
    translateLabel = true,
    translateResetLabel = true,
}: {
    label: TranslationKey | string;
    min: number;
    max: number;
    step: number;
    value: number;
    defaultValue: number;
    resetLabel?: TranslationKey | string;
    onChange: (value: number) => void;
    getValueString?: GetValueString;
    translateLabel?: boolean;
    translateResetLabel?: boolean;
}) {
    const { t } = useT();
    const resolvedLabel = translateLabel ? t(label as TranslationKey) : label;
    const resolvedResetLabel = resetLabel ?? 'resetTransform';
    const resolvedResetTitle = translateResetLabel ? t(resolvedResetLabel as TranslationKey) : resolvedResetLabel;
    return (
        <SliderRange
            label={resolvedLabel}
            valueDisplay={
                <SliderValueWithReset
                    value={getValueString ? getValueString(value) : String(value)}
                    title={resolvedResetTitle}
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
