import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LangProvider } from './i18n/index.js';
import { AuthProvider } from './auth/AuthContext.js';
import { ToastProvider } from './components/Toast.js';
import ErrorBoundary from './components/ErrorBoundary.js';
import Router from './router.js';
import { initTheme } from './theme.js';
import { installChunkLoadRecovery } from './chunkLoadRecovery.js';
import { initErrorReporting } from './errorReporting.js';
import './styles.css';

installChunkLoadRecovery();
initErrorReporting();
initTheme();

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <LangProvider>
      <ErrorBoundary>
        <AuthProvider>
          <ToastProvider>
            <Router />
          </ToastProvider>
        </AuthProvider>
      </ErrorBoundary>
    </LangProvider>
  </StrictMode>,
);
