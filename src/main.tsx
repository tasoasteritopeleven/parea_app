import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import './index.css';
import { bootstrap } from './lib/bootstrap';
import { registerServiceWorker } from './lib/serviceWorker';
import { LanguageProvider } from './lib/LanguageProvider';
import { MotionConfig } from 'motion/react';
import { RootErrorFallback } from './components/common/RootErrorFallback';
import { createLogger } from './lib/logger';
import { markGoogleMapsAuthFailed } from './lib/maps';

const bootLog = createLogger('boot');

bootstrap();

function isGoogleMapsKeyError(text: string): boolean {
  return (
    text.includes('Google Maps') ||
    text.includes('InvalidKeyMapError') ||
    text.includes('ExpiredKeyMapError') ||
    text.includes('RefererNotAllowedMapError') ||
    text.includes('ApiNotActivatedMapError')
  );
}

// Suppress unhandled Google Maps script errors and trigger graceful map fallback
window.addEventListener('error', (e) => {
  if (e.message && (isGoogleMapsKeyError(e.message) || e.message === 'Script error.')) {
    e.preventDefault();
    if (isGoogleMapsKeyError(e.message)) markGoogleMapsAuthFailed();
    bootLog.debug('Suppressed global script error', e.message);
  }
});

window.addEventListener('unhandledrejection', (e) => {
  const msg = e.reason?.message ? String(e.reason.message) : '';
  if (msg && isGoogleMapsKeyError(msg)) {
    e.preventDefault();
    markGoogleMapsAuthFailed();
    bootLog.debug('Suppressed global rejection', msg);
  }
});

(window as Window & { gm_authFailure?: () => void }).gm_authFailure = () => {
  markGoogleMapsAuthFailed();
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  bootLog.debug('Google Maps authentication failed; falling back to OpenStreetMap.');
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (isGoogleMapsKeyError(msg)) {
    markGoogleMapsAuthFailed();
  }
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: unknown }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return <RootErrorFallback error={this.state.error} />;
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <LanguageProvider>
          {/* WCAG 2.3.3 — JS-driven (motion) animations also honour prefers-reduced-motion, like the CSS ones. */}
          <MotionConfig reducedMotion="user">
            <App />
          </MotionConfig>
        </LanguageProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);

registerServiceWorker();
