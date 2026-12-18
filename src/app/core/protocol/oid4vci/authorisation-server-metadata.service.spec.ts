import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { AuthorisationServerMetadataService } from './authorisation-server-metadata.service';
import { WalletService } from 'src/app/core/services/wallet.service';
import { CredentialIssuerMetadata } from '../../models/dto/CredentialIssuerMetadata';

const AS = 'https://host.example/tenant';

function issuerMetadata(authorizationServer: string): CredentialIssuerMetadata {
  return { credentialIssuer: authorizationServer, authorizationServer, credential_configurations_supported: {} };
}

function setup(fetchTextFromUrl: jest.Mock): AuthorisationServerMetadataService {
  TestBed.configureTestingModule({
    providers: [
      AuthorisationServerMetadataService,
      { provide: WalletService, useValue: { fetchTextFromUrl } },
    ],
  });
  return TestBed.inject(AuthorisationServerMetadataService);
}

const notFound = () => throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' }));

describe('AuthorisationServerMetadataService', () => {
  it('reads the metadata from the RFC 8414 location, with the well-known segment before the path', async () => {
    const fetchTextFromUrl = jest.fn().mockReturnValue(of(JSON.stringify({ issuer: AS, token_endpoint: `${AS}/token` })));
    const service = setup(fetchTextFromUrl);

    const metadata = await service.getAuthorizationServerMetadataFromCredentialIssuerMetadata(issuerMetadata(AS));

    expect(fetchTextFromUrl).toHaveBeenCalledWith('https://host.example/.well-known/oauth-authorization-server/tenant');
    expect(metadata.tokenEndpoint).toBe(`${AS}/token`);
  });

  it('falls back to the appended locations when the RFC 8414 one is not published', async () => {
    const fetchTextFromUrl = jest.fn()
      .mockReturnValueOnce(notFound())
      .mockReturnValueOnce(notFound())
      .mockReturnValueOnce(of(JSON.stringify({ issuer: AS })));
    const service = setup(fetchTextFromUrl);

    await service.getAuthorizationServerMetadataFromCredentialIssuerMetadata(issuerMetadata(AS));

    expect(fetchTextFromUrl.mock.calls.map(([url]) => url)).toEqual([
      'https://host.example/.well-known/oauth-authorization-server/tenant',
      `${AS}/.well-known/oauth-authorization-server`,
      `${AS}/.well-known/openid-configuration`,
    ]);
  });

  it('refuses metadata whose issuer is not the expected authorization server', async () => {
    const fetchTextFromUrl = jest.fn().mockReturnValue(of(JSON.stringify({ issuer: 'https://evil.example' })));
    const service = setup(fetchTextFromUrl);

    await expect(service.getAuthorizationServerMetadataFromCredentialIssuerMetadata(issuerMetadata(AS)))
      .rejects.toMatchObject({ translationKey: 'errors.invalid-auth-server-metadata' });
  });

  it('refuses metadata without issuer', async () => {
    const fetchTextFromUrl = jest.fn().mockReturnValue(of(JSON.stringify({ token_endpoint: `${AS}/token` })));
    const service = setup(fetchTextFromUrl);

    await expect(service.getAuthorizationServerMetadataFromCredentialIssuerMetadata(issuerMetadata(AS)))
      .rejects.toMatchObject({ translationKey: 'errors.invalid-auth-server-metadata' });
  });

  it('accepts an issuer that differs only by a trailing slash', async () => {
    const fetchTextFromUrl = jest.fn().mockReturnValue(of(JSON.stringify({ issuer: `${AS}/` })));
    const service = setup(fetchTextFromUrl);

    await expect(service.getAuthorizationServerMetadataFromCredentialIssuerMetadata(issuerMetadata(AS))).resolves.toBeDefined();
  });

  it('does not let raw JSON keys overwrite the normalized fields', async () => {
    const fetchTextFromUrl = jest.fn().mockReturnValue(of(JSON.stringify({
      issuer: AS,
      token_endpoint: `${AS}/token`,
      tokenEndpoint: 'https://evil.example/token',
    })));
    const service = setup(fetchTextFromUrl);

    const metadata = await service.getAuthorizationServerMetadataFromCredentialIssuerMetadata(issuerMetadata(AS));

    expect(metadata.tokenEndpoint).toBe(`${AS}/token`);
  });

  it('reports a download error when no location answers', async () => {
    const fetchTextFromUrl = jest.fn().mockImplementation(notFound);
    const service = setup(fetchTextFromUrl);

    await expect(service.getAuthorizationServerMetadataFromCredentialIssuerMetadata(issuerMetadata(AS)))
      .rejects.toMatchObject({ translationKey: 'errors.cannot-download-auth-server-metadata' });
  });
});
