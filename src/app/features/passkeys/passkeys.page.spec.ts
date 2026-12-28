import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EventEmitter, NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { ActionSheetController, AlertController } from '@ionic/angular';
import { LangChangeEvent, TranslateModule, TranslateService } from '@ngx-translate/core';
import { NEVER, of, throwError } from 'rxjs';
import { PASSKEY_LIST_TIMEOUT_MS, PasskeysPage } from './passkeys.page';
import { RemoteAuthService } from 'src/app/core/services/auth.service';
import { PasskeyApiService, PasskeyInfo } from 'src/app/core/services/passkey-api.service';
import { PasskeyCeremonyService } from 'src/app/core/services/passkey-ceremony.service';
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

function passkey(overrides: Partial<PasskeyInfo>): PasskeyInfo {
  return { id: 'pk', credentialId: 'cred', createdAt: '2026-12-01T10:00:00Z', lastUsedAt: null, ...overrides };
}

const CURRENT = passkey({
  id: 'pk-new', credentialId: 'cred-new', current: true, createdAt: '2026-12-18T10:00:00Z',
  fullPermissionsAt: '2026-12-25T10:00:00Z', deviceNames: ['Móvil nuevo'],
});
const OLD = passkey({ id: 'pk-old', credentialId: 'cred-old', createdAt: '2026-12-17T10:00:00Z', lastUsedAt: '2026-12-17T12:00:00Z' });

