import { Injectable } from '@angular/core';

/** Navigates the whole tab out of the app (a plain page load, not the Angular router). */
@Injectable({ providedIn: 'root' })
export class BrowserNavigationService {
  public follow(url: string): void {
    window.location.assign(url);
  }
}
