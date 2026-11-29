/**
 * Sensitive field keys that must never appear in audit-logged payloads.
 * Scrubbed recursively from any object or nested structure.
 */
const SENSITIVE_FIELDS = new Set([
  'password',
  'passwordhash',
  'secret',
  'secretkey',
  'privatekey',
  'private_key',
  'refreshtoken',
  'refresh_token',
  'accesstoken',
  'access_token',
  'token',
  'apikey',
  'api_key',
  'hashedkey',
  'hashed_key',
  'webhooksecret',
  'webhook_secret',
  'hmacsecret',
  'hmac_secret',
  'x-api-key',
  'authorization',
  'signature',
  'clientsecret',
  'client_secret',
  'credentials',
]);

/** Sentinel value used to replace scrubbed secrets while preserving structure. */
export const REDACTED = '[REDACTED]';

/**
 * Recursively removes sensitive fields from audit payloads, replacing values
 * with `[REDACTED]` so the surrounding structure is preserved without leaking
 * passwords, private keys, secrets, or tokens.
 *
 * Preserves the object/array shape and returns primitives untouched.
 */
export function sanitizeAuditPayload<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeAuditPayload(item)) as unknown as T;
  }

  if (typeof data === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (SENSITIVE_FIELDS.has(key.toLowerCase())) {
        sanitized[key] = REDACTED;
      } else {
        sanitized[key] = sanitizeAuditPayload(value);
      }
    }
    return sanitized as T;
  }

  return data;
}

const REDACT_PATTERNS = [
  // Stellar secret seeds (S + 55 uppercase base32 chars)
  /\bS[A-Z2-7]{55}\b/g,
  // Bearer / basic auth credentials
  /Bearer\s+\S+/gi,
  /basic\s+[A-Za-z0-9+/]+=*/gi,
  // Credentials embedded in connection URLs
  /\/\/[^@\s]+@/g,
];

/** Scrubs sensitive string patterns (seeds, tokens, URLs with creds) in-place. */
export function redactSensitiveText(input: string): string {
  let result = input;
  for (const pattern of REDACT_PATTERNS) {
    result = result.replace(pattern, (match) => {
      if (/bearer\s+/i.test(match)) return 'Bearer [REDACTED]';
      if (/basic\s+/i.test(match)) return 'basic [REDACTED]';
      if (match.startsWith('//')) return '//<credentials>@';
      return REDACTED;
    });
  }
  return result;
}

/** Sanitizes an array of logger arguments, redacting secrets from strings. */
export function sanitizeLogArguments(args: unknown[]): unknown[] {
  return args.map((arg) => {
    if (typeof arg === 'string') return redactSensitiveText(arg);
    if (typeof arg === 'object' && arg !== null) return sanitizeAuditPayload(arg);
    return arg;
  });
}
