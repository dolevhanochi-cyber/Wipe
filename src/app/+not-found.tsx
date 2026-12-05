import type { Href } from 'expo-router';
import { Redirect, usePathname } from 'expo-router';

import { redirectForUnmatched } from '@/lib/unmatched-redirect';

export default function NotFound() {
  const pathname = usePathname();
  return <Redirect href={redirectForUnmatched(pathname) as Href} />;
}
