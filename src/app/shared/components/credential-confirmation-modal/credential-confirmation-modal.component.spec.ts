import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CredentialConfirmationModalComponent } from './credential-confirmation-modal.component';
import { CredentialPreview } from 'src/app/core/models/credential-preview';

const mockModalController = {
  dismiss: jest.fn(),
};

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
    add: { providers: [{ provide: ModalController, useValue: mockModalController }] },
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
      translate.setTranslation('es', { 'vc-fields': { emptyValue: 'No consta' } });
      translate.setTranslation('en', { 'vc-fields': { emptyValue: 'Not provided' } });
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
    it('dismisses with the confirm role and stops the countdown on accept', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      const component = fixture.componentInstance;
      component.ionViewDidEnter();

      component.onAccept();

      expect(mockModalController.dismiss).toHaveBeenCalledWith(null, 'confirm');
      expect((component as any).interval).toBeUndefined();
    });

    it('dismisses with the cancel role on reject', async () => {
      const fixture = await createFixture(BASE_PREVIEW);

      fixture.componentInstance.onReject();

      expect(mockModalController.dismiss).toHaveBeenCalledWith(null, 'cancel');
    });
  });

  describe('ionViewDidEnter', () => {
    it('resolves the format label, the expiration and seeds the countdown', async () => {
      const fixture = await createFixture({
        ...BASE_PREVIEW,
        format: 'vc+sd-jwt',
        expirationDate: '2027-03-15T00:00:00.000Z',
      });
      const component = fixture.componentInstance;

      component.ionViewDidEnter();

      expect(component.animateIn).toBe(true);
      expect(component.formatLabel).toBe('SD-JWT');
      expect(component.formattedExpiration).not.toBe('');
      expect(component.remainingSeconds).toBe(80);
    });
  });

  describe('countdown', () => {
    it('ticks down each second and dismisses with the timeout role when it runs out', async () => {
      jest.useFakeTimers();
      const fixture = await createFixture(BASE_PREVIEW);
      const component = fixture.componentInstance;
      component.timeoutSeconds = 2;

      component.ionViewDidEnter();
      expect(component.remainingSeconds).toBe(2);

      jest.advanceTimersByTime(1000);
      expect(component.remainingSeconds).toBe(1);

      jest.advanceTimersByTime(1000);
      expect(mockModalController.dismiss).toHaveBeenCalledWith(null, 'timeout');
      expect((component as any).interval).toBeUndefined();

      jest.useRealTimers();
    });

  });

  describe('resolveFormatLabel', () => {
    it('collapses the SD-JWT and JWT families and uppercases anything else', async () => {
      const fixture = await createFixture(BASE_PREVIEW);
      const label = (format: string) =>
        (fixture.componentInstance as any).resolveFormatLabel(format);

      expect(label('dc+sd-jwt')).toBe('SD-JWT');
      expect(label('SD_JWT')).toBe('SD-JWT');
      expect(label('jwt_vc_json')).toBe('JWT');
      expect(label('mso_mdoc')).toBe('MSO_MDOC');
      expect(label('')).toBe('');
    });
  });

});
