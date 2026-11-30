# Configuration

The API is configured entirely through environment variables. Locally, copy
`.env.example` to `.env`; in deployed environments, inject the variables
through your platform's secret manager.

## Startup validation

Every variable below is validated against a single schema
(`environmentSchema` in `src/config/env.validation.ts`) at the very start of
`bootstrap()` in `src/main.ts`, before any Nest module is constructed or any
database, Redis or queue connection is opened.

If validation fails, the process prints every failing variable at once and
exits with code `1`:

```text
Invalid environment configuration (3 problems):
  - DATABASE_URL: is required but was not set
  - PORT: must be a valid number
  - NODE_ENV: must be one of: development, test, production
Fix the variables above (see .env.example and docs/configuration.md) and restart.
```

The message never includes the rejected values, so secrets cannot leak into
logs through a misconfiguration.

Each configuration slice (`src/config/*.config.ts`) still validates its own
subset when Nest loads it, so the typed `ConfigService` namespaces keep their
guarantees in tests and tools that construct modules without going through
`main.ts`.

### Adding a variable

1. Add it to the relevant slice schema in `src/config/env.validation.ts`. The
   slice schemas are merged into `environmentSchema`, so it is validated at
   startup automatically.
2. Document it in the tables below. A unit test fails if a validated variable
   is missing from this file.
3. Add it to `.env.example` if developers need to set it locally. A unit test
   checks that `.env.example` itself passes validation.

## Required variables

These have no default. The application will not start without them.

