import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DelayedError, Job } from 'bullmq';
import { PermanentJobError } from '../../queues/queue-policy';
import { Queues } from '../../queues/queues.constants';
import { WebhookJobData, WebhookJobResult } from './types/webhook-job.types';
import { signWebhookPayload, WEBHOOK_SIGNATURE_VERSION } from './utils/signing';
import { PrismaService } from '../../database/prisma.service';
import { WorkerMetricsService } from '../../modules/metrics/worker-metrics.service';
import { WebhookAuditService } from './services/webhook-audit.service';
import { queueConfig, QueueConfig } from '../../config/queue.config';
import { scrubString } from '../../utils/log-scrubber.util';
import {
  WEBHOOK_DELIVERY_HEADER,
  WEBHOOK_EVENT_HEADER,
  WEBHOOK_EVENT_ID_HEADER,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_SIGNATURE_VERSION_HEADER,
  WEBHOOK_TIMESTAMP_HEADER,
} from '../../common/constants/headers';
import {
  WebhookDestinationClient,
  WebhookDestinationError,
  WebhookDestinationPolicy,
  WebhookDestinationResolutionError,
  WebhookResponse,
} from './webhook-destination.policy';
import { WebhookCircuitService } from './services/webhook-circuit.service';
import { EventBusService } from '../../events/event-bus.service';
import { DomainEventName } from '../../events/event-names';
import {
  classifyWebhookFailure,
  isRetryableWebhookStatus,
  WebhookFailureCategory,
} from './utils/failure-classification';
import { WebhookAttemptService } from './services/webhook-attempt.service';
import { WebhookDeadLetterService } from './services/webhook-dead-letter.service';
import { EncryptionService } from '../../common/encryption/encryption.service';
import { parseRetryAfter } from '../../utils/retry-after.util';

/**
 * BullMQ job processor for webhook event delivery with exponential backoff + jitter.
 * Implements the configured retry strategy:
 * - A bounded maximum number of attempts
 * - Exponential backoff with randomized jitter
 *   (prevents thundering herd against subscriber endpoints)
 * - Permanent 3xx/4xx errors stop immediately; 408, 429, 5xx and network errors retry
 * - Persistent delivery status tracking (PENDING → RETRYING → FAILED/DELIVERED)
 * - Fail-safe: retry failures never crash the master process
 *
 * Jitter is applied via a custom backoffStrategy configured on the BullMQ
 * queue registration (see webhook.module.ts). BullMQ reads the strategy from
 * queue.opts.settings.backoffStrategy at retry time.
 *
 * Processing latency and outcomes are recorded against the Prometheus registry
 * via `WorkerMetricsService` when available.
 */
import { OnModuleDestroy } from '@nestjs/common';

