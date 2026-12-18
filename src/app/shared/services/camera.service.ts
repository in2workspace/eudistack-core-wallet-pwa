import { computed, Injectable, signal, inject } from '@angular/core';
import { BehaviorSubject, take } from 'rxjs';
import { StorageService } from './storage.service';
import { ToastServiceHandler } from './toast.service';
import { CameraLogsService } from './camera-logs.service';
import { CameraLogType } from '../../core/models/camera-log';
import { CameraOrientation } from '../../core/models/camera';

@Injectable({
  providedIn: 'root',
})
export class CameraService {
  private readonly cameraLogsService = inject(CameraLogsService);
  private readonly storageService = inject(StorageService);
  private readonly toastService = inject(ToastServiceHandler);

  private readonly recoverableErrorLabels = [
    { name: 'NotAllowedError', label: 'errors.camera.not-allowed' },
    { name: 'NotReadableError', label: 'errors.camera.not-readable' },
  ];

  public selectedCamera$ = signal<MediaDeviceInfo|undefined>(undefined);
  public computedSelectedCameraLabel$ = computed(() => this.selectedCamera$()?.label);
  public availableDevices$ = signal<MediaDeviceInfo[]>([]);
  public isCameraError$ = signal<boolean|undefined>(undefined);
  public activatingScannersListSubj = new BehaviorSubject<string[]>([]);
  public activatingScannersList$ = this.activatingScannersListSubj.asObservable();

  public addActivatingScanner(scannerId: string){
    console.log('Adding scanner with id: ' + scannerId);
    const destroyingScanner = this.activatingScannersListSubj.getValue();
    this.activatingScannersListSubj.next([...destroyingScanner, scannerId]);
  }

  public removeActivatingScanner(scannerId: string){
    console.log('Removing scanner with id: ' + scannerId);
    const destroyingScanner = this.activatingScannersListSubj.getValue();
    const updatedList = destroyingScanner.filter(id => id !== scannerId);
    this.activatingScannersListSubj.next([...updatedList]);
  }

  public setCamera(camera: MediaDeviceInfo) {
    this.selectedCamera$.set(camera);
    const storedCamera = {
      deviceId: camera.deviceId,
      label: camera.label,
      kind: camera.kind,
    };
    this.storageService.set('camera', storedCamera);
  }

  public getAvailableCameraById(id: string){
    const devices = this.availableDevices$();
    return devices.filter(device  => device.deviceId === id )[0];
  }

  public async getCameraFlow(): Promise<MediaDeviceInfo|'PERMISSION_DENIED'|'NO_CAMERA_AVAILABLE'> {
    console.info('Starting flow to get camera.');
    this.isCameraError$.set(false);

    try{
      await this.getCameraPermissionAndStopTracks();
    }catch(e: any){
      console.error('getCameraFlow: Failed when trying to getCameraPermissionAnd...');
      this.handleCameraErrors(e, 'fetchError');
      return 'PERMISSION_DENIED';
    }

    let availableDevices = await this.updateAvailableCameras();
    if(availableDevices.length === 0){
      console.error('getCameraFlow: availableDevices is empty');
      this.handleCameraErrors({name: 'CustomNoAvailable'}, 'fetchError');
      return 'NO_CAMERA_AVAILABLE';
    }

    const selectedCamera = await this.getCameraFromAvailables();
    if(selectedCamera === 'NO_CAMERA_AVAILABLE'){
      console.error('getCameraFlow: availableDevices is empty');
      this.handleCameraErrors({name: 'CustomNoAvailable'}, 'fetchError');
    }
    return selectedCamera;
  }

  // Lists the cameras for the settings selector. With the permission already granted it only
  // enumerates (the camera is never switched on); otherwise it asks for the permission once.
  public async loadCamerasForSelector(): Promise<void> {
    if (!(await this.isCameraPermissionGranted())) {
      try {
        await this.getCameraPermissionAndStopTracks();
      } catch (e: any) {
        this.handleCameraErrors(e, 'fetchError');
        return;
      }
    }

    await this.updateAvailableCameras();
    if (this.availableDevices$().length === 0) {
      this.handleCameraErrors({ name: 'CustomNoAvailable' }, 'fetchError');
      return;
    }

    const current = this.selectedCamera$();
    if (current && this.isCameraAvailableById(current.deviceId)) return;

    const stored = await this.getCameraFromStorage();
    if (stored && this.isCameraAvailableById(stored.deviceId)) {
      this.selectedCamera$.set(this.getAvailableCameraById(stored.deviceId));
    }
  }

  private async isCameraPermissionGranted(): Promise<boolean> {
    try {
      const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
      return status.state === 'granted';
    } catch {
      return false;
    }
  }

  public async getCameraPermissionAndStopTracks(): Promise<true>{
    try{
      const stream = await navigator.mediaDevices.getUserMedia({video: true});
      this.stopMediaTracks(stream);
      return true;
    }catch(e: any){
      throw e;
    }
  }

//should be called only after permission is granted
public async updateAvailableCameras(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const videoinputDevices = devices.filter((device) => device.kind === 'videoinput');
  this.availableDevices$.set(videoinputDevices);
  return videoinputDevices;
}

//3
//obtenir càmera seleccionada; si no, stored; si no, qualsevol de les available (ja obtingudes); si no, undefined...
public async getCameraFromAvailables(): Promise<MediaDeviceInfo|'NO_CAMERA_AVAILABLE'> {
  const selectedCamera = this.selectedCamera$();
  if(selectedCamera && this.isCameraAvailableById(selectedCamera.deviceId)) {
    console.info('Using selected camera with id: ' + this.selectedCamera$()?.deviceId);
    return selectedCamera;
  }

  const cameraFromStorage = await this.getCameraFromStorage();
  if(cameraFromStorage  && this.isCameraAvailableById(cameraFromStorage.deviceId)){
    this.selectedCamera$.set(cameraFromStorage);
    return cameraFromStorage;
  }

  const defaultCamera = await this.getDefaultAvailableCamera();
  if(defaultCamera && this.isCameraAvailableById(defaultCamera.deviceId)){
    this.setCamera(defaultCamera);
    return defaultCamera;
  }

  return 'NO_CAMERA_AVAILABLE';
}


