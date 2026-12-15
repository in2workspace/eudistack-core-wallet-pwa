import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CredentialIssuerMetadata } from '../../models/dto/CredentialIssuerMetadata';
import { AuthorisationServerMetadata } from '../../models/dto/AuthorisationServerMetadata';
import { WalletService } from 'src/app/core/services/wallet.service';
import { Oid4vciError } from '../../models/error/Oid4vciError';
import { wrapOid4vciHttpError } from 'src/app/shared/helpers/http-error-message';
import { buildWellKnownUrl, isSameIdentifier, stripTrailingSlash } from './issuer-identifier.util';

@Injectable({ providedIn: 'root' })
export class AuthorisationServerMetadataService {

  private readonly walletService = inject(WalletService);

  public async getAuthorizationServerMetadataFromCredentialIssuerMetadata(
    credentialIssuerMetadata: CredentialIssuerMetadata
  ): Promise<AuthorisationServerMetadata> {
    try {
      const authServer = this.expectedAuthorizationServer(credentialIssuerMetadata);
      const responseText = await this.fetchAuthorizationServerMetadata(authServer);
      const metadata = this.parseAuthorisationServerMetadataResponse(responseText);
      // RFC 8414 §3.3, the issuer in the metadata must be the server the issuer pointed to.
      if (!isSameIdentifier(metadata.issuer, authServer)) {
        throw new Oid4vciError(`Authorization server metadata belongs to another server (${metadata.issuer ?? 'none'})`, {
          translationKey: 'errors.invalid-auth-server-metadata',
        });
      }
      return metadata;
    } catch (e: unknown) {
      if (e instanceof Oid4vciError) throw e;

      throw new Oid4vciError('Could not process authorization server metadata', {
        cause: e,
        translationKey: 'errors.invalid-issuerMetadata',
      });
    }
  }

  private expectedAuthorizationServer(credentialIssuerMetadata: CredentialIssuerMetadata): string {
    const authServer =
      credentialIssuerMetadata.authorizationServer ?? credentialIssuerMetadata.credentialIssuer;

    if (!authServer || authServer.trim().length === 0) {
        throw new Oid4vciError('Missing required field: authorizationServer/credentialIssuer', {
          translationKey: 'errors.invalid-issuerMetadata',
        });
    }
    return stripTrailingSlash(authServer);
  }

  private async fetchAuthorizationServerMetadata(authServer: string): Promise<string> {
    // RFC 8414 §3.1 form first; the appended forms remain as fallbacks.
    const candidates = [
      buildWellKnownUrl(authServer, 'oauth-authorization-server'),
      `${authServer}/.well-known/oauth-authorization-server`,
      `${authServer}/.well-known/openid-configuration`,
    ].filter((url, index, all) => all.indexOf(url) === index);

    let lastError: unknown;
    for (const url of candidates) {
      try {
        return await firstValueFrom(this.walletService.fetchTextFromUrl(url));
      } catch (e: unknown) {
        lastError = e;
      }
    }
    wrapOid4vciHttpError(lastError, 'Could not download authorization server metadata', {
      translationKey: 'errors.cannot-download-auth-server-metadata',
    });
  }

  private parseAuthorisationServerMetadataResponse(responseText: string): AuthorisationServerMetadata {
    try {
      const root = JSON.parse(responseText);

      // The raw JSON goes first so it cannot overwrite the normalized fields.
      return {
        ...root,
        issuer: root?.issuer,
        tokenEndpoint: root?.token_endpoint ?? root?.tokenEndpoint,
        authorizationEndpoint: root?.authorization_endpoint ?? root?.authorizationEndpoint,
        jwksUri: root?.jwks_uri ?? root?.jwksUri,
        pushedAuthorizationRequestEndpoint: root?.pushed_authorization_request_endpoint,
        requirePushedAuthorizationRequests: root?.require_pushed_authorization_requests,
        codeChallengeMethodsSupported: root?.code_challenge_methods_supported,
        dpopSigningAlgValuesSupported: root?.dpop_signing_alg_values_supported,
        tokenEndpointAuthMethodsSupported: root?.token_endpoint_auth_methods_supported,
        grantTypesSupported: root?.grant_types_supported,
        responseTypesSupported: root?.response_types_supported,
        authorizationResponseIssParameterSupported: root?.authorization_response_iss_parameter_supported,
      };
    } catch (e: unknown) {
       throw new Oid4vciError('Invalid authorization server metadata (malformed JSON)', {
        cause: e,
        translationKey: 'errors.invalid-issuerMetadata',
      });
    }
  }
}
