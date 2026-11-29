/**
 * Machine-readable error codes returned to API clients. Every domain failure
 * maps to one of these; clients switch on `error.code`, never on the message.
 */
export enum ErrorCode {
  // Generic
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  NOT_FOUND = 'NOT_FOUND',
  CONFLICT = 'CONFLICT',
  BAD_REQUEST = 'BAD_REQUEST',
  RATE_LIMITED = 'RATE_LIMITED',
  NOT_IMPLEMENTED = 'NOT_IMPLEMENTED',

  // Auth / authz
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  INVALID_CREDENTIALS = 'INVALID_CREDENTIALS',
  TOKEN_EXPIRED = 'TOKEN_EXPIRED',
  INVALID_TOKEN = 'INVALID_TOKEN',
  SESSION_REVOKED = 'SESSION_REVOKED',

  // Financial governance
  POLICY_VIOLATION = 'POLICY_VIOLATION',
  BUDGET_EXCEEDED = 'BUDGET_EXCEEDED',
  INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS',
  RISK_TOO_HIGH = 'RISK_TOO_HIGH',
  APPROVAL_REQUIRED = 'APPROVAL_REQUIRED',
  PROPOSAL_EXPIRED = 'PROPOSAL_EXPIRED',
  PROPOSAL_NOT_PENDING = 'PROPOSAL_NOT_PENDING',
  WALLET_FROZEN = 'WALLET_FROZEN',
  AGENT_NOT_ACTIVE = 'AGENT_NOT_ACTIVE',
  EMERGENCY_LOCK = 'EMERGENCY_LOCK',
  VELOCITY_LIMIT_EXCEEDED = 'VELOCITY_LIMIT_EXCEEDED',

  // Stellar
  STELLAR_ERROR = 'STELLAR_ERROR',
  INVALID_STELLAR_ADDRESS = 'INVALID_STELLAR_ADDRESS',
  INVALID_STELLAR_TRANSACTION = 'INVALID_STELLAR_TRANSACTION',

  // Idempotency
  IDEMPOTENCY_KEY_MISMATCH = 'IDEMPOTENCY_KEY_MISMATCH',
  IDEMPOTENCY_KEY_IN_FLIGHT = 'IDEMPOTENCY_KEY_IN_FLIGHT',

  // Resilience
  CIRCUIT_OPEN = 'CIRCUIT_OPEN',
  LOCK_ACQUISITION_FAILED = 'LOCK_ACQUISITION_FAILED',

  // Database
  DATABASE_UNAVAILABLE = 'DATABASE_UNAVAILABLE',

  // Soroban / smart contracts
  SOROBAN_UNAVAILABLE = 'SOROBAN_UNAVAILABLE',
  SOROBAN_REQUEST_REJECTED = 'SOROBAN_REQUEST_REJECTED',
  CONTRACT_PANIC = 'CONTRACT_PANIC',
  CONTRACT_REVERTED = 'CONTRACT_REVERTED',
  SIMULATION_FAILED = 'SIMULATION_FAILED',

  // Rate limiting
  RATE_LIMIT_UNAVAILABLE = 'RATE_LIMIT_UNAVAILABLE',

  // Approvals
  INVALID_PROPOSAL_TRANSITION = 'INVALID_PROPOSAL_TRANSITION',

  // Pricing
  PRICE_UNAVAILABLE = 'PRICE_UNAVAILABLE',

  // Generic service
  SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE',
}

/** HTTP status codes paired with the domain error codes above. */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  [ErrorCode.INTERNAL_ERROR]: 500,
  [ErrorCode.VALIDATION_ERROR]: 422,
  [ErrorCode.NOT_FOUND]: 404,
  [ErrorCode.CONFLICT]: 409,
  [ErrorCode.BAD_REQUEST]: 400,
  [ErrorCode.RATE_LIMITED]: 429,
  [ErrorCode.NOT_IMPLEMENTED]: 501,
  [ErrorCode.UNAUTHORIZED]: 401,
  [ErrorCode.FORBIDDEN]: 403,
  [ErrorCode.INVALID_CREDENTIALS]: 401,
  [ErrorCode.TOKEN_EXPIRED]: 401,
  [ErrorCode.INVALID_TOKEN]: 401,
  [ErrorCode.SESSION_REVOKED]: 401,
  [ErrorCode.POLICY_VIOLATION]: 422,
  [ErrorCode.BUDGET_EXCEEDED]: 422,
  [ErrorCode.INSUFFICIENT_FUNDS]: 422,
  [ErrorCode.RISK_TOO_HIGH]: 422,
  [ErrorCode.APPROVAL_REQUIRED]: 202,
  [ErrorCode.PROPOSAL_EXPIRED]: 410,
  [ErrorCode.PROPOSAL_NOT_PENDING]: 409,
  [ErrorCode.WALLET_FROZEN]: 423,
  [ErrorCode.AGENT_NOT_ACTIVE]: 409,
  [ErrorCode.EMERGENCY_LOCK]: 423,
  [ErrorCode.VELOCITY_LIMIT_EXCEEDED]: 422,
  [ErrorCode.STELLAR_ERROR]: 502,
  [ErrorCode.INVALID_STELLAR_ADDRESS]: 400,
  [ErrorCode.INVALID_STELLAR_TRANSACTION]: 400,
  [ErrorCode.IDEMPOTENCY_KEY_MISMATCH]: 422,
  [ErrorCode.CIRCUIT_OPEN]: 503,
  [ErrorCode.LOCK_ACQUISITION_FAILED]: 409,
  [ErrorCode.IDEMPOTENCY_KEY_IN_FLIGHT]: 409,
  [ErrorCode.DATABASE_UNAVAILABLE]: 503,
  [ErrorCode.SOROBAN_UNAVAILABLE]: 503,
  [ErrorCode.SOROBAN_REQUEST_REJECTED]: 422,
  [ErrorCode.CONTRACT_PANIC]: 422,
  [ErrorCode.CONTRACT_REVERTED]: 422,
  [ErrorCode.SIMULATION_FAILED]: 422,
  [ErrorCode.RATE_LIMIT_UNAVAILABLE]: 503,
  [ErrorCode.INVALID_PROPOSAL_TRANSITION]: 409,
  [ErrorCode.PRICE_UNAVAILABLE]: 503,
  [ErrorCode.SERVICE_UNAVAILABLE]: 503,
};

