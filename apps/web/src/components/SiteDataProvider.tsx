'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { SiteData } from '@/lib/api';

const SiteDataContext = createContext<SiteData | null>(null);

/**
 * Hands the server-fetched content to every client component below it, once. Both views need it
 * client-side anyway (the track filter runs in the browser), so one provider beats passing props
 * through the view switch.
 */
export function SiteDataProvider({ data, children }: { data: SiteData; children: ReactNode }) {
  return <SiteDataContext value={data}>{children}</SiteDataContext>;
}

export function useSiteData(): SiteData {
  const data = useContext(SiteDataContext);
  if (!data) throw new Error('useSiteData must be used inside <SiteDataProvider>');
  return data;
}
