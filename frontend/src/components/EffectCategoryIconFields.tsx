import { EFFECT_CATEGORY_LABELS, EFFECT_CATEGORY_ORDER, type EffectCategory } from '@shared/effects/registry.js';
import { useT } from '../i18n/index.js';

const MAX_GLOBAL_EFFECT_ICON_LENGTH = 8;

/** Category + icon picker shared by the "save as global effect" modal (AiEffectPromptSection)
 * and the admin global-effect edit modal (AdminGlobalAiEffectsTab) — the two places a global
 * effect's category/icon get set. */
export default function EffectCategoryIconFields({
  category,
  onCategoryChange,
  icon,
  onIconChange,
}: {
  category: EffectCategory;
  onCategoryChange: (category: EffectCategory) => void;
  icon: string;
  onIconChange: (icon: string) => void;
}) {
  const { t, lang } = useT();
  return (
    <>
      <label className="auth-field-label">{t('aiEffectSaveCategoryLabel')}</label>
      <select
        className="auth-input"
        value={category}
        onChange={(e) => onCategoryChange(e.target.value as EffectCategory)}
      >
        {EFFECT_CATEGORY_ORDER.map((cat) => (
          <option key={cat} value={cat}>{EFFECT_CATEGORY_LABELS[cat][lang]}</option>
        ))}
      </select>
      <label className="auth-field-label">{t('aiEffectSaveIconLabel')}</label>
      <input
        className="auth-input"
        value={icon}
        maxLength={MAX_GLOBAL_EFFECT_ICON_LENGTH}
        onChange={(e) => onIconChange(e.target.value)}
      />
    </>
  );
}
