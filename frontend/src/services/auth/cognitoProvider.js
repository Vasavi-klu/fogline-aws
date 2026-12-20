// Amazon Cognito provider using the public Cognito Identity Provider JSON API (no SDK, no client secret).
// Requirements on the Cognito side: a user pool, and an app client WITHOUT a secret that has the
// ALLOW_USER_PASSWORD_AUTH and ALLOW_REFRESH_TOKEN_AUTH flows enabled.
//
// STATUS: written against the documented API and unit-tested with a mocked fetch only. It has NOT been tested
// against a real user pool. The FogLine backend does not yet verify Cognito tokens, so signing in gates the UI
// only; protecting the API with a JWT authorizer is future work (see docs/auth.md).
//
// Tokens are kept in sessionStorage (cleared when the tab closes). Any script running on the page can read them,
// so keep the site free of XSS. Consider an httpOnly-cookie backend-for-frontend for production.
import { AuthError, validateCredentials } from './errors.js'

const TOKENS = 'fogline.cognito.tokens'
const MESSAGES = {
  NotAuthorizedException: ['invalid_credentials', 'Email or password is incorrect.'],
  UserNotFoundException: ['invalid_credentials', 'Email or password is incorrect.'],
  UserNotConfirmedException: ['not_confirmed', 'Confirm your email first. Check your inbox for the code.'],
  UsernameExistsException: ['exists', 'An account with this email already exists. Log in instead.'],
  CodeMismatchException: ['bad_code', 'That code is not right. Check it and try again.'],
  ExpiredCodeException: ['expired_code', 'That code has expired. Request a new one.'],
  InvalidPasswordException: ['weak_password', 'That password does not meet the pool policy.'],
  LimitExceededException: ['rate_limited', 'Too many attempts. Wait a few minutes and try again.'],
  TooManyRequestsException: ['rate_limited', 'Too many attempts. Wait a few minutes and try again.'],
}

function decodeJwt(token) {
  try {
    const p = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(decodeURIComponent(escape(atob(p))))
  } catch { return {} }
}

export function createCognitoProvider({ region, clientId, storage = globalThis.sessionStorage, fetchImpl } = {}) {
  if (!region || !clientId) throw new AuthError('config', 'Cognito needs VITE_COGNITO_REGION and VITE_COGNITO_CLIENT_ID.')
  const endpoint = `https://cognito-idp.${region}.amazonaws.com/`
  const doFetch = (...a) => (fetchImpl || globalThis.fetch)(...a)

  async function call(target, body) {
    let res
    try {
      res = await doFetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}` }, body: JSON.stringify({ ClientId: clientId, ...body }) })
    } catch { throw new AuthError('network', 'Could not reach the sign-in service. Check your connection.') }
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const type = (data.__type || '').split('#').pop()
      const [code, msg] = MESSAGES[type] || ['unknown', data.message || 'Sign-in service error.']
      throw new AuthError(code, msg)
    }
    return data
  }
  const userFrom = (idToken) => { const c = decodeJwt(idToken); return { id: c.sub, email: c.email, name: c.name || c.email, provider: 'cognito' } }
  const save = (t) => storage.setItem(TOKENS, JSON.stringify(t))
  const load = () => { try { return JSON.parse(storage.getItem(TOKENS) || 'null') } catch { return null } }

  return {
    id: 'cognito', label: 'Amazon Cognito', isDemo: false,
    capabilities: { emailVerification: true, emailCodeReset: true },
    async getSession() {
      const t = load(); if (!t) return null
      if (t.expiresAt > Date.now() + 30000) return userFrom(t.idToken)
      if (!t.refreshToken) { storage.removeItem(TOKENS); return null }
      try {
        const r = await call('InitiateAuth', { AuthFlow: 'REFRESH_TOKEN_AUTH', AuthParameters: { REFRESH_TOKEN: t.refreshToken } })
        const a = r.AuthenticationResult
        save({ ...t, idToken: a.IdToken, accessToken: a.AccessToken, expiresAt: Date.now() + a.ExpiresIn * 1000 })
        return userFrom(a.IdToken)
      } catch { storage.removeItem(TOKENS); return null }
    },
    getAccessToken() { return load()?.accessToken || null },
    async signUp({ name, email, password }) {
      const errs = validateCredentials({ name, email, password }, { needName: true })
      if (Object.keys(errs).length) throw Object.assign(new AuthError('validation', 'Check the highlighted fields.'), { fields: errs })
      const r = await call('SignUp', { Username: email.trim().toLowerCase(), Password: password, UserAttributes: [{ Name: 'email', Value: email.trim().toLowerCase() }, { Name: 'name', Value: name.trim() }] })
      return { needsConfirmation: !r.UserConfirmed, destination: r.CodeDeliveryDetails?.Destination }
    },
    async confirmSignUp({ email, code }) { await call('ConfirmSignUp', { Username: email.trim().toLowerCase(), ConfirmationCode: code.trim() }) },
    async signIn({ email, password }) {
      const r = await call('InitiateAuth', { AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: email.trim().toLowerCase(), PASSWORD: password } })
      if (!r.AuthenticationResult) throw new AuthError('challenge', 'This account needs an extra sign-in step that FogLine does not support yet.')
      const a = r.AuthenticationResult
      save({ idToken: a.IdToken, accessToken: a.AccessToken, refreshToken: a.RefreshToken, expiresAt: Date.now() + a.ExpiresIn * 1000 })
      return userFrom(a.IdToken)
    },
    async signOut() { storage.removeItem(TOKENS) },
    async forgotPassword({ email }) {
      // always report success-like so the form does not reveal which emails have accounts
      try { await call('ForgotPassword', { Username: email.trim().toLowerCase() }) } catch (e) { if (e.code !== 'invalid_credentials') throw e }
      return { delivery: 'code' }
    },
    async resetPassword({ email, code, newPassword }) {
      const errs = validateCredentials({ email, password: newPassword })
      if (errs.password) throw Object.assign(new AuthError('validation', 'Check the highlighted fields.'), { fields: { newPassword: errs.password } })
      await call('ConfirmForgotPassword', { Username: email.trim().toLowerCase(), ConfirmationCode: code.trim(), Password: newPassword })
    },
  }
}
