import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of } from 'rxjs';
import { FinalizeIssuancePayload } from '../models/FinalizeIssuancePayload';
import { VerifiableCredential } from '../models/verifiable-credential';
import { CredentialParserService } from '../utils/credential-parser.util';
import { isDuplicateCredential } from '../utils/credential-duplicate.util';
import { credentialStatusOf } from '../utils/credential-filter.util';
import { WalletService } from './wallet.service';
import { CredentialCacheService } from '../../shared/services/credential-cache.service';

/**
 * Tells whether a credential that has just arrived is a copy of one the session passkey already holds.
 * It never blocks an issuance: when the comparison cannot run, the answer is "not a duplicate".
 */
@Injectable({ providedIn: 'root' })
export class CredentialDuplicateService {
  private readonly parser = inject(CredentialParserService);
  private readonly walletService = inject(WalletService);
  private readonly credentialCache = inject(CredentialCacheService);

  public isDuplicate(flowResult: FinalizeIssuancePayload): Observable<boolean> {
    const response = flowResult.credentialResponseWithStatus;
    // A deferred credential has not arrived yet.
    if (response.statusCode === 202) return of(false);
    try {
      const raw = response.credentialResponse.credentials?.[0]?.credential;
      if (!raw) return of(false);
      const received = this.parser.parseRawCredential(raw, flowResult.format);
      // In server mode the service returns only the attestations of the session passkey.
      return this.walletService.loadCredentialsForPresentation().pipe(
        map((stored) => this.credentialCache.status() !== 'error' && this.holdsCopyOf(stored, received)),
        catchError((err: unknown) => this.cannotCompare(err))
      );
    } catch (err: unknown) {
      return this.cannotCompare(err);
    }
  }

  /** Only a copy that still works counts: a revoked or expired one must not block a new one. */
  private holdsCopyOf(stored: VerifiableCredential[], received: VerifiableCredential): boolean {
    return stored.some((candidate) => credentialStatusOf(candidate) === 'VALID' && isDuplicateCredential(received, candidate));
  }

  private cannotCompare(err: unknown): Observable<boolean> {
    // Only the kind of error is logged: the credential holds personal data.
    console.error('[CredentialDuplicateService] Duplicate check skipped:', err instanceof Error ? err.name : typeof err);
    return of(false);
  }
}