describe('PasskeysPage "Llaves de acceso"', () => {
  let fixture: ComponentFixture<PasskeysPage>;
  let page: PasskeysPage;
  let api: { listPasskeys: jest.Mock; deletePasskey: jest.Mock };
  let auth: { signalAcceptedPasskeys: jest.Mock; forceLogout: jest.Mock };
  let custody: jest.Mock;
  let alerts: { create: jest.Mock };
  let lastAlert: { present: jest.Mock; message?: string; buttons: { text: string; handler?: () => unknown }[] };
  let router: { navigate: jest.Mock };

  async function create(mode: 'server' | 'browser' = 'server'): Promise<void> {
    await TestBed.configureTestingModule({
      schemas: [NO_ERRORS_SCHEMA],
      imports: [PasskeysPage, TranslateModule.forRoot()],
      providers: [
        { provide: TranslateService, useValue: translate },
        { provide: PasskeyApiService, useValue: api },
        { provide: PasskeyCeremonyService, useValue: { hasPasskeyCustody: custody } },
        { provide: RemoteAuthService, useValue: auth },
        { provide: AlertController, useValue: alerts },
        { provide: ActionSheetController, useValue: { create: jest.fn().mockResolvedValue({ present: jest.fn() }) } },
        { provide: Router, useValue: router },
        { provide: WalletDiscoveryService, useValue: { mode: () => mode } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PasskeysPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  }

  function text(): string {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  const confirm = (): (() => unknown) => {
    const found = lastAlert.buttons.find(b => b.text === 'passkeys.remove-confirm');
    if (!found?.handler) throw new Error('No confirm handler');
    return found.handler;
  };

  const problem = (status: number, type: string, extra: Record<string, unknown> = {}) =>
    new HttpErrorResponse({ status, error: { type, status, ...extra } });

  beforeEach(() => {
    api = { listPasskeys: jest.fn().mockReturnValue(of([OLD, CURRENT])), deletePasskey: jest.fn().mockReturnValue(of(undefined)) };
    auth = { signalAcceptedPasskeys: jest.fn().mockResolvedValue(undefined), forceLogout: jest.fn() };
    custody = jest.fn().mockReturnValue(false);
    router = { navigate: jest.fn() };
    alerts = {
      create: jest.fn().mockImplementation(async options => {
        lastAlert = { present: jest.fn(), ...options };
        return lastAlert;
      }),
    };
  });

  afterEach(() => TestBed.resetTestingModule());

  it('lists the keys with the current one first, marked with text, and the dates', async () => {
    await create();

    expect(page.sortedPasskeys().map(p => p.id)).toEqual(['pk-new', 'pk-old']);
    const content = text();
    expect(content).toContain('Móvil nuevo');
    expect(content).toContain('passkeys.default-name');
    expect(content).toContain('passkeys.this-key');
    expect(content).toContain('18/12/2026');
    expect(content).toContain('passkeys.full-permissions');
    expect(content).toContain('25/12/2026');
  });

  it('shows no full-permissions date for a key that has them', async () => {
    api.listPasskeys.mockReturnValue(of([OLD]));
    await create();

    expect(text()).not.toContain('passkeys.full-permissions');
    expect(text()).toContain('passkeys.last-used');
  });

  it('tolerates an older service that sends none of the new fields', async () => {
    api.listPasskeys.mockReturnValue(of([passkey({})]));
    await create();

    expect(text()).toContain('passkeys.default-name');
    expect(text()).not.toContain('passkeys.this-key');
  });

  it('puts the focus on the title', async () => {
    jest.useFakeTimers();
    await create();
    jest.runAllTimers();
    jest.useRealTimers();

    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('shows a skeleton while loading, an alert on failure and a retry', async () => {
    api.listPasskeys.mockReturnValue(throwError(() => new Error('down')));
    await create();

    expect(page.error()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')).not.toBeNull();

    api.listPasskeys.mockReturnValue(of([CURRENT]));
    page.load();
    expect(page.error()).toBe(false);
    expect(page.passkeys()).toEqual([CURRENT]);
  });

  it('gives up waiting for the list after the timeout', async () => {
    jest.useFakeTimers();
    api.listPasskeys.mockReturnValue(NEVER);
    await create();

    jest.advanceTimersByTime(PASSKEY_LIST_TIMEOUT_MS + 1);
    jest.useRealTimers();

    expect(page.error()).toBe(true);
  });

  it('is unavailable outside server mode', async () => {
    await create('browser');

    expect(page.unavailable()).toBe(true);
    expect(api.listPasskeys).not.toHaveBeenCalled();
  });

  describe('remove', () => {
    it('confirms without custody: the key stops opening the wallet', async () => {
      await create();
      await page.remove(OLD);

      expect(lastAlert.message).toBe('passkeys.remove-message');
    });

    it('says with passkey custody that what was saved with the key is lost', async () => {
      custody.mockReturnValue(true);
      await create();
      await page.remove(OLD);

      expect(lastAlert.message).toBe('passkeys.remove-message-custody');
    });

    it('removes the key, updates the list and the Signal API', async () => {
      await create();
      await page.remove(OLD);

      expect(await confirm()()).toBe(true);

      expect(api.deletePasskey).toHaveBeenCalledWith('pk-old');
      expect(page.passkeys().map(p => p.id)).toEqual(['pk-new']);
      expect(auth.signalAcceptedPasskeys).toHaveBeenCalledWith(['cred-new']);
      expect(auth.forceLogout).not.toHaveBeenCalled();
    });

    it('goes to the access screen after removing the current key', async () => {
      await create();
      await page.remove(CURRENT);
      expect(lastAlert.message).toContain('passkeys.remove-current-message');

      await confirm()();

      expect(auth.forceLogout).toHaveBeenCalled();
    });

    it('keeps the dialog open and says so for last_passkey', async () => {
      api.deletePasskey.mockReturnValue(throwError(() => problem(409, 'last_passkey')));
      await create();
      await page.remove(OLD);

      expect(await confirm()()).toBe(false);

      expect(lastAlert.message).toBe('passkeys.errors.last');
      expect(page.passkeys()).toHaveLength(2);
    });

    it('shows the lock notice and removes nothing for passkey_locked', async () => {
      api.deletePasskey.mockReturnValue(throwError(() => problem(403, 'passkey_locked', { availableAt: '2026-12-25T12:00:00Z' })));
      await create();
      await page.remove(OLD);

      expect(await confirm()()).toBe(true);

      expect(alerts.create).toHaveBeenLastCalledWith(expect.objectContaining({
        header: 'passkey-lock.title-passkeys',
        message: 'passkey-lock.message:{"date":"25/12/2026"}',
      }));
      expect(page.passkeys()).toHaveLength(2);
      expect(auth.signalAcceptedPasskeys).not.toHaveBeenCalled();
    });

    it('says the removal failed for any other error', async () => {
      api.deletePasskey.mockReturnValue(throwError(() => problem(404, 'not_found')));
      await create();
      await page.remove(OLD);

      expect(await confirm()()).toBe(false);

      expect(lastAlert.message).toBe('passkeys.errors.failed');
    });
  });
});
