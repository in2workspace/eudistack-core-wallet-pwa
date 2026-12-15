import { TestBed } from '@angular/core/testing';
import { PasskeyPrfOnboardingService } from './passkey-prf-onboarding.service';

describe('PasskeyPrfOnboardingService', () => {
  let service: PasskeyPrfOnboardingService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [PasskeyPrfOnboardingService] });
    service = TestBed.inject(PasskeyPrfOnboardingService);
  });

  afterEach(() => localStorage.clear());

  it('is not due when no passkey was created on this browser (sign-in)', () => {
    expect(service.isAccepted()).toBe(true);
  });

  it('is due after a passkey is created, also for another tab', () => {
    service.requireNotice();
    expect(service.isAccepted()).toBe(false);
    expect(new PasskeyPrfOnboardingService().isAccepted()).toBe(false);
  });

  it('is not due again once accepted', () => {
    service.requireNotice();
    service.markAccepted();
    expect(service.isAccepted()).toBe(true);
  });

  it('is due again when another passkey is created', () => {
    service.requireNotice();
    service.markAccepted();
    service.requireNotice();
    expect(service.isAccepted()).toBe(false);
  });
});
