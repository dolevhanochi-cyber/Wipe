/** Deep links that have no screen of their own, and where they should land. */
export function redirectForUnmatched(pathname: string): '/' | '/settings' {
  const path = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  if (path === '/settings/language') return '/settings';
  return '/';
}
