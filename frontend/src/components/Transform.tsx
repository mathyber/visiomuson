import { FlipHorizontal, FlipVertical, RotateCcw } from "lucide-react";
import { TranslationKey, useT } from "../i18n";
import { CROP_DEFAULTS, DEFAULT_TRANSFORM, type EffectTransform } from "../visualizer/transform";
import { SliderRange, SliderValueWithReset } from "./Sidebar";
import SidebarSection from "./SidebarSection";

type GetValueString = (value: number) => string;

type NumericFieldDef = {
    label: TranslationKey;
    min: number;
    max: number;
    step: number;
    getValueString?: GetValueString;
};

type CropKey = 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom';

type FieldSettings = Pick<NumericFieldDef, 'min' | 'max' | 'step' | 'getValueString'>;

const OffsetFieldData: FieldSettings = {
    min: -100,
    max: 100,
    step: 1,
    getValueString: (v) => v.toFixed(2),
};

const ScaleFieldData: FieldSettings = {
    min: 0.01,
    max: 4,
    step: 0.01,
    getValueString: (v) => `${v.toFixed(2)}×`,
};

const CropFieldData: FieldSettings = {
    min: 0,
    max: 99,
    step: 1,
    getValueString: (v) => `${v}%`,
};

const TransformMainFields: NumericFieldDef[] = [
    {
        label: 'rotation',
        min: -180,
        max: 180,
        step: 1,
        getValueString: (v) => `${v}°`
    },
    {
        label: 'scale',
        ...ScaleFieldData
    },
    {
        label: 'scaleX',
        ...ScaleFieldData
    },
    {
        label: 'scaleY',
        ...ScaleFieldData
    },
    {
        label: 'offsetX',
        ...OffsetFieldData
    },
    {
        label: 'offsetY',
        ...OffsetFieldData
    },
];

const CropKeys: CropKey[] = ['cropLeft', 'cropRight', 'cropTop', 'cropBottom'];

function FieldSlider({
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
    resetLabel: TranslationKey;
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
                    title={t(resetLabel)}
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

export type TransformOnChange = (patch: Partial<EffectTransform>) => void;

export function Transform({
    form,
    onChange,
}: {
    form: EffectTransform;
    onChange: TransformOnChange;
}) {
    const { t } = useT();
    return (
        <>
            {TransformMainFields.map(({ label, min, max, step, getValueString }) => {
                const k = label as keyof EffectTransform;
                return (
                    <FieldSlider
                        key={label}
                        label={label}
                        min={min}
                        max={max}
                        step={step}
                        value={form[k] as number}
                        defaultValue={DEFAULT_TRANSFORM[k] as number}
                        resetLabel="resetTransform"
                        onChange={(value) => onChange({ [k]: value })}
                        getValueString={getValueString}
                    />
                );
            })}
            <div className="sb-row">
                {(['X', 'Y'] as const).map((axis) => {
                    const key = `mirror${axis}` as 'mirrorX' | 'mirrorY';
                    return (
                        <button
                            key={axis}
                            className={`btn-full${form[key] ? ' active' : ''}`}
                            title={t(key)}
                            onClick={() => onChange({ [key]: !form[key] })}
                        >
                            {axis === 'X' ? <FlipHorizontal size={15} /> : <FlipVertical size={15} />}
                        </button>
                    );
                })}
            </div>
        </>
    );
}

export type CropOnChange = (patch: Partial<Record<CropKey, number>>) => void;

export function Crop({
    form,
    onChange,
}: {
    // crop values stored as 0..1 fractions on the layer
    form: Partial<Record<CropKey, number>>;
    onChange: CropOnChange;
}) {
    return (
        <>
            {CropKeys.map((key) => (
                <FieldSlider
                    key={key}
                    label={key}
                    {...CropFieldData}
                    value={Math.round((form[key] ?? 0) * 100)}
                    defaultValue={0}
                    resetLabel="resetCrop"
                    onChange={(value) => onChange({ [key]: value / 100 })}
                />
            ))}
        </>
    );
}

export function TransformSidebarSection({
    onChange,
    transform,
    label
} : {
    onChange: TransformOnChange;
    transform: EffectTransform;
    label: TranslationKey;
}) {
    const { t } = useT();

    return <SidebarSection title={t(label)} actions={
        <button
            className="sb-reset-btn btn-icon"
            title={t('resetTransform')}
            onClick={() => onChange({ ...DEFAULT_TRANSFORM })}
        >
            <RotateCcw size={12} />
        </button>
    }>
        <Transform
            form={transform}
            onChange={onChange}
        />
    </SidebarSection>
}

export function CropSidebarSection({
    crop,
    onChange,
    label
} : {
    crop: Partial<Record<CropKey, number>>;
    onChange: CropOnChange;
    label: TranslationKey;
}) {
    const { t } = useT();

    return <SidebarSection title={t(label)} actions={
        <button
            className="sb-reset-btn btn-icon"
            title={t('resetTransform')}
            onClick={() => onChange({ ...CROP_DEFAULTS })}
        >
            <RotateCcw size={12} />
        </button>
    }>
        <Crop
            form={crop}
            onChange={onChange}
        />
    </SidebarSection>
}
