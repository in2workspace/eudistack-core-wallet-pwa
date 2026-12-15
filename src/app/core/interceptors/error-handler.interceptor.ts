import { Injectable, Injector, inject } from '@angular/core';
import { isInstanceRequired } from '../services/wallet-instance.service';
import {
  HttpInterceptor,
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpErrorResponse,
} from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ToastServiceHandler } from '../../shared/services/toast.service';
import { SERVER_PATH, WALLET_DISCOVERY_PATH } from '../constants/api.constants';
import { UrlResolverService } from '../services/url-resolver.service';
import { SessionExpiryMarkerService } from '../services/session-expiry-marker.service';
import { AuthService } from '../services/auth.service';
import { defaultHttpToTranslationKey } from '../../shared/helpers/http-error-message';
import { isBackendUrl } from '../utils/backend-url.util';

/** `PATCH .../api/v1/credentials/{id}/status` (see WalletService.updateCredentialStatus). */
function isCredentialStatusUpdate(method: string, pathname: string): boolean {
  return method === 'PATCH'
    && pathname.includes(`${SERVER_PATH.CREDENTIALS}/`)
    && pathname.endsWith('/status');
}

/**
 * `DELETE .../api/v1/credentials/{id}`: the page that deletes shows its own alert.
 */
function isCredentialDeletion(method: string, pathname: string): boolean {
  if (method !== 'DELETE') return false;
  const prefix = `${SERVER_PATH.CREDENTIALS}/`;
  const at = pathname.indexOf(prefix);
  return at >= 0 && !pathname.slice(at + prefix.length).includes('/');
}

@Injectable()
export class HttpErrorInterceptor implements HttpInterceptor {
  private readonly toastServiceHandler = inject(ToastServiceHandler);
  private readonly urlResolver = inject(UrlResolverService);
  private readonly sessionExpiryMarker = inject(SessionExpiryMarkerService);
  private readonly injector = inject(Injector);

  private logHandledSilentlyErrorMsg(errMsg: string) {
    console.error('Handled silently:', errMsg);
  }

