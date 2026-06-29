import { useT } from "../i18n";
import { FieldSlider } from "./FieldSlider";
import SidebarSection from "./SidebarSection";
import { DEFAULT_AUDIO_SETTINGS, DEFAULT_CROSSING_CONFIG } from "@shared/audioDefaults.js";
import type { CrossingConfig } from "@shared/audioDefaults.js";
import LabeledToggle from "./LabeledToggle";
import { useEffect, useRef } from "react";
import type { AudioSourceManager } from "../audio/AudioSourceManager.js";

const getValueString = (v: number) => `${v.toFixed(2)}`;

const BANDS = 30;
const BAR_SCALE = 0.88;
const GAP_RATIO = 0.2;

function CrossingCanvas({
    audioManager,
    crossingConfig,
}: {
    audioManager: AudioSourceManager;
    crossingConfig: CrossingConfig;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const rafRef = useRef<number | null>(null);
    const cfgRef = useRef(crossingConfig);
    cfgRef.current = crossingConfig;

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const draw = () => {
            const data = audioManager.getPcmAudioData() ?? audioManager.getAnalyser()?.getAudioData();
            const cfg = cfgRef.current;
            const w = canvas.width;
            const h = canvas.height;

            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = '#0d0d14';
            ctx.fillRect(0, 0, w, h);

            const leftBound = cfg.freqMin;
            const rightBound = cfg.freqMax;
            const threshold = cfg.threshold;

            if (data) {
                const bands = data.rawOctaveBands;

                const li = Math.max(0, Math.floor(leftBound * BANDS));
                const ri = Math.min(BANDS - 1, Math.ceil(rightBound * BANDS));
                let maxInZone = 0;
                for (let i = li; i <= ri; i++) if (bands[i] > maxInZone) maxInZone = bands[i];
                const isAbove = maxInZone > threshold;

                const totalW = w / BANDS;
                const barW = totalW * (1 - GAP_RATIO);
                const gapW = totalW * GAP_RATIO;
                for (let i = 0; i < BANDS; i++) {
                    const v = Math.min(1, Math.max(0, bands[i]));
                    if (v <= 0) continue;
                    const pos = i / BANDS;
                    const inZone = pos >= leftBound && pos <= rightBound;
                    const x = i * totalW + gapW / 2;
                    const bh = v * h * BAR_SCALE;
                    ctx.globalAlpha = inZone ? 1.0 : 0.22;
                    ctx.fillStyle = inZone ? (isAbove ? '#ff4444' : '#cc44cc') : '#666688';
                    ctx.fillRect(x, h - bh, barW, bh);
                }
                ctx.globalAlpha = 1.0;

                if (data.crossingActive) {
                    ctx.fillStyle = 'rgba(0, 255, 80, 0.35)';
                    ctx.fillRect(0, 0, w, h);
                }
            } else {
                ctx.fillStyle = 'rgba(255,255,255,0.15)';
                ctx.font = '11px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('no audio', w / 2, h / 2);
            }

            // Zone lines — always visible so you can set bounds without audio
            const leftX = leftBound * w;
            const rightX = rightBound * w;
            ctx.strokeStyle = '#00ff44';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.beginPath(); ctx.moveTo(leftX, 0); ctx.lineTo(leftX, h); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(rightX, 0); ctx.lineTo(rightX, h); ctx.stroke();
            ctx.setLineDash([]);

            const threshY = h - threshold * h * BAR_SCALE;
            const isAboveThresh = data ? data.crossingLevel > threshold : false;
            ctx.strokeStyle = isAboveThresh ? '#ff2222' : '#ff6666';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(leftX, threshY);
            ctx.lineTo(rightX, threshY);
            ctx.stroke();

            rafRef.current = requestAnimationFrame(draw);
        };

        rafRef.current = requestAnimationFrame(draw);
        return () => {
            if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        };
    }, [audioManager]);

    return (
        <canvas
            ref={canvasRef}
            width={256}
            height={80}
            style={{ width: '100%', height: 80, display: 'block', borderRadius: 3, marginBottom: 8 }}
        />
    );
}

