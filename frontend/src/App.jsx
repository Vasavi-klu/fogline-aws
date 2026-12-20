import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { AuthProvider } from './state/AuthContext.jsx'
import AppRoutes from './routes/AppRoutes.jsx'

function ScrollAndTitle() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo?.(0, 0) }, [pathname])
  return null
}

/** Router is provided by main.jsx (BrowserRouter) or by tests (MemoryRouter). `provider` lets tests inject an auth provider. */
export default function App({ provider }) {
  return (
    <AuthProvider provider={provider}>
      <ScrollAndTitle />
      <AppRoutes />
    </AuthProvider>
  )
}