  public intercept(
    request: HttpRequest<unknown>,
    next: HttpHandler
  ): Observable<HttpEvent<unknown>> {
    //todo refactor this handler (conditional structure)

    return next.handle(request).pipe(
      catchError((errorResp: HttpErrorResponse) => {
        // authInterceptor already ended the session for this exact 401 and sent the
        // user to the access screen, which tells them the session has expired (EUD-8,
        // FR-18). Falling through to the generic branch below would stack an unrelated
        // "Something went wrong" toast on top of it.
        if (this.sessionExpiryMarker.isSessionExpired(errorResp)) {
          this.logHandledSilentlyErrorMsg('Session expired');
          return throwError(() => errorResp);
        }


        // Normalize URL to ensure request params are not included in the conditionals below
        const urlObj = new URL(request.url, window.location.origin);
        const href = urlObj.href;
        // Parsed origin + path boundary, not a string prefix.
        const isOwnBackend = isBackendUrl(href, this.urlResolver.serverUrl());
        const pathname = urlObj.pathname;

        let errMessage =
          errorResp.error?.message || errorResp.message || 'Unknown Http error';
        const errStatus = errorResp.status ?? errorResp.error?.status;

        // Not backend errors. Must return before AuthService is injected: during start-up that would fix
        // its implementation before discovery has chosen the wallet mode.
        if (pathname.endsWith(WALLET_DISCOVERY_PATH) || pathname.startsWith('/assets/')) {
          this.logHandledSilentlyErrorMsg(errMessage);
          return throwError(() => errorResp);
        }

        // The session is already gone by the time this error arrived (e.g. a request
        // racing the scheduled background refresh that just called forceLogout()) —
        // the user has already seen, or is about to see, the dedicated session-expired
        // notice from that path. A second, unrelated "something went wrong" toast here
        // would just be noise stacked on top of it.
        if (!this.injector.get(AuthService).isLoggedIn()) {
          this.logHandledSilentlyErrorMsg(errMessage);
          return throwError(() => errorResp);
        }

        if (!isOwnBackend) {
          // Do not toast for 3rd party endpoints (issuers, well-known, etc.)
          this.logHandledSilentlyErrorMsg(errMessage);
          return throwError(() => errorResp);
        }

        // DON'T SHOW POPUP CASES
        const shouldHandleSilently =
          // static assets (theme.json, i18n, etc.) — not real backend errors
          pathname.startsWith('/assets/') ||
          // well-known wallet discovery endpoint — silent fallback by design (AD-2)
          pathname.endsWith(WALLET_DISCOVERY_PATH) ||
          // get credentials endpoint
          (pathname.endsWith(SERVER_PATH.CREDENTIALS) &&
            errMessage?.startsWith('The credentials list is empty')) ||
          // OID4VCI finalize endpoint
          urlObj.href.endsWith(SERVER_PATH.CREDENTIAL_RESPONSE) ||
          // REQUEST SIGNATURE endpoint
          pathname.endsWith(SERVER_PATH.CREDENTIALS_SIGNED_BY_ID) ||
          // Auth endpoints: the access screen shows every outcome of the email flow,
          // the passkey ceremonies and the session itself, and the device management
          // page its own. `includes` (not `startsWith`): serverUrl() falls back to
          // `${origin}/business-wallet`, so the real path is prefixed
          // (`/business-wallet/api/v1/auth/...`), not a bare `/api/v1/auth/...`.
          pathname.includes('/api/v1/auth/') ||
          // Devices (EUD-15): binding answers 404/410 when the remembered device is gone, which the Wallet App
          // resolves by asking to register it; "Registrar este dispositivo" and "Dispositivos" show their own errors.
          pathname.includes('/api/v1/wallet-instances') ||
          // A session without device: the auth interceptor binds it again or goes to "Registrar este dispositivo".
          isInstanceRequired(errorResp) ||
          // passkey custody salt endpoints — the key flow reports its own errors, and a 404 must not say why
          pathname.includes(SERVER_PATH.PASSKEY_PRF_SALTS) ||
          // Background sync the user never triggered directly: activity history
          // (sync after login, list on Actividad, append after saving/deleting a
          // credential) and credential lifecycle status persistence. Callers already
          // treat them as best-effort (local cache stays authoritative), so a failure
          // here must not pop a generic modal over an operation that succeeded (W-10).
          pathname.endsWith(SERVER_PATH.ACTIVITY) ||
          isCredentialStatusUpdate(request.method, pathname) ||
          // The caller reports a failed deletion itself.
          isCredentialDeletion(request.method, pathname);

        if (shouldHandleSilently) {
          this.logHandledSilentlyErrorMsg(errMessage);
          return throwError(() => errorResp);
        }

        // SHOW POPUP CASES
        // same-device credential offer request
        // todo keep this only while we keep the old activation flow
        if (pathname.endsWith(SERVER_PATH.REQUEST_CREDENTIAL)) {
          if (errMessage.startsWith('Incorrect PIN')) {
            // simply don't change the message, the one from backend is ok
          } else if (errStatus === 504 || errStatus === 408) {
            // 504 for nginx Gateway timeout, 408 for backend
            errMessage = 'PIN expired';
          }
        }

        if (errStatus === 410) {
          // Several distinct 410 causes exist (offer expired vs. offer already
          // processed): the helper resolves the Problem Details `type` first.
          this.toastServiceHandler.showErrorAlertByTranslateLabel(defaultHttpToTranslationKey(errorResp)).subscribe();
        } else {
          // EBW errors are RFC 7807 ProblemDetails (`detail`, no `message`), so the
          // text rarely matches a known backend message: fall back to a message
          // describing the HTTP status instead of the generic one.
          this.toastServiceHandler.showErrorAlert(errMessage, defaultHttpToTranslationKey(errorResp)).subscribe();
        }
        console.error('Error occurred:', errorResp);

        return throwError(() => errorResp);
      })
    );
  }
}
