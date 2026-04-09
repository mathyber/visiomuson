import { useRef, useState } from 'react';
import { useT } from '../i18n/index.js';
import { useClickOutside } from '../hooks/useClickOutside.js';
import { useRenderStatus } from './RenderStatusContext.js';

function ProgressBar({ progress }: { progress: number }) {
  const clamped = Math.max(0, Math.min(100, progress));
  return (
    <div className="export-progress-bar topbar-render-progress-bar">
      <div className="export-progress-fill" style={{ width: `${clamped}%` }} />
    </div>
  );
}

export default function RenderStatusBadge() {
  const { t } = useT();
  const { renderState, renderProjectName, localRenderState, cancelRender, resetRender, resetLocalRender } = useRenderStatus();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useClickOutside(wrapRef, open, () => setOpen(false));

  const serverActive = renderState.phase === 'queued' || renderState.phase === 'rendering';
  const localActive = localRenderState.phase === 'rendering';
  const serverError = renderState.phase === 'error';
  const localError = localRenderState.phase === 'error';
  const hasError = serverError || localError;
  const hasVisibleState = serverActive || localActive || serverError || localError;
  if (!hasVisibleState) return null;

  let triggerText = '';
  if (serverActive) {
    if (renderState.phase === 'queued') triggerText = `#${renderState.queuePosition}`;
    else triggerText = `${Math.round(renderState.progress)}%`;
  } else if (serverError) {
    triggerText = t('renderStatusError');
  } else if (localActive) {
    if (localRenderState.totalFrames > 0) {
      triggerText = `${Math.round(localRenderState.framesEncoded / localRenderState.totalFrames * 100)}%`;
    } else {
      triggerText = t('localExportRendering');
    }
  } else if (localError) {
    triggerText = t('renderStatusError');
  }

  const localProgress = localRenderState.phase === 'rendering' && localRenderState.totalFrames > 0
    ? Math.round(localRenderState.framesEncoded / localRenderState.totalFrames * 100)
    : 0;

  return (
    <div className="topbar-render-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`badge topbar-render-badge topbar-render-badge--button${hasError ? ' topbar-render-badge--error' : ''}`}
        title={renderProjectName || undefined}
        onClick={() => setOpen(v => !v)}
      >
        <span className={`topbar-render-indicator${hasError ? ' topbar-render-indicator--error' : ''}`} />
        {triggerText}
      </button>

      {open && (
        <div className="topbar-render-popover">
          {serverActive && (
            <div className="topbar-render-block">
              <div className="topbar-render-row">
                <strong>{t('exportVideo')}</strong>
                <span className="topbar-render-detail">
                  {renderState.phase === 'queued'
                    ? `${t('exportQueued')} #${renderState.queuePosition}`
                    : `${Math.round(renderState.progress)}%`}
                </span>
              </div>
              <ProgressBar progress={renderState.phase === 'rendering' ? renderState.progress : 0} />
              {renderProjectName && (
                <div className="topbar-render-meta" title={renderProjectName}>{renderProjectName}</div>
              )}
              <button className="btn-full topbar-render-cancel" onClick={cancelRender}>
                {t('exportCancel')}
              </button>
            </div>
          )}

          {localActive && (
            <div className="topbar-render-block">
              <div className="topbar-render-row">
                <strong>{t('localExportBtn')}</strong>
                <span className="topbar-render-detail">
                  {localRenderState.totalFrames > 0
                    ? `${localRenderState.framesEncoded} / ${localRenderState.totalFrames}`
                    : t('localExportRendering')}
                </span>
              </div>
              <ProgressBar progress={localProgress} />
              <div className="topbar-render-warning">
                {t('localRenderKeepPageOpen')}
              </div>
            </div>
          )}

          {serverError && (
            <div className="topbar-render-block">
              <div className="topbar-render-row">
                <strong>{t('exportVideo')}</strong>
                <span className="topbar-render-detail">{t('renderStatusError')}</span>
              </div>
              <div className="topbar-render-warning">{renderState.message || t('exportError')}</div>
              <button className="btn-full topbar-render-cancel" onClick={resetRender}>
                {t('exportClose')}
              </button>
            </div>
          )}

          {localError && (
            <div className="topbar-render-block">
              <div className="topbar-render-row">
                <strong>{t('localExportBtn')}</strong>
                <span className="topbar-render-detail">{t('renderStatusError')}</span>
              </div>
              <div className="topbar-render-warning">{localRenderState.message || t('localExportError')}</div>
              <button className="btn-full topbar-render-cancel" onClick={resetLocalRender}>
                {t('localExportReset')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
