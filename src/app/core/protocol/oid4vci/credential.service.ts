import { inject, Injectable } from '@angular/core';
import { TokenResponse } from '../../models/dto/TokenResponse';
import { CredentialIssuerMetadata } from '../../models/dto/CredentialIssuerMetadata';
import { HttpClient, HttpHeaders, HttpResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { CredentialResponseWithStatus } from '../../models/CredentialResponseWithStatus';
import { CredentialRequest } from '../../models/CredentialRequest';
import { CredentialResponse } from '../../models/dto/CredentialResponse';
import { JWT_VC_JSON, DC_SD_JWT } from 'src/app/core/constants/jwt.constants';
import { WalletService } from 'src/app/core/services/wallet.service';
import { Oid4vciError } from '../../models/error/Oid4vciError';
import { wrapOid4vciHttpError } from 'src/app/shared/helpers/http-error-message';
import { HttpErrorResponse } from '@angular/common/http';
import { AppError } from 'src/app/core/models/error/AppError';

function isServerError(e: unknown): boolean {
  return e instanceof Oid4vciError && e.cause instanceof HttpErrorResponse && e.cause.status >= 500;
}

/** The signed proofs that go with one credential request. */
export interface CredentialRequestProofs {
  jwtProof: string | null;
  dpopJwt?: string;
}

/** Builds fresh proofs (new jti/iat/nonce) for a retry. */
export type CredentialProofRefresher = (options: { dpopNonce?: string }) => Promise<CredentialRequestProofs>;

@Injectable({ providedIn: 'root' })
export class CredentialService {
  private readonly http = inject(HttpClient);
  private readonly walletService = inject(WalletService);

  public async getCredential(params: {
    jwtProof: string | null;
    tokenResponse: TokenResponse;
    credentialIssuerMetadata: CredentialIssuerMetadata;
    format: string;
    credentialConfigurationId: string;
    dpopJwt?: string;
    refreshProofs?: CredentialProofRefresher;
  }): Promise<CredentialResponseWithStatus> {

    const request = this.createCredentialRequest({
      jwtProof: params.jwtProof,
      format: params.format,
      credentialConfigurationId: params.credentialConfigurationId,
    });

    const accessToken = params.tokenResponse.access_token;
    const endpoint = params.credentialIssuerMetadata.credentialEndpoint;

    if (accessToken === undefined || endpoint === undefined) {
      const baseMsg = `Missing access token (${accessToken}) or credential endpoint (${endpoint})`;
      throw new Oid4vciError(baseMsg, {
        translationKey: 'errors.cannot-get-VC',
      });
    }

    return await this.postCredentialRequestWithRetry({
      accessToken,
      endpoint,
      body: request,
      tokenType: params.tokenResponse.token_type,
      dpopJwt: params.dpopJwt,
      refreshProofs: params.refreshProofs,
      rebuildBody: (jwtProof) => this.createCredentialRequest({
        jwtProof,
        format: params.format,
        credentialConfigurationId: params.credentialConfigurationId,
      }),
    });
  }

  private createCredentialRequest(params: {
    jwtProof: string | null;
    format: string;
    credentialConfigurationId: string;
  }): CredentialRequest {
    if (!params.credentialConfigurationId) {
      throw new Oid4vciError('Credential configuration id not provided', {
        translationKey: 'errors.invalid-credential-configuration',
      });
    }

    const SUPPORTED_FORMATS = [JWT_VC_JSON, DC_SD_JWT];
    if (!SUPPORTED_FORMATS.includes(params.format)) {
      throw new Oid4vciError(`Format not supported: ${params.format}`, {
        translationKey: 'errors.unsupported-credential-format',
      });
    }

    const request: CredentialRequest = {
      format: params.format,
      credential_configuration_id: params.credentialConfigurationId,
    };

    if (params.jwtProof && params.jwtProof.trim().length > 0) {
      request.proof = {
        proof_type: 'jwt',
        jwt: params.jwtProof,
      };
    }

    return request;
  }

  private static readonly MAX_RETRIES = 2;
  private static readonly RETRY_DELAYS_MS = [3000, 6000];

  private async postCredentialRequestWithRetry(params: {
    accessToken: string;
    endpoint: string;
    body: CredentialRequest;
    tokenType?: string;
    dpopJwt?: string;
    refreshProofs?: CredentialProofRefresher;
    rebuildBody: (jwtProof: string | null) => CredentialRequest;
  }): Promise<CredentialResponseWithStatus> {
    let body = params.body;
    let dpopJwt = params.dpopJwt;
    let serverErrorRetries = 0;
    let dpopNonce: string | undefined;
    let dpopNonceAnswered = false;
    // Signed proofs are never replayed: without a rebuild function, no retry.
    const carriesProofs = !!body.proof || !!dpopJwt;
    const canRetry = !!params.refreshProofs || !carriesProofs;

    for (;;) {
      try {
        return await this.postCredentialRequest({ ...params, body, dpopJwt });
      } catch (e: unknown) {
        const retry = this.retryFor(e, {
          dpopJwt,
          dpopNonceAnswered,
          serverErrorRetries,
          canRetry,
          canRefresh: !!params.refreshProofs,
        });
        if (!retry) {
          throw this.finalError(e);
        }

        if (retry.dpopNonce) {
          dpopNonceAnswered = true;
          dpopNonce = retry.dpopNonce;
        } else {
          await new Promise(r => setTimeout(r, CredentialService.RETRY_DELAYS_MS[serverErrorRetries]));
          serverErrorRetries++;
        }

        if (params.refreshProofs) {
          const proofs = await params.refreshProofs({ dpopNonce });
          body = params.rebuildBody(proofs.jwtProof);
          dpopJwt = proofs.dpopJwt;
        }
      }
    }
  }

  /** A retry with the nonce the server asked for, a retry after a server error, or null. */
  private retryFor(
    e: unknown,
    state: {
      dpopJwt?: string;
      dpopNonceAnswered: boolean;
      serverErrorRetries: number;
      canRetry: boolean;
      canRefresh: boolean;
    },
  ): { dpopNonce?: string } | null {
    const askedNonce = state.dpopJwt ? this.dpopNonceChallenge(e) : null;
    if (askedNonce && !state.dpopNonceAnswered && state.canRefresh) return { dpopNonce: askedNonce };
    if (isServerError(e) && state.serverErrorRetries < CredentialService.MAX_RETRIES && state.canRetry) return {};
    return null;
  }

  private finalError(e: unknown): unknown {
    if (isServerError(e)) {
      return new Oid4vciError('Credential request failed after retries (possible signing issue)', {
        cause: (e as Oid4vciError).cause,
        translationKey: 'errors.signing-failed',
      });
    }
    return e;
  }

  /** DPoP-Nonce of a `use_dpop_nonce` error (RFC 9449 §9), or null. */
  private dpopNonceChallenge(e: unknown): string | null {
    const http = e instanceof AppError && e.cause instanceof HttpErrorResponse ? e.cause : null;
    if (!http || (http.status !== 401 && http.status !== 400)) return null;
    const body: unknown = http.error;
    const inBody = typeof body === 'object' && body !== null && (body as { error?: unknown }).error === 'use_dpop_nonce';
    const inHeader = (http.headers?.get('WWW-Authenticate') ?? '').includes('use_dpop_nonce');
    if (!inBody && !inHeader) return null;
    return http.headers?.get('DPoP-Nonce') ?? null;
  }

  private async postCredentialRequest(params: {
    accessToken: string;
    endpoint: string;
    body: unknown;
    tokenType?: string;
    dpopJwt?: string;
  }): Promise<CredentialResponseWithStatus> {

    let response: HttpResponse<CredentialResponse>;

    const isDpop = params.tokenType?.toLowerCase() === 'dpop' && params.dpopJwt;

    try {
      if (isDpop) {
        let headers = new HttpHeaders()
          .set('Content-Type', 'application/json')
          .set('Accept', 'application/json')
          .set('Authorization', `DPoP ${params.accessToken}`)
          .set('DPoP', params.dpopJwt!);

        response = await firstValueFrom(
          this.http.post<CredentialResponse>(params.endpoint, params.body, { headers, observe: 'response' })
        );
      } else {
        response = await firstValueFrom(
          this.walletService.postFromUrlAndObserveResponse(params.endpoint, params.body as {}, params.accessToken)
        );
      }
    } catch (e: unknown) {
      if (e instanceof Oid4vciError) throw e;

      wrapOid4vciHttpError(e, 'Credential request failed', {
        translationKey: 'errors.cannot-get-VC',
      });
    }

    const status = response.status;

    if (status !== 200 && status !== 202) {
      throw new Oid4vciError(`Unexpected HTTP status: ${status}`, {
        translationKey: 'errors.cannot-get-VC',
      });
    }

    if (!response.body) {
      throw new Oid4vciError('Empty credential response body', {
        translationKey: 'errors.cannot-get-VC',
      });
    }

    return {
      credentialResponse: response.body,
      status,
    };
  }
}