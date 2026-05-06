import { FlipHorizontal, FlipVertical, RotateCcw } from "lucide-react";
import { TranslationKey, useT } from "../i18n";
import {
    DEFAULT_LAYER_WARP_DATA,
    DEFAULT_LAYER_WARP_POINTS,
    type LayerWarpCornerKey,
    type LayerWarpData,
} from "@shared/renderUtils.js";
import { CROP_DEFAULTS, DEFAULT_TRANSFORM, type EffectTransform } from "../visualizer/transform";
import SidebarSection from "./SidebarSection";
import { FieldSlider, FieldSettings, NumericFieldDef } from "./FieldSlider";
import LabeledToggle from "./LabeledToggle";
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
const WarpCornerLabels: Record<LayerWarpCornerKey, string> = {
    tl: 'Top left',
    tr: 'Top right',
    br: 'Bottom right',
    bl: 'Bottom left',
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

function resolveWarp(form?: LayerWarpData): Required<Pick<LayerWarpData, 'enabled' | 'subdivisions'>> & Record<LayerWarpCornerKey, { x: number; y: number }> {
    return {
        enabled: !!form?.enabled,
        subdivisions: form?.subdivisions ?? DEFAULT_LAYER_WARP_DATA.subdivisions,
        tl: { ...DEFAULT_LAYER_WARP_POINTS.tl, ...(form?.tl ?? {}) },
        tr: { ...DEFAULT_LAYER_WARP_POINTS.tr, ...(form?.tr ?? {}) },
        br: { ...DEFAULT_LAYER_WARP_POINTS.br, ...(form?.br ?? {}) },
        bl: { ...DEFAULT_LAYER_WARP_POINTS.bl, ...(form?.bl ?? {}) },
    };
}

export function Warp({
    form,
    onChange,
}: {
    form?: LayerWarpData;
    onChange: WarpOnChange;
}) {
    const warp = resolveWarp(form);
    const setCorner = (corner: LayerWarpCornerKey, axis: 'x' | 'y', value: number) => {
        onChange({
            ...form,
            enabled: true,
            [corner]: {
                ...warp[corner],
                [axis]: value / 100,
            },
        });
    };

    return (
        <>
            <LabeledToggle
                label="Enable pseudo-3D warp"
                checked={warp.enabled}
                onChange={(enabled) => onChange({ ...form, enabled })}
            />
            {warp.enabled && (
                <>
                    {WarpCornerKeys.map((corner) => (
                        <div key={corner}>
                            <div className="sb-label" style={{ marginTop: 8 }}>{WarpCornerLabels[corner]}</div>
                            <FieldSlider
                                label="X"
                                min={-100}
                                max={200}
                                step={1}
                                value={Math.round(warp[corner].x * 100)}
                                defaultValue={DEFAULT_LAYER_WARP_POINTS[corner].x * 100}
                                resetLabel="Reset corner X"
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
                                resetLabel="Reset corner Y"
                                translateLabel={false}
                                translateResetLabel={false}
                                onChange={(value) => setCorner(corner, 'y', value)}
                                getValueString={(v) => `${v}%`}
                            />
                        </div>
                    ))}
                    <FieldSlider
                        label="Mesh"
                        min={2}
                        max={24}
                        step={1}
                        value={warp.subdivisions}
                        defaultValue={DEFAULT_LAYER_WARP_DATA.subdivisions}
                        resetLabel="Reset mesh"
                        translateLabel={false}
                        translateResetLabel={false}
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
    return <SidebarSection title="Pseudo-3D warp" actions={
        <button
            className="sb-reset-btn btn-icon"
            title="Reset warp"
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
