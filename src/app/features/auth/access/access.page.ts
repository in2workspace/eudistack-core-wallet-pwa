import { Component, DestroyRef, ElementRef, OnDestroy, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { RemoteAuthService } from 'src/app/core/services/auth.service';
import { PasskeyCeremonyService, PasskeySession, PrfCheckNeedsGestureError } from 'src/app/core/services/passkey-ceremony.service';
import { WebAuthnBrowserService } from 'src/app/core/services/webauthn-browser.service';
import { SupportChannelService } from 'src/app/core/services/support-channel.service';
import { PasskeyError } from 'src/app/core/models/error/PasskeyError';
import { AUTH_PROBLEM_TYPE, authProblemType, noAccountSignupUrl, WalletAuthError } from 'src/app/core/models/error/WalletAuthError';
import { PENDING_DEEP_LINK_KEY } from 'src/app/core/constants/deep-link.constants';
import { clearPendingDeepLink, takePendingDeepLink } from 'src/app/shared/helpers/pending-deep-link';
import { OnboardingTicketService } from 'src/app/core/services/onboarding-ticket.service';
import { WalletDiscoveryService } from 'src/app/core/services/wallet-discovery.service';
import { PwaInstallService } from 'src/app/shared/services/pwa-install.service';
import { IosInstallService } from 'src/app/shared/services/ios-install.service';
import { OtpInputComponent } from 'src/app/shared/components/otp-input/otp-input.component';
import { ThemeService } from 'src/app/core/services/theme.service';
import { WatermarkShape, watermarkStyle } from '../auth-watermark';
import { PasskeyTourComponent } from '../passkey-tour/passkey-tour.component';
import { PasskeyPlatform, passkeyPlatform, proposeDevice } from 'src/app/core/utils/device-proposal';

/** Screens of the access flow (EUD-8 `annex/wireframes.md`). `checking` is the passkey support check. */
export type AccessScreen =
  | 'checking'
  | 'requirements'
  | 'install'
  | 'access'
  | 'rejected'
  | 'unknown-passkey'
  | 'email'
  | 'code'
  | 'choose-passkey'
  | 'create-passkey'
  | 'passkey-incompatible'
  | 'check-passkey'
  | 'ticket-return'
  | 'invalid-ticket'
  | 'no-wallet';

const RESEND_COOLDOWN_SECONDS = 180;
const EMAIL_MAX_LENGTH = 254;
const IOS_INSTALL_STEPS = ['step1', 'step2', 'step3', 'step4'] as const;
const MAC_INSTALL_STEPS = ['step-1', 'step-2', 'step-3'] as const;
const INSTALL_HELP_FAQS = [
  { question: 'auth.access.help.q1', answer: 'auth.access.help.a1' },
  { question: 'auth.access.help.q2', answer: 'auth.access.help.a2' },
  { question: 'auth.access.help.q3', answer: 'auth.access.help.a3' },
] as const;

/**
 * Whether the code the user holds can still be checked: `expired` (401
 * `expired_code`) and `exhausted` (429 `too_many_attempts`) both need a new code.
 */
type CodeState = 'active' | 'expired' | 'exhausted';

/** Screens a passkey sign-in starts from, and the one its "Retry" goes back to. */
type SignInOrigin = Extract<AccessScreen, 'access' | 'choose-passkey' | 'ticket-return'>;

/**
 * A 429 + Retry-After from the service: until `until` no new code can be sent
 * to `email` and, when it came from verify-email, no code can be checked either.
 */
interface RateLimit {
  email: string;
  until: number;
  blocksVerify: boolean;
}

/**
 * `a***@dominio.es`: the first character of the local part and the domain, so
 * the Sin wallet screen shows which email it means without spelling it out.
 */
export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf('@');
  if (at < 1) return '***';
  return `${trimmed.charAt(0)}***${trimmed.slice(at)}`;
}

/** Name shown for the tenant's onboarding address: its host, without `www.`. */
function signupSiteName(url: string | null): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

const sameEmail = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * `local@domain.tld`: no white space, a single `@` with text before it, and a
 * dot in the domain with text on both sides. The service validates the address.
 */
export function hasEmailFormat(email: string): boolean {
  if (/\s/.test(email)) return false;
  const at = email.indexOf('@');
  if (at < 1 || at !== email.lastIndexOf('@')) return false;
  const domain = email.slice(at + 1);
  const dot = domain.indexOf('.', 1);
  return dot > 0 && dot < domain.length - 1;
}

