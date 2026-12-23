import { Component, DestroyRef, ElementRef, Injector, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { ActionSheetController, AlertController, IonicModule } from '@ionic/angular';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { timeout } from 'rxjs/operators';
import { AUTH_PROBLEM_TYPE, authProblemType } from 'src/app/core/models/error/WalletAuthError';
import { RemoteAuthService } from 'src/app/core/services/auth.service';
import { PasskeyApiService, PasskeyInfo } from 'src/app/core/services/passkey-api.service';
import { PasskeyCeremonyService } from 'src/app/core/services/passkey-ceremony.service';
import { WalletDiscoveryService } from 'src/app/core/services/wallet-discovery.service';
import { PasskeyLockAlertService } from 'src/app/shared/services/passkey-lock-alert.service';

export const PASSKEY_LIST_TIMEOUT_MS = 10_000;
const REMOVE_CONFIRM_ID = 'passkeys-remove-confirm';

/**
 * "Llaves de acceso": the passkeys of the account, the current one first and marked with text. Each one can be
 * removed after a confirmation that says what is lost. The service refuses to remove the last key (409
 * `last_passkey`) and answers 403 `passkey_locked` while the key of the session is less than 7 days old. Removing
 * the current key ends the session here. Server mode only.
 */
@Component({
  selector: 'app-passkeys',
  templateUrl: './passkeys.page.html',
  // The cards are the ones of "Dispositivos": same classes, same tokens.
  styleUrls: ['../devices/devices.page.scss'],
  imports: [IonicModule, DatePipe, TranslateModule],
})
// eslint-disable-next-line @angular-eslint/component-class-suffix
export class PasskeysPage implements OnInit {
  public readonly passkeys = signal<PasskeyInfo[]>([]);
  public readonly loading = signal(true);
  public readonly error = signal(false);
  public readonly unavailable = signal(false);

  /** The current key first, then the most recently added. */
  public readonly sortedPasskeys = computed(() => [...this.passkeys()].sort(
    (a, b) => Number(b.current === true) - Number(a.current === true) || b.createdAt.localeCompare(a.createdAt)
  ));

  @ViewChild('heading') private readonly heading?: ElementRef<HTMLElement>;

  private readonly passkeyApi = inject(PasskeyApiService);
  private readonly ceremony = inject(PasskeyCeremonyService);
  private readonly lockAlert = inject(PasskeyLockAlertService);
  // RemoteAuthService only in server mode: creating it in browser mode would start a server session handling.
  private readonly injector = inject(Injector);
  private readonly alertController = inject(AlertController);
  private readonly actionSheetController = inject(ActionSheetController);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router);
  private readonly discovery = inject(WalletDiscoveryService);
  private readonly destroyRef = inject(DestroyRef);
  /** A removal in flight: a second tap is ignored. */
  private busy = false;

  public ngOnInit(): void {
    if (this.discovery.mode() !== 'server') {
      this.loading.set(false);
      this.unavailable.set(true);
      this.focusHeading();
      return;
    }
    this.load();
    this.focusHeading();
  }

  public backToSettings(): void {
    void this.router.navigate(['/tabs/settings']);
  }

  /** The devices registered with the key, or a generic name. */
  public name(passkey: PasskeyInfo): string {
    const names = passkey.deviceNames ?? [];
    return names.length > 0 ? names.join(', ') : this.translate.instant('passkeys.default-name');
  }

  public load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.passkeyApi.listPasskeys().pipe(
      timeout(PASSKEY_LIST_TIMEOUT_MS),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: passkeys => {
        this.passkeys.set(passkeys);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  /** The [...] menu of a key: Quitar. */
  public async openMenu(passkey: PasskeyInfo): Promise<void> {
    const sheet = await this.actionSheetController.create({
      header: this.name(passkey),
      buttons: [
        {
          text: this.translate.instant('passkeys.remove'),
          icon: 'trash-outline',
          role: 'destructive',
          handler: () => { void this.remove(passkey); },
        },
        { text: this.translate.instant('passkeys.cancel'), role: 'cancel' },
      ],
    });
    await sheet.present();
  }

  /**
   * Confirmation before removing. With passkey custody it says that what was saved with the key is lost and has to
   * be requested again. 409 `last_passkey` and other failures keep the dialog open with a message; 403
   * `passkey_locked` closes it and shows the lock notice. Nothing leaves the list unless the service answers 204.
   */
  public async remove(passkey: PasskeyInfo): Promise<void> {
    const current = passkey.current === true;
    const custody = this.ceremony.hasPasskeyCustody();
    const message = [
      this.translate.instant(custody ? 'passkeys.remove-message-custody' : 'passkeys.remove-message'),
      current ? this.translate.instant('passkeys.remove-current-message') : '',
    ].filter(Boolean).join(' ');
    const alert = await this.alertController.create({
      header: this.translate.instant('passkeys.remove-header'),
      message,
      buttons: [
        { text: this.translate.instant('passkeys.cancel'), role: 'cancel' },
        {
          text: this.translate.instant('passkeys.remove-confirm'),
          role: 'destructive',
          id: REMOVE_CONFIRM_ID,
          handler: () => this.confirmRemoval(alert, passkey),
        },
      ],
    });
    await alert.present();
  }

  private async confirmRemoval(alert: HTMLIonAlertElement, passkey: PasskeyInfo): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    try {
      await firstValueFrom(this.passkeyApi.deletePasskey(passkey.id), { defaultValue: undefined });
    } catch (err: unknown) {
      if (await this.lockAlert.showIfLocked(err, 'passkeys')) {
        return true;
      }
      alert.message = this.translate.instant(this.errorKey(err));
      return false;
    } finally {
      this.busy = false;
    }
    await this.afterRemoval(passkey);
    return true;
  }

  private errorKey(err: unknown): string {
    if (err instanceof HttpErrorResponse && err.status === 409 && authProblemType(err) === AUTH_PROBLEM_TYPE.LAST_PASSKEY) {
      return 'passkeys.errors.last';
    }
    return 'passkeys.errors.failed';
  }

  /** Keeps the Signal API in step with the new list; the current key removed ends the session here. */
  private async afterRemoval(removed: PasskeyInfo): Promise<void> {
    const remaining = this.passkeys().filter(p => p.id !== removed.id);
    this.passkeys.set(remaining);
    const auth = this.injector.get(RemoteAuthService);
    await auth.signalAcceptedPasskeys(remaining.map(p => p.credentialId));
    if (removed.current === true) {
      auth.forceLogout();
    }
  }

  private focusHeading(): void {
    setTimeout(() => this.heading?.nativeElement.focus());
  }
}
