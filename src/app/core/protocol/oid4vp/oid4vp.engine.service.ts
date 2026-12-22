import { inject, Injectable } from '@angular/core';
import { VCReply } from 'src/app/core/models/verifiable-credential-reply';
import { KeyStorageProvider } from '../../spi/key-storage.provider.service';
import { firstValueFrom } from 'rxjs';
import { JwtService } from '../oid4vci/jwt.service';
import { SdJwtParserService } from '../oid4vci/sd-jwt-parser.service';
import { v4 as uuidv4 } from "uuid";
import { VerifiablePresentation } from '../../models/VerifiablePresentation';
import { AppError } from 'src/app/core/models/error/AppError';
import { Oid4vpError } from '../../models/error/Oid4vpError';
import { isCredentialRevokedResponse, wrapOid4vpHttpError } from 'src/app/shared/helpers/http-error-message';
import { WalletService } from 'src/app/core/services/wallet.service';
import { LoaderHandledFlowService } from 'src/app/shared/services/loader-handled-flow.service';
import { CredentialCacheService } from 'src/app/shared/services/credential-cache.service';
import { ActivityService } from 'src/app/core/services/activity.service';
import { didKeyToJwk } from '../../utils/did-key.utils';
import { resolveVerifierRedirect, VerifierRedirect } from './verifier-redirect.util';
import { resolveCounterpartyName } from 'src/app/shared/utils/activity-format.util';

