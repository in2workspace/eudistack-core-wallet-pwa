import { base64ToBytes, parseCertificate, sha256Base64Url, validateCertificateChain } from './x509.utils';
import { b64, installNodeWebCrypto, sha256B64url } from '../protocol/oid4vp/mocks/jws-test.helpers';
import { TEST_CA_DER_B64, TEST_LEAF_DER_B64, TEST_ROGUE_DER_B64 } from '../protocol/oid4vp/mocks/verifier-fixtures';

describe('x509.utils', () => {
  beforeAll(() => installNodeWebCrypto());

  it('parses the SAN dNSName and URI of a leaf certificate', () => {
    const leaf = parseCertificate(base64ToBytes(TEST_LEAF_DER_B64));
    expect(leaf.dnsNames).toEqual(['verifier.example.org']);
    expect(leaf.uris).toEqual(['https://verifier.example.org']);
    expect(leaf.isCa).toBe(false);
  });

  it('recognises a CA certificate from basicConstraints', () => {
    expect(parseCertificate(base64ToBytes(TEST_CA_DER_B64)).isCa).toBe(true);
  });

  it('accepts a leaf issued by a configured trust anchor', async () => {
    const result = await validateCertificateChain([TEST_LEAF_DER_B64], [TEST_CA_DER_B64]);
    expect(result.anchored).toBe(true);
  });

  it('accepts a chain that includes the anchor itself', async () => {
    const result = await validateCertificateChain([TEST_LEAF_DER_B64, TEST_CA_DER_B64], [TEST_CA_DER_B64]);
    expect(result.anchored).toBe(true);
  });

  it('rejects a self-signed certificate that is not a trust anchor', async () => {
    await expect(validateCertificateChain([TEST_ROGUE_DER_B64], [TEST_CA_DER_B64])).rejects.toThrow('trusted anchor');
  });

  it('reports an unanchored chain when no trust anchors are configured', async () => {
    const result = await validateCertificateChain([TEST_ROGUE_DER_B64], []);
    expect(result.anchored).toBe(false);
  });

  it('rejects a chain whose next certificate did not issue the previous one', async () => {
    await expect(validateCertificateChain([TEST_LEAF_DER_B64, TEST_ROGUE_DER_B64], [])).rejects.toThrow('not issued by');
  });

  it('rejects certificates outside their validity period', async () => {
    await expect(validateCertificateChain([TEST_LEAF_DER_B64], [TEST_CA_DER_B64], new Date('2100-01-01'))).rejects.toThrow('validity');
  });

  it('rejects a leaf with a tampered signature', async () => {
    const der = base64ToBytes(TEST_LEAF_DER_B64);
    der[der.length - 2] ^= 0x01;
    const tampered = b64(der);
    await expect(validateCertificateChain([tampered], [TEST_CA_DER_B64])).rejects.toThrow();
  });

  it('computes the base64url SHA-256 of a certificate', async () => {
    const der = base64ToBytes(TEST_LEAF_DER_B64);
    const expected = await sha256B64url(der);
    await expect(sha256Base64Url(der)).resolves.toBe(expected);
  });
});
