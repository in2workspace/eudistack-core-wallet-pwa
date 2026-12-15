import { inject, Injectable } from '@angular/core';
import { CredentialOfferService } from './credential-offer.service';
import { CredentialIssuerMetadataService } from './credential-issuer-metadata.service';
import { AuthorisationServerMetadataService } from './authorisation-server-metadata.service';
import { PreAuthorizedTokenService } from './pre-authorized-token.service';
import { CredentialIssuerMetadata } from '../../models/dto/CredentialIssuerMetadata';
import { CredentialOffer } from '../../models/dto/CredentialOffer';
import { ProofBuilderService } from './proof-builder.service';
import { KeyStorageProvider, OID4VCIKeyGenContext } from '../../spi/key-storage.provider.service';
import { JwtService } from './jwt.service';
import { LoaderService } from 'src/app/shared/services/loader.service';
import { CredentialService } from './credential.service';
import { CredentialResponseWithStatus, CredentialResponseWithStatusCode } from '../../models/CredentialResponseWithStatus';
import { CredentialConfigurationContext } from '../../models/CredentialConfigurationContext';
import { FinalizeIssuancePayload } from '../../models/FinalizeIssuancePayload';
import { ProofJwtContext } from '../../models/ProofJwt';
import { Oid4vciError } from '../../models/error/Oid4vciError';
import { AppError } from 'src/app/core/models/error/AppError';
import { JwtParseError } from '../../models/error/JwtParseError';
import { LoaderHandledFlowService } from 'src/app/shared/services/loader-handled-flow.service';
import { AuthorizationCodeTokenService } from './authorization-code-token.service';
import { detectIssuanceProfile } from './issuance-profile.util';
import { NonceService } from './nonce.service';
import { DpopService } from './dpop.service';
import { TokenResponse } from '../../models/dto/TokenResponse';
import { environment } from 'src/environments/environment';
import { IssuerSignatureService } from 'src/app/core/services/issuer-signature.service';
import { IssuanceConsentService } from './issuance-consent.service';
import { CredentialRequestProofs } from './credential.service';

/** A proof of possession plus, when this app signed it, the key that signed it (to sign a fresh one). */
type IssuedProof = ProofJwtContext & { localSigningKeyId?: string };

@Injectable({ providedIn: 'root' })
export class Oid4vciEngineService {
  private readonly authorizationCodeTokenService = inject(AuthorizationCodeTokenService);
  private readonly authorisationServerMetadataService = inject(AuthorisationServerMetadataService);
  private readonly dpopService = inject(DpopService);
  private readonly credentialIssuerMetadataService = inject(CredentialIssuerMetadataService);
  private readonly credentialOfferService = inject(CredentialOfferService);
  private readonly credentialService = inject(CredentialService);
  private readonly jwtService = inject(JwtService);
  private readonly keyStorageProvider = inject(KeyStorageProvider);
  private readonly loader = inject(LoaderService);
  private readonly loaderHandledFlowService = inject(LoaderHandledFlowService);
  private readonly nonceService = inject(NonceService);
  private readonly preAuthorizedTokenService = inject(PreAuthorizedTokenService);
  private readonly proofBuilderService = inject(ProofBuilderService);
  private readonly issuerSignature = inject(IssuerSignatureService);
  private readonly issuanceConsent = inject(IssuanceConsentService);

  private initPromise: Promise<void> | null = null;



  public init(): Promise<void> {
    this.initPromise ??= this.checkBrowserCompatibilityWithKeyStorage();
    return this.initPromise;
  }