  public async getCameraFromStorage(): Promise<MediaDeviceInfo|undefined> {
    const storedCamera = await this.storageService.get('camera');
    console.info('Camera from storage:');
    console.info(storedCamera);
    const isValidMediaDeviceInfo = this.isValidMediaDeviceInfo(storedCamera);

    if (storedCamera !== null && isValidMediaDeviceInfo) {
      return storedCamera;
    }
    return undefined;
  }

  public async getDefaultAvailableCamera(): Promise<MediaDeviceInfo | undefined> {
    const labelMatch = this.availableDevices$().find(
      (device) => new RegExp(`back|rear|${CameraOrientation.back}`, 'gi').test(device.label)
    );
    if (labelMatch) {
      console.info('Getting default camera by label: ', labelMatch);
      return labelMatch;
    }

    const envCamera = await this.getEnvironmentCameraByFacingMode();
    if (envCamera) {
      console.info('Getting default camera by facingMode: ', envCamera);
      return envCamera;
    }

    const fallback = this.availableDevices$()[0];
    console.info('Getting default camera (fallback): ', fallback);
    return fallback;
  }

  private async getEnvironmentCameraByFacingMode(): Promise<MediaDeviceInfo | undefined> {
    const stream = await navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { exact: CameraOrientation.back } } })
      .catch(() => undefined);

    if (!stream) return undefined;

    const deviceId = stream.getVideoTracks()[0]?.getSettings().deviceId;
    this.stopMediaTracks(stream);

    return deviceId
      ? this.availableDevices$().find(d => d.deviceId === deviceId)
      : undefined;
  }

  public isCameraAvailableById(cameraId: string): boolean {
    const availableCamera = this.availableDevices$().find(
      (device) => device.deviceId === cameraId && device.kind === 'videoinput'
    );
    return !!availableCamera;
  }

  public isValidMediaDeviceInfo(object: any): object is MediaDeviceInfo {
    return !!(
      object &&
      typeof object.deviceId === 'string' &&
      typeof object.label === 'string' &&
      typeof object.kind === 'string' &&
      object.kind === 'videoinput'
    );
  }
  
  public stopMediaTracks(stream: MediaStream): void {
    stream.getTracks().forEach((track) => {
      track.stop()});
  }

  public handleCameraErrors(e: Error | { name: string }, type?: CameraLogType) {
    console.error('handleCameraErrors. Error: ');
    console.error(e);
    this.isCameraError$.set(true);
    this.alertCameraErrorsByErrorName(e.name);
  
    const errorInstance: Error = e instanceof Error ? e : new Error(e.name);
    
    this.cameraLogsService.addCameraLog(errorInstance, type ?? 'undefinedError');
  }

  public alertCameraErrorsByErrorName(errMsg: string) {
    // Permission denied and camera-in-use are user-recoverable (grant it / close
    // the other app and retry) — a centered red error modal reads as "something
    // broke" and blocks the page, including the manual code entry. A dismissible
    // top toast is enough here; every other camera failure keeps the blocking alert.
    const recoverableLabel = this.recoverableErrorLabels.find(({ name }) => errMsg.startsWith(name))?.label;
    if (recoverableLabel) {
      this.toastService.showInfoToastByTranslateLabel(recoverableLabel);
      return;
    }

    let errorLabel = 'errors.camera.default';

    if (errMsg.startsWith('NotFoundError') || errMsg.startsWith('CustomNoAvailable')) {
      errorLabel = 'errors.camera.not-found';
    } else if (errMsg.startsWith('OverconstrainedError')) {
      errorLabel = 'errors.camera.overconstrained';
    } else if (errMsg.startsWith('SecurityError')) {
      errorLabel = 'errors.camera.security';
    } else if (errMsg.startsWith('AbortError')) {
      errorLabel = 'errors.camera.abort';
    } else if (errMsg.startsWith('TypeError')) {
      errorLabel = 'errors.camera.type';
    } else if (errMsg.startsWith('NotSupportedError')) {
      errorLabel = 'errors.camera.not-supported';
    }
  
    this.toastService.showErrorAlertByTranslateLabel(errorLabel)
      .pipe(take(1))
      .subscribe();
  }
  
  /** Compares major and minor (`OS 14_2` is lower than 14.3, `OS 14_8` is not). */
  public isIOSVersionLowerThan(major: number, minor = 0): boolean {
    const match = /OS (\d+)(?:_(\d+))?/.exec(navigator.userAgent);
    if (!match) {
      return false;
    }
    const iosMajor = Number.parseInt(match[1], 10);
    const iosMinor = match[2] ? Number.parseInt(match[2], 10) : 0;
    return iosMajor < major || (iosMajor === major && iosMinor < minor);
  }

  public isNotSafari(): boolean {
    const ua = navigator.userAgent;
    const isSafari = /^((?!chrome|android).)*safari/i.test(ua);
    return !isSafari;
  }

}