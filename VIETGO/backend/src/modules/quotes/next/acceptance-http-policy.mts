// Local acceptance harness: Production is read/quote-only. No carrier operation
// is permitted merely because it uses GET (tracking can also perform carrier I/O).
export function productionQuoteRequestAllowed(method: string, path: string): boolean {
  if (method === 'OPTIONS') return true;
  if (method === 'POST') return ['/api/v1/auth/register', '/api/v1/auth/login', '/api/v1/quotes'].includes(path);
  return method === 'GET' && (path === '/api/v1/users/me' || /^\/api\/v1\/quotes\/[0-9]+$/.test(path));
}
