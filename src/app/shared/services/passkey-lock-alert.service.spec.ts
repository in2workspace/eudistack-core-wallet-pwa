import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { AlertController } from '@ionic/angular';
import { TranslateService } from '@ngx-translate/core';
import { PasskeyLockAlertService } from './passkey-lock-alert.service';

describe('PasskeyLockAlertService', () => {
  let service: PasskeyLockAlertService;
  let present: jest.Mock;
  let create: jest.Mock;

  const locked = (body: Record<string, unknown> = {}) =>
    new HttpErrorResponse({ status: 403, error: { type: 'passkey_locked', status: 403, ...body } });

  beforeEach(() => {
    present = jest.fn().mockResolvedValue(undefined);
    create = jest.fn().mockResolvedValue({ present });
    TestBed.configureTestingModule({
      providers: [
        { provide: AlertController, useValue: { create } },
        { provide: TranslateService, useValue: { instant: (key: string, params?: object) => (params ? `${key}:${JSON.stringify(params)}` : key) } },
      ],
    });
    service = TestBed.inject(PasskeyLockAlertService);
  });

  it('shows the notice with the date of availableAt', async () => {
    const shown = await service.showIfLocked(locked({ availableAt: '2026-12-25T12:00:00Z' }), 'passkeys');

    expect(shown).toBe(true);
    expect(present).toHaveBeenCalled();
    expect(create.mock.calls[0][0]).toMatchObject({
      header: 'passkey-lock.title-passkeys',
      message: 'passkey-lock.message:{"date":"25/12/2026"}',
      buttons: [{ text: 'passkey-lock.ok' }],
    });
  });

  it.each(['devices', 'emails'] as const)('adapts the title to what was tried: %s', async action => {
    await service.showIfLocked(locked({ availableAt: '2026-12-25T12:00:00Z' }), action);

    expect(create.mock.calls[0][0].header).toBe(`passkey-lock.title-${action}`);
  });

  it('shows a message without date when availableAt is missing', async () => {
    await service.showIfLocked(locked(), 'passkeys');

    expect(create.mock.calls[0][0].message).toBe('passkey-lock.message-no-date');
  });

  it('shows nothing for another error', async () => {
    const shown = await service.showIfLocked(new HttpErrorResponse({ status: 409, error: { type: 'last_passkey' } }), 'passkeys');

    expect(shown).toBe(false);
    expect(create).not.toHaveBeenCalled();
  });
});
