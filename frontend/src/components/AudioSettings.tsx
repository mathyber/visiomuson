import { useState } from "react";
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useT } from "../i18n";
import { FieldSlider, GetValueString, NumericFieldDef } from "./FieldSlider";
import SidebarSection from "./SidebarSection";
import { DEFAULT_AUDIO_SETTINGS } from "@shared/audioDefaults.js";

// Master slider: 0.5 = all three at their defaults; 0 = all zeros; 1 = 2× defaults.
// Multipliers derived so (0.5 * M = default), making the center the "sweet spot".
const STRICTNESS_TO_MIN_LEVEL  = DEFAULT_AUDIO_SETTINGS.beatMinLevel      / 0.5; // 0.36
const STRICTNESS_TO_FLUX       = DEFAULT_AUDIO_SETTINGS.beatFluxThreshold  / 0.5; // 0.08
const STRICTNESS_TO_BROADNESS  = DEFAULT_AUDIO_SETTINGS.beatBroadnessRatio / 0.5; // 0.50
const DEFAULT_BEAT_STRICTNESS  = 0.5;

const r2 = (v: number) => Math.round(v * 100) / 100;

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
    const [beatDetailsOpen, setBeatDetailsOpen] = useState(false);

    const handleStrictnessChange = (value: number) => {
        setBeatStrictness(value);
        onBeatMinLevelChange?.(r2(value * STRICTNESS_TO_MIN_LEVEL));
        onBeatFluxThresholdChange?.(r2(value * STRICTNESS_TO_FLUX));
        onBeatBroadnessRatioChange?.(r2(value * STRICTNESS_TO_BROADNESS));
    };

    // Manual mode: individual sliders diverge from what the master would produce.
    // In that state the master value display shows "—" to signal it's not in control.
    const isManualMode = (
        (beatMinLevel      !== undefined && r2(beatMinLevel)      !== r2(beatStrictness * STRICTNESS_TO_MIN_LEVEL))  ||
        (beatFluxThreshold !== undefined && r2(beatFluxThreshold) !== r2(beatStrictness * STRICTNESS_TO_FLUX))       ||
        (beatBroadnessRatio !== undefined && r2(beatBroadnessRatio) !== r2(beatStrictness * STRICTNESS_TO_BROADNESS))
    );

    const baseValues: AudioSettingsValues = { sensitivity, smoothing };
    const baseDefaultValues: AudioSettingsValues = {
        sensitivity: defaultSensitivity,
        smoothing: defaultSmoothing,
    };
    const onBaseChange = (label: string, value: number) => {
        if (label === 'sensitivity') onSensitivityChange(value);
        else if (label === 'smoothing') onSmoothingChange(value);
    };

    const showBeatControls = beatMinLevel !== undefined || beatFluxThreshold !== undefined || beatBroadnessRatio !== undefined;

    return (
        <SidebarSection title={t('sectionAudio')}>
            <AudioSettings
                values={baseValues}
                defaultValues={baseDefaultValues}
                onChange={onBaseChange}
            />
            {showBeatControls && <>
                <div className="beat-master-row">
                    <FieldSlider
                        label="beatStrictness"
                        min={0}
                        max={1}
                        step={0.01}
                        value={beatStrictness}
                        defaultValue={DEFAULT_BEAT_STRICTNESS}
                        resetLabel="resetTransform"
                        onChange={handleStrictnessChange}
                        getValueString={(v) => isManualMode ? '—' : v.toFixed(2)}
                    />
                    <button
                        className={`beat-expand-btn${beatDetailsOpen ? ' beat-expand-btn--open' : ''}`}
                        title={t('beatFineTune')}
                        onClick={(e) => {
                            e.stopPropagation();
                            setBeatDetailsOpen(v => !v);
                        }}
                    >
                        {beatDetailsOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                    </button>
                </div>
                {beatDetailsOpen && <>
                    {beatMinLevel !== undefined && (
                        <FieldSlider
                            label="beatMinLevel"
                            min={0} max={1} step={0.01}
                            value={beatMinLevel}
                            defaultValue={defaultBeatMinLevel}
                            resetLabel="resetTransform"
                            onChange={v => onBeatMinLevelChange?.(v)}
                            getValueString={getValueString}
                        />
                    )}
                    {beatFluxThreshold !== undefined && (
                        <FieldSlider
                            label="beatFluxThreshold"
                            min={0} max={0.5} step={0.01}
                            value={beatFluxThreshold}
                            defaultValue={defaultBeatFluxThreshold}
                            resetLabel="resetTransform"
                            onChange={v => onBeatFluxThresholdChange?.(v)}
                            getValueString={getValueString}
                        />
                    )}
                    {beatBroadnessRatio !== undefined && (
                        <FieldSlider
                            label="beatBroadnessRatio"
                            min={0} max={1} step={0.05}
                            value={beatBroadnessRatio}
                            defaultValue={defaultBeatBroadnessRatio}
                            resetLabel="resetTransform"
                            onChange={v => onBeatBroadnessRatioChange?.(v)}
                            getValueString={getValueString}
                        />
                    )}
                </>}
            </>}
        </SidebarSection>
    )
};
