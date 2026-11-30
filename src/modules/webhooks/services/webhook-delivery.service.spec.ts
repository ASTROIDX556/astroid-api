import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { WebhookDeliveryService } from './webhook-delivery.service';
import { Queue } from 'bullmq';
import { WebhookJobData } from '../types/webhook-job.types';
import { DEFAULT_WEBHOOK_CONFIG } from '../../../config/webhook.config';
import { RequestContext } from '../../../common/context/request-context';
import { buildWebhookJobId } from '../../../queues/webhook.queue';

describe('WebhookDeliveryService', () => {
  let service: WebhookDeliveryService;
  let mockQueue: Queue<WebhookJobData>;

  const contextData = {
    identity: {
      requestId: '01557f94-416d-4ff3-9772-50b444cefdcf',
      correlationId: '01557f94-416d-4ff3-9772-50b444cefdcf',
      traceId: '01557f94-416d-4ff3-9772-50b444cefdcf',
      method: 'POST',
      path: '/webhooks',
      url: 'http://localhost/webhooks',
      ip: '127.0.0.1',
      userAgent: 'test',
      startedAt: Date.now(),
    },
    timings: {},
    data: {},
  };

  beforeEach(() => {
    mockQueue = {
      add: vi.fn().mockResolvedValue({ id: 'job-1' }),
    } as unknown as Queue<WebhookJobData>;
    const config = {
      getOrThrow: vi.fn().mockReturnValue(DEFAULT_WEBHOOK_CONFIG),
    } as unknown as ConfigService;
    service = new WebhookDeliveryService(mockQueue, config);
  });

  const createJobData = (overrides: Partial<WebhookJobData> = {}): WebhookJobData => ({
    webhookId: 'webhook-1',
    organizationId: 'org-1',
    url: 'https://example.com/webhook',
    eventName: 'transaction.created',
    payload: { id: 'txn-1' },
    eventId: 'event-1',
    ...overrides,
  });

  it('queues a webhook delivery job with correct configuration', async () => {
    const jobData = createJobData();
    await RequestContext.run(contextData, async () => {
      await service.queueDelivery(jobData);
    });

    expect(mockQueue.add).toHaveBeenCalledWith(
      'webhook-delivery',
      expect.objectContaining({
        ...jobData,
        metadata: {
          requestId: '01557f94-416d-4ff3-9772-50b444cefdcf',
          correlationId: '01557f94-416d-4ff3-9772-50b444cefdcf',
          traceId: '01557f94-416d-4ff3-9772-50b444cefdcf',
        },
      }),
      expect.objectContaining({
        attempts: 5,
        backoff: {
          type: 'custom',
          delay: 2000,
        },
        removeOnComplete: { count: 1000 },
        removeOnFail: { age: 24 * 3600, count: 5_000 },
        group: 'webhook-endpoint:webhook-1',
      }),
    );
  });

  it('queues webhook with custom event name', async () => {
    const jobData = createJobData({ eventName: 'payment.completed' });
    await service.queueDelivery(jobData);

    expect(mockQueue.add).toHaveBeenCalledWith(
      'webhook-delivery',
      expect.objectContaining({ ...jobData, metadata: expect.objectContaining({ requestId: expect.any(String) }) }),
      expect.any(Object),
    );
  });

  it('queues webhook with custom URL', async () => {
    const jobData = createJobData({ url: 'https://custom.example.com/hook' });
    await service.queueDelivery(jobData);

    expect(mockQueue.add).toHaveBeenCalledWith(
      'webhook-delivery',
      expect.objectContaining({ ...jobData, metadata: expect.objectContaining({ requestId: expect.any(String) }) }),
      expect.any(Object),
    );
  });

  it('queues webhook with custom payload', async () => {
    const customPayload = { transactionId: 'txn-123', amount: 100 };
    const jobData = createJobData({ payload: customPayload });
    await service.queueDelivery(jobData);

    expect(mockQueue.add).toHaveBeenCalledWith(
      'webhook-delivery',
      expect.objectContaining({ ...jobData, metadata: expect.objectContaining({ requestId: expect.any(String) }) }),
      expect.any(Object),
    );
  });

  it('throws error when queue add fails', async () => {
    const error = new Error('Redis connection failed');
    vi.mocked(mockQueue.add).mockRejectedValue(error);

    const jobData = createJobData();
    await expect(service.queueDelivery(jobData)).rejects.toThrow('Redis connection failed');
  });

  it('configures the custom backoff strategy with 2000ms base delay', async () => {
    const jobData = createJobData();
    await service.queueDelivery(jobData);

    const callArgs = vi.mocked(mockQueue.add).mock.calls[0];
    // The `custom` type is what makes BullMQ use the registered jittered and
    // capped backoff strategy.
    expect(callArgs?.[2]?.backoff).toEqual({
      type: 'custom',
      delay: 2000,
    });
  });

  it('configures 5 retry attempts', async () => {
    const jobData = createJobData();
    await service.queueDelivery(jobData);

    const callArgs = vi.mocked(mockQueue.add).mock.calls[0];
    expect(callArgs?.[2]?.attempts).toBe(5);
  });

  it('configures job removal after 1000 completed jobs', async () => {
    const jobData = createJobData();
    await service.queueDelivery(jobData);

    const callArgs = vi.mocked(mockQueue.add).mock.calls[0];
    expect(callArgs?.[2]?.removeOnComplete).toEqual({ count: 1000 });
  });

  it('configures failed job removal after 24 hours', async () => {
    const jobData = createJobData();
    await service.queueDelivery(jobData);

    const callArgs = vi.mocked(mockQueue.add).mock.calls[0];
    expect(callArgs?.[2]?.removeOnFail).toEqual({ age: 24 * 3600, count: 5_000 });
  });

  it('does not include the subscriber URL in queue logs', async () => {
    const logger = { debug: vi.fn(), error: vi.fn() };
    Object.assign(service, { logger });

    await service.queueDelivery(createJobData({ url: 'https://example.com/hook?token=secret-value' }));

    expect(logger.debug.mock.calls.flat().join(' ')).not.toContain('secret-value');
  });

  describe('delivery deduplication', () => {
    it('queues the job under a deterministic event + subscription id', async () => {
      await service.queueDelivery(createJobData());

      const callArgs = vi.mocked(mockQueue.add).mock.calls[0];
      expect(callArgs?.[2]?.jobId).toBe(buildWebhookJobId('event-1', 'webhook-1'));
    });

    it('reuses the id when the same event is dispatched again', async () => {
      await service.queueDelivery(createJobData());
      await service.queueDelivery(createJobData());

      const first = vi.mocked(mockQueue.add).mock.calls[0][2]?.jobId;
      const second = vi.mocked(mockQueue.add).mock.calls[1][2]?.jobId;
      expect(second).toBe(first);
    });

    it('uses a distinct id for a different event or a different subscription', async () => {
      await service.queueDelivery(createJobData({ eventId: 'event-1' }));
      await service.queueDelivery(createJobData({ eventId: 'event-2' }));
      await service.queueDelivery(createJobData({ eventId: 'event-1', webhookId: 'webhook-2' }));

      const ids = vi.mocked(mockQueue.add).mock.calls.map((call) => call[2]?.jobId);
      expect(new Set(ids).size).toBe(3);
    });

    it('does not open a second delivery when BullMQ already holds the id', async () => {
      // BullMQ returns the existing job for a duplicate id; the service must
      // still resolve without throwing and must not alter the payload shape.
      const existing = { id: buildWebhookJobId('event-1', 'webhook-1') };
      vi.mocked(mockQueue.add).mockResolvedValue(existing as never);

      await expect(service.queueDelivery(createJobData())).resolves.toBeUndefined();
      expect(mockQueue.add).toHaveBeenCalledTimes(1);
      expect(mockQueue.add).toHaveBeenCalledWith(
        'webhook-delivery',
        expect.objectContaining({ eventId: 'event-1', webhookId: 'webhook-1' }),
        expect.objectContaining({ jobId: existing.id }),
      );
    });
  });

  it('handles queueing multiple webhooks sequentially', async () => {
    const jobData1 = createJobData({ eventId: 'event-1' });
    const jobData2 = createJobData({ eventId: 'event-2' });
    const jobData3 = createJobData({ eventId: 'event-3' });

    await service.queueDelivery(jobData1);
    await service.queueDelivery(jobData2);
    await service.queueDelivery(jobData3);

    expect(mockQueue.add).toHaveBeenCalledTimes(3);
  });
});
