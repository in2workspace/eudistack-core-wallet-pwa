import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { DebugElement, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { MenuComponent } from './menu.component';
import { AlertController, IonicModule, PopoverController } from '@ionic/angular';
import { AuthService } from 'src/app/core/services/auth.service';
import { ActivatedRoute, NavigationEnd, NavigationStart, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { WalletDiscoveryService } from 'src/app/core/services/wallet-discovery.service';
import { AccountEmailsAvailability, AccountEmailsService } from 'src/app/core/services/account-emails.service';
import { WalletDiscoverySnapshot } from 'src/app/core/models/wallet-discovery.model';

describe('MenuComponent', () => {
  let component: MenuComponent;
  let fixture: ComponentFixture<MenuComponent>;
  let popoverController = 
    {
      dismiss: jest.fn(() => Promise.resolve())
    }

  const mockAuthService = {
    logout: jest.fn(() => of(undefined)),
    getName$: jest.fn(() => of('isabella.rossellini@eng.it')),
  };
  const mockRouter = {
    navigate: jest.fn(),
    navigateByUrl: jest.fn(),
    createUrlTree: jest.fn((commands: unknown[]) => commands),
    serializeUrl: jest.fn((tree: unknown) => String(tree)),
    events: new Subject<unknown>(),
  };

  const mockAlertController = { create: jest.fn() };

  const emailsAvailability = signal<AccountEmailsAvailability>('available');
  const mockAccountEmails = { availability: emailsAvailability.asReadonly(), list: jest.fn(() => of([])) };

  const discoverySnapshot = signal<WalletDiscoverySnapshot | null>(null);
  const mockDiscovery = { snapshot: () => discoverySnapshot };

  const setSnapshot = (snapshot: WalletDiscoverySnapshot | null): void => {
    discoverySnapshot.set(snapshot);
    fixture.detectChanges();
  };

  const menuItemByLabel = (key: string): DebugElement | undefined =>
    fixture.debugElement
      .queryAll(By.css('ion-item'))
      .find(item => item.nativeElement.textContent.trim() === key);

  beforeEach(async () => {
    jest.clearAllMocks();
    discoverySnapshot.set(null);
    emailsAvailability.set('available');

    await TestBed.configureTestingModule({
      imports: [MenuComponent, IonicModule.forRoot(), TranslateModule.forRoot() ],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: {} },
        { provide: WalletDiscoveryService, useValue: mockDiscovery },
        { provide: AlertController, useValue: mockAlertController },
        { provide: AccountEmailsService, useValue: mockAccountEmails },
      ],
    })
    .overrideProvider(PopoverController, { useValue: popoverController })
    .compileComponents();

    fixture = TestBed.createComponent(MenuComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  describe('connected devices entry (fail open towards showing it)', () => {
    const snapshotOf = (
      mode: 'browser' | 'server',
      source: 'discovery' | 'fallback'
    ): WalletDiscoverySnapshot => ({ mode, source, keyManager: null, onboardingMode: 'open', signupUrl: null, resolvedAt: 0 });

    it('hides the entry only when discovery positively reports browser mode', () => {
      setSnapshot(snapshotOf('browser', 'discovery'));

      expect(menuItemByLabel('menu.connected-devices')).toBeFalsy();
    });

    it('shows the entry for a server-mode tenant', () => {
      setSnapshot(snapshotOf('server', 'discovery'));

      expect(menuItemByLabel('menu.connected-devices')).toBeTruthy();
    });

    it('shows the entry when the mode was guessed by fallback, never hiding it from a server tenant on a failed probe', () => {
      setSnapshot({ ...snapshotOf('browser', 'fallback'), fallbackReason: 'timeout' });

      expect(menuItemByLabel('menu.connected-devices')).toBeTruthy();
    });

    it('shows the entry while discovery has not resolved yet', () => {
      setSnapshot(null);

      expect(menuItemByLabel('menu.connected-devices')).toBeTruthy();
    });
  });

  describe('"Mis correos" entry', () => {
    it('is hidden when the service answered 404 to the list (an older service)', () => {
      emailsAvailability.set('unavailable');
      fixture.detectChanges();

      expect(menuItemByLabel('menu.emails')).toBeFalsy();
      expect(menuItemByLabel('menu.passkeys')).toBeTruthy();
    });

    it('asks the service once whether it has the emails while that is unknown', () => {
      mockAccountEmails.list.mockClear();
      emailsAvailability.set('unknown');

      TestBed.createComponent(MenuComponent);

      expect(mockAccountEmails.list).toHaveBeenCalledTimes(1);
    });

    it('does not ask again once the service answered', () => {
      mockAccountEmails.list.mockClear();

      TestBed.createComponent(MenuComponent);

      expect(mockAccountEmails.list).not.toHaveBeenCalled();
    });
  });

  describe('navigation items', () => {
    const navigationItems = [
      { label: 'menu.activity', route: '/tabs/activity' },
      { label: 'menu.settings', route: '/tabs/settings' },
      { label: 'menu.connected-devices', route: '/tabs/devices' },
      { label: 'menu.passkeys', route: '/tabs/passkeys' },
      { label: 'menu.emails', route: '/tabs/emails' },
    ];

    it.each(navigationItems)('should render the $label entry', ({ label }) => {
      expect(menuItemByLabel(label)).toBeTruthy();
    });

    it.each(navigationItems)('should navigate to $route when $label is clicked', ({ label, route }) => {
      menuItemByLabel(label)!.nativeElement.click();

      expect(mockRouter.createUrlTree).toHaveBeenCalledWith([route], expect.any(Object));
      expect(mockRouter.navigateByUrl).toHaveBeenCalledTimes(1);
    });

    it('should not navigate on load', () => {
      expect(mockRouter.navigateByUrl).not.toHaveBeenCalled();
    });
  });

  describe('closing the menu on navigation', () => {
    it('should not dismiss the popover while no navigation happens', () => {
      expect(popoverController.dismiss).not.toHaveBeenCalled();
    });

    it.each(['/tabs/activity', '/tabs/devices', '/tabs/settings', '/tabs/about'])(
      'should dismiss the popover when navigation to %s starts',
      (url) => {
        mockRouter.events.next(new NavigationStart(1, url));

        expect(popoverController.dismiss).toHaveBeenCalledTimes(1);
      }
    );

    it('should ignore router events other than NavigationStart', () => {
      mockRouter.events.next(new NavigationEnd(1, '/tabs/home', '/tabs/home'));

      expect(popoverController.dismiss).not.toHaveBeenCalled();
    });

    it('should handle the rejected dismiss when the popover is already closed', async () => {
      const rejectedDismiss = Promise.reject('overlay does not exist');
      const catchSpy = jest.spyOn(rejectedDismiss, 'catch');
      popoverController.dismiss.mockReturnValueOnce(rejectedDismiss);

      mockRouter.events.next(new NavigationStart(1, '/auth/login'));

      expect(catchSpy).toHaveBeenCalledTimes(1);
      await expect(catchSpy.mock.results[0].value).resolves.toBeUndefined();
    });

    it('should stop listening once the menu is destroyed', () => {
      fixture.destroy();

      mockRouter.events.next(new NavigationStart(1, '/tabs/settings'));

      expect(popoverController.dismiss).not.toHaveBeenCalled();
    });
  });

  describe('logoutOnKeydown', () => {
    it('should call logout on Enter key press', () => {
      const event = new KeyboardEvent('keydown', { key: 'Enter' });
      jest.spyOn(event, 'preventDefault');

      const logoutSpy = jest.spyOn(component, 'logout');

      component.logoutOnKeydown(event);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(logoutSpy).toHaveBeenCalled();
    });

    it('should call logout on Space key press', () => {
      const event = new KeyboardEvent('keydown', { key: ' ' });
      jest.spyOn(event, 'preventDefault');

      const logoutSpy = jest.spyOn(component, 'logout');

      component.logoutOnKeydown(event);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(logoutSpy).toHaveBeenCalled();
    });

    it('should not call logout on other key presses', () => {
      const event = new KeyboardEvent('keydown', { key: 'Escape' });
      jest.spyOn(event, 'preventDefault');

      const logoutSpy = jest.spyOn(component, 'logout');

      component.logoutOnKeydown(event);

      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(logoutSpy).not.toHaveBeenCalled();
    });
  });

  describe('logout confirmation (EUD-8, "Cerrar sesión")', () => {
    const snapshot = (mode: 'browser' | 'server'): WalletDiscoverySnapshot =>
      ({ mode, source: 'discovery', keyManager: null, onboardingMode: 'open', signupUrl: null, resolvedAt: 0 });
    let buttons: { role?: string; handler?: () => void }[];

    beforeEach(() => {
      buttons = [];
      mockAlertController.create.mockImplementation(async (options: { buttons: typeof buttons }) => {
        buttons = options.buttons;
        return { present: jest.fn().mockResolvedValue(undefined) };
      });
    });

    it('asks before ending the session in server mode', async () => {
      setSnapshot(snapshot('server'));

      component.logout();
      await Promise.resolve();

      expect(mockAlertController.create).toHaveBeenCalledWith(expect.objectContaining({ header: 'wallet-access.logout.title' }));
      expect(mockAuthService.logout).not.toHaveBeenCalled();
    });

    it('ends the session and goes to the access screen on confirm', async () => {
      setSnapshot(snapshot('server'));
      component.logout();
      await Promise.resolve();

      buttons.find(button => button.role === 'confirm')!.handler!();

      expect(mockAuthService.logout).toHaveBeenCalled();
      expect(mockRouter.navigateByUrl).toHaveBeenCalledWith('/auth/access');
    });

    it('keeps the session on cancel', async () => {
      setSnapshot(snapshot('server'));
      component.logout();
      await Promise.resolve();

      expect(buttons.find(button => button.role === 'cancel')?.handler).toBeUndefined();
      expect(mockAuthService.logout).not.toHaveBeenCalled();
    });

    it('closes straight away in browser mode, as before', () => {
      setSnapshot(snapshot('browser'));

      component.logout();

      expect(mockAlertController.create).not.toHaveBeenCalled();
      expect(mockAuthService.logout).toHaveBeenCalled();
      expect(mockRouter.navigateByUrl).toHaveBeenCalledWith('/auth/login');
    });
  });
});
