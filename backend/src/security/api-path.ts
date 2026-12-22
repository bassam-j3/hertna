/**
 * True for the API namespace. Express routing is case-insensitive, so the
 * API/page split (CSP, static web app) must be case-insensitive too.
 */
export function isApiPath(path: string): boolean {
  const lower = path.toLowerCase();
  return lower === '/api' || lower.startsWith('/api/');
}
