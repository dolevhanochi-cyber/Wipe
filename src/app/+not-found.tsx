import type { Href } from 'expo-router';
import { Redirect } from 'expo-router';

export default function NotFound() {
  return <Redirect href={'/' as Href} />;
}
