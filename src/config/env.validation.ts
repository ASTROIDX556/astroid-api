import { z } from 'zod';

/**
 * Base Zod schemas for every configuration slice. Each config factory validates
 * `process.env` on startup and throws a descriptive error if invalid — the app
 * must never boot with an invalid configuration.
 */

export const appEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().default('astroid-api'),
  PORT: z.coerce.number().int().positive().default(3000),
  API_PREFIX: z.string().default('api/v1'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  CORS_ORIGINS: z.string().default('*'),
});

export const databaseEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  // Connection pool sizing — applied as Prisma `connection_limit` URL params.
  DATABASE_CONNECTION_LIMIT: z.coerce.number().int().positive().default(10),
  // Worker pool stays small: background jobs must never starve API traffic.
  DATABASE_WORKER_CONNECTION_LIMIT: z.coerce.number().int().positive().default(3),
  // How long a query waits for a free connection before failing fast (ms).
  // 0 waits indefinitely (Prisma `pool_timeout` semantics).
  DATABASE_POOL_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(5000),
  // Client-side guard: fails the promise fast when a query exceeds this (ms).
  // 0 disables the client-side race (server-side statement_timeout still applies).
  DATABASE_QUERY_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(5000),
  // Server-side `statement_timeout` (ms) — Postgres aborts the runaway query so
  // the pooled connection is actually released. 0 disables the guard.
  DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(10000),
  // Extended client-side timeout for the dedicated worker pool (ms). Long-running
  // worker transactions (rollups, outbox drains) must not be killed by the API
  // guard; 0 disables the worker guard entirely.
  DATABASE_WORKER_QUERY_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(60000),
});

export const redisEnvSchema = z.object({
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().optional().default(''),
  REDIS_DB: z.coerce.number().int().nonnegative().default(0),
});

export const authEnvSchema = z.object({
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be >= 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be >= 16 chars'),
  JWT_ACCESS_TTL: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL: z.coerce.number().int().positive().default(1209600),
  PASSKEY_RP_ID: z.string().default('localhost'),
  PASSKEY_RP_NAME: z.string().default('Astroid'),
  PASSKEY_ORIGIN: z.string().default('http://localhost:3001'),
});

export const stellarEnvSchema = z.object({
  STELLAR_NETWORK: z.enum(['testnet', 'public', 'futurenet']).default('testnet'),
  STELLAR_HORIZON_URL: z.string().default('https://horizon-testnet.stellar.org'),
  STELLAR_SOROBAN_RPC_URL: z.string().default('https://soroban-testnet.stellar.org'),
  STELLAR_REGISTRY_CONTRACT_ID: z.string().optional().default(''),
  STELLAR_USE_MOCK: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
});

export const storageEnvSchema = z.object({
  STORAGE_ENDPOINT: z.string().default('http://localhost:9000'),
  STORAGE_REGION: z.string().default('us-east-1'),
  STORAGE_BUCKET: z.string().default('astroid'),
  STORAGE_ACCESS_KEY: z.string().default('astroid'),
  STORAGE_SECRET_KEY: z.string().default('astroid-secret'),
});

export const queueEnvSchema = z.object({
  QUEUE_PREFIX: z.string().default('astroid'),
  QUEUE_CONCURRENCY: z.coerce.number().int().positive().default(5),
  QUEUE_OBSERVABILITY_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  QUEUE_OBSERVABILITY_MAX_FAILED_JOBS: z.coerce.number().int().positive().default(100),
});

export const throttleEnvSchema = z.object({
  THROTTLE_AUTH_LIMIT: z.coerce.number().int().positive().default(10),
  THROTTLE_AUTH_BURST: z.coerce.number().int().positive().default(5),
  THROTTLE_API_LIMIT: z.coerce.number().int().positive().default(120),
  THROTTLE_API_BURST: z.coerce.number().int().positive().default(30),
  THROTTLE_AGENT_LIMIT: z.coerce.number().int().positive().default(60),
  THROTTLE_WEBHOOK_LIMIT: z.coerce.number().int().positive().default(60),
  THROTTLE_WEBHOOK_BURST: z.coerce.number().int().positive().default(10),
  THROTTLE_TTL: z.coerce.number().int().positive().default(60),
});

export const rateLimitEnvSchema = z.object({
  // Sliding-window size, in seconds, for the Redis-backed rate limiter guard.
  RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  // Max requests allowed per client within the sliding window.
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
});

export const metricsEnvSchema = z.object({
  // Comma-separated CIDR ranges permitted to scrape /metrics. Defaults to
  // loopback + RFC1918 private ranges so the endpoint is internal-only unless
  // explicitly opened up (e.g. for a Prometheus server outside the VPC).
  METRICS_ALLOWED_IPS: z
    .string()
    .default('127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16'),
});

export const aiEnvSchema = z.object({
  AI_PROVIDER: z.string().default('nvidia'),
  AI_PROVIDER_KEY: z.string().min(1, 'AI_PROVIDER_KEY is required'),
  AI_BASE_URL: z.string().default('https://integrate.api.nvidia.com/v1'),
  AI_MODEL: z.string().default('meta/llama-3.1-70b-instruct'),
});

