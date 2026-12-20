import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { createAuthProvider } from '../services/auth/index.js'

const Ctx = createContext(null)

/** status: 'loading' while the stored session is checked, then 'authenticated' | 'unauthenticated'. */
export function AuthProvider({ provider, children }) {
  const p = useMemo(() => provider || createAuthProvider(), [provider])
  const [state, setState] = useState({ status: 'loading', user: null })

  useEffect(() => {
    let alive = true
    p.getSession().then((u) => alive && setState(u ? { status: 'authenticated', user: u } : { status: 'unauthenticated', user: null }))
      .catch(() => alive && setState({ status: 'unauthenticated', user: null }))
    return () => { alive = false }
  }, [p])

  const signIn = useCallback(async (creds) => { const user = await p.signIn(creds); setState({ status: 'authenticated', user }); return user }, [p])
  const signUp = useCallback(async (data) => {
    const r = await p.signUp(data)
    if (r.user) setState({ status: 'authenticated', user: r.user })
    return r
  }, [p])
  const signOut = useCallback(async () => { await p.signOut(); setState({ status: 'unauthenticated', user: null }) }, [p])

  const value = useMemo(() => ({ ...state, provider: p, signIn, signUp, signOut }), [state, p, signIn, signUp, signOut])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>')
  return v
}