@Processor(Queues.Webhooks)
export class WebhooksProcessor extends WorkerHost implements OnModuleDestroy {
  private readonly logger = new Logger(WebhooksProcessor.name);
  private readonly config: QueueConfig;
  private readonly circuit?: WebhookCircuitService;
  private readonly eventBus?: EventBusService;

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.worker) {
      this.worker.on('failed', (job, err) => {
        this.logJobFailure(job, err);
      });
      this.worker.on('error', (err) => {
        this.logger.error(`Worker error: ${scrubString(err.message)}`);
      });
      this.worker.on('stalled', (jobId) => {
        this.logger.warn(`Job ${jobId} stalled`);
      });
    }
  }

  /**
   * Structured, redacted log of a failed delivery.
   *
   * The worker-level `failed` event fires for **every** attempt, so the record
   * states whether the retries were exhausted — in which case the job has been
   * dead-lettered by the queue failure listener — or the delivery will be
   * retried. The failure reason is scrubbed before it is logged, so a
   * downstream response, a signing secret or a credential can never reach the
   * log sink.
   */
  private logJobFailure(
    job: Job<WebhookJobData> | undefined,
    error: Error | undefined,
  ): void {
    const maxAttempts = job?.opts?.attempts ?? this.config.webhookDeliveryMaxAttempts;
    const attemptsMade = (job?.attemptsMade ?? 0) + 1;
    const terminal = attemptsMade >= maxAttempts;

    const record = {
      event: terminal ? 'webhook.delivery.dead-lettered' : 'webhook.delivery.failed',
      queue: Queues.Webhooks,
      jobId: job?.id ?? null,
      webhookId: job?.data?.webhookId ?? null,
      organizationId: job?.data?.organizationId ?? null,
      eventName: job?.data?.eventName ?? null,
      eventId: job?.data?.eventId ?? null,
      attemptsMade,
      maxAttempts,
      terminal,
      failedReason: error?.message ? scrubString(error.message) : 'unknown error',
      observedAt: new Date().toISOString(),
    };

    if (terminal) {
      this.logger.error(
        JSON.stringify(record),
        `Webhook ${record.webhookId} exhausted all retry attempts (${attemptsMade}/${maxAttempts}) and was dead-lettered`,
      );
      return;
    }

    this.logger.warn(
      JSON.stringify(record),
      `Webhook ${record.webhookId} delivery failed on attempt ${attemptsMade}/${maxAttempts}; it will be retried`,
    );
  }
  constructor(
    @Optional() @Inject(PrismaService) private readonly prisma?: PrismaService,
    @Optional() private readonly workerMetrics?: WorkerMetricsService,
    @Optional() private readonly webhookAudit?: WebhookAuditService,
    @Optional() @Inject(WebhookDestinationPolicy)
    private readonly destinationPolicy: WebhookDestinationClient = new WebhookDestinationPolicy(),
    @Optional() @Inject(WebhookCircuitService)
    compatibilityService?: WebhookCircuitService | EventBusService | ConfigService,
    @Optional() @Inject(ConfigService) private readonly configService?: ConfigService,
    @Optional() eventBusService?: EventBusService,
    @Optional() private readonly deliveryAttempts?: WebhookAttemptService,
    @Optional() private readonly encryptionService?: EncryptionService,
    @Optional() private readonly deadLetter?: WebhookDeadLetterService,
  ) {
    super();
    this.circuit = compatibilityService && 'beforeAttempt' in compatibilityService
      ? compatibilityService as WebhookCircuitService
      : undefined;
    this.eventBus = eventBusService ?? (compatibilityService && 'emit' in compatibilityService
      ? compatibilityService as EventBusService
      : undefined);
    const resolvedConfigService = this.configService ?? (compatibilityService && 'get' in compatibilityService
      ? compatibilityService as ConfigService
      : undefined);
    const resolvedConfig = resolvedConfigService?.get<QueueConfig>('queue') ?? queueConfig();
    const compatibilityConfig = resolvedConfig as QueueConfig & {
      maxAttempts?: number;
      backoffBaseDelayMs?: number;
      requestTimeoutMs?: number;
    };
    this.config = {
      ...resolvedConfig,
      webhookDeliveryMaxAttempts:
        resolvedConfig.webhookDeliveryMaxAttempts ?? compatibilityConfig.maxAttempts ?? 5,
      webhookRetryDelayMs:
        resolvedConfig.webhookRetryDelayMs ?? compatibilityConfig.backoffBaseDelayMs ?? 2_000,
      webhookHttpTimeoutMs:
        resolvedConfig.webhookHttpTimeoutMs ?? compatibilityConfig.requestTimeoutMs ?? 5_000,
    };
  }

  /**
   * Audit entry for a delivery that will not be retried again: an unrecoverable
   * 4xx or the final attempt. `WebhookAuditService` swallows its own failures, so
   * this can never mask the original delivery error.
   */
  private async auditTerminalFailure(
    job: Job<WebhookJobData>,
    failedReason: string,
    responseStatus?: number,
    endpoint = job.data.url,
    failure?: { category?: string; code?: string; circuitStatus?: string },
  ): Promise<void> {
    if (this.eventBus) {
      const deliveryPayload = {
        webhookId: job.data.webhookId,
        organizationId: job.data.organizationId,
        url: endpoint,
        eventName: job.data.eventName,
        eventId: job.data.eventId,
        attemptsMade: job.attemptsMade + 1,
        failedReason,
        ...(responseStatus === undefined ? {} : { responseStatus }),
        ...(failure?.category ? { failureCategory: failure.category } : {}),
        ...(failure?.code ? { failureCode: failure.code } : {}),
        ...(failure?.circuitStatus ? { circuitStatus: failure.circuitStatus } : {}),
      };
      await this.eventBus.emit(
        DomainEventName.WebhookDeliveryFailed,
        deliveryPayload as never,
        { organizationId: job.data.organizationId, aggregateType: 'webhook', aggregateId: job.data.webhookId, persist: false },
      );
      await this.eventBus.emit(
        DomainEventName.WebhookPermanentlyFailed as never,
        deliveryPayload as never,
        { organizationId: job.data.organizationId, aggregateType: 'webhook', aggregateId: job.data.webhookId, persist: false },
      );
    }
    if (!this.webhookAudit) return;
    try {
      await this.webhookAudit.recordTerminalFailure({
        webhookId: job.data.webhookId,
        organizationId: job.data.organizationId,
        url: endpoint,
        eventName: job.data.eventName,
        eventId: job.data.eventId,
        attemptsMade: job.attemptsMade + 1,
        failedReason,
        responseStatus,
      });
    } catch (error) {
      // Never let compliance bookkeeping mask the original delivery failure.
      this.logger.warn(
        `Could not audit webhook ${job.data.webhookId} failure: ${(error as Error).message}`,
      );
    }
  }

  private async resolveSubscription(
    webhookId: string,
    organizationId: string,
  ): Promise<{ secret: string; url: string }> {
    const client = this.prisma?.workerClient ?? this.prisma;
    if (!client) throw new PermanentJobError('Webhook signing secret is unavailable');
    const webhook = await client.webhook.findFirst({
      where: { id: webhookId, organizationId },
      select: { secret: true, url: true, enabled: true },
    });
    if (!webhook?.secret) throw new PermanentJobError('Webhook signing secret is unavailable');
    let secret = webhook.secret;
    if (this.encryptionService?.isEncrypted(secret)) {
      try {
        secret = this.encryptionService.decrypt(secret);
      } catch {
        throw new PermanentJobError('Webhook signing secret is invalid or corrupted');
      }
    }
    return { secret, url: webhook.url };
  }

  async process(job: Job<WebhookJobData>): Promise<WebhookJobResult> {
    if (this.circuit?.enabled) {
      const decision = await this.circuit.beforeAttempt(job.data.webhookId);
      if (!decision.allowed) {
        const retryAt = decision.retryAt ?? new Date(Date.now() + this.circuit.cooldownMs);
        await this.persistState({
          webhookId: job.data.webhookId,
          organizationId: job.data.organizationId,
          eventName: job.data.eventName,
          eventId: job.data.eventId,
          payload: job.data.payload,
          status: 'RETRYING',
          attempts: job.attemptsMade,
          lastError: 'Webhook circuit is open; the delivery was deferred',
          failureCategory: WebhookFailureCategory.CircuitOpen,
          failureCode: 'CIRCUIT_OPEN',
          nextRetryAt: retryAt,
        });
        const delayedJob = job as Job<WebhookJobData> & { moveToDelayed?: (timestamp: number, token?: string) => Promise<unknown> };
        if (delayedJob.moveToDelayed) {
          try {
            await delayedJob.moveToDelayed(retryAt.getTime(), job.token);
            throw new DelayedError();
          } catch (error) {
            if (error instanceof DelayedError) throw error;
            throw new Error(`Webhook circuit is open until ${retryAt.toISOString()}`);
          }
        }
        throw new Error(`Webhook circuit is open until ${retryAt.toISOString()}`);
      }
    }
    const jobName = job.name ?? 'webhook-delivery';

    const execute = async (): Promise<WebhookJobResult> => {
      const { webhookId, organizationId, eventName, payload, eventId, metadata } = job.data;
      const requestTrace = metadata?.requestId ? ` requestId=${metadata.requestId}` : '';
      const maxAttempts = job.opts?.attempts ?? this.config.webhookDeliveryMaxAttempts;
      this.logger.debug(
        `Processing webhook ${webhookId} event ${eventName} attempt ${job.attemptsMade + 1}/${maxAttempts}${requestTrace}`,
      );

      let responseStatus: number | undefined;
      let errorMessage: string | undefined;
      let endpoint = job.data.url;
      let response: WebhookResponse | undefined;
      const attemptStartedAt = Date.now();
      let attemptRecorded = false;
      try {
        const body = Buffer.from(JSON.stringify(payload), 'utf8');
        const timestamp = Math.floor(Date.now() / 1000).toString();
        const subscription = await this.resolveSubscription(webhookId, organizationId);
        endpoint = subscription.url;
        const signature = signWebhookPayload(subscription.secret, timestamp, body);

        response = await this.destinationPolicy.post(endpoint, {
          headers: {
            'content-type': 'application/json',
            [WEBHOOK_SIGNATURE_HEADER]: signature,
            [WEBHOOK_TIMESTAMP_HEADER]: timestamp,
            [WEBHOOK_EVENT_ID_HEADER]: eventId,
            [WEBHOOK_DELIVERY_HEADER]: eventId,
            [WEBHOOK_EVENT_HEADER]: eventName,
            [WEBHOOK_SIGNATURE_VERSION_HEADER]: WEBHOOK_SIGNATURE_VERSION,
            'user-agent': 'Astroid-Webhook-Bot/1.0',
          },
          body,
          timeoutMs: this.config.webhookHttpTimeoutMs,
          signal: AbortSignal.timeout(this.config.webhookHttpTimeoutMs),
        });

        // Capture responseStatus IMMEDIATELY after the response is received
        // This must be before any throw so it's available in catch block
        responseStatus = response.status;
        const succeeded = response.status >= 200 && response.status < 300;
        await this.recordAttempt({
          webhookId,
          organizationId,
          eventId,
          attemptNumber: job.attemptsMade + 1,
          status: succeeded ? 'SUCCEEDED' : 'FAILED',
          responseStatus,
          durationMs: Date.now() - attemptStartedAt,
          ...(succeeded
            ? {}
            : { errorCode: `HTTP_${response.status}`, errorMessage: `HTTP ${response.status}` }),
        });
        attemptRecorded = true;
        if (!succeeded) {
          const isRedirect = response.status >= 300 && response.status < 400;
          errorMessage = isRedirect ? 'Webhook endpoint redirects are not supported' : `HTTP ${response.status}`;
          // Only 408, 429 and 5xx are retryable. Every other 4xx (and any
          // redirect) is a permanent rejection: retrying cannot change it.
          const isNonTransient = isRedirect || !isRetryableWebhookStatus(response.status);
          this.logger.warn(`Webhook ${webhookId} responded ${response.status}${requestTrace}`);
          if (isNonTransient) {
            throw new PermanentJobError(errorMessage);
          }
          throw new Error(errorMessage);
        }
        this.logger.debug(`Webhook ${webhookId} delivered successfully${requestTrace}`);
        await this.circuit?.recordSuccess(webhookId, organizationId, endpoint);
      } catch (error) {
        // Handle PermanentJobError (non-transient 4xx, redirects, config errors) immediately
        if (error instanceof PermanentJobError) {
          if (!attemptRecorded) {
            attemptRecorded = true;
            const attemptClassification = classifyWebhookFailure(error, responseStatus);
            await this.recordAttempt({
              webhookId,
              organizationId,
              eventId,
              attemptNumber: job.attemptsMade + 1,
              status: 'FAILED',
              responseStatus,
              durationMs: Date.now() - attemptStartedAt,
              errorCode: attemptClassification.code,
              errorMessage: error.message,
            });
          }
          const failedReason = error.message;
          const classification = classifyWebhookFailure(error, responseStatus);
          await this.persistState({
            webhookId,
            organizationId,
            eventName,
            eventId,
            payload,
            status: 'DEAD_LETTER',
            attempts: job.attemptsMade + 1,
            lastError: failedReason,
            responseStatus,
            failureCategory: responseStatus === undefined ? WebhookFailureCategory.Permanent : classification.category,
            failureCode: responseStatus === undefined ? 'WEBHOOK_CONFIGURATION' : classification.code,
            lastAttemptAt: new Date(),
          });
          await this.auditTerminalFailure(job, failedReason, responseStatus, endpoint, {
            category: responseStatus === undefined ? WebhookFailureCategory.Permanent : classification.category,
            code: responseStatus === undefined ? 'WEBHOOK_CONFIGURATION' : classification.code,
            circuitStatus: 'CLOSED',
          });
          // A permanent rejection is never retried, so it is dead-lettered now.
          await this.deadLetter?.recordTerminalFailure(job, {
            failedReason,
            attemptsMade: job.attemptsMade + 1,
            responseStatus,
            failureCategory: responseStatus === undefined ? WebhookFailureCategory.Permanent : classification.category,
            failureCode: responseStatus === undefined ? 'WEBHOOK_CONFIGURATION' : classification.code,
          });
          throw error;
        }

        if (!attemptRecorded) {
          attemptRecorded = true;
          const attemptClassification = classifyWebhookFailure(error, responseStatus);
          await this.recordAttempt({
            webhookId,
            organizationId,
            eventId,
            attemptNumber: job.attemptsMade + 1,
            status: 'FAILED',
            responseStatus,
            durationMs: Date.now() - attemptStartedAt,
            errorCode: attemptClassification.code,
            errorMessage: error instanceof Error ? error.message : 'Webhook delivery failed',
          });
        }
        if (error instanceof WebhookDestinationError) {
          errorMessage = error.message;
          await this.persistState({
            webhookId,
            organizationId,
            eventName,
            eventId,
            payload,
            status: 'DEAD_LETTER',
            attempts: job.attemptsMade + 1,
            lastError: errorMessage,
            responseStatus,
            failureCategory: WebhookFailureCategory.Permanent,
            failureCode: 'DESTINATION_REJECTED',
            lastAttemptAt: new Date(),
          });
          await this.auditTerminalFailure(job, errorMessage);
          throw new PermanentJobError(errorMessage);
        }

        // Preserve HTTP status error messages using responseStatus when available
        if (error instanceof WebhookDestinationResolutionError) {
          errorMessage = error.message;
        } else if (responseStatus !== undefined && responseStatus >= 400) {
          // Use the actual HTTP status from the response
          errorMessage = `HTTP ${responseStatus}`;
        } else if (error instanceof Error && /^HTTP\s+\d{3}$/.test(error.message)) {
          // Fallback: preserve error messages that look like HTTP statuses
          errorMessage = error.message;
        } else {
          errorMessage = 'Webhook delivery failed';
        }
        const classification = classifyWebhookFailure(error, responseStatus);
        if (this.circuit?.enabled) {
          await this.circuit.recordFailure(
            webhookId,
            organizationId,
            { code: classification.code, category: classification.category, reason: errorMessage, responseStatus },
            endpoint,
          );
        }
        const isLastAttempt = job.attemptsMade >= maxAttempts - 1;
        this.logger.error(
          `Webhook ${webhookId} failed attempt ${job.attemptsMade + 1}/${maxAttempts}${requestTrace}`,
        );

        // Calculate next retry delay using Retry-After header if available
        let nextRetryDelayMs = this.config.webhookRetryDelayMs;
        if (!isLastAttempt && responseStatus === 429 && response?.headers) {
          const retryAfterValue = response.headers['retry-after'];
          if (retryAfterValue) {
            const parsedDelay = parseRetryAfter(retryAfterValue, this.config.webhookRetryDelayMs * 10);
            if (parsedDelay !== null) {
              nextRetryDelayMs = parsedDelay;
              this.logger.log(`Webhook ${webhookId} using Retry-After header: ${nextRetryDelayMs}ms`);
            }
          }
        }

        await this.persistState({
          webhookId,
          organizationId,
          eventName,
          eventId,
          payload,
          status: isLastAttempt ? 'DEAD_LETTER' : 'RETRYING',
          attempts: job.attemptsMade + 1,
          lastError: errorMessage,
          responseStatus,
          failureCategory: classification.category,
          failureCode: classification.code,
          lastAttemptAt: new Date(),
          ...(isLastAttempt
            ? {}
            : { nextRetryAt: new Date(Date.now() + nextRetryDelayMs) }),
        });
        if (isLastAttempt) {
          this.logger.error(`Webhook ${webhookId} exhausted all retry attempts${requestTrace}`);
          // Retries are exhausted: the delivery is dead-lettered by the queue
          // failure listener, so record it permanently in the audit trail.
          const classification = classifyWebhookFailure(error, responseStatus);
          await this.auditTerminalFailure(job, errorMessage ?? 'unknown error', responseStatus, endpoint, {
            category: classification.category,
            code: classification.code,
            circuitStatus: 'CLOSED',
          });
          // The worker owns the dead-letter entry for an exhausted delivery, so
          // the record carries the attempt history even after job retention ends.
          await this.deadLetter?.recordTerminalFailure(job, {
            failedReason: errorMessage ?? 'unknown error',
            attemptsMade: job.attemptsMade + 1,
            responseStatus,
            failureCategory: classification.category,
            failureCode: classification.code,
          });
        }
        // Re-throw preserving the original error message for HTTP statuses
        throw new Error(errorMessage);
      }

      await this.persistState({
        webhookId,
        organizationId,
        eventName,
        eventId,
        payload,
        status: 'DELIVERED',
        attempts: job.attemptsMade + 1,
        responseStatus,
      });
      return { success: true, statusCode: responseStatus };
    };

    if (this.workerMetrics) {
      return this.workerMetrics.instrumentJob(Queues.Webhooks, jobName, execute);
    }
    return execute();
  }

  /** Appends the attempt row; never lets bookkeeping mask the delivery result. */
  private async recordAttempt(
    attempt: Parameters<WebhookAttemptService['record']>[0],
  ): Promise<void> {
    if (!this.deliveryAttempts) return;
    try {
      await this.deliveryAttempts.record(attempt);
    } catch (error) {
      this.logger.warn(
        `Could not record webhook delivery attempt: ${scrubString((error as Error).message)}`,
      );
    }
  }

  private async persistState(data: {
    webhookId: string;
    organizationId: string;
    eventName: string;
    eventId: string;
    payload: unknown;
    status: 'PENDING' | 'RETRYING' | 'DEAD_LETTER' | 'FAILED' | 'DELIVERED';
    attempts: number;
    lastError?: string;
    responseStatus?: number;
    failureCategory?: string;
    failureCode?: string;
    lastAttemptAt?: Date;
    nextRetryAt?: Date;
  }): Promise<void> {
    if (!this.prisma) return;
    try {
      // Persist through the dedicated worker client so background writes are
      // never aborted by the API-oriented query timeouts (issue #76).
      const client = this.prisma.workerClient ?? this.prisma;
      const prismaAny = client as unknown as Record<string, unknown>;
      const delegate = prismaAny['webhookDelivery'] as
        | { upsert?: (args: unknown) => Promise<unknown> }
        | undefined;
      if (!delegate?.upsert) return;
      await delegate.upsert({
        where: { id: `${data.webhookId}-${data.eventId}` },
        create: {
          id: `${data.webhookId}-${data.eventId}`,
          webhookId: data.webhookId,
          organizationId: data.organizationId,
          eventName: data.eventName,
          eventId: data.eventId,
          payload: data.payload ?? {},
          status: data.status,
          attempts: data.attempts,
          lastError: data.lastError ?? null,
          responseStatus: data.responseStatus ?? null,
          failureCategory: data.failureCategory ?? null,
          failureCode: data.failureCode ?? null,
          lastAttemptAt: data.lastAttemptAt ?? new Date(),
          nextRetryAt: data.nextRetryAt ?? null,
        },
        update: {
          status: data.status,
          attempts: data.attempts,
          lastError: data.lastError ?? null,
          responseStatus: data.responseStatus ?? null,
          failureCategory: data.failureCategory ?? null,
          failureCode: data.failureCode ?? null,
          lastAttemptAt: data.lastAttemptAt ?? new Date(),
          nextRetryAt: data.nextRetryAt ?? null,
        },
      } as unknown);
    } catch (err) {
      this.logger.warn(`Failed to persist webhook state for ${data.webhookId}: ${(err as Error).message}`);
    }
  }
}
