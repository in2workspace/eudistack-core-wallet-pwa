import { TestBed } from '@angular/core/testing';
import { VerifierValidationService } from './verifier-validation.service';
import { environment } from 'src/environments/environment';
import { fromB64, generateDidKey, importPkcs8, installNodeWebCrypto, sha256B64url, signJws } from './mocks/jws-test.helpers';
import {
  TEST_CA_DER_B64,
  TEST_LEAF_DER_B64,
  TEST_LEAF_PKCS8_B64,
  TEST_ROGUE_DER_B64,
  TEST_ROGUE_PKCS8_B64,
} from './mocks/verifier-fixtures';

const CLIENT_ID = 'x509_san_dns:verifier.example.org';
const now = () => Math.floor(Date.now() / 1000);

describe('VerifierValidationService', () => {
  let service: VerifierValidationService;
  let leafKey: CryptoKey;
  let rogueKey: CryptoKey;
  let leafHash: string;

  const x5cRequest = (payload: Record<string, unknown>, opts: { x5c?: string[]; key?: CryptoKey; header?: Record<string, unknown> } = {}) =>
    signJws(
      { alg: 'ES256', typ: 'oauth-authz-req+jwt', x5c: opts.x5c ?? [TEST_LEAF_DER_B64], ...opts.header },
      { iss: payload['client_id'], response_uri: 'https://verifier.example.org/response', nonce: 'n', iat: now(), exp: now() + 300, ...payload },
      opts.key ?? leafKey
    );

  beforeAll(async () => {
    installNodeWebCrypto();
    leafKey = await importPkcs8(TEST_LEAF_PKCS8_B64);
    rogueKey = await importPkcs8(TEST_ROGUE_PKCS8_B64);
    leafHash = await sha256B64url(fromB64(TEST_LEAF_DER_B64));
  });

  beforeEach(() => {
    environment.verifier_trust_anchors = TEST_CA_DER_B64;
    TestBed.configureTestingModule({});
    service = TestBed.inject(VerifierValidationService);
  });

  afterAll(() => {
    environment.verifier_trust_anchors = '';
  });

  describe('x509_san_dns', () => {
    it('accepts a request signed by a certificate issued by a trust anchor', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID });
      await expect(service.verifyAuthorizationRequest(jwt)).resolves.toMatchObject({
        prefix: 'x509_san_dns', identifier: 'verifier.example.org', trusted: true,
      });
    });

    it('rejects a self-signed certificate impersonating the verifier', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID }, { x5c: [TEST_ROGUE_DER_B64], key: rogueKey });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('trusted anchor');
    });

    it('rejects a client_id whose DNS name is not in the certificate SAN', async () => {
      const jwt = await x5cRequest({ client_id: 'x509_san_dns:colegio-medicos.example' });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('dNSName');
    });

    it('marks the verifier as not trusted when no trust anchors are configured', async () => {
      environment.verifier_trust_anchors = '';
      const jwt = await x5cRequest({ client_id: CLIENT_ID });
      await expect(service.verifyAuthorizationRequest(jwt)).resolves.toMatchObject({ trusted: false });
    });

    it('rejects a request signed with a key other than the certificate key', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID }, { key: rogueKey });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('signature');
    });

    it('requires an x5c header', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID }, { x5c: [] });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('x5c');
    });

    it('understands the pre-1.0 client_id_scheme with a bare DNS name', async () => {
      const jwt = await x5cRequest({ client_id: 'verifier.example.org', client_id_scheme: 'x509_san_dns' });
      await expect(service.verifyAuthorizationRequest(jwt)).resolves.toMatchObject({ prefix: 'x509_san_dns' });
    });
  });

  describe('x509_hash', () => {
    it('accepts a client_id carrying the hash of the signing certificate', async () => {
      const jwt = await x5cRequest({ client_id: `x509_hash:${leafHash}` });
      await expect(service.verifyAuthorizationRequest(jwt)).resolves.toMatchObject({
        prefix: 'x509_hash', dnsNames: ['verifier.example.org'],
      });
    });

    it('rejects a hash that does not match the certificate', async () => {
      const jwt = await x5cRequest({ client_id: 'x509_hash:AAAA' });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('x509_hash mismatch');
    });
  });

  describe('client_id prefixes', () => {
    it.each(['https://verifier.example.org', 'redirect_uri:https://verifier.example.org', 'verifier_attestation:x'])(
      'rejects the unsupported client_id %s',
      async (clientId) => {
        const jwt = await x5cRequest({ client_id: clientId });
        await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('Unsupported client_id prefix');
      }
    );
  });

  describe('DID verifiers', () => {
    it('accepts a request signed by the key of the client_id DID', async () => {
      const { did, privateKey } = await generateDidKey();
      const jwt = await signJws(
        { alg: 'ES256', typ: 'oauth-authz-req+jwt', kid: `${did}#key-1` },
        { iss: `decentralized_identifier:${did}`, client_id: `decentralized_identifier:${did}` },
        privateKey
      );
      await expect(service.verifyAuthorizationRequest(jwt)).resolves.toMatchObject({ prefix: 'decentralized_identifier', identifier: did });
    });

    it('rejects a kid that belongs to another DID than the client_id', async () => {
      const verifier = await generateDidKey();
      const attacker = await generateDidKey();
      const jwt = await signJws(
        { alg: 'ES256', typ: 'oauth-authz-req+jwt', kid: attacker.did },
        { iss: verifier.did, client_id: verifier.did },
        attacker.privateKey
      );
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('does not belong to client_id');
    });
  });

  describe('JAR claims', () => {
    it('rejects an expired request', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID, exp: now() - 3600 });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('expired');
    });

    it('rejects a request that is not yet valid', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID, nbf: now() + 3600 });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('not yet valid');
    });

    it('rejects a request addressed to another audience', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID, aud: 'https://other-wallet.example' });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('audience');
    });

    it('accepts the self-issued audience', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID, aud: 'https://self-issued.me/v2' });
      await expect(service.verifyAuthorizationRequest(jwt)).resolves.toBeDefined();
    });

    it('rejects a wrong typ header', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID }, { header: { typ: 'JWT' } });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('typ');
    });

    it('rejects iss different from client_id', async () => {
      const jwt = await x5cRequest({ client_id: CLIENT_ID, iss: 'x509_san_dns:other.example' });
      await expect(service.verifyAuthorizationRequest(jwt)).rejects.toThrow('iss and client_id');
    });
  });
});