| Variable             | Description                                                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`       | PostgreSQL connection string used by Prisma.                                                                      |
| `JWT_ACCESS_SECRET`  | Signing secret for access tokens. At least 16 characters.                                                         |
| `JWT_REFRESH_SECRET` | Signing secret for refresh tokens. At least 16 characters. In production it must differ from `JWT_ACCESS_SECRET`. |
| `AI_PROVIDER_KEY`    | API key for the AI provider.                                                                                      |

### Additional production requirements

When `NODE_ENV=production`, values that are acceptable for local development
are rejected:

| Variable             | Rule                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `ENCRYPTION_KEY`     | Must be set explicitly. The built-in development default is publicly known and is rejected. |
| `JWT_REFRESH_SECRET` | Must differ from `JWT_ACCESS_SECRET`.                                                       |

## Optional variables

### Application

| Variable       | Default       | Description                                                          |
| -------------- | ------------- | -------------------------------------------------------------------- |
| `NODE_ENV`     | `development` | One of `development`, `test`, `production`.                          |
| `APP_NAME`     | `astroid-api` | Service name.                                                        |
| `PORT`         | `3000`        | HTTP port. Positive integer.                                         |
| `API_PREFIX`   | `api/v1`      | Global route prefix.                                                 |
| `LOG_LEVEL`    | `info`        | One of `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`. |
| `CORS_ORIGINS` | `*`           | Comma-separated list of allowed origins.                             |
| `LOG_REDACT_FIELDS` | _(empty)_ | Extra field names to redact from structured logs, on top of the built-in list (see `docs/security-redaction.md`). Comma-separated; case-insensitive, `_`/`-`/spaces ignored. |

### Database

| Variable                           | Default | Description                                                     |
| ---------------------------------- | ------- | --------------------------------------------------------------- |
| `DATABASE_CONNECTION_LIMIT`        | `10`    | Prisma `connection_limit` for the API pool.                     |
| `DATABASE_WORKER_CONNECTION_LIMIT` | `3`     | Connection limit for the background worker pool.                |
| `DATABASE_POOL_TIMEOUT_MS`         | `5000`  | Time to wait for a free connection. `0` waits indefinitely.     |
| `DATABASE_QUERY_TIMEOUT_MS`        | `5000`  | Client-side query timeout for the API pool. `0` disables it.    |
| `DATABASE_STATEMENT_TIMEOUT_MS`    | `10000` | Server-side `statement_timeout`. `0` disables it.               |
| `DATABASE_WORKER_QUERY_TIMEOUT_MS` | `60000` | Client-side query timeout for the worker pool. `0` disables it. |
| `DATABASE_SLOW_QUERY_THRESHOLD_MS` | `250`   | Positive integer in milliseconds; operations above this threshold emit a warning with model/operation and duration only. Query arguments, SQL parameters, and error messages are not logged. |
| `DATABASE_CONNECT_RETRY_ATTEMPTS`  | `5`     | Connection attempts before giving up on startup.                |
| `DATABASE_CONNECT_RETRY_DELAY_MS`  | `1000`  | Delay between connection retry attempts.                        |
| `DATABASE_CONNECT_RETRY_ATTEMPTS` | `5` | Connection attempts before giving up on startup. |
| `DATABASE_CONNECT_RETRY_DELAY_MS` | `1000` | Delay between connection retry attempts. |
| `DATABASE_MIGRATION_CHECK_ENABLED` | `true` | Runs a migration status check during bootstrap before the app accepts traffic. |
| `DATABASE_MIGRATION_CHECK_MODE` | `halt` | `halt` exits the process when migrations are pending/failed; `warn` logs and continues. |
| `DATABASE_MIGRATION_CHECK` | `strict` in production, `warn` otherwise | Boot-time migration gate used by `PrismaService.verifyMigrations()`: `strict` aborts startup on pending/failed migrations or an unreadable migration history, `warn` only logs, `off` skips the check. |
| `DATABASE_MIGRATIONS_DIR` | `prisma/migrations` | Overrides where the migrations folder is read from for the `DATABASE_MIGRATION_CHECK` gate. |

### Redis

| Variable         | Default     | Description                   |
| ---------------- | ----------- | ----------------------------- |
| `REDIS_HOST`     | `localhost` | Redis host.                   |
| `REDIS_PORT`     | `6379`      | Redis port. Positive integer. |
| `REDIS_PASSWORD` | _(empty)_   | Redis password.               |
| `REDIS_DB`       | `0`         | Redis database index.         |

### Wallet balance cache

See [`docs/balance-cache.md`](balance-cache.md) for the key layout and the
invalidation rules.

| Variable            | Default       | Description |
| ------------------- | ------------- | ----------- |
| `BALANCE_CACHE_TTL` | `30`          | Staleness window in seconds (1–3600) for a cached wallet balance. A terminal transaction event deletes the entry immediately, so this only bounds the staleness after an external balance change. |
| `BALANCE_CACHE_ENV` | `NODE_ENV`    | Namespace folded into every balance cache key, so deployments sharing a Redis instance never read each other's entries. |
| `LOW_XLM_THRESHOLD` | `10`          | Native (XLM) balance below which a wallet is reported as low. Positive number; validated at boot. |

### Authentication

| Variable          | Default                 | Description                          |
| ----------------- | ----------------------- | ------------------------------------ |
| `JWT_ACCESS_TTL`  | `900`                   | Access-token lifetime in seconds.    |
| `JWT_REFRESH_TTL` | `1209600`               | Refresh-token lifetime in seconds.   |
| `PASSKEY_RP_ID`   | `localhost`             | WebAuthn relying-party ID.           |
| `PASSKEY_RP_NAME` | `Astroid`               | WebAuthn relying-party display name. |
| `PASSKEY_ORIGIN`  | `http://localhost:3001` | Expected WebAuthn origin.            |
| `API_KEY_ROTATION_GRACE_PERIOD_SECONDS` | `86400` | Default grace period in seconds during which a rotating API key remains valid alongside its replacement. |
| `API_KEY_ROTATION_GRACE_PERIOD_HOURS` | `24` | Grace period in hours for a predecessor key replaced through `ApiKeyService.rotateKey`; after it the predecessor is rejected. Positive integer. |

### Stellar

