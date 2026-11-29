/** Custom HTTP headers used across the platform. */
export const REQUEST_ID_HEADER = 'x-request-id';
export const CORRELATION_ID_HEADER = 'x-correlation-id';
export const API_KEY_HEADER = 'x-api-key';
export const WEBHOOK_SIGNATURE_HEADER = 'x-astroid-signature';
export const WEBHOOK_TIMESTAMP_HEADER = 'x-astroid-timestamp';
export const WEBHOOK_EVENT_ID_HEADER = 'x-astroid-event-id';
export const WEBHOOK_DELIVERY_HEADER = 'x-astroid-delivery';
export const WEBHOOK_EVENT_HEADER = 'x-astroid-event';
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
export const IDEMPOTENCY_REPLAYED_HEADER = 'idempotency-replayed';
export const IDEMPOTENT_REPLAY_HEADER = 'idempotent-replay';

export const RATE_LIMIT_LIMIT_HEADER = 'x-ratelimit-limit';
export const RATE_LIMIT_REMAINING_HEADER = 'x-ratelimit-remaining';
export const RATE_LIMIT_RESET_HEADER = 'x-ratelimit-reset';
export const RETRY_AFTER_HEADER = 'retry-after';
