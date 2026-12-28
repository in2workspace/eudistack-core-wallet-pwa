import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { UrlResolverService } from './url-resolver.service';

/** An email of the wallet account, as `GET /account/emails` returns it. */
export interface AccountEmail {
  id: string;
  email: string;
  /** This email receives the notices of the account. */
  notices: boolean;
  createdAt: string;
}

/** Whether the service has the account emails: `unavailable` after a 404 (an older service). */
export type AccountEmailsAvailability = 'unknown' | 'available' | 'unavailable';

/**
 * The emails of the account (server mode): they all open the wallet, one of them receives the notices. Adding one
 * needs a code sent to it. Writes answer 403 `passkey_locked` while the key of the session is locked.
 */
@Injectable({ providedIn: 'root' })
export class AccountEmailsService {
  private readonly http = inject(HttpClient);
  private readonly urlResolver = inject(UrlResolverService);
  private readonly _availability = signal<AccountEmailsAvailability>('unknown');

  /** Read-only: the menu hides the entry when it is `unavailable`. */
  public readonly availability = this._availability.asReadonly();

  private get base(): string { return `${this.urlResolver.serverUrl()}/api/v1/account/emails`; }

  /** `GET /account/emails`. A 404 marks the feature as unavailable and the error is rethrown. */
  public list(): Observable<AccountEmail[]> {
    return this.http.get<AccountEmail[]>(this.base).pipe(
      tap({
        next: () => this._availability.set('available'),
        error: (err: unknown) => {
          if (err instanceof HttpErrorResponse && err.status === 404) this._availability.set('unavailable');
        },
      })
    );
  }

  /** `POST /account/emails/code`: 202, the same answer whether or not the email is taken. */
  public requestCode(email: string): Observable<void> {
    return this.http.post<void>(`${this.base}/code`, { email });
  }

  /** `POST /account/emails`: 201 with the new item; 409 `email_in_use`; code errors as in the email verification. */
  public add(email: string, code: string): Observable<AccountEmail> {
    return this.http.post<AccountEmail>(this.base, { email, code });
  }

  /** `PUT /account/emails/{id}/notices`: 204. */
  public setNotices(id: string): Observable<void> {
    return this.http.put<void>(`${this.base}/${encodeURIComponent(id)}/notices`, null);
  }

  /** `DELETE /account/emails/{id}`: 204; 409 `notices_email`. */
  public remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${encodeURIComponent(id)}`);
  }
}
