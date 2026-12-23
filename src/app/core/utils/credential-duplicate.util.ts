import { CredentialSubject, VerifiableCredential } from '../models/verifiable-credential';
import { VerifiableCredentialSubjectDataNormalizer } from '../models/verifiable-credential-subject-data-normalizer';
import { getExtendedCredentialType, isValidCredentialType } from '../../shared/helpers/get-credential-type.helpers';

const normalizer = new VerifiableCredentialSubjectDataNormalizer();

/**
 * True when both credentials are the same copy: same set of types, same issuer id and same claims.
 * Envelope fields (iat, exp, nbf, jti, status, cnf, validity dates) and the subject `id`
 * (the holder key) are not compared.
 */
export function isDuplicateCredential(received: VerifiableCredential, stored: VerifiableCredential): boolean {
  return sameTypeSet(received, stored)
    && (received.issuer?.id ?? '') === (stored.issuer?.id ?? '')
    && deepEqual(claimsOf(received), claimsOf(stored));
}

function sameTypeSet(a: VerifiableCredential, b: VerifiableCredential): boolean {
  const typesA = new Set(a.type ?? []);
  const typesB = new Set(b.type ?? []);
  return typesA.size === typesB.size && [...typesA].every((type) => typesB.has(type));
}

function claimsOf(vc: VerifiableCredential): Record<string, unknown> {
  // Cloned first (claims are JSON): the normalizer edits the nested objects it receives.
  let subject = JSON.parse(JSON.stringify(vc.credentialSubject ?? {})) as CredentialSubject;
  const type = getExtendedCredentialType(vc);
  if (isValidCredentialType(type)) {
    subject = normalizer.normalizeLearCredentialSubject(subject, type);
  }
  const claims = { ...(subject as unknown as Record<string, unknown>) };
  delete claims['id'];
  return claims;
}

/** Deep equality of JSON values; the order of the keys of an object does not matter. */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  return keysA.length === keysB.length
    && keysA.every((key) => key in b && deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}
