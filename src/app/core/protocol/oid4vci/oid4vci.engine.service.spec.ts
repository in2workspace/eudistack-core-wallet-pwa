import { TestBed } from '@angular/core/testing';
import { Oid4vciEngineService } from './oid4vci.engine.service';
import { KeyStorageProvider } from '../../spi/key-storage.provider.service';
import { ProofBuilderService } from './proof-builder.service';
import { JwtService } from './jwt.service';
import { CredentialOfferService } from './credential-offer.service';
import { CredentialIssuerMetadataService } from './credential-issuer-metadata.service';
import { AuthorisationServerMetadataService } from './authorisation-server-metadata.service';
import { PreAuthorizedTokenService } from './pre-authorized-token.service';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { CredentialService } from './credential.service';
import { LoaderHandledFlowService } from 'src/app/shared/services/loader-handled-flow.service';
import { AuthorizationCodeTokenService } from './authorization-code-token.service';
import { NonceService } from './nonce.service';
import { DpopService } from './dpop.service';
import { PublicKeyInfo } from '../../models/StoredKeyRecord';
import { PasskeyError } from 'src/app/core/models/error/PasskeyError';
import { IssuerSignatureService } from 'src/app/core/services/issuer-signature.service';
import { Oid4vciError } from '../../models/error/Oid4vciError';
import { IssuanceConsentService } from './issuance-consent.service';
import { base64UrlDecode, base64UrlEncode } from '../../utils/base64url';

// EUDISTACK-645: the holder-key id must be minted once per issued credential (ADR-021),
// never derived from the shared `{issuer}:{credentialConfigurationId}` pair — that shape
// caused a hard 409 in passkey+prf mode and silent key reuse in DB mode on a second credential
// of the same type.

function buildKeyInfo(keyId: string): PublicKeyInfo {
  return {
    keyId,
    algorithm: 'ES256',
    publicKeyJwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' },
    kid: `kid-${keyId}`,
    createdAt: '2026-01-01T00:00:00Z',
    prebuiltJwsProof: `proof-${keyId}`,
  };
}

function buildKeyStorageProviderMock(): jest.Mocked<KeyStorageProvider> {
  return {
    init: jest.fn().mockResolvedValue(undefined),
    generateKeyPair: jest.fn(),
    sign: jest.fn(),
    hasKey: jest.fn(),
    deleteKey: jest.fn(),
    listKeys: jest.fn(),
    isCnfBoundToPublicKey: jest.fn(),
    resolveKeyIdByKid: jest.fn(),
    computeJwkThumbprint: jest.fn(),
  } as unknown as jest.Mocked<KeyStorageProvider>;
}

function setup(): { service: Oid4vciEngineService; keyStorageProvider: jest.Mocked<KeyStorageProvider> } {
  const keyStorageProvider = buildKeyStorageProviderMock();

  TestBed.configureTestingModule({
    providers: [
      Oid4vciEngineService,
      { provide: KeyStorageProvider, useValue: keyStorageProvider },
      { provide: ProofBuilderService, useValue: { createHeaderAndPayload: jest.fn() } },
      { provide: JwtService, useValue: { base64UrlEncode: jest.fn() } },
      { provide: CredentialOfferService, useValue: {} },
      { provide: CredentialIssuerMetadataService, useValue: {} },
      { provide: AuthorisationServerMetadataService, useValue: {} },
      { provide: PreAuthorizedTokenService, useValue: {} },
      { provide: LoaderService, useValue: { addLoadingProcess: jest.fn(), removeLoadingProcess: jest.fn() } },
      { provide: CredentialService, useValue: {} },
      { provide: LoaderHandledFlowService, useValue: { run: jest.fn() } },
      { provide: AuthorizationCodeTokenService, useValue: {} },
      { provide: NonceService, useValue: {} },
      { provide: DpopService, useValue: {} },
      { provide: IssuerSignatureService, useValue: issuerSignatureMock },
      { provide: IssuanceConsentService, useValue: issuanceConsentMock },
    ],
  });

  return { service: TestBed.inject(Oid4vciEngineService), keyStorageProvider };
}

