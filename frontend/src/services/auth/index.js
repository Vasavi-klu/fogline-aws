import { createDemoProvider } from './demoProvider.js'
import { createCognitoProvider } from './cognitoProvider.js'

/** Chosen at build time. VITE_AUTH_PROVIDER=cognito switches to Cognito (see docs/auth.md); default is demo. */
export function createAuthProvider(env = import.meta.env || {}) {
  if ((env.VITE_AUTH_PROVIDER || 'demo') === 'cognito') {
    return createCognitoProvider({ region: env.VITE_COGNITO_REGION, clientId: env.VITE_COGNITO_CLIENT_ID })
  }
  return createDemoProvider()
}
export { AuthError } from './errors.js'
