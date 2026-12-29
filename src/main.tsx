import {StrictMode, Suspense, lazy} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import './index.css';
import { MotionConfig } from 'motion/react';
import { initializeAnalytics, initializeMonitoring } from './lib/observability';
import { OAUTH_CONSENT_PATH } from './lib/oauthConsent';

const OAuthConsentPage = lazy(() => import('./pages/OAuthConsentPage'));
// Fora do App: é uma tela avulsa, e o endereço traz o id do pedido, que não
// deve ir para as métricas nem para o monitoramento.
const isOAuthConsent = window.location.pathname.replace(/\/$/, '') === OAUTH_CONSENT_PATH;

if (!isOAuthConsent) {
  initializeMonitoring().catch(() => {});
  initializeAnalytics();
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').then(registration => {
    const notify = () => window.dispatchEvent(new CustomEvent('portfolio:update', { detail: registration }));
    if (registration.waiting) notify();
    registration.addEventListener('updatefound', () => {
      registration.installing?.addEventListener('statechange', () => {
        if (registration.waiting && navigator.serviceWorker.controller) notify();
      });
    });
  }).catch(() => {}));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ErrorBoundary>
        <MotionConfig reducedMotion="user">{isOAuthConsent ? <Suspense fallback={null}><OAuthConsentPage /></Suspense> : <App />}</MotionConfig>
      </ErrorBoundary>
    </BrowserRouter>
  </StrictMode>,
);

