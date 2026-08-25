import Modal from '../Modal.js';
import { useT } from '../../i18n/index.js';

interface Props {
  /** The original generate prompt (`layer.aiPrompt` / `layer.aiProcessorPrompt`). */
  prompt: string;
  promptHadImage: boolean;
  /** Which admin-enabled model (see AiModelsContext.tsx) generated the original prompt — the
   * label captured at generation time, not a live catalog lookup (so it stays accurate even if
   * the admin later renames/disables/deletes that catalog entry). Empty when unknown (rows
   * generated before this was tracked, or no enabled model existed at the time). */
  modelLabel: string;
  /** Fix instructions in order, oldest first (`layer.aiFixHistory` / `layer.aiProcessorFixHistory`). */
  fixHistory: string[];
  /** Index-aligned with `fixHistory` — see `Layer.aiProcessorFixHadImage`'s doc comment for why
   * this is a separate parallel array rather than folded into `fixHistory` itself. */
  fixHadImage: boolean[];
  /** Index-aligned with `fixHistory`, same rationale as `fixHadImage` — the model label for each
   * fix, captured at that fix's own time (a later fix can switch models mid-history). */
  fixModelLabels: string[];
  onClose: () => void;
}

/**
 * Full generate → fix → fix → ... history for one AI effect/processor layer, shared by
 * AiEffectPromptSection.tsx and AiProcessorPromptSection.tsx (both track the same shape: one
 * original prompt plus an ordered list of fix instructions). Opened by clicking the current-prompt
 * text in either panel — that text alone only ever shows the *latest* fix (or the original prompt,
 * if never fixed), this is the "how did we get here" view.
 *
 * Never shows the actual attached images (they're never stored server-side either — see
 * routes.ts's doc comments on `imageDataUrl`/`hadImage`) — only whether one was attached to a
 * given entry, with a tooltip explaining why there's nothing more to show.
 */
export default function PromptHistoryModal({ prompt, promptHadImage, modelLabel, fixHistory, fixHadImage, fixModelLabels, onClose }: Props) {
  const { t } = useT();
  const entries: { label: string; text: string; hadImage: boolean; modelLabel: string }[] = [
    { label: t('aiPromptHistoryOriginalLabel'), text: prompt, hadImage: promptHadImage, modelLabel },
    ...fixHistory.map((text, i) => ({ label: t('aiPromptHistoryFixLabel'), text, hadImage: fixHadImage[i] ?? false, modelLabel: fixModelLabels[i] ?? '' })),
  ];

  return (
    <Modal title={t('aiPromptHistoryTitle')} onClose={onClose}>
      <div className='prompt-history'>
        {entries.map((entry, i) => (
          <div key={i}>
            <span>{entry.label}:</span>
            <div className='prompt-history-content'>
              <div>{entry.text}</div>
              {entry.modelLabel && (
                <div className='prompt-history-model-info'>
                  {t('aiPromptHistoryModelLabel')}: {entry.modelLabel}
                </div>
              )}
              {entry.hadImage && (
                <div
                  className='prompt-history-img-info'
                  title={t('aiPromptHistoryImageNotStoredTooltip')}
                >
                  {t('aiPromptHistoryImageAttached')}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
