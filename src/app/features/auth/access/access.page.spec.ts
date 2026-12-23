import { PasskeyPrfOnboardingService } from 'src/app/core/services/passkey-prf-onboarding.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { AccessPage, hasEmailFormat, maskEmail } from './access.page';
import { RemoteAuthService } from 'src/app/core/services/auth.service';
import { PasskeyCeremonyService, PrfCheckNeedsGestureError } from 'src/app/core/services/passkey-ceremony.service';
import { WebAuthnBrowserService } from 'src/app/core/services/webauthn-browser.service';
import { SupportChannelService } from 'src/app/core/services/support-channel.service';
import { ThemeService } from 'src/app/core/services/theme.service';
import { PwaInstallService } from 'src/app/shared/services/pwa-install.service';
import { IosInstallService } from 'src/app/shared/services/ios-install.service';
import { PasskeyError } from 'src/app/core/models/error/PasskeyError';
import { WalletAuthError } from 'src/app/core/models/error/WalletAuthError';
import { PENDING_DEEP_LINK_KEY } from 'src/app/core/constants/deep-link.constants';
import { OnboardingAccessEntry, OnboardingTicketService } from 'src/app/core/services/onboarding-ticket.service';
import { WalletDiscoveryService } from 'src/app/core/services/wallet-discovery.service';
import { WalletDiscoverySnapshot } from 'src/app/core/models/wallet-discovery.model';

function problem(status: number, type: string, headers?: HttpHeaders): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { type, status }, headers });
}

