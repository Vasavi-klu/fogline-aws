import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../state/AuthContext.jsx'
import { Loading } from '../components/ui/index.jsx'

/** Gate for /app/*. NOTE: this protects the UI only; the API is protected by trip tokens, not by this check. */
export default function RequireAuth() {
  const { status } = useAuth()
  const loc = useLocation()
  if (status === 'loading') return <div className="grid min-h-screen place-items-center bg-night"><Loading label="Checking your session" /></div>
  if (status === 'unauthenticated') return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  return <Outlet />
}

/** Logged-in visitors skip the login/signup screens. */
export function RedirectIfAuthed() {
  const { status } = useAuth()
  if (status === 'authenticated') return <Navigate to="/app/dashboard" replace />
  return <Outlet />
}
