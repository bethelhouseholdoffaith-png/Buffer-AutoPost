import React from 'react';
import { AlertTriangle, RotateCcw, Home, X } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  onReset?: () => void;
  onClose?: () => void;
  onGoHome?: () => void;
  inline?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Log to console for debugging without exposing internal stack traces to end users
    console.error('[AutoBuffer ErrorBoundary]', error, info?.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const {
      fallbackTitle = 'Something went wrong',
      fallbackMessage = 'This view encountered an unexpected error. Your saved posts and settings are safe.',
      onClose,
      onGoHome,
      inline = false,
    } = this.props;

    const card = (
      <div
        role="alert"
        className="w-full max-w-md mx-auto rounded-[22px] border border-[var(--glass-border)] bg-[var(--frosted-bg)] backdrop-blur-2xl shadow-[var(--glass-shadow)] p-6 text-center space-y-4 text-[var(--text-primary)]"
      >
        <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-[var(--semantic-red-soft)] text-[var(--semantic-red)]">
          <AlertTriangle className="w-6 h-6" strokeWidth={1.8} />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em]">{fallbackTitle}</h2>
          <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
            {fallbackMessage}
          </p>
          {this.state.errorMessage && (
            <p className="text-[11.5px] font-mono text-[var(--text-tertiary)] bg-[var(--control-bg)] border border-[var(--divider-subtle)] rounded-[10px] px-3 py-2 break-words mt-2">
              {this.state.errorMessage}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[12px] text-[13px] font-semibold bg-[#0A84FF] text-white border border-white/25 hover:brightness-110 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>

          {onClose && (
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[12px] text-[13px] font-medium bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] border border-[var(--control-border)] text-[var(--text-primary)] transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          )}

          {onGoHome && (
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                onGoHome();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[12px] text-[13px] font-medium bg-[var(--control-bg)] hover:bg-[var(--control-bg-hover)] border border-[var(--control-border)] text-[var(--text-primary)] transition cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </button>
          )}
        </div>
      </div>
    );

    if (inline) {
      return <div className="p-6 flex items-center justify-center min-h-[260px]">{card}</div>;
    }

    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/55 backdrop-blur-md">
        {card}
      </div>
    );
  }
}
