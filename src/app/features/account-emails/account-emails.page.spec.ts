import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EventEmitter, NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { ActionSheetController, AlertController } from '@ionic/angular';
import { LangChangeEvent, TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { AccountEmailsPage } from './account-emails.page';
import { AccountEmail, AccountEmailsService } from 'src/app/core/services/account-emails.service';
import { WalletDiscoveryService } from 'src/app/core/services/wallet-discovery.service';

const translate = {
  currentLang: 'es',
  onLangChange: new EventEmitter<LangChangeEvent>(),
  onTranslationChange: new EventEmitter(),
  onDefaultLangChange: new EventEmitter(),
  use: jest.fn(),
  instant: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
  get: (key: string) => of(key),
  stream: (key: string) => of(key),
  getBrowserLang: () => 'es',
};

const MAIN: AccountEmail = { id: 'e1', email: 'ana.ruiz@example.org', notices: true, createdAt: '2026-12-17T10:00:00Z' };
const WORK: AccountEmail = { id: 'e2', email: 'ana.trabajo@example.org', notices: false, createdAt: '2026-12-18T10:00:00Z' };

describe('AccountEmailsPage "Mis correos"', () => {
  let fixture: ComponentFixture<AccountEmailsPage>;
  let page: AccountEmailsPage;
  let service: { list: jest.Mock; requestCode: jest.Mock; add: jest.Mock; setNotices: jest.Mock; remove: jest.Mock };
  let alerts: { create: jest.Mock };
  let sheets: { create: jest.Mock };
  let lastAlert: { message?: string; buttons: { text: string; handler?: () => unknown }[] };

  async function create(mode: 'server' | 'browser' = 'server'): Promise<void> {
    await TestBed.configureTestingModule({
      schemas: [NO_ERRORS_SCHEMA],
      imports: [AccountEmailsPage, TranslateModule.forRoot()],
      providers: [
        { provide: TranslateService, useValue: translate },
        { provide: AccountEmailsService, useValue: service },
        { provide: AlertController, useValue: alerts },
        { provide: ActionSheetController, useValue: sheets },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: WalletDiscoveryService, useValue: { mode: () => mode } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AccountEmailsPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  }

  function text(): string {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  const problem = (status: number, type: string, extra: Record<string, unknown> = {}) =>
    new HttpErrorResponse({ status, error: { type, status, ...extra } });

  const confirm = (): (() => unknown) => {
    const found = lastAlert.buttons.find(b => b.text === 'account-emails.remove-confirm');
    if (!found?.handler) throw new Error('No confirm handler');
    return found.handler;
  };

  /** Goes through the email step to the code step. */
  function reachCode(): void {
    page.startAdd();
    page.newEmail.set('nuevo@example.org');
    page.sendCode();
  }

  beforeEach(() => {
    service = {
      list: jest.fn().mockReturnValue(of([WORK, MAIN])),
      requestCode: jest.fn().mockReturnValue(of(undefined)),
      add: jest.fn().mockReturnValue(of({ id: 'e3', email: 'nuevo@example.org', notices: false, createdAt: '2026-12-19T10:00:00Z' })),
      setNotices: jest.fn().mockReturnValue(of(undefined)),
      remove: jest.fn().mockReturnValue(of(undefined)),
    };
    alerts = {
      create: jest.fn().mockImplementation(async options => {
        lastAlert = { present: jest.fn(), ...options } as typeof lastAlert;
        return lastAlert;
      }),
    };
    sheets = { create: jest.fn().mockResolvedValue({ present: jest.fn() }) };
  });

  afterEach(() => TestBed.resetTestingModule());

  describe('list', () => {
    it('shows the emails with the badge on the one for the notices, first', async () => {
      await create();

      expect(page.sortedEmails().map(e => e.id)).toEqual(['e1', 'e2']);
      expect(text()).toContain('ana.ruiz@example.org');
      expect(text()).toContain('account-emails.notices-badge');
      expect(text()).toContain('17/12/2026');
      expect(text()).toContain('account-emails.add');
    });

    it('shows the unavailable state, with no list, when the service answers 404', async () => {
      service.list.mockReturnValue(throwError(() => problem(404, 'not_found')));
      await create();

      expect(page.unavailable()).toBe(true);
      expect(text()).toContain('account-emails.unavailable');
    });

    it('announces a load failure as an alert and retries', async () => {
      service.list.mockReturnValue(throwError(() => problem(500, 'server_error')));
      await create();
      expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')).not.toBeNull();

      service.list.mockReturnValue(of([MAIN]));
      page.load();

      expect(page.emails()).toEqual([MAIN]);
      expect(page.error()).toBe(false);
    });

    it('is unavailable outside server mode', async () => {
      await create('browser');

      expect(page.unavailable()).toBe(true);
      expect(service.list).not.toHaveBeenCalled();
    });

    it('puts the focus on the title', async () => {
      jest.useFakeTimers();
      await create();
      jest.runAllTimers();
      jest.useRealTimers();

      expect(document.activeElement?.tagName).toBe('H1');
    });
  });

  describe('add an email', () => {
    beforeEach(create);

    it('asks for the code only for a well-formed email', () => {
      page.startAdd();
      page.newEmail.set('nuevo');
      page.sendCode();
      expect(service.requestCode).not.toHaveBeenCalled();

      page.newEmail.set(' nuevo@example.org ');
      page.sendCode();

      expect(service.requestCode).toHaveBeenCalledWith('nuevo@example.org');
      expect(page.view()).toBe('code');
    });

    it('adds the email with the code and goes back to the list', () => {
      reachCode();
      page.onCodeCompleted('123456');

      expect(service.add).toHaveBeenCalledWith('nuevo@example.org', '123456');
      expect(page.view()).toBe('list');
      expect(page.emails().map(e => e.id)).toContain('e3');
    });

    it.each([
      ['invalid_code', 'auth.errors.otp-invalid'],
      ['expired_code', 'auth.errors.otp-expired'],
      ['too_many_attempts', 'auth.errors.too-many-attempts-otp'],
    ])('says what is wrong with the code: %s', (type, key) => {
      service.add.mockReturnValue(throwError(() => problem(401, type)));
      reachCode();

      page.onCodeCompleted('123456');

      expect(page.view()).toBe('code');
      expect(page.errorMessage()).toBe(key);
      expect(page.code()).toBe('');
    });

    it('says the email is in use when the service answers 409 email_in_use', () => {
      service.add.mockReturnValue(throwError(() => problem(409, 'email_in_use')));
      reachCode();

      page.onCodeCompleted('123456');

      expect(page.errorMessage()).toBe('account-emails.errors.in-use');
    });

    it('shows the lock notice for passkey_locked and adds nothing', async () => {
      service.requestCode.mockReturnValue(throwError(() => problem(403, 'passkey_locked', { availableAt: '2026-12-25T12:00:00Z' })));
      page.startAdd();
      page.newEmail.set('nuevo@example.org');

      page.sendCode();
      await new Promise(resolve => setTimeout(resolve));

      expect(alerts.create).toHaveBeenCalledWith(expect.objectContaining({
        header: 'passkey-lock.title-emails',
        message: 'passkey-lock.message:{"date":"25/12/2026"}',
      }));
      expect(page.view()).toBe('email');
      expect(page.emails()).toHaveLength(2);
    });

    it('announces the error of the form as an alert', () => {
      service.add.mockReturnValue(throwError(() => problem(409, 'email_in_use')));
      reachCode();
      page.onCodeCompleted('123456');
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelector('app-otp-input')).not.toBeNull();
      expect(page.errorMessage()).not.toBe('');
    });

    it('cancels back to the list', () => {
      page.startAdd();

      page.cancelAdd();

      expect(page.view()).toBe('list');
    });
  });

  describe('notices email and removal', () => {
    beforeEach(create);

    it('offers "use for the notices" only on an email that does not have them', async () => {
      await page.openMenu(MAIN);
      const forMain = sheets.create.mock.calls[0][0].buttons.map((b: { text: string }) => b.text);
      await page.openMenu(WORK);
      const forWork = sheets.create.mock.calls[1][0].buttons.map((b: { text: string }) => b.text);

      expect(forMain).not.toContain('account-emails.make-notices');
      expect(forWork).toContain('account-emails.make-notices');
    });

    it('makes an email the one for the notices', async () => {
      await page.makeNotices(WORK);

      expect(service.setNotices).toHaveBeenCalledWith('e2');
      expect(page.emails().find(e => e.id === 'e2')?.notices).toBe(true);
      expect(page.emails().find(e => e.id === 'e1')?.notices).toBe(false);
    });

    it('removes an email after a confirmation', async () => {
      await page.confirmRemove(WORK);
      expect(lastAlert.message).toBe('account-emails.remove-message:{"email":"ana.trabajo@example.org"}');

      expect(await confirm()()).toBe(true);

      expect(service.remove).toHaveBeenCalledWith('e2');
      expect(page.emails().map(e => e.id)).toEqual(['e1']);
    });

    it('keeps the dialog open and says so for notices_email', async () => {
      service.remove.mockReturnValue(throwError(() => problem(409, 'notices_email')));
      await page.confirmRemove(MAIN);

      expect(await confirm()()).toBe(false);

      expect(lastAlert.message).toBe('account-emails.errors.notices-email');
      expect(page.emails()).toHaveLength(2);
    });

    it('shows the lock notice and removes nothing for passkey_locked', async () => {
      service.remove.mockReturnValue(throwError(() => problem(403, 'passkey_locked', { availableAt: '2026-12-25T12:00:00Z' })));
      await page.confirmRemove(WORK);

      expect(await confirm()()).toBe(true);

      expect(alerts.create).toHaveBeenLastCalledWith(expect.objectContaining({ header: 'passkey-lock.title-emails' }));
      expect(page.emails()).toHaveLength(2);
    });

    it('shows the lock notice when making the notices email is refused', async () => {
      service.setNotices.mockReturnValue(throwError(() => problem(403, 'passkey_locked')));

      await page.makeNotices(WORK);
      await new Promise(resolve => setTimeout(resolve));

      expect(alerts.create).toHaveBeenCalledWith(expect.objectContaining({ header: 'passkey-lock.title-emails' }));
      expect(page.emails().find(e => e.id === 'e2')?.notices).toBe(false);
    });
  });
});
