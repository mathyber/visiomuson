import { useRef, useState } from 'react';
import { useT } from '../i18n/index.js';
import { useClickOutside } from '../hooks/useClickOutside.js';
import { useAiGenerationStatus } from './AiGenerationStatusContext.js';

export default function AiGenerationStatusBadge() {
  const { t } = useT();
  const { statuses, setLayerStatus } = useAiGenerationStatus();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useClickOutside(wrapRef, open, () => setOpen(false));

  const entries = [...statuses.entries()];
  if (entries.length === 0) return null;

  const busyCount = entries.filter(([, s]) => s.phase === 'busy').length;
  const hasError = entries.some(([, s]) => s.phase === 'error');

  const triggerText = busyCount > 0
    ? `${t('aiGenerationBadgeGenerating')}${entries.length > 1 ? ` (${busyCount}/${entries.length})` : ''}`
    : t('aiGenerationBadgeFailed');

  return (
    <div className="topbar-render-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`badge topbar-render-badge topbar-render-badge--button${hasError && busyCount === 0 ? ' topbar-render-badge--error' : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`topbar-render-indicator${hasError && busyCount === 0 ? ' topbar-render-indicator--error' : ''}`} />
        {triggerText}
      </button>

      {open && (
        <div className="topbar-render-popover">
          {entries.map(([layerId, status]) => (
            <div className="topbar-render-block" key={layerId}>
              <div className="topbar-render-row">
                <strong>{status.phase === 'busy' ? (status.action === 'generate' ? t('aiEffectRegenerate') : t('aiEffectFix')) : t('aiGenerationBadgeFailed')}</strong>
                <span className="topbar-render-detail" title={status.label}>{status.label}</span>
              </div>
              {status.phase === 'busy' && (
                <div className="topbar-render-meta">
                  {t('aiGenerationBadgeAttempt')} {status.attempt}/{status.maxAttempts} — {status.step === 'generating' ? t('aiEffectGenerating') : t('aiEffectAutoRetryVerifying')}
                </div>
              )}
              {status.phase === 'error' && (
                <>
                  <div className="topbar-render-warning">{status.message}</div>
                  <button className="btn-full topbar-render-cancel" onClick={() => setLayerStatus(layerId, null)}>
                    {t('aiGenerationBadgeDismiss')}
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
