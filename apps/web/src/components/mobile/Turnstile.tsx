'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Cloudflare Turnstile widget (spec §10). The site key is public by design; the matching SECRET
 * lives only on the API. With no site key configured (local development) nothing renders and the
 * form uses a dev token, which the API only accepts while it has no TURNSTILE_SECRET either.
 */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export const TURNSTILE_ENABLED = Boolean(SITE_KEY);

/** Only accepted by an API that has no Turnstile secret (local development). Never in production. */
export const DEV_TOKEN = 'dev-no-captcha';

interface TurnstileApi {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      theme?: 'auto' | 'light' | 'dark';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ): string;
  remove(widgetId: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | undefined;
function loadScript(): Promise<void> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = undefined; // allow a retry on the next mount
      reject(new Error('Could not load Turnstile'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Renders the widget, but only once it scrolls near the viewport, so the third-party script does
 * not slow down the first load (mobile performance target). Tokens are single-use: bump
 * `resetKey` after every submit to get a fresh widget and token.
 */
export function Turnstile({
  onToken,
  resetKey,
  theme = 'auto',
}: {
  onToken: (token: string | null) => void;
  resetKey: number;
  /** `auto` follows the system setting. A change draws the widget again. */
  theme?: 'auto' | 'light' | 'dark';
}) {
  const container = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(false);

  useEffect(() => {
    const element = container.current;
    if (!SITE_KEY || !element) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && setNearViewport(true),
      { rootMargin: '300px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = container.current;
    if (!SITE_KEY || !nearViewport || !element) return;
    let widgetId: string | undefined;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !window.turnstile) return;
        widgetId = window.turnstile.render(element, {
          sitekey: SITE_KEY,
          theme,
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => onToken(null),
        });
      })
      .catch(() => onToken(null));
    return () => {
      cancelled = true;
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [nearViewport, onToken, resetKey, theme]);

  return SITE_KEY ? <div ref={container} className="min-h-[65px]" /> : null;
}
