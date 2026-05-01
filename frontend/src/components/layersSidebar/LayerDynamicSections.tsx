import { useT } from '../../i18n/index.js';
import SchemaParamsPanel from '../SchemaParamsPanel.js';
import SpectrumProcessingPanel from './SpectrumProcessingPanel.js';
import type { Layer } from '../../api/client.js';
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

export function EffectParamsSection({ layer, onChange }: { layer: Layer; onChange: (params: Record<string, unknown>) => void }) {
  const { t } = useT();
  const effectName = (layer.effect ?? 'waveform') as EffectName;
  const schema = getEffectSchema(effectName);
  if (!schema || Object.keys(schema).length === 0) return null;
  const current = { ...getEffectDefaults(effectName), ...layer.effectParams };
  return <SchemaParamsPanel title={t('effectParameters')} schema={schema} current={current} onChange={onChange} resetTitle={t('resetTransform')} />;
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
}: {
  layer: Layer;
  onChange: (params: NonNullable<Layer['effectSpectrumCommon']>) => void;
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
      onResetParam={(key, defaultValue) => onChange({ ...current, [key]: defaultValue })}
      onChangeParam={(key, value) => onChange({ ...current, [key]: value })}
    />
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
      onResetParam={(key, defaultValue) => onChange({ ...current, [key]: defaultValue })}
      onChangeParam={(key, value) => onChange({ ...current, [key]: value })}
    />
  );
}

