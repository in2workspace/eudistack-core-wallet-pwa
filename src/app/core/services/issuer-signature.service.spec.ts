import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';
import { IssuerSignatureService } from './issuer-signature.service';
import { VerifiableCredential } from '../models/verifiable-credential';
import { b64urlJson, generateDidKey, importPkcs8, installNodeWebCrypto, signJws } from '../protocol/oid4vp/mocks/jws-test.helpers';
import {
  TEST_CA_DER_B64,
  TEST_LEAF_DER_B64,
  TEST_LEAF_PKCS8_B64,
  TEST_ROGUE_DER_B64,
  TEST_ROGUE_PKCS8_B64,
} from '../protocol/oid4vp/mocks/verifier-fixtures';

const ISSUER = 'https://issuer.example.org';
const STATUS_LIST_URL = 'https://issuer.example.org/status/1';

describe('IssuerSignatureService', () => {
  let service: IssuerSignatureService;
  let http: HttpTestingController;
  let leafKey: CryptoKey;
  let rogueKey: CryptoKey;

  const credentialOf = (encoded: string): VerifiableCredential =>
    ({ credentialEncoded: encoded } as unknown as VerifiableCredential);

  const sdJwt = (header: Record<string, unknown>, payload: Record<string, unknown>, key: CryptoKey) =>
    signJws({ alg: 'ES256', typ: 'dc+sd-jwt', ...header }, { iss: ISSUER, ...payload }, key).then((jwt) => `${jwt}~disclosure~`);

  /** Public JWK of the leaf certificate key, as an issuer would publish it. */
  async function leafPublicJwk(): Promise<JsonWebKey> {
    const priv = await crypto.subtle.exportKey('jwk', leafKey);
    return { kty: priv.kty, crv: priv.crv, x: priv.x, y: priv.y, kid: 'k1' } as JsonWebKey;
  }

  beforeAll(async () => {
    installNodeWebCrypto();
    // Extractable so the tests can publish the public half as a JWK.
    const pkcs8 = Uint8Array.from(atob(TEST_LEAF_PKCS8_B64), (c) => c.charCodeAt(0));
    leafKey = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
    rogueKey = await importPkcs8(TEST_ROGUE_PKCS8_B64);
  });

  beforeEach(() => {
    environment.issuer_trust_anchors = TEST_CA_DER_B64;
    environment.trusted_issuers = '';
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(IssuerSignatureService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  afterAll(() => {
    environment.issuer_trust_anchors = '';
    environment.trusted_issuers = '';
  });

  describe('x5c certificate chain', () => {
    it('trusts a credential signed by a certificate issued by a configured anchor', async () => {
      const result = await service.verifyEncoded(await sdJwt({ x5c: [TEST_LEAF_DER_B64] }, {}, leafKey));
      expect(result.status).toBe('trusted');
      expect(result.issuer).toBe(ISSUER);
    });

    it('reports a valid signature by an unknown certificate as untrusted', async () => {
      const result = await service.verifyEncoded(await sdJwt({ x5c: [TEST_ROGUE_DER_B64] }, {}, rogueKey));
      expect(result.status).toBe('untrusted');
    });

    it('rejects a credential whose content was altered after signing', async () => {
      const [jwt] = (await sdJwt({ x5c: [TEST_LEAF_DER_B64] }, { name: 'Ana' }, leafKey)).split('~');
      const [h, , s] = jwt.split('.');
      const forged = `${h}.${b64urlJson({ iss: ISSUER, name: 'Eva' })}.${s}`;
      await expect(service.verifyEncoded(forged)).resolves.toMatchObject({ status: 'invalid' });
    });

    it('rejects a credential that claims a trusted certificate but is signed with another key', async () => {
      const result = await service.verifyEncoded(await sdJwt({ x5c: [TEST_LEAF_DER_B64] }, {}, rogueKey));
      expect(result.status).toBe('invalid');
    });
  });

  describe('did:key issuer', () => {
    it('verifies the signature and trusts the DID only when it is listed', async () => {
      const { did, privateKey } = await generateDidKey();
      const encoded = await sdJwt({}, { iss: did }, privateKey);

      await expect(service.verifyEncoded(encoded)).resolves.toMatchObject({ status: 'untrusted', issuer: did });

      environment.trusted_issuers = `https://other.example, ${did}`;
      const other = await sdJwt({}, { iss: did, jti: '2' }, privateKey);
      await expect(service.verifyEncoded(other)).resolves.toMatchObject({ status: 'trusted' });
    });
  });

  describe('JWT VC Issuer Metadata', () => {
    it('fetches the issuer key from /.well-known/jwt-vc-issuer and trusts a listed issuer', async () => {
      environment.trusted_issuers = ISSUER;
      const encoded = await sdJwt({ kid: 'k1' }, {}, leafKey);

      const resultPromise = service.verifyEncoded(encoded);
      await Promise.resolve();
      http.expectOne(`${ISSUER}/.well-known/jwt-vc-issuer`).flush({ issuer: ISSUER, jwks: { keys: [await leafPublicJwk()] } });

      await expect(resultPromise).resolves.toMatchObject({ status: 'trusted' });
    });

    it('follows jwks_uri and keeps the issuer path in the metadata URL', async () => {
      const issuer = `${ISSUER}/tenant-a`;
      const encoded = await sdJwt({ kid: 'k1' }, { iss: issuer }, leafKey);

      const resultPromise = service.verifyEncoded(encoded);
      await Promise.resolve();
      http.expectOne(`${ISSUER}/.well-known/jwt-vc-issuer/tenant-a`).flush({ issuer, jwks_uri: `${ISSUER}/jwks` });
      await new Promise((r) => setTimeout(r));
      http.expectOne(`${ISSUER}/jwks`).flush({ keys: [await leafPublicJwk()] });

      await expect(resultPromise).resolves.toMatchObject({ status: 'untrusted', issuer });
    });

    it('rejects metadata published for another issuer', async () => {
      const resultPromise = service.verifyEncoded(await sdJwt({ kid: 'k1' }, {}, leafKey));
      await Promise.resolve();
      http.expectOne(`${ISSUER}/.well-known/jwt-vc-issuer`).flush({ issuer: 'https://evil.example', jwks: { keys: [await leafPublicJwk()] } });

      await expect(resultPromise).resolves.toMatchObject({ status: 'invalid' });
    });

    it('reports an unreachable issuer as unverifiable and tries again next time', async () => {
      const encoded = await sdJwt({ kid: 'k1' }, {}, leafKey);

      const first = service.verifyEncoded(encoded);
      await Promise.resolve();
      http.expectOne(`${ISSUER}/.well-known/jwt-vc-issuer`).flush('down', { status: 503, statusText: 'Unavailable' });
      await expect(first).resolves.toMatchObject({ status: 'unverifiable' });

      const second = service.verifyEncoded(encoded);
      await Promise.resolve();
      http.expectOne(`${ISSUER}/.well-known/jwt-vc-issuer`).flush({ issuer: ISSUER, jwks: { keys: [await leafPublicJwk()] } });
      await expect(second).resolves.toMatchObject({ status: 'untrusted' });
    });
  });

  it('never trusts a key the credential carries in its own header', async () => {
    const encoded = await sdJwt({ jwk: await leafPublicJwk() }, { iss: 'urn:issuer' }, leafKey);
    await expect(service.verifyEncoded(encoded)).resolves.toMatchObject({ status: 'untrusted' });
  });

  it('cannot verify a credential without a signed copy, an issuer key or a supported algorithm', async () => {
    await expect(service.verifyCredential({} as VerifiableCredential)).resolves.toMatchObject({ status: 'unverifiable' });
    await expect(service.verifyEncoded(await sdJwt({}, { iss: 'urn:issuer' }, leafKey))).resolves.toMatchObject({ status: 'unverifiable' });
    const noneAlg = `${b64urlJson({ alg: 'none' })}.${b64urlJson({ iss: ISSUER })}.`;
    await expect(service.verifyEncoded(noneAlg)).resolves.toMatchObject({ status: 'unverifiable' });
  });

  describe('verifyStatusList', () => {
    const statusList = (payload: Record<string, unknown>, key: CryptoKey, header: Record<string, unknown> = {}) =>
      signJws({ alg: 'ES256', typ: 'statuslist+jwt', ...header }, { sub: STATUS_LIST_URL, status_list: { bits: 1, lst: 'x' }, ...payload }, key);

    it('accepts a list signed with the same key as the credential', async () => {
      const credential = credentialOf(await sdJwt({ x5c: [TEST_ROGUE_DER_B64] }, {}, rogueKey));
      await expect(service.verifyStatusList(await statusList({}, rogueKey), credential, STATUS_LIST_URL)).resolves.toBe(true);
    });

    it('accepts a list signed by another trusted key of the issuer', async () => {
      const { did, privateKey } = await generateDidKey();
      const credential = credentialOf(await sdJwt({}, { iss: did }, privateKey));
      const list = await statusList({}, leafKey, { x5c: [TEST_LEAF_DER_B64] });
      await expect(service.verifyStatusList(list, credential, STATUS_LIST_URL)).resolves.toBe(true);
    });

    it('rejects an unsigned list, a list signed by someone else, and a list issued for another URL', async () => {
      const credential = credentialOf(await sdJwt({ x5c: [TEST_LEAF_DER_B64] }, {}, leafKey));
      const unsigned = `${b64urlJson({ alg: 'none' })}.${b64urlJson({ sub: STATUS_LIST_URL })}.`;

      await expect(service.verifyStatusList(unsigned, credential, STATUS_LIST_URL)).resolves.toBe(false);
      await expect(service.verifyStatusList(await statusList({}, rogueKey), credential, STATUS_LIST_URL)).resolves.toBe(false);
      await expect(service.verifyStatusList(await statusList({ sub: 'https://issuer.example.org/status/2' }, leafKey), credential, STATUS_LIST_URL)).resolves.toBe(false);
    });
  });
});
