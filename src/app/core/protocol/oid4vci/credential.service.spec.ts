import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { CredentialService } from './credential.service';
import { WalletService } from 'src/app/core/services/wallet.service';
import { CredentialAlreadyIssuedError } from '../../models/error/Oid4vciError';
import { JWT_VC_JSON } from 'src/app/core/constants/jwt.constants';
import { TokenResponse } from '../../models/dto/TokenResponse';
import { CredentialIssuerMetadata } from '../../models/dto/CredentialIssuerMetadata';

const ENDPOINT = 'https://sandbox.eudistack.net/issuer/oid4vci/v1/credential';

describe('CredentialService — credential endpoint errors', () => {
  let service: CredentialService;
  let postFromUrlAndObserveResponse: jest.Mock;
  let httpPost: jest.Mock;

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    postFromUrlAndObserveResponse = jest.fn();
    httpPost = jest.fn();

    TestBed.configureTestingModule({
      providers: [
        CredentialService,
        { provide: HttpClient, useValue: { post: httpPost } },
        { provide: WalletService, useValue: { postFromUrlAndObserveResponse } },
      ],
    });

    service = TestBed.inject(CredentialService);
  });

  afterEach(() => jest.restoreAllMocks());

  function requestCredential(): Promise<unknown> {
    return service.getCredential({
      jwtProof: 'proof.jwt',
      tokenResponse: { access_token: 'access-tok', token_type: 'bearer' } as TokenResponse,
      credentialIssuerMetadata: { credentialEndpoint: ENDPOINT } as CredentialIssuerMetadata,
      format: JWT_VC_JSON,
      credentialConfigurationId: 'LEARCredentialEmployee',
    });
  }

  function failWith(status: number, error: unknown): void {
    postFromUrlAndObserveResponse.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status, statusText: 'x', url: ENDPOINT, error })),
    );
  }

  it.each([410, 409])('turns %s + credential_already_issued into CredentialAlreadyIssuedError', async (status) => {
    failWith(status, { type: 'credential_already_issued', title: 'Credential already issued', status });

    await expect(requestCredential()).rejects.toBeInstanceOf(CredentialAlreadyIssuedError);
  });

  it('shows the "credential not available" message instead of "cannot get VC"', async () => {
    failWith(410, { type: 'credential_already_issued' });

    await expect(requestCredential()).rejects.toMatchObject({ translationKey: 'errors.credential-already-issued' });
  });

  it('does not retry an already-issued credential', async () => {
    failWith(410, { type: 'credential_already_issued' });

    await requestCredential().catch(() => undefined);

    expect(postFromUrlAndObserveResponse).toHaveBeenCalledTimes(1);
  });

  it('keeps "cannot get VC" for a 4xx without a known type', async () => {
    failWith(400, { type: 'invalid_credential_request' });

    await expect(requestCredential()).rejects.toMatchObject({ translationKey: 'errors.cannot-get-VC' });
  });

  describe('retries', () => {
    const ok = () => of(new HttpResponse({ status: 200, body: { credentials: [{ credential: 'vc' }] } }));
    const serverError = () => throwError(() => new HttpErrorResponse({ status: 503, statusText: 'x', url: ENDPOINT }));
    const proofOf = (call: unknown[]): string | undefined => (call[1] as { proof?: { jwt: string } }).proof?.jwt;

    beforeEach(() => {
      // Retries wait 3 s and 6 s; run them at once.
      jest.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => {
        fn();
        return 0;
      }) as unknown as typeof setTimeout);
    });

    it('sends fresh proofs on every retry after a server error', async () => {
      postFromUrlAndObserveResponse.mockReturnValueOnce(serverError()).mockReturnValueOnce(serverError()).mockReturnValueOnce(ok());
      let n = 0;
      const refreshProofs = jest.fn().mockImplementation(async () => ({ jwtProof: `proof-${++n}` }));

      await service.getCredential({
        jwtProof: 'proof-0',
        tokenResponse: { access_token: 'access-tok', token_type: 'bearer' } as TokenResponse,
        credentialIssuerMetadata: { credentialEndpoint: ENDPOINT } as CredentialIssuerMetadata,
        format: JWT_VC_JSON,
        credentialConfigurationId: 'LEARCredentialEmployee',
        refreshProofs,
      });

      expect(postFromUrlAndObserveResponse.mock.calls.map(proofOf)).toEqual(['proof-0', 'proof-1', 'proof-2']);
    });

    it('does not replay signed proofs when they cannot be rebuilt', async () => {
      failWith(503, null);

      await expect(requestCredential()).rejects.toMatchObject({ translationKey: 'errors.signing-failed' });
      expect(postFromUrlAndObserveResponse).toHaveBeenCalledTimes(1);
    });

    it('answers use_dpop_nonce once with a DPoP proof that carries the server nonce', async () => {
      httpPost
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({
          status: 401,
          url: ENDPOINT,
          headers: new HttpHeaders({ 'WWW-Authenticate': 'DPoP error="use_dpop_nonce"', 'DPoP-Nonce': 'server-nonce' }),
        })))
        .mockReturnValueOnce(ok());
      const refreshProofs = jest.fn().mockResolvedValue({ jwtProof: 'proof-1', dpopJwt: 'dpop-1' });

      const result = await service.getCredential({
        jwtProof: 'proof-0',
        dpopJwt: 'dpop-0',
        tokenResponse: { access_token: 'access-tok', token_type: 'DPoP' } as TokenResponse,
        credentialIssuerMetadata: { credentialEndpoint: ENDPOINT } as CredentialIssuerMetadata,
        format: JWT_VC_JSON,
        credentialConfigurationId: 'LEARCredentialEmployee',
        refreshProofs,
      });

      expect(result.status).toBe(200);
      expect(refreshProofs).toHaveBeenCalledWith({ dpopNonce: 'server-nonce' });
      expect(httpPost.mock.calls[1][2].headers.get('DPoP')).toBe('dpop-1');
    });
  });
});
