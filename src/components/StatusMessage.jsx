/** @param {{ label?: string }} props */
export function LoadingSpinner({ label = 'Loading…' }) {
  return (
    <div className="status" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** @param {{ message: string, onRetry?: () => void }} props */
export function ErrorMessage({ message, onRetry }) {
  return (
    <div className="status status--error" role="alert">
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** @param {{ title: string, children?: import('react').ReactNode }} props */
export function EmptyState({ title, children }) {
  return (
    <div className="empty">
      <h3 className="empty__title">{title}</h3>
      {children}
    </div>
  );
}
