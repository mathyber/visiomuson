import { FlipHorizontal, FlipVertical, RotateCcw } from "lucide-react";
import { TranslationKey, useT } from "../i18n";
import {
    DEFAULT_LAYER_WARP_DATA,
    DEFAULT_LAYER_WARP_POINTS,
    resolveLayerWarp,
    type LayerWarpCornerKey,
    type LayerWarpData,
} from "@shared/renderUtils.js";
import { CROP_DEFAULTS, DEFAULT_TRANSFORM, type EffectTransform } from "../visualizer/transform";
import SidebarSection from "./SidebarSection";
import { FieldSlider, FieldSettings, NumericFieldDef } from "./FieldSlider";
import LabeledToggle from "./LabeledToggle";
import { InlineLabeledSelect as SliderSelect } from "./InlineLabeledSelect.js";
export type { GetValueString, NumericFieldDef, FieldSettings } from "./FieldSlider";

type CropKey = 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom';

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
const WarpCornerKeys: LayerWarpCornerKey[] = ['tl', 'tr', 'br', 'bl'];
const WarpCornerLabels: Record<LayerWarpCornerKey, TranslationKey> = {
    tl: 'warpCornerTopLeft',
    tr: 'warpCornerTopRight',
    br: 'warpCornerBottomRight',
    bl: 'warpCornerBottomLeft',
};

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

export type WarpOnChange = (patch: LayerWarpData) => void;

export function Warp({
    form,
    onChange,
}: {
    form?: LayerWarpData;
    onChange: WarpOnChange;
}) {
    const { t } = useT();
    const warp = resolveLayerWarp(form);
    const setCorner = (corner: LayerWarpCornerKey, axis: 'x' | 'y', value: number) => {
        onChange({
            ...form,
            enabled: true,
            mode: 'corners',
            [corner]: {
                ...warp[corner],
                [axis]: value / 100,
            },
        });
    };
    const switchMode = (mode: string) => {
        if (mode === 'corners') {
            onChange({
                ...form,
                enabled: true,
                mode: 'corners',
                tl: warp.tl,
                tr: warp.tr,
                br: warp.br,
                bl: warp.bl,
            });
            return;
        }
        onChange({ ...form, enabled: true, mode: 'tilt' });
    };

    return (
        <>
            <LabeledToggle
                label={t('warpEnabled')}
                checked={warp.enabled}
                onChange={(enabled) => onChange({ ...form, mode: form?.mode ?? DEFAULT_LAYER_WARP_DATA.mode, enabled })}
            />
            {warp.enabled && (
                <>
                    <SliderSelect
                        label={t('warpMode')}
                        value={warp.mode}
                        onChange={switchMode}
                        options={[
                            { value: 'tilt', label: t('warpModeTilt') },
                            { value: 'corners', label: t('warpModeCorners') },
                        ]}
                    />
                    {warp.mode === 'tilt' ? (
                        <>
                            <FieldSlider
                                label="warpYaw"
                                min={-75}
                                max={75}
                                step={1}
                                value={Math.round(warp.tiltYawDeg)}
                                defaultValue={DEFAULT_LAYER_WARP_DATA.tiltYawDeg}
                                resetLabel="resetTransform"
                                onChange={(tiltYawDeg) => onChange({ ...form, enabled: true, mode: 'tilt', tiltYawDeg })}
                                getValueString={(v) => `${v}°`}
                            />
                            <FieldSlider
                                label="warpPitch"
                                min={-75}
                                max={75}
                                step={1}
                                value={Math.round(warp.tiltPitchDeg)}
                                defaultValue={DEFAULT_LAYER_WARP_DATA.tiltPitchDeg}
                                resetLabel="resetTransform"
                                onChange={(tiltPitchDeg) => onChange({ ...form, enabled: true, mode: 'tilt', tiltPitchDeg })}
                                getValueString={(v) => `${v}°`}
                            />
                            <FieldSlider
                                label="warpPerspective"
                                min={0}
                                max={2}
                                step={0.05}
                                value={warp.tiltPerspective}
                                defaultValue={DEFAULT_LAYER_WARP_DATA.tiltPerspective}
                                resetLabel="resetTransform"
                                onChange={(tiltPerspective) => onChange({ ...form, enabled: true, mode: 'tilt', tiltPerspective })}
                                getValueString={(v) => `${v.toFixed(2)}×`}
                            />
                        </>
                    ) : (
                        <>
                            {WarpCornerKeys.map((corner) => (
                                <div key={corner}>
                                    <div className="sb-label" style={{ marginTop: 8 }}>{t(WarpCornerLabels[corner])}</div>
                                    <FieldSlider
                                        label="X"
                                        min={-100}
                                        max={200}
                                        step={1}
                                        value={Math.round(warp[corner].x * 100)}
                                        defaultValue={DEFAULT_LAYER_WARP_POINTS[corner].x * 100}
                                        resetLabel={t('resetTransform')}
                                        translateLabel={false}
                                        translateResetLabel={false}
                                        onChange={(value) => setCorner(corner, 'x', value)}
                                        getValueString={(v) => `${v}%`}
                                    />
                                    <FieldSlider
                                        label="Y"
                                        min={-100}
                                        max={200}
                                        step={1}
                                        value={Math.round(warp[corner].y * 100)}
                                        defaultValue={DEFAULT_LAYER_WARP_POINTS[corner].y * 100}
                                        resetLabel={t('resetTransform')}
                                        translateLabel={false}
                                        translateResetLabel={false}
                                        onChange={(value) => setCorner(corner, 'y', value)}
                                        getValueString={(v) => `${v}%`}
                                    />
                                </div>
                            ))}
                        </>
                    )}
                    <SliderSelect
                        label={t('warpProjection')}
                        value={warp.projection}
                        onChange={(projection) => onChange({ ...form, enabled: true, projection: projection as LayerWarpData['projection'] })}
                        options={[
                            { value: 'perspective', label: t('warpProjectionPerspective') },
                            { value: 'bilinear', label: t('warpProjectionBilinear') },
                        ]}
                    />
                    <FieldSlider
                        label="warpMesh"
                        min={2}
                        max={24}
                        step={1}
                        value={warp.subdivisions}
                        defaultValue={DEFAULT_LAYER_WARP_DATA.subdivisions}
                        resetLabel="resetTransform"
                        onChange={(subdivisions) => onChange({ ...form, subdivisions })}
                    />
                </>
            )}
        </>
    );
}

export function TransformSidebarSection({
    onChange,
    transform,
    label,
    defaultOpen = false,
} : {
    onChange: TransformOnChange;
    transform: EffectTransform;
    label: TranslationKey;
    defaultOpen?: boolean;
}) {
    const { t } = useT();

    return <SidebarSection defaultOpen={defaultOpen} title={t(label)} actions={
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

export function WarpSidebarSection({
    warp,
    onChange,
} : {
    warp?: LayerWarpData;
    onChange: WarpOnChange;
}) {
    const { t } = useT();

    return <SidebarSection title={t('layerWarp')} actions={
        <button
            className="sb-reset-btn btn-icon"
            title={t('resetWarp')}
            onClick={() => onChange({ ...DEFAULT_LAYER_WARP_DATA })}
        >
            <RotateCcw size={12} />
        </button>
    }>
        <Warp
            form={warp}
            onChange={onChange}
        />
    </SidebarSection>
}
