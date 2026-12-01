import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(err: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: err?.message || 'Ein unerwarteter Fehler ist aufgetreten.',
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0b0e] p-6 text-[#f5f7fa]">
        <div className="studio-surface w-full max-w-md rounded-2xl p-6 text-center shadow-2xl">
          <h1 className="text-lg font-bold text-white">Tunebox konnte nicht geladen werden</h1>
          <p className="mt-2 text-xs leading-relaxed text-[#98a1b3]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="primary-button mt-5 cursor-pointer rounded-xl px-5 py-2.5 text-xs font-semibold"
          >
            Seite neu laden
          </button>
        </div>
      </div>
    );
  }
}
