import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { turnstileEnabled, turnstileSiteKey } from '@/lib/turnstile';

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ) => string;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** Renders nothing unless the public site key is set. The secret is not in the app. */
export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const widget = useRef<string | null>(null);

  useEffect(() => {
    if (!turnstileEnabled()) {
      onToken(null);
      return undefined;
    }
    const sitekey = turnstileSiteKey();
    if (!sitekey) return undefined;
    const key = sitekey;
    let cancelled = false;

    function mount() {
      const element = document.getElementById('wipe-turnstile');
      if (cancelled || !element || !window.turnstile || widget.current) return;
      widget.current = window.turnstile.render(element, {
        sitekey: key,
        callback: (token) => onToken(token),
        'expired-callback': () => onToken(null),
        'error-callback': () => onToken(null),
      });
    }

    const existing = document.querySelector('script[data-wipe-turnstile]');
    if (window.turnstile) mount();
    else if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.dataset.wipeTurnstile = '1';
      script.onload = () => mount();
      document.head.appendChild(script);
    } else {
      existing.addEventListener('load', () => mount(), { once: true });
    }

    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [onToken]);

  if (!turnstileEnabled()) return null;
  return <View nativeID="wipe-turnstile" />;
}
