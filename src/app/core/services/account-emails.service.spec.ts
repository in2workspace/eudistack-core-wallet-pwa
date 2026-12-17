import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AccountEmail, AccountEmailsService } from './account-emails.service';
import { UrlResolverService } from './url-resolver.service';

describe('AccountEmailsService', () => {
  const base = 'https://backend.example.com/api/v1/account/emails';
  let service: AccountEmailsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UrlResolverService, useValue: { serverUrl: () => 'https://backend.example.com' } },
      ],
    });
    service = TestBed.inject(AccountEmailsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists the emails and marks the feature as available', () => {
    const emails: AccountEmail[] = [{ id: 'e1', email: 'ana@example.org', notices: true, createdAt: '2026-12-17T10:00:00Z' }];
    let result: AccountEmail[] = [];

    service.list().subscribe(list => (result = list));
    http.expectOne(base).flush(emails);

    expect(result).toEqual(emails);
    expect(service.availability()).toBe('available');
  });

  it('marks the feature as unavailable when the service answers 404 to the list', () => {
    let failed = false;

    service.list().subscribe({ error: () => (failed = true) });
    http.expectOne(base).flush(null, { status: 404, statusText: 'Not Found' });

    expect(failed).toBe(true);
    expect(service.availability()).toBe('unavailable');
  });

  it('keeps the availability unknown after another failure', () => {
    service.list().subscribe({ error: () => undefined });
    http.expectOne(base).flush(null, { status: 500, statusText: 'Server Error' });

    expect(service.availability()).toBe('unknown');
  });

  it('asks for a code for the email', () => {
    service.requestCode('new@example.org').subscribe();
    const request = http.expectOne(`${base}/code`);
    request.flush(null, { status: 202, statusText: 'Accepted' });

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'new@example.org' });
  });

  it('adds an email with its code', () => {
    let added: AccountEmail | null = null;

    service.add('new@example.org', '123456').subscribe(item => (added = item));
    const request = http.expectOne(base);
    request.flush({ id: 'e2', email: 'new@example.org', notices: false, createdAt: '2026-12-17T10:00:00Z' }, { status: 201, statusText: 'Created' });

    expect(request.request.body).toEqual({ email: 'new@example.org', code: '123456' });
    expect((added as AccountEmail | null)?.id).toBe('e2');
  });

  it('makes an email the one for the notices', () => {
    service.setNotices('e 2').subscribe();
    const request = http.expectOne(`${base}/e%202/notices`);
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(request.request.method).toBe('PUT');
  });

  it('removes an email', () => {
    service.remove('e2').subscribe();
    const request = http.expectOne(`${base}/e2`);
    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(request.request.method).toBe('DELETE');
  });
});
