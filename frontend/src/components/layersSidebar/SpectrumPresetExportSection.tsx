import { useMemo, useState } from 'react';
import type { Layer } from '../../api/client.js';
import SidebarSection from '../SidebarSection.js';
import Modal from '../Modal.js';
import { useToast } from '../Toast.js';
import { useT } from '../../i18n/index.js';
import {
  SPECTRUM_REGISTRY,
  getSpectrumDefaults,
  getSpectrumStyleCommonDefaults,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import type { SpectrumCommonSettings } from '@shared/spectrum/common.js';

const DEFINITION_SPREAD_BY_STYLE: Record<string, string> = {
  bars: 'spectrumBarsDefinition',
  circular: 'circularSpectrumDefinition',
  studio: 'studioSpectrumDefinition',
};

function sanitizeRegistryKey(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9_$]+(.)?/g, (_, ch: string | undefined) => ch ? ch.toUpperCase() : '')
    .replace(/^[^a-zA-Z_$]+/, '');
  return cleaned || 'studioPreset';
}

function toTitle(value: string): string {
  const spaced = value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_$]+/g, ' ')
    .trim();
  if (!spaced) return 'Studio Preset';
  return spaced[0].toUpperCase() + spaced.slice(1);
}

function isEqualValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function changedEntries(
  current: Record<string, unknown>,
  base: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(current)
      .filter(([key, value]) => !isEqualValue(value, base[key]))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

function changedCommonEntries(
  current: Required<SpectrumCommonSettings>,
  base: Required<SpectrumCommonSettings>,
): SpectrumCommonSettings {
  return changedEntries(
    current as Record<string, unknown>,
    base as Record<string, unknown>,
  ) as SpectrumCommonSettings;
}

function formatValue(value: unknown, indent = 2): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return `[\n${value.map(item => `${' '.repeat(indent + 2)}${formatValue(item, indent + 2)}`).join(',\n')}\n${' '.repeat(indent)}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    return `{\n${entries.map(([key, item]) => `${' '.repeat(indent + 2)}${key}: ${formatValue(item, indent + 2)}`).join(',\n')}\n${' '.repeat(indent)}}`;
  }
  return JSON.stringify(value);
}

function buildPresetText(layer: Layer, presetName: string): string {
  const style = (layer.spectrumStyle ?? 'studio') as SpectrumStyle;
  const registryDefinition = SPECTRUM_REGISTRY[style];
  const baseStyle = ((registryDefinition.baseStyle as SpectrumStyle | undefined) ?? style) as SpectrumStyle;
  const spread = DEFINITION_SPREAD_BY_STYLE[baseStyle] ?? 'studioSpectrumDefinition';
  const safeName = sanitizeRegistryKey(presetName);
  const label = toTitle(safeName);

  const currentParams = {
    ...getSpectrumDefaults(style),
    ...(layer.spectrumParams ?? {}),
  };
  const baseParams = getSpectrumDefaults(baseStyle);
  const paramsDefaults = changedEntries(currentParams, baseParams);
  const hiddenParams = Object.keys(paramsDefaults);

  const currentCommon = {
    ...getSpectrumStyleCommonDefaults(style),
    ...(layer.spectrumCommon ?? {}),
  };
  const baseCommon = getSpectrumStyleCommonDefaults(baseStyle);
  const commonDefaults = changedCommonEntries(currentCommon, baseCommon);

  const lines = [
    `${safeName}: {`,
    `  ...${spread},`,
    `  baseStyle: ${formatValue(baseStyle)},`,
    `  icon: ${formatValue(registryDefinition.icon ?? '?')},`,
    `  label: ${formatValue({ en: label, ru: label })},`,
  ];

  if (Object.keys(commonDefaults).length > 0) {
    lines.push(`  spectrumCommonDefaults: ${formatValue(commonDefaults)},`);
  }

  lines.push(`  paramsDefaults: ${formatValue(paramsDefaults)},`);
  lines.push(`  hiddenParams: ${formatValue(hiddenParams)},`);
  lines.push('},');
  return lines.join('\n');
}

export default function SpectrumPresetExportSection({ activeLayer }: { activeLayer: Layer }) {
  const { t } = useT();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [presetName, setPresetName] = useState('studioPreset');
  const presetText = useMemo(() => buildPresetText(activeLayer, presetName), [activeLayer, presetName]);

  const copyPreset = async () => {
    try {
      await navigator.clipboard.writeText(presetText);
      showToast(t('spectrumPresetCopied'), 'success');
    } catch {
      showToast(t('spectrumPresetCopyFailed'), 'error');
    }
  };

  return (
    <>
      <SidebarSection title={t('spectrumPresetAdmin')} defaultOpen={false}>
        <button className="btn-full" onClick={() => setOpen(true)}>
          {t('spectrumPresetExport')}
        </button>
      </SidebarSection>
      {open && (
        <Modal title={t('spectrumPresetExportTitle')} onClose={() => setOpen(false)}>
          <label className="auth-field-label">{t('spectrumPresetName')}</label>
          <input
            className="auth-input"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
          />
          <label className="auth-field-label">{t('spectrumPresetJson')}</label>
          <textarea
            className="sb-textarea"
            rows={18}
            value={presetText}
            readOnly
          />
          <button className="btn-full" onClick={() => void copyPreset()}>
            {t('spectrumPresetCopy')}
          </button>
        </Modal>
      )}
    </>
  );
}