/** Human-readable titles for each error code (used in RFC 9457 problem details). */
export const ERROR_TITLE: Record<ErrorCode, string> = {
  [ErrorCode.INTERNAL_ERROR]: 'Internal Server Error',
  [ErrorCode.VALIDATION_ERROR]: 'Validation Error',
  [ErrorCode.NOT_FOUND]: 'Not Found',
  [ErrorCode.CONFLICT]: 'Conflict',
  [ErrorCode.BAD_REQUEST]: 'Bad Request',
  [ErrorCode.RATE_LIMITED]: 'Too Many Requests',
  [ErrorCode.NOT_IMPLEMENTED]: 'Not Implemented',
  [ErrorCode.UNAUTHORIZED]: 'Unauthorized',
  [ErrorCode.FORBIDDEN]: 'Forbidden',
  [ErrorCode.INVALID_CREDENTIALS]: 'Invalid Credentials',
  [ErrorCode.TOKEN_EXPIRED]: 'Token Expired',
  [ErrorCode.INVALID_TOKEN]: 'Invalid Token',
  [ErrorCode.SESSION_REVOKED]: 'Session Revoked',
  [ErrorCode.POLICY_VIOLATION]: 'Policy Violation',
  [ErrorCode.BUDGET_EXCEEDED]: 'Budget Exceeded',
  [ErrorCode.INSUFFICIENT_FUNDS]: 'Insufficient Funds',
  [ErrorCode.RISK_TOO_HIGH]: 'Risk Too High',
  [ErrorCode.APPROVAL_REQUIRED]: 'Approval Required',
  [ErrorCode.PROPOSAL_EXPIRED]: 'Proposal Expired',
  [ErrorCode.PROPOSAL_NOT_PENDING]: 'Proposal Not Pending',
  [ErrorCode.WALLET_FROZEN]: 'Wallet Frozen',
  [ErrorCode.AGENT_NOT_ACTIVE]: 'Agent Not Active',
  [ErrorCode.EMERGENCY_LOCK]: 'Emergency Lock',
  [ErrorCode.VELOCITY_LIMIT_EXCEEDED]: 'Velocity Limit Exceeded',
  [ErrorCode.STELLAR_ERROR]: 'Stellar Error',
  [ErrorCode.INVALID_STELLAR_ADDRESS]: 'Invalid Stellar Address',
  [ErrorCode.INVALID_STELLAR_TRANSACTION]: 'Invalid Stellar Transaction',
  [ErrorCode.IDEMPOTENCY_KEY_MISMATCH]: 'Idempotency Key Mismatch',
  [ErrorCode.IDEMPOTENCY_KEY_IN_FLIGHT]: 'Idempotency Key In Flight',
  [ErrorCode.CIRCUIT_OPEN]: 'Circuit Open',
  [ErrorCode.LOCK_ACQUISITION_FAILED]: 'Lock Acquisition Failed',
  [ErrorCode.DATABASE_UNAVAILABLE]: 'Database Unavailable',
  [ErrorCode.SOROBAN_UNAVAILABLE]: 'Soroban RPC Unavailable',
  [ErrorCode.SOROBAN_REQUEST_REJECTED]: 'Soroban Request Rejected',
  [ErrorCode.CONTRACT_PANIC]: 'Contract Panic',
  [ErrorCode.CONTRACT_REVERTED]: 'Contract Reverted',
  [ErrorCode.SIMULATION_FAILED]: 'Simulation Failed',
  [ErrorCode.RATE_LIMIT_UNAVAILABLE]: 'Rate Limit Service Unavailable',
  [ErrorCode.INVALID_PROPOSAL_TRANSITION]: 'Invalid Proposal Transition',
  [ErrorCode.PRICE_UNAVAILABLE]: 'Price Unavailable',
  [ErrorCode.SERVICE_UNAVAILABLE]: 'Service Unavailable',
};

const PROBLEM_TYPE_BASE = 'https://errors.astroid.dev/';

/** Returns the RFC 9457 `type` URI for a given error code. */
export function problemTypeFor(code: ErrorCode): string {
  return `${PROBLEM_TYPE_BASE}${code.toLowerCase().replace(/_/g, '-')}`;
}