/** `redirectUri`: page the Verifier asked the Wallet to open (OpenID4VP 1.0 §8.2), already validated; `null` if none. */
export interface PresentationOutcome {
  redirectUri: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class Oid4vpEngineService {

  private readonly jwtService = inject(JwtService);
  private readonly sdJwtParser = inject(SdJwtParserService);
  private readonly keyStorageProvider = inject(KeyStorageProvider);
  private readonly loaderHandledFlowService = inject(LoaderHandledFlowService);
  private readonly walletService = inject(WalletService);
  private readonly credentialCacheService = inject(CredentialCacheService);
  private readonly activityService = inject(ActivityService);

  /** True when signing the presentation asks the holder for the passkey (PRF custody). */
  public get asksForPasskey(): boolean {
    return this.keyStorageProvider.asksForPasskey;
  }

  public async declineAuthorizationRequest(responseUri: string, state: string): Promise<string | null> {
    try {
      const body = await firstValueFrom(
        this.walletService.postOid4vpErrorResponse(responseUri, state, 'access_denied')
      );
      const redirect = resolveVerifierRedirect(body, responseUri);
      return redirect.kind === 'follow' ? redirect.url : null;
    } catch (e: unknown) {
      console.warn('[OID4VP] The Verifier did not take the access_denied response.', e);
      return null;
    }
  }

  public async buildVerifiablePresentationWithSelectedVCs(selectorResponse: VCReply): Promise<PresentationOutcome> {
    console.info('Starting OID4VP flow.');

    return this.loaderHandledFlowService.run({
      logPrefix: '[Oid4vpEngine]',
      errorToTranslationKey: (e) => this.errorToTranslationKey(e),
      fn: async () => {
        let redirect: VerifierRedirect;
        console.debug('[OID4VP] Step 1: Getting signed VC from credential...');
        const selectedVC = this.extractSignedVcJwt(selectorResponse);
        console.debug('[OID4VP] Step 1 OK: Got signed VC');

        console.debug('[OID4VP] Step 2: Parsing VC JWT payload...');
        const credentialPayload = this.extractJwtPayloadOrThrow(selectedVC, 'Selected credential JWT payload could not be parsed');
        console.debug('[OID4VP] Step 2 OK: Parsed payload. Keys:', Object.keys(credentialPayload));

        console.debug('[OID4VP] Step 3: Resolving holder JWK...');
        const holderJwk = await this.resolveHolderJwk(credentialPayload);
        if (!holderJwk) {
          console.error('[OID4VP] FAIL: Cannot resolve holder JWK. cnf=', credentialPayload?.cnf, 'Full payload=', credentialPayload);
          throw new Oid4vpError('Missing holder key in selected credential (no cnf.jwk, cnf.kid, or mandate.mandatee.id)', {
            translationKey: 'errors.credential-validation-failed',
          });
        }
        console.debug('[OID4VP] Step 3 OK: holder JWK resolved');

        if (this.sdJwtParser.isSdJwt(selectedVC)) {
          console.debug('[OID4VP] Detected SD-JWT credential, using KB-JWT presentation.');
          redirect = await this.presentSdJwt(selectedVC, holderJwk, selectorResponse);
          await this.logPresentedActivity(selectorResponse, this.deriveSharedAttributeNames(selectedVC));
        } else {
          console.debug('[OID4VP] Step 4: Checking credentialSubject.id...');
          const credentialSubjectId = credentialPayload?.vc?.credentialSubject?.id   // VCDM 1.1 (vc wrapper)
            ?? credentialPayload?.credentialSubject?.id                              // VCDM 2.0 (no vc wrapper)
            ?? credentialPayload?.sub;                                               // JWT sub claim fallback
          if (!credentialSubjectId) {
            console.error('[OID4VP] FAIL: Missing holder id. vc=', credentialPayload?.vc, 'credentialSubject=', credentialPayload?.credentialSubject);
            throw new Oid4vpError('Missing holder id in selected credential', {
              translationKey: 'errors.credential-validation-failed',
            });
          }
          console.debug('[OID4VP] Step 4 OK: credentialSubject.id=', credentialSubjectId);
          redirect = await this.presentJwtVc(selectedVC, credentialSubjectId, holderJwk, selectorResponse);
          await this.logPresentedActivity(selectorResponse);
        }

        if (redirect.kind === 'refused') {
          throw new Oid4vpError('The Verifier answered with a redirect_uri the wallet must not follow', {
            translationKey: 'errors.verifier-redirect-refused',
          });
        }
        console.info('OID4VP flow completed successfully.');
        return { redirectUri: redirect.kind === 'follow' ? redirect.url : null };
      }});
  }

  // ── JWT-VC presentation (existing flow) ────────────────────────────

  private async presentJwtVc(
    selectedVC: string,
    credentialSubjectId: string,
    publicKey: JsonWebKey,
    selectorResponse: VCReply
  ): Promise<VerifierRedirect> {
    const verifiablePresentation = this.createVerifiablePresentation(selectedVC, credentialSubjectId);
    const aud = selectorResponse.clientId ?? selectorResponse.redirectUri;
    const issueTime = Math.floor(Date.now() / 1000);

    const vpJwtPayload = {
      id: verifiablePresentation.id,
      iss: credentialSubjectId,
      sub: credentialSubjectId,
      aud,
      nbf: issueTime,
      iat: issueTime,
      exp: issueTime + (3 * 60),
      vp: verifiablePresentation,
      nonce: selectorResponse.nonce,
    };

    console.debug('[OID4VP] Step 5: Resolving signing key...');
    const thumbprint = await this.keyStorageProvider.computeJwkThumbprint(publicKey);
    const keyId = await this.findKeyId(thumbprint, selectorResponse);
    console.debug('[OID4VP] Step 5 OK: keyId resolved');

    console.debug('[OID4VP] Step 6: Signing VP JWT...');
    const signedVpJwt = await this.signJwt({ alg: 'ES256', typ: 'JWT', kid: thumbprint, jwk: publicKey }, vpJwtPayload, keyId);
    console.debug('[OID4VP] Step 6 OK: VP signed');

    const vpToken = this.createJwtVcVpToken(signedVpJwt, selectorResponse);

    console.debug('[OID4VP] Step 7: Posting auth response to', selectorResponse.redirectUri);
    return this.postAuthorizationResponse(selectorResponse.redirectUri, selectorResponse.state, vpToken);
  }

  // ── SD-JWT presentation with KB-JWT ────────────────────────────────

  private async presentSdJwt(
    sdJwtCompact: string,
    publicKey: JsonWebKey,
    selectorResponse: VCReply
  ): Promise<VerifierRedirect> {
    console.debug('[OID4VP-SDJWT] Resolving signing key...');
    const thumbprint = await this.keyStorageProvider.computeJwkThumbprint(publicKey);
    const keyId = await this.findKeyId(thumbprint, selectorResponse);

    console.debug('[OID4VP-SDJWT] Building KB-JWT...');
    const sdHash = await this.computeSdHash(sdJwtCompact);
    const aud = selectorResponse.clientId ?? selectorResponse.redirectUri;
    const iat = Math.floor(Date.now() / 1000);

    const kbJwtHeader = { alg: 'ES256', typ: 'kb+jwt' };
    const kbJwtPayload = { iat, aud, nonce: selectorResponse.nonce, sd_hash: sdHash };

    const kbJwt = await this.signJwt(kbJwtHeader, kbJwtPayload, keyId);
    console.debug('[OID4VP-SDJWT] KB-JWT signed');

    // SD-JWT presentation: <issuer-jwt>~<disc1>~...~<kb-jwt>
    // sdJwtCompact already ends with '~', so just append kbJwt
    const sdJwtPresentation = sdJwtCompact + kbJwt;

    const vpToken = this.createSdJwtVpToken(sdJwtPresentation, selectorResponse);

    console.debug('[OID4VP-SDJWT] Posting auth response to', selectorResponse.redirectUri);
    return this.postAuthorizationResponse(selectorResponse.redirectUri, selectorResponse.state, vpToken);
  }

  private async computeSdHash(sdJwtCompact: string): Promise<string> {
    const bytes = new TextEncoder().encode(sdJwtCompact);
    const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
    return this.jwtService.base64UrlEncode(new Uint8Array(hashBuffer));
  }

  // ── VP token building ──────────────────────────────────────────────

  private createJwtVcVpToken(signedVpJwt: string, selectorResponse: VCReply): string {
    if (selectorResponse.dcqlQuery) {
      const credQueryId = this.resolveMatchedCredentialQueryId(selectorResponse, 'jwt_vc_json');
      const dcqlVpToken = { [credQueryId]: [signedVpJwt] };
      return btoa(JSON.stringify(dcqlVpToken));
    }
    return btoa(signedVpJwt);
  }

  private createSdJwtVpToken(sdJwtPresentation: string, selectorResponse: VCReply): string {
    if (selectorResponse.dcqlQuery) {
      const credQueryId = this.resolveMatchedCredentialQueryId(selectorResponse, 'dc+sd-jwt');
      const dcqlVpToken = { [credQueryId]: sdJwtPresentation };
      return btoa(JSON.stringify(dcqlVpToken));
    }
    return btoa(sdJwtPresentation);
  }

  private resolveMatchedCredentialQueryId(selectorResponse: VCReply, format: string): string {
    const dcqlQuery = selectorResponse.dcqlQuery!;
    const selectedVc = selectorResponse.selectedVcList[0];

    for (const credQuery of dcqlQuery.credentials) {
      if (credQuery.format !== format) continue;

      if (format === 'jwt_vc_json') {
        const credDef = credQuery.meta?.['credential_definition'] as Record<string, unknown> | undefined;
        const requiredTypes = credDef?.['type'] as string[] | undefined;
        if (!requiredTypes || requiredTypes.every(t => selectedVc?.type?.includes(t as any))) {
          return credQuery.id;
        }
      }

      if (format === 'dc+sd-jwt') {
        const vctValues = credQuery.meta?.['vct_values'] as string[] | undefined;
        if (!vctValues || selectedVc?.type?.some((t: string) => vctValues.includes(t))) {
          return credQuery.id;
        }
      }
    }

    return dcqlQuery.credentials[0]?.id ?? 'default';
  }

  // ── Shared helpers ─────────────────────────────────────────────────

  /** Records a 'presented' activity entry once the presentation has been posted successfully (AD-2, NFR-P-02). */
  private async logPresentedActivity(selectorResponse: VCReply, sharedAttributes?: string[]): Promise<void> {
    const selectedVc = selectorResponse.selectedVcList[0];
    const credName = selectedVc?.name ?? selectedVc?.type?.[0] ?? 'Unknown';
    const counterparty = resolveCounterpartyName(selectorResponse);
    await this.activityService.log('presented', credName, counterparty, undefined, sharedAttributes);
  }

  /**
   * Derives the disclosed claim names from a presented SD-JWT credential
   * (AD-2). Excludes registered JWT/SD-JWT-VC claims that are not
   * end-user attributes. Non-fatal: parsing failures degrade to EC-01
   * (no shared attributes recorded) rather than aborting presentation.
   */
  private deriveSharedAttributeNames(sdJwtCompact: string): string[] {
    const REGISTERED_CLAIMS = new Set(['iss', 'iat', 'exp', 'cnf', 'vct']);
    try {
      const { payload } = this.sdJwtParser.reconstructClaims(sdJwtCompact);
      return Object.keys(payload).filter(
        (name) => !REGISTERED_CLAIMS.has(name) && !name.startsWith('_sd')
      );
    } catch (e: unknown) {
      console.warn('[OID4VP] Could not derive shared attribute names, degrading to EC-01', e);
      return [];
    }
  }

  private extractSignedVcJwt(selectorResponse: VCReply): string {
    const selectedVc = selectorResponse.selectedVcList[0];

    if (!selectedVc) {
      throw new Oid4vpError('No VC available for presentation', {
        translationKey: 'errors.no-credentials-available',
      });
    }

    const signedJwt = this.credentialCacheService.extractSignedJwt(selectedVc);
    if (!signedJwt) {
      throw new Oid4vpError('Selected credential does not have a signed JWT (credentialEncoded)', {
        translationKey: 'errors.credential-validation-failed',
      });
    }
    return signedJwt;
  }

  /**
   * The key of the attestation the user chose: with server and passkey custody, its `holder_key_id`;
   * in the browser, the key whose thumbprint is the `cnf` of the attestation.
   */
  private async findKeyId(thumbprint: string, selectorResponse: VCReply): Promise<string> {
    const keyId = selectorResponse.selectedVcList[0]?.holder_key_id
      ?? await this.keyStorageProvider.resolveKeyIdByKid(thumbprint);
    if (!keyId) {
      console.error('[OID4VP] FAIL: No local key for thumbprint=', thumbprint);
      throw new Oid4vpError(`No local key found for kid=${thumbprint}`, {
        translationKey: 'errors.key-not-found',
      });
    }
    return keyId;
  }

  private async signJwt(header: Record<string, unknown>, payload: Record<string, unknown>, keyId: string): Promise<string> {
    // Server mode: delegate full JWS construction (header + payload + sig) to the EBW.
    if (this.keyStorageProvider.buildPresentationJws) {
      const signingType = header['typ'] === 'kb+jwt' ? 'KB_JWT' : 'VP_ENVELOPE';
      return this.keyStorageProvider.buildPresentationJws(keyId, payload, signingType);
    }

    const encodedHeader = this.jwtService.base64UrlEncode(new TextEncoder().encode(JSON.stringify(header)));
    const encodedPayload = this.jwtService.base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));

    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const signingBytes = new TextEncoder().encode(signingInput);