export function AudioSidebarSection({
    sensitivity,
    smoothing,
    beatSensitivity,
    crossingConfig,
    audioManager,
    defaultSensitivity = DEFAULT_AUDIO_SETTINGS.sensitivity,
    defaultSmoothing = DEFAULT_AUDIO_SETTINGS.smoothing,
    defaultBeatSensitivity = DEFAULT_AUDIO_SETTINGS.beatSensitivity,
    onSensitivityChange,
    onSmoothingChange,
    onBeatSensitivityChange,
    onCrossingConfigChange,
}: {
    sensitivity: number;
    smoothing: number;
    beatSensitivity: number;
    crossingConfig?: CrossingConfig;
    audioManager?: AudioSourceManager | null;
    defaultSensitivity?: number;
    defaultSmoothing?: number;
    defaultBeatSensitivity?: number;
    onSensitivityChange: (value: number) => void;
    onSmoothingChange: (value: number) => void;
    onBeatSensitivityChange: (value: number) => void;
    onCrossingConfigChange?: (config: CrossingConfig) => void;
}) {
    const { t } = useT();

    const setCrossing = crossingConfig && onCrossingConfigChange
        ? (patch: Partial<CrossingConfig>) => onCrossingConfigChange({ ...crossingConfig, ...patch })
        : null;

    return (
        <>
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
                <FieldSlider
                    label="beatSensitivity"
                    min={0.3}
                    max={10}
                    step={0.1}
                    value={beatSensitivity}
                    defaultValue={defaultBeatSensitivity}
                    resetLabel="resetTransform"
                    onChange={onBeatSensitivityChange}
                    getValueString={getValueString}
                />
            </SidebarSection>

            {crossingConfig && setCrossing && (
                <SidebarSection title={t('sectionCrossingDetector')}>
                    {audioManager && (
                        <CrossingCanvas audioManager={audioManager} crossingConfig={crossingConfig} />
                    )}
                    <LabeledToggle
                        label={t('crossingEnabled')}
                        checked={crossingConfig.enabled}
                        onChange={(v) => setCrossing({ enabled: v })}
                    />
                    <FieldSlider
                        label="crossingFreqMin"
                        min={0}
                        max={0.99}
                        step={0.01}
                        value={crossingConfig.freqMin}
                        defaultValue={DEFAULT_CROSSING_CONFIG.freqMin}
                        resetLabel="resetTransform"
                        onChange={(v) => setCrossing({ freqMin: Math.min(v, crossingConfig.freqMax - 0.01) })}
                        getValueString={getValueString}
                    />
                    <FieldSlider
                        label="crossingFreqMax"
                        min={0.01}
                        max={1.0}
                        step={0.01}
                        value={crossingConfig.freqMax}
                        defaultValue={DEFAULT_CROSSING_CONFIG.freqMax}
                        resetLabel="resetTransform"
                        onChange={(v) => setCrossing({ freqMax: Math.max(v, crossingConfig.freqMin + 0.01) })}
                        getValueString={getValueString}
                    />
                    <FieldSlider
                        label="crossingThreshold"
                        min={0.01}
                        max={1.0}
                        step={0.01}
                        value={crossingConfig.threshold}
                        defaultValue={DEFAULT_CROSSING_CONFIG.threshold}
                        resetLabel="resetTransform"
                        onChange={(v) => setCrossing({ threshold: v })}
                        getValueString={getValueString}
                    />
                    <FieldSlider
                        label="crossingHysteresis"
                        min={0}
                        max={0.3}
                        step={0.01}
                        value={crossingConfig.hysteresis}
                        defaultValue={DEFAULT_CROSSING_CONFIG.hysteresis}
                        resetLabel="resetTransform"
                        onChange={(v) => setCrossing({ hysteresis: v })}
                        getValueString={getValueString}
                    />
                    <FieldSlider
                        label="crossingHoldFrames"
                        min={1}
                        max={60}
                        step={1}
                        value={crossingConfig.holdFrames}
                        defaultValue={DEFAULT_CROSSING_CONFIG.holdFrames}
                        resetLabel="resetTransform"
                        onChange={(v) => setCrossing({ holdFrames: Math.round(v) })}
                        getValueString={(v) => `${Math.round(v)}`}
                    />
                </SidebarSection>
            )}
        </>
    );
}
