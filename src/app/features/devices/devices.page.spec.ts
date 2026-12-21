import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EventEmitter, NO_ERRORS_SCHEMA } from '@angular/core';
import { Router } from '@angular/router';
import { ModalController, PopoverController } from '@ionic/angular';
import { LangChangeEvent, TranslateModule, TranslateService } from '@ngx-translate/core';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { DEVICE_LIST_TIMEOUT_MS, DevicesPage } from './devices.page';
import { ConfirmModalComponent } from 'src/app/shared/components/confirm-modal/confirm-modal.component';
import { DeviceMenuComponent } from './device-menu/device-menu.component';
import { RenameDeviceModalComponent } from './rename-device-modal/rename-device-modal.component';
import { RemoteAuthService } from 'src/app/core/services/auth.service';
import { WalletInstance, WalletInstanceService } from 'src/app/core/services/wallet-instance.service';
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

function device(overrides: Partial<WalletInstance>): WalletInstance {
  return {
    id: 'wi', displayName: 'Device', deviceType: 'desktop', createdAt: '2026-07-01T10:00:00Z',
    lastUsedAt: null, current: false, ...overrides,
  };
}

const CURRENT = device({ id: 'wi-1', displayName: 'iPhone · App instalada', deviceType: 'mobile', current: true,
  createdAt: '2026-10-12T10:00:00Z', lastUsedAt: '2026-10-30T10:00:00Z' });
const MAC = device({ id: 'wi-2', displayName: 'Mac · Chrome', createdAt: '2026-09-03T10:00:00Z',
  lastUsedAt: '2026-10-27T10:00:00Z' });
const WINDOWS = device({ id: 'wi-3', displayName: 'Windows · Edge', createdAt: '2026-07-01T10:00:00Z',
  lastUsedAt: '2026-07-02T10:00:00Z' });

