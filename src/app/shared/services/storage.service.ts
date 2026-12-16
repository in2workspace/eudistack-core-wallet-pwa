import { inject, Injectable } from '@angular/core';
import { Storage } from '@ionic/storage-angular';

@Injectable({
  providedIn: 'root',
})
export class StorageService {
  private readonly storage = inject(Storage);

  /** Every method waits for the database to be created. */
  private readonly ready: Promise<Storage> = this.createDatabase();

  public async set(key: string, value: unknown): Promise<void> {
    const db = await this.ready;
    await db.set(key, value);
  }

  public async findAll(): Promise<string[]> {
    const db = await this.ready;
    const items: string[] = [];
    const size = await db.length();
    for (let i = 0; i < (size || 0); i++) {
      const val = await db.get(i.toString());
      items.push(val ?? '');
    }
    return items;
  }

  public async get(key: string): Promise<string> {
    const db = await this.ready;
    return db.get(key);
  }

  public async remove(key: string): Promise<void> {
    const db = await this.ready;
    await db.remove(key);
  }

  private createDatabase(): Promise<Storage> {
    const ready = this.storage.create();
    // Callers see the rejection; this only keeps it from being reported as unhandled.
    ready.catch(() => undefined);
    return ready;
  }
}
