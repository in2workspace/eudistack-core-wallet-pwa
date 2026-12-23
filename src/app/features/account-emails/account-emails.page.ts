import { Component, DestroyRef, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ActionSheetController, AlertController, IonicModule } from '@ionic/angular';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { timeout } from 'rxjs/operators';
import { AUTH_PROBLEM_TYPE, authProblemType, isPasskeyLocked } from 'src/app/core/models/error/WalletAuthError';
import { AccountEmail, AccountEmailsService } from 'src/app/core/services/account-emails.service';
import { WalletDiscoveryService } from 'src/app/core/services/wallet-discovery.service';
import { OtpInputComponent } from 'src/app/shared/components/otp-input/otp-input.component';
import { PasskeyLockAlertService } from 'src/app/shared/services/passkey-lock-alert.service';

export const EMAIL_LIST_TIMEOUT_MS = 10_000;
const EMAIL_MAX_LENGTH = 254;
const CODE_LENGTH = 6;

/** What the page shows: the list, the form for the new email, or the form for its code. */
export type AccountEmailsView = 'list' | 'email' | 'code';

/**
 * "Mis correos": the emails of the account. All of them open the wallet and one receives the notices. Adding one
 * is two steps, the email and then the code sent to it. A 404 to the list (an older service) shows the
 * unavailable state; the menu hides its entry. Writes answer 403 `passkey_locked` while the key of the session is
 * locked: the lock notice is shown and nothing changes on the screen. Server mode only.
 */
@Component({
  selector: 'app-account-emails',
  templateUrl: './account-emails.page.html',
  // The cards are the ones of "Dispositivos": same classes, same tokens.
  styleUrls: ['../devices/devices.page.scss'],
  imports: [FormsModule, IonicModule, DatePipe, OtpInputComponent, TranslateModule],
})
// eslint-disable-next-line @angular-eslint/component-class-suffix
export class AccountEmailsPage implements OnInit {
  public readonly view = signal<AccountEmailsView>('list');
  public readonly emails = signal<AccountEmail[]>([]);
  public readonly loading = signal(true);
  public readonly error = signal(false);
  public readonly unavailable = signal(false);
  public readonly busy = signal(false);
  public readonly newEmail = signal('');
  public readonly code = signal('');
  /** Message of the form in view, announced to screen readers. */
  public readonly errorMessage = signal('');
  public readonly emailMaxLength = EMAIL_MAX_LENGTH;
  public readonly codeLength = CODE_LENGTH;

  /** The email of the notices first, then the oldest. */
  public readonly sortedEmails = computed(() => [...this.emails()].sort(
    (a, b) => Number(b.notices) - Number(a.notices) || a.createdAt.localeCompare(b.createdAt)
  ));
  public readonly canSendCode = computed(() => hasEmailFormat(this.newEmail().trim()) && !this.busy());
  public readonly canAdd = computed(() => this.code().length === CODE_LENGTH && !this.busy());

  @ViewChild('heading') private readonly heading?: ElementRef<HTMLElement>;
  @ViewChild('otpRef') private readonly otpInput?: OtpInputComponent;

