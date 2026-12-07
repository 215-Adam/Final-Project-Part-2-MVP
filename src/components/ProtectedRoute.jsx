import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LoadingSpinner } from './StatusMessage';

/**
 * @typedef {Object} ProtectedRouteProps
 * @property {'member' | 'coach'} [role] Role required to view the route; any logged-in user when omitted.
 * @property {import('react').ReactNode} children The page to render when allowed.
 */

/**
 * Guards a route on the client:
 * - while the session is being restored from the cookie, shows a spinner
 *   (so a refresh doesn't bounce a logged-in user to /login);
 * - redirects guests to /login, remembering where they were going;
 * - redirects users without the required role to /workouts.
 * The API enforces the same rules on the server; this is for user experience.
 * @param {ProtectedRouteProps} props
 */
function ProtectedRoute({ role, children }) {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status === 'checking') return <LoadingSpinner label="Checking your session…" />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (role && user.role !== role) {
    return <Navigate to="/workouts" replace />;
  }
  return children;
}

export default ProtectedRoute;
