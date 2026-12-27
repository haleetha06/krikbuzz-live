import { Component, type ReactNode } from 'react';

interface Props {
  /** Shown in place of the part that broke. Null leaves it out. */
  fallback: ReactNode;
  children: ReactNode;
}

/**
 * Keeps a crash inside one part of the screen. Without this, React takes the whole page away,
 * and the score with it. React offers it only as a class, and writes the error to the console.
 */
export class ErrorBoundary extends Component<Props, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  render() {
    return this.state.hasFailed ? this.props.fallback : this.props.children;
  }
}

/** Reloading also helps when a tab's file didn't load, because the browser remembers that failure. */
export function PartProblem({ text }: { text: string }) {
  return (
    <div role="alert" className="empty">
      <p>{text}</p>
      <button type="button" className="main-button" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}
