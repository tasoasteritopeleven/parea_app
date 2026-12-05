import { describe, expect, it } from 'vitest';
import { clearPollDraft, readPollDraft, writePollDraft } from './chatPollDraft';

describe('chatPollDraft', () => {
  it('keeps a poll while the popup is gone, then drops an empty one', () => {
    writePollDraft('c1', { q: 'Σάββατο;', opts: ['Σινεμά', ''] });
    expect(readPollDraft('c1')).toEqual({ q: 'Σάββατο;', opts: ['Σινεμά', ''] });
    writePollDraft('c1', { q: '', opts: ['', ''] });
    expect(readPollDraft('c1')).toBeUndefined();
    writePollDraft('c2', { q: 'x', opts: ['a', 'b'] });
    clearPollDraft('c2');
    expect(readPollDraft('c2')).toBeUndefined();
  });
});
