import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDemoProvider } from '../services/auth/demoProvider.js'
import { createCognitoProvider } from '../services/auth/cognitoProvider.js'
import { createAuthProvider } from '../services/auth/index.js'
import { AuthError } from '../services/auth/errors.js'

beforeEach(() => { localStorage.clear(); sessionStorage.clear() })
const demo = () => createDemoProvider({ iterations: 1000 })

describe('demo auth provider', () => {
  it('is labelled demo and never stores the plaintext password', async () => {
    const p = demo()
    expect(p.isDemo).toBe(true)
    await p.signUp({ name: 'Asha', email: 'Asha@Example.com', password: 'correct horse' })
    const raw = localStorage.getItem('fogline.demo.accounts')
    expect(raw).not.toContain('correct horse')
    const acct = JSON.parse(raw)['asha@example.com']
    expect(acct.hash).toMatch(/^[A-Za-z0-9+/=]{40,}$/)
    expect(acct.salt).toBeTruthy()
    expect(acct).not.toHaveProperty('password')
  })
  it('uses a different salt (so a different hash) per account for the same password', async () => {
    const p = demo()
    await p.signUp({ name: 'A', email: 'a@example.com', password: 'same-password' })
    await p.signUp({ name: 'B', email: 'b@example.com', password: 'same-password' })
    const a = JSON.parse(localStorage.getItem('fogline.demo.accounts'))
    expect(a['a@example.com'].hash).not.toBe(a['b@example.com'].hash)
  })
  it('signs in, persists a session, and signs out', async () => {
    const p = demo()
    await p.signUp({ name: 'Asha', email: 'asha@example.com', password: 'correct horse' })
    await p.signOut()
    expect(await p.getSession()).toBeNull()
    const u = await p.signIn({ email: 'ASHA@example.com', password: 'correct horse' })
    expect(u).toMatchObject({ email: 'asha@example.com', name: 'Asha', provider: 'demo' })
    expect((await p.getSession()).email).toBe('asha@example.com')
  })
  it('gives the same error for a wrong password and an unknown email', async () => {
    const p = demo()
    await p.signUp({ name: 'Asha', email: 'asha@example.com', password: 'correct horse' })
    const wrong = await p.signIn({ email: 'asha@example.com', password: 'nope-nope' }).catch((e) => e)
    const unknown = await p.signIn({ email: 'who@example.com', password: 'nope-nope' }).catch((e) => e)
    expect(wrong).toBeInstanceOf(AuthError); expect(wrong.message).toBe(unknown.message); expect(wrong.code).toBe('invalid_credentials')
  })
  it('validates input and rejects duplicate accounts', async () => {
    const p = demo()
    await expect(p.signUp({ name: '', email: 'bad', password: 'short' })).rejects.toMatchObject({ fields: { name: expect.any(String), email: expect.any(String), password: expect.any(String) } })
    await p.signUp({ name: 'Asha', email: 'asha@example.com', password: 'correct horse' })
    await expect(p.signUp({ name: 'Asha', email: 'ASHA@example.com', password: 'correct horse' })).rejects.toMatchObject({ code: 'exists' })
  })
  it('expires old sessions', async () => {
    const p = demo()
    await p.signUp({ name: 'Asha', email: 'asha@example.com', password: 'correct horse' })
    const s = JSON.parse(localStorage.getItem('fogline.demo.session')); s.expiresAt = Date.now() - 1
    localStorage.setItem('fogline.demo.session', JSON.stringify(s))
    expect(await p.getSession()).toBeNull()
  })
  it('resets a password on this device and the old one stops working', async () => {
    const p = demo()
    await p.signUp({ name: 'Asha', email: 'asha@example.com', password: 'correct horse' })
    await p.resetPassword({ email: 'asha@example.com', newPassword: 'battery staple' })
    await expect(p.signIn({ email: 'asha@example.com', password: 'correct horse' })).rejects.toMatchObject({ code: 'invalid_credentials' })
    await expect(p.signIn({ email: 'asha@example.com', password: 'battery staple' })).resolves.toBeTruthy()
    await expect(p.resetPassword({ email: 'ghost@example.com', newPassword: 'battery staple' })).rejects.toMatchObject({ code: 'not_found' })
  })
})

