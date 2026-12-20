import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Notice, TextField } from '../../components/ui/index.jsx'
import { useAuth } from '../../state/AuthContext.jsx'

export default function Signup() {
  const { signUp, signIn, provider } = useAuth()
  const nav = useNavigate()
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [step, setStep] = useState('form') // 'form' | 'confirm' (only providers with email verification)
  const [code, setCode] = useState('')
  const [err, setErr] = useState({ fields: {}, form: null })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const fail = (ex) => setErr({ fields: ex.fields || {}, form: ex.fields ? null : ex.message })

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr({ fields: {}, form: null })
    try {
      const r = await signUp(f)
      if (r.needsConfirmation) setStep('confirm'); else nav('/app/dashboard', { replace: true })
    } catch (ex) { fail(ex) } finally { setBusy(false) }
  }
  const confirm = async (e) => {
    e.preventDefault(); setBusy(true); setErr({ fields: {}, form: null })
    try { await provider.confirmSignUp({ email: f.email, code }); await signIn({ email: f.email, password: f.password }); nav('/app/dashboard', { replace: true }) }
    catch (ex) { fail(ex) } finally { setBusy(false) }
  }

  if (step === 'confirm') return (
    <>
      <h1 className="font-display text-4xl font-medium">Check your email</h1>
      <p className="mt-1 text-haze">We sent a confirmation code to {f.email}. Enter it to finish creating your account.</p>
      <form onSubmit={confirm} className="mt-6 space-y-4" noValidate>
        <TextField id="code" label="Confirmation code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
        {err.form && <Notice tone="error">{err.form}</Notice>}
        <Button variant="primary" size="lg" className="w-full" loading={busy} type="submit">Confirm and continue</Button>
      </form>
    </>
  )
  return (
    <>
      <h1 className="font-display text-4xl font-medium">Create your account</h1>
      <p className="mt-1 text-haze">One account for your journeys, trusted contacts and reports.</p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <TextField id="name" label="Your name" autoComplete="name" value={f.name} onChange={set('name')} error={err.fields.name} required />
        <TextField id="email" label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={err.fields.email} required />
        <TextField id="password" label="Password" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} error={err.fields.password} hint="At least 8 characters." required />
        {err.form && <Notice tone="error">{err.form}</Notice>}
        <Button variant="primary" size="lg" className="w-full" loading={busy} type="submit">Create account</Button>
      </form>
      <p className="mt-6 text-xs text-haze">By creating an account you agree to use FogLine as a decision aid only. Your location is shared only when you start a journey and agree to monitoring.</p>
      <p className="mt-6 text-sm text-haze">Already registered? <Link className="link" to="/login">Log in</Link></p>
    </>
  )
}
