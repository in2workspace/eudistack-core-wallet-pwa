import { Injectable, signal } from '@angular/core';

/**
 * Lets a page inside the tabs shell hide the bottom tab bar while it is shown
 * (for example the presentation request, which is a request and not a list).
 */
@Injectable({ providedIn: 'root' })
export class TabBarVisibilityService {
  public readonly hidden = signal(false);

  public hide(): void {
    this.hidden.set(true);
  }

  public show(): void {
    this.hidden.set(false);
  }
}
