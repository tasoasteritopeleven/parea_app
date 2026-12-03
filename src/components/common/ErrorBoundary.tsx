import React, { ErrorInfo, ReactNode } from 'react';
import { fallbackLanguage } from '../../lib/fallbackLanguage';
import { isRetryableImportError } from '../../lib/retryableImport';

interface Props {
  children?: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends React.Component<Props, State> {
  public declare props: Props;
  public state: State = { hasError: false };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return <>{this.props.fallback}</>;
      }
      // Do not read LanguageContext here. React 19's class contextType goes
      // through useContext; after a failed lazy import the dispatcher is null.
      const language = fallbackLanguage();
      const t = (gr: string, en?: string) => (language === 'en' && en ? en : gr);
      return (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-center">
          <h2 className="text-red-800 font-bold mb-2">{t('Κάτι πήγε στραβά', 'Something went wrong')}</h2>
          <p className="text-sm font-medium text-red-600">
             {this.state.error?.message || t('Προέκυψε ένα απρόσμενο σφάλμα.', 'An unexpected error occurred.')}
          </p>
          {isRetryableImportError(this.state.error) ? (
            <button
              type="button"
              data-import-retry=""
              className="mt-3 min-h-9 rounded-full bg-brand px-4 text-xs font-bold text-brand-fg"
              onClick={() => window.location.reload()}
            >
              {t('Δοκίμασε ξανά', 'Try again')}
            </button>
          ) : null}
        </div>
      );
    }

    return this.props.children;
  }
}