  private readonly accountEmails = inject(AccountEmailsService);
  private readonly lockAlert = inject(PasskeyLockAlertService);
  private readonly alertController = inject(AlertController);
  private readonly actionSheetController = inject(ActionSheetController);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router);
  private readonly discovery = inject(WalletDiscoveryService);
  private readonly destroyRef = inject(DestroyRef);

  public ngOnInit(): void {
    if (this.discovery.mode() !== 'server') {
      this.loading.set(false);
      this.unavailable.set(true);
      this.focusHeading();
      return;
    }
    this.load();
    this.focusHeading();
  }

  public backToSettings(): void {
    void this.router.navigate(['/tabs/settings']);
  }

  public load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.accountEmails.list().pipe(
      timeout(EMAIL_LIST_TIMEOUT_MS),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: emails => {
        this.emails.set(emails);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.unavailable.set(true);
        } else {
          this.error.set(true);
        }
        this.loading.set(false);
      },
    });
  }

  // --- Add an email: the email, then its code ---

  public startAdd(): void {
    this.newEmail.set('');
    this.code.set('');
    this.goTo('email');
  }

  public cancelAdd(): void {
    this.goTo('list');
  }

  public sendCode(): void {
    if (!this.canSendCode()) return;
    this.busy.set(true);
    this.errorMessage.set('');
    this.accountEmails.requestCode(this.newEmail().trim()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.code.set('');
        this.goTo('code');
      },
      error: (err: unknown) => this.fail(err),
    });
  }

  public onCodeChanged(code: string): void {
    this.code.set(code);
    if (this.errorMessage()) this.errorMessage.set('');
  }

  public onCodeCompleted(code: string): void {
    this.code.set(code);
    this.addEmail();
  }

  public addEmail(): void {
    if (!this.canAdd()) return;
    this.busy.set(true);
    this.errorMessage.set('');
    this.accountEmails.add(this.newEmail().trim(), this.code()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: added => {
        this.busy.set(false);
        this.emails.update(list => [...list, added]);
        this.goTo('list');
      },
      error: (err: unknown) => {
        this.otpInput?.reset();
        this.code.set('');
        this.fail(err);
      },
    });
  }

  // --- Actions on an email ---

  /** The [...] menu of an email: use it for the notices (unless it already is) and remove it. */
  public async openMenu(item: AccountEmail): Promise<void> {
    const buttons = [
      ...(item.notices ? [] : [{
        text: this.translate.instant('account-emails.make-notices'),
        icon: 'notifications-outline',
        handler: () => { void this.makeNotices(item); },
      }]),
      {
        text: this.translate.instant('account-emails.remove'),
        icon: 'trash-outline',
        role: 'destructive',
        handler: () => { void this.confirmRemove(item); },
      },
      { text: this.translate.instant('account-emails.cancel'), role: 'cancel' },
    ];
    const sheet = await this.actionSheetController.create({ header: item.email, buttons });
    await sheet.present();
  }

  public async makeNotices(item: AccountEmail): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.accountEmails.setNotices(item.id), { defaultValue: undefined });
      this.emails.update(list => list.map(e => ({ ...e, notices: e.id === item.id })));
    } catch (err: unknown) {
      this.fail(err);
    } finally {
      this.busy.set(false);
    }
  }

  /** Confirmation before removing: the email will not open the wallet any more. */
  public async confirmRemove(item: AccountEmail): Promise<void> {
    const alert = await this.alertController.create({
      header: this.translate.instant('account-emails.remove-header'),
      message: this.translate.instant('account-emails.remove-message', { email: item.email }),
      buttons: [
        { text: this.translate.instant('account-emails.cancel'), role: 'cancel' },
        {
          text: this.translate.instant('account-emails.remove-confirm'),
          role: 'destructive',
          handler: () => this.remove(alert, item),
        },
      ],
    });
    await alert.present();
  }

  private async remove(alert: HTMLIonAlertElement, item: AccountEmail): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try {
      await firstValueFrom(this.accountEmails.remove(item.id), { defaultValue: undefined });
    } catch (err: unknown) {
      if (await this.lockAlert.showIfLocked(err, 'emails')) {
        return true;
      }
      alert.message = this.translate.instant(this.errorKey(err));
      return false;
    } finally {
      this.busy.set(false);
    }
    this.emails.update(list => list.filter(e => e.id !== item.id));
    return true;
  }

  // --- Errors ---

  /** The lock notice for 403 `passkey_locked`; any other error is a message of the view in sight. */
  private fail(err: unknown): void {
    this.busy.set(false);
    if (isPasskeyLocked(err)) {
      void this.lockAlert.showIfLocked(err, 'emails');
      return;
    }
    this.errorMessage.set(this.translate.instant(this.errorKey(err)));
  }

  private errorKey(err: unknown): string {
    const type = authProblemType(err);
    const status = err instanceof HttpErrorResponse ? err.status : undefined;
    switch (type) {
      case AUTH_PROBLEM_TYPE.EMAIL_IN_USE: return 'account-emails.errors.in-use';
      case AUTH_PROBLEM_TYPE.NOTICES_EMAIL: return 'account-emails.errors.notices-email';
      case AUTH_PROBLEM_TYPE.INVALID_CODE: return 'auth.errors.otp-invalid';
      case AUTH_PROBLEM_TYPE.EXPIRED_CODE: return 'auth.errors.otp-expired';
      case AUTH_PROBLEM_TYPE.TOO_MANY_ATTEMPTS: return 'auth.errors.too-many-attempts-otp';
      default: return status === 429 ? 'auth.errors.too-many-attempts' : 'account-emails.errors.failed';
    }
  }

  /** Moves to a view and puts the focus on its heading, so screen readers announce it (WCAG 2.4.3). */
  private goTo(view: AccountEmailsView): void {
    this.errorMessage.set('');
    this.view.set(view);
    this.focusHeading();
  }

  private focusHeading(): void {
    setTimeout(() => this.heading?.nativeElement.focus());
  }
}

/** One `@`, text before it and a dot inside the domain: the service checks the rest. */
function hasEmailFormat(email: string): boolean {
  if (email.length === 0 || email.length > EMAIL_MAX_LENGTH) return false;
  const at = email.indexOf('@');
  if (at < 1 || at !== email.lastIndexOf('@')) return false;
  const domain = email.slice(at + 1);
  const dot = domain.indexOf('.', 1);
  return dot > 0 && dot < domain.length - 1;
}
