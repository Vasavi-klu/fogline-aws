export class AuthError extends Error {
  constructor(code, message) { super(message); this.name = 'AuthError'; this.code = code }
}
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
export const MIN_PASSWORD = 8
export function validateCredentials({ email, password, name }, { needName = false, needPassword = true } = {}) {
  const errors = {}
  if (needName && !(name || '').trim()) errors.name = 'Enter your name.'
  if (!EMAIL_RE.test((email || '').trim())) errors.email = 'Enter a valid email address, like name@example.com.'
  if (needPassword && (password || '').length < MIN_PASSWORD) errors.password = `Use at least ${MIN_PASSWORD} characters.`
  return errors
}
