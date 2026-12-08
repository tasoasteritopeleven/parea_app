/**
 * End-to-end checks against the real server (server.ts: API + Socket.IO +
 * SQLite), for flows that cross devices: invites, «Ξανά μαζί», group calls.
 * Each run starts from an empty data folder. Run: npm run test:e2e:server
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
// Sandboxes with a pre-installed Chromium point to it (PW_CHROMIUM_PATH).
const executablePath = process.env.PW_CHROMIUM_PATH;

export default defineConfig({
  testDir: './e2e-server',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  timeout: 120_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Calls: a synthetic camera and microphone, allowed without a prompt.
        permissions: ['camera', 'microphone'],
        launchOptions: {
          ...(executablePath ? { executablePath } : {}),
          args: [
            ...(executablePath ? ['--no-sandbox'] : []),
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            // Calls between two browsers on one machine: plain host candidates instead of
            // mDNS names, which containers do not always resolve (real users have STUN/TURN).
            '--disable-features=WebRtcHideLocalIpsWithMdns',
          ],
        },
      },
    },
  ],
  webServer: {
    command: 'rm -rf data/runtime/e2e && npx tsx server.ts',
    url: `http://localhost:${PORT}/api/health`,
    env: { PORT: String(PORT), RUNTIME_DATA_DIR: 'data/runtime/e2e', NODE_ENV: 'development' },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