/**
 * Single access screen of the wallet in server mode (EUD-8): sign-in with a
 * passkey from the system picker, and the email flow (email → code → choose or
 * create a passkey) for the first registration and recovery.
 *
 * Every session is opened by the Wallet Unit Service after it verifies a
 * passkey. A cancelled picker or dialog keeps the user on the same screen with
 * no message (FR-07, FR-12).
 */
@Component({
  selector: 'app-access',
  templateUrl: './access.page.html',
  styleUrls: ['../login/login.page.scss', './access.page.scss'],
  imports: [FormsModule, IonicModule, OtpInputComponent, PasskeyTourComponent, TranslateModule],
})
// eslint-disable-next-line @angular-eslint/component-class-suffix
export class AccessPage implements OnDestroy {
  @ViewChild('otpRef') private readonly otpInput?: OtpInputComponent;
  @ViewChild('heading') private readonly heading?: ElementRef<HTMLElement>;

  private readonly authService = inject(RemoteAuthService);
  private readonly ceremony = inject(PasskeyCeremonyService);
  private readonly webAuthnBrowser = inject(WebAuthnBrowserService);
  private readonly supportChannel = inject(SupportChannelService);
  private readonly pwaInstall = inject(PwaInstallService);
  private readonly iosInstall = inject(IosInstallService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly onboardingTickets = inject(OnboardingTicketService);
  private readonly discovery = inject(WalletDiscoveryService);
  private readonly installable = toSignal(this.pwaInstall.installable$, { initialValue: false });
  private readonly theme = toSignal(inject(ThemeService).getTheme());

  readonly screen = signal<AccessScreen>('checking');
  readonly busy = signal(false);
  readonly errorMessage = signal('');
  readonly sessionExpired = signal(false);
  readonly email = signal('');
  readonly otpValue = signal('');
  readonly codeState = signal<CodeState>('active');
  readonly showIosSteps = signal(false);
  readonly showMacSteps = signal(false);
  readonly showInstallHelp = signal(false);
  /** Whether the account of the email flow already had passkeys (verify-email). */
  readonly accountHadPasskeys = signal(false);
  /** EUD-315: Crear passkey entered from an onboarding ticket (no email, no code, no steps). */
  readonly ticketFlow = signal(false);
  /** EUD-315, FR-28: Acceso entered from a ticket whose account already has passkeys. */
  readonly ticketHasWallet = signal(false);
  /**
   * C4: "Abre tu cartera", entered from a ticket whose account has passkeys and that also carries a registration
   * ticket. The holder signs in, or creates a key on this equipment (`ticketFlow` then shows Crear passkey).
   */
  readonly ticketReturn = signal(false);
  /** EUD-315, Sin wallet: masked email, onboarding address and whether an offer was discarded. */
  readonly noWalletEmail = signal('');
  readonly noWalletSignupUrl = signal<string | null>(null);
  readonly offerDiscarded = signal(false);

  readonly iosInstallSteps = IOS_INSTALL_STEPS;
  readonly macInstallSteps = MAC_INSTALL_STEPS;
  readonly installHelpFaqs = INSTALL_HELP_FAQS;
  readonly emailMaxLength = EMAIL_MAX_LENGTH;

  /** Screen the "Retry" of a rejected sign-in goes back to. */
  private rejectedFrom: SignInOrigin = 'access';
  private focusTimer: ReturnType<typeof setTimeout> | null = null;
  /** Registration waiting for a tap to run its PRF check (Safari, see checkCreatedPasskey). */
  private pendingPrfCheck: (() => Promise<PasskeySession>) | null = null;
  /** A logout the service has not confirmed yet (offline): the access screen says so. */
  readonly serverLogoutPending = this.authService.serverLogoutPending;
  private readonly resendAvailableAt = signal(0);
  private readonly rateLimit = signal<RateLimit | null>(null);
  private readonly now = signal(Date.now());
  private ticker: ReturnType<typeof setInterval> | null = null;
  private rateLimitMessage: string | null = null;

  /** Tenant wallet name, as the browser-mode LoginPage shows it. */
  readonly brandName = computed(() => {
    const name = this.theme()?.branding?.name?.trim();
    return name ? name.split(' ')[0] : 'Wallet';
  });

  /** Same artwork per step as the browser-mode LoginPage. */
  readonly watermark = computed<WatermarkShape | null>(() => {
    switch (this.screen()) {
      case 'checking': return null;
      case 'install': return 'access';
      case 'email': return 'email';
      case 'code': return 'verify';
      default: return 'passkey';
    }
  });

  readonly watermarkStyle = computed(() => watermarkStyle(this.watermark()));

  /** EUD-315, FR-36: onboarding mode of the tenant, from its metadata. */
  readonly restrictedMode = computed(() => this.discovery.snapshot()()?.onboardingMode === 'restricted');
  readonly signupUrl = computed(() => this.discovery.snapshot()()?.signupUrl ?? null);
  readonly noWalletSignupSite = computed(() => signupSiteName(this.noWalletSignupUrl()));

  /** Screens with the top-left back button (see goBack). */
  readonly canGoBack = computed(() =>
    ['email', 'code', 'unknown-passkey', 'choose-passkey', 'create-passkey'].includes(this.screen()));

  readonly emailIsValid = computed(() => {
    const email = this.email().trim();
    return email.length <= EMAIL_MAX_LENGTH && hasEmailFormat(email);
  });

  /** FR-02: only in a tab that can be installed. iOS cannot launch the install, so it shows the steps. */
  readonly installSuggestion = computed<'prompt' | 'ios' | 'mac' | null>(() => {
    if (this.pwaInstall.isStandalone) return null;
    if (this.installable()) return 'prompt';
    if (this.iosInstall.isIosSafariBrowserMode()) return 'ios';
    if (this.pwaInstall.isMacSafari) return 'mac';
    return null;
  });

  /** Passkey custody (FR-09): a new passkey cannot open the attestations obtained with another one. */
  /** The system window this equipment shows for the passkey: the texts and the tour follow it. */
  readonly passkeyPlatform: PasskeyPlatform = passkeyPlatform();
  readonly setupSubtitleKey = this.passkeyPlatform === 'other'
    ? 'auth.passkey.setup-subtitle'
    : `auth.passkey.setup-subtitle-${this.passkeyPlatform}`;
  /** The sign-in button names the system's own unlock (Touch ID, Windows Hello) when the equipment is known. */
  readonly passkeyButtonKey = this.passkeyPlatform === 'other'
    ? 'wallet-access.access.passkey-button'
    : `wallet-access.access.passkey-button-${this.passkeyPlatform}`;
  readonly showPasskeyTour = signal(false);
  /** The shared-computer tip only makes sense on a computer. */
  readonly isComputer = proposeDevice().type === 'desktop';
  readonly showAttestationsWarning = computed(() => this.accountHadPasskeys() && this.ceremony.hasPasskeyCustody());

  private readonly activeRateLimit = computed(() => {
    const rateLimit = this.rateLimit();
    return rateLimit && sameEmail(rateLimit.email, this.email()) && this.now() < rateLimit.until ? rateLimit : null;
  });

  readonly rateLimited = computed(() => this.activeRateLimit() !== null);
  readonly verifyRateLimited = computed(() => this.activeRateLimit()?.blocksVerify ?? false);

  readonly resendSecondsLeft = computed(() => {
    const until = Math.max(this.resendAvailableAt(), this.activeRateLimit()?.until ?? 0);
    return Math.max(0, Math.ceil((until - this.now()) / 1000));
  });

  readonly canSendCode = computed(() => this.emailIsValid() && !this.busy() && this.resendSecondsLeft() === 0);

  readonly canSubmitCode = computed(() =>
    this.otpValue().length === 6 && this.codeState() === 'active' && !this.verifyRateLimited());

  readonly resendCountdown = computed(() => {
    const total = this.resendSecondsLeft();
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const pad = (value: number) => String(value).padStart(2, '0');
    return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
  });

  ionViewWillEnter(): void {
    const entry = this.onboardingTickets.takeAccessEntry();
    // A ticket from an earlier visit must not leak into this one (it is in memory
    // only). The one an onboarding ticket has just given is kept (EUD-315).
    if (entry !== 'ticket-create-passkey' && entry !== 'ticket-return') {
      this.authService.leaveEmailFlow();
    }
    this.ticketFlow.set(entry === 'ticket-create-passkey');
    this.ticketHasWallet.set(entry === 'ticket-has-wallet');
    this.ticketReturn.set(entry === 'ticket-return');
    // The account of a ticket with a return has other keys: a new one cannot open what they saved.
    this.accountHadPasskeys.set(entry === 'ticket-return');
    this.pendingPrfCheck = null;
    this.busy.set(false);
    this.errorMessage.set('');
    this.showIosSteps.set(false);
    this.showMacSteps.set(false);
    this.showInstallHelp.set(false);
    this.sessionExpired.set(this.authService.consumeSessionExpiredNotice());
    this.startTicker();
    this.screen.set('checking');
    // FR-01: nothing is created before the browser is known to handle passkeys.
    void Promise.all([
      this.webAuthnBrowser.isPasskeySupported(),
      firstValueFrom(this.pwaInstall.installDecision$),
    ]).then(([supported, installable]) => {
      if (!supported) {
        this.goTo('requirements');
      } else if (entry === 'ticket-create-passkey') {
        this.goTo('create-passkey');
      } else if (entry === 'ticket-return') {
        this.goTo('ticket-return');
      } else if (entry === 'invalid-ticket') {
        this.goTo('invalid-ticket');
      } else {
        // After a ticket the user signs in at once: no install screen first.
        this.goTo(entry === null && this.showsInstallScreen(installable) ? 'install' : 'access');
      }
    });
  }

  /**
   * FR-02: the install screen of the browser-mode LoginPage comes first in a tab
   * that can be installed, and on iOS Safari, which can only show the steps. It
   * is skipped when the user was already in (expired session, pending logout).
   */
  private showsInstallScreen(installable: boolean): boolean {
    if (this.pwaInstall.isStandalone || this.sessionExpired() || this.serverLogoutPending()) return false;
    return installable || this.iosInstall.isIosSafariBrowserMode();
  }

  ionViewWillLeave(): void {
    this.stopTicker();
    this.clearFocusTimer();
  }

  ngOnDestroy(): void {
    this.stopTicker();
    this.clearFocusTimer();
  }

  // --- Acceso ---

  async signInWithPasskey(): Promise<void> {
    await this.signIn('access');
  }

  startEmailFlow(): void {
    this.sessionExpired.set(false);
    this.ticketHasWallet.set(false);
    this.goTo('email');
  }

  backToAccess(): void {
    this.pendingPrfCheck = null;
    this.authService.leaveEmailFlow();
    this.accountHadPasskeys.set(false);
    this.ticketFlow.set(false);
    this.ticketReturn.set(false);
    this.goTo('access');
  }

  /** C4: "Entrar con huella, cara o PIN" of "Abre tu cartera": signs in, passing the registration ticket. */
  async signInWithTicket(): Promise<void> {
    await this.signIn('ticket-return');
  }

  /** C4: "Es la primera vez en este equipo": Crear passkey with the same registration ticket. */
  startFirstTimeHere(): void {
    this.ticketFlow.set(true);
    this.goTo('create-passkey');
  }

  /** FR-34, FR-36: opens the tenant's onboarding address. */
  openSignup(url: string | null): void {
    if (url) {
      window.open(url, '_blank', 'noopener');
    }
  }

  /**
   * Top-left back button. Code goes back to Email; Elegir passkey too, and Crear
   * passkey to Elegir passkey when the account had passkeys. Leaving the
   * verified email forgets its ticket. Email and Passkey desconocida go to Acceso,
   * and so does Crear passkey of an onboarding ticket, which had no email (EUD-315).
   */
  goBack(): void {
    if (this.ticketFlow() && this.ticketReturn()) {
      this.ticketFlow.set(false);
      this.goTo('ticket-return');
      return;
    }
    if (this.ticketFlow()) {
      this.backToAccess();
      return;
    }
    switch (this.screen()) {
      case 'code':
        this.changeEmail();
        return;
      case 'create-passkey':
        if (this.accountHadPasskeys()) {
          this.goTo('choose-passkey');
          return;
        }
        this.leaveVerifiedEmail();
        return;
      case 'choose-passkey':
        this.leaveVerifiedEmail();
        return;
      default:
        this.backToAccess();
    }
  }

  private leaveVerifiedEmail(): void {
    this.pendingPrfCheck = null;
    this.authService.leaveEmailFlow();
    this.accountHadPasskeys.set(false);
    this.changeEmail();
  }

  retryAfterRejection(): void {
    this.goTo(this.rejectedFrom);
  }

  openHelp(): void {
    const channels = this.supportChannel.channels();
    window.open(channels.helpCenterUrl ?? channels.supportUrl, '_blank', 'noopener');
  }

  /** "Continue in browser" on the install screen. */
  continueInBrowser(): void {
    this.goTo('access');
  }

  async install(): Promise<void> {
    switch (this.installSuggestion()) {
      case 'prompt':
        await this.pwaInstall.promptInstall();
        this.goTo('access');
        return;
      case 'ios':
        this.showIosSteps.set(true);
        return;
      case 'mac':
        this.showMacSteps.set(true);
        return;
      default:
        return;
    }
  }

  // --- Email ---

  sendCode(): void {
    if (!this.canSendCode()) return;
    this.requestCode(() => this.goTo('code'));
  }

  resendCode(): void {
    if (this.busy() || this.resendSecondsLeft() > 0) return;
    this.requestCode(() => this.otpInput?.reset());
  }

  changeEmail(): void {
    this.otpValue.set('');
    this.codeState.set('active');
    this.resendAvailableAt.set(0);
    this.goTo('email');
  }

  // --- Code ---

  onOtpChanged(code: string): void {
    this.otpValue.set(code);
    if (this.codeState() === 'active' && !this.verifyRateLimited()) {
      this.errorMessage.set('');
    }
  }

  onOtpCompleted(code: string): void {
    this.otpValue.set(code);
    this.verifyCode();
  }

  verifyCode(): void {
    if (!this.canSubmitCode() || this.busy()) return;
    this.busy.set(true);
    this.errorMessage.set('');

    this.authService.verifyEmailCode(this.email().trim(), this.otpValue()).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: ({ hasPasskeys }) => {
        this.busy.set(false);
        this.resendAvailableAt.set(0);
        this.rateLimit.set(null);
        this.accountHadPasskeys.set(hasPasskeys);
        this.goTo(hasPasskeys ? 'choose-passkey' : 'create-passkey');
      },
      error: (err: unknown) => this.handleVerifyCodeError(err),
    });
  }

  // --- Elegir passkey ---

  async useAccountPasskey(): Promise<void> {
    await this.signIn('choose-passkey');
  }

  createNewPasskey(): void {
    this.goTo('create-passkey');
  }

  // --- Crear passkey ---

  async createPasskey(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.errorMessage.set('');
    try {
      await this.authService.registerPasskey();
      await this.afterRegistration();
    } catch (err: unknown) {
      this.handleRegistrationError(err);
    } finally {
      this.busy.set(false);
    }
  }

  retryWithOtherAuthenticator(): void {
    this.goTo('create-passkey');
  }

  /**
   * Runs the PRF check of the passkey just created from this tap: Safari only
   * lets a WebAuthn call start from a fresh user gesture, so it could not run
   * right after the creation dialog. Must stay the first thing the click does.
   */
  async checkCreatedPasskey(): Promise<void> {
    const resume = this.pendingPrfCheck;
    if (!resume || this.busy()) return;
    this.busy.set(true);
    this.errorMessage.set('');
    try {
      await this.authService.completeRegistration(resume);
      this.pendingPrfCheck = null;
      await this.afterRegistration();
    } catch (err: unknown) {
      this.pendingPrfCheck = null;
      if (err instanceof PasskeyError && err.isUserAbort) {
        this.goTo('create-passkey');
        this.explainUserAbort(err);
        return;
      }
      this.handleRegistrationError(err);
    } finally {
      this.busy.set(false);
    }
  }

  // --- Private helpers ---

  private async signIn(origin: SignInOrigin): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.errorMessage.set('');
    try {
      await this.authService.signInWithPasskey();
      await this.enterWallet();
    } catch (err: unknown) {
      this.handleSignInError(err, origin);
    } finally {
      this.busy.set(false);
    }
  }

  private handleSignInError(err: unknown, origin: SignInOrigin): void {
    if (err instanceof PasskeyError && err.isUserAbort) {
      return;
    }
    if (err instanceof WalletAuthError) {
      switch (err.failure) {
        case 'unknown_credential':
          this.goTo('unknown-passkey');
          return;
        case 'authentication_failed':
          this.rejectedFrom = origin;
          this.goTo('rejected');
          return;
        case 'invalid_ticket':
          if (this.ticketReturn()) {
            this.showInvalidOnboardingTicket();
            return;
          }
          this.restartEmailFlow();
          return;
        default:
          break;
      }
    }
    this.showFailure(err);
  }

  private async afterRegistration(): Promise<void> {
    await this.enterWallet();
  }

  /** The registration ticket of an onboarding ticket has expired or was used: a new onboarding address is needed. */
  private showInvalidOnboardingTicket(): void {
    this.ticketFlow.set(false);
    this.ticketReturn.set(false);
    this.accountHadPasskeys.set(false);
    this.authService.leaveEmailFlow();
    this.goTo('invalid-ticket');
  }

  private handleRegistrationError(err: unknown): void {
    if (err instanceof PrfCheckNeedsGestureError) {
      this.pendingPrfCheck = err.resume;
      this.goTo('check-passkey');
      return;
    }
    if (err instanceof PasskeyError && err.isUserAbort) {
      this.explainUserAbort(err);
      return;
    }
    if (err instanceof WalletAuthError) {
      switch (err.failure) {
        case 'passkey_prf_unsupported':
          this.goTo('passkey-incompatible');
          return;
        case 'invalid_ticket':
          if (this.ticketFlow()) {
            // The onboarding's registration ticket expired: a new onboarding address is needed.
            this.showInvalidOnboardingTicket();
            return;
          }
          this.restartEmailFlow();
          return;
        case 'registration_failed':
          this.errorMessage.set(this.translate.instant('wallet-access.errors.registration-failed'));
          return;
        default:
          break;
      }
    }
    if (this.ticketReturn() && err instanceof PasskeyError && err.code === 'passkey_already_registered') {
      // excludeCredentials: the authenticator already holds a key of this account. Sign in with it.
      this.ticketFlow.set(false);
      this.goTo('ticket-return');
      this.errorMessage.set(this.translate.instant('wallet-access.errors.key-already-here'));
      return;
    }
    this.showFailure(err);
  }

  /**
   * Leaving the creation dialog needs no explanation. A `get` during registration
   * can only be the PRF check: the passkey exists but was not registered (FR-08).
   */
  private explainUserAbort(err: PasskeyError): void {
    if (err.ceremony === 'get') {
      this.errorMessage.set(this.translate.instant('wallet-access.errors.prf-check-incomplete'));
    }
  }

  /** The registration ticket has expired or was used: the email has to be verified again. */
  private restartEmailFlow(): void {
    this.authService.leaveEmailFlow();
    this.otpValue.set('');
    this.codeState.set('active');
    this.goTo('email');
    this.errorMessage.set(this.translate.instant('wallet-access.errors.ticket-expired'));
  }

  private showFailure(err: unknown): void {
    if (err instanceof PasskeyError) {
      console.error('[AccessPage] Passkey ceremony failed:', err);
      this.errorMessage.set(this.translate.instant(err.translationKey ?? 'auth.errors.passkey-failed'));
      return;
    }
    if (err instanceof HttpErrorResponse && err.status === 429) {
      this.errorMessage.set(this.translate.instant('auth.errors.too-many-attempts'));
      return;
    }
    console.error('[AccessPage] Access failed:', err);
    const offline = err instanceof HttpErrorResponse && err.status === 0;
    this.errorMessage.set(this.translate.instant(offline ? 'errors.network-error' : 'wallet-access.errors.generic'));
  }

  private requestCode(onSent: () => void): void {
    this.busy.set(true);
    this.errorMessage.set('');
    this.authService.requestEmailCode(this.email().trim()).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.busy.set(false);
        this.otpValue.set('');
        this.codeState.set('active');
        this.resendAvailableAt.set(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
        this.startTicker();
        onSent();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        if (err instanceof HttpErrorResponse && err.status === 429) {
          // FR-06: the same message whether the email has an account or not.
          this.applyRateLimit(retryAfterSeconds(err), false);
          this.showRateLimitMessage('wallet-access.email.rate-limited');
        } else {
          this.showFailure(err);
        }
      },
    });
  }

  private handleVerifyCodeError(err: unknown): void {
    this.busy.set(false);
    const type = authProblemType(err);
    const status = err instanceof HttpErrorResponse ? err.status : undefined;
    if (type === AUTH_PROBLEM_TYPE.EXPIRED_CODE) {
      this.discardCode('expired');
      this.errorMessage.set(this.translate.instant('auth.errors.otp-expired'));
    } else if (type === AUTH_PROBLEM_TYPE.TOO_MANY_ATTEMPTS) {
      this.discardCode('exhausted');
      this.errorMessage.set(this.translate.instant('auth.errors.too-many-attempts-otp'));
    } else if (status === 429) {
      this.applyRateLimit(retryAfterSeconds(err as HttpErrorResponse), true);
      this.showRateLimitMessage('auth.errors.too-many-attempts-wait');
    } else if (type === AUTH_PROBLEM_TYPE.INVALID_CODE) {
      this.errorMessage.set(this.translate.instant('auth.errors.otp-invalid'));
    } else if (type === AUTH_PROBLEM_TYPE.NO_ACCOUNT) {
      this.showNoWallet(noAccountSignupUrl(err));
    } else {
      this.showFailure(err);
    }
  }

  /**
   * Sin wallet (EUD-315, FR-34): restricted mode and the verified email has no
   * account. The saved offer is discarded and the email forgotten; the screen
   * keeps only its masked form.
   */
  private showNoWallet(signupUrl: string | null): void {
    this.noWalletEmail.set(maskEmail(this.email()));
    this.noWalletSignupUrl.set(signupUrl ?? this.signupUrl());
    this.offerDiscarded.set(sessionStorage.getItem(PENDING_DEEP_LINK_KEY) !== null);
    clearPendingDeepLink();
    this.authService.leaveEmailFlow();
    this.email.set('');
    this.otpValue.set('');
    this.codeState.set('active');
    this.resendAvailableAt.set(0);
    this.rateLimit.set(null);
    this.goTo('no-wallet');
  }

  private discardCode(state: Exclude<CodeState, 'active'>): void {
    this.codeState.set(state);
    this.otpValue.set('');
    this.otpInput?.reset();
    this.resendAvailableAt.set(0);
  }

  private applyRateLimit(seconds: number, blocksVerify: boolean): void {
    const current = this.activeRateLimit();
    this.rateLimit.set({
      email: this.email().trim(),
      until: Math.max(Date.now() + seconds * 1000, current?.until ?? 0),
      blocksVerify: blocksVerify || (current?.blocksVerify ?? false),
    });
    this.startTicker();
  }

  private showRateLimitMessage(key: string): void {
    const message = this.translate.instant(key);
    this.errorMessage.set(message);
    this.rateLimitMessage = message;
  }

  private startTicker(): void {
    this.now.set(Date.now());
    if (this.ticker !== null || !this.hasPendingDeadline()) return;
    this.ticker = setInterval(() => {
      this.now.set(Date.now());
      this.clearExpiredRateLimitMessage();
      if (!this.hasPendingDeadline()) {
        this.stopTicker();
      }
    }, 1000);
  }

  private stopTicker(): void {
    if (this.ticker !== null) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }

  private hasPendingDeadline(): boolean {
    const until = Math.max(this.resendAvailableAt(), this.rateLimit()?.until ?? 0);
    return until > this.now();
  }

  private clearExpiredRateLimitMessage(): void {
    const rateLimit = this.rateLimit();
    if (this.rateLimitMessage === null || (rateLimit !== null && this.now() < rateLimit.until)) return;
    if (this.errorMessage() === this.rateLimitMessage) {
      this.errorMessage.set('');
    }
    this.rateLimitMessage = null;
  }

  /** Moves to a screen and puts the focus on its heading, so screen readers announce it (WCAG 2.4.3). */
  private goTo(screen: AccessScreen): void {
    this.errorMessage.set('');
    this.screen.set(screen);
    this.clearFocusTimer();
    this.focusTimer = setTimeout(() => {
      this.focusTimer = null;
      this.heading?.nativeElement.focus();
    });
  }

  private clearFocusTimer(): void {
    if (this.focusTimer !== null) {
      clearTimeout(this.focusTimer);
      this.focusTimer = null;
    }
  }

  /**
   * Opens the wallet once the session's attestations are in the local store, so the list never shows an
   * empty or stale copy and a pending protocol link (presentation request, credential offer) never reads one.
   */
  private async enterWallet(): Promise<void> {
    await this.authService.sessionDataReady();
    await this.router.navigateByUrl(takePendingDeepLink() || '/tabs/credentials');
  }
}

function retryAfterSeconds(err: HttpErrorResponse): number {
  const seconds = Number(err.headers?.get('Retry-After'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : RESEND_COOLDOWN_SECONDS;
}