| Variable                       | Default                               | Description                                     |
| ------------------------------ | ------------------------------------- | ----------------------------------------------- |
| `STELLAR_NETWORK`              | `testnet`                             | One of `testnet`, `public`, `futurenet`.        |
| `STELLAR_HORIZON_URL`          | `https://horizon-testnet.stellar.org` | Horizon endpoint.                               |
| `STELLAR_SOROBAN_RPC_URL`      | `https://soroban-testnet.stellar.org` | Soroban RPC endpoint.                           |
| `STELLAR_REGISTRY_CONTRACT_ID` | _(empty)_                             | Agent registry contract ID.                     |
| `STELLAR_USE_MOCK`             | `true`                                | `true` or `false`. Use the mock Stellar client. |
| `STELLAR_GAS_SAFETY_BUFFER_PERCENT` | `25` | Percentage added to simulated gas limits for congestion headroom (`0`–`100`). |
| `STELLAR_MAX_GAS_LIMIT` | `100000000` | Network block gas limit in Soroban CPU instructions. Estimates are capped at this ceiling. |
| `STELLAR_FALLBACK_GAS_LIMIT` | `1000000` | Static gas limit used when simulation fails or omits a gas estimate. |
| `STELLAR_FALLBACK_FEE_STROOPS` | `100000` | Static fee limit in stroops paired with the fallback gas limit. |
| `STELLAR_ANCHOR_ASSETS` | _(empty)_ | Comma-separated `CODE=ISSUER` mappings for anchored Stellar assets. |
| `STELLAR_SOROBAN_RPC_TIMEOUT_MS` | `5000` | Per-attempt timeout for an outbound Soroban RPC call (max `60000`). |
| `STELLAR_SOROBAN_RPC_MAX_ATTEMPTS` | `3` | Total attempts per Soroban RPC call including the first (`1`–`3`). Only timeouts, connection errors, 5xx and 429 are retried. |
| `STELLAR_SOROBAN_RPC_RETRY_BASE_DELAY_MS` | `250` | Base delay of the jittered exponential backoff between Soroban RPC attempts. |
| `STELLAR_SOROBAN_RPC_RETRY_MAX_DELAY_MS` | `2000` | Upper bound for a single Soroban RPC backoff delay. |
| `STELLAR_SOROBAN_RPC_CIRCUIT_FAILURE_THRESHOLD` | `5` | Consecutive failed attempts that open the Soroban RPC circuit breaker. Calls then fail fast with `503 SOROBAN_UNAVAILABLE`. |
| `STELLAR_SOROBAN_RPC_CIRCUIT_COOLDOWN_MS` | `30000` | How long the Soroban RPC circuit stays open before a single half-open probe. |

### Price oracle

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `PRICE_ORACLE_ENABLED` | `false` | Enables external price conversion for policy limits. |
| `PRICE_ORACLE_URL` | _(empty)_ | Price oracle endpoint. |
| `PRICE_ORACLE_API_KEY` | _(empty)_ | Price oracle API key. |
| `PRICE_ORACLE_TIMEOUT_MS` | `3000` | Price request timeout in milliseconds. |
| `PRICE_ORACLE_MAX_AGE_MS` | `300000` | Maximum accepted quote age in milliseconds. |
| `PRICE_ORACLE_STATIC_PRICES` | _(empty)_ | Comma-separated static `ASSET=PRICE` fallback quotes. |

### Audit

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `AUDIT_ARCHIVE_ENABLED` | `true` | Enables scheduled audit-log archival. |
| `AUDIT_ARCHIVE_RETENTION_DAYS` | `30` | Age at which audit records become archivable. |
| `AUDIT_ARCHIVE_BATCH_SIZE` | `500` | Maximum records per archival batch. |
| `AUDIT_ARCHIVE_MAX_BATCHES` | `20` | Maximum batches per archival run. |
| `AUDIT_RETENTION_DAYS` | `90` | Hard-delete retention for audit records. |
| `AUDIT_PAGE_SIZE_DEFAULT` | `20` | Default page size for audit listing and resource timelines. |
| `AUDIT_PAGE_SIZE_MAX` | `100` | Hard upper bound for audit page sizes; larger values return 400. |

