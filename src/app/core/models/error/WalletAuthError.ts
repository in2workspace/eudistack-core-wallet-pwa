import { HttpErrorResponse } from '@angular/common/http';
import { AppError } from 'src/app/core/models/error/AppError';
import { parseApiError } from 'src/app/core/models/error/ApiError';

/**
 * Error codes of the Wallet Unit Service registration and access API
 * (EUD-8 `annex/openapi.yaml`). They travel in the `type` of an RFC 9457 body.
 */
export const AUTH_PROBLEM_TYPE = {
  INVALID_REQUEST: 'invalid_request',
  INVALID_CODE: 'invalid_code',
  EXPIRED_CODE: 'expired_code',
  TOO_MANY_ATTEMPTS: 'too_many_attempts',
  INVALID_TICKET: 'invalid_ticket',
  REGISTRATION_FAILED: 'registration_failed',
  PASSKEY_PRF_UNSUPPORTED: 'passkey_prf_unsupported',
  UNKNOWN_CREDENTIAL: 'unknown_credential',
  AUTHENTICATION_FAILED: 'authentication_failed',
  INVALID_SESSION: 'invalid_session',
  RATE_LIMITED: 'rate_limited',
  /** EUD-315: valid code, restricted onboarding mode and the email has no account. */
  NO_ACCOUNT: 'no_account',
  /** The key of the session was added less than 7 days ago: it cannot change other keys, devices or emails. */
  PASSKEY_LOCKED: 'passkey_locked',
  /** The last passkey of the account cannot be removed. */
  LAST_PASSKEY: 'last_passkey',
  EMAIL_IN_USE: 'email_in_use',
  /** The email that receives the notices cannot be removed. */
  NOTICES_EMAIL: 'notices_email',
} as const;

/** Outcomes of a passkey ceremony against the service that the access screen shows differently. */
export type WalletAuthFailure =
  | 'unknown_credential'
  | 'authentication_failed'
  | 'passkey_prf_unsupported'
  | 'registration_failed'
  | 'invalid_ticket';

/** A passkey registration or sign-in the Wallet Unit Service refused, or a PRF check that failed. */
export class WalletAuthError extends AppError {
  public readonly failure: WalletAuthFailure;

  public constructor(failure: WalletAuthFailure, cause?: unknown) {
    super(`Wallet access failed: ${failure}`, { cause });
    this.failure = failure;
  }
}

/**
 * Error code of a failed call to the Wallet Unit Service: the RFC 9457 `type`,
 * or its last segment when the service sends it as a URI. Falls back to the
 * `{ error }` body the service used before the RFC 9457 migration, so the
 * Wallet App works against both while the two are deployed together.
 */
export function authProblemType(err: unknown): string | null {
  if (!(err instanceof HttpErrorResponse)) return null;
  const problem = parseApiError(err.error);
  if (problem) {
    const segments = problem.type.split(/[/:#]/).filter(segment => segment !== '');
    return segments.length > 0 ? segments[segments.length - 1] : null;
  }
  const legacy = (err.error as { error?: unknown } | null)?.error;
  return typeof legacy === 'string' ? legacy : null;
}

/**
 * Tenant's onboarding address carried by a 403 `no_account` of
 * `POST /auth/verify-email` (EUD-315), or `null` when absent or not an
 * absolute http(s) URL (the Wallet App opens it from a button).
 */
export function noAccountSignupUrl(err: unknown): string | null {
  if (!(err instanceof HttpErrorResponse) || authProblemType(err) !== AUTH_PROBLEM_TYPE.NO_ACCOUNT) return null;
  const body: unknown = typeof err.error === 'string' ? safeJson(err.error) : err.error;
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>)['signupUrl'] : undefined;
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Whether `err` is the 403 `passkey_locked` of a write that the key of the session may not make yet. */
export function isPasskeyLocked(err: unknown): boolean {
  return err instanceof HttpErrorResponse && err.status === 403 && authProblemType(err) === AUTH_PROBLEM_TYPE.PASSKEY_LOCKED;
}

/** `availableAt` of a 403 `passkey_locked` (RFC 3339), or `null` when absent or not a date. */
export function passkeyLockedAvailableAt(err: unknown): Date | null {
  if (!isPasskeyLocked(err)) return null;
  const raw = err instanceof HttpErrorResponse ? err.error : null;
  const body: unknown = typeof raw === 'string' ? safeJson(raw) : raw;
  const value = body && typeof body === 'object' ? (body as Record<string, unknown>)['availableAt'] : undefined;
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
