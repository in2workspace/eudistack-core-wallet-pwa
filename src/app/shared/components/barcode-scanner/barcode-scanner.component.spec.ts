import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { ZXingScannerModule } from '@zxing/ngx-scanner';
import { CameraService } from 'src/app/shared/services/camera.service';
import { BehaviorSubject, Observable, of, Subject } from 'rxjs';
import { BarcodeScannerComponent, formatLogMessage } from './barcode-scanner.component';
import { CameraLogsService } from 'src/app/shared/services/camera-logs.service';
import { Storage } from '@ionic/storage-angular';
import { BarcodeFormat, Exception } from '@zxing/library';
import { CameraLogType } from 'src/app/core/models/camera-log';
import { NavigationEnd, Router } from '@angular/router';
import { signal, WritableSignal } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { requestHighResolutionScannerStream } from './scanner-resolution';

jest.mock('./scanner-resolution', () => ({ requestHighResolutionScannerStream: jest.fn() }));

class MockRouter {
  public events = new Subject<any>();
}

describe('BarcodeScannerComponent', () => {
  let component: BarcodeScannerComponent;
  let fixture: ComponentFixture<BarcodeScannerComponent>;
  let mockCameraService: {
    selectedCamera$: WritableSignal<MediaDeviceInfo|undefined>;
    isCameraError$: WritableSignal<boolean>;
    activatingScannersList$: Observable<[]>;
    getCameraFlow: jest.Mock;
    addActivatingScanner: jest.Mock;
    removeActivatingScanner: jest.Mock;
    handleCameraErrors: jest.Mock;
  };
  let mockCameraLogsService: CameraLogsService;
  let mockRouter: MockRouter;

  beforeEach(async () => {
    mockCameraService = {
      selectedCamera$: signal({deviceId: 'device-id'} as MediaDeviceInfo),
      isCameraError$: signal(false),
      activatingScannersList$: of([]),
      getCameraFlow: jest.fn(),
      addActivatingScanner: jest.fn(),
      removeActivatingScanner: jest.fn(),
      handleCameraErrors: jest.fn()
    };
    mockCameraLogsService = {
      addCameraLog: jest.fn()
    } as any;
    mockRouter = new MockRouter();

    await TestBed.configureTestingModule({
      imports: [CommonModule, ZXingScannerModule, TranslateModule.forRoot()],
      providers: [
        { provide: CameraService, useValue: mockCameraService }, 
        { provide: CameraLogsService, useValue:mockCameraLogsService },
        { provide: Router, useValue: mockRouter },
        Storage
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(BarcodeScannerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  // The console patch is shared by every scanner; release this test's instance so none leaks into the next.
  afterEach(() => {
    jest.restoreAllMocks();
    component.restoreOriginalConsoleError();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('BarcodeScannerComponent Initialization', () => {
    it('should initialize allowedFormats with QR_CODE', () => {
      expect(component.allowedFormats).toEqual([BarcodeFormat.QR_CODE]);
    });
  
    it('should initialize scannerId as a random string', () => {
      expect(typeof component['scannerId']).toBe('string');
      expect(component['scannerId'].length).toBeGreaterThan(0);
    });
  
    it('should initialize isError$ as CameraService.isCameraError$', () => {
      expect(component.isError$).toBe(mockCameraService.isCameraError$);
    });
  
    it('should initialize activationTimeoutInSeconds as 1', () => {
      expect(component['activationTimeoutInSeconds']).toBe(1);
    });
  
    it('should initialize activationCountdownValue$ with initial value 6000', () => {
      expect(component['activationCountdownValue$']()).toBe(6000);
    });
  
    it('should initialize selectedDevice$ as CameraService.selectedCamera$', () => {
      expect(component.selectedDevice$).toBe(mockCameraService.selectedCamera$);
    });

    it('should initialize scanFailureSubject as a Subject', () => {
      expect(component['scanFailureSubject']).toBeInstanceOf(Subject);
    });
  
    it('should initialize scanFailureDebounceDelay as 3000', () => {
      expect(component['scanFailureDebounceDelay']).toBe(3000);
    });

  
    it('should initialize scanSuccess$ as a BehaviorSubject with an empty string', () => {
      expect(component.scanSuccess$).toBeInstanceOf(BehaviorSubject);
      expect(component.scanSuccess$.getValue()).toBe('');
    });
  
    it('should initialize destroy$ as a Subject', () => {
      expect(component.destroy$).toBeInstanceOf(Subject);
    });
  });
  
  describe('BarcodeScannerComponent Lifecycle Hooks', () => {
    beforeEach(() => {
      jest.spyOn(component, 'modifyConsoleErrorToHandleScannerErrors').mockImplementation();
      jest.spyOn(component, 'initCameraIfNoActivateScanners').mockImplementation();
      jest.spyOn((component as any), 'setActivatingTimeout').mockImplementation();
      jest.spyOn(component, 'restoreOriginalConsoleError').mockImplementation();
      jest.spyOn(mockCameraService.isCameraError$, 'set').mockImplementation();
    });
  
    it('should call modifyConsoleErrorToHandleScannerErrors on ngOnInit', async () => {
      await component.ngOnInit();
      expect(component.modifyConsoleErrorToHandleScannerErrors).toHaveBeenCalled();
    });
  
    it('should request the high resolution scanner stream on ngOnInit', async () => {
      (requestHighResolutionScannerStream as jest.Mock).mockClear();
      await component.ngOnInit();
      expect(requestHighResolutionScannerStream).toHaveBeenCalledTimes(1);
    });

    it('should enable tryHarder on the zxing scanner', () => {
      expect(component.scanner.tryHarder).toBe(true);
    });

    it('should call initCameraIfNoActivateScanners on ngAfterViewInit', async () => {
      await component.ngAfterViewInit();
      expect(component.initCameraIfNoActivateScanners).toHaveBeenCalled();
    });
  
    it('should call destroy$.next, setActivatingTimeout, restoreOriginalConsoleError and reset camera error on ngOnDestroy', () => {
      jest.spyOn(component.destroy$, 'next');
  
      component.ngOnDestroy();
  
      expect(component.destroy$.next).toHaveBeenCalled();
      expect((component as any).setActivatingTimeout).toHaveBeenCalled();
      expect(component.restoreOriginalConsoleError).toHaveBeenCalled();
      expect(mockCameraService.isCameraError$.set).toHaveBeenCalledWith(false);
    });
  });

  describe('Activate scanner methods', () => {
    beforeEach(() => {
      component['scanner'] = {
        enable: false,
        askForPermission: jest.fn().mockResolvedValue(true),
        device: undefined
      } as any;
  
      jest.spyOn(component['_activatedScanner$$'], 'next');
    });
  
    it('should enable scanner and set device if permission granted in activateScanner', async () => {
      mockCameraService.selectedCamera$.set({ deviceId: 'device-123' } as MediaDeviceInfo);

      await component.activateScanner();

      expect(component['scanner'].enable).toBe(true);
      expect(component['scanner'].askForPermission).toHaveBeenCalled();
      expect(component['scanner'].device).toEqual({ deviceId: 'device-123' });
      expect(component['_activatedScanner$$'].next).toHaveBeenCalled();
    });

    it('should not change scanner device if already set', async () => {
      component['scanner'].device = { deviceId: 'device-123', askForPemission: ()=>true } as any;
      mockCameraService.selectedCamera$.set({ deviceId: 'device-123' } as MediaDeviceInfo);
      
      await component.activateScanner();
      
      expect(component['_activatedScanner$$'].next).not.toHaveBeenCalled();
    });
  
    it('should not activate scanner if scanner is undefined', async () => {
      component['scanner'] = undefined as any;
  
      await component.activateScanner();
  
      expect(component['_activatedScanner$$'].next).not.toHaveBeenCalled();
    });
  
    it('should not set device if permission is denied', async () => {
      component['scanner'].askForPermission = jest.fn().mockResolvedValue(false);
  
      await component.activateScanner();
  
      expect(component['scanner'].device).toBeUndefined();
      expect(component['_activatedScanner$$'].next).not.toHaveBeenCalled();
    });
  
    it('should call activateScanner and set firstActivationCompleted in activateScannerInitially', async () => {
      jest.spyOn(component, 'activateScanner').mockImplementation();
  
      await component.activateScannerInitially();
  
      expect(component.activateScanner).toHaveBeenCalled();
      expect(component.firstActivationCompleted).toBe(true);
    });
  });

  describe('restoreOriginalConsoleError', () => {
    it('should restore the console.error that was in place before the scanner', () => {
      component.restoreOriginalConsoleError();
      const before = jest.fn();
      console.error = before;
      component.modifyConsoleErrorToHandleScannerErrors();
      expect(console.error).not.toBe(before);

      component.restoreOriginalConsoleError();

      expect(console.error).toBe(before);
    });

    it('should not change console.error when the scanner is not listening', () => {
      component.restoreOriginalConsoleError();
      const current = console.error;

      component.restoreOriginalConsoleError();

      expect(console.error).toBe(current);
    });
  });

  describe('modifyConsoleErrorToHandleScannerErrors', () => {
    let originalConsoleError: jest.Mock;
    let savedConsoleError: typeof console.error;

    beforeEach(() => {
      component.restoreOriginalConsoleError();
      savedConsoleError = console.error;
      originalConsoleError = jest.fn();
      console.error = originalConsoleError;
      mockCameraService.handleCameraErrors = jest.fn();
      jest.spyOn(console, 'warn').mockImplementation();
    });

    afterEach(() => {
      component.restoreOriginalConsoleError();
      console.error = savedConsoleError;
      jest.restoreAllMocks();
    });

    it('should redefine console.error', () => {
      component.modifyConsoleErrorToHandleScannerErrors();

      expect(console.error).not.toBe(originalConsoleError);
      expect(typeof console.error).toBe('function');
    });

    it('should call handleCameraErrors once with noMediaError, keeping the error message', () => {
      component.modifyConsoleErrorToHandleScannerErrors();

      console.error('@zxing/ngx-scanner', "Can't get user media, this is not supported.", 'extraData');

      expect(mockCameraService.handleCameraErrors).toHaveBeenCalledTimes(1);
      const [err, type] = mockCameraService.handleCameraErrors.mock.calls[0];
      expect(err).toBeInstanceOf(Error);
      expect(err.name).toBe('extraData');
      expect(err.message).toBe("@zxing/ngx-scanner. Can't get user media, this is not supported. extraData");
      expect(type).toBe('noMediaError');
      expect(originalConsoleError).not.toHaveBeenCalled();
    });

    it('should call handleCameraErrors once with undefinedError for other @zxing/ngx-scanner errors', () => {
      component.modifyConsoleErrorToHandleScannerErrors();

      console.error('@zxing/ngx-scanner', 'Some other scanner error', 'extraData');

      expect(mockCameraService.handleCameraErrors).toHaveBeenCalledTimes(1);
      expect(mockCameraService.handleCameraErrors).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'extraData', message: '@zxing/ngx-scanner. Some other scanner error extraData' }),
        'undefinedError'
      );
      expect(originalConsoleError).not.toHaveBeenCalled();
    });

    it('should delegate to original console.error if the message is not @zxing/ngx-scanner', () => {
      component.modifyConsoleErrorToHandleScannerErrors();

      console.error('Some other message', 'extraData');

      expect(mockCameraService.handleCameraErrors).not.toHaveBeenCalled();
      expect(originalConsoleError).toHaveBeenCalledWith('Some other message', 'extraData');
    });

    it('should keep listening when called twice and restore with a single release', () => {
      component.modifyConsoleErrorToHandleScannerErrors();
      component.modifyConsoleErrorToHandleScannerErrors();

      component.restoreOriginalConsoleError();

      expect(console.error).toBe(originalConsoleError);
    });
  });

//   it('should redefine console.error and handle zxing errors correctly', () => {
//     const alertMock = jest.spyOn(window, 'alert').mockImplementation(() => {});
//     const saveErrorLogSpy = jest.spyOn(component, 'saveErrorLog');
//     const originalConsoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

//     component.ngOnInit();
//     const message = "@zxing/ngx-scanner";
//     const params = "Can't get user media, this is not supported.";
//     console.error(message, params);

//     expect(saveErrorLogSpy).toHaveBeenCalledWith(new Error(formatLogMessage(message, [params])), 'noMediaError');
//     expect(originalConsoleSpy).not.toHaveBeenCalled();

//     expect(alertMock).toHaveBeenCalledTimes(1);
//     expect(originalConsoleSpy).not.toHaveBeenCalled();
//     console.error("Another error");

//     expect(alertMock).toHaveBeenCalledTimes(1);
//     expect(originalConsoleSpy).toHaveBeenCalledWith("Another error");

//     alertMock.mockRestore();
//     originalConsoleSpy.mockRestore();
//   });

  it('should emit qrCode when onCodeResult is called', () => {
    const testString = 'test QR code';
    jest.spyOn(component.qrCode, 'emit');
    component.onCodeResult(testString);
    expect(component.qrCode.emit).toHaveBeenCalledWith(testString);
  });

  describe('onCodeResult pause/dedupe (software gate, no scanner hardware calls)', () => {
    beforeEach(() => {
      jest.spyOn(component.qrCode, 'emit');
    });

    it('ignores further decodes while the previous result is still awaiting handling', () => {
      component.onCodeResult('some-qr-content');
      component.onCodeResult('some-other-content-seen-while-alert-is-up');

      expect(component.qrCode.emit).toHaveBeenCalledTimes(1);
      expect(component.qrCode.emit).toHaveBeenCalledWith('some-qr-content');
    });

    it('resumes reacting to decodes once resultHandled() is called', () => {
      component.onCodeResult('first-content');
      component.resultHandled();
      component.onCodeResult('second-content');

      expect(component.qrCode.emit).toHaveBeenCalledTimes(2);
      expect(component.qrCode.emit).toHaveBeenNthCalledWith(2, 'second-content');
    });

    it('does not re-emit the same content decoded again within the dedupe window, even after resultHandled()', () => {
      component.onCodeResult('same-qr-content');
      component.resultHandled();
      component.onCodeResult('same-qr-content');

      expect(component.qrCode.emit).toHaveBeenCalledTimes(1);
    });

    it('emits again for the same content once the dedupe window has elapsed', () => {
      jest.spyOn(Date, 'now')
        .mockReturnValueOnce(0)
        .mockReturnValueOnce(component['duplicateResultWindowMs'] + 1);

      component.onCodeResult('same-qr-content');
      component.resultHandled();
      component.onCodeResult('same-qr-content');

      expect(component.qrCode.emit).toHaveBeenCalledTimes(2);
    });

    it('emits immediately for different content even within the dedupe window', () => {
      component.onCodeResult('first-content');
      component.resultHandled();
      component.onCodeResult('second-content');

      expect(component.qrCode.emit).toHaveBeenCalledTimes(2);
    });

    it('never touches the underlying scanner (no scanStop/scanStart hardware toggling)', () => {
      const scanStop = jest.fn();
      const scanStart = jest.fn();
      component['scanner'] = { scanStop, scanStart } as any;

      component.onCodeResult('some-qr-content');
      component.resultHandled();

      expect(scanStop).not.toHaveBeenCalled();
      expect(scanStart).not.toHaveBeenCalled();
    });
  });


  it('should save error log in saveErrorLog', () => {
    const testError = new Error('Test error');
    const testExceptionType: CameraLogType = 'undefinedError';
    component.saveErrorLog(testError, testExceptionType);
    expect(mockCameraLogsService.addCameraLog).toHaveBeenCalledWith(testError, testExceptionType);
  });

  it('should save error log when onScanError is called', () => {
    const testError = new Error('Test scan error');
    jest.spyOn(component, 'saveErrorLog');
    component.onScanError(testError);
    expect(component.saveErrorLog).toHaveBeenCalledWith(testError, 'scanError');
  });

  it('should save scan failure log when onScanFailure is called with an error', fakeAsync(() => {
      const testError = new Exception('Test scan failure');
      const saveErrorSpy = jest.spyOn(component, 'saveErrorLog');
      component.onScanFailure(testError);
      tick(3000);
      expect(saveErrorSpy).toHaveBeenCalledWith(testError, 'scanFailure');
    }));

  it('should save undefined scan failure log when onScanFailure is called without an error', fakeAsync(() => {
    const saveErrorSpy = jest.spyOn(component, 'saveErrorLog');
    component.onScanFailure(undefined);
    tick(3000);
    expect(saveErrorSpy).toHaveBeenCalledWith(expect.any(Error), 'scanFailure');
  }));


describe('formatLogMessage', () => {
  it('should format message with no optional params', () => {
    const message = 'Test message';
    const result = formatLogMessage(message, []);
    expect(result).toBe('Test message.  ');
  });

  it('should format message with one optional param', () => {
    const message = 'Test message';
    const optionalParams = ['Param1'];
    const result = formatLogMessage(message, optionalParams);
    expect(result).toBe('Test message. Param1 ');
  });

  it('should format message with two optional params', () => {
    const message = 'Test message';
    const optionalParams = ['Param1', 'Param2'];
    const result = formatLogMessage(message, optionalParams);
    expect(result).toBe('Test message. Param1 Param2');
  });

  it('should handle non-string message and params by converting them to strings', () => {
    const message = 12345;
    const optionalParams = [true, { key: 'value' }];
    const result = formatLogMessage(message, optionalParams);
    expect(result).toBe('12345. true [object Object]');
  });
});
});