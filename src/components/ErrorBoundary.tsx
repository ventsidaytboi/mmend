import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 bg-[#080c14] text-slate-100 flex items-center justify-center p-6 z-50">
          <div className="max-w-md w-full bg-[#0f172a] border border-slate-700 p-6 rounded-md space-y-4">
            <h2 className="font-display text-2xl font-bold text-orange-400">Match Service Interrupted</h2>
            <p className="text-sm text-slate-300 break-words">
              {this.state.message || 'An unexpected error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-orange-600 hover:bg-orange-500 text-white text-sm font-semibold rounded transition-colors cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
