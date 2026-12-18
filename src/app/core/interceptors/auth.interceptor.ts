import { HttpContextToken, HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AuthService, isRefreshTokenRejected } from '../services/auth.service';
import { UrlResolverService } from '../services/url-resolver.service';
import { SessionExpiryMarkerService } from '../services/session-expiry-marker.service';
import { RegistrationTicketService } from '../services/registration-ticket.service';
import { WALLET_DISCOVERY_PATH } from '../constants/api.constants';
import { isInstanceRequired } from '../services/wallet-instance.service';
import { DOCUMENT } from '@angular/common';
import { isBackendUrl } from '../utils/backend-url.util';

export const AUTH_RETRY_AFTER_REFRESH = new HttpContextToken<boolean>(() => false);

/** Set on the one retry after binding the session to its device (EUD-15). */
export const INSTANCE_RETRY = new HttpContextToken<boolean>(() => false);

/** Routes of the Wallet Instances (EUD-15): exempt from `instance_required` on the service. */
const WALLET_INSTANCES_PATH = '/api/v1/wallet-instances';

/** Languages the Wallet Unit Service writes emails in (EUD-8 FR-38). */
const EMAIL_LANGUAGES = new Set(['es', 'ca', 'en']);

/** Header the Wallet Unit Service requires on the endpoints that use the session cookie (CSRF). */
export const WALLET_REQUEST_HEADER = 'X-Wallet-Request';

const AUTH_PATH = '/api/v1/auth/';

/**
 * How a request to the Wallet Unit Service's own `/api/v1/auth/*` is credentialed
 * (EUD-8 `annex/openapi.yaml`):
 *
 * - `public`: email verification and the "it was not me" disavowal (EUD-315) — nothing.
 * - `optional-session`: redeeming an onboarding ticket (EUD-315) — the session
 *   token only when a session is open, and never a renewal nor a retry on a 401
 *   (`invalid_ticket` is a 401 and says nothing about the session).
 * - `ticket`: passkey registration, and sign-in during the email flow — the
 *   registration ticket, if any, plus the cookie (opening a session ends the one
 *   of the cookie and sets a new one). The two calls that open a session
 *   (`POST /auth/sessions`, `POST /auth/passkeys/registration`) also carry
 *   `X-Wallet-Request`, since they read the cookie.
 * - `cookie`: renewal — the cookie and `X-Wallet-Request`, no token.
 * - `session-cookie`: ending sessions — the session token, the cookie and `X-Wallet-Request`.
 * - `session`: device management (`/auth/passkeys`) and any other API — the session token.
 */
type AuthRoute = 'public' | 'optional-session' | 'ticket' | 'ticket-cookie' | 'cookie' | 'session-cookie' | 'session';