describe('cognito provider (mocked fetch; NOT tested against a real user pool)', () => {
  const jwt = (claims) => `h.${btoa(JSON.stringify(claims))}.s`
  const mk = (responses) => {
    const calls = []
    const fetchImpl = vi.fn(async (url, init) => { calls.push({ url, target: init.headers['X-Amz-Target'], body: JSON.parse(init.body) }); const r = responses.shift(); return new Response(JSON.stringify(r.body), { status: r.status || 200 }) })
    return { p: createCognitoProvider({ region: 'ap-south-1', clientId: 'client123', fetchImpl }), calls }
  }
  it('requires configuration and is not a demo provider', () => {
    expect(() => createCognitoProvider({})).toThrow(/VITE_COGNITO/)
    expect(mk([]).p.isDemo).toBe(false)
  })
  it('signs in with USER_PASSWORD_AUTH, sends no secret, and keeps tokens in sessionStorage only', async () => {
    const { p, calls } = mk([{ body: { AuthenticationResult: { IdToken: jwt({ sub: 'u1', email: 'a@example.com', name: 'Asha' }), AccessToken: 'acc', RefreshToken: 'ref', ExpiresIn: 3600 } } }])
    const u = await p.signIn({ email: 'A@Example.com', password: 'correct horse' })
    expect(u).toEqual({ id: 'u1', email: 'a@example.com', name: 'Asha', provider: 'cognito' })
    expect(calls[0].url).toBe('https://cognito-idp.ap-south-1.amazonaws.com/')
    expect(calls[0].target).toBe('AWSCognitoIdentityProviderService.InitiateAuth')
    expect(calls[0].body).toMatchObject({ ClientId: 'client123', AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: 'a@example.com' } })
    expect(JSON.stringify(calls[0].body)).not.toMatch(/secret/i)
    expect(sessionStorage.getItem('fogline.cognito.tokens')).toContain('acc')
    expect(localStorage.length).toBe(0)
    expect((await p.getSession()).email).toBe('a@example.com')
    expect(p.getAccessToken()).toBe('acc')
  })
  it('maps Cognito errors to friendly messages without revealing which emails exist', async () => {
    const { p } = mk([{ status: 400, body: { __type: 'UserNotFoundException' } }, { status: 400, body: { __type: 'NotAuthorizedException' } }, { status: 400, body: { __type: 'UserNotConfirmedException' } }])
    const a = await p.signIn({ email: 'a@example.com', password: 'xxxxxxxx' }).catch((e) => e)
    const b = await p.signIn({ email: 'a@example.com', password: 'xxxxxxxx' }).catch((e) => e)
    const c = await p.signIn({ email: 'a@example.com', password: 'xxxxxxxx' }).catch((e) => e)
    expect(a.message).toBe(b.message); expect(c.code).toBe('not_confirmed')
  })
  it('signs up, confirms, and runs the forgot/reset code flow with the right API targets', async () => {
    const { p, calls } = mk([{ body: { UserConfirmed: false, CodeDeliveryDetails: { Destination: 'a***@example.com' } } }, { body: {} }, { body: {} }, { body: {} }])
    const r = await p.signUp({ name: 'Asha', email: 'a@example.com', password: 'correct horse' })
    expect(r).toMatchObject({ needsConfirmation: true })
    await p.confirmSignUp({ email: 'a@example.com', code: ' 123456 ' })
    await p.forgotPassword({ email: 'a@example.com' })
    await p.resetPassword({ email: 'a@example.com', code: '654321', newPassword: 'battery staple' })
    expect(calls.map((c) => c.target.split('.').pop())).toEqual(['SignUp', 'ConfirmSignUp', 'ForgotPassword', 'ConfirmForgotPassword'])
    expect(calls[1].body.ConfirmationCode).toBe('123456')
    expect(calls[0].body.UserAttributes).toEqual([{ Name: 'email', Value: 'a@example.com' }, { Name: 'name', Value: 'Asha' }])
  })
  it('refreshes an expired session using the refresh token', async () => {
    const { p, calls } = mk([{ body: { AuthenticationResult: { IdToken: jwt({ sub: 'u1', email: 'a@example.com' }), AccessToken: 'new', ExpiresIn: 3600 } } }])
    sessionStorage.setItem('fogline.cognito.tokens', JSON.stringify({ idToken: jwt({ sub: 'u1', email: 'a@example.com' }), accessToken: 'old', refreshToken: 'ref', expiresAt: Date.now() - 1000 }))
    expect((await p.getSession()).id).toBe('u1')
    expect(calls[0].body).toMatchObject({ AuthFlow: 'REFRESH_TOKEN_AUTH', AuthParameters: { REFRESH_TOKEN: 'ref' } })
  })
})

describe('provider selection', () => {
  it('defaults to demo and switches to cognito by env', () => {
    expect(createAuthProvider({}).id).toBe('demo')
    expect(createAuthProvider({ VITE_AUTH_PROVIDER: 'cognito', VITE_COGNITO_REGION: 'ap-south-1', VITE_COGNITO_CLIENT_ID: 'x' }).id).toBe('cognito')
  })
})
