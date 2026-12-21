import { TestBed } from '@angular/core/testing';
import { NavigationStart, Router } from '@angular/router';
import { ActionSheetController, AlertController, ModalController, PopoverController } from '@ionic/angular';
import { Subject } from 'rxjs';
import {
  BACK_DISMISS_ROLE,
  isDismissedByBack,
  OverlayBackDismissService,
} from './overlay-back-dismiss.service';

const flushPromises = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

const overlayAt = (overlayIndex: number, dismissResult: Promise<boolean> = Promise.resolve(true)) => ({
  overlayIndex,
  dismiss: jest.fn().mockReturnValue(dismissResult),
});

describe('OverlayBackDismissService', () => {
  let routerEvents: Subject<NavigationStart>;
  let modalGetTop: jest.Mock;
  let alertGetTop: jest.Mock;
  let popoverGetTop: jest.Mock;
  let actionSheetGetTop: jest.Mock;

  beforeEach(() => {
    routerEvents = new Subject<NavigationStart>();
    modalGetTop = jest.fn().mockResolvedValue(undefined);
    alertGetTop = jest.fn().mockResolvedValue(undefined);
    popoverGetTop = jest.fn().mockResolvedValue(undefined);
    actionSheetGetTop = jest.fn().mockResolvedValue(undefined);

    TestBed.configureTestingModule({
      providers: [
        OverlayBackDismissService,
        { provide: Router, useValue: { events: routerEvents } },
        { provide: ModalController, useValue: { getTop: modalGetTop } },
        { provide: AlertController, useValue: { getTop: alertGetTop } },
        { provide: PopoverController, useValue: { getTop: popoverGetTop } },
        { provide: ActionSheetController, useValue: { getTop: actionSheetGetTop } },
      ],
    });

    TestBed.inject(OverlayBackDismissService);
  });

  const navigate = (trigger: 'imperative' | 'popstate' | 'hashchange'): void =>
    routerEvents.next(new NavigationStart(1, '/tabs/credentials', trigger));

  describe('browser navigation', () => {
    it('onPopstate_modalOpen_dismissesItWithTheCancelRoleAndTheBackReason', async () => {
      // Arrange
      const modal = overlayAt(1);
      modalGetTop.mockResolvedValue(modal);

      // Act
      navigate('popstate');
      await flushPromises();

      // Assert
      expect(modal.dismiss).toHaveBeenCalledTimes(1);
      expect(modal.dismiss).toHaveBeenCalledWith({ reason: 'back' }, BACK_DISMISS_ROLE);
      expect(BACK_DISMISS_ROLE).toBe('cancel');
    });

    it.each([
      ['alert', () => alertGetTop],
      ['popover', () => popoverGetTop],
      ['action sheet', () => actionSheetGetTop],
    ])('onPopstate_%sOpen_dismissesIt', async (_name, getTopOf) => {
      // Arrange
      const overlay = overlayAt(1);
      getTopOf().mockResolvedValue(overlay);

      // Act
      navigate('popstate');
      await flushPromises();

      // Assert
      expect(overlay.dismiss).toHaveBeenCalledWith({ reason: 'back' }, 'cancel');
    });

    it('onPopstate_alertOverModal_dismissesOnlyTheAlertOnTop', async () => {
      // Arrange
      const modal = overlayAt(1);
      const alert = overlayAt(2);
      modalGetTop.mockResolvedValue(modal);
      alertGetTop.mockResolvedValue(alert);

      // Act
      navigate('popstate');
      await flushPromises();

      // Assert
      expect(alert.dismiss).toHaveBeenCalledTimes(1);
      expect(modal.dismiss).not.toHaveBeenCalled();
    });

    it('onPopstate_secondPopstateAfterTheAlertClosed_dismissesTheModalBelow', async () => {
      // Arrange
      const modal = overlayAt(1);
      const alert = overlayAt(2);
      modalGetTop.mockResolvedValue(modal);
      alertGetTop.mockResolvedValueOnce(alert).mockResolvedValue(undefined);

      // Act
      navigate('popstate');
      await flushPromises();
      navigate('popstate');
      await flushPromises();

      // Assert
      expect(alert.dismiss).toHaveBeenCalledTimes(1);
      expect(modal.dismiss).toHaveBeenCalledTimes(1);
    });

    it('onPopstate_noOverlayOpen_doesNothingAndDoesNotFail', async () => {
      // Act
      navigate('popstate');
      await flushPromises();

      // Assert
      expect(modalGetTop).toHaveBeenCalledTimes(1);
    });

    it('onPopstate_dismissRejects_swallowsTheRejection', async () => {
      // Arrange
      const modal = overlayAt(1, Promise.reject(new Error('already closed')));
      modalGetTop.mockResolvedValue(modal);

      // Act
      navigate('popstate');

      // Assert
      await expect(flushPromises()).resolves.toBeUndefined();
      expect(modal.dismiss).toHaveBeenCalledTimes(1);
    });
  });

  describe('navigation made by the app', () => {
    it.each(['imperative', 'hashchange'] as const)(
      'onNavigationStart_%sTrigger_keepsTheOverlayOpen',
      async (trigger) => {
        // Arrange
        const alert = overlayAt(1);
        alertGetTop.mockResolvedValue(alert);

        // Act
        navigate(trigger);
        await flushPromises();

        // Assert
        expect(alertGetTop).not.toHaveBeenCalled();
        expect(alert.dismiss).not.toHaveBeenCalled();
      }
    );
  });

  describe('isDismissedByBack', () => {
    it('isDismissedByBack_backReason_returnsTrue', () => {
      expect(isDismissedByBack({ reason: 'back' })).toBe(true);
    });

    it.each([[null], [undefined], [{}], [{ reason: 'button' }], ['back']])(
      'isDismissedByBack_%p_returnsFalse',
      (data) => {
        expect(isDismissedByBack(data)).toBe(false);
      }
    );
  });
});
