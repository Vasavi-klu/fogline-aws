// DEMO authentication. Accounts live in this browser's localStorage only. It exists so the app can be explored
// without an identity provider. It is NOT secure: anyone with access to this browser profile can read or alter
// the data, and nothing here is verified by a server. Passwords are never stored in plaintext: each is hashed
// with PBKDF2-SHA-256 and a random salt (WebCrypto).
import { AuthError, validateCredentials } from './errors.js'

const ACCOUNTS = 'fogline.demo.accounts'
const SESSION = 'fogline.demo.session'
const SESSION_MS = 12 * 3600 * 1000
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export function createDemoProvider({ iterations = 150000, storage = globalThis.localStorage } = {}) {
  const read = () => { try { return JSON.parse(storage.getItem(ACCOUNTS) || '{}') } catch { return {} } }
  const write = (a) => storage.setItem(ACCOUNTS, JSON.stringify(a))
  const norm = (e) => e.trim().toLowerCase()

  async function hash(password, salt) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
  }
  const toUser = (a) => ({ id: a.id, email: a.email, name: a.name, provider: 'demo' })
  const startSession = (a) => storage.setItem(SESSION, JSON.stringify({ id: a.id, email: a.email, expiresAt: Date.now() + SESSION_MS }))

  return {
    id: 'demo', label: 'Demo mode', isDemo: true,
    capabilities: { emailVerification: false, emailCodeReset: false },

    async getSession() {
      let s; try { s = JSON.parse(storage.getItem(SESSION) || 'null') } catch { s = null }
      if (!s || s.expiresAt < Date.now()) { storage.removeItem(SESSION); return null }
      const a = read()[s.email]
      return a ? toUser(a) : null
    },
    async signUp({ name, email, password }) {
      const errs = validateCredentials({ name, email, password }, { needName: true })
      if (Object.keys(errs).length) throw Object.assign(new AuthError('validation', 'Check the highlighted fields.'), { fields: errs })
      const accounts = read(), key = norm(email)
      if (accounts[key]) throw Object.assign(new AuthError('exists', 'An account with this email already exists on this device. Log in instead.'), { fields: { email: 'Already registered on this device.' } })
      const salt = crypto.getRandomValues(new Uint8Array(16))
      const acct = { id: crypto.randomUUID(), email: key, name: name.trim(), salt: b64(salt), hash: await hash(password, salt), iterations, createdAt: new Date().toISOString() }
      accounts[key] = acct; write(accounts); startSession(acct)
      return { user: toUser(acct), needsConfirmation: false }
    },
    async confirmSignUp() { throw new AuthError('unsupported', 'Demo mode has no email confirmation.') },
    async signIn({ email, password }) {
      const errs = validateCredentials({ email, password })
      if (errs.email) throw Object.assign(new AuthError('validation', 'Check the highlighted fields.'), { fields: { email: errs.email } })
      const a = read()[norm(email)]
      // same message for unknown email and wrong password
      const bad = new AuthError('invalid_credentials', 'Email or password is incorrect.')
      if (!a) { await hash(password || '', crypto.getRandomValues(new Uint8Array(16))); throw bad }
      const h = await hash(password || '', unb64(a.salt))
      if (h !== a.hash) throw bad
      startSession(a)
      return toUser(a)
    },
    async signOut() { storage.removeItem(SESSION) },
    async forgotPassword({ email }) {
      if (validateCredentials({ email }, { needPassword: false }).email) throw Object.assign(new AuthError('validation', 'Enter a valid email address.'), { fields: { email: 'Enter a valid email address.' } })
      return { delivery: 'none', demo: true } // no email can be sent in demo mode
    },
    async resetPassword({ email, newPassword }) {
      const errs = validateCredentials({ email, password: newPassword })
      if (errs.password || errs.email) throw Object.assign(new AuthError('validation', 'Check the highlighted fields.'), { fields: { newPassword: errs.password, email: errs.email } })
      const accounts = read(), a = accounts[norm(email)]
      if (!a) throw new AuthError('not_found', 'No demo account for that email exists on this device.')
      const salt = crypto.getRandomValues(new Uint8Array(16))
      accounts[norm(email)] = { ...a, salt: b64(salt), hash: await hash(newPassword, salt), iterations }
      write(accounts)
    },
  }
}
