import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorState } from './Feedback';

const RELOAD_KEY = 'sp_chunk_reload';

/** True for errors thrown when a lazily loaded chunk no longer exists (typically right after a deploy). */
function isChunkError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  return /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(msg);
}

/** Reload once to pick up the new build; never loop if the reload did not help. */
export function reloadForNewBuild() {
  if (sessionStorage.getItem(RELOAD_KEY)) return false;
  sessionStorage.setItem(RELOAD_KEY, '1');
  window.location.reload();
  return true;
}

// After a deploy, Vite reports chunk preload failures through this event.
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadForNewBuild()) e.preventDefault();
  });
  window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem(RELOAD_KEY), 10_000));
}

/**
 * Catches render errors in a route so one broken page shows a recoverable message instead of a
 * blank screen. `resetKey` (the pathname) clears the error when the visitor navigates elsewhere.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string; className?: string }, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (isChunkError(error) && reloadForNewBuild()) return;
    console.error('Render error', error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (this.state.error) {
      return <ErrorState className={this.props.className ?? 'min-h-[60vh] justify-center'} onRetry={() => window.location.reload()} />;
    }
    return this.props.children;
  }
}
