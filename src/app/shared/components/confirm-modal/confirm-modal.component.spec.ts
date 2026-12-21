import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IonicModule, ModalController } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';
import { ConfirmModalComponent } from './confirm-modal.component';

const modalCtrlMock = { dismiss: jest.fn().mockResolvedValue(true) };

async function createFixture(props: Partial<ConfirmModalComponent> = {}): Promise<ComponentFixture<ConfirmModalComponent>> {
  TestBed.overrideComponent(ConfirmModalComponent, {
    add: { providers: [{ provide: ModalController, useValue: modalCtrlMock }] },
  });
  await TestBed.configureTestingModule({
    imports: [ConfirmModalComponent, IonicModule.forRoot(), TranslateModule.forRoot()],
  }).compileComponents();
  const fixture = TestBed.createComponent(ConfirmModalComponent);
  Object.assign(fixture.componentInstance, {
    titleKey: 'title', descriptionKey: 'description', cancelKey: 'cancel', actionKey: 'action', ...props,
  });
  fixture.detectChanges();
  return fixture;
}

function confirmButton(fixture: ComponentFixture<ConfirmModalComponent>): HTMLButtonElement {
  return fixture.nativeElement.querySelector('.modal-actions .btn-primary');
}

describe('ConfirmModalComponent', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => TestBed.resetTestingModule());

  it('closes with confirm right away when it has no action', async () => {
    const fixture = await createFixture();

    await fixture.componentInstance.onConfirm();

    expect(modalCtrlMock.dismiss).toHaveBeenCalledWith(null, 'confirm');
  });

  it('OnConfirm_ModalClosedWhileTheActionRuns_DoesNotDismissWhateverIsOnTop', async () => {
    // Arrange
    let finish: () => void = () => undefined;
    const fixture = await createFixture({ action: () => new Promise<void>(resolve => { finish = resolve; }) });
    const running = fixture.componentInstance.onConfirm();

    // Act
    fixture.destroy();
    finish();
    await running;

    // Assert
    expect(modalCtrlMock.dismiss).not.toHaveBeenCalled();
  });

  it('closes with cancel', async () => {
    const fixture = await createFixture();

    fixture.componentInstance.onCancel();

    expect(modalCtrlMock.dismiss).toHaveBeenCalledWith(null, 'cancel');
  });

  it('marks the danger variant on the button and the icon', async () => {
    const fixture = await createFixture({ actionVariant: 'danger' });
    const element = fixture.nativeElement as HTMLElement;

    expect(confirmButton(fixture).classList).toContain('btn-danger');
    expect(element.querySelector('.icon-wrapper--danger')).not.toBeNull();
  });

  it('shows the busy label with a wait indicator while the action runs, with every button disabled', async () => {
    let finish: () => void = () => undefined;
    const action = jest.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const fixture = await createFixture({ action, busyKey: 'busy' });

    const running = fixture.componentInstance.onConfirm();
    fixture.detectChanges();

    expect(confirmButton(fixture).disabled).toBe(true);
    expect(confirmButton(fixture).getAttribute('aria-busy')).toBe('true');
    expect(confirmButton(fixture).textContent).toContain('busy');
    expect(confirmButton(fixture).querySelector('ion-spinner')).not.toBeNull();
    expect((fixture.nativeElement.querySelector('.btn-outline') as HTMLButtonElement).disabled).toBe(true);
    fixture.componentInstance.onCancel();
    await fixture.componentInstance.onConfirm();
    expect(action).toHaveBeenCalledTimes(1);
    expect(modalCtrlMock.dismiss).not.toHaveBeenCalled();

    finish();
    await running;
    expect(modalCtrlMock.dismiss).toHaveBeenCalledWith(null, 'confirm');
  });

  it('stays open with the error message when the action fails, and enables the buttons again', async () => {
    const fixture = await createFixture({ action: jest.fn().mockRejectedValue(new Error('down')), errorKey: 'failed' });

    await fixture.componentInstance.onConfirm();
    fixture.detectChanges();

    expect(modalCtrlMock.dismiss).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role=alert]')?.textContent).toContain('failed');
    expect(confirmButton(fixture).disabled).toBe(false);
    expect(confirmButton(fixture).textContent).toContain('action');
  });
});