  public async performOid4vciFlow(credentialOfferUri: string): Promise<FinalizeIssuancePayload> {
    await this.init();

    return this.loaderHandledFlowService.run({
    logPrefix: '[Oid4vciEngine]',
    errorToTranslationKey: (e) => this.errorToTranslationKey(e),
    fn: async () => {

      // GET DATA FOR THE CREDENTIAL REQUEST
      const credentialOffer = await this.credentialOfferService.getCredentialOfferFromCredentialOfferUri(credentialOfferUri);

      const credentialIssuerMetadata = await this.credentialIssuerMetadataService.getCredentialIssuerMetadataFromCredentialOffer(credentialOffer);

      const authorisationServerMetadata = await this.authorisationServerMetadataService.getAuthorizationServerMetadataFromCredentialIssuerMetadata(credentialIssuerMetadata);

      // TOKEN ACQUISITION — branch by grant type, respecting preferred_grant config
      const profile = detectIssuanceProfile(authorisationServerMetadata);
      let tokenResponse: TokenResponse;

      // Loader hidden while the user answers; shown again in `finally`.
      this.loader.removeLoadingProcess();
      try {
        // Nothing is redeemed until the user accepts this (already validated) issuer.
        if (!(await this.issuanceConsent.confirmIssuer(credentialIssuerMetadata))) {
          throw new Oid4vciError('User declined the credential offer', { code: 'user_cancelled' });
        }

        if (this.shouldUsePreAuthorizedGrant(credentialOffer)) {
          tokenResponse = await this.preAuthorizedTokenService.getPreAuthorizedToken(
            credentialOffer, authorisationServerMetadata
          );
        } else {
          tokenResponse = await this.authorizationCodeTokenService.getToken(
            credentialOffer, authorisationServerMetadata, profile
          );
        }
      } finally {
        this.loader.addLoadingProcess();
      }

      const cfg = this.findCredentialConfigurationContext(credentialOffer, credentialIssuerMetadata);

      // OID4VCI 1.0 Final section 12.2.4: the Nonce Endpoint is published in the
      // Credential Issuer metadata.
      const nonceEndpoint = credentialIssuerMetadata.nonceEndpoint;

      const nonce = nonceEndpoint
        ? await this.nonceService.fetchNonce(nonceEndpoint)
        : '';

      const credentialIssuer = credentialIssuerMetadata.credentialIssuer;
      const proofParams = {
        credentialIssuer: credentialIssuer ?? '',
        credentialConfigurationId: cfg.credentialConfigurationId,
        format: cfg.format,
        supportedAlgs: cfg.supportedAlgs ?? ['ES256'],
      };
      let proof: IssuedProof | null = null;

      if (cfg.isCryptographicBindingSupported && credentialIssuer) {
        proof = await this.issueProofJwt({ ...proofParams, nonce, credentialId: `holder-${crypto.randomUUID()}` });
      }

      const format = cfg.format;
      const credentialConfigurationId = cfg.credentialConfigurationId;

      // GET CREDENTIAL (with DPoP proof if token is DPoP-bound)
      const credentialEndpoint = credentialIssuerMetadata.credentialEndpoint;
      const issueDpop = async (dpopNonce?: string): Promise<string | undefined> =>
        tokenResponse.token_type?.toLowerCase() === 'dpop' && credentialEndpoint
          ? (await this.dpopService.issueProof('POST', credentialEndpoint, tokenResponse.access_token, dpopNonce)).jwt
          : undefined;

      // Every retry gets fresh proofs (new nonce, iat and jti), never the ones already sent.
      const refreshProofs = async (options: { dpopNonce?: string }): Promise<CredentialRequestProofs> => {
        if (proof) {
          const freshNonce = nonceEndpoint ? await this.nonceService.fetchNonce(nonceEndpoint) : '';
          proof = await this.reissueProofJwt(proof, { ...proofParams, nonce: freshNonce });
        }
        return { jwtProof: proof?.jwt ?? null, dpopJwt: await issueDpop(options.dpopNonce) };
      };

      const credentialResponseWithStatus = await this.credentialService.getCredential({
        jwtProof: proof?.jwt ?? null,
        tokenResponse,
        credentialIssuerMetadata,
        format,
        credentialConfigurationId,
        dpopJwt: await issueDpop(),
        refreshProofs,
      });

      // The proof sent last is the one whose key the credential is bound to.
      const sentProof = proof as IssuedProof | null;
      const jwtProof = sentProof?.jwt ?? null;
      const proofPublicJwk = sentProof?.publicKeyJwk ?? null;
      const holderKeyId = sentProof?.holderKeyId;
      const holderKid = sentProof?.thumbprint;

      // VALIDATE CNF FROM THE API RESPONSE
      if (jwtProof && proofPublicJwk) {
        await this.validateCredentialCnf(credentialResponseWithStatus, jwtProof, proofPublicJwk);
      }else{
        console.warn("Skipping cnf validation since no proof JWT was generated.");
      }

      // Invalid signatures are rejected; untrusted issuers are accepted and shown as such.
      await this.rejectForgedCredential(credentialResponseWithStatus);

      const credentialResponseWithStatusCode: CredentialResponseWithStatusCode = {
        statusCode: credentialResponseWithStatus.status, ...credentialResponseWithStatus
      }

      const tokenObtainedAt = Math.floor(Date.now() / 1000);

      return {
        credentialResponseWithStatus: credentialResponseWithStatusCode,
        tokenResponse,
        issuerMetadata: credentialIssuerMetadata,
        authorisationServerMetadata,
        tokenObtainedAt,
        format,
        credentialConfigurationId,
        holderKeyId,
        holderKid,
        holder_public_jwk: proofPublicJwk ?? undefined,
      };
    }});

  }

