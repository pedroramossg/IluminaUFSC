import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { captureError } from '../../utils/errorMonitor';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Apple HIG React ErrorBoundary capturing crashes with zero PII and offering calm recovery controls.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    captureError(error, {
      source: 'react-error-boundary',
      componentStack: info.componentStack ?? undefined,
    });
  }

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      try {
        window.location.reload();
      } catch {
        // Ignore reload errors in non-browser test runners
      }
    }
  };

  private handleRetry = (): void => {
    this.props.onReset?.();
    this.setState({ hasError: false });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-grouped)] text-[var(--label-primary)]">
        <section
          role="alert"
          aria-live="assertive"
          className="ios-grouped-section w-full max-w-md p-6 sm:p-8 flex flex-col items-center text-center gap-5"
        >
          <div
            aria-hidden="true"
            className="w-14 h-14 rounded-2xl bg-[#FEF2F2] text-[#D70015] border border-[#FECACA] flex items-center justify-center shadow-xs"
          >
            <AlertTriangle className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--label-primary)]">
              Algo não saiu como esperado
            </h1>
            <p className="text-sm leading-relaxed text-[var(--label-secondary)]">
              Ocorreu uma falha inesperada no Ilumina UFSC. Seus dados locais permanecem protegidos e você pode tentar novamente ou recarregar o aplicativo.
            </p>
          </div>

          <div className="w-full flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full min-h-[48px] px-6 py-3 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-base font-semibold tracking-[-0.01em] shadow-sm transition-all duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              Recarregar aplicativo
            </button>
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full min-h-[44px] px-6 py-2.5 rounded-full border border-[var(--separator)] bg-[var(--bg-elevated-secondary)] hover:opacity-90 text-[var(--label-primary)] text-sm font-medium transition-all duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              Tentar novamente
            </button>
          </div>
        </section>
      </main>
    );
  }
}
