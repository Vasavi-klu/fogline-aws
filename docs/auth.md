# Authentication

## What exists today
The app has a real login/signup/forgot-password UI and protected `/app/*` routes, behind a small provider interface
(`frontend/src/services/auth/`). Two providers are included and selected at build time by `VITE_AUTH_PROVIDER`:

| Provider | Selected by | What it is |
|---|---|---|
| `demo` (default) | nothing, or `VITE_AUTH_PROVIDER=demo` | Accounts in this browser's `localStorage`. Passwords are hashed with PBKDF2-SHA-256 + random salt (WebCrypto); plaintext is never stored. **Not secure**: anyone with access to the browser profile can read or alter it, and no server verifies anything. Every auth screen says so. |
| `cognito` | `VITE_AUTH_PROVIDER=cognito` + `VITE_COGNITO_REGION` + `VITE_COGNITO_CLIENT_ID` | Amazon Cognito via its public JSON API (`SignUp`, `ConfirmSignUp`, `InitiateAuth`, `ForgotPassword`, `ConfirmForgotPassword`, refresh). No SDK, no client secret. |

**Status of the Cognito provider:** written against the documented API and covered by unit tests that mock `fetch`
(request targets, bodies, error mapping, token storage, refresh). It has **not** been run against a real user pool.

## Important limits
- Signing in gates the **UI only**. The backend does not verify Cognito tokens. API access is still controlled by
  the per-journey trip token and by throttling. Before a public launch add an API Gateway JWT authorizer (HTTP API
  supports Cognito JWT authorizers) and associate journeys with the Cognito `sub` on the server.
- Per-account journey history, contacts and alert history are kept in this browser (`services/userData.js`), because the
  backend has no list endpoints yet. They are not synced across devices.
- Cognito tokens are stored in `sessionStorage` (cleared when the tab closes). Any script on the page can read them, so
  keep the site free of XSS. A backend-for-frontend with httpOnly cookies is the stronger production design.

## Connecting Cognito later
1. Create a user pool (email as username, email verification on) in `ap-south-1`.
2. Create an app client **without a secret**; enable `ALLOW_USER_PASSWORD_AUTH` and `ALLOW_REFRESH_TOKEN_AUTH`.
3. Build the frontend with:
   ```
   VITE_AUTH_PROVIDER=cognito
   VITE_COGNITO_REGION=ap-south-1
   VITE_COGNITO_CLIENT_ID=<app client id>
   ```
   The client id is public by design. Never put an app client secret or AWS keys in `VITE_*` variables.
4. Test sign-up (with the emailed code), login, forgot-password and refresh against your pool. Report issues: this path is unproven.
5. Add the JWT authorizer to the API and send `Authorization: Bearer <access token>` from `services/api.js`
   (`provider.getAccessToken()` is already exposed).
