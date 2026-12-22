import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Unexpected rendering error",
    };
  }

  handleResetApp = async () => {
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore cleanup errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-canvas text-ink p-6">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-xl">
            <h1 className="text-lg font-semibold text-ink-strong">
              Rk Ai encountered an issue
            </h1>
            <p className="mt-2 text-sm text-ink-muted">
              {this.state.errorMessage}
            </p>
            <div className="mt-5 flex flex-col sm:flex-row gap-2.5 justify-center">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[44px] rounded-xl border border-line bg-surface-raised px-4 py-2 text-sm font-medium text-ink-strong hover:bg-surface-hover transition cursor-pointer"
              >
                Reload
              </button>
              <button
                type="button"
                onClick={this.handleResetApp}
                className="min-h-[44px] rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover transition cursor-pointer"
              >
                Refresh App Cache
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
