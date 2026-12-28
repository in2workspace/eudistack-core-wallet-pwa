import { TestBed } from '@angular/core/testing';
import { IonicModule, PopoverController } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';
import { DeviceMenuComponent } from './device-menu.component';

describe('DeviceMenuComponent (menu of a device, EUD-334 QA)', () => {
  const popoverCtrl = { dismiss: jest.fn().mockResolvedValue(true) };

  beforeEach(async () => {
    jest.clearAllMocks();
    TestBed.overrideComponent(DeviceMenuComponent, {
      add: { providers: [{ provide: PopoverController, useValue: popoverCtrl }] },
    });
    await TestBed.configureTestingModule({
      imports: [DeviceMenuComponent, IonicModule.forRoot(), TranslateModule.forRoot()],
    }).compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('shows the device name and Renombrar and Revocar, and closes with the option chosen', () => {
    const fixture = TestBed.createComponent(DeviceMenuComponent);
    fixture.componentInstance.deviceName = 'Mac · Chrome';
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.device-menu__name')?.textContent).toBe('Mac · Chrome');
    expect(element.textContent).toContain('devices.rename');
    expect(element.textContent).toContain('devices.revoke');

    (element.querySelector('.device-menu__revoke') as HTMLElement).click();
    expect(popoverCtrl.dismiss).toHaveBeenCalledWith(null, 'revoke');

    (element.querySelector('.device-menu__rename') as HTMLElement).click();
    expect(popoverCtrl.dismiss).toHaveBeenCalledWith(null, 'rename');
  });
});
