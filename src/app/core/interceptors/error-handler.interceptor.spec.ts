import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { HTTP_INTERCEPTORS, HttpClient, HttpErrorResponse, HttpHandler, HttpRequest } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { ToastServiceHandler } from '../../shared/services/toast.service';
import { HttpErrorInterceptor } from './error-handler.interceptor';
import { AuthService } from '../services/auth.service';
import { SessionExpiryMarkerService } from '../services/session-expiry-marker.service';
import { UrlResolverService } from '../services/url-resolver.service';
import { SERVER_PATH, WALLET_DISCOVERY_PATH } from '../constants/api.constants';
import { environment } from 'src/environments/environment';

class MockToastServiceHandler {
  showErrorAlert(message: string) {
    return of(undefined);
  }
  showErrorAlertByTranslateLabel(message: string) {
    return of(undefined);
  }
  showInfoAlertByTranslateLabel(message: string) {
    return of(undefined);
  }
}

describe('HttpErrorInterceptor with HttpClient', () => {
  let httpClient: HttpClient;
  let httpMock: HttpTestingController;
  let mockToastServiceHandler: MockToastServiceHandler;
  let mockAuthService: { forceLogout: jest.Mock, isLoggedIn: jest.Mock };

  beforeAll(() => {
    Object.defineProperty(window, 'location', {
      value: { origin: 'http://localhost' },
      writable: true,
  });
});

  beforeEach(() => {
    mockToastServiceHandler = new MockToastServiceHandler();
    mockAuthService = { forceLogout: jest.fn(), isLoggedIn: jest.fn().mockReturnValue(true) };

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        {
          provide: HTTP_INTERCEPTORS,
          useClass: HttpErrorInterceptor,
          multi: true,
        },
        {
          provide: ToastServiceHandler,
          useValue: mockToastServiceHandler
        },
        {
          provide: AuthService,
          useValue: mockAuthService
        }
      ],
    });

    httpClient = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('CREDENTIALS empty-list → handled silently (TRUE branch)', () => {
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
  const logSpy = jest.spyOn(console, 'error');

  const url = `http://localhost/${SERVER_PATH.CREDENTIALS}?page=1`;
  httpClient.get(url).subscribe({
    error: (e) => {
      expect(e).toBeTruthy();
      expect(logSpy).toHaveBeenCalledWith('Handled silently:', 'The credentials list is empty');
      expect(toastSpy).not.toHaveBeenCalled();
    },
  });

  const req = httpMock.expectOne(url);
  req.flush({ message: 'The credentials list is empty' }, { status: 400, statusText: 'Bad Request' });
});

  it('CREDENTIALS empty-list but different path → NOT matched (FALSE branch), shows toast', () => {
    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
    const url = `http://localhost/api/not-credentials`; // NO acaba amb CREDENTIALS

    httpClient.get(url).subscribe({ error: () => {
      expect(toastSpy).toHaveBeenCalledWith('The credentials list is empty', 'errors.server-error'); // cau a flux genèric
    }});

    const req = httpMock.expectOne(url);
    req.flush({ message: 'The credentials list is empty' }, { status: 500, statusText: 'Internal Server Error' });
  });

  it('NOT VERIFIABLE_PRESENTATION (FALSE branch) → shows toast', () => {
    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

    const url = `http://localhost/other-endpoint`;
    httpClient.get(url).subscribe({ error: () => {
      expect(toastSpy).toHaveBeenCalledWith('Test error message', 'errors.invalid-request');
    }});

    const req = httpMock.expectOne(url);
    req.flush({ message: 'Test error message' }, { status: 400, statusText: 'Bad Request' });
  });

  it('CREDENTIALS_SIGNED_BY_ID → handled silently (TRUE branch)', () => {
    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
    const logSpy = jest.spyOn(console, 'error');

    const url = `http://localhost/${SERVER_PATH.CREDENTIALS_SIGNED_BY_ID}?id=123`;
    httpClient.get(url).subscribe({ error: (e) => {
      expect(e).toBeTruthy();
      expect(logSpy).toHaveBeenCalledWith('Handled silently:', 'Test error message');
      expect(toastSpy).not.toHaveBeenCalled();
    }});

    const req = httpMock.expectOne(url);
    req.flush({ message: 'Test error message' }, { status: 400, statusText: 'Bad Request' });
  });

  it('NOT CREDENTIALS_SIGNED_BY_ID (FALSE branch) → shows toast', () => {
    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

    const url = `http://localhost/credentials/something-else`;
    httpClient.get(url).subscribe({ error: () => {
      expect(toastSpy).toHaveBeenCalledWith('Oops', 'errors.server-error');
    }});

    const req = httpMock.expectOne(url);
    req.flush({ message: 'Oops' }, { status: 500, statusText: 'Internal Server Error' });
  });

  it('Timeout but NOT REQUEST_CREDENTIAL (FALSE branch) → keeps backend message', () => {
    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

    const url = `http://localhost/another-endpoint`;
    httpClient.get(url).subscribe({ error: () => {
      expect(toastSpy).toHaveBeenCalledWith('Gateway Timeout', 'errors.server-error');
    }});

    const req = httpMock.expectOne(url);
    req.flush({ message: 'Gateway Timeout' }, { status: 504, statusText: 'Gateway Timeout' });
  });

    it('should log and show a toast on a 404 Not Found response', () => {
      const spy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

      httpClient.get('/test404').subscribe({
        error: (error) => {
          expect(spy).toHaveBeenCalledWith('Resource not found message from backend', 'errors.resource-not-found');
        }
      });

      const req = httpMock.expectOne('/test404');
      req.flush({message: 'Resource not found message from backend'}, { status: 404, statusText: 'Not Found' });
    });

    it('NOT EXECUTE_CONTENT (FALSE branch) → falls back to generic flow', () => {
    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

    const url = `http://localhost/not-execute-content`;
    httpClient.get(url).subscribe({ error: () => {
      expect(toastSpy).toHaveBeenCalledWith('Some backend error', 'errors.invalid-request');
    }});

    const req = httpMock.expectOne(url);
    req.flush({ message: 'Some backend error' }, { status: 400, statusText: 'Bad Request' });
  });

  it('should show error toast on 422 Unprocessable Entity response', () => {
    const expectedMessage = 'Unprocessable Entity';
    const spy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

    httpClient.get('/test422').subscribe({
      error: (error) => {
        expect(spy).toHaveBeenCalledWith(expectedMessage, 'errors.default');
      }
    });

    const req = httpMock.expectOne('/test422');
    req.flush({ message: expectedMessage }, { status: 422, statusText: 'Unprocessable Entity' });
  });

  it('should show error toast on 500 Internal Server Error response', () => {
    const expectedMessage = 'Internal Server Error';
    const spy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

    httpClient.get('/test500').subscribe({
      error: (error) => {
        expect(spy).toHaveBeenCalledWith(expectedMessage, 'errors.server-error');
      }
    });

    const req = httpMock.expectOne('/test500');
    req.flush({ message: expectedMessage }, { status: 500, statusText: 'Internal Server Error' });
  });

  // Assertions live after flush(), not inside the error callback: an expect()
  // throwing there is rethrown asynchronously by RxJS and never fails the test.
  it('should show dedicated message for 410 Gone', () => {
    const spy = jest.spyOn(mockToastServiceHandler, 'showErrorAlertByTranslateLabel');
    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
    const url = `${environment.server_url}/test410`;

    httpClient.get(url).subscribe({ error: () => undefined });

    httpMock.expectOne(url).flush(
      { type: 'credential_offer_gone', message: 'This credential offer can no longer be refreshed' },
      { status: 410, statusText: 'Gone' }
    );

    expect(spy).toHaveBeenCalledWith('errors.credential-offer-already-processed');
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it('should show the already-in-wallet message for 410 + credential_already_issued', () => {
    const spy = jest.spyOn(mockToastServiceHandler, 'showErrorAlertByTranslateLabel');
    const url = `${environment.server_url}/test410-issued`;

    httpClient.get(url).subscribe({ error: () => undefined });

    httpMock.expectOne(url).flush(
      { type: 'credential_already_issued', title: 'Credential already issued', status: 410 },
      { status: 410, statusText: 'Gone' }
    );

    expect(spy).toHaveBeenCalledWith('errors.credential-already-issued');
  });

  it('should show the offer-expired message for 410 + credential_offer_expired', () => {
    const spy = jest.spyOn(mockToastServiceHandler, 'showErrorAlertByTranslateLabel');
    const url = `${environment.server_url}/test410-expired`;

    httpClient.get(url).subscribe({ error: () => undefined });

    httpMock.expectOne(url).flush(
      { type: 'credential_offer_expired', title: 'Credential offer expired', status: 410, instance: 'abc' },
      { status: 410, statusText: 'Gone' }
    );

    expect(spy).toHaveBeenCalledWith('errors.credential-offer-expired');
    expect(spy).not.toHaveBeenCalledWith('errors.credential-offer-already-processed');
  });

  it('should log and show a toast on a generic HTTP error response', () => {
    const errorMessage = 'An error occurred';
    const spy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

    httpClient.get('/testError').subscribe({
      error: (error) => {
        expect(spy).toHaveBeenCalledWith(errorMessage, 'errors.server-error');
      }
    });

    const req = httpMock.expectOne('/testError');
    req.flush({message: errorMessage}, { status: 500, statusText: 'Internal Server Error' });
  });

    it('should handle errors silently for request signature URI', () => {
    const testUrl = SERVER_PATH.CREDENTIALS_SIGNED_BY_ID;
    const spy = jest.spyOn(console, 'error');

    httpClient.get(testUrl).subscribe({
      error: (error) => {
        expect(spy).toHaveBeenCalledWith('Handled silently:', 'Test error message');
        expect(error).toBeTruthy();
      },
    });

    const req = httpMock.expectOne(testUrl);
    req.flush(
      { message: 'Test error message' },
      { status: 400, statusText: 'Bad Request' }
    );
  });

  it('should handle errors silently for auth endpoints', () => {
    const testUrl = `${environment.server_url}/api/v1/auth/register`;
    const spy = jest.spyOn(console, 'error');

    httpClient.post(testUrl, {}).subscribe({
      error: (error) => {
        expect(spy).toHaveBeenCalledWith('Handled silently:', 'Test error message');
        expect(error).toBeTruthy();
      },
    });

    const req = httpMock.expectOne(testUrl);
    req.flush(
      { message: 'Test error message' },
      { status: 400, statusText: 'Bad Request' }
    );
  });

  it('should handle errors silently for auth endpoints behind the business-wallet backend prefix (EUD: 429 duplicate modal)', () => {
    // RemoteAuthService builds its base URL from UrlResolverService.serverUrl(),
    // which falls back to `${origin}/business-wallet` in every real deployment
    // (nginx routes the wallet's own backend under that prefix — see
    // eudistack-platform-dev/local-env/nginx/docker-entrypoint.sh). So the actual
    // request path is `/business-wallet/api/v1/auth/register`, not `/api/v1/auth/register`,
    // and a `startsWith('/api/v1/auth/')` check never matches it.
    const testUrl = `${environment.server_url}/business-wallet/api/v1/auth/register`;
    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
    const spy = jest.spyOn(console, 'error');

    let receivedError: unknown;
    httpClient.post(testUrl, {}).subscribe({ error: (error) => { receivedError = error; } });

    const req = httpMock.expectOne(testUrl);
    req.flush(
      { message: 'Too many requests' },
      { status: 429, statusText: 'Too Many Requests' }
    );

    expect(receivedError).toBeTruthy();
    expect(spy).toHaveBeenCalledWith('Handled silently:', 'Too many requests');
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it('handles silently the 410 instance_revoked of binding the session to a revoked device (EUD-15)', () => {
    // The Wallet App forgets the device and shows "Registrar este dispositivo": no generic alert.
    const testUrl = `${environment.server_url}/business-wallet/api/v1/wallet-instances/current`;
    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
    const labelSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlertByTranslateLabel');

    let receivedError: unknown;
    httpClient.put(testUrl, {}).subscribe({ error: (error) => { receivedError = error; } });
    httpMock.expectOne(testUrl).flush({ type: 'instance_revoked', status: 410 }, { status: 410, statusText: 'Gone' });

    expect(receivedError).toBeTruthy();
    expect(toastSpy).not.toHaveBeenCalled();
    expect(labelSpy).not.toHaveBeenCalled();
  });

  it('should show a toast with "PIN expired" on a 408 Request Timeout response', () => {
    const expectedMessage = 'PIN expired';
    const spy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

    httpClient.get('/' + SERVER_PATH.REQUEST_CREDENTIAL).subscribe({
      error: (error) => {
        expect(spy).toHaveBeenCalledWith(expectedMessage, 'errors.default');
      },
    });

    const req = httpMock.expectOne('/' + SERVER_PATH.REQUEST_CREDENTIAL);
    req.flush({ message: 'Request Timeout' }, { status: 408, statusText: 'Request Timeout' });
  });

  it('should show a toast with "PIN expired" on a 504 Gateway Timeout response', () => {
    const expectedMessage = 'PIN expired';
    const spy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

    httpClient.get('/' + SERVER_PATH.REQUEST_CREDENTIAL).subscribe({
      error: (error) => {
        expect(spy).toHaveBeenCalledWith(expectedMessage, 'errors.server-error');
      },
    });

    const req = httpMock.expectOne('/' + SERVER_PATH.REQUEST_CREDENTIAL);
    req.flush({ message: 'Gateway Timeout' }, { status: 504, statusText: 'Gateway Timeout' });
  });

  it('should handle silently when CREDENTIALS returns empty list message (no toast)', () => {
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
  const logSpy = jest.spyOn(console, 'error');

  const url = '/' + SERVER_PATH.CREDENTIALS + '?page=1&size=10';
  httpClient.get(url).subscribe({
    error: (err) => {
      expect(err).toBeTruthy();
      expect(logSpy).toHaveBeenCalledWith('Handled silently:', 'The credentials list is empty');
      expect(toastSpy).not.toHaveBeenCalled();
    }
  });

  const req = httpMock.expectOne(url);
  req.flush({ message: 'The credentials list is empty' }, { status: 400, statusText: 'Bad Request' });
});

it('should show toast for CREDENTIALS when message is not the empty list one', () => {
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
  const url = '/' + SERVER_PATH.CREDENTIALS;

  httpClient.get(url).subscribe({
    error: () => {
      expect(toastSpy).toHaveBeenCalledWith('Something went wrong', 'errors.server-error');
    }
  });

  const req = httpMock.expectOne(url);
  req.flush({ message: 'Something went wrong' }, { status: 500, statusText: 'Internal Server Error' });
});

it('should keep backend message for REQUEST_CREDENTIAL when not a timeout', () => {
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
  const url = '/' + SERVER_PATH.REQUEST_CREDENTIAL;

  httpClient.get(url).subscribe({
    error: () => {
      expect(toastSpy).toHaveBeenCalledWith('Bad pin format', 'errors.invalid-request');
    }
  });

  const req = httpMock.expectOne(url);
  req.flush({ message: 'Bad pin format' }, { status: 400, statusText: 'Bad Request' });
});

it('keeps the backend message as-is for REQUEST_CREDENTIAL on "Incorrect PIN" (no rewrite, unlike the timeout cases)', () => {
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
  const url = '/' + SERVER_PATH.REQUEST_CREDENTIAL;

  httpClient.get(url).subscribe({
    error: () => {
      expect(toastSpy).toHaveBeenCalledWith('Incorrect PIN', 'errors.invalid-request');
    }
  });

  const req = httpMock.expectOne(url);
  req.flush({ message: 'Incorrect PIN' }, { status: 400, statusText: 'Bad Request' });
});

it('passkey custody salt creation 500 → handled silently, no toast, no error body logged', () => {
  const testUrl = `${environment.server_url}${SERVER_PATH.PASSKEY_PRF_SALTS}`;
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
  const consoleSpy = jest.spyOn(console, 'error');

  httpClient.post(testUrl, { credential_id: 'holder-1' }).subscribe({
    error: (err) => {
      expect(err).toBeTruthy();
      expect(toastSpy).not.toHaveBeenCalled();
      expect(consoleSpy).not.toHaveBeenCalledWith('Error occurred:', expect.anything());
    },
  });

  const req = httpMock.expectOne(testUrl);
  req.flush({ message: 'Internal error' }, { status: 500, statusText: 'Internal Server Error' });
});

it('passkey custody salt lookup 404 → handled silently, no toast', () => {
  const testUrl = `${environment.server_url}${SERVER_PATH.PASSKEY_PRF_SALT('holder-1')}`;
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

  httpClient.get(testUrl).subscribe({
    error: (err) => {
      expect(err).toBeTruthy();
      expect(toastSpy).not.toHaveBeenCalled();
    },
  });

  const req = httpMock.expectOne(testUrl);
  req.flush({ title: 'not found' }, { status: 404, statusText: 'Not Found' });
});

it('wallet discovery 404 → handled silently (no toast, no console.error) [M1 fix]', () => {
  // AD-2: well-known failures must never surface as user-visible toasts
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
  const consoleSpy = jest.spyOn(console, 'error');

  const url = `${environment.server_url}/business-wallet/.well-known/wallet-config-metadata`;
  httpClient.get(url).subscribe({
    error: (err) => {
      expect(err).toBeTruthy();
      expect(toastSpy).not.toHaveBeenCalled();
      expect(consoleSpy).not.toHaveBeenCalledWith('Error occurred:', expect.anything());
    }
  });

  const req = httpMock.expectOne(url);
  req.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
});

// W-10: background sync must never pop the generic "Algo ha salido mal" modal.
// EBW answers with an RFC 7807 ProblemDetail (no `message`), as in production.
const problemDetail500 = { type: 'urn:eudistack:error:internal', status: 500, detail: 'An unexpected error occurred' };

it.each([
  ['GET', `${environment.server_url}/business-wallet${SERVER_PATH.ACTIVITY}`],
  ['POST', `${environment.server_url}/business-wallet${SERVER_PATH.ACTIVITY}`],
  ['PATCH', `${environment.server_url}/business-wallet${SERVER_PATH.CREDENTIALS}/cred-1/status`],
])('%s %s 500 → handled silently, no modal (W-10)', (method, url) => {
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
  const labelSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlertByTranslateLabel');
  let receivedError: unknown;

  httpClient.request(method, url, { body: {} }).subscribe({ error: (err) => { receivedError = err; } });
  httpMock.expectOne(url).flush(problemDetail500, { status: 500, statusText: 'Internal Server Error' });

  expect(receivedError).toBeInstanceOf(HttpErrorResponse);
  expect(toastSpy).not.toHaveBeenCalled();
  expect(labelSpy).not.toHaveBeenCalled();
});

// The credentials page shows its own alert for a failed deletion; the interceptor must not add a second one.
it('DELETE credential 500 → handled silently, the page alerts', () => {
  const url = `${environment.server_url}/business-wallet${SERVER_PATH.CREDENTIALS}/cred-1`;
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
  const labelSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlertByTranslateLabel');
  let receivedError: unknown;

  httpClient.delete(url).subscribe({ error: (err) => { receivedError = err; } });
  httpMock.expectOne(url).flush(problemDetail500, { status: 500, statusText: 'Internal Server Error' });

  expect(receivedError).toBeInstanceOf(HttpErrorResponse);
  expect(toastSpy).not.toHaveBeenCalled();
  expect(labelSpy).not.toHaveBeenCalled();
});

it('DELETE of another credentials sub-resource still shows a modal', () => {
  const url = `${environment.server_url}/business-wallet${SERVER_PATH.CREDENTIALS}/cred-1/other`;
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

  httpClient.delete(url).subscribe({ error: () => undefined });
  httpMock.expectOne(url).flush(problemDetail500, { status: 500, statusText: 'Internal Server Error' });

  expect(toastSpy).toHaveBeenCalledTimes(1);
});

it('a host that only shares the backend URL as a string prefix is not the own backend → no modal', () => {
  const url = `${environment.server_url}.attacker.tld${SERVER_PATH.CREDENTIALS}`;
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

  httpClient.get(url).subscribe({ error: () => undefined });
  httpMock.expectOne(url).flush(problemDetail500, { status: 500, statusText: 'Internal Server Error' });

  expect(toastSpy).not.toHaveBeenCalled();
});

it('GET credential by id ending in "status" is not mistaken for a status update → still shows a modal', () => {
  const url = `${environment.server_url}/business-wallet${SERVER_PATH.CREDENTIALS}/cred-1/status`;
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

  httpClient.get(url).subscribe({ error: () => undefined });
  httpMock.expectOne(url).flush(problemDetail500, { status: 500, statusText: 'Internal Server Error' });

  expect(toastSpy).toHaveBeenCalledTimes(1);
});

it.each([
  [0, 'errors.network-error'],
  [400, 'errors.invalid-request'],
  [404, 'errors.resource-not-found'],
  [500, 'errors.server-error'],
  [503, 'errors.server-error'],
  [422, 'errors.default'],
])('unmapped ProblemDetail error with status %s → fallback message describes the cause (%s)', (status, expectedKey) => {
  const url = `${environment.server_url}/business-wallet${SERVER_PATH.CREDENTIALS}`;
  const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');

  httpClient.get(url).subscribe({ error: () => undefined });
  httpMock.expectOne(url).flush({ ...problemDetail500, status }, { status, statusText: 'Error' });

  expect(toastSpy).toHaveBeenCalledWith(expect.any(String), expectedKey);
});

});

/**
 * Coverage for the session-expiry-marker coordination between authInterceptor
 * and HttpErrorInterceptor (previously untested — see auth.interceptor.spec.ts
 * T-auth-7's comment history: each interceptor was only unit-tested in
 * isolation, so the double-handling of the same 401 was never caught).
 */
describe('HttpErrorInterceptor — session-expiry marker coordination', () => {
  let interceptor: HttpErrorInterceptor;
  let mockToastServiceHandler: MockToastServiceHandler;
  let sessionExpiryMarker: SessionExpiryMarkerService;
  let mockAuthService: { isLoggedIn: jest.Mock };

  beforeEach(() => {
    mockToastServiceHandler = new MockToastServiceHandler();
    sessionExpiryMarker = new SessionExpiryMarkerService();
    mockAuthService = { isLoggedIn: jest.fn().mockReturnValue(true) };

    TestBed.configureTestingModule({
      providers: [
        HttpErrorInterceptor,
        { provide: ToastServiceHandler, useValue: mockToastServiceHandler },
        { provide: UrlResolverService, useValue: { serverUrl: () => 'http://localhost' } },
        { provide: SessionExpiryMarkerService, useValue: sessionExpiryMarker },
        { provide: AuthService, useValue: mockAuthService },
      ],
    });

    interceptor = TestBed.inject(HttpErrorInterceptor);
  });

  it('shows no alert when authInterceptor already ended the session: the access screen tells the user (EUD-8)', (done) => {
    const markedError = new HttpErrorResponse({ status: 401, url: 'http://localhost/api/v1/credentials' });
    sessionExpiryMarker.markSessionExpired(markedError);

    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
    const errorAlertSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlertByTranslateLabel');
    const infoAlertSpy = jest.spyOn(mockToastServiceHandler, 'showInfoAlertByTranslateLabel');

    const fakeNext: HttpHandler = { handle: () => throwError(() => markedError) };
    const req = new HttpRequest('GET', 'http://localhost/api/v1/credentials');

    interceptor.intercept(req, fakeNext).subscribe({
      error: () => {
        expect(infoAlertSpy).not.toHaveBeenCalled();
        expect(errorAlertSpy).not.toHaveBeenCalled();
        expect(toastSpy).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('falls through to the generic toast when the 401 was NOT marked by authInterceptor', (done) => {
    const unmarkedError = new HttpErrorResponse({
      status: 401,
      url: 'http://localhost/api/v1/credentials',
      error: { message: 'Unauthorized' },
    });

    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
    const dedicatedSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlertByTranslateLabel');

    const fakeNext: HttpHandler = { handle: () => throwError(() => unmarkedError) };
    const req = new HttpRequest('GET', 'http://localhost/api/v1/credentials');

    interceptor.intercept(req, fakeNext).subscribe({
      error: () => {
        expect(toastSpy).toHaveBeenCalledWith('Unauthorized', 'errors.not-authorized');
        expect(dedicatedSpy).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('suppresses the generic toast for an unmarked error once the user is already logged out, to avoid stacking it on top of the dedicated session-expired notice', (done) => {
    mockAuthService.isLoggedIn.mockReturnValue(false);

    const unmarkedError = new HttpErrorResponse({
      status: 401,
      url: 'http://localhost/api/v1/credentials',
      error: { message: 'Unauthorized' },
    });

    const toastSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlert');
    const dedicatedSpy = jest.spyOn(mockToastServiceHandler, 'showErrorAlertByTranslateLabel');

    const fakeNext: HttpHandler = { handle: () => throwError(() => unmarkedError) };
    const req = new HttpRequest('GET', 'http://localhost/api/v1/credentials');

    interceptor.intercept(req, fakeNext).subscribe({
      error: () => {
        expect(toastSpy).not.toHaveBeenCalled();
        expect(dedicatedSpy).not.toHaveBeenCalled();
        done();
      },
    });
  });

  it('suppresses silently, falling back to errorResp.message, when logged out and the response has no error.message', (done) => {
    mockAuthService.isLoggedIn.mockReturnValue(false);
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

    const unmarkedError = new HttpErrorResponse({
      status: 500,
      url: 'http://localhost/api/v1/activity',
      statusText: 'Internal Server Error',
    });

    const fakeNext: HttpHandler = { handle: () => throwError(() => unmarkedError) };
    const req = new HttpRequest('GET', 'http://localhost/api/v1/activity');

    interceptor.intercept(req, fakeNext).subscribe({
      error: () => {
        expect(consoleSpy).toHaveBeenCalledWith('Handled silently:', expect.stringContaining('Http failure response'));
        consoleSpy.mockRestore();
        done();
      },
    });
  });

  it('suppresses silently, falling back to the generic message, when logged out and the response carries no message at all', (done) => {
    mockAuthService.isLoggedIn.mockReturnValue(false);
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

    const unmarkedError = { status: 0 } as HttpErrorResponse;

    const fakeNext: HttpHandler = { handle: () => throwError(() => unmarkedError) };
    const req = new HttpRequest('GET', 'http://localhost/api/v1/activity');

    interceptor.intercept(req, fakeNext).subscribe({
      error: () => {
        expect(consoleSpy).toHaveBeenCalledWith('Handled silently:', 'Unknown Http error');
        consoleSpy.mockRestore();
        done();
      },
    });
  });
});

describe('HttpErrorInterceptor AuthService resolution timing', () => {
  let authServiceResolved: boolean;

  beforeEach(() => {
    authServiceResolved = false;

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: HttpErrorInterceptor, multi: true },
        { provide: ToastServiceHandler, useClass: MockToastServiceHandler },
        SessionExpiryMarkerService,
        UrlResolverService,
        {
          provide: AuthService,
          useFactory: () => {
            authServiceResolved = true;
            return { forceLogout: jest.fn(), isLoggedIn: jest.fn().mockReturnValue(false) };
          },
        },
      ],
    });
  });

  it('does not resolve AuthService while the interceptor chain is built', () => {
    const httpClient = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);

    httpClient.get('/whatever').subscribe({ next: () => undefined, error: () => undefined });
    httpMock.expectOne('/whatever').flush({});

    expect(authServiceResolved).toBe(false);

    httpMock.verify();
  });

  it('does not resolve AuthService when the wallet discovery request fails', () => {
    const httpClient = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);
    const url = `${environment.server_url}${WALLET_DISCOVERY_PATH}`;

    httpClient.get(url).subscribe({ next: () => undefined, error: () => undefined });
    httpMock.expectOne(url).flush('boom', { status: 503, statusText: 'Service Unavailable' });

    expect(authServiceResolved).toBe(false);

    httpMock.verify();
  });

  it('does not resolve AuthService when a start-up asset fails (missing tenant theme)', () => {
    const httpClient = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);
    const url = '/assets/tenants/cgcom/theme.json';

    httpClient.get(url).subscribe({ next: () => undefined, error: () => undefined });
    httpMock.expectOne(url).flush('<!doctype html>', { status: 404, statusText: 'Not Found' });

    expect(authServiceResolved).toBe(false);

    httpMock.verify();
  });
});
