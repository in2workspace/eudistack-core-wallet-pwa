/** @zxing/ngx-scanner reports camera errors via console.error: one shared, reference-counted patch. */
export const SCANNER_LOG_TAG = '@zxing/ngx-scanner';

export type ScannerConsoleHandler = (message: string, optionalParams: unknown[]) => void;
type ConsoleError = (...data: unknown[]) => void;

const handlers: ScannerConsoleHandler[] = [];
let originalConsoleError: ConsoleError | null = null;
let patchedConsoleError: ConsoleError | null = null;

/** Sends the scanner library's console errors to `handler` (the latest registered one) until the returned release. */
export function interceptScannerConsoleErrors(handler: ScannerConsoleHandler): () => void {
  handlers.push(handler);
  if (console.error !== patchedConsoleError) {
    installPatch();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const index = handlers.indexOf(handler);
    if (index >= 0) handlers.splice(index, 1);
    if (handlers.length === 0) removePatch();
  };
}

function installPatch(): void {
  const delegate: ConsoleError = console.error;
  originalConsoleError = delegate;
  const patched: ConsoleError = (...data: unknown[]) => {
    const [message, ...optionalParams] = data;
    const handler = handlers[handlers.length - 1];
    if (message === SCANNER_LOG_TAG && handler) {
      handler(message, optionalParams);
      return;
    }
    delegate.apply(console, data);
  };
  patchedConsoleError = patched;
  console.error = patched;
}

function removePatch(): void {
  // If someone replaced console.error after us, theirs stays: ours only delegates once no scanner listens.
  if (console.error === patchedConsoleError && originalConsoleError) {
    console.error = originalConsoleError;
  }
  patchedConsoleError = null;
  originalConsoleError = null;
}
