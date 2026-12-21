import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';

export const SELECTION_PATH = '/tabs/vc-selector';

/**
 * Remembers the presentation requests the holder walked away from with the browser,
 * so that going forward again does not bring their selection screen back.
 */
@Injectable({ providedIn: 'root' })
export class AbandonedPresentationService {
  private readonly router = inject(Router);
  private readonly abandonedRequests = new Set<string>();

  public constructor() {
    this.rememberRequestLoadedFromHistory();
    this.router.events.pipe(
      filter((event): event is NavigationStart =>
        event instanceof NavigationStart && event.navigationTrigger === 'popstate'),
      takeUntilDestroyed(),
    ).subscribe((event) => {
      // The router still holds the URL being left.
      if (event.url !== this.router.url) this.abandon(this.router.url);
    });
  }

  public wasAbandoned(url: string): boolean {
    const request = this.readRequest(url);
    return request !== null && this.abandonedRequests.has(request);
  }

  // A document loaded by going back or forward starts with an empty memory.
  private rememberRequestLoadedFromHistory(): void {
    const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    if (entry?.type === 'back_forward') this.abandon(entry.name);
  }

  private abandon(url: string): void {
    const request = this.readRequest(url);
    if (request !== null) this.abandonedRequests.add(request);
  }

  private readRequest(url: string): string | null {
    const { pathname, searchParams } = new URL(url, location.origin);
    return pathname.includes(SELECTION_PATH) ? searchParams.get('executionResponse') : null;
  }
}
