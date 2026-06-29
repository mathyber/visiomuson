import { useT } from "../i18n";
import { FieldSlider } from "./FieldSlider";
import SidebarSection from "./SidebarSection";
import { DEFAULT_AUDIO_SETTINGS, DEFAULT_CROSSING_CONFIG } from "@shared/audioDefaults.js";
import type { CrossingConfig } from "@shared/audioDefaults.js";
import { useEffect, useRef } from "react";
import { Plus, X } from "lucide-react";
import type { AudioSourceManager } from "../audio/AudioSourceManager.js";

const getValueString = (v: number) => `${v.toFixed(2)}`;

const BANDS = 30;
const BAR_SCALE = 0.88;
const GAP_RATIO = 0.2;

function CrossingCanvas({
    audioManager,
    crossingConfig,
    detectorIndex = 0,
}: {
    audioManager: AudioSourceManager;
    crossingConfig: CrossingConfig;
    detectorIndex?: number;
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
            const bands = audioManager.getRawOctaveBands();
            const data = audioManager.getPcmAudioData() ?? audioManager.getAnalyser()?.getLastAudioData();
            const cfg = cfgRef.current;
            const w = canvas.width;
            const h = canvas.height;

            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = '#0d0d14';
            ctx.fillRect(0, 0, w, h);

            const leftBound = cfg.freqMin;
            const rightBound = cfg.freqMax;
            const threshold = cfg.threshold;

            if (bands) {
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

                if (data?.crossings?.[detectorIndex]?.active) {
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

            const leftX = leftBound * w;
            const rightX = rightBound * w;
            ctx.strokeStyle = '#00ff44';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.beginPath(); ctx.moveTo(leftX, 0); ctx.lineTo(leftX, h); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(rightX, 0); ctx.lineTo(rightX, h); ctx.stroke();
            ctx.setLineDash([]);

            const threshY = h - threshold * h * BAR_SCALE;
            const isAboveThresh = data ? (data.crossings[detectorIndex]?.level ?? 0) > threshold : false;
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
    }, [audioManager, detectorIndex]);

    return (
        <canvas
            ref={canvasRef}
            width={256}
            height={80}
            style={{ width: '100%', height: 80, display: 'block', marginBottom: 6 }}
        />
    );
}

function DetectorSection({
    detector,
    index,
    total,
    audioManager,
    onChange,
    onRemove,
}: {
    detector: CrossingConfig;
    index: number;
    total: number;
    audioManager?: AudioSourceManager | null;
    onChange: (patch: Partial<CrossingConfig>) => void;
    onRemove: () => void;
}) {
    const { t } = useT();
    return (
        <div className="sb-detector-item">
            <div className="sb-ctrl-row">
                <input
                    type="text"
                    className="topbar-project-name-input sb-detector-name-input"
                    value={detector.label}
                    onChange={(e) => onChange({ label: e.target.value })}
                />
                {total > 1 && (
                    <button
                        type="button"
                        className="layer-remove"
                        onClick={onRemove}
                        title={t('removeDetector')}
                    >
                        <X size={13} />
                    </button>
                )}
            </div>
            {audioManager && (
                <CrossingCanvas audioManager={audioManager} crossingConfig={detector} detectorIndex={index} />
            )}
            <FieldSlider
                label="crossingFreqMin"
                min={0}
                max={0.99}
                step={0.01}
                value={detector.freqMin}
                defaultValue={DEFAULT_CROSSING_CONFIG.freqMin}
                resetLabel="resetTransform"
                onChange={(v) => onChange({ freqMin: Math.min(v, detector.freqMax - 0.01) })}
                getValueString={getValueString}
            />
            <FieldSlider
                label="crossingFreqMax"
                min={0.01}
                max={1.0}
                step={0.01}
                value={detector.freqMax}
                defaultValue={DEFAULT_CROSSING_CONFIG.freqMax}
                resetLabel="resetTransform"
                onChange={(v) => onChange({ freqMax: Math.max(v, detector.freqMin + 0.01) })}
                getValueString={getValueString}
            />
            <FieldSlider
                label="crossingThreshold"
                min={0.01}
                max={1.0}
                step={0.01}
                value={detector.threshold}
                defaultValue={DEFAULT_CROSSING_CONFIG.threshold}
                resetLabel="resetTransform"
                onChange={(v) => onChange({ threshold: v })}
                getValueString={getValueString}
            />
            <FieldSlider
                label="crossingHysteresis"
                min={0}
                max={0.3}
                step={0.01}
                value={detector.hysteresis}
                defaultValue={DEFAULT_CROSSING_CONFIG.hysteresis}
                resetLabel="resetTransform"
                onChange={(v) => onChange({ hysteresis: v })}
                getValueString={getValueString}
            />
            <FieldSlider
                label="crossingHoldFrames"
                min={1}
                max={60}
                step={1}
                value={detector.holdFrames}
                defaultValue={DEFAULT_CROSSING_CONFIG.holdFrames}
                resetLabel="resetTransform"
                onChange={(v) => onChange({ holdFrames: Math.round(v) })}
                getValueString={(v) => `${Math.round(v)}`}
            />
        </div>
    );
}

export function AudioSidebarSection({
    sensitivity,
    smoothing,
    crossingDetectors,
    audioManager,
    defaultSensitivity = DEFAULT_AUDIO_SETTINGS.sensitivity,
    defaultSmoothing = DEFAULT_AUDIO_SETTINGS.smoothing,
    onSensitivityChange,
    onSmoothingChange,
    onCrossingDetectorsChange,
}: {
    sensitivity: number;
    smoothing: number;
    crossingDetectors?: CrossingConfig[];
    audioManager?: AudioSourceManager | null;
    defaultSensitivity?: number;
    defaultSmoothing?: number;
    onSensitivityChange: (value: number) => void;
    onSmoothingChange: (value: number) => void;
    onCrossingDetectorsChange?: (detectors: CrossingConfig[]) => void;
}) {
    const { t } = useT();

    const updateDetector = (i: number, patch: Partial<CrossingConfig>) => {
        if (!crossingDetectors || !onCrossingDetectorsChange) return;
        const next = crossingDetectors.map((d, idx) => idx === i ? { ...d, ...patch } : d);
        onCrossingDetectorsChange(next);
    };

    const removeDetector = (i: number) => {
        if (!crossingDetectors || !onCrossingDetectorsChange) return;
        if (crossingDetectors.length <= 1) return;
        onCrossingDetectorsChange(crossingDetectors.filter((_, idx) => idx !== i));
    };

    const addDetector = () => {
        if (!crossingDetectors || !onCrossingDetectorsChange) return;
        const n = crossingDetectors.length + 1;
        onCrossingDetectorsChange([
            ...crossingDetectors,
            { ...DEFAULT_CROSSING_CONFIG, label: `Detector ${n}` },
        ]);
    };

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
            </SidebarSection>

            {crossingDetectors && onCrossingDetectorsChange && (
                <SidebarSection
                    title={t('sectionCrossingDetector')}
                    actions={
                        <div className="sb-section-actions">
                            <button
                                type="button"
                                className="sb-reset-btn btn-icon"
                                onClick={addDetector}
                                title={t('addDetector')}
                            >
                                <Plus size={13} />
                            </button>
                        </div>
                    }
                >
                    {crossingDetectors.map((det, i) => (
                        <DetectorSection
                            key={i}
                            detector={det}
                            index={i}
                            total={crossingDetectors.length}
                            audioManager={audioManager}
                            onChange={(patch) => updateDetector(i, patch)}
                            onRemove={() => removeDetector(i)}
                        />
                    ))}
                </SidebarSection>
            )}
        </>
    );
}
