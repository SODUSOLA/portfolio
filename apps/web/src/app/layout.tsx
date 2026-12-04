import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ThemeSync, themeInitScript } from '@/components/theme/theme';
import { SITE_URL } from '@/lib/site';
import './globals.css';

/**
 * Site-wide defaults. The page itself (page.tsx) refines title and description from the profile.
 * `metadataBase` turns relative URLs (the canonical link, the generated Open Graph image) into
 * absolute ones, which link-preview crawlers require.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Daniel Odusola | Portfolio',
  description: 'Portfolio of Oluwasemilore "Daniel" Odusola: backend engineering and data science.',
  openGraph: { type: 'website', siteName: 'Daniel Odusola' },
  twitter: { card: 'summary_large_image' },
};

// Tells the browser both schemes are supported, so form controls and scrollbars match the theme.
export const viewport: Viewport = { colorScheme: 'light dark' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: the inline script below may set `data-theme` on <html> before
    // React hydrates, and React would otherwise warn that the attribute differs from the server.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        {/* First tab stop: lets keyboard and screen-reader users jump over the navigation chrome.
            Invisible until focused. Both views render a <main id="main">. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:font-semibold focus:text-accent-ink"
        >
          Skip to content
        </a>
        <ThemeSync />
        {children}
      </body>
    </html>
  );
}
