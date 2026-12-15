/** Same origin and path prefix on a segment boundary (not a string prefix). */
export function isBackendUrl(url: string, serverUrl: string): boolean {
  let target: URL;
  let backend: URL;
  try {
    target = new URL(url);
    backend = new URL(serverUrl);
  } catch {
    return false;
  }
  if (target.origin !== backend.origin) return false;
  const basePath = backend.pathname.replace(/\/+$/, '');
  return basePath === '' || target.pathname === basePath || target.pathname.startsWith(`${basePath}/`);
}
