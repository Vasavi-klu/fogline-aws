# Testing

## Run everything
```bash
# backend
cd backend && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
python -m pytest -q

# frontend
cd ../frontend && npm ci && npm test
```
No AWS account, Google key or internet is needed. DynamoDB and SNS are mocked with `moto`; HTTP providers use `httpx.MockTransport`; the browser tests use `fake-indexeddb`.

## What is covered

| Requirement | Test file |
|---|---|
| Weather normalization (metres, km conversion, missing value, severity bands) | `backend/tests/test_weather.py` |
| Places normalization, missing id / invalid coordinates, API key only in header | `backend/tests/test_places_verification.py` |
| Stale-data rejection (60 min boundary), missing timestamp, future timestamp, unknown source, provider conflict | `test_places_verification.py`, `test_reliability.py` |
| LIVE -> CACHED -> UNAVAILABLE, never silently simulated | `test_weather.py`, `test_places_verification.py`, `test_api.py` |
| Invalid GPS coordinates, invalid UUID, validation envelope | `test_reliability.py`, `test_api.py` |
| Duplicate event IDs incl. 16 concurrent writers -> exactly one create | `test_reliability.py` |
| Concurrent alert reservations (12 threads -> one reserved), same-event concurrency -> one SNS publish | `test_reliability.py` |
| Cooldown (29 min suppressed, 31 min allowed), pending lease, safe retry | `test_reliability.py` |
| SNS failure -> `failed`, no cooldown, retry succeeds | `test_reliability.py`, `test_deadman.py` |
| Authorization (consent, active trip, contact) | `test_reliability.py`, `test_agent.py` |
| Heartbeat expiry query, ended trips leave monitor index, recovery, no consent | `test_deadman.py` |
| Dead-man deduplication (repeat ticks, 4 overlapping checkers -> one email) | `test_deadman.py` |
| Fog-risk gating; message never implies an accident | `test_deadman.py` |
| Agent tool execution through the **real Strands agent loop** (scripted LLM decisions), trace content, hallucinated tool arguments overridden, LLM cannot force an alert, Bedrock failure -> labelled fallback, agent timeout | `test_agent.py` |
| API routes, token protection, CORS, body limit, deadman-test gating, log redaction | `test_api.py` |
| SNS subscription filter is per contact (regression: a second journey must still deliver) | `test_reliability.py` |
| IndexedDB queue, offline -> reconnect sync, duplicate enqueue, 4xx vs 5xx handling, no concurrent syncs, backoff | `frontend/src/__tests__/offline.test.js` |
| Demo auth (hashed passwords, salts, generic errors, expiry, reset) and Cognito provider request shapes (mocked fetch) | `frontend/src/__tests__/auth.test.js` |
| Every public and app route, logged-out redirects, loading state, shell separation, not-found | `frontend/src/__tests__/routing.test.jsx` |
| UI flows: signup/login/reset, dashboard overview and unavailable states, consent-gated journey start, live co-pilot with token + real trace + alert history, offline report sync and stale rejection, contacts CRUD, settings, logout | `frontend/src/__tests__/flows.test.jsx` |
| API client gate/errors, geo + formatting, stop/trace/badge components | `api_geo.test.js`, `components.test.jsx` |

## What tests cannot prove
- Real Open-Meteo, Google Places, Bedrock and SNS responses. Run the checks in `docs/deployment.md` after deploying.
- Real DynamoDB transaction behaviour. Moto emulates it; the design relies on DynamoDB's documented transactional semantics.
- Real LLM tool-selection quality. The scripted-model tests verify the plumbing and the guard rails, not the model's judgement.
- Browser voice recognition, GPS and tab-suspension behaviour on phones.
- Visual layout in real browsers (the build and jsdom render tests were run; no screenshots were reviewed, and the sandbox had no browser).

## Manual end-to-end script (about 10 minutes)
1. `cd backend && python dev_server.py` and `cd frontend && npm run dev` (set `VITE_API_BASE_URL=http://localhost:8080`).
2. Demo mode: Start NH-16 demo drive. See 120 m dense fog, the verified pump, the stale lodge report.
3. Family safety: fill in a name and any email, tick both boxes, Start trip. Ask the co-pilot to find a stop and inform family. The mock "SNS" message prints in the backend terminal. Ask again: cooldown.
4. Offline: Simulate signal drop, tap two fog reports, Simulate reconnect, watch them sync. Queue the 75-minute-old report: rejected as stale.
5. Dead-man: Stop heartbeats, wait 120 s (or press "Expire heartbeat now"). The checker prints the fallback alert.

## Troubleshooting
- **`Cannot read properties of undefined (reading 'clear')` / "localStorage is not available because --localstorage-file was not provided"**: newer Node versions ship an experimental global `localStorage` that shadows jsdom's. `frontend/src/test-setup.js` installs an in-memory `localStorage`/`sessionStorage` for tests so this no longer matters. If you see it, make sure `src/test-setup.js` and `vite.config.js` are the current versions.
- **`Failed to resolve import "react-router-dom"`**: run `npm ci` again after replacing `package.json` and `package-lock.json` together (the router was added in the redesign). `npm ls react-router-dom` should print 6.x.
- **Stale files after copying a new version over an old folder**: delete `frontend/src/__tests__/app.test.jsx`, `frontend/src/components/TopBar.jsx`, `frontend/src/components/FamilyPanel.jsx`, `frontend/src/pages/Dashboard.jsx` and `frontend/src/pages/Architecture.jsx`; the redesign replaced them. Best is to extract the zip into a clean folder.
