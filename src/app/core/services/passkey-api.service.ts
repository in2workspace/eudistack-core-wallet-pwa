import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { UrlResolverService } from './url-resolver.service';

/**
 * A passkey of the account, as `GET /auth/passkeys` returns it. The last three fields come from newer versions of
 * the service: when they are missing the passkey is not the current one, has full permissions and has no devices.
 */
export interface PasskeyInfo {
  id: string;
  credentialId: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** The passkey of this session. */
  current?: boolean;
  /** When the passkey gets full permissions (RFC 3339), or `null` when it already has them. */
  fullPermissionsAt?: string | null;
  /** Names of the active devices registered with this passkey. */
  deviceNames?: string[];
}

/**
 * The passkeys of the account (server mode): read for "Llaves de acceso", for the Signal API and to find the WebAuthn
 * credential of the session's passkey, and removed one by one. The passkeys API does not manage devices (EUD-15
 * AD-4): devices are the Wallet Instances (`WalletInstanceService`). Registering a passkey is a WebAuthn ceremony verified by the service: see
 * `PasskeyCeremonyService` (EUD-8).
 */
@Injectable({ providedIn: 'root' })
export class PasskeyApiService {
  private readonly http = inject(HttpClient);
  private readonly urlResolver = inject(UrlResolverService);

  private get authBase(): string { return `${this.urlResolver.serverUrl()}/api/v1/auth`; }

  /** `GET /auth/passkeys`. */
  listPasskeys(): Observable<PasskeyInfo[]> {
    return this.http.get<PasskeyInfo[]>(`${this.authBase}/passkeys`);
  }

  /** `DELETE /auth/passkeys/{id}`: 204; 404; 409 `last_passkey`; 403 `passkey_locked`. */
  deletePasskey(id: string): Observable<void> {
    return this.http.delete<void>(`${this.authBase}/passkeys/${encodeURIComponent(id)}`);
  }
}
