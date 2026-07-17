import { Component, type ErrorInfo, type ReactNode } from 'react';
import { LangContext } from '../i18n/index.js';
import { reportClientError } from '../errorReporting.js';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<Props, State> {
  static contextType = LangContext;
  declare context: React.ContextType<typeof LangContext>;

  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const enriched = new Error(error.message);
    enriched.stack = `${error.stack ?? ''}\n${info.componentStack ?? ''}`;
    reportClientError(enriched, 'react_boundary');
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    const t = this.context?.t ?? ((key: string) => key);
    return (
      <div className="app-page" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, minHeight: '100vh', textAlign: 'center', padding: 24 }}>
        <p>{t('errorBoundaryTitle')}</p>
        <button className="btn" onClick={() => window.location.reload()}>
          {t('errorBoundaryReload')}
        </button>
      </div>
    );
  }
}
