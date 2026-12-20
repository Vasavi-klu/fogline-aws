# FogLine architecture

## AWS architecture

```mermaid
flowchart LR
  subgraph Client["Browser (React + Vite, hosted on AWS Amplify)"]
    UI[Dashboard / Co-pilot]
    IDB[(IndexedDB offline queue)]
    HB[Heartbeat timer 30 s]
    GEO[Geolocation + Speech APIs]
  end
  APIGW[API Gateway HTTP API<br/>throttled]
  subgraph API["Lambda: FogLine-Api (Python 3.12, FastAPI + Mangum)"]
    ROUTES[Routes + Pydantic validation]
    AGENT[Strands Agent<br/>4 tools]
    VERIFY[Deterministic verification<br/>freshness, ranking]
    ALERT[Alert reservation<br/>debounce + idempotency]
  end
  BR[Amazon Bedrock]
  OM[Open-Meteo]
  GP[Google Places API New]
  subgraph DDB[DynamoDB on-demand]
    FR[(FogReports)]
    AT[(ActiveTrips<br/>+ MonitorIndex GSI)]
    TA[(TripAlerts)]
  end
  SNS[[SNS topic<br/>per-contact filtered email]]
  EB[EventBridge<br/>rate 1 minute]
  DM["Lambda: DeadmanChecker"]
  CW[CloudWatch Logs + Alarms]

  UI -->|HTTPS| APIGW --> ROUTES
  IDB -. replay after reconnect .-> UI
  HB --> UI
  ROUTES --> AGENT --> BR
  AGENT --> VERIFY
  AGENT --> OM
  AGENT --> GP
  AGENT --> ALERT
  VERIFY --> FR
  ALERT --> TA
  ALERT --> SNS
  ROUTES --> AT
  EB --> DM
  DM --> AT
  DM --> ALERT
  DM --> SNS
  API --> CW
  DM --> CW
```

## Request data flow: "Find a safe open stop and inform my family"

```mermaid
sequenceDiagram
  participant U as Traveler
  participant B as Browser
  participant L as Lambda (FastAPI)
  participant S as Strands Agent
  participant T as Tools (code)
  participant D as DynamoDB
  participant N as SNS
  U->>B: voice/text request (event_id = UUID)
  B->>L: POST /api/assist (X-Trip-Token)
  L->>S: run agent with request-scoped context
  S->>T: get_visibility(segment)
  T-->>S: metres + mode + limitations
  S->>T: get_nearby_stops(lat, lon)
  T->>D: read crowd reports (ByStop)
  T-->>S: stops + verification levels (code-computed)
  S->>T: verify_stop_freshness(stop_id)
  T-->>S: accepted / rejected reports + reasons
  S->>T: send_debounced_family_alert()
  T->>D: TransactWrite: EVENT#id + STATE#family_delay (conditional)
  T->>N: Publish (only if reserved)
  T->>D: mark sent / failed
  T-->>S: sent | duplicate | cooldown | rejected | failed
  S-->>L: explanation text
  L-->>B: message + recommendations (code-ranked) + REAL trace
```

## Dead-man's switch

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API Lambda
  participant D as ActiveTrips
  participant E as EventBridge
  participant C as Checker Lambda
  participant W as Open-Meteo
  participant T as TripAlerts
  participant N as SNS
  B->>A: POST /api/heartbeat every 30 s
  A->>D: UpdateItem last_heartbeat_epoch, monitor_key=ACTIVE
  E->>C: every minute
  C->>D: Query MonitorIndex: last_heartbeat_epoch < now-120
  C->>D: GetItem (consistent) re-validate active + consent + still expired
  C->>W: fog risk at last verified location
  alt conditions clear
    C->>D: deadman_status = expired_no_fog_risk (no alert)
  else risky or unknown
    C->>T: reserve event deadman-<trip>-<hb_epoch> (transaction)
    C->>N: Publish "temporarily lost contact ... last verified location ..."
    C->>D: deadman_status = alerted, remove monitor_key
  end