describe('DevicesPage (EUD-15 "Dispositivos")', () => {
  let fixture: ComponentFixture<DevicesPage>;
  let page: DevicesPage;
  let instances: { list: jest.Mock; rename: jest.Mock; revoke: jest.Mock; forget: jest.Mock };
  let auth: { accountId: jest.Mock; forceLogout: jest.Mock };
  let modals: { create: jest.Mock };
  let popovers: { create: jest.Mock };
  /** Options of the last modal, and the role it is dismissed with (after running its work, as the modal does). */
  let lastModal: { component: unknown; componentProps: Record<string, unknown>; cssClass?: string } | undefined;
  let modalOutcome: 'confirm' | 'cancel';
  let popoverRole: string | undefined;

  async function create(mode: 'server' | 'browser' = 'server'): Promise<void> {
    // IonicModule provides its controllers on the component: they are replaced there.
    TestBed.overrideComponent(DevicesPage, {
      add: {
        providers: [
          { provide: ModalController, useValue: modals },
          { provide: PopoverController, useValue: popovers },
        ],
      },
    });
    await TestBed.configureTestingModule({
      schemas: [NO_ERRORS_SCHEMA],
      imports: [DevicesPage, TranslateModule.forRoot()],
      providers: [
        { provide: TranslateService, useValue: translate },
        { provide: WalletInstanceService, useValue: instances },
        { provide: RemoteAuthService, useValue: auth },
        { provide: ModalController, useValue: modals },
        { provide: PopoverController, useValue: popovers },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: WalletDiscoveryService, useValue: { mode: () => mode } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DevicesPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  }

  function text(): string {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  /**
   * The modal runs its work as the real one does: confirm runs `action` (revoke) or `save` (rename) and closes with
   * `confirm` when it ends; when it fails it stays open, so it is never dismissed while the test runs.
   */
  function fakeModal(options: { component: unknown; componentProps: Record<string, unknown>; cssClass?: string }) {
    lastModal = options;
    let dismissed: Promise<{ role: string }>;
    return {
      present: jest.fn(async () => {
        dismissed = (async () => {
          if (modalOutcome === 'cancel') return { role: 'cancel' };
          const props = options.componentProps;
          const work = (props['action'] as (() => Promise<void>) | undefined)
            ?? (props['save'] ? () => (props['save'] as (n: string) => Promise<void>)(String(props['nameToSave'] ?? '')) : undefined);
          try {
            await work?.();
            return { role: 'confirm' };
          } catch {
            return { role: 'failed-and-still-open' };
          }
        })();
      }),
      onDidDismiss: jest.fn(() => dismissed),
    };
  }

  beforeEach(() => {
    instances = {
      list: jest.fn().mockReturnValue(of([WINDOWS, MAC, CURRENT])),
      rename: jest.fn(),
      revoke: jest.fn().mockReturnValue(of(undefined)),
      forget: jest.fn().mockResolvedValue(undefined),
    };
    auth = { accountId: jest.fn().mockReturnValue('sub-1'), forceLogout: jest.fn() };
    lastModal = undefined;
    modalOutcome = 'confirm';
    popoverRole = undefined;
    modals = { create: jest.fn().mockImplementation(async options => fakeModal(options)) };
    popovers = {
      create: jest.fn().mockImplementation(async () => ({
        present: jest.fn(),
        onDidDismiss: jest.fn(async () => ({ role: popoverRole })),
      })),
    };
  });

  afterEach(() => TestBed.resetTestingModule());

  it('lists the devices with the current one first and marked with text, then by last use (AC-11)', async () => {
    await create();

    expect(page.sortedDevices().map(d => d.id)).toEqual(['wi-1', 'wi-2', 'wi-3']);
    const content = text();
    expect(content).toContain('iPhone · App instalada');
    expect(content).toContain('devices.this-device');
    expect(content).toContain('devices.now');
    expect(content).toContain('03/09/2026');
    expect(content).toContain('27/10/2026');
  });

  it('shows the load error with Retry, and retries', async () => {
    instances.list.mockReturnValueOnce(throwError(() => new Error('down')));
    await create();

    expect(page.error()).toBe(true);
    expect(text()).toContain('devices.load-error');

    page.load();

    expect(page.error()).toBe(false);
    expect(page.devices().length).toBe(3);
  });

  it('gives up loading after the timeout', async () => {
    jest.useFakeTimers();
    instances.list.mockReturnValue(NEVER);
    await create();

    jest.advanceTimersByTime(DEVICE_LIST_TIMEOUT_MS + 1);

    expect(page.error()).toBe(true);
    jest.useRealTimers();
  });

  it('is not available in browser mode', async () => {
    await create('browser');

    expect(page.unavailable()).toBe(true);
    expect(instances.list).not.toHaveBeenCalled();
  });

  it('goes back to Ajustes with Volver (wireframe "Dispositivos")', async () => {
    await create();

    page.backToSettings();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/tabs/settings']);
  });

  describe('menu of a device (EUD-334 QA: the wallet menu look)', () => {
    it('opens Rename and Revoke as a popover with the look of the wallet menu, next to the [...] button', async () => {
      await create();
      const click = new MouseEvent('click');

      await page.openMenu(MAC, click);

      const options = popovers.create.mock.calls[0][0];
      expect(options.component).toBe(DeviceMenuComponent);
      expect(options.componentProps).toEqual({ deviceName: 'Mac · Chrome' });
      expect(options.cssClass).toBe('custom-popover');
      expect(options.event).toBe(click);
    });

    it('opens "Renombrar" or "Revocar" for the option chosen, and nothing when closed', async () => {
      await create();
      modalOutcome = 'cancel';

      popoverRole = 'rename';
      await page.openMenu(MAC);
      expect(lastModal?.component).toBe(RenameDeviceModalComponent);

      popoverRole = 'revoke';
      await page.openMenu(MAC);
      expect(lastModal?.component).toBe(ConfirmModalComponent);

      modals.create.mockClear();
      popoverRole = 'backdrop';
      await page.openMenu(MAC);
      expect(modals.create).not.toHaveBeenCalled();
    });
  });

  describe('rename (FR-12, AC-13)', () => {
    it('opens the wallet modal with the current name', async () => {
      await create();
      modalOutcome = 'cancel';

      await page.rename(MAC);

      expect(lastModal?.component).toBe(RenameDeviceModalComponent);
      expect(lastModal?.componentProps['currentName']).toBe('Mac · Chrome');
      expect(lastModal?.cssClass).toBe('confirm-modal');
      expect(instances.rename).not.toHaveBeenCalled();
    });

    it('saves a valid name and shows it in the list', async () => {
      instances.rename.mockReturnValue(of({ ...MAC, displayName: 'Portátil' }));
      await create();
      modals.create.mockImplementationOnce(async options =>
        fakeModal({ ...options, componentProps: { ...options.componentProps, nameToSave: 'Portátil' } }));

      await page.rename(MAC);

      expect(instances.rename).toHaveBeenCalledWith('wi-2', 'Portátil');
      expect(text()).toContain('Portátil');
    });

    it('lets the modal show the failure: the save rejects and the list does not change', async () => {
      instances.rename.mockReturnValue(throwError(() => new Error('down')));
      await create();
      await page.rename(MAC);

      const save = lastModal?.componentProps['save'] as (name: string) => Promise<void>;
      await expect(save('Portátil')).rejects.toThrow('down');
      expect(page.devices().find(d => d.id === 'wi-2')?.displayName).toBe('Mac · Chrome');
    });
  });

  describe('revoke (FR-13 to FR-17, AC-14, AC-15)', () => {
    it('confirms another device in the wallet confirm modal and removes it from the list', async () => {
      await create();
      await page.revoke(MAC);

      const props = lastModal?.componentProps ?? {};
      expect(lastModal?.component).toBe(ConfirmModalComponent);
      expect(lastModal?.cssClass).toBe('confirm-modal');
      expect(props).toEqual(expect.objectContaining({
        titleKey: 'devices.revoke-header',
        titleParams: { name: 'Mac · Chrome' },
        descriptionKey: 'devices.revoke-message',
        actionKey: 'devices.revoke-confirm',
        actionVariant: 'danger',
        busyKey: 'devices.revoking',
        errorKey: 'devices.revoke-failed',
      }));
      expect(instances.revoke).toHaveBeenCalledWith('wi-2');
      expect(page.devices().map(d => d.id)).not.toContain('wi-2');
      expect(auth.forceLogout).not.toHaveBeenCalled();
    });

    it('warns that the current device ends the session, then forgets it and goes to the access screen', async () => {
      await create();
      await page.revoke(CURRENT);

      expect(lastModal?.componentProps).toEqual(expect.objectContaining({
        titleKey: 'devices.revoke-current-header',
        descriptionKey: 'devices.revoke-current-message',
        actionKey: 'devices.revoke-current-confirm',
      }));
      expect(instances.forget).toHaveBeenCalledWith('sub-1');
      expect(auth.forceLogout).toHaveBeenCalled();
    });

    it('does nothing when cancelled', async () => {
      await create();
      modalOutcome = 'cancel';

      await page.revoke(MAC);

      expect(instances.revoke).not.toHaveBeenCalled();
      expect(page.devices().map(d => d.id)).toContain('wi-2');
    });

    describe('dialog closed by going back while the revocation runs (EUD-415)', () => {
      let finish: () => void;
      let fail: (error: Error) => void;

      const revokeAndGoBack = async (device: typeof MAC) => {
        const pending = new Subject<void>();
        finish = () => { pending.next(); pending.complete(); };
        fail = error => pending.error(error);
        instances.revoke.mockReturnValue(pending);
        await create();
        jest.spyOn(TestBed.inject(ModalController), 'create').mockImplementation(async options => ({
          present: jest.fn(async () => {
            void (options!.componentProps!['action'] as () => Promise<void>)().catch(() => undefined);
          }),
          onDidDismiss: jest.fn(async () => ({ role: 'cancel' })),
        }) as unknown as HTMLIonModalElement);
        return page.revoke(device);
      };

      it('Revoke_BackBeforeItEnds_RemovesTheDeviceWhenItEnds', async () => {
        // Arrange
        const running = revokeAndGoBack(MAC);
        await new Promise(resolve => setTimeout(resolve));

        // Act
        finish();
        await running;

        // Assert
        expect(page.devices().map(d => d.id)).not.toContain('wi-2');
      });

      it('Revoke_BackBeforeRevokingTheCurrentDevice_StillLogsOutWhenItEnds', async () => {
        // Arrange
        const running = revokeAndGoBack(CURRENT);
        await new Promise(resolve => setTimeout(resolve));

        // Act
        finish();
        await running;

        // Assert
        expect(auth.forceLogout).toHaveBeenCalled();
      });

      it('Revoke_BackAndThenTheCallFails_KeepsTheDevice', async () => {
        // Arrange
        const running = revokeAndGoBack(MAC);
        await new Promise(resolve => setTimeout(resolve));

        // Act
        fail(new Error('down'));
        await running;

        // Assert
        expect(page.devices().map(d => d.id)).toContain('wi-2');
      });
    });

    it('keeps the dialog open when the revocation fails and never logs out', async () => {
      instances.revoke.mockReturnValue(throwError(() => new Error('down')));
      await create();
      await page.revoke(CURRENT);

      expect(auth.forceLogout).not.toHaveBeenCalled();
      expect(instances.forget).not.toHaveBeenCalled();
      expect(page.devices().map(d => d.id)).toContain('wi-1');
    });
  });
});
