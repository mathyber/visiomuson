import { useRenderStatus } from './RenderStatusContext.js';
import { useT } from '../i18n/index.js';

const RenderSpinner = ({ text, title }: { text: string; title?: string }) => (
  <div className="badge topbar-render-badge" title={title}>
    <span className="topbar-render-spinner" />
    {text}
  </div>
);

export default function RenderStatusBadge() {
  const { renderState, renderProjectName } = useRenderStatus();
  const { t } = useT();

  const tooltip = renderProjectName ? renderProjectName : undefined;

  if (renderState.phase === 'queued') {
    return <RenderSpinner text={`#${renderState.queuePosition}`} title={tooltip} />;
  }
  if (renderState.phase === 'rendering') {
    return <RenderSpinner text={`${Math.round(renderState.progress)}%`} title={tooltip} />;
  }
  if (renderState.phase === 'done') {
    return (
      <div className="badge topbar-render-badge topbar-render-badge--done" title={tooltip}>
        ✓ {t('exportDone')}
      </div>
    );
  }
  if (renderState.phase === 'error') {
    return (
      <div className="badge topbar-render-badge topbar-render-badge--error" title={tooltip}>
        ✕ {t('exportError')}
      </div>
    );
  }
  return null;
}