  private shouldUsePreAuthorizedGrant(credentialOffer: CredentialOffer): boolean {
    const hasPreAuth = !!credentialOffer.grant?.preAuthorizedCodeGrant;
    const hasAuthCode = !!credentialOffer.grant?.authorizationCodeGrant;
    const preferred = environment.preferred_grant;

    if (preferred === 'pre-authorized_code' && hasPreAuth) return true;
    if (preferred === 'authorization_code' && hasAuthCode) return false;

    // 'auto' or preferred grant not available: fallback to pre-authorized if no auth code
    return !hasAuthCode;
  }

  private async checkBrowserCompatibilityWithKeyStorage(): Promise<void> {
    await this.keyStorageProvider.init();
  }

  private errorToTranslationKey(e: unknown): string | null {
  if (e instanceof AppError) {
    // The user dismissed the prompt on purpose: nothing went wrong, nothing to alert.
    if (e.code === 'user_cancelled' || e.code === 'passkey_cancelled') return null;
    return e.translationKey ?? 'errors.default';
  }
  return 'errors.default';
}

  private async rejectForgedCredential(credentialResponseWithStatus: CredentialResponseWithStatus): Promise<void> {
    const credential = credentialResponseWithStatus.credentialResponse.credentials?.[0]?.credential;
    if (typeof credential !== 'string') return;
    const signature = await this.issuerSignature.verifyEncoded(credential);
    if (signature.status === 'invalid') {
      throw new Oid4vciError(`Credential issuer signature is not valid (${signature.reason ?? 'unknown reason'})`, {
        translationKey: 'errors.credential-signature-invalid',
      });
    }
  }

  private async validateCredentialCnf(
    credentialResponseWithStatus: CredentialResponseWithStatus,
    jwtProof: string | null,
    proofPublicJwk: JsonWebKey | null
  ): Promise<void> {
    if (!jwtProof || !proofPublicJwk) {
      console.warn("Skipping cnf validation since no proof JWT was generated.");
      return;
    }

    const credentialJwt = credentialResponseWithStatus.credentialResponse.credentials?.[0].credential;
    if (!credentialJwt || typeof credentialJwt !== 'string') {
      throw new Oid4vciError('Credential cnf validation failed (missing credential JWT)', {
        translationKey: 'errors.credential-validation-failed',
      });
    }

    let payload: any;
    try {
      payload = this.jwtService.extractJwtPayload(credentialJwt);
    } catch (e: unknown) {
      if (e instanceof JwtParseError) {
        throw new Oid4vciError('Credential JWT payload could not be parsed', {
          cause: e,
          translationKey: 'errors.invalid-jwt',
        });
      }
      throw e;
    }
    const cnf = payload?.cnf;

    const isCnfValid = await this.keyStorageProvider.isCnfBoundToPublicKey(cnf, proofPublicJwk);
    if (!isCnfValid) {
        throw new Oid4vciError("Credential cnf validation failed (cnf mismatch)", {
          translationKey: 'errors.credential-validation-failed',
        });
    }

  }

