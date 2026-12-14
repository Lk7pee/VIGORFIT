import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  workers: process.env.CI ? (process.env.VIGOR_AUTH_TESTS === '1' ? 1 : 2) : undefined,
  use: { baseURL: 'http://127.0.0.1:4173/vigor-fit/', trace: process.env.VIGOR_AUTH_TESTS === '1' ? 'off' : 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(process.env.CI ? [] : [{ name: 'webkit-iphone', use: { ...devices['iPhone 13'] } }]),
  ],
  webServer: {
    command: 'node scripts/preview-pages.mjs',
    url: 'http://127.0.0.1:4173/vigor-fit/',
    reuseExistingServer: !process.env.CI,
  },
})
