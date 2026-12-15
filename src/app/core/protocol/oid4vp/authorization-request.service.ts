import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { JwtService } from '../oid4vci/jwt.service';
import { VerifiedVerifier, VerifierValidationService } from './verifier-validation.service';
import { AuthorizationRequestOID4VP, ClientMetadata, DcqlQuery } from './authorization-request.model';

export class InvalidQrError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidQrError';
  }
}

@Injectable({
  providedIn: 'root'
})
export class AuthorizationRequestService {

  private readonly http = inject(HttpClient);
  private readonly jwtService = inject(JwtService);
  private readonly verifierValidationService = inject(VerifierValidationService);

  async parseAuthorizationRequestFromQr(qrContent: string): Promise<AuthorizationRequestOID4VP> {
    const params = this.extractQueryParams(qrContent);
    const jwt = await this.fetchJwtFromParams(params);
    const verifier = await this.verifierValidationService.verifyAuthorizationRequest(jwt);
    const request = this.parseAuthorizationRequest(jwt, verifier);

    // OID4VP 1.0 §5.10: the client_id outside the signed request must match the one inside it.
    const qrClientId = params.get('client_id');
    if (qrClientId !== undefined && qrClientId !== request.clientId) {
      throw new Error('client_id in the QR does not match the signed Authorization Request');
    }
    this.verifyResponseUri(request.responseUri, verifier);
    return request;
  }

  /** `response_uri` must be on the verifier's host (client_id DNS name or certificate dNSName). */
  private verifyResponseUri(responseUri: string, verifier: VerifiedVerifier): void {
    if (!responseUri) {
      throw new Error('response_uri missing in Authorization Request');
    }
    const url = this.parseSafeUrl(responseUri, 'response_uri');
    const host = url.hostname.toLowerCase();
    if (verifier.prefix === 'x509_san_dns' && host !== verifier.identifier.toLowerCase()) {
      throw new Error(`response_uri host ${host} does not match client_id ${verifier.clientId}`);
    }
    if (verifier.prefix === 'x509_hash' && !verifier.dnsNames.includes(host)) {
      throw new Error(`response_uri host ${host} is not a DNS name of the verifier certificate`);
    }
  }

  /** https only; plain http is tolerated for loopback hosts (local development). */
  private parseSafeUrl(value: string, what: string): URL {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new InvalidQrError(`${what} is not a valid URL`);
    }
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
      throw new InvalidQrError(`${what} must use https`);
    }
    return url;
  }

  private extractQueryParams(qrContent: string): Map<string, string> {
    // Handle both openid4vp:// and https:// schemes
    let urlString = qrContent;
    if (urlString.startsWith('openid4vp://')) {
      urlString = urlString.replace('openid4vp://', 'https://openid4vp/');
    }

    let url: URL;
    try {
      url = new URL(urlString);
    } catch {
      throw new InvalidQrError('QR content is not a valid URL');
    }

    const params = new Map<string, string>();
    url.searchParams.forEach((value, key) => {
      params.set(key, value);
    });
    return params;
  }

  private async fetchJwtFromParams(params: Map<string, string>): Promise<string> {
    const requestUri = params.get('request_uri');
    const requestInline = params.get('request');

    if (requestUri) {
      const url = this.parseSafeUrl(requestUri, 'request_uri');
      return firstValueFrom(
        this.http.get(url.toString(), { responseType: 'text' })
      );
    }

    if (requestInline) {
      return requestInline;
    }

    throw new Error("Expected 'request' or 'request_uri' in authorization request parameters");
  }

  private parseAuthorizationRequest(jwt: string, verifier: VerifiedVerifier): AuthorizationRequestOID4VP {
    const payload = this.jwtService.extractJwtPayload(jwt) as Record<string, unknown>;
    const scopeRaw = payload['scope'];
    let scope: string[] | undefined;
    if (typeof scopeRaw === 'string') {
      scope = scopeRaw.split(' ');
    } else if (Array.isArray(scopeRaw)) {
      scope = scopeRaw as string[];
    }

    let dcqlQuery: DcqlQuery | undefined;
    if (payload['dcql_query']) {
      dcqlQuery = payload['dcql_query'] as DcqlQuery;
    }

    return {
      scope,
      responseType: (payload['response_type'] as string) ?? 'vp_token',
      responseMode: (payload['response_mode'] as string) ?? 'direct_post',
      clientId: payload['client_id'] as string,
      clientIdScheme: payload['client_id_scheme'] as string | undefined,
      state: payload['state'] as string,
      nonce: payload['nonce'] as string,
      responseUri: (payload['response_uri'] ?? payload['redirect_uri']) as string,
      dcqlQuery,
      clientMetadata: payload['client_metadata'] as ClientMetadata | undefined,
      verifierTrusted: verifier.trusted,
    };
  }
}
