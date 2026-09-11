import { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import SidebarSection from './SidebarSection.js';
import { SliderSelect } from './Sidebar.js';
import { InlineLabeledNumberInput, InlineLabeledTextInput, InlineLabeledRow } from './InlineLabeledSelect.js';
import { useT } from '../i18n/index.js';
import type { ParamDef, ParamPrimitive, ParamSchema } from '@shared/effects/definitions.js';
import LabeledToggle from './LabeledToggle.js';
import { FieldSlider } from './FieldSlider.js';
import ColorField from './ColorField.js';
import Loader from './Loader.js';

// Matches ImageLayerEditor.tsx's real image-layer upload cap — same backend endpoint, same limit.
const MAX_AI_EFFECT_IMAGE_BYTES = 100 * 1024 * 1024;

export function ImageParamField({ label, value, onChange, onUploadImage }: {
  label: string;
  value: string | null;
  onChange: (url: string | null) => void;
  onUploadImage?: (file: File) => Promise<string>;
}) {
  const { t } = useT();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const processFile = async (file: File) => {
    if (file.size > MAX_AI_EFFECT_IMAGE_BYTES) {
      setError(t('aiEffectImageTooLarge'));
      return;
    }
    setError('');

    if (!onUploadImage) {
      // Defensive fallback only — every real caller (AiEffectLayerPanel) wires onUploadImage up.
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') onChange(reader.result);
      };
      reader.onerror = () => setError(t('aiEffectImageReadFailed'));
      reader.readAsDataURL(file);
      return;
    }

    setUploading(true);
    try {
      const url = await onUploadImage(file);
      onChange(url);
    } catch {
      setError(t('aiEffectImageReadFailed'));
    } finally {
      setUploading(false);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processFile(file);
  };

  return (
    <div
      style={{ minWidth: 0, borderRadius: 6, outline: dragOver ? '2px solid var(--accent)' : '2px solid transparent', outlineOffset: 2, transition: 'outline-color 0.1s ease' }}
      onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); if (!uploading) setDragOver(true); }}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onDragLeave={(e) => { e.stopPropagation(); if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false); }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        if (uploading) return;
        const file = e.dataTransfer.files[0];
        if (file) void processFile(file);
      }}
    >
      <InlineLabeledRow label={label}>
        <div className="sb-inline-field-cluster" style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, justifyContent: 'flex-end' }}>
          {value && <img src={value} alt="" draggable={false} style={{ width: 20, height: 20, objectFit: 'cover', borderRadius: 3, flexShrink: 0 }} />}
          <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => void handleFile(e)} disabled={uploading} />
          <button type="button" className="btn-icon" onClick={() => fileInputRef.current?.click()} title={t('uploadImage')} disabled={uploading}>
            {uploading ? <Loader compact /> : <Upload size={13} />}
          </button>
          {value && !uploading && (
            <button type="button" className="btn-icon" onClick={() => onChange(null)} title={t('aiEffectImageClear')}>
              <X size={13} />
            </button>
          )}
        </div>
      </InlineLabeledRow>
      {error && <div className="auth-error">{error}</div>}
    </div>
  );
}

type Props = {
  /** Omit to render the fields directly with no section heading/collapse chrome — for a caller
   * that already provides its own heading (e.g. a chain slot whose header already shows the same
   * name a nested section would otherwise repeat). */
  title?: string;
  schema: ParamSchema;
  current: Record<string, unknown>;
  onChange: (params: Record<string, unknown>) => void;
  resetTitle: string;
  /** For `type: "image"` params — see ImageParamField above. */
  onUploadImage?: (file: File) => Promise<string>;
};

function matchesVisibilityValue(actual: unknown, expected: ParamPrimitive | ParamPrimitive[]): boolean {
  if (Array.isArray(actual)) {
    if (Array.isArray(expected)) {
      return actual.some((item) => expected.includes(item));
    }
    return actual.includes(expected);
  }
  if (Array.isArray(expected)) {
    return expected.some((candidate) => actual === candidate);
  }
  return actual === expected;
}

function resolveVisibilityRule(visibleWhen: ParamDef['visibleWhen']): { field: string; equals: ParamPrimitive | ParamPrimitive[] } | null {
  if (!visibleWhen || typeof visibleWhen !== 'object') return null;
  if ('field' in visibleWhen && 'equals' in visibleWhen) {
    return visibleWhen as { field: string; equals: ParamPrimitive | ParamPrimitive[] };
  }

  const entries = Object.entries(visibleWhen);
  if (entries.length !== 1) return null;

  const [field, equals] = entries[0];
  if (typeof field !== 'string') return null;
  return { field, equals: equals as ParamPrimitive | ParamPrimitive[] };
}

