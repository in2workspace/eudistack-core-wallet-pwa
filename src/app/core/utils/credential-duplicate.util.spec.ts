import { VerifiableCredential } from '../models/verifiable-credential';
import { isDuplicateCredential } from './credential-duplicate.util';

const doctorId = (overrides: Partial<VerifiableCredential> = {}): VerifiableCredential => ({
  '@context': [],
  id: 'urn:uuid:1',
  type: ['VerifiableCredential', 'urn:es.cgcom:doctorid:1'],
  lifeCycleStatus: 'VALID',
  issuer: { id: 'did:elsi:issuer-1' },
  validFrom: '2026-01-01T00:00:00.000Z',
  validUntil: '2027-01-01T00:00:00.000Z',
  credentialSubject: { id: 'did:key:z6Mk-a', firstName: 'Ada', lastName: 'Test', specialty: 'Cardiology' } as never,
  credentialStatus: { id: 's1', type: 'T', statusPurpose: 'revocation', statusListIndex: '1', statusListCredential: 'u' },
  ...overrides,
});

const lear = (mandatee: Record<string, unknown>): VerifiableCredential => doctorId({
  type: ['VerifiableCredential', 'LEARCredentialEmployee'],
  credentialSubject: { mandate: { mandatee, mandator: { organization: 'Org' }, power: [] } } as never,
});

describe('isDuplicateCredential', () => {
  it('is true for the same type, issuer and claims', () => {
    expect(isDuplicateCredential(doctorId(), doctorId())).toBe(true);
  });

  it('ignores the order of the keys in the subject', () => {
    const reordered = doctorId({
      credentialSubject: { specialty: 'Cardiology', lastName: 'Test', firstName: 'Ada', id: 'did:key:z6Mk-a' } as never,
    });

    expect(isDuplicateCredential(doctorId(), reordered)).toBe(true);
  });

  it('ignores the subject id, which is the holder key', () => {
    const otherKey = doctorId({
      credentialSubject: { id: 'did:key:z6Mk-b', firstName: 'Ada', lastName: 'Test', specialty: 'Cardiology' } as never,
    });

    expect(isDuplicateCredential(doctorId(), otherKey)).toBe(true);
  });

  it('is false when one claim differs', () => {
    const other = doctorId({
      credentialSubject: { id: 'did:key:z6Mk-a', firstName: 'Ada', lastName: 'Test', specialty: 'Surgery' } as never,
    });

    expect(isDuplicateCredential(doctorId(), other)).toBe(false);
  });

  it('is true when only the envelope fields differ', () => {
    const otherEnvelope = doctorId({
      id: 'urn:uuid:2',
      validFrom: '2026-06-01T00:00:00.000Z',
      validUntil: '2028-01-01T00:00:00.000Z',
      lifeCycleStatus: 'EXPIRED',
      credentialStatus: { id: 's2', type: 'T', statusPurpose: 'revocation', statusListIndex: '9', statusListCredential: 'u' },
      credentialEncoded: 'other.compact.form',
    });

    expect(isDuplicateCredential(doctorId(), otherEnvelope)).toBe(true);
  });

  it('is false for a different type', () => {
    const other = doctorId({ type: ['VerifiableCredential', 'eu.europa.ec.eudi.pid.1'] });

    expect(isDuplicateCredential(doctorId(), other)).toBe(false);
  });

  it('compares the types as a set', () => {
    const swapped = doctorId({ type: ['urn:es.cgcom:doctorid:1', 'VerifiableCredential'] as never });

    expect(isDuplicateCredential(doctorId(), swapped)).toBe(true);
  });

  it('is false for a different issuer', () => {
    expect(isDuplicateCredential(doctorId(), doctorId({ issuer: { id: 'did:elsi:issuer-2' } }))).toBe(false);
  });

  it('treats a LEAR v1 snake_case subject like its normalised form', () => {
    const snake = lear({ id: 'did:key:a', first_name: 'Ada', last_name: 'Test', email: 'a@example.test' });
    const normalised = lear({ id: 'did:key:a', first_name: 'Ada', last_name: 'Test', firstName: 'Ada', lastName: 'Test', email: 'a@example.test' });

    expect(isDuplicateCredential(snake, normalised)).toBe(true);
  });

  it('does not change the credentials it compares', () => {
    const snake = lear({ id: 'did:key:a', first_name: 'Ada' });
    const before = JSON.stringify(snake);

    isDuplicateCredential(snake, snake);

    expect(JSON.stringify(snake)).toBe(before);
  });
});
