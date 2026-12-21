import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { ActionSheetController, AlertController, ModalController, PopoverController } from '@ionic/angular';
import { filter } from 'rxjs';

/** Dismiss role of a closing by the browser's back or forward button: the same as pressing Cancel. */
export const BACK_DISMISS_ROLE = 'cancel';

const BACK_DISMISS_DATA = { reason: 'back' } as const;

/** True when an overlay was closed by the browser's back or forward button instead of by its own buttons. */
export function isDismissedByBack(data: unknown): boolean {
  return (data as typeof BACK_DISMISS_DATA | null | undefined)?.reason === BACK_DISMISS_DATA.reason;
}

interface DismissibleOverlay {
  overlayIndex: number;
  dismiss(data?: unknown, role?: string): Promise<boolean>;
}

/**
 * Ionic overlays live outside the page that opens them and survive a navigation, so a dialog left open
 * would keep working on another screen. Going back or forward with the browser closes the one on top, like
 * its Cancel button. Navigations made by the app itself do not close anything: an error alert often opens
 * right before the app navigates away.
 */
@Injectable({ providedIn: 'root' })
export class OverlayBackDismissService {
  private readonly router = inject(Router);
  private readonly controllers: ReadonlyArray<{ getTop(): Promise<DismissibleOverlay | undefined> }> = [
    inject(ModalController),
    inject(AlertController),
    inject(PopoverController),
    inject(ActionSheetController),
  ];

  public constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationStart =>
          event instanceof NavigationStart && event.navigationTrigger === 'popstate'),
        takeUntilDestroyed()
      )
      .subscribe(() => void this.dismissTopOverlay());
  }

  private async dismissTopOverlay(): Promise<void> {
    const tops = await Promise.all(this.controllers.map(controller => controller.getTop()));
    const top = tops
      .filter((overlay): overlay is DismissibleOverlay => overlay !== undefined)
      .reduce<DismissibleOverlay | undefined>(
        (highest, overlay) => (highest === undefined || overlay.overlayIndex > highest.overlayIndex ? overlay : highest),
        undefined
      );
    await top?.dismiss(BACK_DISMISS_DATA, BACK_DISMISS_ROLE).catch(() => undefined);
  }
}
