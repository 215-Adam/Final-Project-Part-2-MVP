import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';

const AUTO_DISMISS_MS = 6000;

/** Shows auth success/error messages from AuthContext (login, logout, expiry). */
function NoticeBanner() {
  const { notice, dismissNotice } = useAuth();

  useEffect(() => {
    if (!notice || notice.type === 'error') return undefined;
    const timer = window.setTimeout(dismissNotice, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [notice, dismissNotice]);

  if (!notice) return null;
  return (
    <div
      className={`notice notice--${notice.type}`}
      role={notice.type === 'error' ? 'alert' : 'status'}
      aria-live="polite"
    >
      <p className="notice__text">{notice.text}</p>
      <button type="button" className="notice__close" aria-label="Dismiss message" onClick={dismissNotice}>
        ×
      </button>
    </div>
  );
}

export default NoticeBanner;
