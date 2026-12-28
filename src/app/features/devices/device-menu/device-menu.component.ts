import { Component, Input, inject } from '@angular/core';
import { IonicModule, PopoverController } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';

export type DeviceMenuChoice = 'rename' | 'revoke';

/**
 * The [...] menu of a device: Renombrar and Revocar, with the look of the wallet's main menu (EUD-334 QA). It is
 * dismissed with the chosen option as its role.
 */
@Component({
  selector: 'app-device-menu',
  standalone: true,
  imports: [IonicModule, TranslateModule],
  template: `
    <p class="device-menu__name" [attr.translate]="'no'">{{ deviceName }}</p>
    <ion-list class="device-menu__list" lines="none">
      <ion-item button detail="false" class="device-menu__rename" (click)="choose('rename')">
        <ion-icon name="pencil-outline" slot="start" aria-hidden="true"></ion-icon>
        <ion-label>{{ 'devices.rename' | translate }}</ion-label>
      </ion-item>
      <ion-item button detail="false" class="device-menu__revoke" (click)="choose('revoke')">
        <ion-icon name="trash-outline" slot="start" aria-hidden="true"></ion-icon>
        <ion-label>{{ 'devices.revoke' | translate }}</ion-label>
      </ion-item>
    </ion-list>
  `,
  styles: [`
    .device-menu__name {
      margin: 0;
      padding: 12px 16px;
      background: var(--surface-card);
      border-bottom: 1px solid var(--border-default);
      font-size: 14px;
      font-weight: 600;
      color: var(--text-primary);
      overflow-wrap: anywhere;
    }
    .device-menu__list {
      padding: 4px 0;
      background: var(--surface-card);
    }
    ion-item {
      --background: var(--surface-card);
      --color: var(--text-primary);
      font-weight: 500;
    }
    ion-icon {
      margin-right: 8px;
      font-size: 18px;
      color: var(--text-primary);
    }
    .device-menu__revoke {
      --color: var(--status-error);
      ion-icon { color: var(--status-error); }
    }
    /* The error red is too dark on the dark surface (3.6:1): a lighter one keeps it readable (EUD-334 QA). */
    :host-context(.dark-theme) .device-menu__revoke {
      --color: #F87171;
      ion-icon { color: #F87171; }
    }
  `],
})
export class DeviceMenuComponent {
  @Input() public deviceName = '';

  private readonly popoverCtrl = inject(PopoverController);

  public choose(choice: DeviceMenuChoice): void {
    void this.popoverCtrl.dismiss(null, choice);
  }
}
