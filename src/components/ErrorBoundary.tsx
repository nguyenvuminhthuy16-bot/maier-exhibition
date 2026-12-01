import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage =
        'Something went wrong while loading the 3D gallery. Please reload the page.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && typeof parsed.error === 'string') {
          friendlyMessage = `Cloud connection error (${parsed.operationType || 'read'}): ${parsed.error}`;
        }
      } catch {
        if (this.state.message) {
          friendlyMessage = this.state.message;
        }
      }

      return (
        <div className="flex h-screen w-screen items-center justify-center bg-[#091526] p-6 text-stone-100">
          <div className="w-full max-w-md border border-white/20 bg-[#0F294A] p-8 shadow-2xl">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-sky-200 uppercase">
              Exhibition Recovery
            </p>
            <h1 className="font-editorial mt-2 text-2xl font-medium text-white">
              Unable to Render Gallery
            </h1>
            <p className="mt-3 text-xs leading-relaxed text-stone-200/90 break-words">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 cursor-pointer border border-white/30 bg-white px-5 py-2.5 text-xs font-semibold tracking-wider text-[#0F294A] uppercase transition-colors hover:bg-sky-50"
            >
              Reload Gallery
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
