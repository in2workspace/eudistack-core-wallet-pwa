import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Component } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AbandonedPresentationService } from './abandoned-presentation.service';

@Component({ template: '' })
class DummyPageComponent {}

describe('AbandonedPresentationService', () => {
  const selectionUrl = '/tabs/vc-selector?executionResponse=%7B%22nonce%22:%22n1%22%7D';

  let router: Router;
  let location: Location;
  let getEntriesByType: jest.Mock;

  const goTo = (url: string) => {
    void router.navigateByUrl(url);
    tick();
  };

  const createService = () => TestBed.inject(AbandonedPresentationService);

  beforeEach(() => {
    getEntriesByType = jest.fn().mockReturnValue([]);
    Object.defineProperty(performance, 'getEntriesByType', { configurable: true, value: getEntriesByType });

    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: DummyPageComponent },
          { path: 'tabs/scan', component: DummyPageComponent },
          { path: 'tabs/credentials', component: DummyPageComponent },
          { path: 'tabs/vc-selector', component: DummyPageComponent },
        ]),
        provideLocationMocks(),
      ],
    });
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
  });

  it('WasAbandoned_BackFromTheSelection_ReturnsTrue', fakeAsync(() => {
    // Arrange
    router.initialNavigation();
    const service = createService();
    goTo('/tabs/scan');
    goTo(selectionUrl);

    // Act
    location.back();
    tick();

    // Assert
    expect(service.wasAbandoned(selectionUrl)).toBe(true);
  }));

  it('WasAbandoned_SelectionLeftByCode_ReturnsFalse', fakeAsync(() => {
    // Arrange
    router.initialNavigation();
    const service = createService();
    goTo(selectionUrl);

    // Act
    goTo('/tabs/scan');

    // Assert
    expect(service.wasAbandoned(selectionUrl)).toBe(false);
  }));

  it('WasAbandoned_BackIntoTheSelectionFromAnotherTab_ReturnsFalse', fakeAsync(() => {
    // Arrange
    router.initialNavigation();
    const service = createService();
    goTo(selectionUrl);
    goTo('/tabs/scan');

    // Act
    location.back();
    tick();

    // Assert
    expect(service.wasAbandoned(selectionUrl)).toBe(false);
  }));

  it('WasAbandoned_SelectionLoadedFromHistory_ReturnsTrue', () => {
    // Arrange
    getEntriesByType.mockReturnValue([{ type: 'back_forward', name: `http://localhost/wallet${selectionUrl}` }]);

    // Act
    const service = createService();

    // Assert
    expect(service.wasAbandoned(selectionUrl)).toBe(true);
  });

  it('WasAbandoned_SelectionReloaded_ReturnsFalse', () => {
    // Arrange
    getEntriesByType.mockReturnValue([{ type: 'reload', name: `http://localhost/wallet${selectionUrl}` }]);

    // Act
    const service = createService();

    // Assert
    expect(service.wasAbandoned(selectionUrl)).toBe(false);
  });
});
