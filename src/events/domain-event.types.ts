import { DomainEventNameType } from './event-names';

export const DOMAIN_EVENT_ENVELOPE = 'domain_event_envelope';

export interface DomainEventMetadata {
  correlationId?: string;
  requestId?: string;
  actorId?: string;
  organizationId?: string;
}

/**
 * The canonical envelope every emitted domain event is wrapped in. Carries
 * enough context (organization, actor, aggregate, correlation) to persist an
 * immutable ledger entry and to fan out to webhooks.
 */
export interface DomainEventEnvelope<TPayload = Record<string, unknown>> {
  eventId?: string;
  name: DomainEventNameType;
  organizationId?: string;
  aggregateType: string;
  aggregateId?: string;
  actorId?: string;
  correlationId?: string;
  payload: TPayload;
  occurredAt: Date;
  metadata?: DomainEventMetadata;
}

export interface WalletCreatedPayload {
  walletId: string;
  stellarAddress: string;
  walletType: string;
  agentId?: string;
}

export interface AgentRegisteredPayload {
  agentId: string;
  name: string;
  role: string;
}

export interface PolicyEvaluatedPayload {
  transactionId?: string;
  passed: boolean;
  violations: string[];
  requiresApproval: boolean;
}

export interface BudgetExceededPayload {
  budgetId: string;
  attempted: string;
  remaining: string;
}

export interface ProposalApprovedPayload {
  proposalId: string;
  transactionId: string;
  approvedBy: string;
}

export interface TransactionCompletedPayload {
  transactionId: string;
  stellarHash?: string;
  amount: string;
  asset: string;
}

export interface RiskEvaluatedPayload {
  transactionId?: string;
  score: number;
  band: string;
}

// Organization / User
export interface OrganizationRegisteredPayload {
  organizationId: string;
  name: string;
  plan: string;
}

export interface OrganizationUpdatedPayload {
  organizationId: string;
  changes: Record<string, unknown>;
}

export interface UserInvitedPayload {
  userId: string;
  email: string;
  role: string;
  organizationId: string;
}

export interface UserUpdatedPayload {
  userId: string;
  changes: Record<string, unknown>;
}

export interface UserRemovedPayload {
  userId: string;
  organizationId: string;
}

// Wallet
export interface WalletUpdatedPayload {
  walletId: string;
  changes: Record<string, unknown>;
}

export interface WalletImportedPayload {
  walletId: string;
  stellarAddress: string;
  walletType: string;
  agentId?: string;
}

export interface WalletFrozenPayload {
  walletId: string;
  reason?: string;
  actorId?: string;
}

export interface WalletArchivedPayload {
  walletId: string;
}

export interface WalletBalanceUpdatedPayload {
  walletId: string;
  stellarAddress: string;
  asset: string;
  balance: string;
  previousBalance?: string;
}

export interface WalletBalanceDriftDetectedPayload {
  walletId: string;
  stellarAddress: string;
  asset: string;
  expectedBalance: string;
  actualBalance: string;
  driftAmount: string;
}

// Agent
export interface AgentUpdatedPayload {
  agentId: string;
  changes: Record<string, unknown>;
}

export interface AgentSuspendedPayload {
  agentId: string;
  reason?: string;
}

export interface AgentReactivatedPayload {
  agentId: string;
}

export interface AgentWalletAssignedPayload {
  agentId: string;
  walletId: string;
  stellarAddress: string;
}

// Policy
export interface PolicyCreatedPayload {
  policyId: string;
  organizationId: string;
  type: string;
  agentId?: string;
}

export interface PolicyUpdatedPayload {
  policyId: string;
  changes: Record<string, unknown>;
}

export interface PolicyDeletedPayload {
  policyId: string;
  organizationId: string;
}

export interface PolicyViolatedPayload {
  policyId?: string;
  transactionId?: string;
  violations: string[];
}

export interface PolicyOverrideExpiredPayload {
  policyId: string;
  organizationId: string;
}

// Budget
export interface BudgetCreatedPayload {
  budgetId: string;
  organizationId: string;
  currency: string;
  limitAmount: string;
  period: string;
  agentId?: string;
}

export interface BudgetUpdatedPayload {
  budgetId: string;
  changes: Record<string, unknown>;
}

export interface BudgetAllocatedPayload {
  budgetId: string;
  amount: string;
  transactionId?: string;
}

export interface BudgetConsumedPayload {
  budgetId: string;
  amount: string;
  transactionId?: string;
  remaining: string;
}

export interface BudgetWarningPayload {
  budgetId: string;
  percentage: number;
  spent: string;
  limit: string;
}

export interface BudgetThresholdReachedPayload {
  budgetId: string;
  organizationId: string;
  threshold: number;
  percentage: number;
  spent: string;
  limit: string;
  currency: string;
}

export interface BudgetPeriodRolloverPayload {
  budgetId: string;
  organizationId: string;
  periodStart: string;
  periodEnd: string;
  carriedOver?: string;
}

// Proposal
export interface ProposalCreatedPayload {
  proposalId: string;
  transactionId: string;
  organizationId: string;
}

export interface ProposalRejectedPayload {
  proposalId: string;
  transactionId: string;
  rejectedBy: string;
}

export interface ProposalExpiredPayload {
  proposalId: string;
  transactionId: string;
}

export interface ProposalExecutedPayload {
  proposalId: string;
  transactionId: string;
  stellarHash?: string;
}

// Transaction
export interface TransactionCreatedPayload {
  transactionId: string;
  organizationId: string;
  amount: string;
  asset: string;
  recipientAddress: string;
  agentId?: string;
}

export interface TransactionSubmittedPayload {
  transactionId: string;
  stellarHash?: string;
  submittedAt: string;
}

export interface TransactionFailedPayload {
  transactionId: string;
  reason: string;
  stellarHash?: string;
}

export interface TransactionCancelledPayload {
  transactionId: string;
  reason?: string;
}

// Risk
export interface RiskAlertPayload {
  transactionId?: string;
  score: number;
  band: string;
  factors: string[];
}

export interface RiskThresholdExceededPayload {
  transactionId?: string;
  score: number;
  band: string;
  threshold: number;
}

// Audit
export interface AuditRecordedPayload {
  action: string;
  entity?: string;
  entityId?: string;
  organizationId?: string;
  userId?: string;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
  occurredAt?: string;
  method?: string;
  url?: string;
  statusCode?: number;
  success?: boolean;
  durationMs?: number;
  agentId?: string;
  description?: string;
  body?: unknown;
  params?: unknown;
  query?: unknown;
}

// Session
export interface SessionFamilyRevokedPayload {
  userId: string;
  familyId: string;
  revokedSessionCount: number;
}

// Webhook circuit
export interface WebhookCircuitOpenedPayload {
  webhookId: string;
  organizationId: string;
  failureCount: number;
  openedAt: string;
}

export interface WebhookCircuitClosedPayload {
  webhookId: string;
  organizationId: string;
  closedAt: string;
}

export interface WebhookDeliveryFailedPayload {
  webhookId: string;
  deliveryId: string;
  eventName: string;
  attempt: number;
  error?: string;
}

// Jobs
export interface JobFailedPayload {
  jobId: string;
  queue: string;
  jobName: string;
  failedReason: string;
  attemptsMade: number;
}

export interface JobRequeuedPayload {
  jobId: string;
  queue: string;
  jobName: string;
  requeuedAt: string;
}
