/**
 * Named BullMQ queues. Heavy or asynchronous work is enqueued by the domain
 * modules; workers in `@workers/*` consume them with retry and backoff.
 */
export const Queues = {
  /** Outbound notification deliveries (email, webhook, slack, discord). */
  Notifications: 'notifications',
  /** Webhook retry attempts with exponential backoff. */
  Webhooks: 'webhooks',
  /** Periodic Stellar balance + state synchronization. */
  StellarSync: 'stellar-sync',
  /** Analytics roll-ups and precomputed aggregates. */
  Analytics: 'analytics',
  /** Long-running exports and scheduled reports. */
  Reports: 'reports',
  /** Transactional outbox fan-out jobs. */
  OutboxEvents: 'outbox-events',
  /** Stellar fee-bump submission retries. */
  StellarFeeBump: 'stellar-fee-bump',
  /** Transaction execution pipeline. */
  Transactions: 'transactions',
  /** Asynchronous risk evaluation and scoring. */
  RiskAnalysis: 'risk-analysis',
  /** Dead-letter queue for terminal job failures across all workers. */
  DeadLetter: 'dead-letter',
  /** Audit logs cleanup job. */
  AuditCleanup: 'audit-cleanup',
  /** Audit log archival job. */
  AuditArchive: 'audit-archive',
  /** Idempotency records cleanup job. */
  IdempotencyCleanup: 'idempotency-cleanup',
  /** Approval expiry sweep job. */
  ApprovalSweep: 'approval-sweep',
  /** Budget rollover job. */
  BudgetRollover: 'budget-rollover',
  /** Wallet reconciliation job. */
  WalletReconciliation: 'wallet-reconciliation',
} as const;

export type QueueName = (typeof Queues)[keyof typeof Queues];

/** Standard payload stored when a job is dead-lettered. */
/** Standard job metadata propagated through every queue job. */
export interface QueueJobMetadata {
  organizationId?: string;
  correlationId?: string;
  requestId?: string;
  actorId?: string;
  traceId?: string;
  apiKeyId?: string;
}

export interface DlqJobData {
  /** Original queue the job originated from. */
  originalQueue: string;
  /** Original BullMQ job ID. */
  originalJobId?: string;
  /** Original job name. */
  originalJobName?: string;
  /** Payload of the original failed job. */
  payload: unknown;
  /** Terminal failure reason or error message. */
  failedReason?: string;
  /** Stack trace if available. */
  stacktrace?: string[];
  /** Total retry attempts made before dead-lettering. */
  attemptsMade: number;
  /** ISO timestamp when job was dead-lettered. */
  failedAt: string;
  /** Additional metadata (organizationId, transactionId, etc.). */
  metadata?: Record<string, unknown>;
}

