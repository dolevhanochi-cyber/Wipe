import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

export function getAuthRedirect(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.origin}${normalized}`;
  }
  return Linking.createURL(normalized);
}
