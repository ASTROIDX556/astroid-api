import { ZodError, ZodIssueCode } from 'zod';

/**
 * One structured validation problem attached to a {@link ValidationException}.
 * Every validator in the API emits details in this canonical shape so clients
 * can rely on a single format regardless of which endpoint rejected the input.
 */
export interface ValidationErrorDetail {
  /** Dot-joined property path, e.g. `recipientAddress` or `configuration.threshold`. */
  path: string;
  /** Human-readable description of the failed rule. */
  message: string;
}

/**
 * Canonical conversion of a Zod parse failure into the shared
 * `ValidationErrorDetail[]` shape used by every validation pipe and validator.
 *
 * Replaces the ad-hoc `issues.map(...)` blocks that were previously duplicated
 * across `ZodValidationPipe`, `StellarMemoPipe`, `StellarAddressPipe` and the
 * policy service, so error formatting stays consistent app-wide.
 */
export function formatZodError(error: ZodError): ValidationErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

/** Re-export ZodIssueCode as a named alias used by filter/guard code. */
export type ValidationIssueCode = ZodIssueCode;
export const ValidationIssueCode: typeof ZodIssueCode & {
  REQUIRED: string;
  INVALID_VALUE: string;
  TOO_SMALL: string;
  TOO_BIG: string;
  INVALID_ENUM: string;
} = Object.assign({}, ZodIssueCode, {
  REQUIRED: ZodIssueCode.invalid_type,
  INVALID_VALUE: ZodIssueCode.invalid_literal,
  TOO_SMALL: ZodIssueCode.too_small,
  TOO_BIG: ZodIssueCode.too_big,
  INVALID_ENUM: ZodIssueCode.invalid_enum_value,
});

/** Canonical per-field validation error item (superset of ValidationErrorDetail). */
export interface ValidationErrorItem {
  path: string;
  message: string;
  code?: string;
}

/** Alias for filter code that expects a different function name. */
export function formatZodValidationErrors(error: ZodError): ValidationErrorItem[] {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
    code: issue.code,
  }));
}
