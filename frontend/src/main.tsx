import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LangProvider } from './i18n/index.js';
import { AuthProvider } from './auth/AuthContext.js';
import { ToastProvider } from './components/Toast.js';
import Router from './router.js';
import { initTheme } from './theme.js';
import { installChunkLoadRecovery } from './chunkLoadRecovery.js';
import './styles.css';

installChunkLoadRecovery();
initTheme();

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <AuthProvider>
      <LangProvider>
        <ToastProvider>
          <Router />
        </ToastProvider>
      </LangProvider>
    </AuthProvider>
  </StrictMode>,
);
