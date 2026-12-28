import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EventEmitter, NO_ERRORS_SCHEMA } from '@angular/core';
import { Router } from '@angular/router';
import { LangChangeEvent, TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { RegisterDevicePage } from './register-device.page';
import { RemoteAuthService } from 'src/app/core/services/auth.service';
import { WalletInstanceService } from 'src/app/core/services/wallet-instance.service';
import { PENDING_DEEP_LINK_KEY } from 'src/app/core/constants/deep-link.constants';

const translate = {
  currentLang: 'es',
  onLangChange: new EventEmitter<LangChangeEvent>(),
  onTranslationChange: new EventEmitter(),
  onDefaultLangChange: new EventEmitter(),
  use: jest.fn(),
  instant: (key: string) => (key === 'device-registration.installed-app' ? 'App instalada' : key),
  get: (key: string) => of(key === 'device-registration.installed-app' ? 'App instalada' : key),
  stream: (key: string) => of(key),
  getBrowserLang: () => 'es',
};

describe('RegisterDevicePage (EUD-15 "Registrar este dispositivo")', () => {
  let fixture: ComponentFixture<RegisterDevicePage>;
  let page: RegisterDevicePage;
  let auth: { accountId: jest.Mock; deviceRegistered: jest.Mock };
  let instances: { register: jest.Mock };
  let router: { navigateByUrl: jest.Mock };

  beforeEach(async () => {
    sessionStorage.clear();
    auth = { accountId: jest.fn().mockReturnValue('sub-1'), deviceRegistered: jest.fn().mockResolvedValue(undefined) };
    instances = { register: jest.fn().mockResolvedValue({ id: 'wi-1' }) };
    router = { navigateByUrl: jest.fn().mockResolvedValue(true) };
    await TestBed.configureTestingModule({
      schemas: [NO_ERRORS_SCHEMA],
      imports: [RegisterDevicePage, TranslateModule.forRoot()],
      providers: [
        { provide: TranslateService, useValue: translate },
        { provide: RemoteAuthService, useValue: auth },
        { provide: WalletInstanceService, useValue: instances },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();
  });

  /** Opens the page; it registers on its own with the proposed name, as it does on a real entry. */
  async function create(): Promise<void> {
    fixture = TestBed.createComponent(RegisterDevicePage);
    page = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Opens the page past its own registration, with the name form shown, as after a failure. */
  async function createShowingForm(): Promise<void> {
    await create();
    page.preparing.set(false);
    fixture.detectChanges();
    instances.register.mockClear();
    router.navigateByUrl.mockClear();
    auth.deviceRegistered.mockClear();
  }

  it('registers the device on its own with the proposed name and shows only "Preparando tu cartera"', async () => {
    await create();

    expect(instances.register).toHaveBeenCalledTimes(1);
    expect(instances.register).toHaveBeenCalledWith('sub-1', page.form.controls.name.value, expect.stringMatching(/mobile|tablet|desktop/));
    expect(auth.deviceRegistered).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials', { replaceUrl: true });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('device-registration.preparing');
    expect(root.querySelector('#register-device-name')).toBeNull();
  });

  it('shows the name, to change it and try again, only when registering fails', async () => {
    await create();
    router.navigateByUrl.mockClear();
    instances.register.mockRejectedValue(new Error('down'));

    await page.register();
    fixture.detectChanges();

    expect(page.preparing()).toBe(false);
    expect(page.failed()).toBe(true);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('#register-device-name')).not.toBeNull();
    expect(root.textContent).toContain('device-registration.retry');
  });

  it('proposes a name with the equipment and the browser, which the user can change (AC-01)', async () => {
    await createShowingForm();
    const name = page.form.controls.name.value;
    expect(name).toMatch(/ · /);
    expect(page.canContinue()).toBe(true);
    expect(page.length()).toBe([...name].length);
    expect(name).not.toContain('device-registration');
  });

  it('cannot continue with an empty name (AC-02)', async () => {
    await createShowingForm();
    page.form.controls.name.setValue('   ');
    expect(page.canContinue()).toBe(false);

    page.form.controls.name.setValue('x'.repeat(50));
    expect(page.canContinue()).toBe(true);
  });

  it('never holds more than 50 characters: what is typed or pasted beyond them is dropped (EUD-334 QA)', async () => {
    await createShowingForm();
    page.form.controls.name.setValue('x'.repeat(72));

    expect(page.form.controls.name.value).toBe('x'.repeat(50));
    expect(page.length()).toBe(50);
    expect(page.canContinue()).toBe(true);
  });

  it('cuts by characters as the user sees them, never splitting an emoji (EUD-334 QA)', async () => {
    await createShowingForm();
    page.form.controls.name.setValue('📱'.repeat(51));

    expect(page.form.controls.name.value).toBe('📱'.repeat(50));
    expect(page.length()).toBe(50);
  });

  it('does not cut the field in UTF-16 units: 50 characters outside the BMP are a valid name', async () => {
    await createShowingForm();
    const input = (fixture.nativeElement as HTMLElement).querySelector('#register-device-name');
    expect(input?.hasAttribute('maxlength')).toBe(false);

    page.form.controls.name.setValue('📱'.repeat(50));
    expect(page.length()).toBe(50);
    expect(page.canContinue()).toBe(true);
  });

  it('registers the device with the chosen name, loads the session and resumes the saved offer (AC-07, AC-09)', async () => {
    await createShowingForm();
    sessionStorage.setItem(PENDING_DEEP_LINK_KEY, '/tabs/credentials?credential_offer_uri=x');
    page.form.controls.name.setValue('Mi iPhone');

    await page.register();

    expect(instances.register).toHaveBeenCalledWith('sub-1', 'Mi iPhone', expect.stringMatching(/mobile|tablet|desktop/));
    expect(auth.deviceRegistered).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials?credential_offer_uri=x', { replaceUrl: true });
  });

  it('goes to the wallet without a saved offer', async () => {
    await createShowingForm();
    await page.register();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials', { replaceUrl: true });
  });

  it('shows the error and Retry when the registration fails, and stays (wireframes)', async () => {
    await createShowingForm();
    instances.register.mockRejectedValue(new Error('down'));

    await page.register();
    fixture.detectChanges();

    expect(page.failed()).toBe(true);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(auth.deviceRegistered).not.toHaveBeenCalled();
    const content = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(content).toContain('device-registration.failed');
    expect(content).toContain('device-registration.retry');
  });

  it('without a session goes to the access screen', async () => {
    await createShowingForm();
    auth.accountId.mockReturnValue(null);

    await page.register();

    expect(instances.register).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/auth/access', { replaceUrl: true });
  });
});
