import { inject, Injectable } from '@angular/core';
import { AlertController, ModalController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { CredentialPreview } from '../models/credential-preview';
import { CredentialConfirmationModalComponent } from '../../shared/components/credential-confirmation-modal/credential-confirmation-modal.component';

/** DEFERRED: the holder closed the panel without deciding; the offer can be reopened until the deadline. */
export type DecisionResult = 'ACCEPTED' | 'REJECTED' | 'TIMEOUT' | 'DEFERRED';

/**
 * Time the holder has to decide, with no visible countdown. It stays under the issuer's access
 * token lifetime (15 min), which the wallet needs to notify the issuer of the decision.
 */
export const DECISION_WINDOW_MS = 10 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class CredentialDecisionService {

  private readonly modalController = inject(ModalController);
  private readonly alertController = inject(AlertController);
  private readonly translate = inject(TranslateService);

  async showDecisionDialog(preview: CredentialPreview, deadline = Date.now() + DECISION_WINDOW_MS): Promise<DecisionResult> {
    if (Date.now() >= deadline) return 'TIMEOUT';
    const modal = await this.modalController.create({
      component: CredentialConfirmationModalComponent,
      componentProps: { preview, deadline },
      backdropDismiss: false,
      // The page behind is dimmed, as behind the presentation request: the eye goes to the credential.
      showBackdrop: true,
      cssClass: 'credential-confirmation-modal',
    });

    await modal.present();

    const { role } = await modal.onDidDismiss();

    if (role === 'confirm') return 'ACCEPTED';
    if (role === 'cancel') return 'REJECTED';
    if (role === 'close') return 'DEFERRED';
    return 'TIMEOUT';
  }

  /** The credential is already in this wallet: one button, and the caller then closes the offer. */
  async showDuplicateNotice(): Promise<void> {
    const alert = await this.alertController.create({
      header: this.translate.instant('credential-duplicate.title'),
      message: this.translate.instant('credential-duplicate.message'),
      backdropDismiss: false,
      buttons: [{ text: this.translate.instant('credential-duplicate.button'), role: 'confirm' }],
    });
    await alert.present();
    await alert.onDidDismiss();
  }

  async showTempMessage(translationKey: string, variant: 'success' | 'error' = 'success'): Promise<void> {
    const text = this.translate.instant(translationKey);
    const isSuccess = variant === 'success';
    const iconName = isSuccess ? 'checkmark-circle' : 'close-circle';

    const el = document.createElement('div');
    el.className = 'credential-toast';
    el.setAttribute('data-variant', variant);
    el.innerHTML = `
      <ion-icon name="${iconName}"></ion-icon>
      <span>${this.escapeHtml(text)}</span>
    `;

    document.body.appendChild(el);

    // Trigger enter animation on next frame
    requestAnimationFrame(() => el.classList.add('visible'));

    setTimeout(() => {
      el.classList.remove('visible');
      el.classList.add('exiting');
      el.addEventListener('animationend', () => el.remove(), { once: true });
      // Fallback removal
      setTimeout(() => el.remove(), 500);
    }, 2500);
  }

  private escapeHtml(value: string): string {
    const s = String(value ?? '');
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
