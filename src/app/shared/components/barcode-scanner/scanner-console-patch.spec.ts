import { interceptScannerConsoleErrors, SCANNER_LOG_TAG } from './scanner-console-patch';

describe('interceptScannerConsoleErrors', () => {
  let original: jest.Mock;
  let saved: typeof console.error;

  beforeEach(() => {
    saved = console.error;
    original = jest.fn();
    console.error = original;
  });

  afterEach(() => {
    console.error = saved;
  });

  it('sends scanner library errors to the handler and not to the console', () => {
    const handler = jest.fn();
    const release = interceptScannerConsoleErrors(handler);

    console.error(SCANNER_LOG_TAG, 'boom', 'NotAllowedError');

    expect(handler).toHaveBeenCalledWith(SCANNER_LOG_TAG, ['boom', 'NotAllowedError']);
    expect(original).not.toHaveBeenCalled();
    release();
  });

  it('passes any other error to the original console.error', () => {
    const handler = jest.fn();
    const release = interceptScannerConsoleErrors(handler);

    console.error('other', 1);

    expect(original).toHaveBeenCalledWith('other', 1);
    expect(handler).not.toHaveBeenCalled();
    release();
  });

  it('restores the original console.error when the last instance releases, whatever the order', () => {
    const first = interceptScannerConsoleErrors(jest.fn());
    const second = interceptScannerConsoleErrors(jest.fn());

    first();
    expect(console.error).not.toBe(original);
    second();

    expect(console.error).toBe(original);
  });

  it('keeps the patch for the instance still alive after another one is destroyed', () => {
    const first = jest.fn();
    const second = jest.fn();
    const releaseFirst = interceptScannerConsoleErrors(first);
    const releaseSecond = interceptScannerConsoleErrors(second);

    releaseSecond();
    console.error(SCANNER_LOG_TAG, 'boom');

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    releaseFirst();
  });

  it('ignores a second release of the same instance', () => {
    const first = interceptScannerConsoleErrors(jest.fn());
    const release = interceptScannerConsoleErrors(jest.fn());

    release();
    release();

    expect(console.error).not.toBe(original);
    first();
    expect(console.error).toBe(original);
  });

  it('does not overwrite a console.error replaced by someone else after it', () => {
    const release = interceptScannerConsoleErrors(jest.fn());
    const later = jest.fn();
    console.error = later;

    release();

    expect(console.error).toBe(later);
  });
});