```

## Data modes

| Mode | Meaning | When |
|---|---|---|
| LIVE | Fetched from the provider just now | Default when the provider responds |
| CACHED | Last good provider response, with its original fetch time | Live call failed and a value < 15 min old exists (per Lambda container) |
| SIMULATED | Built-in demo data, flagged in every object | Only when the caller sends `mode=simulated` (Demo toggle) |
| UNAVAILABLE | Nothing trustworthy to show; error text included | Live failed, no cache. **Never replaced by simulated data** |

Every response carries `meta`: `source`, `mode`, `fetched_at`, `last_updated`, `verification_status`, `confidence`, `limitations`, `error`.

## Verification levels (stops)

| Level | Rule (evaluated top to bottom) |
|---|---|
| `closed` | Provider `CLOSED_*`, or newest fresh traveler report says closed, or provider `openNow=false` |
| `traveler_confirmed` | Newest **fresh** (<= 60 min) accepted traveler report says open |
| `provider_open` | Provider `openNow=true` (not independently confirmed) |
| `provider_operational` | Provider `OPERATIONAL` without current hours |
| `stale` | Provider silent and only stale reports exist |
| `unknown` | No usable evidence |

Report rejection reasons: `missing_or_invalid_timestamp`, `timestamp_in_future`, `stale_report_age_Nmin_exceeds_60min`, `unrecognised_source_*`, `conflicts_with_provider_status_closed_permanently`. Freshness is computed from `reported_at`; DynamoDB TTL (`expires_at`) is only eventual cleanup.

## DynamoDB design and access patterns

**FogReports** (PK `report_id` = client event UUID; TTL `expires_at`)
- GSI `BySegment` (`segment_id`, `received_epoch`), GSI `ByStop` (`stop_id`, `received_epoch`); both sparse.
- Idempotent write: `PutItem` with `attribute_not_exists(report_id)`; duplicate returns the stored item.
- Reads: latest reports for a stop (`ByStop`, descending, filtered by `mode`), latest fog reports for a segment (`BySegment`).

**ActiveTrips** (PK `trip_id`; TTL `expires_at`)
- Stores traveler, `token_hash` (SHA-256 of the trip token), contact, consents, last position, `last_heartbeat(_epoch)`, `fog_risk`, `trip_status`, `deadman_status`.
- Sparse GSI `MonitorIndex` (`monitor_key`="ACTIVE", `last_heartbeat_epoch`): only trips that opted in and are monitored appear. Expired heartbeats are one `Query ... last_heartbeat_epoch < threshold`. Ending a trip, alerting or suppressing removes `monitor_key`; a returning heartbeat re-adds it.
- Heartbeat: `UpdateItem` conditional on `trip_status = active` (and monitoring consent to re-arm).

**TripAlerts** (PK `trip_id`, SK `sk`; TTL `expires_at`)
- `EVENT#<event_id>`: idempotency + audit (`alert_id`, `alert_type`, `status` pending/sent/failed/suppressed_cooldown, `created_at`, `sent_at`, `cooldown_until`, `attempts`).
- `STATE#<alert_type>`: debounce state (`status`, `cooldown_until`, `lease_until`, `event_id`).
- Reservation = one `TransactWriteItems`: `Put EVENT` (not exists) + `Put STATE` (not exists, or not pending and cooldown over, or pending but lease expired). Two concurrent callers cannot both win. Completion = a transaction that checks the same event still owns the state.
- A failed SNS publish marks `failed` and sets `cooldown_until=now`, so the same event id (or a new one) can retry immediately; a sent alert starts the 30-minute cooldown.

## Guarantees and honest limits

- SNS publish is at-least-once from our side; we do not claim exactly-once delivery of email or SMS. A rare lease-expiry race (publish slower than the 120 s lease) could duplicate a message.
- Heartbeats from a browser stop when the tab is suspended, the phone sleeps or the battery dies. That is exactly the case the checker alerts on, and it may false-alarm. Reliable background location needs a native mobile app.
- Weather visibility is a model estimate for a grid cell, not a roadside measurement.
- The in-process cache is per Lambda container, not shared.
