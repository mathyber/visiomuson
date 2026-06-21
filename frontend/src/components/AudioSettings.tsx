import { useState } from "react";
import { useT } from "../i18n";
import { FieldSlider, GetValueString, NumericFieldDef } from "./FieldSlider";
import SidebarSection from "./SidebarSection";
import { DEFAULT_AUDIO_SETTINGS } from "@shared/audioDefaults.js";

// Master slider maps 0..1 → all three beat params
// At 0.3: minLevel≈0.15, flux≈0.06, broadness≈0.21 (near defaults)
const STRICTNESS_TO_MIN_LEVEL = 0.5;
const STRICTNESS_TO_FLUX = 0.2;
const STRICTNESS_TO_BROADNESS = 0.7;
const DEFAULT_BEAT_STRICTNESS = +(DEFAULT_AUDIO_SETTINGS.beatMinLevel / STRICTNESS_TO_MIN_LEVEL).toFixed(2);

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
    },
    {
        label: 'beatFluxThreshold',
        min: 0,
        max: 0.5,
        step: 0.01,
        getValueString
    },
    {
        label: 'beatBroadnessRatio',
        min: 0,
        max: 1,
        step: 0.05,
        getValueString
    }
];

type AudioSettingsValues = {
    sensitivity: number;
    smoothing: number;
    beatMinLevel?: number;
    beatFluxThreshold?: number;
    beatBroadnessRatio?: number;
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
    beatFluxThreshold,
    beatBroadnessRatio,
    defaultSensitivity = DEFAULT_AUDIO_SETTINGS.sensitivity,
    defaultSmoothing = DEFAULT_AUDIO_SETTINGS.smoothing,
    defaultBeatMinLevel = DEFAULT_AUDIO_SETTINGS.beatMinLevel,
    defaultBeatFluxThreshold = DEFAULT_AUDIO_SETTINGS.beatFluxThreshold,
    defaultBeatBroadnessRatio = DEFAULT_AUDIO_SETTINGS.beatBroadnessRatio,
    onSensitivityChange,
    onSmoothingChange,
    onBeatMinLevelChange,
    onBeatFluxThresholdChange,
    onBeatBroadnessRatioChange,
}: {
    sensitivity: number;
    smoothing: number;
    beatMinLevel?: number;
    beatFluxThreshold?: number;
    beatBroadnessRatio?: number;
    defaultSensitivity?: number;
    defaultSmoothing?: number;
    defaultBeatMinLevel?: number;
    defaultBeatFluxThreshold?: number;
    defaultBeatBroadnessRatio?: number;
    onSensitivityChange: (value: number) => void;
    onSmoothingChange: (value: number) => void;
    onBeatMinLevelChange?: (value: number) => void;
    onBeatFluxThresholdChange?: (value: number) => void;
    onBeatBroadnessRatioChange?: (value: number) => void;
}) {
    const { t } = useT();
    const [beatStrictness, setBeatStrictness] = useState(DEFAULT_BEAT_STRICTNESS);

    const handleStrictnessChange = (value: number) => {
        setBeatStrictness(value);
        onBeatMinLevelChange?.(+(value * STRICTNESS_TO_MIN_LEVEL).toFixed(2));
        onBeatFluxThresholdChange?.(+(value * STRICTNESS_TO_FLUX).toFixed(2));
        onBeatBroadnessRatioChange?.(+(value * STRICTNESS_TO_BROADNESS).toFixed(2));
    };

    const values: AudioSettingsValues = { sensitivity, smoothing };
    if (beatMinLevel !== undefined) values.beatMinLevel = beatMinLevel;
    if (beatFluxThreshold !== undefined) values.beatFluxThreshold = beatFluxThreshold;
    if (beatBroadnessRatio !== undefined) values.beatBroadnessRatio = beatBroadnessRatio;
    const defaultValues: AudioSettingsValues = {
        sensitivity: defaultSensitivity,
        smoothing: defaultSmoothing,
    };
    if (beatMinLevel !== undefined) defaultValues.beatMinLevel = defaultBeatMinLevel;
    if (beatFluxThreshold !== undefined) defaultValues.beatFluxThreshold = defaultBeatFluxThreshold;
    if (beatBroadnessRatio !== undefined) defaultValues.beatBroadnessRatio = defaultBeatBroadnessRatio;
    const onChange = (label: string, value: number) => {
        if (label === 'sensitivity') {
            onSensitivityChange(value);
        } else if (label === 'smoothing') {
            onSmoothingChange(value);
        } else if (label === 'beatMinLevel') {
            onBeatMinLevelChange?.(value);
        } else if (label === 'beatFluxThreshold') {
            onBeatFluxThresholdChange?.(value);
        } else if (label === 'beatBroadnessRatio') {
            onBeatBroadnessRatioChange?.(value);
        }
    };

    const showBeatControls = beatMinLevel !== undefined || beatFluxThreshold !== undefined || beatBroadnessRatio !== undefined;

    return (
        <SidebarSection title={t('sectionAudio')}>
            <AudioSettings
                values={values}
                defaultValues={defaultValues}
                onChange={onChange}
            />
            {showBeatControls && (
                <FieldSlider
                    label="beatStrictness"
                    min={0}
                    max={1}
                    step={0.01}
                    value={beatStrictness}
                    defaultValue={DEFAULT_BEAT_STRICTNESS}
                    resetLabel="resetTransform"
                    onChange={handleStrictnessChange}
                    getValueString={(v) => v.toFixed(2)}
                />
            )}
        </SidebarSection>
    )
};
