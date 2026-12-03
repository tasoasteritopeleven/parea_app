import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LanguageProvider } from '../../lib/LanguageProvider';
import { useStore } from '../../store';
import { useChatStore } from '../../store/chatStore';
import { ChatStoriesStrip } from './ChatStoriesStrip';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { toast } from 'sonner';

function mount() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  flushSync(() =>
    root.render(
      <LanguageProvider>
        <ChatStoriesStrip conversationId="conv_frozen_story" />
      </LanguageProvider>,
    ),
  );
  return {
    unmount: () => {
      flushSync(() => root.unmount());
      container.remove();
    },
  };
}

describe('ChatStoriesStrip frozen replies', () => {
  beforeEach(() => {
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
    useStore.getState().login('u1');
    useChatStore.setState({
      conversations: [
        {
          id: 'conv_frozen_story',
          type: 'event_group',
          title: 'Frozen stories',
          participantUserIds: ['u1', 'u2'],
          status: 'frozen',
          isEphemeral: true,
          canPersist: true,
          unreadCount: 0,
          lastMessageAt: new Date().toISOString(),
          lastMessagePreview: { el: '', en: '' },
        },
      ],
      messages: [],
      stories: [
        {
          id: 'st_frozen',
          authorId: 'u2',
          authorName: 'Maria',
          caption: 'Καλησπέρα',
          bgGradient: 'linear-gradient(135deg, #0b6d6f, #0ea5e9)',
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          reactions: {},
        },
      ],
      seenStoryIds: [],
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('keeps the reply text and viewer open when the chat is frozen', () => {
    const { unmount } = mount();
    const storyBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Maria'),
    ) as HTMLButtonElement;
    flushSync(() => storyBtn.click());
    const input = document.querySelector('input[type="text"]') as HTMLInputElement;
    flushSync(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'Θα έρθω');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(input.value).toBe('Θα έρθω');
    const form = input.closest('form')!;
    flushSync(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(input.value).toBe('Θα έρθω');
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
    expect(useChatStore.getState().messages).toHaveLength(0);
    unmount();
  });
});
