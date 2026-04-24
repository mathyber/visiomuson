import { useT } from "../i18n";
import { FieldSlider, GetValueString, NumericFieldDef } from "./FieldSlider";
import SidebarSection from "./SidebarSection";
import { DEFAULT_AUDIO_SETTINGS } from "@shared/audioDefaults.js";

const getValueString: GetValueString = (v) => `${v.toFixed(2)}`;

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
    },
    {
        label: 'beatMinLevel',
        min: 0,
        max: 1,
        step: 0.01,
        getValueString
    }
];

type AudioSettingsValues = {
    sensitivity: number;
    smoothing: number;
    beatMinLevel?: number;
};

export function AudioSettings({
    values,
    defaultValues = DEFAULT_AUDIO_SETTINGS,
    onChange
}: {
    values: AudioSettingsValues;
    defaultValues?: AudioSettingsValues;
    onChange: (label: string, value: number) => void
}) {
    return (
        <>
            {
                AudioFields
                    .filter(field => field.label in values)
                    .map(field => <FieldSlider
                        key={field.label}
                        label={field.label}
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={values[field.label as keyof AudioSettingsValues] ?? 0}
                        defaultValue={defaultValues[field.label as keyof AudioSettingsValues] ?? 0}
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
    beatMinLevel,
    defaultSensitivity = DEFAULT_AUDIO_SETTINGS.sensitivity,
    defaultSmoothing = DEFAULT_AUDIO_SETTINGS.smoothing,
    defaultBeatMinLevel = DEFAULT_AUDIO_SETTINGS.beatMinLevel,
    onSensitivityChange,
    onSmoothingChange,
    onBeatMinLevelChange
}: {
    sensitivity: number;
    smoothing: number;
    beatMinLevel?: number;
    defaultSensitivity?: number;
    defaultSmoothing?: number;
    defaultBeatMinLevel?: number;
    onSensitivityChange: (value: number) => void;
    onSmoothingChange: (value: number) => void;
    onBeatMinLevelChange?: (value: number) => void;
}) {
    const { t } = useT();
    const values: AudioSettingsValues = {
        sensitivity,
        smoothing
    };
    if (beatMinLevel !== undefined) values.beatMinLevel = beatMinLevel;
    const defaultValues: AudioSettingsValues = {
        sensitivity: defaultSensitivity,
        smoothing: defaultSmoothing,
    };
    if (beatMinLevel !== undefined) defaultValues.beatMinLevel = defaultBeatMinLevel;
    const onChange = (label: string, value: number) => {
        if (label === 'sensitivity') {
            onSensitivityChange(value);
        } else if (label === 'smoothing') {
            onSmoothingChange(value);
        } else if (label === 'beatMinLevel') {
            onBeatMinLevelChange?.(value);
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