// The issuer signature check is covered by issuer-signature.service.spec.ts; here it passes
// unless a test says otherwise.
const issuerSignatureMock = { verifyEncoded: jest.fn().mockResolvedValue({ status: 'trusted' }) };
beforeEach(() => issuerSignatureMock.verifyEncoded.mockReset().mockResolvedValue({ status: 'trusted' }));

// The user accepts the issuer unless a test says otherwise.
const issuanceConsentMock = { confirmIssuer: jest.fn().mockResolvedValue(true) };
beforeEach(() => issuanceConsentMock.confirmIssuer.mockReset().mockResolvedValue(true));

describe('Oid4vciEngineService — holder key per credential (EUDISTACK-645)', () => {
  it('mints a distinct keyId per issueProofJwt call for the same issuer and credentialConfigurationId', async () => {
    const { service, keyStorageProvider } = setup();
    const firstCredentialId = '11111111-1111-4111-8111-111111111111';
    const secondCredentialId = '22222222-2222-4222-8222-222222222222';
    keyStorageProvider.generateKeyPair
      .mockResolvedValueOnce(buildKeyInfo(firstCredentialId))
      .mockResolvedValueOnce(buildKeyInfo(secondCredentialId));

    const paramsBase = {
      nonce: 'nonce-1',
      credentialIssuer: 'https://issuer.example',
      credentialConfigurationId: 'cfg-A',
      format: 'vc+sd-jwt',
      supportedAlgs: ['ES256'],
    };

    // Two credentials of the SAME type from the SAME issuer — the bug minted the same
    // `{issuer}:{credentialConfigurationId}` keyId for both; the fix mints one per call.
    const first = await (service as any).issueProofJwt({ ...paramsBase, credentialId: firstCredentialId });
    const second = await (service as any).issueProofJwt({ ...paramsBase, credentialId: secondCredentialId });

    expect(first.holderKeyId).toBe(firstCredentialId);
    expect(second.holderKeyId).toBe(secondCredentialId);
    expect(first.holderKeyId).not.toBe(second.holderKeyId);

    expect(keyStorageProvider.generateKeyPair).toHaveBeenNthCalledWith(
      1,
      'ES256',
      firstCredentialId,
      expect.objectContaining({ credentialId: firstCredentialId })
    );
    expect(keyStorageProvider.generateKeyPair).toHaveBeenNthCalledWith(
      2,
      'ES256',
      secondCredentialId,
      expect.objectContaining({ credentialId: secondCredentialId })
    );
  });

  it('never derives the keyId from issuer:credentialConfigurationId (regression guard)', async () => {
    const { service, keyStorageProvider } = setup();
    const credentialId = '33333333-3333-4333-8333-333333333333';
    keyStorageProvider.generateKeyPair.mockResolvedValueOnce(buildKeyInfo(credentialId));

    const credentialIssuer = 'https://issuer.example';
    const credentialConfigurationId = 'cfg-B';
    const legacySharedKeyId = `${credentialIssuer}:${credentialConfigurationId}`;

    await (service as any).issueProofJwt({
      nonce: 'nonce-2',
      credentialIssuer,
      credentialConfigurationId,
      format: 'vc+sd-jwt',
      supportedAlgs: ['ES256'],
      credentialId,
    });

    const [, actualKeyId] = keyStorageProvider.generateKeyPair.mock.calls[0];
    expect(actualKeyId).not.toBe(legacySharedKeyId);
    expect(actualKeyId).not.toContain(':');
    expect(actualKeyId).toBe(credentialId);
  });
});