describe('AccessPage (EUD-8)', () => {
  let fixture: ComponentFixture<AccessPage>;
  let page: AccessPage;
  let auth: {
    consumeSessionExpiredNotice: jest.Mock;
    signInWithPasskey: jest.Mock;
    registerPasskey: jest.Mock;
    requestEmailCode: jest.Mock;
    verifyEmailCode: jest.Mock;
    leaveEmailFlow: jest.Mock;
    sessionDataReady: jest.Mock;
    completeRegistration: jest.Mock;
    serverLogoutPending: ReturnType<typeof signal<boolean>>;
  };
  let router: { navigateByUrl: jest.Mock };
  let supported: jest.Mock;
  let custody: jest.Mock;
  let installable$: BehaviorSubject<boolean>;
  let installDecision$: BehaviorSubject<boolean>;
  let pwa: {
    installable$: unknown;
    installDecision$: unknown;
    isStandalone: boolean;
    isMacSafari: boolean;
    promptInstall: jest.Mock;
  };
  let iosTab: jest.Mock;
  let accessEntry: jest.Mock<OnboardingAccessEntry | null, []>;
  const discoverySnapshot = signal<WalletDiscoverySnapshot | null>(null);
  const setOnboarding = (onboardingMode: 'open' | 'restricted', signupUrl: string | null): void =>
    discoverySnapshot.set({ mode: 'server', source: 'discovery', keyManager: null, onboardingMode, signupUrl, resolvedAt: 0 });

  const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(AccessPage);
    page = fixture.componentInstance;
    page.ionViewWillEnter();
    await settle();
    fixture.detectChanges();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    sessionStorage.clear();
    auth = {
      consumeSessionExpiredNotice: jest.fn().mockReturnValue(false),
      signInWithPasskey: jest.fn().mockResolvedValue(undefined),
      registerPasskey: jest.fn().mockResolvedValue(undefined),
      requestEmailCode: jest.fn().mockReturnValue(of(undefined)),
      verifyEmailCode: jest.fn().mockReturnValue(of({ hasPasskeys: false })),
      leaveEmailFlow: jest.fn(),
      sessionDataReady: jest.fn().mockResolvedValue(undefined),
      completeRegistration: jest.fn(async (resume: () => Promise<unknown>) => { await resume(); }),
      serverLogoutPending: signal(false),
    };
    router = { navigateByUrl: jest.fn().mockResolvedValue(true) };
    supported = jest.fn().mockResolvedValue(true);
    custody = jest.fn().mockReturnValue(false);
    installable$ = new BehaviorSubject(false);
    installDecision$ = new BehaviorSubject(false);
    pwa = {
      installable$: installable$.asObservable(),
      installDecision$: installDecision$.asObservable(),
      isStandalone: false,
      isMacSafari: false,
      promptInstall: jest.fn().mockResolvedValue(true),
    };
    iosTab = jest.fn().mockReturnValue(false);
    accessEntry = jest.fn().mockReturnValue(null);
    setOnboarding('open', null);

    await TestBed.configureTestingModule({
      imports: [AccessPage, TranslateModule.forRoot()],
      providers: [
        { provide: RemoteAuthService, useValue: auth },
        { provide: PasskeyCeremonyService, useValue: { hasPasskeyCustody: custody } },
        { provide: WebAuthnBrowserService, useValue: { isPasskeySupported: supported } },
        { provide: SupportChannelService, useValue: { channels: () => ({ helpCenterUrl: 'https://help.example', supportUrl: 'https://support.example' }) } },
        { provide: ThemeService, useValue: { getTheme: () => of(null) } },
        { provide: PwaInstallService, useValue: pwa },
        { provide: IosInstallService, useValue: { isIosSafariBrowserMode: iosTab } },
        { provide: Router, useValue: router },
        { provide: OnboardingTicketService, useValue: { takeAccessEntry: accessEntry } },
        { provide: WalletDiscoveryService, useValue: { snapshot: () => discoverySnapshot.asReadonly() } },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    page?.ngOnDestroy();
    jest.restoreAllMocks();
  });

  describe('Comprobación and Requisitos no cumplidos (FR-01)', () => {
    it('shows the requirements instead of the access when the browser has no passkeys', async () => {
      supported.mockResolvedValue(false);
      await create();

      expect(page.screen()).toBe('requirements');
      expect(text()).toContain('wallet-access.requirements.title');
      expect(text()).not.toContain('wallet-access.access.passkey-button');
    });

    it('opens the tenant help page from "More information"', async () => {
      supported.mockResolvedValue(false);
      const open = jest.spyOn(window, 'open').mockReturnValue(null);
      await create();

      page.openHelp();

      expect(open).toHaveBeenCalledWith('https://help.example', '_blank', 'noopener');
    });
  });

  describe('Acceso', () => {
    beforeEach(create);

    it('offers the passkey and the email entries', () => {
      expect(page.screen()).toBe('access');
      expect(text()).toContain('wallet-access.access.passkey-button');
      expect(text()).toContain('wallet-access.access.email-button');
    });

    it('signs in with the system picker and opens the wallet (FR-12)', async () => {
      await page.signInWithPasskey();

      expect(auth.signInWithPasskey).toHaveBeenCalled();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials');
    });

    it('opens the list only after the session attestations are loaded, with no protocol link too', async () => {
      let finishLoading!: () => void;
      auth.sessionDataReady.mockReturnValue(new Promise<void>(resolve => { finishLoading = resolve; }));

      const signingIn = page.signInWithPasskey();
      await new Promise(resolve => setTimeout(resolve));
      expect(router.navigateByUrl).not.toHaveBeenCalled();

      finishLoading();
      await signingIn;

      expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials');
    });

    it('resumes a pending protocol link once the session attestations are loaded', async () => {
      sessionStorage.setItem(PENDING_DEEP_LINK_KEY, '/tabs/credentials?authorizationRequest=x');

      await page.signInWithPasskey();

      expect(auth.sessionDataReady).toHaveBeenCalled();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials?authorizationRequest=x');
    });

    it('stays on the screen with no message when the picker is cancelled', async () => {
      auth.signInWithPasskey.mockRejectedValue(new PasskeyError('passkey_cancelled', 'get'));

      await page.signInWithPasskey();

      expect(page.screen()).toBe('access');
      expect(page.errorMessage()).toBe('');
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('goes to Acceso rechazado on a failed verification, and Reintentar comes back', async () => {
      auth.signInWithPasskey.mockRejectedValue(new WalletAuthError('authentication_failed'));

      await page.signInWithPasskey();
      expect(page.screen()).toBe('rejected');

      page.retryAfterRejection();
      expect(page.screen()).toBe('access');
    });

    it('goes to Passkey desconocida when the service does not know the passkey (FR-17)', async () => {
      auth.signInWithPasskey.mockRejectedValue(new WalletAuthError('unknown_credential'));

      await page.signInWithPasskey();

      expect(page.screen()).toBe('unknown-passkey');
    });

    it('shows a translated message for a real WebAuthn failure', async () => {
      auth.signInWithPasskey.mockRejectedValue(new PasskeyError('passkey_security', 'get'));

      await page.signInWithPasskey();

      expect(page.errorMessage()).toBe('auth.errors.passkey-security');
    });

    it('forgets a registration ticket from an earlier visit', () => {
      expect(auth.leaveEmailFlow).toHaveBeenCalled();
    });

    it('says when a logout could not be confirmed with the service yet', () => {
      auth.serverLogoutPending.set(true);
      fixture.detectChanges();

      expect(text()).toContain('wallet-access.access.logout-pending');
    });

    it('tells the user their session expired when they land here because of it (FR-18)', async () => {
      auth.consumeSessionExpiredNotice.mockReturnValue(true);
      page.ionViewWillEnter();
      await settle();
      fixture.detectChanges();

      expect(text()).toContain('wallet-access.access.session-expired');
    });
  });

  describe('install screen (FR-02, same as the browser-mode LoginPage)', () => {
    function installableTab(): void {
      installable$.next(true);
      installDecision$.next(true);
    }

    it('goes straight to Acceso in a tab that cannot be installed', async () => {
      await create();

      expect(page.screen()).toBe('access');
    });

    it('comes first in a tab that can be installed, with the download watermark', async () => {
      installableTab();
      await create();

      expect(page.screen()).toBe('install');
      expect(text()).toContain('auth.access.continue-wallet');
      expect(page.watermark()).toBe('access');
    });

    it('launches the browser install prompt and then shows Acceso', async () => {
      installableTab();
      await create();

      await page.install();

      expect(pwa.promptInstall).toHaveBeenCalled();
      expect(page.screen()).toBe('access');
    });

    it('goes to Acceso from "Continue in browser"', async () => {
      installableTab();
      await create();

      page.continueInBrowser();

      expect(page.screen()).toBe('access');
      expect(pwa.promptInstall).not.toHaveBeenCalled();
    });

    it('opens the help with the FAQs from "Need help?"', async () => {
      installableTab();
      await create();

      (fixture.nativeElement.querySelector('.auth-notice__link') as HTMLButtonElement).click();

      expect(page.showInstallHelp()).toBe(true);
    });

    it('shows the add-to-home-screen steps on iOS, which cannot launch it', async () => {
      iosTab.mockReturnValue(true);
      await create();

      expect(page.screen()).toBe('install');
      await page.install();

      expect(page.showIosSteps()).toBe(true);
      expect(pwa.promptInstall).not.toHaveBeenCalled();
    });

    it('shows the Mac Safari steps', async () => {
      pwa.isMacSafari = true;
      installDecision$.next(true);
      await create();

      await page.install();

      expect(page.showMacSteps()).toBe(true);
    });

    it('is skipped in the installed app', async () => {
      pwa.isStandalone = true;
      installableTab();
      await create();

      expect(page.screen()).toBe('access');
    });

    it('is skipped after an expired session, which goes straight to Acceso', async () => {
      auth.consumeSessionExpiredNotice.mockReturnValue(true);
      installableTab();
      await create();

      expect(page.screen()).toBe('access');
    });
  });

  describe('email flow', () => {
    beforeEach(async () => {
      await create();
      page.startEmailFlow();
    });

    it('enables "Send code" only for a well-formed email (FR-03)', () => {
      page.email.set('ana@');
      expect(page.canSendCode()).toBe(false);

      page.email.set('ana@example.com');
      expect(page.canSendCode()).toBe(true);
    });

    it('sends the code and shows the email', () => {
      page.email.set('ana@example.com');
      page.sendCode();
      fixture.detectChanges();

      expect(auth.requestEmailCode).toHaveBeenCalledWith('ana@example.com');
      expect(page.screen()).toBe('code');
      expect(text()).toContain('ana@example.com');
    });

    it('shows the same rate-limit message whatever the email (FR-05, FR-06)', () => {
      auth.requestEmailCode.mockReturnValue(throwError(() => problem(429, 'rate_limited', new HttpHeaders({ 'Retry-After': '60' }))));
      page.email.set('ana@example.com');

      page.sendCode();

      expect(page.errorMessage()).toBe('wallet-access.email.rate-limited');
      expect(page.canSendCode()).toBe(false);
    });

    describe('code', () => {
      beforeEach(() => {
        page.email.set('ana@example.com');
        page.sendCode();
        page.onOtpChanged('123456');
      });

      it('goes to Crear passkey for an account without passkeys (FR-04)', () => {
        page.verifyCode();

        expect(auth.verifyEmailCode).toHaveBeenCalledWith('ana@example.com', '123456');
        expect(page.screen()).toBe('create-passkey');
      });

      it('goes to Elegir passkey for an account with passkeys (FR-09)', () => {
        auth.verifyEmailCode.mockReturnValue(of({ hasPasskeys: true }));

        page.verifyCode();

        expect(page.screen()).toBe('choose-passkey');
      });

      it('says the code is wrong', () => {
        auth.verifyEmailCode.mockReturnValue(throwError(() => problem(401, 'invalid_code')));

        page.verifyCode();

        expect(page.errorMessage()).toBe('auth.errors.otp-invalid');
        expect(page.canSubmitCode()).toBe(true);
      });

      it.each([
        [401, 'expired_code', 'auth.errors.otp-expired'],
        [429, 'too_many_attempts', 'auth.errors.too-many-attempts-otp'],
      ])(
        'asks for a new code after %s %s',
        (status, type, message) => {
          auth.verifyEmailCode.mockReturnValue(throwError(() => problem(status, type)));

          page.verifyCode();

          expect(page.errorMessage()).toBe(message);
          expect(page.canSubmitCode()).toBe(false);
        }
      );

      it('goes back to Email from "Change email"', () => {
        page.changeEmail();

        expect(page.screen()).toBe('email');
      });
    });

    it('back to Acceso forgets the ticket', () => {
      page.backToAccess();

      expect(auth.leaveEmailFlow).toHaveBeenCalled();
      expect(page.screen()).toBe('access');
    });

    it('goes back to Acceso from the top-left back button of Email', () => {
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.auth-back') as HTMLButtonElement).click();

      expect(auth.leaveEmailFlow).toHaveBeenCalled();
      expect(page.screen()).toBe('access');
    });

    it('goes back to Email from the top-left back button of Código', () => {
      page.email.set('ana@example.com');
      page.sendCode();
      page.goBack();

      expect(page.screen()).toBe('email');
    });
  });

  describe('Watermark and back button (same look as LoginPage)', () => {
    const watermarkEl = () => fixture.nativeElement.querySelector('.auth-watermark') as HTMLElement;
    const backButton = () => fixture.nativeElement.querySelector('.auth-back');

    it('hides the watermark while checking passkey support', () => {
      fixture = TestBed.createComponent(AccessPage);
      page = fixture.componentInstance;
      fixture.detectChanges();

      expect(page.watermark()).toBeNull();
      expect(watermarkEl().style.display).toBe('none');
    });

    it('masks the watermark with the artwork of each step', async () => {
      await create();
      expect(watermarkEl().getAttribute('data-shape')).toBe('passkey');
      expect(watermarkEl().style.getPropertyValue('mask-image')).toContain('door-open-solid.svg');
      expect(backButton()).toBeNull();

      page.startEmailFlow();
      fixture.detectChanges();
      expect(watermarkEl().style.getPropertyValue('mask-image')).toContain('user-solid.svg');
      expect(backButton()).not.toBeNull();

      page.email.set('ana@example.com');
      page.sendCode();
      fixture.detectChanges();
      expect(watermarkEl().style.getPropertyValue('mask-image')).toContain('envelope-circle-check-solid.svg');
      expect(backButton()).not.toBeNull();
    });
  });

  describe('Elegir passkey', () => {
    beforeEach(async () => {
      await create();
      auth.verifyEmailCode.mockReturnValue(of({ hasPasskeys: true }));
      page.startEmailFlow();
      page.email.set('ana@example.com');
      page.sendCode();
      page.onOtpChanged('123456');
      page.verifyCode();
    });

    it('signs in with a passkey of the account', async () => {
      await page.useAccountPasskey();

      expect(auth.signInWithPasskey).toHaveBeenCalled();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials');
    });

    it('comes back here after a rejected attempt while the ticket is valid', async () => {
      auth.signInWithPasskey.mockRejectedValue(new WalletAuthError('authentication_failed'));

      await page.useAccountPasskey();
      page.retryAfterRejection();

      expect(page.screen()).toBe('choose-passkey');
    });

    it('restarts the email flow when the ticket expired', async () => {
      auth.signInWithPasskey.mockRejectedValue(new WalletAuthError('invalid_ticket'));

      await page.useAccountPasskey();

      expect(page.screen()).toBe('email');
      expect(page.errorMessage()).toBe('wallet-access.errors.ticket-expired');
      expect(auth.leaveEmailFlow).toHaveBeenCalled();
    });

    it('offers creating a new passkey', () => {
      page.createNewPasskey();

      expect(page.screen()).toBe('create-passkey');
    });

    it('goes back to Email and forgets the ticket from the top-left back button', () => {
      page.goBack();

      expect(auth.leaveEmailFlow).toHaveBeenCalled();
      expect(page.screen()).toBe('email');
    });

    it('goes back from Crear passkey to Elegir passkey', () => {
      page.createNewPasskey();
      auth.leaveEmailFlow.mockClear();

      page.goBack();

      expect(page.screen()).toBe('choose-passkey');
      expect(auth.leaveEmailFlow).not.toHaveBeenCalled();
    });
  });

  describe('Crear passkey', () => {
    async function reachCreate(hasPasskeys: boolean): Promise<void> {
      await create();
      auth.verifyEmailCode.mockReturnValue(of({ hasPasskeys }));
      page.startEmailFlow();
      page.email.set('ana@example.com');
      page.sendCode();
      page.onOtpChanged('123456');
      page.verifyCode();
      page.createNewPasskey();
      fixture.detectChanges();
    }

    it('shows the shared-device tip outside the onboarding link, and no attestation warning on a new account', async () => {
      custody.mockReturnValue(true);
      await reachCreate(false);

      expect(text()).toContain('wallet-access.create-passkey.shared-device-tip');
      expect(text()).not.toContain('wallet-access.create-passkey.attestations-warning');
    });

    it('shows the shared-device tip from an onboarding ticket only on a computer', async () => {
      await reachCreate(false);
      page.ticketFlow.set(true);
      Object.defineProperty(page, 'isComputer', { value: false });
      fixture.detectChanges();
      expect(text()).not.toContain('wallet-access.create-passkey.shared-device-tip');

      Object.defineProperty(page, 'isComputer', { value: true });
      fixture.detectChanges();
      expect(text()).toContain('wallet-access.create-passkey.shared-device-tip');
    });

    it('warns about the attestations only when the account had passkeys and the tenant has passkey custody', async () => {
      custody.mockReturnValue(true);
      await reachCreate(true);

      expect(text()).toContain('wallet-access.create-passkey.attestations-warning');
    });

    it('has no notice of the passkey custody on a first passkey: the warning comes when another passkey is created', async () => {
      custody.mockReturnValue(true);
      await reachCreate(false);

      expect(text()).not.toContain('passkey-prf-onboarding');
      expect(text()).not.toContain('wallet-access.create-passkey.attestations-warning');
    });

    it('offers the tour of the system window, and the text names the window of this equipment', async () => {
      await reachCreate(false);

      expect(text()).toContain('passkey-tour.open-link');
      const key = page.passkeyPlatform === 'other' ? 'auth.passkey.setup-subtitle' : `auth.passkey.setup-subtitle-${page.passkeyPlatform}`;
      expect(page.setupSubtitleKey).toBe(key);
      const link = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
        .find(b => b.textContent?.includes('passkey-tour.open-link')) as HTMLButtonElement;
      link.click();
      expect(page.showPasskeyTour()).toBe(true);
    });

    it('does not warn without passkey custody', async () => {
      await reachCreate(true);

      expect(text()).not.toContain('wallet-access.create-passkey.attestations-warning');
    });

    it('registers the passkey without asking for a device name and opens the wallet for a first passkey', async () => {
      // EUD-8 prd 1.4.0: the device is named in "Registrar este dispositivo", after the session
      await reachCreate(false);

      await page.createPasskey();

      expect(auth.registerPasskey).toHaveBeenCalledWith();
      expect(text()).not.toContain('auth.passkey.device-name-label');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials');
      // The notice screen is gone: the warning shows when another passkey is created (attestations-warning).
      expect(TestBed.inject(PasskeyPrfOnboardingService).isAccepted()).toBe(true);
    });

    it('opens the wallet after adding a passkey to an account that had one: there is no other-sessions step', async () => {
      await reachCreate(true);

      await page.createPasskey();

      expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials');
    });

    it('goes to Passkey no compatible without PRF, and "Try another one" comes back (FR-08)', async () => {
      await reachCreate(false);
      auth.registerPasskey.mockRejectedValue(new WalletAuthError('passkey_prf_unsupported'));

      await page.createPasskey();
      expect(page.screen()).toBe('passkey-incompatible');

      page.retryWithOtherAuthenticator();
      expect(page.screen()).toBe('create-passkey');
    });

    it('stays with no message when the dialog is cancelled (FR-07)', async () => {
      await reachCreate(false);
      auth.registerPasskey.mockRejectedValue(new PasskeyError('passkey_cancelled', 'create'));

      await page.createPasskey();

      expect(page.screen()).toBe('create-passkey');
      expect(page.errorMessage()).toBe('');
    });

    it('asks for a tap to check the PRF when Safari dropped the gesture, and registers from that tap (FR-08)', async () => {
      await reachCreate(false);
      const resume = jest.fn().mockResolvedValue({});
      auth.registerPasskey.mockRejectedValue(new PrfCheckNeedsGestureError(resume));

      await page.createPasskey();
      expect(page.screen()).toBe('check-passkey');

      await page.checkCreatedPasskey();
      expect(auth.completeRegistration).toHaveBeenCalledWith(resume);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials');
    });

    it.each(['passkey_cancelled', 'passkey_timeout'] as const)(
      'explains that the passkey was not registered when the PRF check ends with %s (FR-08)',
      async code => {
        await reachCreate(false);
        auth.registerPasskey.mockRejectedValue(new PasskeyError(code, 'get'));

        await page.createPasskey();

        expect(page.screen()).toBe('create-passkey');
        expect(page.errorMessage()).toBe('wallet-access.errors.prf-check-incomplete');
      },
    );

    it('goes back to Crear passkey and explains it when the user cancels the tapped check (FR-08)', async () => {
      await reachCreate(false);
      auth.registerPasskey.mockRejectedValue(new PrfCheckNeedsGestureError(jest.fn()));
      auth.completeRegistration.mockRejectedValue(new PasskeyError('passkey_cancelled', 'get'));

      await page.createPasskey();
      await page.checkCreatedPasskey();

      expect(page.screen()).toBe('create-passkey');
      expect(page.errorMessage()).toBe('wallet-access.errors.prf-check-incomplete');
    });

    it('says the registration failed when the service cannot verify it', async () => {
      await reachCreate(false);
      auth.registerPasskey.mockRejectedValue(new WalletAuthError('registration_failed'));

      await page.createPasskey();

      expect(page.errorMessage()).toBe('wallet-access.errors.registration-failed');
    });
  });

  describe('onboarding ticket entries (EUD-315)', () => {
    it('goes to Crear passkey with the ticket, no email and no step texts (AC-03)', async () => {
      accessEntry.mockReturnValue('ticket-create-passkey');
      await create();

      expect(page.screen()).toBe('create-passkey');
      expect(auth.leaveEmailFlow).not.toHaveBeenCalled();
      expect(text()).toContain('auth.passkey.setup-title');
      expect(text()).not.toContain('auth.passkey.verified-title');
      expect(text()).not.toContain('auth.passkey.verified-subtitle');
    });

    it('opens the wallet and resumes the offer after creating the passkey (AC-03)', async () => {
      sessionStorage.setItem(PENDING_DEEP_LINK_KEY, '/tabs/credentials?credential_offer_uri=openid-credential-offer%3A%2F%2F');
      accessEntry.mockReturnValue('ticket-create-passkey');
      await create();

      await page.createPasskey();

      expect(auth.sessionDataReady).toHaveBeenCalled();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials?credential_offer_uri=openid-credential-offer%3A%2F%2F');
    });

    it('goes to Ticket no válido when the registration ticket of the onboarding expired', async () => {
      accessEntry.mockReturnValue('ticket-create-passkey');
      auth.registerPasskey.mockRejectedValue(new WalletAuthError('invalid_ticket'));
      await create();

      await page.createPasskey();

      expect(page.screen()).toBe('invalid-ticket');
      expect(page.ticketFlow()).toBe(false);
    });

    it('lets the user try another authenticator without leaving the ticket flow (EC-11)', async () => {
      accessEntry.mockReturnValue('ticket-create-passkey');
      auth.registerPasskey.mockRejectedValue(new WalletAuthError('passkey_prf_unsupported'));
      await create();

      await page.createPasskey();
      page.retryWithOtherAuthenticator();

      expect(page.screen()).toBe('create-passkey');
      expect(page.ticketFlow()).toBe(true);
    });

    it('goes back to Acceso, not to Email, from the top-left back button of the ticket flow', async () => {
      accessEntry.mockReturnValue('ticket-create-passkey');
      await create();

      page.goBack();

      expect(page.screen()).toBe('access');
      expect(auth.leaveEmailFlow).toHaveBeenCalled();
    });

    it('shows the "you already have a wallet" notice on Acceso (AC-08)', async () => {
      accessEntry.mockReturnValue('ticket-has-wallet');
      await create();

      expect(page.screen()).toBe('access');
      expect(text()).toContain('wallet-access.access.ticket-has-wallet');
      expect(auth.leaveEmailFlow).toHaveBeenCalled();
    });

    it('resumes the offer after signing in from the notice (AC-08)', async () => {
      sessionStorage.setItem(PENDING_DEEP_LINK_KEY, '/tabs/credentials?credential_offer_uri=x');
      accessEntry.mockReturnValue('ticket-has-wallet');
      await create();

      await page.signInWithPasskey();

      expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials?credential_offer_uri=x');
    });

    it('shows the shorter Crear passkey of a ticket: its own subtitle, the help link and no step texts', async () => {
      accessEntry.mockReturnValue('ticket-create-passkey');
      await create();

      expect(text()).toContain('auth.passkey.setup-title');
      expect(text()).toContain('wallet-access.create-passkey.ticket-subtitle');
      expect(text()).toContain('wallet-access.create-passkey.help-link');
      expect(text()).not.toContain('passkey-tour.open-link');
    });

    it('keeps the texts of the email and code route: no ticket subtitle, the tour link and the email button', async () => {
      await create();
      expect(text()).toContain('wallet-access.access.email-button');
      page.startEmailFlow();
      page.createNewPasskey();
      fixture.detectChanges();

      expect(page.screen()).toBe('create-passkey');
      expect(text()).not.toContain('wallet-access.create-passkey.ticket-subtitle');
      expect(text()).toContain('passkey-tour.open-link');
    });

    describe('return with a ticket and a registration ticket (C4)', () => {
      beforeEach(async () => {
        accessEntry.mockReturnValue('ticket-return');
        await create();
      });

      const clickButton = (label: string): void => {
        const button = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
          .find(b => b.textContent?.includes(label)) as HTMLButtonElement;
        button.click();
        fixture.detectChanges();
      };

      it('shows "Abre tu cartera" with the banner, the sign-in button and the first-time link', () => {
        expect(page.screen()).toBe('ticket-return');
        expect(auth.leaveEmailFlow).not.toHaveBeenCalled();
        expect(text()).toContain('wallet-access.ticket-return.banner');
        expect(text()).toContain('wallet-access.access.title');
        expect(text()).toContain('wallet-access.ticket-return.first-time-prompt');
        expect(text()).toContain('wallet-access.ticket-return.first-time-button');
        expect(text()).not.toContain('wallet-access.access.email-button');
      });

      it('signs in and resumes the pending offer as today', async () => {
        sessionStorage.setItem(PENDING_DEEP_LINK_KEY, '/tabs/credentials?credential_offer_uri=x');

        await page.signInWithTicket();

        expect(auth.signInWithPasskey).toHaveBeenCalled();
        expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials?credential_offer_uri=x');
      });

      it('goes to Crear passkey with the ticket from "first time on this device"', () => {
        clickButton('wallet-access.ticket-return.first-time-button');

        expect(page.screen()).toBe('create-passkey');
        expect(page.ticketFlow()).toBe(true);
        expect(text()).toContain('wallet-access.create-passkey.ticket-subtitle');
      });

      it('says the other keys\' saved credentials are not seen here only with passkey custody', () => {
        custody.mockReturnValue(true);
        page.startFirstTimeHere();
        fixture.detectChanges();
        expect(text()).toContain('wallet-access.create-passkey.other-key-notice');
        expect(text()).not.toContain('wallet-access.create-passkey.attestations-warning');
      });

      it('does not say it without passkey custody', () => {
        page.startFirstTimeHere();
        fixture.detectChanges();

        expect(text()).not.toContain('wallet-access.create-passkey.other-key-notice');
      });

      it('opens the wallet and resumes the offer after creating the key', async () => {
        sessionStorage.setItem(PENDING_DEEP_LINK_KEY, '/tabs/credentials?credential_offer_uri=x');
        page.startFirstTimeHere();

        await page.createPasskey();

        expect(auth.registerPasskey).toHaveBeenCalled();
        expect(router.navigateByUrl).toHaveBeenCalledWith('/tabs/credentials?credential_offer_uri=x');
      });

      it('sends the holder to sign in with a clear message when the key already exists on this device', async () => {
        auth.registerPasskey.mockRejectedValue(new PasskeyError('passkey_already_registered', 'create'));
        page.startFirstTimeHere();

        await page.createPasskey();

        expect(page.screen()).toBe('ticket-return');
        expect(page.errorMessage()).toBe('wallet-access.errors.key-already-here');
      });

      it('goes back from Crear passkey to "Abre tu cartera"', () => {
        page.startFirstTimeHere();

        page.goBack();

        expect(page.screen()).toBe('ticket-return');
        expect(page.ticketFlow()).toBe(false);
      });

      it('goes to Ticket no válido when the registration ticket expired while signing in', async () => {
        auth.signInWithPasskey.mockRejectedValue(new WalletAuthError('invalid_ticket'));

        await page.signInWithTicket();

        expect(page.screen()).toBe('invalid-ticket');
        expect(page.ticketReturn()).toBe(false);
      });

      it('comes back here after a rejected attempt', async () => {
        auth.signInWithPasskey.mockRejectedValue(new WalletAuthError('authentication_failed'));

        await page.signInWithTicket();
        expect(page.screen()).toBe('rejected');
        page.retryAfterRejection();

        expect(page.screen()).toBe('ticket-return');
      });
    });

    it('keeps today\'s Acceso, with the email entry, for a ticket without a registration ticket', async () => {
      accessEntry.mockReturnValue('ticket-has-wallet');
      await create();

      expect(page.screen()).toBe('access');
      expect(text()).toContain('wallet-access.access.email-button');
    });

    it('skips the install screen after a ticket', async () => {
      installDecision$.next(true);
      accessEntry.mockReturnValue('ticket-has-wallet');
      await create();

      expect(page.screen()).toBe('access');
    });

    it('shows Ticket no válido, whose button goes to Acceso (AC-06)', async () => {
      accessEntry.mockReturnValue('invalid-ticket');
      await create();

      expect(page.screen()).toBe('invalid-ticket');
      expect(text()).toContain('wallet-access.invalid-ticket.title');
      expect(text()).toContain('wallet-access.invalid-ticket.body');

      page.backToAccess();

      expect(page.screen()).toBe('access');
    });

    it('shows the requirements before any ticket screen without passkey support', async () => {
      supported.mockResolvedValue(false);
      accessEntry.mockReturnValue('ticket-create-passkey');
      await create();

      expect(page.screen()).toBe('requirements');
    });
  });

  describe('onboarding mode (EUD-315)', () => {
    it('shows no signup notice in open mode (AC-15)', async () => {
      await create();

      expect(text()).toContain('wallet-access.access.email-prompt');
      expect(text()).not.toContain('wallet-access.access.restricted-title');
    });

    it('changes the email prompt and offers the signup address in restricted mode (AC-15)', async () => {
      setOnboarding('restricted', 'https://www.portal.example.org/alta');
      const open = jest.spyOn(window, 'open').mockReturnValue(null);
      await create();

      expect(text()).toContain('wallet-access.access.restricted-email-prompt');
      expect(text()).not.toContain('wallet-access.access.email-prompt');
      expect(text()).toContain('wallet-access.access.restricted-title');
      expect(text()).not.toContain('portal.example.org');

      const button = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
        .find(b => b.textContent?.includes('wallet-access.access.restricted-button'));
      button?.click();

      expect(open).toHaveBeenCalledWith('https://www.portal.example.org/alta', '_blank', 'noopener');
    });

    it('names the unlock of this equipment on the sign-in button, with no subtitle repeating it', async () => {
      await create();

      const key = page.passkeyPlatform === 'other'
        ? 'wallet-access.access.passkey-button'
        : `wallet-access.access.passkey-button-${page.passkeyPlatform}`;
      expect(page.passkeyButtonKey).toBe(key);
      expect(text()).toContain(key);
      expect(text()).not.toContain('wallet-access.access.subtitle');
    });

    it('puts each link on the line of its question', async () => {
      setOnboarding('restricted', 'https://www.portal.example.org/alta');
      await create();

      const lines = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('p.access-secondary'));
      expect(lines.map(p => p.querySelector('button.access-inline-link')?.textContent?.trim())).toEqual([
        'wallet-access.access.email-button',
        'wallet-access.access.restricted-button',
      ]);
    });

    it('shows the notice without the button when there is no signup address (EC-09)', async () => {
      setOnboarding('restricted', null);
      await create();

      expect(text()).toContain('wallet-access.access.restricted-title');
      expect(text()).toContain('wallet-access.access.restricted-text-no-url');
      expect(text()).not.toContain('wallet-access.access.restricted-button');
    });

    describe('Sin wallet (AC-13)', () => {
      async function verifyWithoutAccount(err: HttpErrorResponse): Promise<void> {
        await create();
        auth.verifyEmailCode.mockReturnValue(throwError(() => err));
        page.startEmailFlow();
        page.email.set('ana@dominio.es');
        page.sendCode();
        page.onOtpChanged('123456');
        page.verifyCode();
        fixture.detectChanges();
      }

      const noAccount = (signupUrl?: string) =>
        new HttpErrorResponse({ status: 403, error: { type: 'no_account', title: 'No wallet', status: 403, signupUrl } });

      it('shows the masked email, discards the offer and forgets the email', async () => {
        setOnboarding('restricted', 'https://portal.example.org/');
        sessionStorage.setItem(PENDING_DEEP_LINK_KEY, '/tabs/credentials?credential_offer_uri=x');
        await verifyWithoutAccount(noAccount('https://signup.example.org/'));

        expect(page.screen()).toBe('no-wallet');
        expect(page.noWalletEmail()).toBe('a***@dominio.es');
        expect(page.email()).toBe('');
        expect(sessionStorage.getItem(PENDING_DEEP_LINK_KEY)).toBeNull();
        expect(text()).toContain('wallet-access.no-wallet.offer-discarded');
        expect(page.noWalletSignupUrl()).toBe('https://signup.example.org/');
        expect(text()).toContain('wallet-access.no-wallet.button');
      });

      it('does not mention a discarded offer when there was none', async () => {
        await verifyWithoutAccount(noAccount('https://signup.example.org/'));

        expect(page.screen()).toBe('no-wallet');
        expect(text()).not.toContain('wallet-access.no-wallet.offer-discarded');
      });

      it('opens the signup address from "Get my wallet" and goes back to Acceso', async () => {
        const open = jest.spyOn(window, 'open').mockReturnValue(null);
        await verifyWithoutAccount(noAccount('https://signup.example.org/'));

        page.openSignup(page.noWalletSignupUrl());
        page.backToAccess();

        expect(open).toHaveBeenCalledWith('https://signup.example.org/', '_blank', 'noopener');
        expect(page.screen()).toBe('access');
      });

      it('falls back to the tenant signup address when the problem has none', async () => {
        setOnboarding('restricted', 'https://portal.example.org/');
        await verifyWithoutAccount(noAccount());

        expect(page.noWalletSignupUrl()).toBe('https://portal.example.org/');
      });

      it('shows no button without any signup address (EC-09)', async () => {
        setOnboarding('restricted', null);
        await verifyWithoutAccount(noAccount());

        expect(page.screen()).toBe('no-wallet');
        expect(text()).not.toContain('wallet-access.no-wallet.button');
        expect(text()).not.toContain('wallet-access.no-wallet.go-to');
      });
    });
  });

  describe('accessibility (WCAG 2.1 AA)', () => {
    beforeEach(create);

    it('moves the focus to the heading of the new screen', async () => {
      jest.useFakeTimers();
      try {
        page.startEmailFlow();
        fixture.detectChanges();
        jest.runOnlyPendingTimers();

        expect(document.activeElement?.textContent).toContain('auth.login.email-title');
      } finally {
        jest.useRealTimers();
      }
    });

    it('labels the email field through aria-labelledby', () => {
      page.startEmailFlow();
      fixture.detectChanges();

      const input = (fixture.nativeElement as HTMLElement).querySelector('#access-email')!;
      const label = (fixture.nativeElement as HTMLElement).querySelector(`#${input.getAttribute('aria-labelledby')}`);
      expect(label?.textContent).toContain('auth.register.email-label');
    });

    it('moves the focus to the heading on first render too', async () => {
      jest.useFakeTimers();
      try {
        page.ionViewWillEnter();
        await settle();
        fixture.detectChanges();
        jest.runOnlyPendingTimers();

        expect(document.activeElement?.textContent).toContain('wallet-access.access.title');
      } finally {
        jest.useRealTimers();
      }
    });

    it('announces errors as alerts', async () => {
      auth.signInWithPasskey.mockRejectedValue(new PasskeyError('passkey_security', 'get'));
      await page.signInWithPasskey();
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent)
        .toContain('auth.errors.passkey-security');
    });
  });
});

describe('maskEmail (EUD-315)', () => {
  it.each([
    ['ana@dominio.es', 'a***@dominio.es'],
    ['  Ana.Garcia@sub.dominio.es ', 'A***@sub.dominio.es'],
    ['x@y.z', 'x***@y.z'],
    ['no-at-sign', '***'],
  ])('masks %s as %s', (email, masked) => {
    expect(maskEmail(email)).toBe(masked);
  });
});

describe('hasEmailFormat', () => {
  it.each([
    'ana@dominio.es',
    'a@b.c',
    'ana.garcia+wallet@sub.dominio.es',
    'ana@dominio.es.',
    'ana@a.b.',
    'ana@-.-',
  ])('accepts %s', email => {
    expect(hasEmailFormat(email)).toBe(true);
  });

  it.each([
    '',
    'ana',
    '@dominio.es',
    'ana@',
    'ana@dominio',
    'ana@.es',
    'ana@dominio.',
    'ana@@dominio.es',
    'ana@dom@inio.es',
    'ana garcia@dominio.es',
    'ana@dominio.es	',
    'ana@.',
  ])('rejects %j', email => {
    expect(hasEmailFormat(email)).toBe(false);
  });
});