function getVisibleParamEntries(schema: ParamSchema, current: Record<string, unknown>): [string, ParamDef][] {
  const retainedKeys = getRetainedParamKeys(schema, current);
  return Object.entries(schema).filter(([key, def]) => {
    if (!retainedKeys.has(key)) return false;
    if (def.hidden) return false;
    return true;
  });
}

function getRetainedParamKeys(schema: ParamSchema, current: Record<string, unknown>): Set<string> {
  let retained = new Set(Object.keys(schema));

  while (true) {
    const next = new Set<string>();
    for (const [key, def] of Object.entries(schema)) {
      if (def.hidden) {
        next.add(key);
        continue;
      }
      if (!def.visibleWhen) {
        next.add(key);
        continue;
      }

      const rule = resolveVisibilityRule(def.visibleWhen);
      if (!rule) continue;

      if (
        retained.has(rule.field)
        && matchesVisibilityValue(current[rule.field], rule.equals)
      ) {
        next.add(key);
      }
    }

    if (next.size === retained.size && [...next].every((key) => retained.has(key))) return next;
    retained = next;
  }
}

function pruneHiddenParams(schema: ParamSchema, params: Record<string, unknown>): Record<string, unknown> {
  const keys = new Set(Object.keys(schema));
  const next: Record<string, unknown> = Object.fromEntries(
    Object.entries(params).filter(([key]) => keys.has(key)),
  );

  // Resolve transitive visibility constraints, e.g. `A` hides `B`, and `B` controls `C`.
  while (true) {
    const retainedKeys = getRetainedParamKeys(schema, next);
    let removedAny = false;
    for (const key of Object.keys(next)) {
      if (!retainedKeys.has(key)) {
        delete next[key];
        removedAny = true;
      }
    }
    if (!removedAny) break;
  }

  return next;
}

export default function SchemaParamsPanel({ title, schema, current, onChange, resetTitle, onUploadImage }: Props) {
  const { lang } = useT();
  const set = (key: string, value: unknown) => onChange(pruneHiddenParams(schema, { ...current, [key]: value }));

  const fields = (
    <>
      {getVisibleParamEntries(schema, current).map(([key, def]) => {
        const value = current[key];
        if (def.type === 'number') {
          const numericValue = typeof value === 'number' && Number.isFinite(value) ? value : def.default;
          if (def.ui === 'input') {
            return (
              <InlineLabeledNumberInput
                key={key}
                label={def.label[lang]}
                value={numericValue}
                min={def.min}
                max={def.max}
                step={def.step ?? 1}
                integer={typeof def.step === 'number' && Number.isInteger(def.step)}
                onChange={(next) => set(key, next)}
                resetTitle={resetTitle}
                onReset={() => set(key, def.default)}
              />
            );
          }
          return (
            <FieldSlider
              key={key}
              label={def.label[lang]}
              translateLabel={false}
              min={def.min}
              max={def.max}
              step={def.step ?? 1}
              value={numericValue}
              defaultValue={def.default}
              resetLabel={resetTitle}
              translateResetLabel={false}
              onChange={(nextValue) => set(key, nextValue)}
            />
          );
        }
        if (def.type === 'boolean') {
          return (
            <LabeledToggle
              key={key}
              label={def.label[lang]}
              checked={typeof value === 'boolean' ? value : def.default}
              onChange={(nextValue) => set(key, nextValue)}
            />
          );
        }
        if (def.type === 'color') {
          return (
            <ColorField
              key={key}
              label={def.label[lang]}
              value={typeof value === 'string' ? value : def.default}
              onChange={(nextValue) => set(key, nextValue)}
            />
          );
        }
        if (def.type === 'text') {
          return (
            <InlineLabeledTextInput
              key={key}
              label={def.label[lang]}
              value={typeof value === 'string' ? value : def.default}
              maxLength={def.maxLength}
              onChange={(nextValue) => set(key, nextValue)}
            />
          );
        }
        if (def.type === 'image') {
          return (
            <ImageParamField
              key={key}
              label={def.label[lang]}
              value={typeof value === 'string' ? value : null}
              onChange={(nextValue) => set(key, nextValue)}
              onUploadImage={onUploadImage}
            />
          );
        }
        if (def.type === 'select') {
          return (
            <SliderSelect
              key={key}
              label={def.label[lang]}
              value={typeof value === 'string' ? value : def.default}
              onChange={(nextValue) => set(key, nextValue)}
              options={def.options.map((opt) => ({ value: opt.value, label: opt.label[lang] }))}
            />
          );
        }
        return null;
      })}
    </>
  );

  return title ? <SidebarSection title={title}>{fields}</SidebarSection> : fields;
}
