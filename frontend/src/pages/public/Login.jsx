import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button, Notice, TextField } from '../../components/ui/index.jsx'
import { useAuth } from '../../state/AuthContext.jsx'

export default function Login() {
  const { signIn } = useAuth()
  const nav = useNavigate(), loc = useLocation()
  const [f, setF] = useState({ email: '', password: '' })
  const [err, setErr] = useState({ fields: {}, form: null })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr({ fields: {}, form: null })
    try { await signIn(f); nav(loc.state?.from || '/app/dashboard', { replace: true }) }
    catch (ex) { setErr({ fields: ex.fields || {}, form: ex.fields ? null : ex.message }) }
    finally { setBusy(false) }
  }
  return (
    <>
      <h1 className="font-display text-4xl font-medium">Log in</h1>
      <p className="mt-1 text-haze">Welcome back. Pick up where your last journey left off.</p>
      {loc.state?.from && <Notice className="mt-4">Log in to open that page.</Notice>}
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <TextField id="email" label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={err.fields.email} required />
        <TextField id="password" label="Password" type="password" autoComplete="current-password" value={f.password} onChange={set('password')} error={err.fields.password} required />
        {err.form && <Notice tone="error">{err.form}</Notice>}
        <Button variant="primary" size="lg" className="w-full" loading={busy} type="submit">Log in</Button>
      </form>
      <p className="mt-4 text-sm"><Link className="link" to="/forgot-password">Forgot your password?</Link></p>
      <p className="mt-8 text-sm text-haze">New to FogLine? <Link className="link" to="/signup">Create an account</Link></p>
    </>
  )
}
