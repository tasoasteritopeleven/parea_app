import { describe, expect, it } from 'vitest';
import {
  decodeCardFragment,
  decodeReplyFragment,
  encodeCardFragment,
  inviteReplyUrl,
  inviteShareUrl,
  newReplyToken,
  sanitizeCard,
  type InviteCard,
} from './inviteCard';

const card: InviteCard = {
  eventId: 'e7',
  eventTitle: 'Βραδιά Τζαζ στο Γκάζι — «Ζωντανά»',
  date: '2026-12-12',
  time: '21:30',
  area: 'Γκάζι',
  category: 'Music',
  coverId: 'mus-night',
  hostFirstName: 'Αλέξης',
  members: 3,
  targetSize: 6,
  closed: false,
};

describe('invite card in the link (Φ29)', () => {
  it('round-trips the card and the reply token, Greek intact, in the #fragment only', () => {
    const token = newReplyToken();
    expect(token).toMatch(/^[a-f0-9]{16}$/);
    const url = inviteShareUrl('https://nakamas.app', 'inv_abc', card, token);
    expect(url.startsWith('https://nakamas.app/i/inv_abc#c=')).toBe(true);
    expect(new URL(url).pathname).toBe('/i/inv_abc'); // nothing about the card reaches a server
    expect(decodeCardFragment(new URL(url).hash)).toEqual({ card, replyToken: token });
  });

  it('falls back to the plain link when there is no card or token yet', () => {
    expect(inviteShareUrl('https://x', 'inv_1', null, 'abcdabcdabcdabcd')).toBe('https://x/i/inv_1');
    expect(inviteShareUrl('https://x', 'inv_1', card, undefined)).toBe('https://x/i/inv_1');
  });

  it('rejects tampered, truncated or foreign fragments', () => {
    const good = encodeCardFragment(card, 'abcdabcdabcdabcd');
    expect(decodeCardFragment('#' + good.slice(0, good.length - 9))).toBeNull();
    expect(decodeCardFragment('#c=@@@')).toBeNull();
    expect(decodeCardFragment('#other=1')).toBeNull();
    expect(decodeCardFragment('#' + encodeCardFragment({ ...card, date: 'tomorrow' }, 'abcdabcdabcdabcd'))).toBeNull();
    expect(decodeCardFragment('#' + encodeCardFragment(card, 'short'))).toBeNull();
  });

  it('bounds every field like the server does', () => {
    const long = sanitizeCard({ ...card, eventTitle: 'x'.repeat(500), members: 999, extra: 'dropped' });
    expect(long?.eventTitle).toHaveLength(140);
    expect(long?.members).toBe(50);
    expect(long).not.toHaveProperty('extra');
  });

  it('round-trips a reply link, cleaning the name', () => {
    const url = inviteReplyUrl('https://x', 'inv_1', { name: '  Σοφία   Κ. ', status: 'going', at: '2026-12-01T20:00:00.000Z' }, 'abcdabcdabcdabcd');
    expect(url.startsWith('https://x/i/inv_1/r#a=')).toBe(true);
    expect(decodeReplyFragment(new URL(url).hash)).toEqual({
      reply: { name: 'Σοφία Κ.', status: 'going', at: '2026-12-01T20:00:00.000Z' },
      replyToken: 'abcdabcdabcdabcd',
    });
    const bad = inviteReplyUrl('https://x', 'inv_1', { name: 'Σ', status: 'going', at: 'x' }, 'abcdabcdabcdabcd');
    expect(decodeReplyFragment(new URL(bad).hash)).toBeNull();
  });
});
