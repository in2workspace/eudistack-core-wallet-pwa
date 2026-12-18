import { TestBed } from '@angular/core/testing';
import { AlertController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { IssuanceConsentService, issuerLabel } from './issuance-consent.service';
import { CredentialIssuerMetadata } from '../../models/dto/CredentialIssuerMetadata';

const METADATA: CredentialIssuerMetadata = {
  credentialIssuer: 'https://issuer.example/tenant',
  credential_configurations_supported: {},
  display: [
    { name: 'Issuer EN', locale: 'en-US' },
    { name: 'Emisor ES', locale: 'es-ES' },
  ],
};

describe('IssuanceConsentService', () => {
  let create: jest.Mock;
  let onDidDismiss: jest.Mock;

  beforeEach(() => {
    onDidDismiss = jest.fn().mockResolvedValue({ role: 'confirm' });
    create = jest.fn().mockResolvedValue({ present: jest.fn().mockResolvedValue(undefined), onDidDismiss });
    TestBed.configureTestingModule({
      providers: [
        IssuanceConsentService,
        { provide: AlertController, useValue: { create } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, currentLang: 'es' } },
      ],
    });
  });

  it('names the issuer in the language of the app, with its host, before anything is redeemed', async () => {
    await TestBed.inject(IssuanceConsentService).confirmIssuer(METADATA);

    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      header: 'credential-offer.consent-title',
      subHeader: 'Emisor ES (issuer.example)',
      message: 'credential-offer.consent-message',
      backdropDismiss: false,
    }));
  });

  it('returns true only when the user accepts', async () => {
    const service = TestBed.inject(IssuanceConsentService);

    await expect(service.confirmIssuer(METADATA)).resolves.toBe(true);
    onDidDismiss.mockResolvedValue({ role: 'cancel' });
    await expect(service.confirmIssuer(METADATA)).resolves.toBe(false);
    onDidDismiss.mockResolvedValue({ role: 'backdrop' });
    await expect(service.confirmIssuer(METADATA)).resolves.toBe(false);
  });

  describe('issuerLabel', () => {
    it('falls back to the first display name when none is in the language', () => {
      expect(issuerLabel(METADATA, 'ca')).toBe('Issuer EN (issuer.example)');
    });

    it('shows only the host when the issuer has no display name', () => {
      expect(issuerLabel({ ...METADATA, display: undefined })).toBe('issuer.example');
    });

    it('ignores malformed display entries', () => {
      expect(issuerLabel({ ...METADATA, display: [{ name: 42 }, 'x'] })).toBe('issuer.example');
    });

    it('cuts a very long display name', () => {
      const label = issuerLabel({ ...METADATA, display: [{ name: 'A'.repeat(500) }] });

      expect(label).toBe(`${'A'.repeat(100)} (issuer.example)`);
    });
  });
});
