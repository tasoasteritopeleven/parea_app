import { APP_ROUTES } from '../ai/routes';

/**
 * Name of the current screen for the top bar, the browser tab and the
 * screen-reader route announcement (one source: they used to disagree).
 * Same labels as the side navigation and Nakamas AI, so the user always
 * sees where they are in the words they clicked.
 */
export function pageTitleForPath(pathname: string): { el: string; en: string } {
  const exact = APP_ROUTES.find((r) => r.path === pathname);
  if (exact) return { el: exact.labelEl, en: exact.labelEn };
  if (/^\/events\/[^/]+\/join/.test(pathname)) return { el: 'Συμμετοχή σε ομάδα', en: 'Join a group' };
  if (pathname.startsWith('/events/')) return { el: 'Εκδήλωση', en: 'Event' };
  if (pathname.startsWith('/chat/')) return { el: 'Συνομιλία ομάδας', en: 'Group chat' };
  if (pathname.startsWith('/organizer/')) return { el: 'Διοργανωτής', en: 'Organizer' };
  if (pathname.startsWith('/u/')) return { el: 'Προφίλ μέλους', en: 'Member profile' };
  if (pathname.startsWith('/history/feedback')) return { el: 'Αξιολόγηση', en: 'Feedback' };
  if (pathname.startsWith('/night/')) return { el: 'Η βραδιά μας', en: 'Our night' };
  if (pathname.startsWith('/collections/')) return { el: 'Συλλογή', en: 'Collection' };
  if (pathname.startsWith('/tags/')) return { el: 'Ετικέτες', en: 'Tags' };
  if (pathname.startsWith('/i/')) return { el: 'Πρόσκληση', en: 'Invitation' };
  if (pathname.startsWith('/venue/')) return { el: 'Κράτηση θέσεων', en: 'Seat hold' };
  if (pathname.startsWith('/embed/')) return { el: 'Ημερολόγιο διοργανωτή', en: 'Organizer calendar' };
  if (pathname === '/calendar') return { el: 'Ημερολόγιο', en: 'Calendar' };
  if (pathname === '/login') return { el: 'Σύνδεση', en: 'Sign in' };
  return { el: 'Nakamas', en: 'Nakamas' };
}