export const encryptionEnvSchema = z.object({
  ENCRYPTION_KEY: z
    .string()
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef')
    .refine(
      (key) => {
        if (!key) return false;
        if (/^[0-9a-fA-F]{64}$/.test(key)) return true;
        if (Buffer.byteLength(key, 'utf8') === 32) return true;
        try {
          const buf = Buffer.from(key, 'base64');
          if (buf.length === 32) return true;
        } catch {
          return false;
        }
        return false;
      },
      { message: 'ENCRYPTION_KEY must be a 32-byte (256-bit) key (64 hex characters or 32 bytes)' },
    ),
  ENCRYPTION_ALGORITHM: z.string().default('aes-256-gcm'),
});

export const auditPaginationEnvSchema = z.object({
  AUDIT_DEFAULT_PAGE_LIMIT: z.coerce.number().int().positive().default(50),
  AUDIT_MAX_PAGE_LIMIT: z.coerce.number().int().positive().default(500),
});

export const approvalEnvSchema = z.object({
  APPROVAL_EXPIRY_INTERVAL_MS: z.coerce.number().int().positive().default(60000),
  APPROVAL_EXPIRY_BATCH_SIZE: z.coerce.number().int().positive().default(100),
});

export const auditEnvSchema = z.object({
  AUDIT_ARCHIVE_CRON: z.string().default('0 2 * * *'),
  AUDIT_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
  AUDIT_ARCHIVE_BATCH_SIZE: z.coerce.number().int().positive().default(1000),
});

export const balanceCacheEnvSchema = z.object({
  BALANCE_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(30),
  BALANCE_CACHE_STALE_SECONDS: z.coerce.number().int().positive().default(300),
});

export const budgetAlertEnvSchema = z.object({
  BUDGET_ALERT_THRESHOLDS: z.string().default('50,80,90,95'),
  BUDGET_ALERT_COOLDOWN_HOURS: z.coerce.number().int().positive().default(24),
});

export const budgetRolloverEnvSchema = z.object({
  BUDGET_ROLLOVER_CRON: z.string().default('0 0 * * *'),
  BUDGET_ROLLOVER_BATCH_SIZE: z.coerce.number().int().positive().default(100),
});

export const idempotencyEnvSchema = z.object({
  IDEMPOTENCY_TTL_SECONDS: z.coerce.number().int().positive().default(86400),
  IDEMPOTENCY_CLEANUP_CRON: z.string().default('0 3 * * *'),
});

export const priceOracleEnvSchema = z.object({
  PRICE_ORACLE_URL: z.string().default('https://api.stellar.expert'),
  PRICE_ORACLE_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
});

export const shutdownEnvSchema = z.object({
  SHUTDOWN_GRACE_PERIOD_MS: z.coerce.number().int().positive().default(30000),
});

export const walletReconciliationEnvSchema = z.object({
  WALLET_RECONCILIATION_CRON: z.string().default('*/15 * * * *'),
  WALLET_RECONCILIATION_BATCH_SIZE: z.coerce.number().int().positive().default(50),
  WALLET_RECONCILIATION_DRIFT_THRESHOLD: z.coerce.number().default(0.0000001),
});

export const webhookEnvSchema = z.object({
  WEBHOOK_MAX_RETRIES: z.coerce.number().int().positive().default(10),
  WEBHOOK_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  WEBHOOK_CIRCUIT_THRESHOLD: z.coerce.number().int().positive().default(5),
  WEBHOOK_CIRCUIT_RESET_MS: z.coerce.number().int().positive().default(60000),
});

/** Sentinel value used in tests to identify an insecure default encryption key. */
export const INSECURE_DEFAULT_ENCRYPTION_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

/** Combined environment schema for full validation. */
export const environmentSchema = appEnvSchema
  .merge(databaseEnvSchema)
  .merge(redisEnvSchema)
  .merge(authEnvSchema)
  .merge(stellarEnvSchema)
  .merge(storageEnvSchema)
  .merge(queueEnvSchema)
  .merge(throttleEnvSchema)
  .merge(rateLimitEnvSchema)
  .merge(metricsEnvSchema)
  .merge(encryptionEnvSchema);

/** Error class for environment validation failures. */
export class EnvironmentValidationError extends Error {
  constructor(
    message: string,
    public readonly issues: Array<{ path: string; message: string }>,
  ) {
    super(message);
    this.name = 'EnvironmentValidationError';
  }
}

/** Asserts the full environment is valid, throwing EnvironmentValidationError if not. */
export function assertValidEnvironment(env: NodeJS.ProcessEnv = process.env): void {
  const result = environmentSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new EnvironmentValidationError(
      `Invalid environment configuration:\n${issues.map((i) => `  - ${i.path}: ${i.message}`).join('\n')}`,
      issues,
    );
  }
}

/**
 * Validates a slice of the environment against a schema, throwing a readable
 * error that lists every failing variable. Returns the schema's OUTPUT type
 * (defaults applied, transforms resolved).
 */
export function validateEnv<T extends z.ZodTypeAny>(
  schema: T,
  env: NodeJS.ProcessEnv,
): z.infer<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}