### Transaction idempotency

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `IDEMPOTENCY_HEADER_NAME` | `Idempotency-Key` | HTTP header carrying the key on `POST /transactions`. Trimmed; values must be 8–255 characters. |
| `IDEMPOTENCY_KEY_TTL_HOURS` | `24` | How long a completed `Idempotency-Key` record stays replayable; after this window the key is ignored and a fresh submission is processed. |
| `IDEMPOTENCY_WAIT_TIMEOUT_MS` | `5000` | How long a duplicate request waits for the in-flight original to finish before returning `409`. `0` returns the conflict immediately. |
| `IDEMPOTENCY_POLL_INTERVAL_MS` | `100` | Poll interval used while waiting for the in-flight original. |

### Wallet reconciliation

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `WALLET_RECONCILIATION_ENABLED` | `true` | Register the repeatable wallet reconciliation job at boot. |
| `WALLET_RECONCILIATION_INTERVAL_MINUTES` | `15` | Interval between reconciliation runs (1–1440). |
| `WALLET_RECONCILIATION_CONCURRENCY` | `5` | Wallets reconciled in parallel within one run (1–32). |
| `WALLET_BALANCE_DRIFT_THRESHOLD` | `0.0000001` | Native (XLM) balance delta above which a `wallet.balance_drift_detected` event is emitted. |

See [`docs/wallet-reconciliation.md`](wallet-reconciliation.md) for the worker,
queue and event behaviour.

### Approval Expiry & Sweep

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `APPROVAL_TTL_HOURS` | `72` | Default lifetime in hours for approval requests before automatic expiration. |
| `APPROVAL_SWEEP_INTERVAL_MS` | `60000` | Fixed interval in milliseconds between background sweep jobs (default: 1 minute). |
| `APPROVAL_SWEEP_BATCH_SIZE` | `100` | Maximum number of expired pending proposals processed per batch during a sweep. |

### Storage (S3-compatible)

| Variable             | Default                 | Description              |
| -------------------- | ----------------------- | ------------------------ |
| `STORAGE_ENDPOINT`   | `http://localhost:9000` | Object storage endpoint. |
| `STORAGE_REGION`     | `us-east-1`             | Storage region.          |
| `STORAGE_BUCKET`     | `astroid`               | Bucket name.             |
| `STORAGE_ACCESS_KEY` | `astroid`               | Access key.              |
| `STORAGE_SECRET_KEY` | `astroid-secret`        | Secret key.              |

### Queues (BullMQ)

| Variable                                  | Default | Description |
| ----------------------------------------- | ------- | ----------- |
| `QUEUE_PREFIX`                            | `astroid` | Key prefix for BullMQ queues. |
| `QUEUE_CONCURRENCY`                       | `5` | Default worker concurrency. |
| `WEBHOOK_DELIVERY_MAX_ATTEMPTS`           | `5` | Maximum webhook delivery attempts, including the initial delivery; bounded to 25. |
| `WEBHOOK_RETRY_DELAY_MS`                  | `2000` | Initial exponential retry delay in milliseconds; bounded to 300000. |
| `WEBHOOK_HTTP_TIMEOUT_MS`                 | `5000` | Outbound request timeout in milliseconds; bounded to 120000. |
| `WEBHOOK_FAILED_JOB_RETENTION_SECONDS`     | `86400` | How long BullMQ retains failed webhook jobs before cleanup; bounded to 30 days. |
| `WEBHOOK_DEAD_LETTER_RETENTION_SECONDS`    | `604800` | How long the dead-letter queue retains webhook failures; bounded to 30 days. |
| `QUEUE_OBSERVABILITY_ENABLED`             | `false` | Enables queue observability metrics collection. |
| `QUEUE_OBSERVABILITY_MAX_FAILED_JOBS`     | `100` | Maximum number of failed jobs to keep in observability store. |

