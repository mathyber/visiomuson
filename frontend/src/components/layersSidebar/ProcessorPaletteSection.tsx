import { useEffect } from 'react';
import SidebarSection from '../SidebarSection.js';
import LabeledToggle from '../LabeledToggle.js';
import PaletteColorsBlock from '../PaletteColorsBlock.js';
import { getPalette, DEFAULT_PALETTE } from '../../visualizer/palettes.js';
import { useT } from '../../i18n/index.js';

interface Props {
  /** Only used to namespace the color-row's own React keys — see `PaletteColorsBlock`'s
   * `reactKeyPrefix` doc comment. Several plugin instances can exist at once, each needs its own
   * unique prefix. */
  instanceId: string;
  /** The owning instance's flat `params` bag — reads/writes the reserved `useCustomPalette`/
   * `customPalette` keys directly, same flat-bag convention every other reserved key here follows
   * (see `AiProcessorPromptSection.tsx`'s `Props.params` doc comment). */
  params: Record<string, unknown>;
  onChange: (paramsPatch: Record<string, unknown>) => void;
  /** True for a built-in kind — rendered as a plain field under `SchemaParamsPanel`'s own fields,
   * no separate section heading. `aiCustom` keeps its own heading instead, alongside its other
   * sections (Prompt/Font/Parameters) — see `ModuleChainList.tsx`/`ProjectModuleChainList.tsx`'s
   * `StepBody`. */
  bare?: boolean;
  /** Explains, in the toggle's hover tooltip, where colors come from while it's off — worded by
   * the caller since that differs by scope (a layer's own palette vs. the whole project's). */
  fallbackHint: string;
  /** True when there's no real ambient palette to fall back to at this scope right now (e.g. a
   * layer whose generator has no palette concept of its own, or a project with no color-bearing
   * layer at all — see `resolveLayerPaletteColors`/`collectOrderedUniqueLayerColors`). Only
   * consulted once, the first time this section renders for an instance that has never had this
   * toggle explicitly set either way (`params.useCustomPalette === undefined`) — flips the toggle
   * on and seeds a real starting palette instead of leaving the step effectively colorless. */
  ambientPaletteEmpty: boolean;
}

/**
 * Opt-in "use this step's own palette instead of the layer/project one" section. Shown alongside a
 * palette-consuming processor's other controls — gated by the caller, not this component: a
 * built-in kind is gated by `BuiltinProcessorDefinition.usesPalette` (`builtinRegistry.ts`), an
 * `aiCustom` instance by `aiSourceUsesPalette(params.source)` (same source-text sniff
 * `AiProcessorFontSection`'s caller already uses for `params.font`) — see `ModuleChainList.tsx`/
 * `ProjectModuleChainList.tsx`'s `StepBody`.
 *
 * `useCustomPalette`/`customPalette` are reserved keys in the same flat `params` bag as everything
 * else a plugin instance carries, read directly by both engines' `case 'plugin':` dispatch to
 * decide which palette actually reaches `process()` — the processor implementations themselves
 * (`GlitchProcessor`, `NeonEdgeProcessor`, `AiCustomProcessor`) just read whatever `params.palette`
 * they're handed, unaware of where it came from. A saved/global `aiCustom` processor persists these
 * two keys too (`AiProcessorPromptSection.tsx`'s `confirmSave`) so picking it from "Прочее…" later
 * restores the same toggle state, same as its `font`.
 */
export default function ProcessorPaletteSection({ instanceId, params, onChange, bare, fallbackHint, ambientPaletteEmpty }: Props) {
  const { t } = useT();
  const useCustom = params.useCustomPalette === true;
  const colors = Array.isArray(params.customPalette) ? (params.customPalette as string[]) : [];

  // Auto-enable (seeded with a real palette, never left empty) the first time this instance has an
  // opinion neither way and there's nothing real to fall back to anyway — see `ambientPaletteEmpty`'s
  // doc comment. Never re-fires once the user (or this effect) has set the toggle explicitly.
  useEffect(() => {
    if (params.useCustomPalette === undefined && ambientPaletteEmpty) {
      onChange({ useCustomPalette: true, customPalette: getPalette(DEFAULT_PALETTE) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.useCustomPalette, ambientPaletteEmpty]);

  const content = (
    <>
      <LabeledToggle
        label={t('processorUseCustomPalette')}
        checked={useCustom}
        hint={useCustom ? undefined : fallbackHint}
        onChange={(checked) => {
          // First time it's switched on with nothing saved yet — seed it with a real starting
          // palette instead of an empty array, so the color row isn't blank.
          if (checked && colors.length === 0) {
            onChange({ useCustomPalette: true, customPalette: getPalette(DEFAULT_PALETTE) });
          } else {
            onChange({ useCustomPalette: checked });
          }
        }}
      />
      {useCustom && (
        <PaletteColorsBlock
          reactKeyPrefix={`processor-palette-${instanceId}`}
          colors={colors}
          onPresetSelect={(name) => onChange({ customPalette: getPalette(name) })}
          onColorChange={(index, newHex) => {
            const next = [...colors];
            next[index] = newHex;
            onChange({ customPalette: next });
          }}
          onColorRemove={(index) => onChange({ customPalette: colors.filter((_, i) => i !== index) })}
          // Same as every other self-contained (non project-wide) color list's own "+" button —
          // LayerCommonSections.tsx's layer palette editor appends plain white too, not a preset
          // color, so the newly added swatch reads the same everywhere in the app.
          onColorAdd={() => onChange({ customPalette: [...colors, '#ffffff'] })}
          onColorReorder={(from, to) => {
            const next = [...colors];
            const [item] = next.splice(from, 1);
            next.splice(to, 0, item);
            onChange({ customPalette: next });
          }}
          allowRemoveLast={false}
        />
      )}
    </>
  );

  if (bare) return content;
  return <SidebarSection title={t('processorPaletteSectionTitle')}>{content}</SidebarSection>;
}
