import { registerAs } from '@nestjs/config';
import { rateLimitEnvSchema, validateEnv } from './env.validation';

export type CredentialRateLimitConfig = {
  minuteWindowSeconds: number;
  dayWindowSeconds: number;
  perMinute: number;
  perDay: number;
};

export type SensitiveRouteLimit = {
  windowSeconds: number;
  maxRequests: number;
};

export type PublicRateLimitConfig = {
  windowSeconds: number;
  maxRequests: number;
  trustProxy: boolean;
  clientIdentifiers?: string[];
};

export type RateLimitConfig = {
  windowSeconds: number;
  maxRequests: number;
  credential: CredentialRateLimitConfig;
  public: PublicRateLimitConfig;
  sensitive: SensitiveRouteLimit;
};

/** Config for the Redis-backed sliding-window rate limiter guard. */
export const rateLimitConfig = registerAs('rateLimit', (): RateLimitConfig => {
  const env = validateEnv(rateLimitEnvSchema, process.env);
  return {
    windowSeconds: env.RATE_LIMIT_WINDOW_SECONDS,
    maxRequests: env.RATE_LIMIT_MAX_REQUESTS,
    credential: {
      minuteWindowSeconds: 60,
      dayWindowSeconds: 86400,
      perMinute: env.RATE_LIMIT_MAX_REQUESTS,
      perDay: env.RATE_LIMIT_MAX_REQUESTS * 1000,
    },
    public: {
      windowSeconds: env.RATE_LIMIT_WINDOW_SECONDS,
      maxRequests: env.RATE_LIMIT_MAX_REQUESTS,
      trustProxy: false,
    },
    sensitive: {
      windowSeconds: 60,
      maxRequests: 10,
    },
  };
});
