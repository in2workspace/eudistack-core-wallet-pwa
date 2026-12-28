import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlertController, ModalController } from '@ionic/angular';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CredentialConfirmationModalComponent } from './credential-confirmation-modal.component';
import { CredentialPreview } from 'src/app/core/models/credential-preview';

const mockModalController = {
  dismiss: jest.fn(),
};

const mockAlert = { present: jest.fn(), dismiss: jest.fn(), onDidDismiss: jest.fn() };
const mockAlertController = { create: jest.fn().mockResolvedValue(mockAlert) };

const BASE_PREVIEW: CredentialPreview = {
  displayName: 'LEAR Credential Employee',
  format: 'vc+sd-jwt',
  fields: [],
  sections: [
    {
      section: 'Employee',
      fields: [
        { label: 'First name', value: 'Jane' },
        {
          label: 'Powers',
          value: '',
          structured: [{ label: 'Sign', value: 'Invoices' }],
        },
      ],
    },
  ],
  expirationDate: '',
};

async function createFixture(preview: CredentialPreview): Promise<ComponentFixture<CredentialConfirmationModalComponent>> {
  // CredentialConfirmationModalComponent's own standalone `imports: [IonicModule, ...]` resolves
  // a fresh ModalController scoped to the component's injector, shadowing a TestBed-level
  // provider override (same pattern as activity-detail.component.spec.ts).
  TestBed.overrideComponent(CredentialConfirmationModalComponent, {
    add: { providers: [{ provide: ModalController, useValue: mockModalController }, { provide: AlertController, useValue: mockAlertController }] },
  });

  await TestBed.configureTestingModule({
    imports: [CredentialConfirmationModalComponent, TranslateModule.forRoot()],
    providers: [{ provide: ModalController, useValue: mockModalController }],
  }).compileComponents();

  const fixture = TestBed.createComponent(CredentialConfirmationModalComponent);
  fixture.componentInstance.preview = preview;
  fixture.detectChanges();
  return fixture;
}

