import { useT } from "../i18n";
import { FieldSlider } from "./FieldSlider";
import SidebarSection from "./SidebarSection";
import { DEFAULT_AUDIO_SETTINGS } from "@shared/audioDefaults.js";

const getValueString = (v: number) => `${v.toFixed(2)}`;

export function AudioSidebarSection({
    sensitivity,
    smoothing,
    defaultSensitivity = DEFAULT_AUDIO_SETTINGS.sensitivity,
    defaultSmoothing = DEFAULT_AUDIO_SETTINGS.smoothing,
    onSensitivityChange,
    onSmoothingChange,
}: {
    sensitivity: number;
    smoothing: number;
    defaultSensitivity?: number;
    defaultSmoothing?: number;
    onSensitivityChange: (value: number) => void;
    onSmoothingChange: (value: number) => void;
}) {
    const { t } = useT();

    return (
        <SidebarSection title={t('sectionAudio')}>
            <FieldSlider
                label="sensitivity"
                min={0.2}
                max={3}
                step={0.05}
                value={sensitivity}
                defaultValue={defaultSensitivity}
                resetLabel="resetTransform"
                onChange={onSensitivityChange}
                getValueString={getValueString}
            />
            <FieldSlider
                label="smoothing"
                min={0}
                max={0.99}
                step={0.01}
                value={smoothing}
                defaultValue={defaultSmoothing}
                resetLabel="resetTransform"
                onChange={onSmoothingChange}
                getValueString={getValueString}
            />
        </SidebarSection>
    );
}
