import { inject, Injectable } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { CredentialIssuerMetadata } from '../../models/dto/CredentialIssuerMetadata';

const MAX_NAME_LENGTH = 100;

/** Asks the user to accept the issuer before an offer is redeemed. */
@Injectable({ providedIn: 'root' })
export class IssuanceConsentService {
  private readonly alertController = inject(AlertController);
  private readonly translate = inject(TranslateService);

  public async confirmIssuer(metadata: CredentialIssuerMetadata): Promise<boolean> {
    const alert = await this.alertController.create({
      header: this.translate.instant('credential-offer.consent-title'),
      // The issuer name is issuer-supplied text: it goes in the sub header, which Ionic renders as text.
      subHeader: issuerLabel(metadata, this.translate.currentLang),
      message: this.translate.instant('credential-offer.consent-message'),
      backdropDismiss: false,
      buttons: [
        { text: this.translate.instant('confirmation.cancel'), role: 'cancel' },
        { text: this.translate.instant('credential-offer.consent-accept'), role: 'confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'confirm';
  }
}

/** "Name (host)" from the issuer `display` in the user's language, or just the host. */
export function issuerLabel(metadata: CredentialIssuerMetadata, lang?: string): string {
  const issuer = metadata.credentialIssuer ?? '';
  let host = issuer;
  try {
    host = new URL(issuer).host;
  } catch {
    // Not a URL: show it as it is.
  }
  const name = displayName(metadata['display'], lang);
  return name && name !== host ? `${name} (${host})` : host;
}

function displayName(display: unknown, lang?: string): string | null {
  if (!Array.isArray(display)) return null;
  const entries = display.filter(
    (entry): entry is { name: string; locale?: unknown } =>
      typeof entry === 'object' && entry !== null && typeof (entry as { name?: unknown }).name === 'string'
  );
  const inLang = lang ? entries.find(entry => typeof entry.locale === 'string' && entry.locale.startsWith(lang)) : undefined;
  const name = (inLang ?? entries[0])?.name.trim();
  return name ? name.slice(0, MAX_NAME_LENGTH) : null;
}