describe('CredentialConfirmationModalComponent', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should create', async () => {
    const fixture = await createFixture(BASE_PREVIEW);
    expect(fixture.componentInstance).toBeTruthy();
  });

  // AC-10 / NFR-S-142-08: credential content must never be handed to a page
  // translation engine, regardless of whether the EUD-142 runtime translation
  // feature is enabled or even available on the device (AD-4).
  describe('translate="no" shielding (AC-10, NFR-S-142-08)', () => {
    it('marks the content root as non-translatable', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      const root = fixture.nativeElement.querySelector('.modal-content');
      expect(root.getAttribute('translate')).toBe('no');
    });

    it('marks the credential name as non-translatable', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      const el = fixture.nativeElement.querySelector('.credential-name');
      expect(el.getAttribute('translate')).toBe('no');
      expect(el.textContent).toContain('LEAR Credential Employee');
    });

    it('marks each section title as non-translatable', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      const el = fixture.nativeElement.querySelector('.section-title');
      expect(el.getAttribute('translate')).toBe('no');
    });

    it('marks simple field label and value as non-translatable', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      const label = fixture.nativeElement.querySelector('.field-row .field-label');
      const value = fixture.nativeElement.querySelector('.field-row .field-value');
      expect(label.getAttribute('translate')).toBe('no');
      expect(value.getAttribute('translate')).toBe('no');
    });

    it('marks structured field key and value as non-translatable', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      const key = fixture.nativeElement.querySelector('.structured-key');
      const val = fixture.nativeElement.querySelector('.structured-val');
      expect(key.getAttribute('translate')).toBe('no');
      expect(val.getAttribute('translate')).toBe('no');
    });
  });

  describe('empty claim values', () => {
    const PREVIEW_WITH_EMPTY_CLAIM: CredentialPreview = {
      ...BASE_PREVIEW,
      sections: [
        {
          section: 'General',
          fields: [
            { label: 'Especialidad', value: '', empty: true },
            { label: 'Nombre', value: 'Ana' },
          ],
        },
      ],
    };

    async function createRows(): Promise<{ fixture: ComponentFixture<CredentialConfirmationModalComponent>; rows: HTMLElement[] }> {
      const fixture = await createFixture(PREVIEW_WITH_EMPTY_CLAIM);
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('es', { confirmation: { offer: { 'not-stated': 'No consta' } } });
      translate.setTranslation('en', { confirmation: { offer: { 'not-stated': 'Not provided' } } });
      translate.use('es');
      fixture.detectChanges();
      return { fixture, rows: Array.from(fixture.nativeElement.querySelectorAll('.field-row')) };
    }

    it('shows the translated empty text, muted, instead of a blank value', async () => {
      const { rows: [emptyRow] } = await createRows();

      const value = emptyRow.querySelector('.field-value')!;

      expect(value.textContent?.trim()).toBe('No consta');
      expect(value.classList).toContain('field-value--empty');
    });

    it('leaves a claim with a value as it was', async () => {
      const { rows: [, filledRow] } = await createRows();

      const value = filledRow.querySelector('.field-value')!;

      expect(value.textContent?.trim()).toBe('Ana');
      expect(value.classList).not.toContain('field-value--empty');
    });

    it('follows the language selected in the wallet', async () => {
      const { fixture, rows: [emptyRow] } = await createRows();

      TestBed.inject(TranslateService).use('en');
      fixture.detectChanges();

      expect(emptyRow.querySelector('.field-value')?.textContent?.trim()).toBe('Not provided');
    });

    it('exposes the label and the empty text to a screen reader', async () => {
      const { rows: [emptyRow] } = await createRows();

      expect(emptyRow.textContent).toMatch(/Especialidad\s*No consta/);
      expect(emptyRow.querySelector('.field-value')?.closest('[aria-hidden="true"]')).toBeNull();
    });
  });

  describe('user decision', () => {
    it('dismisses with the confirm role and clears the deadline on accept', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      const component = fixture.componentInstance;
      component.ionViewDidEnter();

      await component.onAccept();

      expect(mockModalController.dismiss).toHaveBeenCalledWith(null, 'confirm');
      expect((component as any).timer).toBeUndefined();
    });

    it('the X only closes: dismisses with the close role, not as a rejection', async () => {
      const fixture = await createFixture(BASE_PREVIEW);

      await fixture.componentInstance.onClose();

      expect(mockModalController.dismiss).toHaveBeenCalledWith(null, 'close');
      expect(mockModalController.dismiss).not.toHaveBeenCalledWith(null, 'cancel');
    });

    it.each(['cancel', 'backdrop'])('asks before rejecting and keeps the offer when the dialog closes with %s', async (role) => {
      const fixture = await createFixture(BASE_PREVIEW);
      mockAlert.onDidDismiss.mockResolvedValue({ role });

      await fixture.componentInstance.askReject();

      const [options] = mockAlertController.create.mock.calls[0];
      expect(options.header).toBe('confirmation.offer.reject-title');
      expect(options.buttons.map((b: { role: string }) => b.role)).toEqual(['cancel', 'destructive']);
      expect(mockModalController.dismiss).not.toHaveBeenCalled();
    });

    it('dismisses with the cancel role once the rejection is confirmed', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      mockAlert.onDidDismiss.mockResolvedValue({ role: 'destructive' });

      await fixture.componentInstance.askReject();

      expect(mockModalController.dismiss).toHaveBeenCalledWith(null, 'cancel');
    });

    it('closes the open dialog when the panel goes away', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      let close: (v: { role: string }) => void = () => undefined;
      mockAlert.onDidDismiss.mockReturnValue(new Promise((resolve) => (close = resolve)));
      const asked = fixture.componentInstance.askReject();
      await Promise.resolve();
      await Promise.resolve();

      fixture.componentInstance.ionViewWillLeave();

      expect(mockAlert.dismiss).toHaveBeenCalled();
      close({ role: 'timeout' });
      await asked;
      expect(mockModalController.dismiss).not.toHaveBeenCalled();
    });
  });

  describe('ionViewDidEnter', () => {
    it('resolves the expiration and shows no countdown', async () => {
      const fixture = await createFixture({ ...BASE_PREVIEW, expirationDate: '2027-03-15T00:00:00.000Z' });
      const component = fixture.componentInstance;

      component.ionViewDidEnter();
      fixture.detectChanges();

      expect(component.animateIn).toBe(true);
      expect(component.formattedExpiration).not.toBe('');
      expect(fixture.nativeElement.querySelector('.countdown-section')).toBeNull();
      expect(fixture.nativeElement.querySelector('.format-badge')).toBeNull();
    });
  });

  describe('deadline', () => {
    it('dismisses with the timeout role when the deadline passes, without a visible countdown', async () => {
      jest.useFakeTimers();
      const fixture = await createFixture(BASE_PREVIEW);
      const component = fixture.componentInstance;
      component.deadline = Date.now() + 2000;

      component.ionViewDidEnter();
      jest.advanceTimersByTime(1999);
      expect(mockModalController.dismiss).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1);
      expect(mockModalController.dismiss).toHaveBeenCalledWith(null, 'timeout');

      jest.useRealTimers();
    });

    it('dismisses at once if it is opened after the deadline', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      fixture.componentInstance.deadline = Date.now() - 1;

      fixture.componentInstance.ionViewDidEnter();

      expect(mockModalController.dismiss).toHaveBeenCalledWith(null, 'timeout');
    });
  });

  describe('displayValue', () => {
    it('shows booleans as yes/no and empty values as not stated', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      const c = fixture.componentInstance;

      expect(c.displayValue('true')).toBe('confirmation.offer.yes');
      expect(c.displayValue(false)).toBe('confirmation.offer.no');
      expect(c.displayValue('')).toBe('confirmation.offer.not-stated');
      expect(c.displayValue(null)).toBe('confirmation.offer.not-stated');
      expect(c.displayValue('García')).toBe('García');
    });
  });

});
