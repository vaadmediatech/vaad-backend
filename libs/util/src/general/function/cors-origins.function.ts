/** The local frontends (user 3000, admin 3001, media partner 3002). */
export const LOCAL_FRONTEND_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
];

/**
 * Reads CORS_ALLOWED_ORIGINS: comma-separated frontend origins such as
 * "https://app.example.com, http://localhost:3000". Entries are trimmed,
 * empty ones dropped, each reduced to its origin (a trailing slash is
 * ignored) and duplicates removed. A wildcard, a path or anything that is
 * not an http(s) origin throws, so a bad value stops the app at start-up
 * instead of quietly opening or closing CORS.
 */
export function parseCorsOrigins(raw: string | undefined): string[] {
  const origins = new Set<string>();
  for (const entry of (raw ?? '').split(',')) {
    const value = entry.trim();
    if (!value) continue;
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new Error(`CORS_ALLOWED_ORIGINS: "${value}" is not a valid URL`);
    }
    const hasPath = url.pathname !== '/' || url.search || url.hash;
    if (
      value.includes('*') ||
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username ||
      url.password ||
      hasPath
    ) {
      throw new Error(
        `CORS_ALLOWED_ORIGINS: "${value}" must be an http(s) origin like https://app.example.com (no wildcard or path)`,
      );
    }
    origins.add(url.origin);
  }
  return [...origins];
}
