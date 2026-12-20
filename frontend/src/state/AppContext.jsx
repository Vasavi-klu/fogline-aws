import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { useFogLine } from '../hooks/useFogLine.js'
import { useAuth } from './AuthContext.jsx'
import * as userData from '../services/userData.js'

const Ctx = createContext(null)

/** App-wide traveller state (position, data mode, trip, offline queue). Lives above all /app pages so it survives navigation. */
export function AppProvider({ children }) {
  const { user } = useAuth()
  const [prefs, setPrefsState] = useState(() => userData.getPrefs(user.id))
  const app = useFogLine({ userId: user.id, prefs })
  const updatePrefs = useCallback((patch) => setPrefsState(userData.setPrefs(user.id, patch)), [user.id])
  const value = useMemo(() => ({ ...app, prefs, updatePrefs, user }), [app, prefs, updatePrefs, user])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApp() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp must be used inside <AppProvider> (authenticated routes)')
  return v
}
