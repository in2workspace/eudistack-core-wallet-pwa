
/** Two identifiers are the same when they are equal, ignoring one trailing slash. */
export function isSameIdentifier(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return stripTrailingSlash(a) === stripTrailingSlash(b);
}

/** RFC 8414 §3.1: "https://host/tenant" -> "https://host/.well-known/<suffix>/tenant". */
export function buildWellKnownUrl(identifier: string, suffix: string): string {
  const url = new URL(identifier);
  const path = url.pathname === '/' ? '' : stripTrailingSlash(url.pathname);
  return `${url.origin}/.well-known/${suffix}${path}`;
}

export function stripTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value;
}
