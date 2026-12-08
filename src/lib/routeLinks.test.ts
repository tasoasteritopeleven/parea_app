// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every in-app link with a fixed path must land on a route. «Inbox» buttons once
 * sent people to /inbox, which no route served (a 404); this keeps it from
 * happening again. Paths built from variables (`/events/${id}`) are matched by
 * their fixed prefix only, so they are left out here.
 */
const SRC = join(__dirname, '..');
const app = readFileSync(join(SRC, 'App.tsx'), 'utf8');
const routes = [...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*');
const asRegex = (route: string) => new RegExp(`^${(route.replace(/\/$/, '') || '/').replace(/:[A-Za-z]+/g, '[^/]+')}$`);
const served = (path: string) => routes.some((r) => asRegex(r).test(path.replace(/\/$/, '') || '/'));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const STATIC_ASSETS = /^\/(api|assets|models|chat-hats|icons|img|images|favicon|manifest|sw|fonts)\b/;
const LINK = /(?:navigate\(|to=\{?|href=\{?|path:\s*|link:\s*|url:\s*)(['"`])(\/[^'"`$?#]*)(['"`?#])/g;

describe('in-app links', () => {
  it('reads the routes from App.tsx', () => {
    expect(routes).toContain('/chats');
    expect(served('/events/e1')).toBe(true);
    expect(served('/nowhere')).toBe(false);
  });

  it('every fixed path points at a route', () => {
    const dead: string[] = [];
    let checked = 0;
    for (const file of files(SRC)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(LINK)) {
        const path = m[2];
        if (STATIC_ASSETS.test(path) || path.endsWith('/')) continue;
        checked += 1;
        if (!served(path)) dead.push(`${file.slice(SRC.length + 1)}: ${path}`);
      }
    }
    // The scan really looked: the app has well over a hundred fixed links.
    expect(checked).toBeGreaterThan(100);
    expect(dead).toEqual([]);
  });
});
