/**
 * Unit tests for HttpWalletDiscoveryGateway (EUDISTACK-502, Task 10).
 *
 * Tests covered:
 *  T-11 — fetch emits GET with correct URL and headers (AC-009.1c, AC-009.6b)
 *  T-12 — fetch errors with TimeoutError after WALLET_DISCOVERY_TIMEOUT_MS (AC-009.4c)
 *
 * Pattern: HttpTestingController intercepts the outgoing request so we can
 * assert exact URL, method, and headers without a real network call.
 * fakeAsync + tick() drives the RxJS timeout operator for T-12.
 */

import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TimeoutError } from 'rxjs';

import {
  HttpWalletDiscoveryGateway,
  WALLET_DISCOVERY_TIMEOUT_MS,
  isValidWalletConfigMetadataDto,
  readOnboardingMode,
  readSignupUrl,
} from './http-wallet-discovery.gateway';
import { UrlResolverService } from '../services/url-resolver.service';
import { WalletConfigMetadataDto } from '../models/wallet-discovery.model';
import { WALLET_DISCOVERY_PATH } from '../constants/api.constants';
import { environment } from 'src/environments/environment';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Valid DTO for a browser-mode tenant. */
const BROWSER_DTO: WalletConfigMetadataDto = {
  wallet_mode: 'browser',
  key_manager: null,
};

function setup(): { gateway: HttpWalletDiscoveryGateway; httpMock: HttpTestingController; expectedUrl: string } {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      HttpWalletDiscoveryGateway,
    ],
  });

  return {
    gateway: TestBed.inject(HttpWalletDiscoveryGateway),
    httpMock: TestBed.inject(HttpTestingController),
    expectedUrl: `${window.location.origin}${WALLET_DISCOVERY_PATH}`,
  };
}

// ---------------------------------------------------------------------------
// T-11 — fetch emits GET with correct URL and headers
// AC-009.1c, AC-009.6b
// ---------------------------------------------------------------------------

