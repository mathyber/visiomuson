import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LangProvider } from './i18n/index.js';
import { AuthProvider } from './auth/AuthContext.js';
import { ToastProvider } from './components/Toast.js';
import App from './App.js';
import { initTheme } from './theme.js';
import './styles.css';

initTheme();

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <AuthProvider>
      <LangProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </LangProvider>
    </AuthProvider>
  </StrictMode>,
);
