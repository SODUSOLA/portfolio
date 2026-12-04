import type { Metadata } from 'next';
import { AdminPanel } from '@/components/admin/AdminPanel';

/**
 * /admin: guestbook moderation and Kitchen orders. Nothing links here and search engines are told
 * to stay away, but that is only tidiness: the protection is the key the API demands on every
 * request. The page itself is empty until that key is given.
 */
export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminPanel />;
}
