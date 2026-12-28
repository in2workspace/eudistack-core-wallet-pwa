import { inject, Injectable } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { isPasskeyLocked, passkeyLockedAvailableAt } from 'src/app/core/models/error/WalletAuthError';

/** What the holder tried when the service answered 403 `passkey_locked`: the title follows it. */
export type LockedAction = 'passkeys' | 'devices' | 'emails';

/**
 * The notice for a 403 `passkey_locked`: the key of the session was added less than 7 days ago and cannot change
 * other keys, devices or emails yet. Nothing is deleted on the screen that asked.
 */
@Injectable({ providedIn: 'root' })
export class PasskeyLockAlertService {
  private readonly alertController = inject(AlertController);
  private readonly translate = inject(TranslateService);

  /** Shows the notice and returns `true` when `err` is a `passkey_locked`; returns `false` and shows nothing otherwise. */
  public async showIfLocked(err: unknown, action: LockedAction): Promise<boolean> {
    if (!isPasskeyLocked(err)) return false;
    const availableAt = passkeyLockedAvailableAt(err);
    const alert = await this.alertController.create({
      header: this.translate.instant(`passkey-lock.title-${action}`),
      message: availableAt
        ? this.translate.instant('passkey-lock.message', { date: formatDate(availableAt) })
        : this.translate.instant('passkey-lock.message-no-date'),
      buttons: [{ text: this.translate.instant('passkey-lock.ok'), role: 'cancel' }],
    });
    await alert.present();
    return true;
  }
}

/** dd/mm/yyyy, in the holder's time zone. */
function formatDate(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}
