import { TestBed } from '@angular/core/testing';
import { Storage } from '@ionic/storage-angular';
import { StorageService } from './storage.service';

interface DbMock {
  get: jest.Mock;
  set: jest.Mock;
  remove: jest.Mock;
  length: jest.Mock;
}

describe('StorageService', () => {
  let db: DbMock;
  let resolveCreate: (value: DbMock) => void;
  let rejectCreate: (reason: unknown) => void;
  let create: jest.Mock;

  function setup(): StorageService {
    TestBed.configureTestingModule({
      providers: [StorageService, { provide: Storage, useValue: { create } }],
    });
    return TestBed.inject(StorageService);
  }

  beforeEach(() => {
    db = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
      length: jest.fn().mockResolvedValue(0),
    };
    create = jest.fn(() => new Promise<DbMock>((resolve, reject) => {
      resolveCreate = resolve;
      rejectCreate = reject;
    }));
  });

  afterEach(() => TestBed.resetTestingModule());

  it('creates the database once, when the service is created', () => {
    setup();

    expect(create).toHaveBeenCalledTimes(1);
  });

  it('sets a value in the created database', async () => {
    const service = setup();
    resolveCreate(db);

    await service.set('testKey', 'testValue');

    expect(db.set).toHaveBeenCalledWith('testKey', 'testValue');
  });

  it('gets a value from the created database', async () => {
    const service = setup();
    resolveCreate(db);
    db.get.mockResolvedValue('testValue');

    await expect(service.get('testKey')).resolves.toBe('testValue');
    expect(db.get).toHaveBeenCalledWith('testKey');
  });

  it('removes a value from the created database', async () => {
    const service = setup();
    resolveCreate(db);

    await service.remove('testKey');

    expect(db.remove).toHaveBeenCalledWith('testKey');
  });

  it('gets all values from the created database', async () => {
    const service = setup();
    resolveCreate(db);
    db.length.mockResolvedValue(2);
    db.get.mockResolvedValueOnce('a').mockResolvedValueOnce(null);

    await expect(service.findAll()).resolves.toEqual(['a', '']);
  });

  describe('before the database is ready', () => {
    it('does not lose a write made before the database exists', async () => {
      const service = setup();

      const write = service.set('language', 'es');
      expect(db.set).not.toHaveBeenCalled();
      resolveCreate(db);
      await write;

      expect(db.set).toHaveBeenCalledWith('language', 'es');
    });

    it('waits for the database instead of throwing on an early read', async () => {
      const service = setup();
      db.get.mockResolvedValue('es');

      const read = service.get('language');
      resolveCreate(db);

      await expect(read).resolves.toBe('es');
    });

    it('waits for the database before an early removal', async () => {
      const service = setup();

      const removal = service.remove('language');
      resolveCreate(db);
      await removal;

      expect(db.remove).toHaveBeenCalledWith('language');
    });

    it('rejects the calls when the database cannot be created', async () => {
      const service = setup();
      rejectCreate(new Error('no IndexedDB'));

      await expect(service.get('language')).rejects.toThrow('no IndexedDB');
    });
  });
});
