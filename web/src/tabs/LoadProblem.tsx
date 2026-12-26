export function LoadProblem({ what, onRetry }: { what: string; onRetry(): void }) {
  return (
    <div role="alert" className="empty">
      <p>We couldn’t load {what}.</p>
      <button type="button" className="main-button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