function authRouteOf(url: string): AuthRoute {
  const authPathAt = url.indexOf(AUTH_PATH);
  if (authPathAt < 0) return 'session';
  const path = url.slice(authPathAt + AUTH_PATH.length).split(/[?#]/)[0];

  if (path === 'register' || path === 'verify-email' || path === 'onboarding-tickets/disavowals') return 'public';
  if (path === 'onboarding-tickets/redeem') return 'optional-session';
  if (path === 'refresh') return 'cookie';
  if (path === 'sessions/current' || path === 'sessions/others') return 'session-cookie';
  if (path === 'sessions' || path === 'passkeys/registration') return 'ticket-cookie';
  if (path === 'sessions/options' || path === 'passkeys/registration/options') return 'ticket';
  return 'session';
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  // --- Early exits: never need a token, and must NOT trigger inject(AuthService)
  // because APP_INITIALIZER runs these requests before WalletDiscoveryService
  // resolves its snapshot (AUTH_SERVICE_PROVIDER factory timing, EUDISTACK-502).
  const urlResolver = inject(UrlResolverService);

  // Public well-known endpoint (EUDISTACK-412)
  if (req.url.endsWith(WALLET_DISCOVERY_PATH)) {
    return next(req);
  }

  // Static assets — never authenticated; also fired by ThemeService during bootstrap
  if (req.url.startsWith('/assets/') || req.url.includes('/assets/tenants/')) {
    return next(req);
  }

  // External requests (e.g. verifier auth-response, issuer well-known).
  // Parsed origin + path boundary, not a string prefix.
  if (!isBackendUrl(req.url, urlResolver.serverUrl())) {
    return next(req);
  }

  // EUD-8 AD-10: the Wallet Unit Service writes the holder's emails in the language of the Wallet App.
  req = withLanguage(req, inject(DOCUMENT));

  const route = authRouteOf(req.url);
  switch (route) {
    case 'public':
      return next(req);
    case 'optional-session':
      return sendWithOptionalSession(req, next);
    case 'ticket':
      return next(withTicket(req, inject(RegistrationTicketService).get()));
    case 'ticket-cookie':
      return next(withCookie(withTicket(req, inject(RegistrationTicketService).get())));
    case 'cookie':
      return next(withCookie(req));
    case 'session-cookie':
      // A rejected token is not retried: these calls end sessions, so the caller decides.
      return next(withCookie(withSessionToken(req, inject(AuthService).getToken())));
    case 'session':
      return sendWithSession(req, next);
  }
};

/**
 * A call that tells the service who is signed in, if anyone (onboarding ticket
 * redemption, EUD-315). An open session whose access token lapsed renews it
 * first, so the service can recognise the account; no session, no token. The
 * call is never retried and a 401 never ends the session.
 */
const sendWithOptionalSession: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  if (!authService.isLoggedIn()) {
    return next(req);
  }
  return authService.whenAccessTokenReady().pipe(
    switchMap(() => next(withSessionToken(req, authService.getToken())))
  );
};

/**
 * Session-authenticated API call. Counts as activity (FR-19). A signed-in
 * session that let its access token expire renews it before sending. On a 401
 * the session is renewed once and the call retried; only a rejected renewal
 * (401 `invalid_session`, see `isRefreshTokenRejected`) ends the session and
 * goes to the access screen — any other renewal failure (400, 403, 5xx, 429,
 * offline) just fails this call and keeps the session.
 */
const sendWithSession: HttpInterceptorFn = (req, next) => {
  // Only inject AuthService here — all bootstrap requests have already returned above.
  // At this point APP_INITIALIZER has resolved and _snapshot is set (AD-1).
  const call: SessionCall = {
    req,
    next,
    authService: inject(AuthService),
    sessionExpiryMarker: inject(SessionExpiryMarkerService),
  };
  call.authService.recordActivity();

  return call.authService.whenAccessTokenReady().pipe(switchMap(() => sendAuthorized(call)));
};

/** A session-authenticated call in flight and the collaborators it needs. */
interface SessionCall {
  req: HttpRequest<unknown>;
  next: HttpHandlerFn;
  authService: AuthService;
  sessionExpiryMarker: SessionExpiryMarkerService;
}

function sendAuthorized(call: SessionCall): Observable<HttpEvent<unknown>> {
  const authorizedReq = withSessionToken(call.req, call.authService.getToken());
  return call.next(authorizedReq).pipe(
    // The device routes are the way to bind: recovering from one of them would wait on itself.
    catchError((err: HttpErrorResponse) => isInstanceRequired(err) && !call.req.url.includes(WALLET_INSTANCES_PATH)
      ? bindDeviceAndRetry(call, authorizedReq, err)
      : renewAndRetry(call, authorizedReq, err))
  );
}

/**
 * EUD-15 design §2.2: a 403 `instance_required` binds the session to its device once and retries the call once.
 * Without an active device of the account, the auth service goes to "Registrar este dispositivo" and the error
 * is returned.
 */
function bindDeviceAndRetry(
  call: SessionCall,
  authorizedReq: HttpRequest<unknown>,
  err: HttpErrorResponse
): Observable<HttpEvent<unknown>> {
  if (call.req.context.get(INSTANCE_RETRY)) {
    return throwError(() => err);
  }
  return call.authService.recoverDevice().pipe(
    switchMap(bound => bound
      ? call.next(withSessionToken(authorizedReq, call.authService.getToken()).clone({
        context: authorizedReq.context.set(INSTANCE_RETRY, true),
      }))
      : throwError(() => err))
  );
}

/** On a 401, renews the session once and retries the call; anything else is rethrown. */
function renewAndRetry(
  call: SessionCall,
  authorizedReq: HttpRequest<unknown>,
  err: HttpErrorResponse
): Observable<HttpEvent<unknown>> {
  if (err.status !== 401) {
    return throwError(() => err);
  }

  // Already signed out (e.g. the renewal before sending was rejected): nothing to renew.
  if (call.req.context.get(AUTH_RETRY_AFTER_REFRESH) || !call.authService.isLoggedIn()) {
    return endExpiredSession(call, err);
  }

  return call.authService.refreshAccessToken().pipe(
    catchError(refreshErr => isRefreshTokenRejected(refreshErr) ? endExpiredSession(call, err) : throwError(() => err)),
    switchMap(() => retryAfterRenewal(call, authorizedReq, err))
  );
}

function retryAfterRenewal(
  call: SessionCall,
  authorizedReq: HttpRequest<unknown>,
  err: HttpErrorResponse
): Observable<HttpEvent<unknown>> {
  const retryReq = withSessionToken(authorizedReq, call.authService.getToken()).clone({
    context: authorizedReq.context.set(AUTH_RETRY_AFTER_REFRESH, true),
  });
  return call.next(retryReq).pipe(
    catchError((retryErr: HttpErrorResponse) =>
      retryErr.status === 401 ? endExpiredSession(call, err) : throwError(() => retryErr))
  );
}

/** Ends the session after the 401 `err` and rethrows it. */
function endExpiredSession(call: SessionCall, err: HttpErrorResponse): Observable<never> {
  call.sessionExpiryMarker.markSessionExpired(err);
  if (call.authService.isLoggedIn()) {
    call.authService.forceLogout({ sessionExpired: true });
  }
  return throwError(() => err);
}

/**
 * `Accept-Language` with the active language of the Wallet App, when it is one the service writes emails in. The
 * app keeps `<html lang>` in step with the language it shows (UiTextTranslationService).
 */
function withLanguage<T>(req: HttpRequest<T>, document: Document): HttpRequest<T> {
  const language = (document.documentElement.lang || '').split('-')[0].toLowerCase();
  return EMAIL_LANGUAGES.has(language) ? req.clone({ setHeaders: { 'Accept-Language': language } }) : req;
}

function withSessionToken<T>(req: HttpRequest<T>, token: string): HttpRequest<T> {
  return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}

function withTicket<T>(req: HttpRequest<T>, ticket: string | null): HttpRequest<T> {
  const credentialed = req.clone({ withCredentials: true });
  return ticket ? credentialed.clone({ setHeaders: { Authorization: `Bearer ${ticket}` } }) : credentialed;
}

function withCookie<T>(req: HttpRequest<T>): HttpRequest<T> {
  return req.clone({ withCredentials: true, setHeaders: { [WALLET_REQUEST_HEADER]: '1' } });
}
