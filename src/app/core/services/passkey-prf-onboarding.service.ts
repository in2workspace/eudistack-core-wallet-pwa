import { Injectable } from '@angular/core';

const PENDING_KEY = 'passkey-prf-onboarding-pending';

/**
 * The notice that explains the passkey just created. It is due once per creation, and it stays due
 * on this browser (not only in this tab) until the holder accepts it. Signing in never makes it due.
 */
@Injectable({ providedIn: 'root' })
export class PasskeyPrfOnboardingService {
  isAccepted(): boolean {
    return localStorage.getItem(PENDING_KEY) !== 'true';
  }

  /** A passkey was created: show the notice before the wallet opens. */
  requireNotice(): void {
    localStorage.setItem(PENDING_KEY, 'true');
  }

  markAccepted(): void {
    localStorage.removeItem(PENDING_KEY);
  }
}