Webhook retries use BullMQ exponential backoff with 20% jitter. Permanent
redirect and 4xx responses stop retrying; HTTP 408, 429, 5xx, and network or
timeout failures are retried up to the configured attempt limit.

### Queue observability

| Variable                                  | Default | Description |
| ----------------------------------------- | ------- | ----------- |
| `QUEUE_OBSERVABILITY_ENABLED`             | `false` | Enables the queue observability endpoint (`/api/v1/queues/observability`). |
| `QUEUE_OBSERVABILITY_MAX_FAILED_JOBS`     | `10` | Maximum number of failed jobs to return per queue; bounded to 20. |

### Webhook ingress

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `WEBHOOK_INGRESS_SECRET` | _(unset)_ | Dedicated secret for inbound callbacks. Must be at least 32 characters when set. Requests are rejected while unset. Never reuse an outbound subscriber secret. |

### Webhook delivery

Retry policy and circuit breaker of the outbound webhook delivery. The
backoff is exponential and capped, and the circuit breaker pauses the
deliveries of a failing endpoint instead of hammering it.

| Variable                             | Default | Description                                                                                       |
| ------------------------------------ | ------- | ------------------------------------------------------------------------------------------------- |
| `WEBHOOK_MAX_ATTEMPTS`               | `5`     | Total delivery attempts (1 initial + retries) before the delivery is dead-lettered.                 |
| `WEBHOOK_BACKOFF_BASE_DELAY_MS`      | `2000`  | Base delay of the exponential backoff between attempts.                                            |
| `WEBHOOK_BACKOFF_MAX_DELAY_MS`       | `60000` | Upper bound of a single backoff delay.                                                             |
| `WEBHOOK_REQUEST_TIMEOUT_MS`         | `5000`  | Timeout of a single delivery request.                                                              |
| `WEBHOOK_CIRCUIT_ENABLED`            | `true`  | Enables the per-endpoint circuit breaker.                                                          |
| `WEBHOOK_CIRCUIT_FAILURE_THRESHOLD`  | `5`     | Consecutive failed attempts against one endpoint before its circuit opens.                          |
| `WEBHOOK_CIRCUIT_COOLDOWN_MS`        | `300000`| How long the circuit stays open before a probe delivery is allowed again.                          |

### Rate limiting