describe('HttpWalletDiscoveryGateway > fetch > emits GET with correct URL and headers', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    TestBed.resetTestingModule();
  });

  it('issues a GET to <origin>/<walletDiscoveryPath>', () => {
    const { gateway, httpMock, expectedUrl } = setup();

    gateway.fetch().subscribe();

    const req = httpMock.expectOne(expectedUrl);
    expect(req.request.method).toBe('GET');

    req.flush(BROWSER_DTO);
  });

  it('sends Accept: application/json header', () => {
    const { gateway, httpMock, expectedUrl } = setup();

    gateway.fetch().subscribe();

    const req = httpMock.expectOne(expectedUrl);
    expect(req.request.headers.get('Accept')).toBe('application/json');

    req.flush(BROWSER_DTO);
  });

  it('does not send an Authorization header (endpoint is public — AC-009.1c)', () => {
    const { gateway, httpMock, expectedUrl } = setup();

    gateway.fetch().subscribe();

    const req = httpMock.expectOne(expectedUrl);
    expect(req.request.headers.has('Authorization')).toBe(false);

    req.flush(BROWSER_DTO);
  });

  it('does not send an X-Tenant-Id header (endpoint is public — AC-009.1c)', () => {
    const { gateway, httpMock, expectedUrl } = setup();

    gateway.fetch().subscribe();

    const req = httpMock.expectOne(expectedUrl);
    expect(req.request.headers.has('X-Tenant-Id')).toBe(false);

    req.flush(BROWSER_DTO);
  });

  it('does not set withCredentials (no cookies — AC-009.1c)', () => {
    const { gateway, httpMock, expectedUrl } = setup();

    gateway.fetch().subscribe();

    const req = httpMock.expectOne(expectedUrl);
    expect(req.request.withCredentials).toBe(false);

    req.flush(BROWSER_DTO);
  });

  it('emits the response body exactly once and completes', () => {
    const { gateway, httpMock, expectedUrl } = setup();

    const emitted: WalletConfigMetadataDto[] = [];
    let completed = false;

    gateway.fetch().subscribe({
      next: (dto) => emitted.push(dto),
      complete: () => { completed = true; },
    });

    const req = httpMock.expectOne(expectedUrl);
    req.flush(BROWSER_DTO);

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual(BROWSER_DTO);
    expect(completed).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// T-12 — fetch errors with TimeoutError after WALLET_DISCOVERY_TIMEOUT_MS
// AC-009.4c
// ---------------------------------------------------------------------------

describe('HttpWalletDiscoveryGateway > fetch > times out at 2000ms', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('WALLET_DISCOVERY_TIMEOUT_MS constant is exactly 2000', () => {
    expect(WALLET_DISCOVERY_TIMEOUT_MS).toBe(2000);
  });

  it('errors with TimeoutError when the endpoint does not respond within 2000 ms', fakeAsync(() => {
    const { gateway, httpMock, expectedUrl } = setup();

    let caughtError: unknown;

    gateway.fetch().subscribe({
      error: (err) => { caughtError = err; },
    });

    // Advance time past the 2000 ms threshold without flushing the request.
    // The RxJS timeout operator fires and the subscriber receives TimeoutError.
    // HttpTestingController still holds the open request in its queue; we must
    // consume it before verify() or it is reported as unexpected. The request
    // was already unsubscribed by the timeout, so we use match() + error() to
    // drain it without triggering "Cannot flush a cancelled request".
    tick(WALLET_DISCOVERY_TIMEOUT_MS + 1);

    // Drain the cancelled-but-still-queued request.
    httpMock.match(expectedUrl).forEach((req) => {
      if (!req.cancelled) {
        req.flush(BROWSER_DTO);
      }
    });

    httpMock.verify();

    expect(caughtError).toBeInstanceOf(TimeoutError);
  }));

  it('does not error before the 2000 ms window elapses', fakeAsync(() => {
    const { gateway, httpMock, expectedUrl } = setup();

    let caughtError: unknown;

    gateway.fetch().subscribe({
      error: (err) => { caughtError = err; },
    });

    // Just under the threshold — no timeout yet.
    tick(WALLET_DISCOVERY_TIMEOUT_MS - 1);

    expect(caughtError).toBeUndefined();

    // Flush before the timeout fires to close the subscription cleanly.
    httpMock.expectOne(expectedUrl).flush(BROWSER_DTO);
    httpMock.verify();
  }));
});

// ---------------------------------------------------------------------------
// EUD-315 — onboarding mode and signup URL (AC-15, AC-18, EC-09)
// ---------------------------------------------------------------------------

describe('HttpWalletDiscoveryGateway > onboarding metadata', () => {
  const dto = (extra: Partial<WalletConfigMetadataDto>): WalletConfigMetadataDto =>
    ({ wallet_mode: 'server', key_manager: 'db', ...extra });

  it('keeps a payload valid whatever the onboarding fields carry', () => {
    expect(isValidWalletConfigMetadataDto(dto({ onboarding_mode: 'restricted', signup_url: 'https://x.example/' }))).toBe(true);
    expect(isValidWalletConfigMetadataDto({ ...dto({}), onboarding_mode: 42, signup_url: {} })).toBe(true);
  });

  it('reads open when onboarding_mode is absent (older service) or open', () => {
    expect(readOnboardingMode(dto({}))).toBe('open');
    expect(readOnboardingMode(dto({ onboarding_mode: 'open' }))).toBe('open');
  });

  it('reads restricted for restricted and for any unknown value', () => {
    expect(readOnboardingMode(dto({ onboarding_mode: 'restricted' }))).toBe('restricted');
    expect(readOnboardingMode(dto({ onboarding_mode: 'closed' }))).toBe('restricted');
    expect(readOnboardingMode({ ...dto({}), onboarding_mode: 1 } as unknown as WalletConfigMetadataDto)).toBe('restricted');
  });

  it('reads the signup URL only in restricted mode', () => {
    expect(readSignupUrl(dto({ onboarding_mode: 'restricted', signup_url: 'https://portal.example.org/' })))
      .toBe('https://portal.example.org/');
    expect(readSignupUrl(dto({ onboarding_mode: 'open', signup_url: 'https://portal.example.org/' }))).toBeNull();
  });

  it('drops a missing, malformed or non-http(s) signup URL', () => {
    expect(readSignupUrl(dto({ onboarding_mode: 'restricted' }))).toBeNull();
    expect(readSignupUrl(dto({ onboarding_mode: 'restricted', signup_url: '' }))).toBeNull();
    expect(readSignupUrl(dto({ onboarding_mode: 'restricted', signup_url: 'not a url' }))).toBeNull();
    expect(readSignupUrl(dto({ onboarding_mode: 'restricted', signup_url: 'javascript:alert(1)' }))).toBeNull();
  });
});

describe('HttpWalletDiscoveryGateway > native app build (fixed tenant)', () => {
  const original = { tenant: environment.tenant, server_url: environment.server_url };

  afterEach(() => {
    Object.assign(environment, original);
    TestBed.inject(HttpTestingController).verify();
    TestBed.resetTestingModule();
  });

  it('asks the backend origin, not the page origin (https://localhost in the APK)', () => {
    Object.assign(environment, { tenant: 'cgcom', server_url: 'https://cgcom.example.net/business-wallet' });
    const { gateway, httpMock } = setup();

    gateway.fetch().subscribe();

    httpMock.expectOne(`https://cgcom.example.net${WALLET_DISCOVERY_PATH}`).flush(BROWSER_DTO);
  });

  it('keeps the page origin when no tenant is fixed (web app)', () => {
    Object.assign(environment, { tenant: '', server_url: 'https://cgcom.example.net/business-wallet' });
    const { gateway, httpMock, expectedUrl } = setup();

    gateway.fetch().subscribe();

    httpMock.expectOne(expectedUrl).flush(BROWSER_DTO);
  });
});
