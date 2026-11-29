import { registerAs } from '@nestjs/config';
import { queueEnvSchema, throttleEnvSchema, validateEnv } from './env.validation';

export type QueueConfig = {
  prefix: string;
  concurrency: number;
  throttle: {
    authLimit: number;
    apiLimit: number;
    ttl: number;
  };
  webhookDeliveryMaxAttempts?: number;
  webhookRetryDelayMs?: number;
  webhookHttpTimeoutMs?: number;
  webhookFailedJobRetentionSeconds?: number;
  webhookDeadLetterRetentionSeconds?: number;
};

export const queueConfig = registerAs('queue', (): QueueConfig => {
  const queueEnv = validateEnv(queueEnvSchema, process.env);
  const throttleEnv = validateEnv(throttleEnvSchema, process.env);
  return {
    prefix: queueEnv.QUEUE_PREFIX,
    concurrency: queueEnv.QUEUE_CONCURRENCY,
    throttle: {
      authLimit: throttleEnv.THROTTLE_AUTH_LIMIT,
      apiLimit: throttleEnv.THROTTLE_API_LIMIT,
      ttl: throttleEnv.THROTTLE_TTL,
    },
  };
});
