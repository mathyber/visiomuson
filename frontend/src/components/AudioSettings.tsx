import { useT } from "../i18n";
import { FieldSlider, GetValueString, NumericFieldDef } from "./FieldSlider";
import SidebarSection from "./SidebarSection";

const getValueString: GetValueString = (v) => `${v.toFixed(2)}`;

const DEFAULT_AUDIO_SETTINGS = {
    sensitivity: 1,
    smoothing: 0.8,
};

const AudioFields: NumericFieldDef[] = [
    {
        label: 'sensitivity',
        min: 0.2,
        max: 3,
        step: 0.05,
        getValueString
    },
    {
        label: 'smoothing',
        min: 0,
        max: 0.99,
        step: 0.01,
        getValueString
    }
];

export function AudioSettings({
    values,
    defaultValues = DEFAULT_AUDIO_SETTINGS,
    onChange
}: {
    values: typeof DEFAULT_AUDIO_SETTINGS;
    defaultValues?: typeof DEFAULT_AUDIO_SETTINGS;
    onChange: (label: string, value: number) => void
}) {
    return (
        <>
            {
                AudioFields.map(field => <FieldSlider
                    key={field.label}
                    label={field.label}
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={values[field.label as keyof typeof values]}
                    defaultValue={defaultValues[field.label as keyof typeof defaultValues]}
                    resetLabel="resetTransform"
                    onChange={(value) => onChange(field.label, value)}
                    getValueString={field.getValueString}

                />)
            }
        </>
    );
}

export function AudioSidebarSection({
    sensitivity,
    smoothing,
    defaultSensitivity = DEFAULT_AUDIO_SETTINGS.sensitivity,
    defaultSmoothing = DEFAULT_AUDIO_SETTINGS.smoothing,
    onSensitivityChange,
    onSmoothingChange
}: {
    sensitivity: number;
    smoothing: number;
    defaultSensitivity?: number;
    defaultSmoothing?: number;
    onSensitivityChange: (value: number) => void;
    onSmoothingChange: (value: number) => void;
}) {
    const { t } = useT();
    const values: typeof DEFAULT_AUDIO_SETTINGS = {
        sensitivity,
        smoothing
    };
    const defaultValues: typeof DEFAULT_AUDIO_SETTINGS = {
        sensitivity: defaultSensitivity,
        smoothing: defaultSmoothing,
    };
    const onChange = (label: string, value: number) => {
        if (label === Object.keys(DEFAULT_AUDIO_SETTINGS)[0]) {
            onSensitivityChange(value);
        } else if (label === Object.keys(DEFAULT_AUDIO_SETTINGS)[1]) {
            onSmoothingChange(value);
        }
    };

    return (
        <SidebarSection title={t('sectionAudio')}>
            <AudioSettings
                values={values}
                defaultValues={defaultValues}
                onChange={onChange}
            />
        </SidebarSection>
    )
};
