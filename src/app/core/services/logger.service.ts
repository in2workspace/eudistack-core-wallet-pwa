import { Injectable } from '@angular/core';
import { environment } from 'src/environments/environment';

/** debug/info are silent in production. Never log credentials, tokens or claims. */
@Injectable({ providedIn: 'root' })
export class LoggerService {
  private readonly verbose = !environment.production;

  debug(message: string, ...context: unknown[]): void {
    if (this.verbose) console.debug(message, ...context);
  }

  info(message: string, ...context: unknown[]): void {
    if (this.verbose) console.info(message, ...context);
  }

  warn(message: string, ...context: unknown[]): void {
    console.warn(message, ...context);
  }

  error(message: string, ...context: unknown[]): void {
    console.error(message, ...context);
  }
}
