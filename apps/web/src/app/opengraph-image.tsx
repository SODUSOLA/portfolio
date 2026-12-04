import { ImageResponse } from 'next/og';
import { getProfile } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { isPlaceholder } from '@/lib/site';

/**
 * The picture shown when the site is shared (LinkedIn, Slack, X...). Next calls this file, makes a
 * PNG and wires up the `og:image` tags by itself. It is drawn from the profile, so it never needs
 * a hand-made image, and it skips any text that is still a `TODO` placeholder.
 */
export const alt = 'Oluwasemilore Odusola: portfolio';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpengraphImage() {
  const profile = await getProfile().catch(() => undefined);
  const name = profile?.preferredName ?? 'Oluwasemilore';
  const fullName = profile?.name ?? 'Oluwasemilore Odusola';
  const tagline = profile && !isPlaceholder(profile.tagline) ? profile.tagline : '';

  // ImageResponse supports a subset of CSS: flexbox, absolute positioning, no grid.
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '80px',
        background: BRAND.page,
        color: BRAND.ink,
        border: `16px solid ${BRAND.ink}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignSelf: 'flex-start',
          padding: '8px 24px',
          background: BRAND.sticker,
          border: `4px solid ${BRAND.ink}`,
          borderRadius: 12,
          fontSize: 36,
          fontWeight: 700,
        }}
      >
        Hello, I&apos;m
      </div>
      <div style={{ display: 'flex', fontSize: 150, fontWeight: 800, marginTop: 24 }}>{name}</div>
      <div style={{ display: 'flex', fontSize: 40, color: BRAND.muted, marginTop: 8 }}>
        {fullName}
      </div>
      {tagline && (
        <div style={{ display: 'flex', fontSize: 46, fontWeight: 700, marginTop: 32 }}>
          {tagline}
        </div>
      )}
    </div>,
    size,
  );
}
