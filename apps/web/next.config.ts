import type { NextConfig } from 'next';

/**
 * Basic browser-hardening headers for every page. (The API sets its own with Helmet.)
 *   - nosniff:           the browser must trust the declared content type
 *   - Referrer-Policy:   other sites only learn this site's origin, never a full URL
 *   - frame-ancestors:   nobody may embed the site in an iframe (clickjacking); the modern
 *                        replacement for X-Frame-Options, which is also sent for old browsers
 *   - Permissions-Policy: this site uses no camera, microphone or location
 *
 * Not set yet: a full Content-Security-Policy. The inline theme script and the Turnstile widget
 * need a nonce-based policy, which is worth doing deliberately rather than as a quick header.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
