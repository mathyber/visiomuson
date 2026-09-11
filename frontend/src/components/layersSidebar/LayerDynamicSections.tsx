import { useT } from '../../i18n/index.js';
import SchemaParamsPanel from '../SchemaParamsPanel.js';
import SpectrumProcessingPanel from './SpectrumProcessingPanel.js';
import SidebarSection from '../SidebarSection.js';
import { FontSelect } from './TextStyleControls.js';
import type { Layer } from '../../api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import {
  getEffectDefaults,
  getEffectSchema,
  getEffectSpectrumCommonDefaults,
  getEffectSpectrumCommonSchema,
  type EffectName,
} from '@shared/effects/registry.js';
import {
  DEFAULT_SPECTRUM_STYLE,
  getSpectrumCommonSchema,
  getSpectrumDefaults,
  getSpectrumStyleCommonDefaults,
  getSpectrumSchema,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';

/** `layer.effectParams.aiParamSchema` is already validated server-side (sanitizeParamSchema.ts)
 * at the moment it's stored — this is just a sanity guard against stale/corrupted layer data. */
function readAiParamSchema(value: unknown): ParamSchema | null {
  if (typeof value !== 'object' || value === null) return null;
  return value as ParamSchema;
}

export function EffectParamsSection({ layer, onChange, onUploadImage }: {
  layer: Layer;
  onChange: (params: Record<string, unknown>) => void;
  /** For `type: "image"` params — aicustom's `aiParamSchema` was the only source of these until
   * the 'trackinfo' built-in effects (CoverRevealEffect and friends) added their own `coverImage`
   * param; forwarded to both branches below so either gets a real server upload instead of always
   * falling back to an inline `data:` URL (see SchemaParamsPanel.tsx's ImageParamField). */
  onUploadImage?: (file: File) => Promise<string>;
}) {
  const { t } = useT();
  const effectName = (layer.effect ?? 'waveform') as EffectName;

  if (effectName === 'aicustom') {
    const schema = readAiParamSchema(layer.effectParams?.aiParamSchema);
    if (!schema || Object.keys(schema).length === 0) return null;
    const defaults = Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, def.default]));
    const current = { ...defaults, ...layer.effectParams };
    return (
      <SchemaParamsPanel
        title={t('effectParameters')}
        schema={schema}
        current={current}
        // SchemaParamsPanel prunes its onChange payload down to schema keys only (correct for
        // every other effect, whose effectParams *is* just param values) — for aicustom,
        // effectParams also carries aiSource/aiPrompt/aiParamSchema, which aren't in `schema`
        // and would otherwise get silently dropped by that pruning on every single param edit.
        onChange={(params) => onChange({ ...layer.effectParams, ...params })}
        resetTitle={t('resetTransform')}
        onUploadImage={onUploadImage}
      />
    );
  }

  const schema = getEffectSchema(effectName);
  if (!schema || Object.keys(schema).length === 0) return null;
  const current = { ...getEffectDefaults(effectName), ...layer.effectParams };
  // `aiFont` (see EffectFontSection below) lives in effectParams alongside this effect's own
  // schema keys, but isn't itself part of that schema — SchemaParamsPanel's onChange prunes its
  // payload down to schema keys only (see the aicustom branch above for the same issue), so it
  // has to be re-attached here or it'd vanish the next time any other param changes.
  const aiFont = layer.effectParams?.aiFont;
  return (
    <SchemaParamsPanel
      title={t('effectParameters')}
      schema={schema}
      current={current}
      onChange={(params) => onChange(typeof aiFont === 'string' ? { ...params, aiFont } : params)}
      resetTitle={t('resetTransform')}
      onUploadImage={onUploadImage}
    />
  );
}

export function SpectrumParamsSection({ layer, onChange }: { layer: Layer; onChange: (params: Record<string, unknown>) => void }) {
  const { t } = useT();
  const style = (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle;
  const schema = getSpectrumSchema(style);
  if (!schema || Object.keys(schema).length === 0) return null;
  const current = { ...getSpectrumDefaults(style), ...layer.spectrumParams };
  return <SchemaParamsPanel title={t('spectrumParameters')} schema={schema} current={current} onChange={onChange} resetTitle={t('resetTransform')} />;
}

export function EffectSpectrumCommonSection({
  layer,
  onChange,
  defaultOpen,
}: {
  layer: Layer;
  onChange: (params: NonNullable<Layer['effectSpectrumCommon']>) => void;
  defaultOpen?: boolean;
}) {
  const { lang, t } = useT();
  const effectName = (layer.effect ?? 'waveform') as EffectName;
  const schema = getEffectSpectrumCommonSchema(effectName);
  if (!schema) return null;
  const current = { ...getEffectSpectrumCommonDefaults(effectName), ...(layer.effectSpectrumCommon ?? {}) };
  return (
    <SpectrumProcessingPanel
      lang={lang}
      title={t('spectrumProcessing')}
      resetTitle={t('resetTransform')}
      schema={schema}
      current={current}
      onChangeParam={(key, value) => onChange({ ...current, [key]: value })}
      defaultOpen={defaultOpen}
    />
  );
}

/** Shown only when the AI effect's own source actually reads params.font (EffectLayerPanel.tsx
 * decides that via aiSourceUsesFont) — an effect that never draws text has no use for a font
 * picker, same reasoning as EffectSpectrumCommonSection only appearing for spectrum-reading
 * effects. Reuses the exact same font selector text layers already use. */
export function EffectFontSection({ layer, onChange }: { layer: Layer; onChange: (font: string) => void }) {
  const { t } = useT();
  return (
    <SidebarSection title={t('aiEffectFontSectionTitle')}>
      <FontSelect value={typeof layer.effectParams?.aiFont === 'string' ? layer.effectParams.aiFont : 'Roboto'} onChange={onChange} />
    </SidebarSection>
  );
}

export function SpectrumCommonSection({
  layer,
  onChange,
}: {
  layer: Layer;
  onChange: (params: NonNullable<Layer['spectrumCommon']>) => void;
}) {
  const { lang, t } = useT();
  const style = (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle;
  const schema = getSpectrumCommonSchema(style);
  const current = { ...getSpectrumStyleCommonDefaults(style), ...(layer.spectrumCommon ?? {}) };
  return (
    <SpectrumProcessingPanel
      lang={lang}
      title={t('spectrumProcessing')}
      resetTitle={t('resetTransform')}
      schema={schema}
      current={current}
      onChangeParam={(key, value) => onChange({ ...current, [key]: value })}
    />
  );
}