    const signature = await this.keyStorageProvider.sign(keyId, signingBytes);

    if (signature.length !== 64) {
      throw new Oid4vpError(`Unexpected signature length: ${signature.length}`, {
        translationKey: 'errors.browser-storage-operation-failed',
      });
    }

    const encodedSignature = this.jwtService.base64UrlEncode(signature);
    return `${encodedHeader}.${encodedPayload}.${encodedSignature}`;
  }

  private errorToTranslationKey(e: unknown): string | null {
    if (e instanceof AppError) {
      // The user dismissed the prompt on purpose: nothing went wrong, nothing to alert.
      if (e.code === 'user_cancelled' || e.code === 'passkey_cancelled') return null;
      return e.translationKey ?? 'errors.default';
    }
    return 'errors.default';
  }

  private async postAuthorizationResponse(
    redirectUri: string,
    state: string,
    vpToken: string
  ): Promise<VerifierRedirect> {
    try {
      const body = await firstValueFrom(
        this.walletService.postOid4vpAuthorizationResponse(
          redirectUri,
          state,
          vpToken
        )
      );
      return resolveVerifierRedirect(body, redirectUri);
    } catch (e: unknown) {
      wrapOid4vpHttpError(e, 'Failed to post authorization response to verifier', {
        translationKey: isCredentialRevokedResponse(e)
          ? 'errors.credential-revoked'
          : 'errors.verifier-post-failed',
      });
    }
  }

  private createVerifiablePresentation(credential: string, holderId: string): VerifiablePresentation {
    return {
      id: `urn:uuid:${uuidv4()}`,
      holder: holderId,
      '@context': ["https://www.w3.org/2018/credentials/v1"],
      type: ["VerifiablePresentation"],
      verifiableCredential: [credential],
    };
  }

  private extractJwtPayloadOrThrow(jwt: string, contextMsg: string): any {
    try {
      return this.jwtService.extractJwtPayload(jwt) as any;
    } catch (e: unknown) {
      throw new Oid4vpError(contextMsg, {
        cause: e,
        translationKey: 'errors.invalid-jwt',
      });
    }
  }

  /**
   * Resolves the holder public JWK from a VC JWT payload using the same
   * fallback chain as the verifier's CryptographicBindingValidator:
   *   1. cnf.jwk  — current SD-JWT VC standard
   *   2. cnf.kid  — legacy format (did:key URI)
   *   3. mandate.mandatee.id — W3C (credentialSubject.mandate) or SD-JWT flat (top-level mandate)
   */
  private async resolveHolderJwk(payload: any): Promise<JsonWebKey | null> {
    if (payload?.cnf?.jwk) return payload.cnf.jwk as JsonWebKey;

    const cnfKid: unknown = payload?.cnf?.kid;
    if (typeof cnfKid === 'string' && cnfKid.startsWith('did:key:'))
      return didKeyToJwk(this.normalizeDid(cnfKid));

    const mandateeId: unknown = payload?.vc?.credentialSubject?.mandate?.mandatee?.id
      ?? payload?.mandate?.mandatee?.id;
    if (typeof mandateeId === 'string' && mandateeId.startsWith('did:key:'))
      return didKeyToJwk(this.normalizeDid(mandateeId));

    return null;
  }

  private normalizeDid(did: string): string {
    const fragmentIndex = did.indexOf('#');
    return fragmentIndex !== -1 ? did.substring(0, fragmentIndex) : did;
  }
}
