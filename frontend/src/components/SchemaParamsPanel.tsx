import SidebarSection from './SidebarSection.js';
import ToggleSwitch from './ToggleSwitch.js';
import { SliderRange, SliderSelect, SliderValueWithReset } from './Sidebar.js';
import { useT } from '../i18n/index.js';
import type { ParamDef, ParamPrimitive, ParamSchema } from '@shared/effects/definitions.js';

type Props = {
  title: string;
  schema: ParamSchema;
  current: Record<string, unknown>;
  onChange: (params: Record<string, unknown>) => void;
  resetTitle: string;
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

export default function SchemaParamsPanel({ title, schema, current, onChange, resetTitle }: Props) {
  const { lang } = useT();
  const set = (key: string, value: unknown) => onChange(pruneHiddenParams(schema, { ...current, [key]: value }));

  return (
    <SidebarSection title={title}>
      {getVisibleParamEntries(schema, current).map(([key, def]) => {
        const value = current[key];
        if (def.type === 'number') {
          const numericValue = typeof value === 'number' && Number.isFinite(value) ? value : def.default;
          if (def.ui === 'input') {
            return (
              <div key={key} className="sb-slider-row">
                <span className="sb-slider-label">
                  <span>{def.label[lang]}</span>
                  <SliderValueWithReset
                    value={String(numericValue)}
                    title={resetTitle}
                    onReset={() => set(key, def.default)}
                  />
                </span>
                <input
                  className="sb-param-number-input"
                  type="number"
                  min={def.min}
                  max={def.max}
                  step={def.step ?? 1}
                  value={numericValue}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value);
                    if (!Number.isFinite(next)) return;
                    const clamped = Math.max(def.min, Math.min(def.max, next));
                    set(key, clamped);
                  }}
                />
              </div>
            );
          }
          return (
            <SliderRange
              key={key}
              label={def.label[lang]}
              valueDisplay={(
                <SliderValueWithReset
                  value={String(numericValue)}
                  title={resetTitle}
                  onReset={() => set(key, def.default)}
                />
              )}
              min={def.min}
              max={def.max}
              step={def.step ?? 1}
              value={numericValue}
              onChange={(nextValue) => set(key, nextValue)}
            />
          );
        }
        if (def.type === 'boolean') {
          return (
            <div key={key} className="sb-row">
              <span className="sb-slider-label sb-slider-label--full"><span>{def.label[lang]}</span></span>
              <ToggleSwitch
                checked={typeof value === 'boolean' ? value : def.default}
                onChange={(nextValue) => set(key, nextValue)}
              />
            </div>
          );
        }
        if (def.type === 'color') {
          return (
            <div key={key} className="slider-row">
              <span className="slider-row-label">{def.label[lang]}</span>
              <input
                type="color"
                value={typeof value === 'string' ? value : def.default}
                onChange={(e) => set(key, e.target.value)}
              />
            </div>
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
    </SidebarSection>
  );
}
