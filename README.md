# FogLine

**Your intelligent co-pilot for safer journeys through winter fog.**

FogLine is a voice-first, agentic safety co-pilot for fog-disrupted highway travel and overnight bus journeys in India. Built for AWS Winter Hacks around NH-16 (Visakhapatnam to Nellore).

> Status: complete source for the app, infrastructure and tests. **Not deployed** by the author: nothing here has run against a real AWS account, real Google Places, or a real Bedrock model. See [What was and was not verified](#what-was-and-was-not-verified).

## The problem
1. **Unreliable stop information.** In dense fog you cannot tell whether the next petrol pump, dhaba or shelter is actually open.
2. **Alert spam and distraction.** Updating worried family usually means calls and messages while driving.
3. **Connectivity gaps.** Rural corridors lose signal exactly when you need the app.

## What FogLine does
Say or type: *"Visibility is very low near NH16 KM42. Find a safe open stop and inform my family that I'm delayed."*

A Strands agent (Amazon Bedrock) calls four tools and the backend, in plain code, decides what is safe to claim:
- `get_visibility(segment_id)`: Open-Meteo visibility in metres, normalised, with limitations.
- `get_nearby_stops(lat, lon)`: Google Places (New) stops, each given a **verification level**.
- `verify_stop_freshness(stop_id)`: crowd reports older than 60 minutes (or without/with future timestamps) are rejected with a reason.
- `send_debounced_family_alert(...)`: authorised, deduplicated, 30-minute debounced SNS email, reserved atomically in DynamoDB.

Plus:
- **Offline queue** (IndexedDB): reports made without signal sync on reconnect with unique IDs; the server ignores duplicates.
- **Dead-man's switch**: heartbeats every 30 s; an EventBridge-scheduled Lambda notices silence (120 s), checks fog risk, and sends one "lost contact" notice with the last verified location. It never claims an accident.
- **Honest data modes**: every datum is LIVE, CACHED, SIMULATED or UNAVAILABLE. A failed live call is never replaced by demo data.

## Principles
- The LLM explains; **code decides** freshness, authorisation, ranking, cooldown and the alert text. The agent trace in the UI is what the backend recorded as tools ran.
- Provider opening hours are not proof that a place is open. Weather visibility is a model estimate, not a roadside measurement.
- Consent first: no alert and no location monitoring without explicit opt-in.

## Repository layout
```
backend/            FastAPI app (Lambda via Mangum), Strands agent, DynamoDB/SNS code, tests
  app/api, app/services, app/agent, app/database, app/notifications, app/deadman
  dev_server.py     run locally with in-memory DynamoDB + SNS (no AWS account)
frontend/           React + Vite + Tailwind + React Router: public site, auth screens, authenticated app, IndexedDB queue, tests
infrastructure/     template.yaml (AWS SAM)
scripts/            deploy-backend.sh, deploy-frontend.sh, verify-resources.sh, cleanup.sh, run-tests.sh
docs/               architecture.md, deployment.md, testing.md
```

## Technology
React, Vite, React Router, Tailwind CSS, Lucide, IndexedDB, Geolocation and Web Speech APIs. Python 3.12, FastAPI, Pydantic, HTTPX, Boto3, Strands Agents. AWS Lambda, API Gateway (HTTP API), DynamoDB, SNS, EventBridge, CloudWatch, Bedrock, Amplify, SAM.

## Run locally (no AWS needed)
```bash
# terminal 1: API with in-memory DynamoDB + SNS
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
python dev_server.py                    # http://localhost:8080 (docs at /docs)

# terminal 2: UI
cd frontend
cp .env.example .env.local              # VITE_API_BASE_URL=http://localhost:8080
npm install && npm run dev              # http://localhost:5173
```
- Demo mode (default) needs no keys. Live weather needs internet only. Live stops need `GOOGLE_PLACES_API_KEY` in your shell.
- Bedrock is used only if your shell has AWS credentials with model access; otherwise the labelled fixed pipeline runs the same tools.
- "Sent" alerts print in the terminal instead of emailing.

## Tests
```bash
scripts/run-tests.sh      # or see docs/testing.md
```

## Deploy to AWS
See [docs/deployment.md](docs/deployment.md): enable Bedrock model access, create a Google Places key, `scripts/deploy-backend.sh`, `scripts/deploy-frontend.sh`, verify, and clean up. Region `ap-south-1`. Cost notes are included; set a budget first.

## API
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | status + configured capabilities |
| GET | `/api/segments` | NH-16 demo waypoints |
| GET | `/api/weather?latitude&longitude[&segment_id&mode]` | normalised visibility + `meta` |
| GET | `/api/stops?latitude&longitude[&mode&radius_m]` | stops with verification levels and rejected reports |
| POST | `/api/report` | idempotent on `event_id` (UUID); stale reports stored as `rejected` |
| POST | `/api/trips` | start trip (consent required); returns a one-time `trip_token` |
| POST | `/api/trips/{id}/end` | token required |
| GET | `/api/trips/{id}` | token required; contact email masked |
| POST | `/api/heartbeat` | token required |
| POST | `/api/assist` | agent run; token required when a trip is referenced; family alert needs a trip |
| POST | `/api/deadman-test` | token (or admin key) protected; only when `ENABLE_DEADMAN_TEST=true` |

Errors use `{"error": {"code", "message", "details?"}}`.

## Pages
| Route | Purpose |
|---|---|
| `/` | Landing page |
| `/how-it-works`, `/safety` | Product explanation; safety features and limits |
| `/login`, `/signup`, `/forgot-password` | Authentication (demo provider by default, see [docs/auth.md](docs/auth.md)) |
| `/app/dashboard` | Overview: conditions, journey status, stop preview, family status, recent reports and alerts |
| `/app/journeys`, `/app/journeys/new` | Journey list (from this device); start a journey with explicit consent |
| `/app/journeys/:id` | Live co-pilot: position, corridor, agent + real trace, verified stops, offline state, heartbeat |
| `/app/stops` | All nearby stops with filters and verification detail |
| `/app/family` | Trusted contacts, email-confirmation status, consent preferences, heartbeat, alert history |
| `/app/reports` | New report, offline sync controls, report history |
| `/app/settings` | Profile, preferences, device data, log out |

Public and authenticated areas use separate layouts. Single-page-app hosting needs a rewrite of unknown paths to `/index.html`
(`scripts/deploy-frontend.sh` sets this on Amplify; add the same rule if you connect the repo in the console).

## Demo for judges (5 minutes)
1. Open `/`, create a demo account (clearly labelled as browser-only), land on the **dashboard**: simulated 120 m fog, a safe-stop preview, empty family/report/alert states.
2. **Start a journey**: add a contact, tick the consents you want, press Start. You land on the live co-pilot.
3. Ask the co-pilot to find a stop and inform family. Watch the **agent trace** (real tool calls, the stale lodge report rejected), then ask again: the 30-minute debounce holds. The alert shows up in **Family** alert history.
4. **Reports**: Simulate signal drop, save a report, Simulate reconnect, watch it sync. Queue the 75-minute-old report from the journey page's demo tools to see the server reject it as stale.
5. **Family** or the journey page: Stop heartbeats; after ~120 s the cloud checker emails the fallback notice (or press "Expire heartbeat now").
6. Toggle **Live data** to see real providers or an honest "unavailable".

## What was and was not verified
Executed in the build sandbox: backend `pytest` (78 tests, moto + mocked HTTP, including the real Strands agent loop with a scripted model), frontend `vitest` (83 tests: routing, auth gate, auth providers, every app page, offline queue and sync), `vite build`, `cfn-lint` on the SAM template, and a local smoke run of `dev_server.py` through trip start, assist, and an SNS-mock alert.
**Not** executed: anything against real AWS, Bedrock, Google Places or Open-Meteo (the sandbox had no internet for Open-Meteo, and it correctly reported `unavailable`), `sam build/deploy`, real email delivery, voice recognition, phone GPS, and visual review in a real browser (including the redesigned pages and the hero scene, which were never seen rendered). Treat the first deployment as the real test.

## Limitations
- Open-Meteo visibility is a coarse model value; fog is patchy. Corridor waypoints are town-level approximations.
- Browser heartbeats stop when a tab is suspended. A production dead-man's switch needs a native mobile app with background location.
- Email needs the contact to confirm the SNS subscription; SMS in India needs DLT registration and is not enabled.
- The cache is per Lambda container. Crowd reports are unauthenticated by design (rate limit/WAF before public launch). One shared SNS topic with per-contact filter policies is fine for a demo; production should use Cognito and a purpose-built messaging service.
- No exactly-once delivery claim for email/SMS; rare duplicates are possible.
- Sign-in gates the UI only; the API does not verify identity tokens yet (see docs/auth.md). Journey, contact and alert history lists are per-browser because the backend has no list endpoints.
- The landing hero is an SVG-drawn foggy highway, not photography. Drop a licensed photo at `frontend/public/images/hero-fog-highway.jpg` and it is used automatically.
- IMD API integration is not implemented (only the provider-adapter seam in `services/weather.py`).

## Future work
Native app with background tracking, offline map tiles, IMD and NHAI feeds, operator-verified stop status, Secrets Manager for keys, Cognito, WAF, WhatsApp/SMS channels, multilingual voice (Telugu, Hindi), bus-operator fleet view.

## Disclaimer
FogLine is a decision aid, not a certified safety system. In dense fog slow down, use hazard lights and stop only where it is safe.
