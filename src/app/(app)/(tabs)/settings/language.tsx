import type { Href } from 'expo-router';
import { Redirect } from 'expo-router';

/** /settings/language is not its own screen. Send the link to the language list. */
export default function LanguageLink() {
  return <Redirect href={'/settings' as Href} />;
}
