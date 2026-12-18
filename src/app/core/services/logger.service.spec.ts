import { TestBed } from '@angular/core/testing';
import { environment } from 'src/environments/environment';
import { LoggerService } from './logger.service';

describe('LoggerService', () => {
  const originalProduction = environment.production;

  function createLogger(production: boolean): LoggerService {
    (environment as { production: boolean }).production = production;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [LoggerService] });
    return TestBed.inject(LoggerService);
  }

  beforeEach(() => {
    jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    jest.spyOn(console, 'info').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    (environment as { production: boolean }).production = originalProduction;
    jest.restoreAllMocks();
  });

  it('silences debug and info in production', () => {
    const logger = createLogger(true);
    logger.debug('step');
    logger.info('done');
    expect(console.debug).not.toHaveBeenCalled();
    expect(console.info).not.toHaveBeenCalled();
  });

  it('prints debug and info outside production', () => {
    const logger = createLogger(false);
    logger.debug('step', 1);
    logger.info('done');
    expect(console.debug).toHaveBeenCalledWith('step', 1);
    expect(console.info).toHaveBeenCalledWith('done');
  });

  it('always prints warnings and errors', () => {
    const logger = createLogger(true);
    logger.warn('careful');
    logger.error('failed');
    expect(console.warn).toHaveBeenCalledWith('careful');
    expect(console.error).toHaveBeenCalledWith('failed');
  });
});
