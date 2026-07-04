import { useT } from "../i18n";
import { FieldSlider } from "./FieldSlider";
import SidebarSection from "./SidebarSection";
import { DEFAULT_AUDIO_SETTINGS, DEFAULT_CROSSING_CONFIG } from "@shared/audioDefaults.js";
import type { CrossingConfig } from "@shared/audioDefaults.js";
import { useEffect, useRef, useState, useCallback } from "react";
import { Plus, X, BookOpen, Save } from "lucide-react";
import type { AudioSourceManager } from "../audio/AudioSourceManager.js";
import { api, type CrossingPreset } from "../api/client.js";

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
            const data = audioManager.getPcmAudioData() ?? audioManager.getAnalyser()?.getRawAudioData(30);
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
    isAdmin,
    presets,
    presetsLoading,
    onRequestPresets,
    onChange,
    onRemove,
    onSavePreset,
}: {
    detector: CrossingConfig;
    index: number;
    total: number;
    audioManager?: AudioSourceManager | null;
    isAdmin: boolean;
    presets: CrossingPreset[];
    presetsLoading: boolean;
    onRequestPresets: () => void;
    onChange: (patch: Partial<CrossingConfig>) => void;
    onRemove: () => void;
    onSavePreset: (name: string, detector: CrossingConfig) => Promise<void>;
}) {
    const { t } = useT();
    const [showPresetsDropdown, setShowPresetsDropdown] = useState(false);
    const anchorRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!showPresetsDropdown) return;
        const handlePointerDown = (e: MouseEvent) => {
            if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
                setShowPresetsDropdown(false);
            }
        };
        document.addEventListener('mousedown', handlePointerDown);
        return () => document.removeEventListener('mousedown', handlePointerDown);
    }, [showPresetsDropdown]);

    const handleTogglePresets = () => {
        if (!showPresetsDropdown) onRequestPresets();
        setShowPresetsDropdown(v => !v);
    };

    return (
        <div className="sb-detector-item">
            <div className="sb-ctrl-row">
                <div style={{ position: 'relative', flexShrink: 0 }} ref={anchorRef}>
                    <button
                        type="button"
                        className="sb-reset-btn btn-icon"
                        style={{ width: 22, height: 22, padding: 0, ...(showPresetsDropdown ? { background: 'var(--accent-dim)', borderColor: 'transparent', color: 'var(--accent)' } : {}) }}
                        onClick={handleTogglePresets}
                        aria-expanded={showPresetsDropdown}
                        title={t('crossingPresetsLoad')}
                    >
                        <BookOpen size={12} />
                    </button>
                    {showPresetsDropdown && (
                        <div className="palette-presets-popup" style={{ right: 'auto', left: 0 }}>
                            <div className="palette-presets-inline-grid">
                                {presetsLoading && (
                                    <div className="palette-preset-name" style={{ padding: '4px 6px', color: 'var(--text-dim)' }}>
                                        {t('loading')}
                                    </div>
                                )}
                                {!presetsLoading && presets.length === 0 && (
                                    <div className="palette-preset-name" style={{ padding: '4px 6px', color: 'var(--text-dim)' }}>
                                        {t('crossingPresetsEmpty')}
                                    </div>
                                )}
                                {!presetsLoading && presets.map((preset) => (
                                    <button
                                        key={preset.id}
                                        type="button"
                                        className="palette-preset-option"
                                        onClick={() => {
                                            onChange({ ...preset.config, label: preset.name });
                                            setShowPresetsDropdown(false);
                                        }}
                                    >
                                        <span className="palette-preset-name">{preset.name}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
                {isAdmin && (
                    <button
                        type="button"
                        className="sb-reset-btn btn-icon"
                        style={{ width: 22, height: 22, padding: 0, flexShrink: 0 }}
                        onClick={() => void onSavePreset(detector.label || 'Untitled', detector)}
                        title={t('crossingPresetSaveTitle')}
                    >
                        <Save size={12} />
                    </button>
                )}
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
            <FieldSlider
                label="crossingAttackMs"
                min={0}
                max={1000}
                step={5}
                value={detector.attackMs ?? 0}
                defaultValue={0}
                resetLabel="resetTransform"
                onChange={(v) => onChange({ attackMs: Math.round(v) })}
                getValueString={(v) => `${Math.round(v)}`}
            />
            <FieldSlider
                label="crossingReleaseMs"
                min={0}
                max={1000}
                step={5}
                value={detector.releaseMs ?? 0}
                defaultValue={0}
                resetLabel="resetTransform"
                onChange={(v) => onChange({ releaseMs: Math.round(v) })}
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
    userRole,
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
    userRole?: string;
    defaultSensitivity?: number;
    defaultSmoothing?: number;
    onSensitivityChange: (value: number) => void;
    onSmoothingChange: (value: number) => void;
    onCrossingDetectorsChange?: (detectors: CrossingConfig[]) => void;
}) {
    const { t } = useT();
    const isAdmin = userRole === 'admin';

    const [presets, setPresets] = useState<CrossingPreset[]>([]);
    const [presetsLoading, setPresetsLoading] = useState(false);
    const presetsFetchedRef = useRef(false);

    const fetchPresets = useCallback(async () => {
        if (presetsFetchedRef.current) return;
        presetsFetchedRef.current = true;
        setPresetsLoading(true);
        try {
            const items = await api.crossingPresets.list();
            setPresets(items);
        } catch {
            presetsFetchedRef.current = false;
        } finally {
            setPresetsLoading(false);
        }
    }, []);

    const handleSavePreset = async (name: string, detector: CrossingConfig) => {
        const created = await api.crossingPresets.create(name, detector);
        setPresets(prev => [created, ...prev]);
    };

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
                            isAdmin={isAdmin}
                            presets={presets}
                            presetsLoading={presetsLoading}
                            onRequestPresets={fetchPresets}
                            onChange={(patch) => updateDetector(i, patch)}
                            onRemove={() => removeDetector(i)}
                            onSavePreset={handleSavePreset}
                        />
                    ))}
                </SidebarSection>
            )}
        </>
    );
}
