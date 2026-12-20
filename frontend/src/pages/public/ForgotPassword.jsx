import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Notice, TextField } from '../../components/ui/index.jsx'
import { useAuth } from '../../state/AuthContext.jsx'

/** Email-code reset when the provider supports it (Cognito). Demo mode cannot send email, so it resets on this device. */
export default function ForgotPassword() {
  const { provider } = useAuth()
  const viaEmail = provider.capabilities.emailCodeReset
  const [step, setStep] = useState('email') // email | reset | done
  const [f, setF] = useState({ email: '', code: '', newPassword: '' })
  const [err, setErr] = useState({ fields: {}, form: null })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const run = (fn) => async (e) => {
    e.preventDefault(); setBusy(true); setErr({ fields: {}, form: null })
    try { await fn() } catch (ex) { setErr({ fields: ex.fields || {}, form: ex.fields ? null : ex.message }) } finally { setBusy(false) }
  }
  const request = run(async () => { await provider.forgotPassword({ email: f.email }); setStep('reset') })
  const reset = run(async () => { await provider.resetPassword(f); setStep('done') })

  if (step === 'done') return (
    <>
      <h1 className="font-display text-4xl font-medium">Password changed</h1>
      <p className="mt-2 text-haze">You can log in with your new password.</p>
      <Button to="/login" variant="primary" size="lg" className="mt-6 w-full">Log in</Button>
    </>)
  return (
    <>
      <h1 className="font-display text-4xl font-medium">Reset your password</h1>
      {step === 'email' && (
        <form onSubmit={request} className="mt-6 space-y-4" noValidate>
          <p className="text-haze">{viaEmail ? 'Enter your email and we will send a reset code.' : 'Enter the email of your demo account.'}</p>
          <TextField id="email" label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} error={err.fields.email} required />
          {err.form && <Notice tone="error">{err.form}</Notice>}
          <Button variant="primary" size="lg" className="w-full" loading={busy} type="submit">{viaEmail ? 'Send reset code' : 'Continue'}</Button>
        </form>)}
      {step === 'reset' && (
        <form onSubmit={reset} className="mt-6 space-y-4" noValidate>
          {viaEmail
            ? <Notice>If an account exists for {f.email}, a code is on its way. Enter it below.</Notice>
            : <Notice tone="warn" title="Demo mode cannot send email">Because accounts exist only in this browser, you can set a new password right here. A real identity provider would require an emailed code.</Notice>}
          {viaEmail && <TextField id="code" label="Reset code" inputMode="numeric" autoComplete="one-time-code" value={f.code} onChange={set('code')} required />}
          <TextField id="newPassword" label="New password" type="password" autoComplete="new-password" value={f.newPassword} onChange={set('newPassword')} error={err.fields.newPassword} hint="At least 8 characters." required />
          {err.form && <Notice tone="error">{err.form}</Notice>}
          <Button variant="primary" size="lg" className="w-full" loading={busy} type="submit">Set new password</Button>
        </form>)}
      <p className="mt-8 text-sm text-haze"><Link className="link" to="/login">Back to log in</Link></p>
    </>
  )
}