| Variable                           | Default | Description                                                                         |
| ---------------------------------- | ------- | ----------------------------------------------------------------------------------- |
| `THROTTLE_AUTH_LIMIT`              | `10`    | Requests per window on the `auth` tier.                                             |
| `THROTTLE_API_LIMIT`               | `120`   | Requests per window on the `api` tier.                                              |
| `THROTTLE_TTL`                     | `60`    | Throttler window in seconds.                                                        |
| `THROTTLE_WEBHOOK_LIMIT`           | `30`    | Requests per window on the `webhook` tier.                                          |
| `THROTTLE_API_BURST`               | `10`    | Burst allowance on top of `THROTTLE_API_LIMIT`.                                     |
| `THROTTLE_AUTH_BURST`              | `3`     | Burst allowance on top of `THROTTLE_AUTH_LIMIT`.                                    |
| `THROTTLE_WEBHOOK_BURST`           | `5`     | Burst allowance on top of `THROTTLE_WEBHOOK_LIMIT`.                                 |
| `RATE_LIMIT_WINDOW_SECONDS`        | `60`    | Sliding-window size for the Redis rate-limiter guard.                               |
| `RATE_LIMIT_MAX_REQUESTS`          | `120`   | Requests allowed per client per sliding window.                                     |
| `PUBLIC_RATE_LIMIT_ENABLED`        | `true`  | Enables the IP-based limiter for unauthenticated (`@Public()`) routes.              |
| `PUBLIC_RATE_LIMIT_MAX_REQUESTS`   | `60`    | Requests allowed per client IP per sliding window on public routes.                 |
| `PUBLIC_RATE_LIMIT_WINDOW_SECONDS` | `60`    | Sliding-window size for the public-route rate limiter.                              |
| `PUBLIC_RATE_LIMIT_TRUST_PROXY`    | `false` | Reads client IP from `X-Forwarded-For`. Only enable behind a trusted reverse proxy. |
| Variable | Default | Description |
| --- | --- | --- |
| `THROTTLE_AUTH_LIMIT` | `10` | Requests per window on the `auth` tier. |
| `THROTTLE_API_LIMIT` | `120` | Requests per window on the `api` tier. |
| `THROTTLE_AGENT_LIMIT` | `300` | Requests per window for autonomous-agent traffic. |
| `THROTTLE_WEBHOOK_LIMIT` | `30` | Requests per window on the `webhook` tier. |
| `THROTTLE_TTL` | `60` | Throttler window in seconds. |
| `THROTTLE_API_BURST` | `10` | Short-term (1s) burst allowance on the `api` tier. `0` disables burst enforcement. |
| `THROTTLE_AUTH_BURST` | `3` | Short-term (1s) burst allowance on the `auth` tier. `0` disables burst enforcement. |
| `THROTTLE_WEBHOOK_BURST` | `5` | Short-term (1s) burst allowance on the `webhook` tier. `0` disables burst enforcement. |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Sliding-window size for the Redis rate-limiter guard. |
| `RATE_LIMIT_MAX_REQUESTS` | `120` | Requests allowed per client per sliding window. |
| `PUBLIC_RATE_LIMIT_ENABLED` | `true` | Enables the IP-based limiter for unauthenticated (`@Public()`) routes. |
| `PUBLIC_RATE_LIMIT_MAX_REQUESTS` | `60` | Requests allowed per client IP per sliding window on public routes. |
| `PUBLIC_RATE_LIMIT_WINDOW_SECONDS` | `60` | Sliding-window size for the public-route rate limiter. |
| `PUBLIC_RATE_LIMIT_TRUST_PROXY` | `false` | Reads client IP from `X-Forwarded-For`. Only enable behind a trusted reverse proxy. |
| `PUBLIC_RATE_LIMIT_CLIENT_IDENTIFIERS` | _(empty)_ | Comma-separated client identifiers to add to the IP bucket (`ip`, `apiKey`). Unknown entries are ignored. |
| `RATE_LIMIT_LOGIN_MAX` | `5` | `POST /auth/login` requests per client IP per window. |
| `RATE_LIMIT_LOGIN_WINDOW_SECONDS` | `60` | Window of the login limit. |
| `RATE_LIMIT_REFRESH_MAX` | `30` | `POST /auth/refresh` requests per client IP per window. |
| `RATE_LIMIT_REFRESH_WINDOW_SECONDS` | `60` | Window of the refresh limit. |
| `RATE_LIMIT_API_KEY_CREATE_MAX` | `10` | `POST /developer/api-keys` requests per API key or user per window. |
| `RATE_LIMIT_API_KEY_CREATE_WINDOW_SECONDS` | `3600` | Window of the API-key creation limit. |
| `RATE_LIMIT_WEBHOOK_CREATE_MAX` | `20` | `POST /webhooks` requests per API key or user per window. |
| `RATE_LIMIT_WEBHOOK_CREATE_WINDOW_SECONDS` | `3600` | Window of the webhook creation limit. |
| `RATE_LIMIT_WEBHOOK_ROTATE_MAX` | `10` | `POST /webhooks/:id/rotate-secret` requests per API key or user per window. |
| `RATE_LIMIT_WEBHOOK_ROTATE_WINDOW_SECONDS` | `3600` | Window of the webhook secret rotation limit. |
| `RATE_LIMIT_CREDENTIAL_PER_MINUTE` | `120` | Default requests per minute per verified API key (falls back to user, then IP). Overridden by a key's `rateLimitPerMinute`. |
| `RATE_LIMIT_CREDENTIAL_MINUTE_WINDOW_SECONDS` | `60` | Length of the per-credential minute window. |
| `RATE_LIMIT_CREDENTIAL_PER_DAY` | `10000` | Default requests per day per credential. Overridden by a key's `rateLimitPerDay`. |
| `RATE_LIMIT_CREDENTIAL_DAY_WINDOW_SECONDS` | `86400` | Length of the per-credential day window. |
| `RATE_LIMIT_CREDENTIAL_QUOTA_CACHE_SECONDS` | `60` | How long per-key quota overrides stay cached in Redis. |