  private findCredentialConfigurationContext(
    credentialOffer: CredentialOffer,
    credentialIssuerMetadata: CredentialIssuerMetadata
  ): CredentialConfigurationContext {
    const ids = credentialOffer.credentialConfigurationsIds;
    if (!ids || ids.length === 0) {
        throw new Oid4vciError('Invalid credential offer (missing credentialConfigurationIds)', {
          translationKey: 'errors.invalid-credentialOffer',
        });
    }

    // todo handle multiple credential configurations
    const credentialConfigurationId = ids[0];

    const configs = credentialIssuerMetadata.credential_configurations_supported;
    if (!configs) {
        throw new Oid4vciError('Invalid issuer metadata (missing credential_configurations_supported)', {
          translationKey: 'errors.invalid-issuerMetadata',
        });
    }

    const configuration = configs[credentialConfigurationId];
    if (!configuration) {
        throw new Oid4vciError(`Invalid issuer metadata (unknown configuration id: ${credentialConfigurationId})`, {
          translationKey: 'errors.invalid-issuerMetadata',
        });
    }

    const format = configuration.format;
    if (!format) {
        throw new Oid4vciError(`Invalid issuer metadata (missing format for configuration id: ${credentialConfigurationId})`, {
          translationKey: 'errors.invalid-issuerMetadata',
        });
    }

    const methods = configuration.cryptographic_binding_methods_supported;
    const isCryptographicBindingSupported = !!(methods && methods.length > 0);
    const supportedAlgs: string[] =
      (configuration as any).proof_types_supported?.jwt?.proof_signing_alg_values_supported ?? ['ES256'];

    return {
      credentialConfigurationId,
      configuration,
      format,
      isCryptographicBindingSupported,
      supportedAlgs,
    };
  }

  /** Fresh proof for a retry: same key if this app signed it, otherwise a new one. */
  private async reissueProofJwt(
    previous: IssuedProof,
    params: { nonce: string; credentialIssuer: string; credentialConfigurationId: string; format?: string; supportedAlgs?: string[] }
  ): Promise<IssuedProof> {
    if (previous.localSigningKeyId) {
      return {
        ...previous,
        jwt: await this.signProofJwt(previous.localSigningKeyId, previous.publicKeyJwk, params.nonce, params.credentialIssuer),
      };
    }
    return this.issueProofJwt({ ...params, credentialId: `holder-${crypto.randomUUID()}` });
  }

  private async signProofJwt(keyId: string, publicKeyJwk: JsonWebKey, nonce: string, credentialIssuer: string): Promise<string> {
    const headerAndPayload = this.proofBuilderService.createHeaderAndPayload(nonce, credentialIssuer, publicKeyJwk);
    const signingInput = this.composeSigningInput(headerAndPayload);
    const signature = await this.keyStorageProvider.sign(keyId, new TextEncoder().encode(signingInput));
    return `${signingInput}.${this.jwtService.base64UrlEncode(signature)}`;
  }

  private async issueProofJwt(params: { nonce: string; credentialIssuer: string; credentialConfigurationId: string; format?: string; supportedAlgs?: string[]; credentialId: string }): Promise<IssuedProof> {
    const keyId = params.credentialId;
    const context: OID4VCIKeyGenContext | undefined = params.format
      ? {
          credentialId: keyId,
          format: params.format,
          supportedAlgs: params.supportedAlgs ?? ['ES256'],
          issuerIdentifier: params.credentialIssuer,
          cNonce: params.nonce || undefined,
        }
      : undefined;
    const keyInfo = await this.keyStorageProvider.generateKeyPair('ES256', keyId, context);

    // Server mode: EBW already signed the proof internally — use it directly.
    if (keyInfo.prebuiltJwsProof) {
      return {
        jwt: keyInfo.prebuiltJwsProof,
        publicKeyJwk: keyInfo.publicKeyJwk,
        thumbprint: keyInfo.kid,
        holderKeyId: keyInfo.keyId,
      };
    }

    const publicKeyJwk = keyInfo.publicKeyJwk;

    return {
      jwt: await this.signProofJwt(keyInfo.keyId, publicKeyJwk, params.nonce, params.credentialIssuer),
      publicKeyJwk,
      thumbprint: keyInfo.kid,
      localSigningKeyId: keyInfo.keyId,
    };
  }

  private composeSigningInput(parts: { header: unknown; payload: unknown }): string {
    const enc = new TextEncoder();
    const headerB64 = this.jwtService.base64UrlEncode(enc.encode(JSON.stringify(parts.header)));
    const payloadB64 = this.jwtService.base64UrlEncode(enc.encode(JSON.stringify(parts.payload)));
    return `${headerB64}.${payloadB64}`;
  }

}