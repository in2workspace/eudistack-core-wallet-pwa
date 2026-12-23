import { Component, DestroyRef, Injector, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { timeout } from 'rxjs/operators';
import { DatePipe } from '@angular/common';
import { IonicModule, ModalController, PopoverController } from '@ionic/angular';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { RemoteAuthService } from 'src/app/core/services/auth.service';
import { WalletInstance, WalletInstanceService } from 'src/app/core/services/wallet-instance.service';
import { WalletDiscoveryService } from 'src/app/core/services/wallet-discovery.service';
import { ConfirmModalComponent } from 'src/app/shared/components/confirm-modal/confirm-modal.component';
import { PasskeyLockAlertService } from 'src/app/shared/services/passkey-lock-alert.service';
import { isPasskeyLocked } from 'src/app/core/models/error/WalletAuthError';
import { deviceTypeIcon } from './device-type-icon';
import { DeviceMenuComponent } from './device-menu/device-menu.component';
import { RenameDeviceModalComponent } from './rename-device-modal/rename-device-modal.component';

export const DEVICE_LIST_TIMEOUT_MS = 10_000;

/**
 * "Dispositivos" (EUD-15 wireframes, FR-09 to FR-17): the active devices of the account, the current one first
 * and marked with text, then by last use. Each one can be renamed and revoked; revoking the current one ends the
 * session here, forgets the device and goes to the access screen. Revoking never removes passkeys nor
 * attestations. Server mode only.
 */
@Component({
  selector: 'app-devices',
  templateUrl: './devices.page.html',
  styleUrls: ['./devices.page.scss'],
  imports: [IonicModule, DatePipe, TranslateModule],
})
// eslint-disable-next-line @angular-eslint/component-class-suffix
export class DevicesPage implements OnInit {
  public readonly devices = signal<WalletInstance[]>([]);
  public readonly loading = signal(true);
  public readonly error = signal(false);
  public readonly unavailable = signal(false);

  /** The current device first, then by last use, the most recent first (the service already sorts them). */
  public readonly sortedDevices = computed(() => {
    const list = [...this.devices()];
    return list.sort((a, b) => Number(b.current) - Number(a.current)
      || lastUse(b).localeCompare(lastUse(a)));
  });

  private readonly walletInstances = inject(WalletInstanceService);
  // RemoteAuthService only in server mode: creating it in browser mode would start a server session handling.
  private readonly injector = inject(Injector);
  private readonly modalController = inject(ModalController);
  private readonly popoverController = inject(PopoverController);
  private readonly lockAlert = inject(PasskeyLockAlertService);
  private readonly router = inject(Router);
  private readonly discovery = inject(WalletDiscoveryService);
  private readonly destroyRef = inject(DestroyRef);

  public ngOnInit(): void {
    if (this.discovery.mode() !== 'server') {
      this.loading.set(false);
      this.unavailable.set(true);
      return;
    }
    this.load();
  }

  /** "Volver" goes back to Ajustes (EUD-15 wireframe "Dispositivos"). */
  public backToSettings(): void {
    void this.router.navigate(['/tabs/settings']);
  }

  public icon(device: WalletInstance): string {
    return deviceTypeIcon(device.deviceType);
  }

  public load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.walletInstances.list().pipe(
      timeout(DEVICE_LIST_TIMEOUT_MS),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: devices => {
        this.devices.set(devices);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  /** The [...] menu of a device: Renombrar and Revocar, as a popover with the look of the wallet's menu. */
  public async openMenu(device: WalletInstance, event?: Event): Promise<void> {
    const popover = await this.popoverController.create({
      component: DeviceMenuComponent,
      componentProps: { deviceName: device.displayName },
      event,
      cssClass: 'custom-popover',
      alignment: 'end',
    });
    await popover.present();
    const { role } = await popover.onDidDismiss<unknown>();
    if (role === 'rename') {
      await this.rename(device);
    } else if (role === 'revoke') {
      await this.revoke(device);
    }
  }

  /**
   * "Renombrar dispositivo": not empty, 50 characters at most, with the character counter under the field and
   * Guardar disabled while the name is not valid; on failure the dialog stays open (FR-12, wireframe). The wallet's
   * modal look, in both themes (EUD-334 QA).
   */
  public async rename(device: WalletInstance): Promise<void> {
    const modal = await this.modalController.create({
      component: RenameDeviceModalComponent,
      componentProps: {
        currentName: device.displayName,
        save: async (name: string) => {
          const renamed = await firstValueFrom(this.walletInstances.rename(device.id, name));
          this.devices.update(list => list.map(d => d.id === renamed.id ? { ...renamed, current: d.current } : d));
        },
      },
      cssClass: 'confirm-modal',
      backdropDismiss: false,
      showBackdrop: false,
    });
    await modal.present();
    await modal.onDidDismiss();
  }

  /**
   * "Revocar" (FR-13 to FR-15): explicit confirmation that says the attestations and passkeys do not change. The
   * current device says the session ends now; after the revocation it is forgotten and the access screen shown.
   * While it runs the button says "Revocando"; if it fails the dialog stays open with a message. The wallet's
   * confirm modal, in both themes (EUD-334 QA).
   */
  public async revoke(device: WalletInstance): Promise<void> {
    const current = device.current;
    let lockedError: unknown = null;
    const modal = await this.modalController.create({
      component: ConfirmModalComponent,
      componentProps: {
        icon: current ? 'log-out-outline' : 'trash-outline',
        titleKey: current ? 'devices.revoke-current-header' : 'devices.revoke-header',
        titleParams: { name: device.displayName },
        descriptionKey: current ? 'devices.revoke-current-message' : 'devices.revoke-message',
        cancelKey: 'devices.cancel',
        actionKey: current ? 'devices.revoke-current-confirm' : 'devices.revoke-confirm',
        actionVariant: 'danger',
        busyKey: 'devices.revoking',
        errorKey: 'devices.revoke-failed',
        action: async () => {
          try {
            await firstValueFrom(this.walletInstances.revoke(device.id), { defaultValue: undefined });
          } catch (err: unknown) {
            // 403 `passkey_locked`: the key of the session is new. The modal closes and the lock notice is shown.
            if (!isPasskeyLocked(err)) throw err;
            lockedError = err;
          }
        },
      },
      cssClass: 'confirm-modal',
      backdropDismiss: false,
      showBackdrop: false,
    });
    await modal.present();
    const { role } = await modal.onDidDismiss();
    if (role !== 'confirm') return;
    if (lockedError) {
      // Nothing was revoked: the list stays as it is.
      await this.lockAlert.showIfLocked(lockedError, 'devices');
      return;
    }
    if (current) {
      await this.leaveRevokedDevice();
    } else {
      this.devices.update(list => list.filter(d => d.id !== device.id));
    }
  }

  /** The service already ended this session: forget the device here and go to the access screen. */
  private async leaveRevokedDevice(): Promise<void> {
    const auth = this.injector.get(RemoteAuthService);
    const account = auth.accountId();
    if (account) {
      await this.walletInstances.forget(account);
    }
    auth.forceLogout();
  }
}

function lastUse(device: WalletInstance): string {
  return device.lastUsedAt ?? device.createdAt;
}
