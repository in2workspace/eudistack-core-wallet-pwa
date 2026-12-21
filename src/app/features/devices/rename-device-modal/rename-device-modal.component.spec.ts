import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IonicModule, ModalController } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';
import { RenameDeviceModalComponent } from './rename-device-modal.component';

const modalCtrlMock = { dismiss: jest.fn().mockResolvedValue(true) };

async function createFixture(
  currentName: string,
  save: (name: string) => Promise<void> = jest.fn().mockResolvedValue(undefined),
): Promise<ComponentFixture<RenameDeviceModalComponent>> {
  TestBed.overrideComponent(RenameDeviceModalComponent, {
    add: { providers: [{ provide: ModalController, useValue: modalCtrlMock }] },
  });
  await TestBed.configureTestingModule({
    imports: [RenameDeviceModalComponent, IonicModule.forRoot(), TranslateModule.forRoot()],
  }).compileComponents();
  const fixture = TestBed.createComponent(RenameDeviceModalComponent);
  fixture.componentInstance.currentName = currentName;
  fixture.componentInstance.save = save;
  fixture.detectChanges();
  return fixture;
}

function field(fixture: ComponentFixture<RenameDeviceModalComponent>): HTMLInputElement {
  return fixture.nativeElement.querySelector('#rename-device-name');
}

function saveButton(fixture: ComponentFixture<RenameDeviceModalComponent>): HTMLButtonElement {
  return fixture.nativeElement.querySelector('#devices-rename-save');
}

function counter(fixture: ComponentFixture<RenameDeviceModalComponent>): string {
  return (fixture.nativeElement.querySelector('#rename-device-counter') as HTMLElement).textContent?.trim() ?? '';
}

function type(fixture: ComponentFixture<RenameDeviceModalComponent>, value: string): void {
  const input = field(fixture);
  input.value = value;
  input.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

describe('RenameDeviceModalComponent ("Renombrar dispositivo", FR-12, EUD-334 QA)', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => TestBed.resetTestingModule());

  it('opens with the current name, its counter and Guardar enabled (wireframe)', async () => {
    const fixture = await createFixture('Mac · Chrome');

    expect(field(fixture).value).toBe('Mac · Chrome');
    expect(counter(fixture)).toBe('12/50');
    expect(saveButton(fixture).disabled).toBe(false);
  });

  it('updates the counter as the user types and disables Guardar for an empty name or one with hidden characters', async () => {
    const fixture = await createFixture('Mac');

    type(fixture, '   ');
    expect(counter(fixture)).toBe('0/50');
    expect(saveButton(fixture).disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('devices.rename-invalid');

    type(fixture, 'Mac‮iruf');
    expect(saveButton(fixture).disabled).toBe(true);

    type(fixture, 'Portátil');
    expect(saveButton(fixture).disabled).toBe(false);
  });

  it('never holds more than 50 characters: what is typed or pasted beyond them is dropped', async () => {
    const fixture = await createFixture('Mac');

    type(fixture, 'x'.repeat(72));

    expect(field(fixture).value).toBe('x'.repeat(50));
    expect(counter(fixture)).toBe('50/50');
    expect(saveButton(fixture).disabled).toBe(false);
  });

  it('cuts by characters as the user sees them: no maxlength in UTF-16 units, an emoji is never split', async () => {
    const fixture = await createFixture('Mac');
    expect(field(fixture).hasAttribute('maxlength')).toBe(false);

    type(fixture, '📱'.repeat(51));

    expect(field(fixture).value).toBe('📱'.repeat(50));
    expect(counter(fixture)).toBe('50/50');
  });

  it('saves the name trimmed and closes with confirm', async () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const fixture = await createFixture('Mac', save);
    type(fixture, '  Portátil ');

    await fixture.componentInstance.onSave();

    expect(save).toHaveBeenCalledWith('Portátil');
    expect(modalCtrlMock.dismiss).toHaveBeenCalledWith(null, 'confirm');
  });

  it('stays open with a message when the name cannot be saved, and lets the user try again', async () => {
    const save = jest.fn().mockRejectedValue(new Error('down'));
    const fixture = await createFixture('Mac', save);

    await fixture.componentInstance.onSave();
    fixture.detectChanges();

    expect(modalCtrlMock.dismiss).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role=alert]')?.textContent).toContain('devices.rename-failed');
    expect(saveButton(fixture).disabled).toBe(false);
  });

  it('disables everything while saving and ignores a second tap', async () => {
    let finish: () => void = () => undefined;
    const save = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const fixture = await createFixture('Mac', save);

    const first = fixture.componentInstance.onSave();
    fixture.detectChanges();
    expect(saveButton(fixture).disabled).toBe(true);
    expect(field(fixture).disabled).toBe(true);
    fixture.componentInstance.onCancel();
    await fixture.componentInstance.onSave();
    expect(save).toHaveBeenCalledTimes(1);
    expect(modalCtrlMock.dismiss).not.toHaveBeenCalled();

    finish();
    await first;
    expect(modalCtrlMock.dismiss).toHaveBeenCalledWith(null, 'confirm');
  });

  it('OnSave_ModalClosedWhileSaving_DoesNotDismissWhateverIsOnTop', async () => {
    // Arrange
    let finish: () => void = () => undefined;
    const fixture = await createFixture('Mac', () => new Promise<void>(resolve => { finish = resolve; }));
    const saving = fixture.componentInstance.onSave();

    // Act
    fixture.destroy();
    finish();
    await saving;

    // Assert
    expect(modalCtrlMock.dismiss).not.toHaveBeenCalled();
  });

  it('closes with cancel', async () => {
    const fixture = await createFixture('Mac');

    fixture.componentInstance.onCancel();

    expect(modalCtrlMock.dismiss).toHaveBeenCalledWith(null, 'cancel');
  });
});
