import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PasskeyApiService, PasskeyInfo } from './passkey-api.service';
import { UrlResolverService } from './url-resolver.service';

describe('PasskeyApiService', () => {
  const serverUrl = 'https://backend.example.com';
  let service: PasskeyApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UrlResolverService, useValue: { serverUrl: () => serverUrl } },
      ],
    });
    service = TestBed.inject(PasskeyApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists the passkeys of the account for the Signal API', () => {
    const passkeys: PasskeyInfo[] = [{ id: '1', credentialId: 'cred-123', createdAt: '2026-01-01T00:00:00Z', lastUsedAt: null }];
    let result: PasskeyInfo[] = [];

    service.listPasskeys().subscribe(list => (result = list));
    const request = http.expectOne(`${serverUrl}/api/v1/auth/passkeys`);
    request.flush(passkeys);

    expect(request.request.method).toBe('GET');
    expect(result).toEqual(passkeys);
  });

  it('lists the new fields of a passkey: current, fullPermissionsAt and deviceNames', () => {
    const passkey: PasskeyInfo = {
      id: '1', credentialId: 'cred-123', createdAt: '2026-12-17T00:00:00Z', lastUsedAt: null,
      current: true, fullPermissionsAt: '2026-12-24T00:00:00Z', deviceNames: ['Mac · Chrome'],
    };
    let result: PasskeyInfo[] = [];

    service.listPasskeys().subscribe(list => (result = list));
    http.expectOne(`${serverUrl}/api/v1/auth/passkeys`).flush([passkey]);

    expect(result[0]).toEqual(passkey);
  });

  it('deletes a passkey by its id', () => {
    let done = false;

    service.deletePasskey('a/b').subscribe(() => (done = true));
    const request = http.expectOne(`${serverUrl}/api/v1/auth/passkeys/a%2Fb`);
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(request.request.method).toBe('DELETE');
    expect(done).toBe(true);
  });

  it('does not manage devices: no rename nor revoke of a passkey (EUD-15 AD-4)', () => {
    expect((service as unknown as Record<string, unknown>)['renamePasskey']).toBeUndefined();
    expect((service as unknown as Record<string, unknown>)['revokeSessions']).toBeUndefined();
  });
});
