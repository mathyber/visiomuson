import { useEffect, useRef, useState } from 'react';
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

function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  if (seconds < 1) return '<1s';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m < 60) return `${m}m ${s.toString().padStart(2, '0')}s`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h ${remM.toString().padStart(2, '0')}m`;
}

export default function RenderStatusBadge() {
  const { t } = useT();
  const {
    renderState,
    renderProjectName,
    localRenderState,
    cancelRender,
    cancelLocalRender,
    resetLocalRender,
  } = useRenderStatus();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useClickOutside(wrapRef, open, () => setOpen(false));

  const serverActive = renderState.phase === 'queued' || renderState.phase === 'rendering';
  const localActive = localRenderState.phase === 'rendering';
  const serverError = renderState.phase === 'error';
  const localError = localRenderState.phase === 'error';
  const localDone = localRenderState.phase === 'done';
  const hasError = serverError || localError;
  const hasVisibleState = serverActive || localActive || serverError || localError || localDone;

  // Auto-open the popover when a render finishes, so the user sees the
  // "Done!" message immediately on return without having to click the badge.
  // Only triggers on the *transition* to 'done', not while it stays.
  const prevLocalPhaseRef = useRef(localRenderState.phase);
  useEffect(() => {
    const wasInProgress = prevLocalPhaseRef.current === 'rendering';
    const justFinished = wasInProgress && (localRenderState.phase === 'done' || localRenderState.phase === 'error');
    if (justFinished) setOpen(true);
    prevLocalPhaseRef.current = localRenderState.phase;
  }, [localRenderState.phase]);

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
  } else if (localDone) {
    triggerText = t('localExportDoneTitle');
  }

  const localProgress = localRenderState.phase === 'rendering' && localRenderState.totalFrames > 0
    ? Math.round(localRenderState.framesEncoded / localRenderState.totalFrames * 100)
    : 0;

  return (
    <div className="topbar-render-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`badge topbar-render-badge topbar-render-badge--button${hasError ? ' topbar-render-badge--error' : ''}${localDone ? ' topbar-render-badge--done' : ''}`}
        title={renderProjectName || undefined}
        onClick={() => setOpen(v => !v)}
      >
        <span className={`topbar-render-indicator${hasError ? ' topbar-render-indicator--error' : ''}${localDone ? ' topbar-render-indicator--done' : ''}`} />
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
                  {(() => {
                    if (localRenderState.stage === 'preparing') return t('localExportPreparing');
                    if (localRenderState.stage === 'preroll') {
                      return localRenderState.totalFrames > 0
                        ? `${t('localExportPreroll')} ${localRenderState.framesEncoded} / ${localRenderState.totalFrames}`
                        : t('localExportPreroll');
                    }
                    if (localRenderState.stage === 'audio') return t('localExportEncodingAudio');
                    if (localRenderState.stage === 'finalizing') return t('localExportFinalizing');
                    return localRenderState.totalFrames > 0
                      ? `${localRenderState.framesEncoded} / ${localRenderState.totalFrames}`
                      : t('localExportRendering');
                  })()}
                </span>
              </div>
              <ProgressBar progress={localProgress} />
              {localRenderState.stage === 'rendering' && localRenderState.etaSec !== undefined && (
                <div className="topbar-render-meta">
                  {t('localExportEta').replace('{eta}', formatEta(localRenderState.etaSec))}
                </div>
              )}
              <div className="topbar-render-warning">
                {t('localRenderKeepPageOpen')}
              </div>
              <button className="btn-full topbar-render-cancel" onClick={cancelLocalRender}>
                {t('localExportCancel')}
              </button>
            </div>
          )}

          {serverError && (
            <div className="topbar-render-block">
              <div className="topbar-render-row">
                <strong>{t('exportVideo')}</strong>
                <span className="topbar-render-detail">{t('renderStatusError')}</span>
              </div>
              <div className="topbar-render-warning">{renderState.message || t('exportError')}</div>
            </div>
          )}

          {localError && (
            <div className="topbar-render-block">
              <div className="topbar-render-row">
                <strong>{t('localExportBtn')}</strong>
                <span className="topbar-render-detail">{t('renderStatusError')}</span>
              </div>
              <div className="topbar-render-warning">{localRenderState.message || t('localExportError')}</div>
              <button
                className="btn-full topbar-render-cancel"
                onClick={() => { resetLocalRender(); setOpen(false); }}
              >
                {t('localExportDoneOk')}
              </button>
            </div>
          )}

          {localDone && (
            <div className="topbar-render-block">
              <div className="topbar-render-row">
                <strong>{t('localExportDoneTitle')}</strong>
                <span className="topbar-render-detail topbar-render-detail--success">
                  {localRenderState.result.kind === 'saved'
                    ? t('localExportDoneSavedAs').replace('{file}', localRenderState.result.fileName)
                    : t('localExportDoneDownloaded').replace('{file}', localRenderState.result.fileName)}
                </span>
              </div>
              <button
                className="btn-full topbar-render-ok"
                onClick={() => { resetLocalRender(); setOpen(false); }}
              >
                {t('localExportDoneOk')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
