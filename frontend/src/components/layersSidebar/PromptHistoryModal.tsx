import Modal from '../Modal.js';
import { useT } from '../../i18n/index.js';

interface Props {
  /** The original generate prompt (`layer.aiPrompt` / `layer.aiProcessorPrompt`). */
  prompt: string;
  promptHadImage: boolean;
  /** Fix instructions in order, oldest first (`layer.aiFixHistory` / `layer.aiProcessorFixHistory`). */
  fixHistory: string[];
  /** Index-aligned with `fixHistory` — see `Layer.aiProcessorFixHadImage`'s doc comment for why
   * this is a separate parallel array rather than folded into `fixHistory` itself. */
  fixHadImage: boolean[];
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
export default function PromptHistoryModal({ prompt, promptHadImage, fixHistory, fixHadImage, onClose }: Props) {
  const { t } = useT();
  const entries: { label: string; text: string; hadImage: boolean }[] = [
    { label: t('aiPromptHistoryOriginalLabel'), text: prompt, hadImage: promptHadImage },
    ...fixHistory.map((text, i) => ({ label: t('aiPromptHistoryFixLabel'), text, hadImage: fixHadImage[i] ?? false })),
  ];

  return (
    <Modal title={t('aiPromptHistoryTitle')} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
        {entries.map((entry, i) => (
          <div key={i}>
            <strong>{entry.label}:</strong> "{entry.text}"
            {entry.hadImage && (
              <span
                title={t('aiPromptHistoryImageNotStoredTooltip')}
                style={{ marginLeft: 6, opacity: 0.75, cursor: 'help', textDecoration: 'underline dotted', whiteSpace: 'nowrap' }}
              >
                | {t('aiPromptHistoryImageAttached')}
              </span>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}
