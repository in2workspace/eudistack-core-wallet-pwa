import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthorizationRequestService, InvalidQrError } from './authorization-request.service';
import { VerifiedVerifier, VerifierValidationService } from './verifier-validation.service';
import { b64urlJson } from './mocks/jws-test.helpers';

const SAN_VERIFIER: VerifiedVerifier = {
  clientId: 'x509_san_dns:verifier.example.org',
  prefix: 'x509_san_dns',
  identifier: 'verifier.example.org',
  dnsNames: ['verifier.example.org'],
  trusted: true,
};

const unsignedJar = (payload: Record<string, unknown>) =>
  `${b64urlJson({ alg: 'ES256', typ: 'oauth-authz-req+jwt' })}.${b64urlJson({
    client_id: SAN_VERIFIER.clientId,
    response_uri: 'https://verifier.example.org/oid4vp/response',
    nonce: 'nonce-1',
    state: 'state-1',
    ...payload,
  })}.sig`;

const qrWith = (jar: string, extra = '') => `openid4vp://?request=${encodeURIComponent(jar)}${extra}`;

describe('AuthorizationRequestService', () => {
  let service: AuthorizationRequestService;
  let http: HttpTestingController;
  let verify: jest.Mock;

  beforeEach(() => {
    verify = jest.fn().mockResolvedValue(SAN_VERIFIER);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: VerifierValidationService, useValue: { verifyAuthorizationRequest: verify } },
      ],
    });
    service = TestBed.inject(AuthorizationRequestService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('returns the request and whether the verifier is trusted', async () => {
    const request = await service.parseAuthorizationRequestFromQr(qrWith(unsignedJar({})));
    expect(request).toMatchObject({
      clientId: SAN_VERIFIER.clientId,
      responseUri: 'https://verifier.example.org/oid4vp/response',
      nonce: 'nonce-1',
      verifierTrusted: true,
    });
  });

  it('rejects a response_uri on another host than the client_id', async () => {
    const jar = unsignedJar({ response_uri: 'https://attacker.example.invalid/collect' });
    await expect(service.parseAuthorizationRequestFromQr(qrWith(jar))).rejects.toThrow('does not match client_id');
  });

  it('accepts an x509_hash response_uri on a DNS name of the certificate', async () => {
    verify.mockResolvedValue({ ...SAN_VERIFIER, clientId: 'x509_hash:abc', prefix: 'x509_hash', identifier: 'abc' });
    const jar = unsignedJar({ client_id: 'x509_hash:abc' });
    await expect(service.parseAuthorizationRequestFromQr(qrWith(jar))).resolves.toBeDefined();
  });

  it('rejects an x509_hash response_uri outside the certificate DNS names', async () => {
    verify.mockResolvedValue({ ...SAN_VERIFIER, clientId: 'x509_hash:abc', prefix: 'x509_hash', identifier: 'abc' });
    const jar = unsignedJar({ client_id: 'x509_hash:abc', response_uri: 'https://attacker.example.invalid/r' });
    await expect(service.parseAuthorizationRequestFromQr(qrWith(jar))).rejects.toThrow('not a DNS name of the verifier certificate');
  });

  it('rejects a plain http response_uri', async () => {
    verify.mockResolvedValue({ ...SAN_VERIFIER, prefix: 'decentralized_identifier', identifier: 'did:key:z1', dnsNames: [] });
    const jar = unsignedJar({ response_uri: 'http://verifier.example.org/r' });
    await expect(service.parseAuthorizationRequestFromQr(qrWith(jar))).rejects.toThrow(InvalidQrError);
  });

  it('rejects a request without response_uri', async () => {
    const jar = unsignedJar({ response_uri: undefined });
    await expect(service.parseAuthorizationRequestFromQr(qrWith(jar))).rejects.toThrow('response_uri missing');
  });

  it('rejects a QR whose client_id differs from the signed request', async () => {
    const qr = qrWith(unsignedJar({}), '&client_id=x509_san_dns%3Acolegio.example');
    await expect(service.parseAuthorizationRequestFromQr(qr)).rejects.toThrow('does not match the signed');
  });

  it('does not fetch a request_uri over plain http', async () => {
    const qr = 'openid4vp://?request_uri=' + encodeURIComponent('http://attacker.example.invalid/jar');
    await expect(service.parseAuthorizationRequestFromQr(qr)).rejects.toThrow('request_uri must use https');
    http.expectNone(() => true);
  });

  it('fetches an https request_uri', async () => {
    const uri = 'https://verifier.example.org/jar/1';
    const pending = service.parseAuthorizationRequestFromQr('openid4vp://?request_uri=' + encodeURIComponent(uri));
    await Promise.resolve();
    http.expectOne(uri).flush(unsignedJar({}));
    await expect(pending).resolves.toMatchObject({ clientId: SAN_VERIFIER.clientId });
  });
});