### Budgets

| Variable | Default | Description |
| --- | --- | --- |
| `BUDGET_ALERT_THRESHOLDS` | `80,100` | Comma-separated budget-utilisation percentages (integers 1-100) that emit a `budget.threshold_reached` event once per budget period. A budget's own `alertThresholds` (strictly ascending, 1-100) overrides this list. |
| `BUDGET_ROLLOVER_ENABLED` | `true` | Register the repeatable budget period rollover job at boot. |
| `BUDGET_ROLLOVER_INTERVAL_MINUTES` | `1` | Cadence of the repeatable rollover job. |
| `BUDGET_ROLLOVER_BATCH_SIZE` | `100` | Budgets loaded per page (1–1000). |
| `BUDGET_ROLLOVER_MAX_BATCHES` | `20` | Maximum pages processed in one run; later ticks pick up the rest. |

### Health probes

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `HEALTH_CHECK_TIMEOUT_MS` | `1000` | Per-dependency timeout of `GET /health/ready` (`50`-`10000`). See [health-probes.md](health-probes.md). |
| `HEALTH_READINESS_CACHE_TTL_MS` | `0` | Reuse a readiness result for this many ms (`0`-`10000`); `0` disables caching. |

### Metrics

| Variable              | Default                      | Description                                                   |
| --------------------- | ---------------------------- | ------------------------------------------------------------- |
| `METRICS_ALLOWED_IPS` | loopback and RFC 1918 ranges | Comma-separated CIDR ranges allowed to scrape `GET /metrics`. |

### Graceful shutdown

| Variable                   | Default | Description                                                                                                                                    |
| -------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `SHUTDOWN_GRACE_PERIOD_MS` | `20000` | How long in-flight HTTP requests and BullMQ jobs may run after SIGTERM/SIGINT before they are terminated. Positive integer in milliseconds. |

### Health checks

| Variable                          | Default | Description                                                                                       |
| --------------------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| `HEALTH_CHECK_MIGRATIONS_ENABLED` | `true`  | `true` or `false`. Reports pending Prisma migrations in the diagnostic readiness check (`GET /api/v1/health/readiness`). Set to `false` to skip it, e.g. against a scratch database. |

### AI provider

| Variable      | Default                               | Description            |
| ------------- | ------------------------------------- | ---------------------- |
| `AI_PROVIDER` | `nvidia`                              | Provider name.         |
| `AI_BASE_URL` | `https://integrate.api.nvidia.com/v1` | Provider API base URL. |
| `AI_MODEL`    | `meta/llama-3.1-70b-instruct`         | Model identifier.      |

### Encryption

| Variable               | Default              | Description                                                                                  |
| ---------------------- | -------------------- | -------------------------------------------------------------------------------------------- |
| `ENCRYPTION_KEY`       | development-only key | 32-byte key: 64 hex characters, 32 raw bytes, or base64 of 32 bytes. Required in production. |
| `ENCRYPTION_MASTER_KEY` | _(unset)_           | Legacy alias used only when `ENCRYPTION_KEY` is absent. |
| `ENCRYPTION_ALGORITHM` | `aes-256-gcm`        | Cipher algorithm.                                                                            |
