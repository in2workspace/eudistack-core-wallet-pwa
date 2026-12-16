import { CredentialSubject, CredentialType } from './verifiable-credential';
import { VerifiableCredentialSubjectDataNormalizer } from './verifiable-credential-subject-data-normalizer';

describe('VerifiableCredentialSubjectDataNormalizer', () => {
  const normalizer = new VerifiableCredentialSubjectDataNormalizer();
  const mandatorOf = (type: CredentialType, mandator: Record<string, unknown>): unknown => {
    const subject = { mandate: { mandator } } as unknown as CredentialSubject;
    const normalized = normalizer.normalizeLearCredentialSubject(subject, type);
    return (normalized as unknown as { mandate: { mandator: unknown } }).mandate.mandator;
  };

  it.each<CredentialType>(['LEARCredentialEmployee', 'LEARCredentialMachine'])(
    'reads the old emailAddress of the mandator as its email in %s', type => {
      expect(mandatorOf(type, { emailAddress: 'old@example.org' }))
        .toEqual({ emailAddress: 'old@example.org', email: 'old@example.org' });
    });

  it('keeps the email of the mandator when it has one', () => {
    expect(mandatorOf('LEARCredentialEmployee', { email: 'a@example.org', emailAddress: 'old@example.org' }))
      .toEqual({ email: 'a@example.org', emailAddress: 'old@example.org' });
  });

  it('adds no email to a mandator without one', () => {
    expect(mandatorOf('LEARCredentialEmployee', { organization: 'ACME' })).toEqual({ organization: 'ACME' });
  });
});
