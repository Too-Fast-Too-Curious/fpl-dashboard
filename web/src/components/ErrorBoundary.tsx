import { Component, type ReactNode } from 'react';
import { ErrorState } from './States';

/** The current URL without `m`, `day` and `sv`, so a deep link that crashed does not crash again. */
export function urlWithoutSheet(pathname: string, search: string, hash: string): string {
  const p = new URLSearchParams(search);
  for (const k of ['m', 'p', 'day', 'sv']) p.delete(k);
  const q = p.toString();
  return `${pathname}${q ? `?${q}` : ''}${hash}`;
}

function reload() {
  const { pathname, search, hash } = window.location;
  window.location.replace(urlWithoutSheet(pathname, search, hash));
}

export class ErrorBoundary extends Component<{ children: ReactNode; onReload?: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <ErrorState onRetry={this.props.onReload ?? reload} /> : this.props.children;
  }
}
