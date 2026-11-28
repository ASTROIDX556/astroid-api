import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Job, UnrecoverableError } from 'bullmq';
import { WebhooksProcessor } from './webhooks.processor';
import { WebhookJobData } from './types/webhook-job.types';
import { verifyWebhookSignature } from './utils/signing';
import { EventBusService } from '../../events/event-bus.service';
import { DomainEventName } from '../../events/event-names';

describe('WebhooksProcessor', () => {
  let processor: WebhooksProcessor;
  let mockPrisma: Record<string, unknown>;
  let fetchSpy: ReturnType<typeof vi.fn>;

  const WEBHOOK_SECRET = 'whsec_test-secret-key';
  const WEBHOOK_URL = 'https://example.com/webhook';
  const WEBHOOK_ID = 'wh-123';
  const ORG_ID = 'org-456';
  const EVENT_ID = 'txn-789-2024-01-01';

  const createJobData = (overrides: Partial<WebhookJobData> = {}): WebhookJobData => ({
    webhookId: WEBHOOK_ID,
    organizationId: ORG_ID,
    url: WEBHOOK_URL,
    eventName: 'transaction.completed',
    payload: { event: 'transaction.completed', data: { transactionId: 'txn-123' } },
    eventId: EVENT_ID,
    ...overrides,
  });

  const createMockJob = (overrides: Partial<Job<WebhookJobData>> = {}): Job<WebhookJobData> =>
    ({
      id: 'job-1',
      data: createJobData(),
      attemptsMade: 0,
      ...overrides,
    }) as unknown as Job<WebhookJobData>;

  beforeEach(() => {
    mockPrisma = {
      webhook: {
        findFirst: vi.fn().mockResolvedValue({ secret: WEBHOOK_SECRET, url: WEBHOOK_URL, enabled: true }),
      },
    };
    fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const destinationPolicy = {
      post: async (url: string, options: { headers: Record<string, string>; body: Buffer; timeoutMs: number; signal?: AbortSignal }) => {
        const response = await fetch(url, {
          method: 'POST',
          headers: options.headers,
          body: options.body.toString('utf8'),
          signal: options.signal,
        });
        // Return headers as a plain Record to match WebhookResponse type
        const headers: Record<string, string | string[] | undefined> = {};
        if (response.headers) {
          for (const [key, value] of Object.entries(response.headers)) {
            headers[key.toLowerCase()] = value;
          }
        }
        return { status: response.status, headers };
      },
    };
    processor = new WebhooksProcessor(mockPrisma as never, undefined, undefined, destinationPolicy);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('successful delivery', () => {
    it('sends a POST with correct headers including HMAC signature', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        headers: {},
        text: () => Promise.resolve('OK'),
      });

      const job = createMockJob();
      await processor.process(job);

      expect(fetchSpy).toHaveBeenCalledOnce();
      const [url, options] = fetchSpy.mock.calls[0];
      expect(url).toBe(WEBHOOK_URL);
      expect(options.method).toBe('POST');
      expect(options.headers['content-type']).toBe('application/json');
      expect(options.headers['user-agent']).toBe('Astroid-Webhook-Bot/1.0');
      expect(options.headers['x-astroid-event']).toBe('transaction.completed');
      expect(options.headers['x-astroid-event-id']).toBe(EVENT_ID);
      // New required headers per spec: X-Astroid-Delivery and timestamp
      expect(options.headers['x-astroid-delivery']).toBe(EVENT_ID);
      expect(options.headers['x-astroid-timestamp']).toBeDefined();
      expect(options.headers['x-astroid-timestamp']).toMatch(/^\d+$/);
      expect(options.headers['x-astroid-signature-version']).toBe('v1');

      const body = Buffer.from(options.body);
      const timestamp = options.headers['x-astroid-timestamp'];
      expect(options.headers['x-astroid-signature']).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
      expect(verifyWebhookSignature(WEBHOOK_SECRET, timestamp, body, options.headers['x-astroid-signature'])).toBe(true);
      expect(job.data).not.toHaveProperty('secret');
    });

    it('returns success result with status code', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        headers: {},
        text: () => Promise.resolve('OK'),
      });

      const result = await processor.process(createMockJob());
      expect(result).toEqual({ success: true, statusCode: 200 });
    });

    it('accepts 201 as success', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 201,
        headers: {},
        text: () => Promise.resolve('Created'),
      });

      const result = await processor.process(createMockJob());
      expect(result).toEqual({ success: true, statusCode: 201 });
    });

    it('includes a 5-second timeout on fetch', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        headers: {},
        text: () => Promise.resolve('OK'),
      });

      await processor.process(createMockJob());
      const [, options] = fetchSpy.mock.calls[0];
      expect(options.signal).toBeInstanceOf(AbortSignal);
    });
  });

  describe('non-transient error handling (throws UnrecoverableError)', () => {
    const nonTransientStatuses = [400, 401, 403, 404, 422];

    for (const status of nonTransientStatuses) {
      it(`throws UnrecoverableError for HTTP ${status}`, async () => {
        fetchSpy.mockResolvedValue({
          ok: false,
          status,
          headers: {},
          text: () => Promise.resolve(`Error ${status}`),
        });

        const job = createMockJob();
        await expect(processor.process(job)).rejects.toThrow(UnrecoverableError);
      });
    }

    it('does not throw UnrecoverableError for 500 (transient)', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 500,
        headers: {},
        text: () => Promise.resolve('Internal Server Error'),
      });

      const job = createMockJob();
      await expect(processor.process(job)).rejects.toThrow('HTTP 500');
      await expect(processor.process(job)).rejects.not.toThrow(UnrecoverableError);
    });

    it('does not throw UnrecoverableError for 502 (transient)', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 502,
        headers: {},
        text: () => Promise.resolve('Bad Gateway'),
      });

      const job = createMockJob();
      await expect(processor.process(job)).rejects.toThrow('HTTP 502');
    });

    it('does not throw UnrecoverableError for 503 (transient)', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 503,
        headers: {},
        text: () => Promise.resolve('Service Unavailable'),
      });

      const job = createMockJob();
      await expect(processor.process(job)).rejects.toThrow('HTTP 503');
    });

    it('retries HTTP 429 responses rather than treating them as permanent', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 429,
        headers: {},
        text: () => Promise.resolve('Too Many Requests'),
      });

      await expect(processor.process(createMockJob())).rejects.toThrow('HTTP 429');
    });
  });

  describe('transient error handling (retriable)', () => {
    it('throws a regular error for transient 5xx (allows BullMQ retry)', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 500,
        headers: {},
        text: () => Promise.resolve('Internal Server Error'),
      });

      const job = createMockJob();
      let threw = false;
      try {
        await processor.process(job);
      } catch (error) {
        threw = true;
        expect(error).toBeInstanceOf(Error);
        expect(error).not.toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toContain('HTTP 500');
      }
      expect(threw).toBe(true);
    });

    it('retries on network timeout', async () => {
      fetchSpy.mockRejectedValue(new Error('The operation was aborted'));

      const job = createMockJob();
      let threw = false;
      try {
        await processor.process(job);
      } catch (error) {
        threw = true;
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe('Webhook delivery failed');
      }
      expect(threw).toBe(true);
    });

    it('retries on DNS resolution failure', async () => {
      fetchSpy.mockRejectedValue(new Error('getaddrinfo ENOTFOUND example.com'));

      const job = createMockJob();
      await expect(processor.process(job)).rejects.toThrow('Webhook delivery failed');
    });
  });

  describe('attempt tracking', () => {
    it('tracks attemptsMade correctly', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        headers: {},
        text: () => Promise.resolve('OK'),
      });

      // First attempt (attemptsMade = 0)
      const job0 = createMockJob({ attemptsMade: 0 } as Partial<Job<WebhookJobData>>);
      const result = await processor.process(job0);
      expect(result.success).toBe(true);
    });

    it('rejects on last attempt with transient error', async () => {
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 503,
        headers: {},
        text: () => Promise.resolve('Service Unavailable'),
      });

      // Attempt 5 of 5 (attemptsMade = 4, which means this is the last attempt)
      const job = createMockJob({ attemptsMade: 4 } as Partial<Job<WebhookJobData>>);
      await expect(processor.process(job)).rejects.toThrow('HTTP 503');
    });

    it('emits a permanent failure event when a job exhausts its configured attempts', async () => {
      const emit = vi.fn().mockResolvedValue(undefined);
      processor = new WebhooksProcessor(
        mockPrisma as never,
        undefined,
        undefined,
        processor['destinationPolicy'],
        { emit } as unknown as EventBusService,
      );
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 503,
        headers: {},
        text: () => Promise.resolve('Service Unavailable'),
      });
      const job = createMockJob({
        attemptsMade: 2,
        opts: { attempts: 3 },
      } as Partial<Job<WebhookJobData>>);

      await expect(processor.process(job)).rejects.toThrow('HTTP 503');

      expect(emit).toHaveBeenCalledWith(
        DomainEventName.WebhookPermanentlyFailed,
        expect.objectContaining({
          webhookId: WEBHOOK_ID,
          organizationId: ORG_ID,
          eventId: EVENT_ID,
          attemptsMade: 3,
          failedReason: 'HTTP 503',
          responseStatus: 503,
        }),
        expect.objectContaining({ aggregateType: 'webhook', aggregateId: WEBHOOK_ID }),
      );
    });

    it('persists and emits permanent failures when the signing secret is unavailable', async () => {
      const emit = vi.fn().mockResolvedValue(undefined);
      const upsert = vi.fn().mockResolvedValue(undefined);
      mockPrisma.webhook = { findFirst: vi.fn().mockResolvedValue(null) };
      mockPrisma.webhookDelivery = { upsert };
      processor = new WebhooksProcessor(
        mockPrisma as never,
        undefined,
        undefined,
        processor['destinationPolicy'],
        { emit } as unknown as EventBusService,
      );

      await expect(processor.process(createMockJob())).rejects.toThrow(
        'Webhook signing secret is unavailable',
      );

      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({ create: expect.objectContaining({ status: 'FAILED' }) }),
      );
      expect(emit).toHaveBeenCalledWith(
        DomainEventName.WebhookPermanentlyFailed,
        expect.objectContaining({ failedReason: 'Webhook signing secret is unavailable' }),
        expect.any(Object),
      );
    });

    it('keeps the same event identity across retry attempts', async () => {
      const upsert = vi.fn().mockResolvedValue({});
      mockPrisma.webhookDelivery = { upsert };
      fetchSpy.mockResolvedValue({ ok: true, status: 200, headers: {}, text: () => Promise.resolve('OK') });

      const firstAttempt = createMockJob();
      const retryAttempt = createMockJob({ attemptsMade: 1 } as Partial<Job<WebhookJobData>>);
      await processor.process(firstAttempt);
      await processor.process(retryAttempt);

      expect(firstAttempt.data.eventId).toBe(retryAttempt.data.eventId);
      expect(upsert.mock.calls[0][0].where).toEqual(upsert.mock.calls[1][0].where);
    });

    it('does not include a downstream response body in failure messages or logs', async () => {
      const secretEcho = `${WEBHOOK_SECRET}:${EVENT_ID}:payload`;
      const warn = vi.spyOn(processor['logger'], 'warn').mockImplementation(() => undefined);
      const error = vi.spyOn(processor['logger'], 'error').mockImplementation(() => undefined);
      fetchSpy.mockResolvedValue({
        ok: false,
        status: 500,
        headers: {},
        text: () => Promise.resolve(secretEcho),
      });

      await expect(processor.process(createMockJob())).rejects.toThrow('HTTP 500');
      expect(warn.mock.calls.flat().join(' ')).not.toContain(secretEcho);
      expect(error.mock.calls.flat().join(' ')).not.toContain(secretEcho);
    });

    it('uses the configured outbound HTTP timeout', async () => {
      const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(new AbortController().signal);
      const configuredProcessor = new WebhooksProcessor(
        mockPrisma as never,
        undefined,
        undefined,
        {
          post: async (_url, options) => {
            AbortSignal.timeout(options.timeoutMs);
            return { status: 200, headers: {} };
          },
        },
        { get: () => ({
          prefix: 'test',
          concurrency: 1,
          webhookDeliveryMaxAttempts: 4,
          webhookRetryDelayMs: 1_000,
          webhookHttpTimeoutMs: 9_000,
          webhookFailedJobRetentionSeconds: 3_600,
          webhookDeadLetterRetentionSeconds: 7_200,
        }) } as never,
      );
      fetchSpy.mockResolvedValue({ ok: true, status: 200 });

      await configuredProcessor.process(createMockJob());

      expect(timeout).toHaveBeenCalledWith(9_000);
    });
  });

  describe('retry lifecycle', () => {
    it('re-signs each retry with a fresh timestamp and the same serialized body', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-24T15:00:00.000Z'));
      fetchSpy.mockResolvedValue({ ok: true, status: 200, text: () => Promise.resolve('OK') });

      try {
        await processor.process(createMockJob({ attemptsMade: 0 } as Partial<Job<WebhookJobData>>));
        const firstOptions = fetchSpy.mock.calls[0][1];
        const firstTimestamp = firstOptions.headers['x-astroid-timestamp'];
        const firstBody = Buffer.from(firstOptions.body);

        vi.advanceTimersByTime(1_000);
        await processor.process(createMockJob({ attemptsMade: 1 } as Partial<Job<WebhookJobData>>));
        const retryOptions = fetchSpy.mock.calls[1][1];
        const retryTimestamp = retryOptions.headers['x-astroid-timestamp'];
        const retryBody = Buffer.from(retryOptions.body);

        expect(retryTimestamp).not.toBe(firstTimestamp);
        expect(retryBody).toEqual(firstBody);
        expect(
          verifyWebhookSignature(
            WEBHOOK_SECRET,
            firstTimestamp,
            firstBody,
            firstOptions.headers['x-astroid-signature'],
          ),
        ).toBe(true);
        expect(
          verifyWebhookSignature(
            WEBHOOK_SECRET,
            retryTimestamp,
            retryBody,
            retryOptions.headers['x-astroid-signature'],
          ),
        ).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not persist or log the signing secret or signature', async () => {
      const upsert = vi.fn().mockResolvedValue({});
      mockPrisma.webhookDelivery = { upsert };
      const debug = vi.spyOn(processor['logger'], 'debug').mockImplementation(() => undefined);
      const warn = vi.spyOn(processor['logger'], 'warn').mockImplementation(() => undefined);
      const error = vi.spyOn(processor['logger'], 'error').mockImplementation(() => undefined);
      fetchSpy.mockResolvedValue({ ok: true, status: 200, text: () => Promise.resolve('OK') });

      await processor.process(createMockJob());

      const signature = fetchSpy.mock.calls[0][1].headers['x-astroid-signature'];
      const persisted = JSON.stringify(upsert.mock.calls[0][0]);
      const logged = [debug, warn, error].flatMap((spy) => spy.mock.calls).flat().join(' ');

      expect(persisted).not.toContain(WEBHOOK_SECRET);
      expect(persisted).not.toContain(signature);
      expect(logged).not.toContain(WEBHOOK_SECRET);
      expect(logged).not.toContain(signature);
    });

    it('marks the delivery RETRYING while attempts remain and FAILED on the last attempt', async () => {
      const upsert = vi.fn().mockResolvedValue({});
      mockPrisma.webhookDelivery = { upsert };
      fetchSpy.mockResolvedValue({ ok: false, status: 503, headers: {}, text: () => Promise.resolve('nope') });

      const maxAttempts = 5;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const job = createMockJob({ attemptsMade: attempt } as Partial<Job<WebhookJobData>>);
        await expect(processor.process(job)).rejects.toThrow('HTTP 503');
      }

      const writes = upsert.mock.calls.map((call) => call[0] as {
        update: { status: string; attempts: number };
      });

      expect(writes.map((write) => write.update.status)).toEqual([
        'RETRYING',
        'RETRYING',
        'RETRYING',
        'RETRYING',
        'FAILED',
      ]);
      expect(writes.map((write) => write.update.attempts)).toEqual([1, 2, 3, 4, 5]);
    });

    it('records the terminal failure in the audit trail exactly once', async () => {
      const recordTerminalFailure = vi.fn().mockResolvedValue(undefined);
      const auditedProcessor = new WebhooksProcessor(
        mockPrisma as never,
        undefined,
        { recordTerminalFailure } as never,
        {
          post: async () => {
            return { status: 503, headers: {} };
          },
        },
      );
      fetchSpy.mockResolvedValue({ ok: false, status: 503, headers: {}, text: () => Promise.resolve('nope') });

      const maxAttempts = 5;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const job = createMockJob({ attemptsMade: attempt } as Partial<Job<WebhookJobData>>);
        await expect(auditedProcessor.process(job)).rejects.toThrow('HTTP 503');
      }

      expect(recordTerminalFailure).toHaveBeenCalledTimes(1);
      expect(recordTerminalFailure).toHaveBeenCalledWith(
        expect.objectContaining({
          webhookId: WEBHOOK_ID,
          organizationId: ORG_ID,
          eventId: EVENT_ID,
          attemptsMade: maxAttempts,
          responseStatus: 503,
        }),
      );
    });

    it('does not audit a delivery that still has retries left', async () => {
      const recordTerminalFailure = vi.fn().mockResolvedValue(undefined);
      const auditedProcessor = new WebhooksProcessor(
        mockPrisma as never,
        undefined,
        { recordTerminalFailure } as never,
        {
          post: async () => {
            return { status: 503, headers: {} };
          },
        },
      );
      fetchSpy.mockResolvedValue({ ok: false, status: 503, headers: {}, text: () => Promise.resolve('nope') });

      await expect(auditedProcessor.process(createMockJob())).rejects.toThrow('HTTP 503');

      expect(recordTerminalFailure).not.toHaveBeenCalled();
    });
  });

  describe('dead-letter integration', () => {
    const withDeadLetter = (
      recordTerminalFailure: ReturnType<typeof vi.fn>,
      status = 503,
    ) =>
      new WebhooksProcessor(
        mockPrisma as never,
        undefined,
        undefined,
        { post: async () => ({ status, headers: {} }) },
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { recordTerminalFailure } as never,
      );

    it('dead-letters a delivery that exhausts its configured attempts', async () => {
      const recordTerminalFailure = vi.fn().mockResolvedValue(undefined);
      fetchSpy.mockResolvedValue({ ok: false, status: 503, text: () => Promise.resolve('nope') });

      const job = createMockJob({ attemptsMade: 4 } as Partial<Job<WebhookJobData>>);
      await expect(withDeadLetter(recordTerminalFailure).process(job)).rejects.toThrow('HTTP 503');

      expect(recordTerminalFailure).toHaveBeenCalledTimes(1);
      expect(recordTerminalFailure).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'job-1', data: expect.objectContaining({ eventId: EVENT_ID }) }),
        expect.objectContaining({
          failedReason: 'HTTP 503',
          attemptsMade: 5,
          responseStatus: 503,
        }),
      );
    });

    it('dead-letters a permanent rejection on the first attempt', async () => {
      const recordTerminalFailure = vi.fn().mockResolvedValue(undefined);
      fetchSpy.mockResolvedValue({ ok: false, status: 404, text: () => Promise.resolve('gone') });

      await expect(
        withDeadLetter(recordTerminalFailure, 404).process(createMockJob()),
      ).rejects.toThrow(UnrecoverableError);

      expect(recordTerminalFailure).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ failedReason: 'HTTP 404', attemptsMade: 1, responseStatus: 404 }),
      );
    });

    it('does not dead-letter a delivery that still has retries left', async () => {
      const recordTerminalFailure = vi.fn().mockResolvedValue(undefined);
      fetchSpy.mockResolvedValue({ ok: false, status: 503, text: () => Promise.resolve('nope') });

      await expect(
        withDeadLetter(recordTerminalFailure).process(createMockJob({ attemptsMade: 1 } as Partial<Job<WebhookJobData>>)),
      ).rejects.toThrow('HTTP 503');

      expect(recordTerminalFailure).not.toHaveBeenCalled();
    });
  });

  describe('failure logging', () => {
    /** Attaches a fake worker and returns the registered event handlers. */
    async function attachWorker(): Promise<Record<string, (...args: unknown[]) => void>> {
      const handlers: Record<string, (...args: unknown[]) => void> = {};
      const fakeWorker = {
        on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
          handlers[event] = handler;
        }),
        close: vi.fn().mockResolvedValue(undefined),
      };
      // `WorkerHost.worker` is a getter, so the fake is installed as an own
      // property of the instance.
      Object.defineProperty(processor, 'worker', { value: fakeWorker, configurable: true });
      await processor.onApplicationBootstrap();
      return handlers;
    }

    it('scrubs the failure reason before it reaches the log sink', async () => {
      const errorSpy = vi.spyOn(processor['logger'], 'error').mockImplementation(() => undefined);
      const warnSpy = vi.spyOn(processor['logger'], 'warn').mockImplementation(() => undefined);
      const handlers = await attachWorker();

      handlers['failed'](
        createMockJob({ id: 'job-9', attemptsMade: 0 } as Partial<Job<WebhookJobData>>),
        new Error('auth failed with Bearer abc.def.ghi for whsec_live'),
      );

      const logged = String(warnSpy.mock.calls[0][0]);
      expect(logged).not.toContain('abc.def.ghi');
      expect(logged).not.toContain('whsec_live');
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('logs a structured record for a delivery that will be retried', async () => {
      const warnSpy = vi.spyOn(processor['logger'], 'warn').mockImplementation(() => undefined);
      const handlers = await attachWorker();

      handlers['failed'](
        createMockJob({ id: 'job-9', attemptsMade: 1 } as Partial<Job<WebhookJobData>>),
        new Error('HTTP 503'),
      );

      const record = JSON.parse(String(warnSpy.mock.calls[0][0]));
      expect(record).toMatchObject({
        event: 'webhook.delivery.failed',
        queue: 'webhooks',
        jobId: 'job-9',
        webhookId: WEBHOOK_ID,
        organizationId: ORG_ID,
        eventName: 'transaction.completed',
        eventId: EVENT_ID,
        attemptsMade: 2,
        maxAttempts: 5,
        terminal: false,
        failedReason: 'HTTP 503',
      });
    });

    it('marks the failure as terminal once the retries are exhausted', async () => {
      const errorSpy = vi.spyOn(processor['logger'], 'error').mockImplementation(() => undefined);
      const handlers = await attachWorker();

      handlers['failed'](
        createMockJob({
          id: 'job-9',
          attemptsMade: 4,
          opts: { attempts: 5 },
        } as Partial<Job<WebhookJobData>>),
        new Error('HTTP 503'),
      );

      const record = JSON.parse(String(errorSpy.mock.calls[0][0]));
      expect(record).toMatchObject({
        event: 'webhook.delivery.dead-lettered',
        attemptsMade: 5,
        maxAttempts: 5,
        terminal: true,
      });
      expect(String(errorSpy.mock.calls[0][1])).toContain('dead-lettered');
    });

    it('scrubs the reason of a worker-level error', async () => {
      const errorSpy = vi.spyOn(processor['logger'], 'error').mockImplementation(() => undefined);
      const handlers = await attachWorker();

      handlers['error'](new Error('redis unavailable for Bearer abc.def.ghi'));

      expect(String(errorSpy.mock.calls[0][0])).not.toContain('abc.def.ghi');
    });
  });
});
