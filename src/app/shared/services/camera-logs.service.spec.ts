import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { CameraLogsService, LOGS_PREFIX, timestampUntilMinutes } from './camera-logs.service';
import { StorageService } from './storage.service';
import { CameraLog } from '../../core/models/camera-log';
import { LOGS_EMAIL } from '../../core/constants/email.constants';

jest.mock('src/environments/environment', () => ({
  environment: {
    logs_email: 'test@example.com' 
  }
}));

describe('CameraLogsService', () => {
  let service: CameraLogsService;
  let storageServiceMock: any;

  beforeEach(() => {
    storageServiceMock = {
      get: jest.fn(),
      set: jest.fn(),
      remove: jest.fn().mockResolvedValue(undefined)
    };

    const translateServiceMock = {
      get: jest.fn().mockReturnValue(of(''))
    };

    TestBed.configureTestingModule({
      providers: [
        CameraLogsService,
        { provide: StorageService, useValue: storageServiceMock },
        { provide: TranslateService, useValue: translateServiceMock }
      ]
    });

    service = TestBed.inject(CameraLogsService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('getCameraLogs', () => {
    it('should fetch logs if not already loaded', async () => {
      const mockLogs: CameraLog[] = [{ type: 'scanError', message: 'Test error', date: '2024-01-01 12:00' }];
      storageServiceMock.get.mockResolvedValueOnce(JSON.stringify(mockLogs));

      const logs = await service.getCameraLogs();
      expect(logs.length).toBe(1);
      expect(logs[0].message).toBe('Test error');
    });
  });

  describe('setCameraLogs', () => {
    it('should set camera logs', () => {
      const mockLogs: CameraLog[] = [{ type: 'scanError', message: 'Test log', date: '2024-01-01 12:00' }];
      service.setCameraLogs(mockLogs);
      expect(service['cameraLogs']).toEqual(mockLogs);
    });
  });

  describe('fetchCameraLogs', () => {
    it('should fetch and parse logs from storage', async () => {
      const mockLogs: CameraLog[] = [{ type: 'scanError', message: 'Test error', date: '2024-01-01 12:00' }];
      storageServiceMock.get.mockResolvedValueOnce(JSON.stringify(mockLogs));

      await service.fetchCameraLogs();
      expect(service['cameraLogs']).toEqual(mockLogs);
    });

    it('should handle error and log error message', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      storageServiceMock.get.mockRejectedValueOnce(new Error('Storage error'));

      await service.fetchCameraLogs();
      expect(consoleErrorSpy).toHaveBeenCalledWith('Error fetching logs:', expect.any(Error));
      consoleErrorSpy.mockRestore();
    });
  });

  describe('a corrupted or unreadable log', () => {
    beforeEach(() => jest.spyOn(console, 'error').mockImplementation());
    afterEach(() => jest.restoreAllMocks());

    it('starts with an empty list and drops the corrupted value, without logging into it', async () => {
      storageServiceMock.get.mockResolvedValue('{not json');
      const addSpy = jest.spyOn(service, 'addCameraLog');

      await service.fetchCameraLogs();

      expect(service['cameraLogs']).toEqual([]);
      expect(storageServiceMock.remove).toHaveBeenCalledWith(LOGS_PREFIX);
      expect(addSpy).not.toHaveBeenCalled();
    });

    it('treats a stored value that is not a list as corrupted', async () => {
      storageServiceMock.get.mockResolvedValue('{"a":1}');

      await expect(service.getCameraLogs()).resolves.toEqual([]);
      expect(storageServiceMock.remove).toHaveBeenCalledWith(LOGS_PREFIX);
    });

    it('starts with an empty list when the storage cannot be read, and keeps the stored value', async () => {
      storageServiceMock.get.mockRejectedValue(new Error('Database not created'));

      await expect(service.getCameraLogs()).resolves.toEqual([]);
      expect(storageServiceMock.remove).not.toHaveBeenCalled();
      expect(storageServiceMock.set).not.toHaveBeenCalled();
    });

    it('adds a log over a corrupted value: reads once and stores only the new log', async () => {
      storageServiceMock.get.mockResolvedValue('{not json');
      storageServiceMock.set.mockResolvedValue(undefined);

      await service.addCameraLog(new Error('New error'), 'scanError');

      expect(storageServiceMock.get).toHaveBeenCalledTimes(1);
      const stored = JSON.parse(storageServiceMock.set.mock.calls[0][1]);
      expect(stored).toHaveLength(1);
      expect(stored[0].message).toBe('New error');
    });
  });

  describe('addCameraLog', () => {
    it('should add a new log and save it to storage', async () => {
      const mockLogs: CameraLog[] = [];
      storageServiceMock.get.mockResolvedValueOnce(JSON.stringify(mockLogs));
      storageServiceMock.set.mockResolvedValueOnce(null);
  
      await service.addCameraLog(new Error('New error'), 'scanError');
  
      const lastCallArgs = storageServiceMock.set.mock.calls[0][1];
      const logs = JSON.parse(lastCallArgs);
      expect(typeof logs[0].date).toBe('string'); 
  
      expect(storageServiceMock.set).toHaveBeenCalledWith(
        LOGS_PREFIX,
        expect.any(String) 
      );
    });

    it('should not exceed 50 logs when adding a new log', async () => {
      const mockLogs: CameraLog[] = Array.from({ length: 50 }, (_, i) => ({
        type: 'scanError',
        message: `Test log ${i + 1}`,
        date: '2024-01-01 12:00'
      }));
      storageServiceMock.get.mockResolvedValueOnce(JSON.stringify(mockLogs));
      storageServiceMock.set.mockResolvedValueOnce(null);
  
      await service.addCameraLog(new Error('New error'), 'scanError');

      const lastCallArgs = storageServiceMock.set.mock.calls[0][1];
      const logs = JSON.parse(lastCallArgs);
  
      expect(logs.length).toBe(50);
  
      expect(logs[0].message).toBe('Test log 2');
      expect(logs[logs.length - 1].message).toBe('New error');
    });
  });

  describe('sendCameraLogs', () => {
    it('should alert if no logs are found', async () => {
      jest.spyOn(window, 'alert').mockImplementation(() => {});
      const logs: CameraLog[] = [];
      jest.spyOn(service, 'getCameraLogs').mockResolvedValueOnce(logs);
  
      await service.sendCameraLogs();
  
      expect(window.alert).toHaveBeenCalled();
    });
  
    it('should open mail client with logs in the body', async () => {
      const mockLogs: CameraLog[] = [
        { type: 'scanError', message: 'Test log 1', date: '2024-01-01 12:00' },
        { type: 'scanError', message: 'Test log 2', date: '2024-01-01 13:00' }
      ];
      jest.spyOn(service, 'getCameraLogs').mockResolvedValueOnce(mockLogs);
  
      const mockAnchor = { href: '', style: { display: '' }, click: jest.fn() } as any;
      jest.spyOn(document, 'createElement').mockReturnValueOnce(mockAnchor);
      jest.spyOn(document.body, 'appendChild').mockImplementation(() => mockAnchor);
      jest.spyOn(document.body, 'removeChild').mockImplementation(() => mockAnchor);
  
      await service.sendCameraLogs();
  
      expect(mockAnchor.href).toContain(`mailto:${LOGS_EMAIL}`);
      expect(mockAnchor.click).toHaveBeenCalled();
    });
    
  });
  

  describe('timestampUntilMinutes', () => {
    it('should return the current timestamp in the format YYYY-MM-DD HH:mm', () => {
      const mockDate = new Date(2024, 9, 14, 15, 30);
      jest.spyOn(window, 'Date').mockImplementation(() => mockDate);
  
      const result = timestampUntilMinutes();
  
      expect(result).toBe('2024-10-14 15:30');
    });
  });
  
  

});
