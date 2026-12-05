/** Native builds have no Turnstile widget. With no site key the check stays off everywhere. */
export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  void onToken;
  return null;
}