// Regression guard: verifies that performOid4vciFlow (the call site) mints a holder-<UUID>
// credentialId before invoking issueProofJwt. A bare UUID matches UUID_PATTERN in
// PasskeyPrfKeyStorageProvider.isEphemeral() → in-memory only path → key lost on reload.
describe('performOid4vciFlow — holder-prefixed credentialId minting (EUDISTACK-645)', () => {

  function setupForFlowTest() {
    TestBed.configureTestingModule({
      providers: [
        Oid4vciEngineService,
        { provide: KeyStorageProvider, useValue: buildKeyStorageProviderMock() },
        { provide: ProofBuilderService, useValue: { createHeaderAndPayload: jest.fn() } },
        { provide: JwtService, useValue: { base64UrlEncode: jest.fn() } },
        {
          provide: CredentialOfferService,
          useValue: {
            getCredentialOfferFromCredentialOfferUri: jest.fn().mockResolvedValue({
              credentialConfigurationsIds: ['cfg-test'],
              grant: { preAuthorizedCodeGrant: { 'pre-authorized_code': 'code-abc' } },
            }),
          },
        },
        {
          provide: CredentialIssuerMetadataService,
          useValue: {
            getCredentialIssuerMetadataFromCredentialOffer: jest.fn().mockResolvedValue({
              credentialIssuer: 'https://issuer.example',
              credentialEndpoint: 'https://issuer.example/credential',
              credential_configurations_supported: {
                'cfg-test': {
                  format: 'vc+sd-jwt',
                  cryptographic_binding_methods_supported: ['jwk'],
                },
              },
            }),
          },
        },
        {
          provide: AuthorisationServerMetadataService,
          useValue: {
            getAuthorizationServerMetadataFromCredentialIssuerMetadata: jest.fn().mockResolvedValue({
              tokenEndpoint: 'https://issuer.example/token',
            }),
          },
        },
        {
          provide: PreAuthorizedTokenService,
          useValue: {
            getPreAuthorizedToken: jest.fn().mockResolvedValue({
              access_token: 'access-tok',
              token_type: 'bearer',
              expires_in: 300,
            }),
          },
        },
        {
          provide: LoaderService,
          useValue: { addLoadingProcess: jest.fn(), removeLoadingProcess: jest.fn() },
        },
        {
          provide: CredentialService,
          useValue: {
            getCredential: jest.fn().mockResolvedValue({
              status: 200,
              credentialResponse: { credentials: [] },
            }),
          },
        },
        {
          provide: LoaderHandledFlowService,
          useValue: { run: jest.fn().mockImplementation((opts: any) => opts.fn()) },
        },
        { provide: AuthorizationCodeTokenService, useValue: {} },
        { provide: NonceService, useValue: { fetchNonce: jest.fn() } },
        { provide: DpopService, useValue: { issueProof: jest.fn() } },
          { provide: IssuerSignatureService, useValue: issuerSignatureMock },
          { provide: IssuanceConsentService, useValue: issuanceConsentMock },
      ],
    });

    return TestBed.inject(Oid4vciEngineService);
  }

  it('passes a holder-<UUID> credentialId to issueProofJwt', async () => {
    const service = setupForFlowTest();

    const issueProofJwtSpy = jest.spyOn(service as any, 'issueProofJwt').mockResolvedValue({
      jwt: 'mocked.proof.jwt',
      publicKeyJwk: null,
      holderKeyId: 'holder-stub',
      thumbprint: 'thumb-stub',
    });

    await service.performOid4vciFlow('openid-credential-offer://example');

    expect(issueProofJwtSpy).toHaveBeenCalledTimes(1);
    const { credentialId } = issueProofJwtSpy.mock.calls[0][0] as any;
    expect(credentialId).toMatch(/^holder-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it('does not pass a bare UUID as credentialId (bare UUID matches isEphemeral and loses the key on reload)', async () => {
    const service = setupForFlowTest();

    const issueProofJwtSpy = jest.spyOn(service as any, 'issueProofJwt').mockResolvedValue({
      jwt: 'mocked.proof.jwt',
      publicKeyJwk: null,
      holderKeyId: 'holder-stub',
      thumbprint: 'thumb-stub',
    });

    await service.performOid4vciFlow('openid-credential-offer://example');

    const { credentialId } = issueProofJwtSpy.mock.calls[0][0] as any;
    expect(credentialId).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it('hands the public key of the holder key to the payload that stores the attestation (holder_public_jwk)', async () => {
    // Arrange
    const service = setupForFlowTest();
    const publicKeyJwk: JsonWebKey = { kty: 'EC', crv: 'P-256', x: 'x1', y: 'y1' };
    jest.spyOn(service as any, 'issueProofJwt').mockResolvedValue({
      jwt: 'mocked.proof.jwt',
      publicKeyJwk,
      holderKeyId: 'holder-1',
      thumbprint: 'thumb-1',
    });
    jest.spyOn(service as any, 'validateCredentialCnf').mockResolvedValue(undefined);

    // Act
    const payload: any = await service.performOid4vciFlow('openid-credential-offer://example');

    // Assert
    expect(payload.holder_public_jwk).toEqual(publicKeyJwk);
    expect(payload.holderKeyId).toBe('holder-1');
    expect(payload.holderKid).toBe('thumb-1');
  });

  it('sends no holder_public_jwk when no proof was generated (attestation without binding)', async () => {
    // Arrange
    const service = setupForFlowTest();
    jest.spyOn(service as any, 'issueProofJwt').mockResolvedValue({
      jwt: 'mocked.proof.jwt',
      publicKeyJwk: null,
      holderKeyId: 'holder-stub',
      thumbprint: 'thumb-stub',
    });

    // Act
    const payload: any = await service.performOid4vciFlow('openid-credential-offer://example');

    // Assert
    expect(payload.holder_public_jwk).toBeUndefined();
  });
});

describe('Oid4vciEngineService — passkey prompt outcomes in the flow alert', () => {
  // errorToTranslationKey does not touch `this`: call it without the DI graph.
  const toKey = (e: unknown): string | null =>
    (Oid4vciEngineService.prototype as unknown as { errorToTranslationKey: (e: unknown) => string | null })
      .errorToTranslationKey(e);

  it('shows no alert when the user cancels the passkey prompt', () => {
    expect(toKey(new PasskeyError('passkey_cancelled', 'get'))).toBeNull();
  });

  it('still explains a passkey timeout', () => {
    expect(toKey(new PasskeyError('passkey_timeout', 'get'))).toBe('auth.errors.passkey-timeout');
  });

  it('still reports a real passkey failure', () => {
    expect(toKey(new PasskeyError('passkey_security', 'get'))).toBe('auth.errors.passkey-security');
  });
});

describe('Oid4vciEngineService — issuer signature of the received credential', () => {
  const HOLDER_JWK = { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' };

  function setupFlow(credentialResponse: { status: number; credentialResponse: unknown }) {
    const keyStorageProvider = buildKeyStorageProviderMock();
    const getCredential = jest.fn().mockResolvedValue(credentialResponse);
    TestBed.configureTestingModule({
      providers: [
        Oid4vciEngineService,
        { provide: KeyStorageProvider, useValue: keyStorageProvider },
        { provide: ProofBuilderService, useValue: {} },
        { provide: JwtService, useValue: {} },
        { provide: CredentialOfferService, useValue: { getCredentialOfferFromCredentialOfferUri: jest.fn().mockResolvedValue({
          credentialConfigurationsIds: ['doctorid'],
          grant: { preAuthorizedCodeGrant: { 'pre-authorized_code': 'code' } },
        }) } },
        { provide: CredentialIssuerMetadataService, useValue: { getCredentialIssuerMetadataFromCredentialOffer: jest.fn().mockResolvedValue({
          credentialIssuer: 'https://issuer.example',
          credentialEndpoint: 'https://issuer.example/credential',
          credential_configurations_supported: { doctorid: { format: 'dc+sd-jwt', cryptographic_binding_methods_supported: ['jwk'] } },
        }) } },
        { provide: AuthorisationServerMetadataService, useValue: { getAuthorizationServerMetadataFromCredentialIssuerMetadata: jest.fn().mockResolvedValue({}) } },
        { provide: PreAuthorizedTokenService, useValue: { getPreAuthorizedToken: jest.fn().mockResolvedValue({ access_token: 'tok', token_type: 'bearer' }) } },
        { provide: LoaderService, useValue: { addLoadingProcess: jest.fn(), removeLoadingProcess: jest.fn() } },
        { provide: CredentialService, useValue: { getCredential } },
        { provide: LoaderHandledFlowService, useValue: { run: jest.fn((opts: { fn: () => Promise<unknown> }) => opts.fn()) } },
        { provide: AuthorizationCodeTokenService, useValue: {} },
        { provide: NonceService, useValue: {} },
        { provide: DpopService, useValue: {} },
        { provide: IssuerSignatureService, useValue: issuerSignatureMock },
        { provide: IssuanceConsentService, useValue: issuanceConsentMock },
      ],
    });
    const service = TestBed.inject(Oid4vciEngineService);
    jest.spyOn(service as any, 'issueProofJwt').mockResolvedValue({
      jwt: 'proof.jwt', publicKeyJwk: HOLDER_JWK, holderKeyId: 'holder-1', thumbprint: 'kid-1',
    });
    return { service, keyStorageProvider };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('refuses a credential whose issuer signature does not match', async () => {
    const { service, keyStorageProvider } = setupFlow({ status: 200, credentialResponse: { credentials: [{ credential: 'a.b.c~d~' }] } });
    (TestBed.inject(JwtService) as unknown as { extractJwtPayload: jest.Mock }).extractJwtPayload = jest.fn().mockReturnValue({ cnf: { jwk: HOLDER_JWK } });
    keyStorageProvider.isCnfBoundToPublicKey.mockResolvedValue(true);
    issuerSignatureMock.verifyEncoded.mockResolvedValue({ status: 'invalid', reason: 'signature does not match the issuer key' });

    const error = await service.performOid4vciFlow('openid-credential-offer://x').catch((e: unknown) => e);

    expect(issuerSignatureMock.verifyEncoded).toHaveBeenCalledWith('a.b.c~d~');
    expect(error).toBeInstanceOf(Oid4vciError);
    expect((error as Oid4vciError).translationKey).toBe('errors.credential-signature-invalid');
  });

  it('accepts a credential from an issuer outside the trust list; the card shows it as unverified', async () => {
    const { service, keyStorageProvider } = setupFlow({ status: 200, credentialResponse: { credentials: [{ credential: 'a.b.c' }] } });
    (TestBed.inject(JwtService) as unknown as { extractJwtPayload: jest.Mock }).extractJwtPayload = jest.fn().mockReturnValue({ cnf: { jwk: HOLDER_JWK } });
    keyStorageProvider.isCnfBoundToPublicKey.mockResolvedValue(true);
    issuerSignatureMock.verifyEncoded.mockResolvedValue({ status: 'untrusted' });

    await expect(service.performOid4vciFlow('openid-credential-offer://x')).resolves.toBeDefined();
  });
});

describe('Oid4vciEngineService — consent, loader and fresh proofs', () => {
  const ISSUER_METADATA = {
    credentialIssuer: 'https://issuer.example',
    credentialEndpoint: 'https://issuer.example/credential',
    nonceEndpoint: 'https://issuer.example/nonce',
    credential_configurations_supported: { doctorid: { format: 'dc+sd-jwt', cryptographic_binding_methods_supported: ['jwk'] } },
  };
  const HOLDER_JWK = { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' };

  function setupFlow(options: { prebuilt?: boolean } = {}) {
    const keyStorageProvider = buildKeyStorageProviderMock();
    keyStorageProvider.generateKeyPair.mockImplementation(async (_alg, keyId) => ({
      ...buildKeyInfo(keyId),
      publicKeyJwk: HOLDER_JWK,
      prebuiltJwsProof: options.prebuilt ? `proof-${keyId}` : undefined,
    }));
    keyStorageProvider.sign.mockResolvedValue(new Uint8Array([1, 2, 3]));
    keyStorageProvider.isCnfBoundToPublicKey.mockResolvedValue(true);
    const getPreAuthorizedToken = jest.fn().mockResolvedValue({ access_token: 'tok', token_type: 'DPoP' });
    const getCredential = jest.fn().mockResolvedValue({ status: 202, credentialResponse: {} });
    const fetchNonce = jest.fn().mockResolvedValueOnce('nonce-1').mockResolvedValueOnce('nonce-2');
    const issueProof = jest.fn().mockImplementation(async (_m: string, _u: string, _at: string, nonce?: string) => ({
      jwt: `dpop-${issueProof.mock.calls.length}-${nonce ?? 'none'}`,
    }));
    const loader = new LoaderService();

    TestBed.configureTestingModule({
      providers: [
        Oid4vciEngineService,
        { provide: KeyStorageProvider, useValue: keyStorageProvider },
        {
          provide: ProofBuilderService,
          useValue: { createHeaderAndPayload: (nonce: string) => ({ header: { alg: 'ES256' }, payload: { nonce } }) },
        },
        { provide: JwtService, useValue: { base64UrlEncode } },
        { provide: CredentialOfferService, useValue: { getCredentialOfferFromCredentialOfferUri: jest.fn().mockResolvedValue({
          credentialConfigurationsIds: ['doctorid'],
          grant: { preAuthorizedCodeGrant: { preAuthorizedCode: 'code' } },
        }) } },
        { provide: CredentialIssuerMetadataService, useValue: { getCredentialIssuerMetadataFromCredentialOffer: jest.fn().mockResolvedValue(ISSUER_METADATA) } },
        { provide: AuthorisationServerMetadataService, useValue: { getAuthorizationServerMetadataFromCredentialIssuerMetadata: jest.fn().mockResolvedValue({}) } },
        { provide: PreAuthorizedTokenService, useValue: { getPreAuthorizedToken } },
        { provide: LoaderService, useValue: loader },
        { provide: CredentialService, useValue: { getCredential } },
        {
          provide: LoaderHandledFlowService,
          useValue: {
            run: async (opts: { fn: () => Promise<unknown> }) => {
              loader.addLoadingProcess();
              try {
                return await opts.fn();
              } finally {
                loader.removeLoadingProcess();
              }
            },
          },
        },
        { provide: AuthorizationCodeTokenService, useValue: {} },
        { provide: NonceService, useValue: { fetchNonce } },
        { provide: DpopService, useValue: { issueProof } },
        { provide: IssuerSignatureService, useValue: issuerSignatureMock },
        { provide: IssuanceConsentService, useValue: issuanceConsentMock },
      ],
    });
    const service = TestBed.inject(Oid4vciEngineService);
    // The cnf check is covered above; these tests are about what happens before it.
    jest.spyOn(service as any, 'validateCredentialCnf').mockResolvedValue(undefined);
    return { service, keyStorageProvider, getPreAuthorizedToken, getCredential, fetchNonce, issueProof, loader };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('asks the user to accept the validated issuer before redeeming the offer', async () => {
    const { service, getPreAuthorizedToken } = setupFlow();
    let redeemedBeforeConsent: boolean | undefined;
    issuanceConsentMock.confirmIssuer.mockImplementation(async () => {
      redeemedBeforeConsent = getPreAuthorizedToken.mock.calls.length > 0;
      return true;
    });

    await service.performOid4vciFlow('openid-credential-offer://x');

    expect(issuanceConsentMock.confirmIssuer).toHaveBeenCalledWith(ISSUER_METADATA);
    expect(redeemedBeforeConsent).toBe(false);
    expect(getPreAuthorizedToken).toHaveBeenCalled();
  });

  it('stops without redeeming the offer, as a user cancellation, when the user declines', async () => {
    const { service, getPreAuthorizedToken, getCredential } = setupFlow();
    issuanceConsentMock.confirmIssuer.mockResolvedValue(false);

    const error = await service.performOid4vciFlow('openid-credential-offer://x').catch((e: unknown) => e);

    expect(error).toMatchObject({ code: 'user_cancelled' });
    expect(getPreAuthorizedToken).not.toHaveBeenCalled();
    expect(getCredential).not.toHaveBeenCalled();
  });

  it('does not take down the loader of another process when the token request fails', async () => {
    const { service, getPreAuthorizedToken, loader } = setupFlow();
    getPreAuthorizedToken.mockRejectedValue(new Oid4vciError('token failed'));
    loader.addLoadingProcess(); // another process still running

    await service.performOid4vciFlow('openid-credential-offer://x').catch(() => undefined);

    expect(loader.isLoading$()).toBe(true);
  });

  it('hides the loader while the user answers and shows it again afterwards', async () => {
    const { service, getPreAuthorizedToken, loader } = setupFlow();
    let loadingWhileAsking: boolean | undefined;
    getPreAuthorizedToken.mockImplementation(async () => {
      loadingWhileAsking = loader.isLoading$();
      return { access_token: 'tok', token_type: 'DPoP' };
    });

    await service.performOid4vciFlow('openid-credential-offer://x');

    expect(loadingWhileAsking).toBe(false);
    expect(loader.isLoading$()).toBe(false);
  });

  it('gives the credential service fresh proofs for a retry: new nonce, same key, DPoP with the server nonce', async () => {
    const { service, getCredential, fetchNonce, issueProof, keyStorageProvider } = setupFlow();

    await service.performOid4vciFlow('openid-credential-offer://x');
    const { jwtProof, dpopJwt, refreshProofs } = getCredential.mock.calls[0][0];
    const fresh = await refreshProofs({ dpopNonce: 'server-nonce' });

    expect(fetchNonce).toHaveBeenCalledTimes(2);
    expect(fresh.jwtProof).not.toBe(jwtProof);
    expect(new TextDecoder().decode(base64UrlDecode(fresh.jwtProof.split('.')[1]))).toContain('nonce-2');
    expect(keyStorageProvider.generateKeyPair).toHaveBeenCalledTimes(1);
    expect(keyStorageProvider.sign.mock.calls[1][0]).toBe(keyStorageProvider.sign.mock.calls[0][0]);
    expect(fresh.dpopJwt).not.toBe(dpopJwt);
    expect(issueProof).toHaveBeenLastCalledWith('POST', ISSUER_METADATA.credentialEndpoint, 'tok', 'server-nonce');
  });

  it('rebuilds a proof made by the service with a new key, and keeps that key for the attestation', async () => {
    const { service, getCredential, keyStorageProvider } = setupFlow({ prebuilt: true });
    getCredential.mockImplementation(async (params: { refreshProofs: (o: object) => Promise<unknown> }) => {
      await params.refreshProofs({});
      return { status: 202, credentialResponse: {} };
    });

    const payload = await service.performOid4vciFlow('openid-credential-offer://x');

    expect(keyStorageProvider.generateKeyPair).toHaveBeenCalledTimes(2);
    const secondKeyId = keyStorageProvider.generateKeyPair.mock.calls[1][1];
    expect(keyStorageProvider.generateKeyPair.mock.calls[1][2]).toMatchObject({ cNonce: 'nonce-2' });
    expect(payload.holderKeyId).toBe(secondKeyId);
  });
});
